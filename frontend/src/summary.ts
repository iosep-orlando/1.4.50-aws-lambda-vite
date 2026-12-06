/** La frase bajo el título: cuántas quedan del total. */
export function summary(pending: number, total: number): string {
  if (total === 0) return 'La lista está vacía.'
  if (pending === 0) return `Terminaste las ${total}.`
  return pending === 1 ? `Queda 1 de ${total}.` : `Quedan ${pending} de ${total}.`
}
