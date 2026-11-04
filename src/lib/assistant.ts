/**
 * The assistant (see api/ai/asistente.ts): Claude decides what to do and the app does it here,
 * with the same functions as the rest of the UI, then sends back the results until Claude answers.
 */
import type Anthropic from '@anthropic-ai/sdk'
import { create } from 'zustand'
import { loadClassEvents } from './classes'
import { CATEGORIES } from './calendar'
import { addDays, dayOf, hm, isTimed, todayYmd } from './dates'
import { db } from './db'
import { auth, API_URL } from './firebase'
import { createEvent, moveEvent } from './gcal'
import { setRowProp } from './pages'
import { addTask, loadTasks, scheduleTask, setTaskDone, taskDatabase, taskMinutes, toTask } from './tasks'

type Message = Anthropic.Beta.BetaMessageParam
type Block = Anthropic.Beta.BetaContentBlock
type Input = Record<string, string | number | boolean>

const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

const plusMinutes = (date: string, time: string, minutes: number) => {
  const d = new Date(new Date(`${date}T${time}`).getTime() + minutes * 60_000)
  return { date: dayOf(d.toISOString()), time: hm(d) }
}

const when = (start: string, end?: string) =>
  isTimed(start) ? `${dayOf(start)} ${hm(new Date(start))}${end && isTimed(end) ? `-${hm(new Date(end))}` : ''}` : `${start.slice(0, 10)} (todo el día)`

async function sourceNames() {
  const sources = await db.calendar_sources.toArray()
  return new Map(sources.map((s) => [s.id, s]))
}

async function findTask(id: string) {
  const task = (await loadTasks()).find((t) => t.page.id === id)
  if (!task) throw new Error('No encontré esa tarea')
  return task
}

