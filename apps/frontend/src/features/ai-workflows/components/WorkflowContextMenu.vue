<script setup lang="ts">
import { Copy, Download, LayoutGrid, Maximize2, Trash2, Upload } from '@lucide/vue'
import type { Component } from 'vue'
import { useI18n } from 'vue-i18n'

import type { WorkflowNodeType } from '../api'

export type WorkflowNodeMenuItem = {
  type: Exclude<WorkflowNodeType, 'start'>
  label: string
  icon: Component
}

export type WorkflowContextMenuState =
  | { open: false }
  | { open: true; kind: 'pane'; x: number; y: number; flowPosition: { x: number; y: number } }
  | { open: true; kind: 'node'; x: number; y: number; nodeId: string; nodeType: WorkflowNodeType }
  | { open: true; kind: 'edge'; x: number; y: number; edgeId: string }

defineProps<{
  menu: WorkflowContextMenuState
  nodeMenuItems: WorkflowNodeMenuItem[]
  canManage: boolean
}>()

const emit = defineEmits<{
  addNode: [type: WorkflowNodeType, label: string, position: { x: number; y: number }]
  autoLayout: []
  fitView: []
  exportJson: []
  importJson: []
  duplicateNode: [nodeId: string]
  deleteNode: [nodeId: string]
  deleteEdge: [edgeId: string]
}>()

const { t } = useI18n()
</script>

<template>
  <div
    v-if="
      menu.open &&
      !(menu.kind === 'node' && menu.nodeType === 'start') &&
      (canManage || menu.kind === 'pane')
    "
    class="absolute z-30 w-52 rounded-xl border bg-popover/95 p-1.5 text-popover-foreground shadow-xl backdrop-blur"
    :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
    @click.stop
  >
    <template v-if="menu.kind === 'pane'">
      <template v-if="canManage">
        <div class="px-2 py-1 text-[11px] font-medium text-muted-foreground">
          {{ t('ai_workflows.canvas.add_node_here') }}
        </div>
        <button
          v-for="item in nodeMenuItems"
          :key="item.type"
          type="button"
          class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
          @click="emit('addNode', item.type, item.label, menu.flowPosition)"
        >
          <component :is="item.icon" class="size-3.5 text-muted-foreground" />
          <span>{{ item.label }}</span>
        </button>
        <div class="my-1 border-t" />
      </template>
      <div class="px-2 py-1 text-[11px] font-medium text-muted-foreground">
        {{ t('ai_workflows.canvas.canvas_actions') }}
      </div>
      <button
        v-if="canManage"
        type="button"
        class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
        @click="emit('autoLayout')"
      >
        <LayoutGrid class="size-3.5 text-muted-foreground" />
        <span>{{ t('ai_workflows.canvas.auto_layout') }}</span>
      </button>
      <button
        type="button"
        class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
        @click="emit('fitView')"
      >
        <Maximize2 class="size-3.5 text-muted-foreground" />
        <span>{{ t('ai_workflows.canvas.fit_view') }}</span>
      </button>
      <button
        type="button"
        class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
        @click="emit('exportJson')"
      >
        <Download class="size-3.5 text-muted-foreground" />
        <span>{{ t('ai_workflows.canvas.export_json') }}</span>
      </button>
      <button
        v-if="canManage"
        type="button"
        class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
        @click="emit('importJson')"
      >
        <Upload class="size-3.5 text-muted-foreground" />
        <span>{{ t('ai_workflows.canvas.import_json') }}</span>
      </button>
    </template>

    <template v-else-if="menu.kind === 'node'">
      <button
        v-if="menu.nodeType !== 'start'"
        type="button"
        class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
        @click="emit('duplicateNode', menu.nodeId)"
      >
        <Copy class="size-3.5 text-muted-foreground" />
        <span>{{ t('ai_workflows.canvas.duplicate_node') }}</span>
      </button>
      <button
        v-if="menu.nodeType !== 'start'"
        type="button"
        class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-destructive transition-colors hover:bg-destructive/10"
        @click="emit('deleteNode', menu.nodeId)"
      >
        <Trash2 class="size-3.5" />
        <span>{{ t('ai_workflows.canvas.delete_node') }}</span>
      </button>
    </template>

    <template v-else-if="menu.kind === 'edge'">
      <button
        type="button"
        class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-destructive transition-colors hover:bg-destructive/10"
        @click="emit('deleteEdge', menu.edgeId)"
      >
        <Trash2 class="size-3.5" />
        <span>{{ t('ai_workflows.canvas.delete_edge') }}</span>
      </button>
    </template>
  </div>
</template>
