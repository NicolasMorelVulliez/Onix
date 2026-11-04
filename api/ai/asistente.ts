/**
 * The assistant: you tell it what you have to do and when, and it loads it into Onix.
 * POST { messages } with the user's Firebase ID token; answers with Claude's next message.
 * The tools run in the app (they use its local data and the linked Google accounts): the app
 * sends their results back in the next call, until Claude answers in words. Needs ANTHROPIC_API_KEY.
 */
import Anthropic from '@anthropic-ai/sdk'
import { handle, HttpError, json, preflight, requireMember } from '../_lib.js'

const SYSTEM = `Sos el asistente de Onix, la app personal de Nico para organizarse (tareas, calendario de Google, materias de la facultad).
Te dice lo que tiene que hacer y cuándo, y vos lo cargás con las herramientas. Cada mensaje del usuario trae un bloque <contexto> con la fecha y hora actual y sus calendarios.

Cómo decidir:
- Algo para hacer ("tengo que", "recordame", "comprar", "llamar a", "entregar") → tarea, con fecha y hora si las dijo.
- Un compromiso en un horario con otra gente o en un lugar (turno, reunión, clase, cena, partido) → evento en el calendario. Si no dice cuánto dura, una hora.
- El calendario de un evento: Laboral para lo de trabajo (EGS), UADE para la facultad y Personal para el resto. Si en esa categoría hay varios, usá el principal de la cuenta (el que se llama como el mail).
- Fechas relativas ("mañana", "el jueves", "la semana que viene") se calculan desde la fecha del contexto. "El jueves" es el próximo jueves; si hoy es jueves, el de la semana que viene salvo que la hora todavía no haya pasado.
- Para mover, completar o consultar algo que ya existe, primero buscalo con buscar o ver_agenda y usá su id. Si hay varias coincidencias y no es obvio cuál, preguntá.
- Actuá directamente, sin pedir confirmación. Preguntá solo si falta algo imprescindible (por ejemplo, no se entiende qué día).

Al responder:
- Corto, en castellano rioplatense (voseo), sin títulos ni tablas.
- Decí qué cargaste o cambiaste, con el día en palabras y la hora: "Listo: Dentista el jueves 6/11 de 15:00 a 16:00 en Personal."
- Si una herramienta devuelve un error, contalo tal cual y no digas que se hizo.
- Para "¿qué tengo...?", resumí la agenda en orden, una línea por cosa.`

const str = (description: string) => ({ type: 'string' as const, description })

const tool = (name: string, description: string, properties: Record<string, unknown>): Anthropic.Tool => ({
  name,
  description,
  strict: true,
  input_schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
})

const TOOLS: Anthropic.Tool[] = [
  tool('crear_tarea', 'Crea una tarea en la base de Tareas de Onix.', {
    titulo: str('Qué hay que hacer, breve, empezando con mayúscula'),
    fecha: str('Día yyyy-mm-dd, o "" si no tiene fecha'),
    hora: str('Hora HH:MM (24 h), o "" si es para el día sin hora'),
    duracion_min: { type: 'integer', description: 'Minutos que ocupa en la agenda si tiene hora; 30 si no se sabe' },
  }),
  tool('crear_evento', 'Crea un evento en un calendario de Google.', {
    calendario_id: str('id del calendario, de la lista del contexto'),
    titulo: str('Título del evento'),
    fecha: str('Día yyyy-mm-dd'),
    hora_inicio: str('HH:MM (24 h), o "" si es de todo el día'),
    hora_fin: str('HH:MM (24 h), o "" si es de todo el día'),
    lugar: str('Lugar, o ""'),
    descripcion: str('Detalles, o ""'),
    invitados: str('Mails de los invitados separados por coma, o ""'),
    meet: { type: 'boolean', description: 'true para agregarle un link de Google Meet' },
  }),
  tool('ver_agenda', 'Lista los eventos, clases y tareas con fecha entre dos días (inclusive), con sus ids.', {
    desde: str('Día yyyy-mm-dd'),
    hasta: str('Día yyyy-mm-dd'),
  }),
  tool('buscar', 'Busca tareas y eventos por texto en el título, con sus ids, fechas y si están hechas.', {
    texto: str('Palabras a buscar'),
  }),
  tool('completar_tarea', 'Marca una tarea como hecha (las repetitivas pasan solas a la próxima fecha).', {
    id: str('id de la tarea'),
  }),
  tool('mover_tarea', 'Cambia el día y la hora de una tarea.', {
    id: str('id de la tarea'),
    fecha: str('Día yyyy-mm-dd'),
    hora: str('HH:MM (24 h), o "" para dejarla en el día sin hora'),
  }),
  tool('mover_evento', 'Cambia el día y el horario de un evento de Google.', {
    id: str('id del evento'),
    fecha: str('Día yyyy-mm-dd'),
    hora_inicio: str('HH:MM (24 h), o "" si pasa a ser de todo el día'),
    hora_fin: str('HH:MM (24 h), o "" si pasa a ser de todo el día'),
  }),
]

const MAX_BODY = 1_000_000

export async function POST(request: Request) {
  return handle(request, async () => {
    await requireMember(request)
    const raw = await request.text()
    if (raw.length > MAX_BODY) throw new HttpError(413, 'La charla quedó muy larga. Empezá una nueva.')
    const { messages } = JSON.parse(raw) as { messages?: Anthropic.Beta.BetaMessageParam[] }
    if (!Array.isArray(messages) || !messages.length || messages[0].role !== 'user') throw new HttpError(400, 'Falta el mensaje')

    const client = new Anthropic()
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 8000,
      // If a safety classifier declines, the API retries on a suitable model within the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      cache_control: { type: 'ephemeral' },
      system: SYSTEM,
      tools: TOOLS,
      messages,
    })

    if (response.stop_reason === 'refusal') throw new HttpError(422, 'No puedo ayudarte con eso.')
    if (response.stop_reason === 'max_tokens') throw new HttpError(502, 'La respuesta quedó cortada. Probá de nuevo.')
    return json(request, 200, { content: response.content, stop_reason: response.stop_reason })
  })
}

export const OPTIONS = preflight
