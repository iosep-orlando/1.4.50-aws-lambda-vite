import { useState, type FormEvent } from 'react'

export const TITLE_MAX = 200

export default function TaskForm({ onAdd }: { onAdd: (title: string) => Promise<boolean> }) {
  const [title, setTitle] = useState('')
  const [sending, setSending] = useState(false)
  const clean = title.trim()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!clean || sending) return
    setSending(true)
    const ok = await onAdd(clean)
    setSending(false)
    if (ok) setTitle('')
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-4">
      <label className="flex-1">
        <span className="sr-only">Nueva tarea</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={TITLE_MAX}
          placeholder="Escribí una tarea…"
          className="w-full border-b-2 border-tinta bg-transparent py-2 text-lg placeholder:italic placeholder:text-grafito focus:border-pluma focus:outline-none"
        />
      </label>
      <button
        type="submit"
        disabled={!clean || sending}
        className="rounded-full bg-tinta px-5 py-2 text-sm font-semibold text-hoja transition-colors hover:bg-pluma disabled:cursor-not-allowed disabled:opacity-40"
      >
        {sending ? 'Anotando…' : 'Anotar'}
      </button>
    </form>
  )
}
