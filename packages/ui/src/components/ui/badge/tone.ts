export type BadgeTone = 'success' | 'danger' | 'warning' | 'info' | 'muted'

const badgeToneClasses: Record<BadgeTone, string> = {
  success: 'border-chart-3/30 bg-chart-3/10 text-chart-3',
  danger: 'border-destructive/30 bg-destructive/10 text-destructive',
  warning: 'border-chart-4/30 bg-chart-4/10 text-chart-4',
  info: 'border-primary/30 bg-primary/10 text-primary',
  muted: 'border-muted-foreground/20 text-muted-foreground',
}

export function badgeToneClass(tone: BadgeTone) {
  return badgeToneClasses[tone]
}
