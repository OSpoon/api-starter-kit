export function clampLimit(value: unknown, fallback = 50, max = 200) {
  const parsed = Number(value ?? fallback)
  if (!Number.isFinite(parsed)) {
    return fallback
  }

  return Math.min(Math.max(Math.floor(parsed), 1), max)
}

export function paginateItems<T>(items: T[], page: number, limit: number) {
  const total = items.length
  const lastPage = Math.max(1, Math.ceil(total / limit))
  const currentPage = Math.min(Math.max(1, Math.floor(page)), lastPage)
  return {
    items: items.slice((currentPage - 1) * limit, currentPage * limit),
    meta: { total, perPage: limit, currentPage, lastPage },
  }
}