const TOOLS: Record<string, (input: Input) => Promise<string>> = {
  async crear_tarea({ titulo, fecha, hora, duracion_min }) {
    const day = String(fecha)
    if (day && !DAY.test(day)) throw new Error('Fecha inválida')
    if (hora && (!day || !TIME.test(String(hora)))) throw new Error('Hora inválida')
    const page = await addTask(String(titulo), day || undefined)
    if (hora) await scheduleTask(toTask(page, await taskDatabase()), day, String(hora), Number(duracion_min) || 30)
    return `Tarea creada (id ${page.id})`
  },

  async crear_evento(i) {
    const date = String(i.fecha)
    if (!DAY.test(date)) throw new Error('Fecha inválida')
    const allDay = !i.hora_inicio
    if (!allDay && !TIME.test(String(i.hora_inicio))) throw new Error('Hora de inicio inválida')
    const end = allDay ? { date, time: '' } : TIME.test(String(i.hora_fin)) ? { date, time: String(i.hora_fin) } : plusMinutes(date, String(i.hora_inicio), 60)
    // Ends past midnight (22:00 → 01:00) go to the next day.
    if (!allDay && end.date === date && end.time <= String(i.hora_inicio)) end.date = addDays(date, 1)
    await createEvent({
      sourceId: String(i.calendario_id),
      title: String(i.titulo),
      allDay,
      date,
      start: allDay ? '' : String(i.hora_inicio),
      endDate: end.date,
      end: end.time,
      location: String(i.lugar),
      description: String(i.descripcion),
      guests: String(i.invitados),
      meet: i.meet === true,
    })
    return 'Evento creado'
  },

  async ver_agenda({ desde, hasta }) {
    const from = String(desde)
    const to = String(hasta)
    if (!DAY.test(from) || !DAY.test(to)) throw new Error('Fechas inválidas')
    const inRange = (v: string) => dayOf(v) >= from && dayOf(v) <= to
    const sources = await sourceNames()
    const lines: [string, string][] = []
    for (const e of await db.events.where('start').between(addDays(from, -1), addDays(to, 2)).toArray()) {
      const s = sources.get(e.source_id)
      if (!s || s.deleted_at || !s.enabled || !inRange(e.start)) continue
      lines.push([e.start, `${when(e.start, e.end)} · evento "${e.title}" · ${s.name}${s.provider === 'google' ? '' : ' (solo lectura)'} · id ${e.id}`])
    }
    for (const c of await loadClassEvents()) {
      if (!inRange(c.start)) continue
      lines.push([c.start, `${when(c.start, c.end)} · clase "${c.subject?.title ?? c.database.title}"${c.topic ? `: ${c.topic}` : ''}`])
    }
    for (const t of await loadTasks()) {
      if (!t.date?.start || !inRange(t.date.start)) continue
      lines.push([t.date.start, `${when(t.date.start, t.date.end)} · tarea "${t.page.title}"${t.done ? ' (hecha)' : ''} · id ${t.page.id}`])
    }
    // Cached events reach a year ahead; further than that, they aren't on this device.
    lines.sort((a, b) => new Date(a[0]).getTime() - new Date(b[0]).getTime())
    return lines.length ? lines.map((l) => l[1]).join('\n') : 'No hay nada en esas fechas.'
  },

  async buscar({ texto }) {
    const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    const words = norm(String(texto)).split(/\s+/).filter(Boolean)
    const matches = (title: string) => words.every((w) => norm(title).includes(w))
    const sources = await sourceNames()
    const tasks = (await loadTasks())
      .filter((t) => matches(t.page.title))
      .sort((a, b) => Number(a.done) - Number(b.done))
      .slice(0, 15)
      .map((t) => `tarea "${t.page.title}" · ${t.date?.start ? when(t.date.start, t.date.end) : 'sin fecha'}${t.done ? ' · hecha' : ''} · id ${t.page.id}`)
    const since = addDays(todayYmd(), -30)
    const events = (await db.events.where('start').aboveOrEqual(since).toArray())
      .filter((e) => matches(e.title) && sources.get(e.source_id)?.enabled)
      .sort((a, b) => a.start.localeCompare(b.start))
      .slice(0, 15)
      .map((e) => `evento "${e.title}" · ${when(e.start, e.end)} · ${sources.get(e.source_id)!.name} · id ${e.id}`)
    return [...tasks, ...events].join('\n') || 'No encontré nada con ese texto.'
  },

  async completar_tarea({ id }) {
    const task = await findTask(String(id))
    if (!task.statusProp) throw new Error('Esa tarea no tiene estado para marcar')
    await setTaskDone(task, true)
    return task.page.repeat ? 'Hecha; como se repite, pasó a la próxima fecha' : 'Marcada como hecha'
  },

  async mover_tarea({ id, fecha, hora }) {
    const task = await findTask(String(id))
    if (!task.dateProp) throw new Error('Esa tarea no tiene fecha')
    if (!DAY.test(String(fecha))) throw new Error('Fecha inválida')
    if (hora) {
      if (!TIME.test(String(hora))) throw new Error('Hora inválida')
      await scheduleTask(task, String(fecha), String(hora), taskMinutes(task))
    } else await setRowProp(task.page.id, task.dateProp.id, { start: String(fecha) })
    return 'Tarea movida'
  },

  async mover_evento({ id, fecha, hora_inicio, hora_fin }) {
    const e = await db.events.get(String(id))
    if (!e) throw new Error('No encontré ese evento')
    if ((await db.calendar_sources.get(e.source_id))?.provider !== 'google') throw new Error('Ese calendario es de solo lectura (iCal)')
    const date = String(fecha)
    if (!DAY.test(date)) throw new Error('Fecha inválida')
    if (!hora_inicio) {
      const days = Math.max(1, Math.round((new Date(e.end).getTime() - new Date(e.start).getTime()) / 86_400_000))
      await moveEvent(e, new Date(`${date}T00:00`), new Date(`${addDays(date, days)}T00:00`), true)
    } else {
      if (!TIME.test(String(hora_inicio))) throw new Error('Hora inválida')
      const start = new Date(`${date}T${hora_inicio}`)
      // Without an end, it keeps its length.
      const length = e.all_day ? 3_600_000 : new Date(e.end).getTime() - new Date(e.start).getTime()
      let end = TIME.test(String(hora_fin)) ? new Date(`${date}T${hora_fin}`) : new Date(start.getTime() + length)
      if (end <= start) end = new Date(end.getTime() + 86_400_000)
      await moveEvent(e, start, end, false)
    }
    return 'Evento movido'
  },
}

