import { formatDateOnly, formatDateTime, formatDateValue } from '@api-starter-kit/ui/lib/format'

export function useDateFormat() {
  return {
    formatDate: formatDateValue,
    formatDateOnly,
    formatDateTime,
  }
}
