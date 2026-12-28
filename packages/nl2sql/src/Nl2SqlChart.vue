<script setup lang="ts">
import { computed } from 'vue'

export type Nl2SqlChartSpec =
  | {
      type: 'line' | 'bar'
      xKey: string
      yKeys: string[]
      points: Array<Record<string, string | number | null>>
    }
  | {
      type: 'metric'
      metrics: Array<{ key: string; value: number }>
    }

const props = defineProps<{
  spec: Nl2SqlChartSpec
}>()

const PALETTE = ['hsl(var(--primary))', '#0ea5e9', '#10b981', '#f59e0b']

const SVG_WIDTH = 640
const SVG_HEIGHT = 220
const PAD = { top: 18, right: 20, bottom: 38, left: 48 }
const CHART_W = SVG_WIDTH - PAD.left - PAD.right
const CHART_H = SVG_HEIGHT - PAD.top - PAD.bottom

const maxValue = computed(() => {
  if (props.spec.type === 'metric') return 1
  let max = 0
  for (const point of props.spec.points) {
    for (const key of props.spec.yKeys) {
      const value = Number(point[key] ?? 0)
      if (Number.isFinite(value) && value > max) max = value
    }
  }
  return max > 0 ? max : 1
})

function formatValue(value: number) {
  if (Math.abs(value) >= 10_000) return `${(value / 1000).toFixed(1)}k`
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

function linePoints(yKey: string) {
  if (props.spec.type !== 'line') return ''
  const count = props.spec.points.length
  const step = count > 1 ? CHART_W / (count - 1) : 0
  return props.spec.points
    .map((point, index) => {
      const val = Number(point[yKey] ?? 0)
      const x = PAD.left + index * step
      const y = PAD.top + CHART_H - (Math.max(0, val) / maxValue.value) * CHART_H
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

function xLabel(index: number) {
  if (props.spec.type === 'metric') return ''
  const raw = props.spec.points[index]?.[props.spec.xKey]
  const text = raw === null || raw === undefined ? '' : String(raw)
  return text.length > 10 ? `${text.slice(0, 9)}…` : text
}
</script>

<template>
  <div v-if="spec.type === 'metric'" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    <div
      v-for="metric in spec.metrics"
      :key="metric.key"
      class="rounded-md border bg-card p-3 shadow-xs"
    >
      <div class="truncate text-xs text-muted-foreground">{{ metric.key }}</div>
      <div class="mt-1 text-2xl font-semibold tabular-nums">{{ formatValue(metric.value) }}</div>
    </div>
  </div>

  <div v-else class="rounded-md border bg-card p-3">
    <div class="mb-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      <div v-for="(key, index) in spec.yKeys" :key="key" class="flex items-center gap-1.5">
        <span
          class="inline-block size-2.5 rounded-full"
          :style="{ backgroundColor: PALETTE[index % PALETTE.length] }"
        />
        <span>{{ key }}</span>
      </div>
    </div>

    <svg
      :viewBox="`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`"
      class="h-auto w-full"
      role="img"
      :aria-label="`${spec.type} chart by ${spec.xKey}`"
    >
      <!-- Baseline -->
      <line
        :x1="PAD.left"
        :y1="PAD.top + CHART_H"
        :x2="PAD.left + CHART_W"
        :y2="PAD.top + CHART_H"
        stroke="currentColor"
        class="text-border"
      />
      <text
        :x="PAD.left - 6"
        :y="PAD.top + 4"
        text-anchor="end"
        class="fill-muted-foreground text-[10px]"
      >
        {{ formatValue(maxValue) }}
      </text>
      <text
        :x="PAD.left - 6"
        :y="PAD.top + CHART_H"
        text-anchor="end"
        class="fill-muted-foreground text-[10px]"
      >
        0
      </text>

      <!-- Line chart -->
      <template v-if="spec.type === 'line'">
        <polyline
          v-for="(key, seriesIndex) in spec.yKeys"
          :key="key"
          fill="none"
          :stroke="PALETTE[seriesIndex % PALETTE.length]"
          stroke-width="2"
          stroke-linejoin="round"
          stroke-linecap="round"
          :points="linePoints(key)"
        />
        <text
          v-for="(_, index) in spec.points"
          :key="`lx-${index}`"
          :x="
            PAD.left +
            (spec.points.length > 1 ? (index * CHART_W) / (spec.points.length - 1) : CHART_W / 2)
          "
          :y="SVG_HEIGHT - 12"
          text-anchor="middle"
          class="fill-muted-foreground text-[10px]"
        >
          {{
            spec.points.length <= 8 ||
            index === 0 ||
            index === spec.points.length - 1 ||
            index % Math.ceil(spec.points.length / 6) === 0
              ? xLabel(index)
              : ''
          }}
        </text>
      </template>

      <!-- Bar chart -->
      <template v-else>
        <g v-for="(point, pIndex) in spec.points" :key="`bg-${pIndex}`">
          <rect
            v-for="(key, sIndex) in spec.yKeys"
            :key="key"
            :x="
              PAD.left +
              (pIndex * CHART_W) / spec.points.length +
              (CHART_W / spec.points.length) * 0.15 +
              (sIndex * ((CHART_W / spec.points.length) * 0.7)) / spec.yKeys.length
            "
            :y="PAD.top + CHART_H - (Math.max(0, Number(point[key] ?? 0)) / maxValue) * CHART_H"
            :width="Math.max(4, ((CHART_W / spec.points.length) * 0.7) / spec.yKeys.length - 2)"
            :height="(Math.max(0, Number(point[key] ?? 0)) / maxValue) * CHART_H"
            rx="2"
            :fill="PALETTE[sIndex % PALETTE.length]"
          />
          <text
            :x="PAD.left + ((pIndex + 0.5) * CHART_W) / spec.points.length"
            :y="SVG_HEIGHT - 12"
            text-anchor="middle"
            class="fill-muted-foreground text-[10px]"
          >
            {{ xLabel(pIndex) }}
          </text>
        </g>
      </template>
    </svg>
  </div>
</template>
