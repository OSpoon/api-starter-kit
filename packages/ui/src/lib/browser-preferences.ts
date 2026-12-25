import type { PaginationState, VisibilityState } from '@tanstack/vue-table'
import { useLocalStorage } from '@vueuse/core'
import { computed } from 'vue'

type TablePreference = {
  columnVisibility?: VisibilityState
  pagination?: PaginationState
}

type BrowserPreferences = {
  version: 1
  locale?: string
  tables: Record<string, TablePreference>
  aiUsageReceipt?: {
    theme?: string
  }
}

const storageKey = 'api-starter-kit:preferences'
const defaultPagination: PaginationState = { pageIndex: 0, pageSize: 10 }
const preferences = useLocalStorage<BrowserPreferences>(
  storageKey,
  { version: 1, tables: {} },
  {
    mergeDefaults: true,
  }
)

function updateTablePreference(
  tableKey: string,
  update: (current: TablePreference) => TablePreference
) {
  const nextTables = { ...preferences.value.tables }
  const next = update(nextTables[tableKey] ?? {})
  const hasVisibility = Boolean(next.columnVisibility && Object.keys(next.columnVisibility).length)
  const hasPagination = Boolean(
    next.pagination &&
    (next.pagination.pageIndex !== defaultPagination.pageIndex ||
      next.pagination.pageSize !== defaultPagination.pageSize)
  )

  if (!hasVisibility && !hasPagination) {
    delete nextTables[tableKey]
  } else {
    nextTables[tableKey] = next
  }

  preferences.value = { ...preferences.value, version: 1, tables: nextTables }
}

export function getStoredLocale() {
  return preferences.value.locale ?? 'zh-CN'
}

export function setStoredLocale(locale: string) {
  preferences.value = { ...preferences.value, version: 1, locale }
}

function updateAiUsageReceiptPreference(
  update: Partial<NonNullable<BrowserPreferences['aiUsageReceipt']>>
) {
  preferences.value = {
    ...preferences.value,
    version: 1,
    aiUsageReceipt: { ...preferences.value.aiUsageReceipt, ...update },
  }
}

export function useAiUsageReceiptPreferences() {
  const theme = computed({
    get: () => preferences.value.aiUsageReceipt?.theme ?? 'classic',
    set: (value: string) => updateAiUsageReceiptPreference({ theme: value }),
  })
  return { theme }
}

export function useTablePreferences(tableKey: string) {
  const columnVisibility = computed<VisibilityState>({
    get: () => preferences.value.tables[tableKey]?.columnVisibility ?? {},
    set: (value) => {
      updateTablePreference(tableKey, (current) => ({ ...current, columnVisibility: value }))
    },
  })
  const pagination = computed<PaginationState>({
    get: () => preferences.value.tables[tableKey]?.pagination ?? defaultPagination,
    set: (value) => {
      updateTablePreference(tableKey, (current) => ({ ...current, pagination: value }))
    },
  })

  return { columnVisibility, pagination }
}
