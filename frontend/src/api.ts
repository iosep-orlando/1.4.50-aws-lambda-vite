import type { Task } from './types'

/** Error de la API con un mensaje listo para mostrar. */
export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function apiBase(raw: string | undefined = import.meta.env.VITE_API_URL): string {
  if (!raw) throw new ApiError(0, 'Falta configurar VITE_API_URL con la URL de la API.')
  return raw.replace(/\/+$/, '')
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = apiBase() + path
  let res: Response
  try {
    res = await fetch(url, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    })
  } catch {
    throw new ApiError(0, 'No se pudo conectar con la API. Revisá tu conexión.')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const message = data && typeof data.error === 'string' ? data.error : `La API respondió ${res.status}.`
    throw new ApiError(res.status, message)
  }
  return data as T
}

export const api = {
  list: () => request<Task[]>('/tasks'),
  create: (title: string) => request<Task>('/tasks', { method: 'POST', body: JSON.stringify({ title }) }),
  update: (id: string, changes: Partial<Pick<Task, 'title' | 'completed'>>) =>
    request<Task>(`/tasks/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(changes) }),
  remove: (id: string) => request<void>(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