/** Date, time and calendars, sent with every message. */
async function context() {
  const now = new Date()
  const accounts = new Map((await db.google_accounts.toArray()).map((a) => [a.id, a.email]))
  const calendars = (await db.calendar_sources.filter((s) => !s.deleted_at && !!s.enabled && s.provider === 'google').toArray()).map(
    (s) => `- id "${s.id}": ${s.name} (${CATEGORIES.find((c) => c.id === s.category)?.label ?? s.category}, ${accounts.get(s.account_id ?? '') ?? 'cuenta de Google'})`,
  )
  const date = now.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  return [
    '<contexto>',
    `Ahora: ${date}, ${hm(now)} (${todayYmd()}, zona ${Intl.DateTimeFormat().resolvedOptions().timeZone}).`,
    calendars.length ? `Calendarios de Google donde se pueden crear eventos:\n${calendars.join('\n')}` : 'No hay calendarios de Google activos: solo se pueden crear tareas.',
    '</contexto>',
  ].join('\n')
}

async function step(messages: Message[]): Promise<{ content: Block[]; stop_reason: string }> {
  const res = await fetch(`${API_URL}/api/ai/asistente`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await auth!.currentUser!.getIdToken()}` },
    body: JSON.stringify({ messages }),
  })
  const body = (await res.json().catch(() => ({}))) as { content: Block[]; stop_reason: string; error?: string }
  if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`)
  return body
}

/** What the chat shows: your messages, the assistant's answers and what it did in between. */
export interface ChatLine {
  role: 'user' | 'assistant' | 'action' | 'error'
  text: string
}

const LABELS: Record<string, string> = {
  crear_tarea: 'Creé la tarea',
  crear_evento: 'Creé el evento',
  completar_tarea: 'Completé la tarea',
  mover_tarea: 'Moví la tarea',
  mover_evento: 'Moví el evento',
}

interface ChatState {
  /** The conversation as Claude sees it (sent whole every time; never edited, only appended). */
  messages: Message[]
  lines: ChatLine[]
  busy: boolean
  send: (text: string) => Promise<void>
  reset: () => void
}

/** Kept in memory: the chat survives moving around the app, not a reload. */
export const useAssistant = create<ChatState>()((set, get) => ({
  messages: [],
  lines: [],
  busy: false,
  reset: () => !get().busy && set({ messages: [], lines: [] }),
  async send(text) {
    if (get().busy || !text.trim()) return
    const line = (l: ChatLine) => set((s) => ({ lines: [...s.lines, l] }))
    const before = get().messages
    let messages: Message[] = [...before, { role: 'user', content: [{ type: 'text', text: await context() }, { type: 'text', text }] }]
    set({ busy: true })
    line({ role: 'user', text })
    try {
      for (let turn = 0; turn < 10; turn++) {
        const res = await step(messages)
        messages = [...messages, { role: 'assistant', content: res.content }]
        const said = res.content.flatMap((b) => (b.type === 'text' && b.text.trim() ? [b.text.trim()] : []))
        const calls = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
        if (res.stop_reason !== 'tool_use' || !calls.length) {
          said.forEach((t) => line({ role: 'assistant', text: t }))
          set({ messages })
          return
        }
        // Every result goes back in one message, errors included.
        const results = await Promise.all(
          calls.map(async (call): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
            const run = TOOLS[call.name]
            try {
              if (!run) throw new Error(`No existe la herramienta ${call.name}`)
              const out = await run(call.input as Input)
              if (LABELS[call.name]) line({ role: 'action', text: `${LABELS[call.name]}${call.input && 'titulo' in (call.input as Input) ? `: ${(call.input as Input).titulo}` : ''}` })
              return { type: 'tool_result', tool_use_id: call.id, content: out }
            } catch (e) {
              return { type: 'tool_result', tool_use_id: call.id, content: e instanceof Error ? e.message : String(e), is_error: true }
            }
          }),
        )
        messages = [...messages, { role: 'user', content: results }]
      }
      throw new Error('El asistente dio demasiadas vueltas. Probá decirlo de otra forma.')
    } catch (e) {
      // The failed turn isn't kept: the next message starts again from the last good answer.
      set({ messages: before })
      line({ role: 'error', text: e instanceof Error ? e.message : String(e) })
    } finally {
      set({ busy: false })
    }
  },
}))
