import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, apiBase } from './api'
import { fakeApi } from './test/fakeApi'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('apiBase', () => {
  it('quita las barras finales de la URL de Terraform', () => {
    expect(apiBase('https://abc.execute-api.us-east-2.amazonaws.com/')).toBe(
      'https://abc.execute-api.us-east-2.amazonaws.com',
    )
  })
  it('avisa claro si falta la variable', () => {
    expect(() => apiBase('')).toThrow('VITE_API_URL')
  })
})

describe('api', () => {
  it('lista, crea, actualiza y borra contra la URL configurada', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.test/')
    const { fetchMock } = fakeApi()
    const task = await api.create('Llamar al banco')
    expect(task.title).toBe('Llamar al banco')
    expect(fetchMock).toHaveBeenLastCalledWith('https://api.test/tasks', {
      method: 'POST',
      body: JSON.stringify({ title: 'Llamar al banco' }),
      headers: { 'Content-Type': 'application/json' },
    })
    expect(await api.list()).toHaveLength(1)
    expect((await api.update(task.id, { completed: true })).completed).toBe(true)
    await expect(api.remove(task.id)).resolves.toBeUndefined()
    expect(await api.list()).toEqual([])
  })

  it('convierte los errores de la Lambda en ApiError con su mensaje', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.test')
    fakeApi()
    const err = await api.update('no-existe', { completed: true }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(404)
    expect(err.message).toBe('No existe esa tarea.')
  })

  it('da un mensaje genérico si el error no trae cuerpo y otro si no hay red', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.test')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('oops', { status: 502 })))
    await expect(api.list()).rejects.toThrow('La API respondió 502.')
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    await expect(api.list()).rejects.toThrow('No se pudo conectar con la API')
  })
})
