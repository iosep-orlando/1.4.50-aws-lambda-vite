import { useEffect, useState } from 'react'
import { api } from './api'
import type { Task } from './types'

type Status = 'cargando' | 'listo' | 'error'

const message = (e: unknown) => (e instanceof Error ? e.message : 'Algo salió mal.')

/** Estado de la lista y las operaciones contra la API. */
export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [status, setStatus] = useState<Status>('cargando')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())

  const mark = (id: string, on: boolean) =>
    setBusy((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const loaded = (list: Task[]) => {
    setTasks(list)
    setStatus('listo')
  }
  const failed = (e: unknown) => {
    setLoadError(message(e))
    setStatus('error')
  }

  // Carga inicial: el estado ya arranca en "cargando". Si el componente se
  // desmonta antes de que responda la API, la respuesta se descarta.
  useEffect(() => {
    let alive = true
    api.list().then(
      (list) => alive && loaded(list),
      (e) => alive && failed(e),
    )
    return () => {
      alive = false
    }
  }, [])

  /** Reintentar después de un error de carga. */
  async function load() {
    setStatus('cargando')
    setLoadError(null)
    try {
      loaded(await api.list())
    } catch (e) {
      failed(e)
    }
  }

  const replace = (task: Task) => setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)))

  /** Crea una tarea. Devuelve true si salió bien (el formulario se vacía solo entonces). */
  async function add(title: string): Promise<boolean> {
    setActionError(null)
    try {
      const task = await api.create(title)
      setTasks((prev) => [...prev, task])
      return true
    } catch (e) {
      setActionError(message(e))
      return false
    }
  }

  // Marcar y borrar son optimistas: la pantalla cambia al instante y, si la API
  // falla, vuelve al estado anterior y se avisa.
  async function toggle(task: Task) {
    setActionError(null)
    replace({ ...task, completed: !task.completed })
    mark(task.id, true)
    try {
      replace(await api.update(task.id, { completed: !task.completed }))
    } catch (e) {
      replace(task)
      setActionError(message(e))
    } finally {
      mark(task.id, false)
    }
  }

  async function rename(task: Task, title: string): Promise<boolean> {
    setActionError(null)
    mark(task.id, true)
    try {
      replace(await api.update(task.id, { title }))
      return true
    } catch (e) {
      setActionError(message(e))
      return false
    } finally {
      mark(task.id, false)
    }
  }

  async function remove(task: Task) {
    setActionError(null)
    const index = tasks.findIndex((t) => t.id === task.id)
    setTasks((prev) => prev.filter((t) => t.id !== task.id))
    try {
      await api.remove(task.id)
    } catch (e) {
      // Vuelve a su lugar original en la lista.
      setTasks((prev) => (prev.some((t) => t.id === task.id) ? prev : [...prev.slice(0, index), task, ...prev.slice(index)]))
      setActionError(message(e))
    }
  }

  return {
    tasks,
    status,
    loadError,
    actionError,
    busy,
    load,
    add,
    toggle,
    rename,
    remove,
    dismissError: () => setActionError(null),
  }
}
