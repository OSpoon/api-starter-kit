import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'

import { createEncryptedBackup, openEncryptedBackup } from '../services/backup'
import { ImportError, parseImport, toOtpAuthExport } from '../services/import-formats'
import type { TotpAccount } from '../services/totp'

type TransferStep = 'home' | 'export' | 'plainExport' | 'restore' | 'preview'
type TransferOptions = {
  accounts: { value: TotpAccount[] }
  busy: { value: boolean }
  isNative: boolean
  persist: (accounts: TotpAccount[], successKey: string) => Promise<boolean>
}

export function useAccountTransfer({ accounts, busy, isNative, persist }: TransferOptions) {
  const { t, locale } = useI18n()
  const showTransferDialog = ref(false)
  const transferStep = ref<TransferStep>('home')
  const backupContents = ref('')
  const previewAccounts = ref<TotpAccount[]>([])
  const previewDuplicates = ref(0)
  const previewSkipped = ref(0)

  const transferDialogOpen = computed({
    get: () => showTransferDialog.value,
    set: (open: boolean) => {
      showTransferDialog.value = open
      if (!open) resetTransferState()
    },
  })

  function notifyTransfer(
    key: string,
    tone: 'error' | 'info' | 'success',
    values?: Record<string, number>
  ): void {
    const message = t(key, values ?? {})
    if (tone === 'error') toast.error(message)
    else if (tone === 'success') toast.success(message)
    else toast.info(message)
  }

  function resetTransferState(): void {
    transferStep.value = 'home'
    backupContents.value = ''
    previewAccounts.value = []
    previewDuplicates.value = 0
    previewSkipped.value = 0
  }

  function openTransfer(): void {
    transferStep.value = 'home'
    showTransferDialog.value = true
  }

  function openBackupExport(): void {
    transferStep.value = 'export'
  }

  function openPlainExport(): void {
    transferStep.value = 'plainExport'
  }

  function returnToTransferHome(): void {
    transferStep.value = 'home'
  }

  function cancelBackupRestore(): void {
    returnToTransferHome()
    backupContents.value = ''
  }

  function cancelRestorePreview(): void {
    returnToTransferHome()
    previewAccounts.value = []
  }

  function accountFingerprint(account: TotpAccount): string {
    return JSON.stringify([
      account.issuer.trim().toLocaleLowerCase(locale.value),
      account.name.trim().toLocaleLowerCase(locale.value),
      account.secret,
      account.algorithm,
      account.digits,
      account.period,
    ])
  }

  function showRestorePreview(imported: TotpAccount[]): void {
    previewSkipped.value = 0
    const known = new Set(accounts.value.map(accountFingerprint))
    const additions: TotpAccount[] = []
    let duplicateCount = 0
    for (const account of imported) {
      const fingerprint = accountFingerprint(account)
      if (known.has(fingerprint)) {
        duplicateCount += 1
        continue
      }
      known.add(fingerprint)
      additions.push({ ...account, id: crypto.randomUUID() })
    }
    previewAccounts.value = additions
    previewDuplicates.value = duplicateCount
    transferStep.value = 'preview'
  }

  async function deliverFile(
    contents: string,
    fileName: string,
    mimeType: string,
    shareTitle: string
  ): Promise<void> {
    if (!isNative) {
      const url = URL.createObjectURL(new Blob([contents], { type: mimeType }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fileName
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      return
    }

    const path = `${crypto.randomUUID()}-${fileName}`
    let uri = ''
    try {
      const file = await Filesystem.writeFile({
        path,
        data: contents,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      })
      uri = file.uri
      await Share.share({
        title: shareTitle,
        text: t('backupShareDescription'),
        url: uri,
        dialogTitle: shareTitle,
      })
    } finally {
      if (uri)
        await Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => undefined)
    }
  }

  async function exportBackup(password: string): Promise<void> {
    if (!accounts.value.length || busy.value) return
    busy.value = true
    try {
      const encrypted = await createEncryptedBackup(accounts.value, password)
      await deliverFile(
        encrypted,
        `project-authenticator-${new Date().toISOString().slice(0, 10)}.json`,
        'application/json',
        t('backupTitle')
      )
      notifyTransfer('backupCreated', 'success')
    } catch {
      notifyTransfer('backupExportFailed', 'error')
    } finally {
      busy.value = false
    }
  }

  async function exportPlainLinks(): Promise<void> {
    if (!accounts.value.length || busy.value) return
    busy.value = true
    try {
      await deliverFile(
        toOtpAuthExport(accounts.value),
        `project-authenticator-otpauth-${new Date().toISOString().slice(0, 10)}.txt`,
        'text/plain',
        t('plainExportTitle')
      )
      notifyTransfer('plainExported', 'success')
      returnToTransferHome()
    } catch {
      notifyTransfer('backupExportFailed', 'error')
    } finally {
      busy.value = false
    }
  }

  function looksLikeBackup(contents: string): boolean {
    return (
      contents.trimStart().startsWith('{') && contents.includes('"project-authenticator-backup"')
    )
  }

  function previewImport(contents: string): void {
    try {
      const result = parseImport(contents)
      if (!result.accounts.length) {
        notifyTransfer('importNothing', 'error')
        return
      }
      showRestorePreview(result.accounts.map((account) => ({ ...account, id: '' })))
      previewSkipped.value = result.skipped
    } catch (error) {
      const reason = error instanceof ImportError ? error.reason : 'unsupported'
      notifyTransfer(
        reason === 'encrypted'
          ? 'importEncrypted'
          : reason === 'empty'
            ? 'importNothing'
            : 'importUnsupported',
        'error'
      )
    }
  }

  /** Opens the transfer dialog on the preview step for text from a QR code or pasted export. */
  function importFromText(contents: string): void {
    showTransferDialog.value = true
    transferStep.value = 'home'
    previewImport(contents)
  }

  function onBackupFileSelected(event: Event): void {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      notifyTransfer('backupFileInvalid', 'error')
      return
    }

    void file
      .text()
      .then((contents) => {
        if (looksLikeBackup(contents)) {
          backupContents.value = contents
          transferStep.value = 'restore'
        } else previewImport(contents)
      })
      .catch(() => notifyTransfer('backupFileInvalid', 'error'))
  }

  async function restoreBackup(password: string): Promise<void> {
    if (busy.value) return
    busy.value = true
    try {
      const restored = await openEncryptedBackup(backupContents.value, password)
      showRestorePreview(restored)
    } catch {
      notifyTransfer('backupWrongPassword', 'error')
    } finally {
      busy.value = false
    }
  }

  async function restorePreviewAccounts(): Promise<void> {
    if (!previewAccounts.value.length || busy.value) return
    if (await persist([...previewAccounts.value, ...accounts.value], 'accountsRestored')) {
      transferDialogOpen.value = false
    }
  }

  return {
    backupContents,
    cancelBackupRestore,
    cancelRestorePreview,
    exportBackup,
    exportPlainLinks,
    importFromText,
    onBackupFileSelected,
    openBackupExport,
    openPlainExport,
    openTransfer,
    previewAccounts,
    previewDuplicates,
    previewSkipped,
    restoreBackup,
    restorePreviewAccounts,
    returnToTransferHome,
    showTransferDialog,
    transferDialogOpen,
    transferStep,
  }
}

export type AccountTransferController = ReturnType<typeof useAccountTransfer>
