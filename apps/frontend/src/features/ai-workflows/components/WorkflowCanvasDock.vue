<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@api-starter-kit/ui/dropdown-menu'
import {
  History,
  LayoutGrid,
  Loader2,
  Maximize2,
  Play,
  Plus,
  Power,
  Redo2,
  Rocket,
  Save,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from '@lucide/vue'
import { useI18n } from 'vue-i18n'

import type { AiWorkflowItem, WorkflowNodeType } from '../api'
import type { WorkflowNodeMenuItem } from './WorkflowContextMenu.vue'

defineProps<{
  workflowStatus: AiWorkflowItem['status'] | null
  nodeMenuItems: WorkflowNodeMenuItem[]
  canManage: boolean
  canRun: boolean
  running: boolean
  saving: boolean
  publishing: boolean
  isDirty: boolean
  hasUnpublishedChanges: boolean
  canUndo: boolean
  canRedo: boolean
  canDelete: boolean
}>()

const emit = defineEmits<{
  addNode: [type: WorkflowNodeType, label: string]
  undo: []
  redo: []
  deleteSelection: []
  autoLayout: []
  zoomOut: []
  zoomIn: []
  fitView: []
  toggleStatus: []
  save: []
  publish: []
  toggleVersions: []
  run: []
}>()

const { t } = useI18n()
</script>

<template>
  <div
    class="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border bg-card/95 p-1.5 shadow-lg backdrop-blur"
  >
    <DropdownMenu v-if="canManage">
      <DropdownMenuTrigger as-child>
        <Button
          type="button"
          size="icon"
          class="size-8 rounded-full"
          :disabled="running"
          :title="t('ai_workflows.canvas.add_node')"
          :aria-label="t('ai_workflows.canvas.add_node')"
        >
          <Plus class="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" class="w-44">
        <DropdownMenuItem
          v-for="item in nodeMenuItems"
          :key="item.type"
          @click="emit('addNode', item.type, item.label)"
        >
          <component :is="item.icon" class="mr-2 size-3.5 text-muted-foreground" />
          <span>{{ item.label }}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>

    <div v-if="canManage" class="mx-0.5 h-4 w-px bg-border" />

    <Button
      v-if="canManage"
      type="button"
      size="icon"
      variant="ghost"
      class="size-8 rounded-full"
      :disabled="running || !canUndo"
      :title="t('ai_workflows.canvas.undo')"
      :aria-label="t('ai_workflows.canvas.undo')"
      @click="emit('undo')"
    >
      <Undo2 class="size-4" />
    </Button>
    <Button
      v-if="canManage"
      type="button"
      size="icon"
      variant="ghost"
      class="size-8 rounded-full"
      :disabled="running || !canRedo"
      :title="t('ai_workflows.canvas.redo')"
      :aria-label="t('ai_workflows.canvas.redo')"
      @click="emit('redo')"
    >
      <Redo2 class="size-4" />
    </Button>

    <Button
      v-if="canManage && canDelete"
      type="button"
      size="icon"
      variant="ghost"
      class="size-8 rounded-full text-destructive"
      :disabled="running"
      :title="t('ai_workflows.canvas.delete_selection')"
      :aria-label="t('ai_workflows.canvas.delete_selection')"
      @click="emit('deleteSelection')"
    >
      <Trash2 class="size-4" />
    </Button>

    <div class="mx-0.5 h-4 w-px bg-border" />

    <Button
      v-if="canManage"
      type="button"
      size="icon"
      variant="ghost"
      class="size-8 rounded-full"
      :disabled="running"
      :title="t('ai_workflows.canvas.auto_layout')"
      :aria-label="t('ai_workflows.canvas.auto_layout')"
      @click="emit('autoLayout')"
    >
      <LayoutGrid class="size-4" />
    </Button>
    <Button
      type="button"
      size="icon"
      variant="ghost"
      class="size-8 rounded-full"
      :title="t('ai_workflows.canvas.zoom_out')"
      :aria-label="t('ai_workflows.canvas.zoom_out')"
      @click="emit('zoomOut')"
    >
      <ZoomOut class="size-4" />
    </Button>
    <Button
      type="button"
      size="icon"
      variant="ghost"
      class="size-8 rounded-full"
      :title="t('ai_workflows.canvas.zoom_in')"
      :aria-label="t('ai_workflows.canvas.zoom_in')"
      @click="emit('zoomIn')"
    >
      <ZoomIn class="size-4" />
    </Button>
    <Button
      type="button"
      size="icon"
      variant="ghost"
      class="size-8 rounded-full"
      :title="t('ai_workflows.canvas.fit_view')"
      :aria-label="t('ai_workflows.canvas.fit_view')"
      @click="emit('fitView')"
    >
      <Maximize2 class="size-4" />
    </Button>

    <div class="mx-0.5 h-4 w-px bg-border" />

    <Button
      type="button"
      size="icon"
      variant="ghost"
      class="size-8 rounded-full"
      :title="t('ai_workflows.canvas.versions_title')"
      :aria-label="t('ai_workflows.canvas.versions_title')"
      @click="emit('toggleVersions')"
    >
      <History class="size-4" />
    </Button>
    <Button
      v-if="workflowStatus && canManage"
      type="button"
      size="icon"
      variant="ghost"
      class="size-8 rounded-full"
      :disabled="running"
      :class="workflowStatus === 'enabled' ? 'text-emerald-600' : 'text-muted-foreground'"
      :title="
        workflowStatus === 'enabled'
          ? t('ai_workflows.status_enabled')
          : t('ai_workflows.status_disabled')
      "
      :aria-label="
        workflowStatus === 'enabled'
          ? t('ai_workflows.status_enabled')
          : t('ai_workflows.status_disabled')
      "
      @click="emit('toggleStatus')"
    >
      <Power class="size-4" />
    </Button>
    <Button
      v-if="canManage"
      type="button"
      size="icon"
      variant="ghost"
      class="relative size-8 rounded-full"
      :disabled="saving || running"
      :title="isDirty ? t('ai_workflows.canvas.unsaved_dot') : t('ai_workflows.canvas.save_draft')"
      :aria-label="t('ai_workflows.canvas.save_draft')"
      @click="emit('save')"
    >
      <Save class="size-4" />
      <span v-if="isDirty" class="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-amber-500" />
    </Button>
    <Button
      v-if="canManage"
      type="button"
      size="icon"
      variant="ghost"
      class="relative size-8 rounded-full"
      :disabled="publishing || running"
      :title="
        hasUnpublishedChanges
          ? t('ai_workflows.canvas.publish_snapshot_pending')
          : t('ai_workflows.canvas.publish_snapshot')
      "
      :aria-label="t('ai_workflows.canvas.publish_snapshot')"
      @click="emit('publish')"
    >
      <Rocket class="size-4" />
      <span
        v-if="hasUnpublishedChanges"
        class="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-blue-500"
      />
    </Button>
    <Button
      v-if="canRun"
      type="button"
      size="icon"
      class="size-8 rounded-full"
      :disabled="running"
      :title="t('ai_workflows.run')"
      :aria-label="t('ai_workflows.run')"
      @click="emit('run')"
    >
      <Loader2 v-if="running" class="size-4 animate-spin" />
      <Play v-else class="size-4" />
    </Button>
  </div>
</template>
