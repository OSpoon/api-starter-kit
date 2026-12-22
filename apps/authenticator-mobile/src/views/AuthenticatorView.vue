<script setup lang="ts">
import { Toaster } from '@api-starter-kit/ui/sonner'

import AccountList from '../features/authenticator/components/AccountList.vue'
import AccountEditorDialog from '../features/authenticator/components/AccountEditorDialog.vue'
import AccountTransferDialog from '../features/authenticator/components/AccountTransferDialog.vue'
import AddAccountDialog from '../features/authenticator/components/AddAccountDialog.vue'
import DeleteAccountDialog from '../features/authenticator/components/DeleteAccountDialog.vue'
import SettingsDialog from '../features/authenticator/components/SettingsDialog.vue'
import SortAccountsDialog from '../features/authenticator/components/SortAccountsDialog.vue'
import { useAuthenticator } from '../features/authenticator/composables/useAuthenticator'

const {
  accountBeingEdited,
  accountToDelete,
  accounts,
  busy,
  changeSortMode,
  codes,
  copyCode,
  deleteAccount,
  filteredAccounts,
  groupFilter,
  groups,
  loading,
  moveAccount,
  nextHotpCode,
  now,
  openAddMenu,
  openEditForm,
  openManualForm,
  openSortMenu,
  requestDelete,
  saveAccount,
  saveSettings,
  scanSetupCode,
  search,
  setGroupFilter,
  settings,
  showAccountForm,
  showAddMenu,
  showDeleteDialog,
  showSettings,
  showSortMenu,
  sortMode,
  toggleFavorite,
  transfer,
  vaultReady,
} = useAuthenticator()
</script>

<template>
  <AccountList
    v-model:search="search"
    :accounts="accounts"
    :filtered-accounts="filteredAccounts"
    :groups="groups"
    :group-filter="groupFilter"
    :sort-mode="sortMode"
    :codes="codes"
    :loading="loading"
    :vault-ready="vaultReady"
    :busy="busy"
    :now="now"
    @open-sort="openSortMenu"
    @open-transfer="transfer.openTransfer"
    @open-settings="showSettings = true"
    @set-filter="setGroupFilter"
    @favorite="toggleFavorite"
    @next="nextHotpCode"
    @open-add="openAddMenu"
    @edit="openEditForm"
    @move="moveAccount"
    @delete="requestDelete"
    @copy="copyCode"
  />
  <AddAccountDialog
    v-model:open="showAddMenu"
    :busy="busy"
    @scan="scanSetupCode"
    @manual="openManualForm"
  />
  <SortAccountsDialog
    v-model:open="showSortMenu"
    :busy="busy"
    :sort-mode="sortMode"
    @select="changeSortMode"
  />
  <AccountTransferDialog :controller="transfer" :accounts="accounts" :busy="busy" />
  <AccountEditorDialog
    v-model:open="showAccountForm"
    :editing-account="accountBeingEdited"
    :groups="groups"
    :busy="busy"
    :vault-ready="vaultReady"
    @save="saveAccount"
  />
  <SettingsDialog
    v-model:open="showSettings"
    :settings="settings"
    :busy="busy"
    @save="saveSettings"
  />
  <DeleteAccountDialog
    v-model:open="showDeleteDialog"
    :account="accountToDelete"
    :busy="busy"
    @confirm="deleteAccount"
  />
  <Toaster position="bottom-center" />
</template>
