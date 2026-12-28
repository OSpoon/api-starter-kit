<script setup lang="ts">
import {
  type AiUserMemoryCategory,
  type AiUserMemoryItem,
  createAiUserMemory,
  deleteAiUserMemory,
  listAiUserMemories,
  updateAiUserMemory,
} from '@api-starter-kit/ai-chat'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Badge } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@api-starter-kit/ui/card'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import MarkdownEditor from '@api-starter-kit/ui/common/MarkdownEditor.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import { Label } from '@api-starter-kit/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@api-starter-kit/ui/select'
import { Switch } from '@api-starter-kit/ui/switch'
import { Pencil, Plus, Trash2 } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'

const MAX_MEMORIES = 30
const MAX_CONTENT_LENGTH = 4000

const auth = useAuthStore()
const { t } = useI18n()

const items = ref<AiUserMemoryItem[]>([])
const loading = ref(false)
const saving = ref(false)
const showEditorDialog = ref(false)
const editingId = ref<number | null>(null)
const draftCategory = ref<AiUserMemoryCategory>('preference')
const draftContent = ref('')

const contentLength = computed(() => draftContent.value.length)
const isOverLimit = computed(() => contentLength.value > MAX_CONTENT_LENGTH)
const isAtLimit = computed(() => items.value.length >= MAX_MEMORIES)
const isEditing = computed(() => editingId.value !== null)

async function loadMemories() {
  loading.value = true
  try {
    items.value = await listAiUserMemories(auth.token)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('profile.ai_memory.load_failed'))
  } finally {
    loading.value = false
  }
}

function openCreateDialog() {
  editingId.value = null
  draftCategory.value = 'preference'
  draftContent.value = ''
  showEditorDialog.value = true
}

function openEditDialog(item: AiUserMemoryItem) {
  editingId.value = item.id
  draftCategory.value = item.category
  draftContent.value = item.content
  showEditorDialog.value = true
}

function summarizeContent(content: string) {
  return content.replace(/\s+/g, ' ').trim()
}

async function handleSave() {
  const content = draftContent.value.trim()
  if (!content) return
  saving.value = true
  try {
    if (editingId.value !== null) {
      const updated = await updateAiUserMemory(auth.token, editingId.value, {
        category: draftCategory.value,
        content,
      })
      items.value = items.value.map((entry) => (entry.id === updated.id ? updated : entry))
      toast.success(t('profile.ai_memory.created'))
    } else {
      const created = await createAiUserMemory(auth.token, {
        category: draftCategory.value,
        content,
        enabled: true,
      })
      items.value = [created, ...items.value]
      toast.success(t('profile.ai_memory.created'))
    }
    showEditorDialog.value = false
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('profile.ai_memory.save_failed'))
  } finally {
    saving.value = false
  }
}

async function handleToggle(item: AiUserMemoryItem, enabled: boolean) {
  try {
    const updated = await updateAiUserMemory(auth.token, item.id, { enabled })
    items.value = items.value.map((entry) => (entry.id === updated.id ? updated : entry))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('profile.ai_memory.save_failed'))
  }
}

async function handleDelete(item: AiUserMemoryItem) {
  try {
    await deleteAiUserMemory(auth.token, item.id)
    items.value = items.value.filter((entry) => entry.id !== item.id)
    toast.success(t('profile.ai_memory.deleted'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('profile.ai_memory.delete_failed'))
  }
}

function categoryLabel(category: AiUserMemoryCategory) {
  return t(`profile.ai_memory.categories.${category}`)
}

onMounted(loadMemories)
</script>

<template>
  <Card>
    <CardHeader class="flex flex-row items-center justify-between gap-4">
      <div class="min-w-0 space-y-1">
        <div class="flex items-center gap-2">
          <CardTitle>{{ t('profile.ai_memory.title') }}</CardTitle>
          <Badge variant="secondary" class="tabular-nums">
            {{ items.length }} / {{ MAX_MEMORIES }}
          </Badge>
        </div>
        <CardDescription>{{ t('profile.ai_memory.desc') }}</CardDescription>
      </div>
      <Button size="sm" class="shrink-0" :disabled="isAtLimit" @click="openCreateDialog">
        <Plus class="size-4" />
        {{ t('profile.ai_memory.add') }}
      </Button>
    </CardHeader>

    <CardContent>
      <div
        v-if="loading"
        class="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground"
      >
        {{ t('profile.ai_memory.loading') }}
      </div>
      <div
        v-else-if="!items.length"
        class="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground"
      >
        {{ t('profile.ai_memory.empty') }}
      </div>
      <div v-else class="divide-y rounded-lg border">
        <div
          v-for="item in items"
          :key="item.id"
          class="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted/30"
        >
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center gap-3 text-left"
            @click="openEditDialog(item)"
          >
            <Badge variant="outline" class="shrink-0">
              {{ categoryLabel(item.category) }}
            </Badge>
            <span
              class="min-w-0 flex-1 truncate text-sm"
              :class="!item.enabled ? 'text-muted-foreground line-through' : 'text-foreground'"
            >
              {{ summarizeContent(item.content) }}
            </span>
          </button>

          <div class="flex shrink-0 items-center gap-1.5">
            <Switch
              :model-value="item.enabled"
              :aria-label="t('profile.ai_memory.toggle_label')"
              @update:model-value="(val: boolean) => handleToggle(item, val)"
            />
            <Button
              variant="ghost"
              size="icon"
              class="size-8"
              :aria-label="t('common.edit')"
              :title="t('common.edit')"
              @click="openEditDialog(item)"
            >
              <Pencil class="size-4 text-muted-foreground" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              class="size-8"
              :aria-label="t('profile.ai_memory.delete')"
              :title="t('profile.ai_memory.delete')"
              @click="handleDelete(item)"
            >
              <Trash2 class="size-4 text-destructive" />
            </Button>
          </div>
        </div>
      </div>
    </CardContent>

    <Dialog v-model:open="showEditorDialog">
      <FormDialogContent
        :title="t('profile.ai_memory.title')"
        :description="t('profile.ai_memory.desc')"
        class="sm:max-w-2xl"
      >
        <form class="flex min-h-0 flex-1 flex-col overflow-hidden" @submit.prevent="handleSave">
          <div class="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
            <div class="flex items-center gap-3">
              <Label for="ai-memory-category" class="shrink-0">
                {{ t('profile.ai_memory.category') }}
              </Label>
              <Select v-model="draftCategory">
                <SelectTrigger id="ai-memory-category" class="w-[140px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="preference">{{
                    t('profile.ai_memory.categories.preference')
                  }}</SelectItem>
                  <SelectItem value="context">{{
                    t('profile.ai_memory.categories.context')
                  }}</SelectItem>
                  <SelectItem value="glossary">{{
                    t('profile.ai_memory.categories.glossary')
                  }}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div class="space-y-1.5">
              <Label>{{ t('profile.ai_memory.content') }}</Label>
              <MarkdownEditor
                v-model="draftContent"
                mode="tab"
                :max-length="MAX_CONTENT_LENGTH"
                :placeholder="t('profile.ai_memory.placeholder')"
                class="h-[260px]"
              />
            </div>
          </div>

          <FormDialogFooter class="shrink-0 justify-end">
            <Button type="button" variant="outline" @click="showEditorDialog = false">
              {{ t('common.cancel') }}
            </Button>
            <Button type="submit" :disabled="saving || !draftContent.trim() || isOverLimit">
              {{ isEditing ? t('common.save') : t('profile.ai_memory.add') }}
            </Button>
          </FormDialogFooter>
        </form>
      </FormDialogContent>
    </Dialog>
  </Card>
</template>
