<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  Attachment,
  AttachmentActions,
  AttachmentContent,
  AttachmentMedia,
  AttachmentTitle,
} from '@api-starter-kit/ui/attachment'
import { Button } from '@api-starter-kit/ui/button'
import ConfirmDialog from '@api-starter-kit/ui/common/ConfirmDialog.vue'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@api-starter-kit/ui/dropdown-menu'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@api-starter-kit/ui/input-group'
import {
  ArrowUpIcon,
  Camera,
  CircleCheck,
  FileText,
  ImagePlus,
  LoaderCircle,
  Mic,
  Paperclip,
  ShieldCheck,
  Square,
  X,
} from '@lucide/vue'
import { computed, toRef } from 'vue'
import { toast } from 'vue-sonner'

import type { AiChatConfirmation, AiChatCredentialDisclosure } from '../api'
import { useAiChatComposer } from '../composables/useAiChatComposer'
import { useAiChatVoiceRecorder } from '../composables/useAiChatVoiceRecorder'
import { chooseAiChatPhoto, isAiChatMobileRuntime, takeAiChatPhoto } from '../native-media'

import AiChatApprovalCard from './AiChatApprovalCard.vue'
import AiChatCredentialCard from './AiChatCredentialCard.vue'

const props = withDefaults(
  defineProps<{
    standalone?: boolean
    disabled?: boolean
    loading?: boolean
    voiceTranscribing?: boolean
    open: boolean
    currentConversationId?: string | number | null
    resetKey: number
    placeholder?: string
    showWelcomeSuggestions?: boolean
    approval?: AiChatConfirmation | null
    approvalMode?: 'manual' | 'session_auto'
    approvalGranted?: boolean
    approvalModeUpdating?: boolean
    showApprovalModeSelector?: boolean
    approvalLoading?: boolean
    approvalCancelling?: boolean
    credentialDisclosure?: AiChatCredentialDisclosure | null
  }>(),
  {
    standalone: false,
    disabled: false,
    loading: false,
    voiceTranscribing: false,
    currentConversationId: null,
    resetKey: 0,
    placeholder: undefined,
    showWelcomeSuggestions: false,
    approval: null,
    approvalMode: 'manual',
    approvalModeUpdating: false,
    showApprovalModeSelector: true,
    approvalLoading: false,
    approvalCancelling: false,
    credentialDisclosure: null,
  }
)
const emit = defineEmits<{
  send: [message: string]
  sendAttachment: [message: string, file: File]
  voiceSend: [audio: Blob, fileName: string]
  cancelTranscription: []
  stop: []
  approvalModeChange: [mode: 'manual' | 'session_auto']
  approveConfirmation: []
  dismissConfirmation: []
  dismissCredential: []
  copyCredential: [credential: AiChatCredentialDisclosure]
}>()
const { t } = useI18n()
const standalone = computed(() => props.standalone)
const isStandalone = standalone
const {
  inputId,
  skillMenuId,
  getSkillOptionId,
  attachmentInputRef,
  attachedFile,
  pendingPdf,
  attachedImagePreview,
  input,
  skillMention,
  skillsLoading: aiChatSkillsLoading,
  skillsLoadFailed: aiChatSkillsLoadFailed,
  activeSkillIndex: activeAiChatSkillIndex,
  matchingSkills: matchingAiChatSkills,
  updateSkillMention,
  selectSkill: selectAiChatSkill,
  sendMessage,
  handleSubmit,
  handleKeydown,
  handleComposerBlur,
  handleComposerKeyup,
  handleCompositionStart,
  handleCompositionEnd,
  handlePaste,
  openAttachmentPicker,
  selectAttachment,
  approvePdf,
  attachImage,
} = useAiChatComposer({
  disabled: toRef(props, 'disabled'),
  loading: toRef(props, 'loading'),
  open: toRef(props, 'open'),
  conversationId: toRef(props, 'currentConversationId'),
  resetKey: toRef(props, 'resetKey'),
  send: (message) => emit('send', message),
  sendAttachment: (message, file) => emit('sendAttachment', message, file),
})
const isMobileRuntime = isAiChatMobileRuntime()
const { isRecording, isPreparingRecording, waveformHeights, toggleRecording, cancelRecording } =
  useAiChatVoiceRecorder({
    disabled: toRef(props, 'disabled'),
    send: (audio, fileName) => emit('voiceSend', audio, fileName),
  })
