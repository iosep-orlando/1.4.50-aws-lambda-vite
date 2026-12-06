import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Task } from '../types'
import { TITLE_MAX } from './TaskForm'

interface Props {
  task: Task
  busy: boolean
  onToggle: (task: Task) => void
  onRename: (task: Task, title: string) => Promise<boolean>
  onRemove: (task: Task) => void
}

export default function TaskItem({ task, busy, onToggle, onRename, onRemove }: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(task.title)
  const input = useRef<HTMLInputElement>(null)
  const saving = useRef(false)

  useEffect(() => {
    if (!editing) return
    input.current?.focus() // select() solo marca el texto: sin focus() no se puede escribir
    input.current?.select()
  }, [editing])

  function startEdit() {
    setDraft(task.title)
    setEditing(true)
  }

  async function save() {
    if (saving.current) return
    const title = draft.trim()
    if (!title || title === task.title) {
      setEditing(false) // vacío o sin cambios: se descarta
      return
    }
    saving.current = true
    const ok = await onRename(task, title)
    saving.current = false
    if (ok) setEditing(false)
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') void save()
    if (e.key === 'Escape') setEditing(false)
  }

  return (
    <li className="group flex items-center gap-4 border-b border-renglon py-3">
      <input
        type="checkbox"
        checked={task.completed}
        onChange={() => onToggle(task)}
        disabled={busy}
        aria-label={task.completed ? `Marcar «${task.title}» como pendiente` : `Marcar «${task.title}» como hecha`}
        className="casilla size-5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-tinta transition-colors checked:border-pluma checked:bg-pluma"
      />

      {editing ? (
        <input
          ref={input}
          value={draft}
          maxLength={TITLE_MAX}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          onBlur={() => void save()}
          aria-label="Editar tarea"
          className="min-w-0 flex-1 border-b-2 border-pluma bg-transparent text-lg focus:outline-none"
        />
      ) : (
        <span
          onDoubleClick={startEdit}
          title="Doble clic para editar"
          className={`min-w-0 flex-1 cursor-text text-lg break-words ${task.completed ? 'text-grafito' : ''}`}
        >
          <span className="tachado" data-hecha={task.completed}>
            {task.title}
          </span>
        </span>
      )}

      {!editing && (
        <div className="flex shrink-0 gap-3 text-sm text-grafito opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
          <button type="button" onClick={startEdit} className="hover:text-pluma" aria-label={`Editar «${task.title}»`}>
            Editar
          </button>
          <button
            type="button"
            onClick={() => onRemove(task)}
            className="hover:text-correccion"
            aria-label={`Borrar «${task.title}»`}
          >
            Borrar
          </button>
        </div>
      )}
    </li>
  )
}
