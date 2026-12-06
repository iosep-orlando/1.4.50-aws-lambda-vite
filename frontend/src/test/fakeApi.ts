import { vi } from 'vitest'
import type { Task } from '../types'

/** Un `fetch` falso que se comporta como la Lambda, con las tareas en memoria. */
export function fakeApi(initial: Partial<Task>[] = []) {
  let n = 0
  const tasks: Task[] = initial.map((t) => ({
    id: t.id ?? `id-${++n}`,
    title: t.title ?? 'Tarea',
    completed: t.completed ?? false,
    createdAt: '2026-12-06T10:00:00.000Z',
    updatedAt: '2026-12-06T10:00:00.000Z',
  }))
  const state = { failNext: null as null | { status: number; error: string } | 'red' }

  const json = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = init?.method ?? 'GET'
    if (state.failNext) {
      const fail = state.failNext
      state.failNext = null
      if (fail === 'red') throw new TypeError('Failed to fetch')
      return json(fail.status, { error: fail.error })
    }
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    const match = url.pathname.match(/^\/tasks\/(.+)$/)
    if (url.pathname === '/tasks' && method === 'GET') return json(200, tasks)
    if (url.pathname === '/tasks' && method === 'POST') {
      const task: Task = {
        id: `id-${++n}`,
        title: body.title,
        completed: false,
        createdAt: '2026-12-06T11:00:00.000Z',
        updatedAt: '2026-12-06T11:00:00.000Z',
      }
      tasks.push(task)
      return json(201, task)
    }
    if (match) {
      const i = tasks.findIndex((t) => t.id === decodeURIComponent(match[1]))
      if (i < 0) return json(404, { error: 'No existe esa tarea.' })
      if (method === 'PUT') {
        tasks[i] = { ...tasks[i], ...body, updatedAt: '2026-12-06T12:00:00.000Z' }
        return json(200, tasks[i])
      }
      if (method === 'DELETE') {
        tasks.splice(i, 1)
        return new Response(null, { status: 204 })
      }
    }
    return json(404, { error: 'Ruta no encontrada.' })
  })

  vi.stubGlobal('fetch', fetchMock)
  return { tasks, fetchMock, state }
}
