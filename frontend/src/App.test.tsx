import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { summary } from './summary'
import { fakeApi } from './test/fakeApi'

beforeEach(() => vi.stubEnv('VITE_API_URL', 'https://api.test'))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const lista = () => screen.getByRole('list')
const fila = (titulo: string) => screen.getByText(titulo).closest('li') as HTMLElement

describe('App', () => {
  it('muestra el estado de carga y después las tareas', async () => {
    fakeApi([{ title: 'Pagar la luz' }, { title: 'Regar las plantas', completed: true }])
    render(<App />)
    expect(screen.getByText('Cargando tareas…')).toBeInTheDocument()
    expect(await screen.findByText('Pagar la luz')).toBeInTheDocument()
    expect(screen.getByText('Queda 1 de 2.')).toBeInTheDocument()
  })

  it('crea una tarea y vacía el campo', async () => {
    const { tasks } = fakeApi()
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByText('No hay tareas. Anotá la primera arriba.')).toBeInTheDocument()
    const campo = screen.getByLabelText('Nueva tarea')
    expect(screen.getByRole('button', { name: 'Anotar' })).toBeDisabled()
    await user.type(campo, '  Comprar yerba  {Enter}')
    expect(await within(lista()).findByText('Comprar yerba')).toBeInTheDocument()
    expect(campo).toHaveValue('')
    expect(tasks[0].title).toBe('Comprar yerba')
  })

  it('marca como hecha y la vuelve a pendiente', async () => {
    const { tasks } = fakeApi([{ title: 'Pagar la luz' }])
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('checkbox', { name: 'Marcar «Pagar la luz» como hecha' }))
    await waitFor(() => expect(tasks[0].completed).toBe(true))
    expect(screen.getByText('Terminaste las 1.')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Marcar «Pagar la luz» como pendiente' }))
    await waitFor(() => expect(tasks[0].completed).toBe(false))
  })

  it('filtra por pendientes y hechas con sus contadores', async () => {
    fakeApi([{ title: 'Uno' }, { title: 'Dos', completed: true }, { title: 'Tres' }])
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Uno')
    await user.click(screen.getByRole('button', { name: 'Hechas 1' }))
    expect(within(lista()).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByText('Dos')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Pendientes 2' }))
    expect(screen.queryByText('Dos')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pendientes 2' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('checkbox', { name: 'Marcar «Uno» como hecha' }))
    await user.click(screen.getByRole('checkbox', { name: 'Marcar «Tres» como hecha' }))
    expect(await screen.findByText('No queda nada pendiente.')).toBeInTheDocument()
  })

  it('edita con doble clic: Enter guarda y Escape cancela', async () => {
    const { tasks } = fakeApi([{ title: 'Pagar la luz' }])
    const user = userEvent.setup()
    render(<App />)
    await user.dblClick(await screen.findByText('Pagar la luz'))
    const editor = screen.getByLabelText('Editar tarea')
    expect(editor).toHaveFocus()
    await user.clear(editor)
    await user.type(editor, 'Pagar la luz y el gas{Enter}')
    expect(await screen.findByText('Pagar la luz y el gas')).toBeInTheDocument()
    expect(tasks[0].title).toBe('Pagar la luz y el gas')

    await user.dblClick(screen.getByText('Pagar la luz y el gas'))
    await user.type(screen.getByLabelText('Editar tarea'), ' no se guarda{Escape}')
    expect(screen.getByText('Pagar la luz y el gas')).toBeInTheDocument()
    expect(tasks[0].title).toBe('Pagar la luz y el gas')
  })

  it('el botón Editar abre el mismo editor y dejarlo vacío no cambia nada', async () => {
    const { fetchMock } = fakeApi([{ title: 'Pagar la luz' }])
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Editar «Pagar la luz»' }))
    await user.clear(screen.getByLabelText('Editar tarea'))
    await user.tab() // al perder el foco se intenta guardar: vacío se descarta
    expect(screen.getByText('Pagar la luz')).toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0)
  })

  it('borra una tarea', async () => {
    const { tasks } = fakeApi([{ title: 'Pagar la luz' }, { title: 'Llamar a mamá' }])
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Borrar «Pagar la luz»' }))
    expect(screen.queryByText('Pagar la luz')).not.toBeInTheDocument()
    await waitFor(() => expect(tasks).toHaveLength(1))
  })

  it('si falla un cambio, vuelve atrás y lo avisa', async () => {
    const { state } = fakeApi([{ title: 'Pagar la luz' }, { title: 'Llamar a mamá' }])
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Pagar la luz')

    state.failNext = { status: 500, error: 'Error interno. Probá de nuevo en un momento.' }
    await user.click(screen.getByRole('checkbox', { name: 'Marcar «Pagar la luz» como hecha' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno')
    expect(screen.getByRole('checkbox', { name: 'Marcar «Pagar la luz» como hecha' })).not.toBeChecked()

    state.failNext = 'red'
    await user.click(screen.getByRole('button', { name: 'Borrar «Pagar la luz»' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar')
    expect(within(lista()).getAllByRole('listitem')[0]).toHaveTextContent('Pagar la luz') // vuelve a su lugar

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('si falla crear o renombrar, conserva lo escrito', async () => {
    const { state } = fakeApi([{ title: 'Pagar la luz' }])
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Pagar la luz')
    state.failNext = { status: 400, error: 'El título admite hasta 200 caracteres.' }
    await user.type(screen.getByLabelText('Nueva tarea'), 'Algo{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('200 caracteres')
    expect(screen.getByLabelText('Nueva tarea')).toHaveValue('Algo')

    state.failNext = { status: 404, error: 'No existe esa tarea.' }
    await user.dblClick(screen.getByText('Pagar la luz'))
    await user.type(screen.getByLabelText('Editar tarea'), '!{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('No existe esa tarea.')
    expect(screen.getByLabelText('Editar tarea')).toHaveValue('Pagar la luz!')
  })

  it('si no carga, muestra el error y deja reintentar', async () => {
    const { state } = fakeApi([{ title: 'Pagar la luz' }])
    state.failNext = 'red'
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByText('No se pudieron cargar las tareas.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Pagar la luz')).toBeInTheDocument()
    expect(fila('Pagar la luz')).toBeInTheDocument()
  })
})

describe('summary', () => {
  it('arma la frase según cuántas quedan', () => {
    expect(summary(0, 0)).toBe('La lista está vacía.')
    expect(summary(0, 3)).toBe('Terminaste las 3.')
    expect(summary(1, 3)).toBe('Queda 1 de 3.')
    expect(summary(2, 3)).toBe('Quedan 2 de 3.')
  })
})
