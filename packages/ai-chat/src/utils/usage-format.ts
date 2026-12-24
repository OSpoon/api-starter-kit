export function formatUsageTokenCount(value: number, locale?: string): string {
  return new Intl.NumberFormat(locale).format(value)
}

export function formatUsageCurrency(
  value: number,
  options: {
    locale?: string
    currency?: string
    minimumFractionDigits?: number
    maximumFractionDigits?: number
  } = {}
): string {
  return new Intl.NumberFormat(options.locale, {
    style: 'currency',
    currency: options.currency ?? 'USD',
    ...(options.minimumFractionDigits !== undefined
      ? { minimumFractionDigits: options.minimumFractionDigits }
      : {}),
    ...(options.maximumFractionDigits !== undefined
      ? { maximumFractionDigits: options.maximumFractionDigits }
      : {}),
  }).format(value)
}
