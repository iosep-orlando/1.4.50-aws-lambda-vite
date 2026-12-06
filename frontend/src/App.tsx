import { useState } from 'react'
import FilterBar from './components/FilterBar'
import TaskForm from './components/TaskForm'
import TaskItem from './components/TaskItem'
import type { Filter } from './types'
import { summary } from './summary'
import { useTasks } from './useTasks'

const EMPTY: Record<Filter, string> = {
  todas: 'No hay tareas. Anotá la primera arriba.',
  pendientes: 'No queda nada pendiente.',
  hechas: 'Todavía no terminaste ninguna.',
}

export default function App() {
  const { tasks, status, loadError, actionError, busy, load, add, toggle, rename, remove, dismissError } = useTasks()
  const [filter, setFilter] = useState<Filter>('todas')

  const pending = tasks.filter((t) => !t.completed).length
  const counts = { todas: tasks.length, pendientes: pending, hechas: tasks.length - pending }
  const visible = tasks.filter((t) => (filter === 'todas' ? true : filter === 'pendientes' ? !t.completed : t.completed))

  return (
    <main className="mx-auto max-w-2xl px-5 py-12 sm:py-20">
      <header>
        <p className="font-titulo text-lg font-semibold text-pluma">Tinta</p>
        <h1 className="mt-3 font-titulo text-4xl leading-tight font-bold sm:text-5xl">Lo que queda por hacer</h1>
        <p className="mt-3 text-grafito italic" aria-live="polite">
          {status === 'listo' ? summary(pending, tasks.length) : ' '}
        </p>
      </header>

      <section className="mt-10">
        <TaskForm onAdd={add} />
      </section>

      {actionError && (
        <div
          role="alert"
          className="mt-6 flex items-start justify-between gap-4 border-l-4 border-correccion bg-hoja px-4 py-3 text-sm"
        >
          <span>{actionError}</span>
          <button type="button" onClick={dismissError} className="shrink-0 text-grafito underline hover:text-tinta">
            Cerrar
          </button>
        </div>
      )}

      <section className="mt-10" aria-label="Tareas">
        {status === 'cargando' && (
          <div aria-busy="true" className="space-y-5 pt-2">
            <span className="sr-only">Cargando tareas…</span>
            {[70, 45, 60].map((w) => (
              <div key={w} className="flex items-center gap-4 border-b border-renglon pb-4">
                <div className="size-5 rounded-full bg-renglon" />
                <div className="h-4 animate-pulse rounded bg-renglon motion-reduce:animate-none" style={{ width: `${w}%` }} />
              </div>
            ))}
          </div>
        )}

        {status === 'error' && (
          <div role="alert" className="border-l-4 border-correccion bg-hoja px-5 py-4">
            <p className="font-semibold">No se pudieron cargar las tareas.</p>
            <p className="mt-1 text-sm text-grafito">{loadError}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 rounded-full border border-tinta px-4 py-1 text-sm hover:border-pluma hover:text-pluma"
            >
              Reintentar
            </button>
          </div>
        )}

        {status === 'listo' && (
          <>
            <FilterBar value={filter} counts={counts} onChange={setFilter} />
            {visible.length === 0 ? (
              <p className="mt-8 text-grafito italic">{EMPTY[filter]}</p>
            ) : (
              <ul className="mt-4 border-t border-renglon">
                {visible.map((task) => (
                  <TaskItem
                    key={task.id}
                    task={task}
                    busy={busy.has(task.id)}
                    onToggle={toggle}
                    onRename={rename}
                    onRemove={remove}
                  />
                ))}
              </ul>
            )}
            {tasks.length > 0 && (
              <p className="mt-6 text-sm text-grafito">Doble clic sobre una tarea para cambiarle el texto.</p>
            )}
          </>
        )}
      </section>
    </main>
  )
}
