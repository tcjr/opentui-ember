const idCounter = new Map<string, number>()

export function getNextId(elementType: string): string {
  const next = (idCounter.get(elementType) ?? 0) + 1
  idCounter.set(elementType, next)
  return `${elementType}-${next}`
}
