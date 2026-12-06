import type { Filter } from '../types'

const LABELS: Record<Filter, string> = { todas: 'Todas', pendientes: 'Pendientes', hechas: 'Hechas' }

export default function FilterBar({
  value,
  counts,
  onChange,
}: {
  value: Filter
  counts: Record<Filter, number>
  onChange: (f: Filter) => void
}) {
  return (
    <div role="group" aria-label="Filtrar tareas" className="flex gap-1">
      {(Object.keys(LABELS) as Filter[]).map((f) => (
        <button
          key={f}
          type="button"
          aria-pressed={value === f}
          onClick={() => onChange(f)}
          className={`rounded-full px-3 py-1 text-sm transition-colors ${
            value === f ? 'bg-pluma text-hoja' : 'text-grafito hover:bg-renglon/60 hover:text-tinta'
          }`}
        >
          {LABELS[f]} <span className="tabular-nums opacity-80">{counts[f]}</span>
        </button>
      ))}
    </div>
  )
}
