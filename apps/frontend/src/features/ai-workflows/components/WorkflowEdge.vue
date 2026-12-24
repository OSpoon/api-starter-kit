<script setup lang="ts">
import { BaseEdge, BezierEdge, type EdgeProps, useVueFlow } from '@vue-flow/core'
import { computed } from 'vue'

const props = defineProps<EdgeProps>()
const { getNodes, getEdges } = useVueFlow()
const isReturn = computed(() => props.targetX <= props.sourceX)
const routeLane = computed(() =>
  Math.max(
    0,
    getEdges.value
      .filter((edge) =>
        isReturn.value
          ? edge.sourceNode.computedPosition.x >= edge.targetNode.computedPosition.x
          : edge.targetNode.computedPosition.x -
              edge.sourceNode.computedPosition.x -
              edge.sourceNode.dimensions.width >
            240
      )
      .findIndex((edge) => edge.id === props.id)
  )
)
const routeY = computed(() =>
  isReturn.value
    ? Math.max(
        props.sourceY,
        props.targetY,
        ...getNodes.value.map((node) => node.computedPosition.y + node.dimensions.height)
      ) +
      60 +
      routeLane.value * 28
    : Math.min(
        props.sourceY,
        props.targetY,
        ...getNodes.value.map((node) => node.computedPosition.y)
      ) -
      60 -
      routeLane.value * 28
)
const path = computed(() => {
  const right = props.sourceX + 32 + routeLane.value * 12
  const left = props.targetX - 32 - routeLane.value * 12
  return `M ${props.sourceX} ${props.sourceY} H ${right} V ${routeY.value} H ${left} V ${props.targetY} H ${props.targetX}`
})
</script>

<template>
  <BezierEdge
    v-if="targetX > sourceX && targetX - sourceX <= 240"
    v-bind="props"
    :interaction-width="interactionWidth ?? 20"
  />
  <BaseEdge
    v-else
    :id="id"
    :path="path"
    :style="style"
    :marker-start="markerStart"
    :marker-end="markerEnd"
    :label="label"
    :label-x="(sourceX + targetX) / 2"
    :label-y="routeY"
    :interaction-width="interactionWidth ?? 20"
  />
</template>
