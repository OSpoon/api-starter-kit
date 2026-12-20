export type Period = 'AM' | 'PM'
export type TimePickerType = 'hours' | 'minutes' | 'seconds' | '12hours'

type NumberBounds = { min?: number; max: number; loop?: boolean }

function getValidNumber(value: string, { min = 0, max, loop = false }: NumberBounds) {
  let number = Number.parseInt(value, 10)
  if (Number.isNaN(number)) return '00'

  if (loop) {
    if (number > max) number = min
    if (number < min) number = max
  } else {
    number = Math.max(min, Math.min(number, max))
  }

  return String(number).padStart(2, '0')
}

function getValidHour(value: string) {
  return getValidNumber(value, { max: 23 })
}

function getValid12Hour(value: string) {
  return getValidNumber(value, { min: 1, max: 12 })
}

function getValidMinuteOrSecond(value: string) {
  return getValidNumber(value, { max: 59 })
}

export function getDateByType(date: Date, type: TimePickerType) {
  switch (type) {
    case 'hours':
      return getValidHour(String(date.getHours()))
    case '12hours':
      return getValid12Hour(display12HourValue(date.getHours()))
    case 'minutes':
      return getValidMinuteOrSecond(String(date.getMinutes()))
    case 'seconds':
      return getValidMinuteOrSecond(String(date.getSeconds()))
  }
}

export function setDateByType(date: Date, value: string, type: TimePickerType, period?: Period) {
  const next = new Date(date)

  switch (type) {
    case 'hours':
      next.setHours(Number(getValidHour(value)))
      break
    case '12hours':
      if (period) {
        next.setHours(convert12HourTo24Hour(Number(getValid12Hour(value)), period))
      }
      break
    case 'minutes':
      next.setMinutes(Number(getValidMinuteOrSecond(value)))
      break
    case 'seconds':
      next.setSeconds(Number(getValidMinuteOrSecond(value)))
      break
  }

  return next
}

export function getArrowByType(value: string, step: number, type: TimePickerType) {
  const bounds =
    type === 'hours'
      ? { min: 0, max: 23 }
      : type === '12hours'
        ? { min: 1, max: 12 }
        : { min: 0, max: 59 }

  return getValidNumber(String(Number.parseInt(value, 10) + step), { ...bounds, loop: true })
}

export function display12HourValue(hours: number) {
  return String(hours % 12 || 12).padStart(2, '0')
}

export function convert12HourTo24Hour(hour: number, period: Period) {
  return (hour % 12) + (period === 'PM' ? 12 : 0)
}