const inputPlaceholder = computed(
  () =>
    props.placeholder ||
    t(props.loading ? 'ai_chat.input_placeholder_while_generating' : 'ai_chat.input_placeholder')
)
const suggestions = computed(() => [
  t('ai_chat.suggestions.permissions'),
  t('ai_chat.suggestions.audit_logs'),
  t('ai_chat.suggestions.api_keys'),
])
const showSuggestions = computed(
  () =>
    props.showWelcomeSuggestions &&
    !input.value.trim() &&
    !attachedFile.value &&
    !props.loading &&
    !props.disabled &&
    !props.approval &&
    !props.credentialDisclosure &&
    !isRecording.value &&
    !props.voiceTranscribing
)
function stopGeneration() {
  emit('stop')
}

async function attachNativePhoto(pick: typeof takeAiChatPhoto) {
  try {
    const file = await pick()
    if (file) attachImage(file)
  } catch {
    toast.error(t('ai_chat.image.pick_failed'))
  }
}
</script>

<template>
  <div :class="isStandalone ? 'px-7 pt-0' : 'p-3 pt-0'">
    <AiChatCredentialCard
      v-if="credentialDisclosure && !loading && !approval"
      :credential="credentialDisclosure"
      @copy="emit('copyCredential', $event)"
      @dismiss="emit('dismissCredential')"
    />
    <p
      v-if="showApprovalModeSelector && approvalMode === 'session_auto'"
      role="status"
      class="px-3 text-xs text-muted-foreground"
    >
      {{ approvalGranted ? t('ai_chat.approval.granted') : t('ai_chat.approval.awaiting') }}
    </p>
    <AiChatApprovalCard
      v-if="approval"
      :approval="approval"
      :loading="approvalLoading"
      :cancelling="approvalCancelling"
      :disabled="disabled || loading"
      @approve="emit('approveConfirmation')"
      @dismiss="emit('dismissConfirmation')"
    />
    <div
      v-if="showSuggestions"
      class="assistant-chat-suggestions mb-2 flex gap-2 overflow-x-auto overscroll-x-contain px-3"
      role="group"
      :aria-label="t('ai_chat.suggestions.label')"
    >
      <Button
        v-for="suggestion in suggestions"
        :key="suggestion"
        type="button"
        variant="outline"
        size="sm"
        class="h-7 shrink-0 rounded-full border-border/50 bg-transparent px-3 font-normal text-muted-foreground shadow-none hover:text-foreground"
        @click="sendMessage(suggestion)"
      >
        {{ suggestion }}
      </Button>
    </div>
    <div v-if="attachedFile" class="mb-2 flex justify-start pl-3">
      <Attachment size="sm" class="max-w-full">
        <AttachmentMedia v-if="attachedImagePreview" variant="image">
          <img :src="attachedImagePreview" alt="" />
        </AttachmentMedia>
        <FileText v-else class="size-4 shrink-0" aria-hidden="true" />
        <AttachmentContent>
          <AttachmentTitle>{{ attachedFile.name }}</AttachmentTitle>
        </AttachmentContent>
        <AttachmentActions>
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            :title="t('ai_chat.image.remove')"
            :aria-label="t('ai_chat.image.remove')"
            @click="attachedFile = null"
          >
            <X class="size-4" aria-hidden="true" />
          </Button>
        </AttachmentActions>
      </Attachment>
    </div>
    <div
      v-if="isRecording || voiceTranscribing"
      class="flex h-12 items-center gap-2 rounded-full border bg-background px-2"
      role="status"
      :aria-label="
        voiceTranscribing ? t('ai_chat.voice.transcribing') : t('ai_chat.voice.recording')
      "
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        class="shrink-0 rounded-full text-muted-foreground"
        :title="t('ai_chat.voice.cancel')"
        :aria-label="t('ai_chat.voice.cancel')"
        @click="voiceTranscribing ? emit('cancelTranscription') : cancelRecording()"
      >
        <X class="size-4" />
      </Button>
      <div v-if="voiceTranscribing" class="flex min-w-0 flex-1 items-center justify-center">
        <span class="text-sm text-muted-foreground">{{ t('ai_chat.voice.transcribing') }}</span>
      </div>
      <div
        v-else
        class="flex min-w-0 flex-1 items-center justify-center gap-px overflow-hidden px-2 sm:gap-0.5"
        aria-hidden="true"
      >
        <span
          v-for="index in 56"
          :key="index"
          class="h-9 max-w-1 min-w-0 flex-1 origin-center rounded-full bg-muted-foreground/25 transition-transform duration-75"
          :style="{ transform: `scaleY(${(waveformHeights[index - 1] ?? 8) / 36})` }"
        />
      </div>
      <Button
        v-if="isRecording"
        type="button"
        variant="secondary"
        size="icon-sm"
        class="shrink-0 rounded-full"
        :title="t('ai_chat.voice.stop')"
        :aria-label="t('ai_chat.voice.stop')"
        @click="toggleRecording"
      >
        <Square class="size-3.5 fill-current" />
      </Button>
      <Button
        type="button"
        size="icon-sm"
        class="shrink-0 rounded-full"
        :disabled="voiceTranscribing"
        :title="voiceTranscribing ? t('ai_chat.voice.transcribing') : t('ai_chat.voice.send')"
        :aria-label="voiceTranscribing ? t('ai_chat.voice.transcribing') : t('ai_chat.voice.send')"
        @click="isRecording && !voiceTranscribing ? toggleRecording() : undefined"
      >
        <LoaderCircle v-if="voiceTranscribing" class="size-3.5 animate-spin" />
        <ArrowUpIcon v-else class="size-3.5" />
      </Button>
    </div>
    <form v-else class="relative" @submit.prevent="handleSubmit">
      <input
        ref="attachmentInputRef"
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
        class="sr-only"
        :aria-label="t('ai_chat.pdf.attach')"
        @change="selectAttachment"
      />
      <div
        v-if="skillMention && !disabled"
        :id="skillMenuId"
        class="assistant-skill-mention-menu"
        role="listbox"
        :aria-label="t('ai_chat.skill_picker_label')"
        @mousedown.prevent
      >
        <p v-if="aiChatSkillsLoading" class="assistant-skill-mention-status">
          {{ t('ai_chat.skill_picker_loading') }}
        </p>
        <p v-else-if="aiChatSkillsLoadFailed" class="assistant-skill-mention-status">
          {{ t('ai_chat.skill_picker_failed') }}
        </p>
        <p v-else-if="matchingAiChatSkills.length === 0" class="assistant-skill-mention-status">
          {{ t('ai_chat.skill_picker_empty') }}
        </p>
        <button
          v-for="(skill, index) in matchingAiChatSkills"
          :id="getSkillOptionId(index)"
          :key="skill.code"
          type="button"
          role="option"
          :aria-selected="index === activeAiChatSkillIndex"
          class="assistant-skill-mention-option"
          :class="{ 'is-active': index === activeAiChatSkillIndex }"
          @mouseenter="activeAiChatSkillIndex = index"
          @click="selectAiChatSkill(skill)"
        >
          <span class="assistant-skill-mention-name">@{{ skill.code }}</span>
          <span class="assistant-skill-mention-description">{{ skill.name }}</span>
          <span class="assistant-skill-mention-description is-detail">
            {{ skill.description }}
          </span>
        </button>
      </div>
      <InputGroup class="min-h-12 rounded-xl">
        <InputGroupTextarea
          :id="inputId"
          v-model="input"
          rows="1"
          :placeholder="inputPlaceholder"
          :aria-label="t('ai_chat.input_placeholder')"
          :role="skillMention && !disabled ? 'combobox' : undefined"
          aria-autocomplete="list"
          :aria-multiline="skillMention && !disabled ? true : undefined"
          :aria-expanded="Boolean(skillMention && !disabled)"
          :aria-controls="skillMention && !disabled ? skillMenuId : undefined"
          :aria-activedescendant="
            skillMention && !disabled && matchingAiChatSkills.length
              ? getSkillOptionId(activeAiChatSkillIndex)
              : undefined
          "
          class="ai-chat-composer-input min-h-12 p-3"
          :disabled="disabled"
          @compositionstart="handleCompositionStart"
          @compositionend="handleCompositionEnd"
          @keydown="handleKeydown"
          @input="updateSkillMention"
          @click="updateSkillMention"
          @keyup="handleComposerKeyup"
          @blur="handleComposerBlur"
          @paste="handlePaste"
        />
        <InputGroupAddon align="block-end" class="gap-1.5">
          <DropdownMenu v-if="showApprovalModeSelector">
            <DropdownMenuTrigger as-child>
              <InputGroupButton
                size="icon-sm"
                :disabled="
                  disabled || (loading && approvalMode !== 'session_auto') || approvalModeUpdating
                "
                :title="
                  approvalMode === 'session_auto'
                    ? t('ai_chat.approval.session_auto')
                    : t('ai_chat.approval.ask_each_time')
                "
                :aria-label="t('ai_chat.approval.label')"
              >
                <ShieldCheck
                  class="size-3.5"
                  :class="
                    approvalMode === 'session_auto' ? 'text-amber-600 dark:text-amber-400' : ''
                  "
                  aria-hidden="true"
                />
              </InputGroupButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" class="w-36 max-w-[calc(100vw-2rem)]">
              <DropdownMenuItem
                :disabled="disabled || approvalModeUpdating"
                @click="emit('approvalModeChange', 'manual')"
              >
                <span class="min-w-0 flex-1">{{ t('ai_chat.approval.ask_each_time') }}</span>
                <CircleCheck
                  v-if="approvalMode === 'manual'"
                  class="size-4 text-primary"
                  aria-hidden="true"
                />
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                :disabled="disabled || loading || approvalModeUpdating"
                @click="emit('approvalModeChange', 'session_auto')"
              >
                <span class="min-w-0 flex-1">{{ t('ai_chat.approval.session_auto') }}</span>
                <CircleCheck
                  v-if="approvalMode === 'session_auto'"
                  class="size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu v-if="!loading && isMobileRuntime">
            <DropdownMenuTrigger as-child>
              <InputGroupButton
                size="icon-sm"
                :disabled="disabled"
                :title="t('ai_chat.pdf.attach')"
                :aria-label="t('ai_chat.pdf.attach')"
              >
                <Paperclip class="size-3.5" aria-hidden="true" />
              </InputGroupButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" class="w-48 max-w-[calc(100vw-2rem)]">
              <DropdownMenuItem @click="attachNativePhoto(takeAiChatPhoto)">
                <Camera class="size-4" aria-hidden="true" />
                {{ t('ai_chat.image.take_photo') }}
              </DropdownMenuItem>
              <DropdownMenuItem @click="attachNativePhoto(chooseAiChatPhoto)">
                <ImagePlus class="size-4" aria-hidden="true" />
                {{ t('ai_chat.image.choose_photo') }}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem @click="openAttachmentPicker">
                <FileText class="size-4" aria-hidden="true" />
                {{ t('ai_chat.pdf.attach') }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <InputGroupButton
            v-else-if="!loading"
            size="icon-sm"
            :disabled="disabled"
            :title="t('ai_chat.pdf.attach')"
            :aria-label="t('ai_chat.pdf.attach')"
            @click="openAttachmentPicker"
          >
            <Paperclip class="size-3.5" aria-hidden="true" />
          </InputGroupButton>
          <InputGroupButton
            v-if="!loading"
            size="icon-sm"
            :class="{
              'text-destructive': isRecording,
              'text-primary': isPreparingRecording,
            }"
            :disabled="disabled || isPreparingRecording"
            :title="isRecording ? t('ai_chat.voice.stop') : t('ai_chat.voice.start')"
            :aria-label="isRecording ? t('ai_chat.voice.stop') : t('ai_chat.voice.start')"
            @click="toggleRecording"
          >
            <LoaderCircle v-if="isPreparingRecording" class="size-3.5 animate-spin" />
            <Mic v-else class="size-3.5" />
          </InputGroupButton>
          <InputGroupButton
            :type="loading ? 'button' : 'submit'"
            variant="default"
            size="icon-sm"
            class="ml-auto"
            :disabled="(!input.trim() && !attachedFile && !loading) || disabled"
            :title="
              loading
                ? input.trim()
                  ? t('ai_chat.adjust_current')
                  : t('ai_chat.stop_generating')
                : t('ai_chat.send_message')
            "
            :aria-label="
              loading
                ? input.trim()
                  ? t('ai_chat.adjust_current')
                  : t('ai_chat.stop_generating')
                : t('ai_chat.send_message')
            "
            @click="loading ? (input.trim() ? sendMessage() : stopGeneration()) : undefined"
          >
            <Square v-if="loading && !input.trim()" class="size-3.5 fill-current" />
            <ArrowUpIcon v-else class="size-3.5" />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
    <p class="my-2 px-1 text-center text-[11px] leading-4 text-muted-foreground">
      {{ t('ai_chat.response_disclaimer') }}
    </p>
  </div>
  <ConfirmDialog
    :open="Boolean(pendingPdf)"
    :title="t('ai_chat.pdf.consent_title')"
    :description="t('ai_chat.pdf.consent_description', { name: pendingPdf?.name ?? '' })"
    :confirm-label="t('ai_chat.pdf.consent_confirm')"
    @update:open="
      (open) => {
        if (!open) pendingPdf = null
      }
    "
    @confirm="approvePdf"
  />
</template>
