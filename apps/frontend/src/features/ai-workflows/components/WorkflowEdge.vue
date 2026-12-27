<script setup lang="ts">
import { BaseEdge, BezierEdge, type EdgeProps, useVueFlow } from '@vue-flow/core'
import { computed } from 'vue'

const props = defineProps<EdgeProps>()
const { getNodes, getEdges } = useVueFlow()
function direct(from: number, to: number) {
  return to > from && to - from <= 240
}

function below(handle: string | null | undefined, backwards: boolean) {
  return handle === 'false' || handle === 'error' || backwards
}

const route = computed(() => {
  const { sourceX: sx, sourceY: sy, targetX: tx, targetY: ty } = props
  const lower = below(props.sourceHandleId, tx <= sx)
  // Disjoint spans can share a lane on the same side of the canvas.
  let lane = 0
  for (const edge of getEdges.value) {
    if (edge.id === props.id) break
    const from = edge.sourceNode.computedPosition.x + edge.sourceNode.dimensions.width
    const to = edge.targetNode.computedPosition.x
    if (direct(from, to) || below(edge.sourceHandle, to <= from) !== lower) continue
    if (Math.max(from, to) < Math.min(sx, tx) || Math.min(from, to) > Math.max(sx, tx)) continue
    lane++
  }
  const clearance = 100 + lane * 72
  const y = lower
    ? Math.max(sy, ty, ...getNodes.value.map((n) => n.computedPosition.y + n.dimensions.height)) +
      clearance
    : Math.min(sy, ty, ...getNodes.value.map((n) => n.computedPosition.y)) - clearance
  const mid = (sx + tx) / 2
  const bend = Math.min(80, 52 + lane * 12)
  const right = sx + bend
  const left = tx - bend
  const shoulder = y + (lower ? -64 : 64)
  // Use vertical tangents beside cards and a horizontal tangent under the label.
  const path = [
    `M ${sx} ${sy}`,
    `C ${right} ${sy} ${right} ${(sy + shoulder) / 2} ${right} ${shoulder}`,
    `C ${right} ${y} ${(right + mid) / 2} ${y} ${mid} ${y}`,
    `C ${(left + mid) / 2} ${y} ${left} ${y} ${left} ${shoulder}`,
    `C ${left} ${(ty + shoulder) / 2} ${left} ${ty} ${tx} ${ty}`,
  ].join(' ')
  return { path, y }
})
</script>

<template>
  <BezierEdge v-if="targetX > sourceX" v-bind="props" :interaction-width="interactionWidth ?? 20" />
  <BaseEdge
    v-else
    :id="id"
    :path="route.path"
    :style="style"
    :marker-start="markerStart"
    :marker-end="markerEnd"
    :label="label"
    :label-x="(sourceX + targetX) / 2"
    :label-y="route.y"
    :interaction-width="interactionWidth ?? 20"
  />
</template>
