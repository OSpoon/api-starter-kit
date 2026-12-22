<script setup lang="ts">
import { ChevronDown, Download, FileText, TriangleAlert, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'

import { Alert, AlertDescription } from '@api-starter-kit/ui/alert'
import { Button } from '@api-starter-kit/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@api-starter-kit/ui/dialog'
import { Input } from '@api-starter-kit/ui/input'
import { Label } from '@api-starter-kit/ui/label'
import { Separator } from '@api-starter-kit/ui/separator'
import { Spinner } from '@api-starter-kit/ui/spinner'
import BackupExportForm from './BackupExportForm.vue'
import BackupRestoreForm from './BackupRestoreForm.vue'
import type { AccountTransferController } from '../composables/useAccountTransfer'
import type { TotpAccount } from '../services/totp'

const props = defineProps<{
  controller: AccountTransferController
  accounts: TotpAccount[]
  busy: boolean
}>()
const controller = props.controller

const {
  backupContents,
  cancelBackupRestore,
  cancelRestorePreview,
  exportBackup,
  onBackupFileSelected,
  previewAccounts,
  previewDuplicates,
  previewSkipped,
  restoreBackup,
  restorePreviewAccounts,
  returnToTransferHome,
  transferDialogOpen,
  transferStep,
} = props.controller
const { t } = useI18n()
</script>

<template>
  <Dialog v-model:open="transferDialogOpen">
    <DialogContent
      :show-close-button="false"
      class="max-h-[90dvh] max-w-[calc(100%-2rem)] overflow-y-auto sm:max-w-xl"
    >
      <DialogHeader class="flex-row items-start justify-between gap-4 space-y-0 text-left">
        <div>
          <p
            class="mb-1 text-[10px] font-semibold tracking-[0.11em] text-muted-foreground uppercase"
          >
            {{ t('appName') }}
          </p>
          <DialogTitle>{{
            t(
              transferStep === 'preview'
                ? 'restorePreviewTitle'
                : transferStep === 'restore'
                  ? 'restoreTitle'
                  : transferStep === 'export'
                    ? 'backupTitle'
                    : transferStep === 'plainExport'
                      ? 'plainExportTitle'
                      : 'transferTitle'
            )
          }}</DialogTitle>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <Button
            v-if="transferStep !== 'home'"
            variant="ghost"
            size="icon-sm"
            :aria-label="t('back')"
            :title="t('back')"
            @click="returnToTransferHome"
          >
            <ChevronDown :size="18" class="rotate-90" />
          </Button>
          <DialogClose as-child>
            <Button variant="ghost" size="icon-sm" :aria-label="t('close')" :title="t('close')"
              ><X :size="19"
            /></Button>
          </DialogClose>
        </div>
      </DialogHeader>
      <DialogDescription>{{
        t(
          transferStep === 'preview'
            ? 'restorePreviewDescription'
            : transferStep === 'restore'
              ? 'restoreDescription'
              : transferStep === 'export'
                ? 'backupDescription'
                : transferStep === 'plainExport'
                  ? 'plainExportDescription'
                  : 'transferDescription'
        )
      }}</DialogDescription>

      <template v-if="transferStep === 'home'">
        <div class="grid gap-3 sm:grid-cols-2">
          <Button
            variant="outline"
            class="justify-start"
            :disabled="!accounts.length || busy"
            @click="controller.openBackupExport"
          >
            <Download :size="17" />{{ t('createBackup') }}
          </Button>
          <div class="space-y-1.5">
            <Label for="authenticator-backup-file">{{ t('selectBackupFile') }}</Label>
            <Input
              id="authenticator-backup-file"
              type="file"
              accept=".json,.txt,application/json,text/plain"
              :disabled="busy"
              @change="onBackupFileSelected"
            />
          </div>
        </div>
        <Button
          variant="outline"
          class="justify-start"
          :disabled="!accounts.length || busy"
          @click="controller.openPlainExport"
        >
          <FileText :size="17" />{{ t('exportPlain') }}
        </Button>
        <p class="m-0 text-xs text-muted-foreground">{{ t('importHint') }}</p>
      </template>

      <template v-else-if="transferStep === 'plainExport'">
        <Alert variant="destructive" role="alert">
          <TriangleAlert :size="18" aria-hidden="true" />
          <AlertDescription>{{ t('plainExportWarning') }}</AlertDescription>
        </Alert>
        <DialogFooter class="gap-2 sm:gap-2">
          <Button variant="outline" type="button" :disabled="busy" @click="returnToTransferHome">{{
            t('cancel')
          }}</Button>
          <Button
            variant="destructive"
            type="button"
            :disabled="busy || !accounts.length"
            @click="controller.exportPlainLinks"
          >
            <Spinner v-if="busy" />{{ t('plainExportConfirm') }}
          </Button>
        </DialogFooter>
      </template>

      <BackupExportForm
        v-else-if="transferStep === 'export'"
        :busy="busy"
        :can-export="accounts.length > 0"
        @submit="exportBackup"
        @cancel="returnToTransferHome"
      />
      <BackupRestoreForm
        v-else-if="transferStep === 'restore'"
        :busy="busy"
        :has-backup="Boolean(backupContents)"
        @submit="restoreBackup"
        @cancel="cancelBackupRestore"
      />
      <template v-else>
        <div class="grid gap-2 rounded-lg border p-3 text-sm">
          <p class="m-0">{{ t('previewRestoreCount', { count: previewAccounts.length }) }}</p>
          <p v-if="previewDuplicates" class="m-0 text-muted-foreground">
            {{ t('previewDuplicates', { count: previewDuplicates }) }}
          </p>
          <p v-if="previewSkipped" class="m-0 text-muted-foreground">
            {{ t('previewSkipped', { count: previewSkipped }) }}
          </p>
          <Separator v-if="previewAccounts.length" />
          <ul v-if="previewAccounts.length" class="m-0 grid gap-1 pl-5 text-muted-foreground">
            <li v-for="account in previewAccounts.slice(0, 8)" :key="account.id" class="truncate">
              {{ account.issuer }} · {{ account.name }}
            </li>
            <li v-if="previewAccounts.length > 8">
              {{ t('previewMore', { count: previewAccounts.length - 8 }) }}
            </li>
          </ul>
        </div>
        <DialogFooter class="gap-2 sm:gap-2">
          <Button variant="outline" type="button" :disabled="busy" @click="cancelRestorePreview">{{
            t('cancel')
          }}</Button>
          <Button
            type="button"
            :disabled="busy || !previewAccounts.length"
            @click="restorePreviewAccounts"
          >
            <Spinner v-if="busy" />{{ t('restoreAccounts') }}
          </Button>
        </DialogFooter>
      </template>
    </DialogContent>
  </Dialog>
</template>
