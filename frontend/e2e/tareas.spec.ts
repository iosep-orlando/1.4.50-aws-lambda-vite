import { expect, test } from '@playwright/test'

test('ciclo completo: crear, marcar, filtrar, editar y borrar', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('No hay tareas. Anotá la primera arriba.')).toBeVisible()

  const campo = page.getByLabel('Nueva tarea')
  for (const titulo of ['Pagar la luz', 'Comprar yerba', 'Llamar a mamá']) {
    await campo.fill(titulo)
    await campo.press('Enter')
    await expect(page.getByRole('listitem').filter({ hasText: titulo })).toBeVisible()
  }
  await expect(page.getByText('Quedan 3 de 3.')).toBeVisible()

  await page.getByRole('checkbox', { name: 'Marcar «Comprar yerba» como hecha' }).check()
  await expect(page.getByText('Quedan 2 de 3.')).toBeVisible()

  await page.getByRole('button', { name: 'Hechas 1' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('button', { name: 'Todas 3' }).click()

  await page.getByText('Pagar la luz').dblclick()
  await page.getByLabel('Editar tarea').fill('Pagar la luz y el gas')
  await page.getByLabel('Editar tarea').press('Enter')
  await expect(page.getByText('Pagar la luz y el gas')).toBeVisible()

  await page.getByText('Llamar a mamá').hover()
  await page.getByRole('button', { name: 'Borrar «Llamar a mamá»' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(2)

  // Todo quedó guardado en la API: al recargar se ve igual.
  await page.reload()
  await expect(page.getByText('Queda 1 de 2.')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Marcar «Comprar yerba» como pendiente' })).toBeChecked()
})

test('la API rechaza un título demasiado largo y la app lo explica', async ({ page, request }) => {
  const res = await request.post('http://localhost:8100/tasks', { data: { title: 'x'.repeat(201) } })
  expect(res.status()).toBe(400)
  expect((await res.json()).error).toContain('200 caracteres')
  await page.goto('/')
  await expect(page.getByLabel('Nueva tarea')).toHaveAttribute('maxlength', '200')
})
