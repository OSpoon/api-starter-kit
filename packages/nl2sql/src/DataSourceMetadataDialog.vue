<script setup lang="ts">
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { Button } from '@api-starter-kit/ui/button'
import FormDialogContent from '@api-starter-kit/ui/common/FormDialogContent.vue'
import FormDialogFooter from '@api-starter-kit/ui/common/FormDialogFooter.vue'
import { Dialog } from '@api-starter-kit/ui/dialog'
import { Input } from '@api-starter-kit/ui/input'
import { Label } from '@api-starter-kit/ui/label'
import { Download, Upload } from '@lucide/vue'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'

import {
  downloadNl2SqlDataSourceMetadata,
  importNl2SqlDataSourceMetadata,
  type Nl2SqlDataSource,
} from './api'

const props = defineProps<{
  open: boolean
  dataSource: Nl2SqlDataSource | null
  canManage: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  imported: []
}>()

const auth = useAuthStore()
const { t } = useI18n()

const selectedFile = ref<File | null>(null)
const fileInputKey = ref(0)
const exporting = ref(false)
const importing = ref(false)

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      selectedFile.value = null
      fileInputKey.value += 1
    }
  }
)

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  selectedFile.value = input.files?.[0] ?? null
}

async function handleExport() {
  if (!props.dataSource) return
  exporting.value = true
  try {
    await downloadNl2SqlDataSourceMetadata(auth.token, props.dataSource.id, props.dataSource.name)
    toast.success(t('nl2sql.metadata_export_ok'))
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('nl2sql.metadata_export_failed'))
  } finally {
    exporting.value = false
  }
}

async function handleImport() {
  if (!props.dataSource) return
  if (!selectedFile.value) {
    toast.error(t('nl2sql.metadata_file_required'))
    return
  }

  importing.value = true
  try {
    const res = await importNl2SqlDataSourceMetadata(
      auth.token,
      props.dataSource.id,
      selectedFile.value
    )
    toast.success(
      t('nl2sql.metadata_import_ok', {
        tables: res.updatedTables,
        columns: res.updatedColumns,
      })
    )
    emit('imported')
    emit('update:open', false)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('nl2sql.metadata_import_failed'))
  } finally {
    importing.value = false
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <FormDialogContent
      :title="`${t('nl2sql.metadata_io_title')} · ${dataSource?.name ?? ''}`"
      :description="t('nl2sql.metadata_io_desc')"
      class="sm:max-w-md"
    >
      <form class="flex min-h-0 flex-1 flex-col overflow-hidden" @submit.prevent="handleImport">
        <div v-if="canManage" class="space-y-2 px-6 pt-2 pb-6">
          <Label for="nl2sql-metadata-file">{{ t('nl2sql.metadata_file_label') }}</Label>
          <Input
            :key="fileInputKey"
            id="nl2sql-metadata-file"
            type="file"
            accept=".xlsx,.csv"
            @change="onFileChange"
          />
        </div>

        <FormDialogFooter class="justify-end">
          <Button
            type="button"
            variant="outline"
            :disabled="exporting || importing"
            @click="handleExport"
          >
            <Download class="size-4" />
            {{ exporting ? t('common.loading') : t('nl2sql.metadata_export_button') }}
          </Button>
          <Button v-if="canManage" type="submit" :disabled="importing || !selectedFile">
            <Upload class="size-4" />
            {{ importing ? t('common.saving') : t('nl2sql.metadata_import_button') }}
          </Button>
        </FormDialogFooter>
      </form>
    </FormDialogContent>
  </Dialog>
</template>
