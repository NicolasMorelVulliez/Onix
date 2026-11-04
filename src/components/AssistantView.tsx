import { ArrowUp, Check, Loader2, RotateCcw, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAssistant } from '../lib/assistant'
import { cx } from '../lib/util'
import { TopBar } from './TopBar'

const EXAMPLES = ['Mañana a las 10 llamar al banco', 'El jueves a las 15 tengo dentista', 'Entregar el TP de Física el 20', '¿Qué tengo esta semana?']

/** Chat with the assistant: tell it what you have to do and when, and it loads it. */
export function AssistantView() {
  const { lines, busy, send, reset } = useAssistant()
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [lines.length, busy])

  const submit = (value = text) => {
    if (!value.trim() || busy) return
    setText('')
    send(value.trim())
  }

  return (
    <div className="flex min-h-full flex-col">
      <TopBar>
        <span className="flex-1 text-sm">Asistente</span>
        {lines.length > 0 && (
          <button type="button" onClick={reset} disabled={busy} className="flex items-center gap-1 rounded px-2 py-1 text-sm text-muted hover:bg-hover disabled:opacity-50">
            <RotateCcw size={14} /> Nueva charla
          </button>
        )}
      </TopBar>

      <div className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 pb-4">
        {lines.length === 0 && (
          <div className="pt-8 text-center">
            <Sparkles size={28} className="mx-auto mb-3 text-muted" />
            <p className="mb-1 font-medium">Decime qué tenés que hacer y cuándo</p>
            <p className="mb-5 text-sm text-muted">Lo cargo como tarea o en el calendario. También podés preguntarme qué tenés o pedirme que mueva algo.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" onClick={() => submit(e)} className="rounded-full border border-line px-3 py-1.5 text-sm hover:bg-hover">
                  {e}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {lines.map((l, i) =>
            l.role === 'action' ? (
              <div key={i} className="flex items-center gap-1.5 text-xs text-muted">
                <Check size={13} className="text-green-600 dark:text-green-400" /> {l.text}
              </div>
            ) : (
              <div
                key={i}
                className={cx(
                  'max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[15px]',
                  l.role === 'user' && 'self-end bg-accent text-white',
                  l.role === 'assistant' && 'self-start bg-hover',
                  l.role === 'error' && 'self-start text-sm text-red-600 dark:text-red-400',
                )}
              >
                {l.text}
              </div>
            ),
          )}
          {busy && <Loader2 size={16} className="animate-spin text-muted" />}
        </div>
        <div ref={end} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        className="safe-bottom material sticky bottom-0 border-t border-line bg-(--topbar)"
      >
        <div className="mx-auto flex max-w-2xl items-end gap-2 px-4 py-3">
          <textarea
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              }
            }}
            placeholder="Escribí o dictá con el micrófono del teclado…"
            className="max-h-40 min-h-10 flex-1 resize-none rounded-xl border border-line bg-bg px-3 py-2 text-base outline-none [field-sizing:content] focus:border-accent"
          />
          <button type="submit" aria-label="Enviar" disabled={busy || !text.trim()} className="flex size-10 flex-none items-center justify-center rounded-full bg-accent text-white disabled:opacity-40">
            <ArrowUp size={18} />
          </button>
        </div>
      </form>
    </div>
  )
}
