<script setup lang="ts">
import {
  ArrowUpIcon,
  ChevronDown,
  CircleCheck,
  Copy,
  FileText,
  History,
  ImageDown,
  ListChecks,
  LoaderCircle,
  MessageCircle,
  MessageCirclePlus,
  Mic,
  Minus,
  Paperclip,
  RefreshCw,
  Square,
  Trash2,
  X,
} from '@lucide/vue'
import { useDebounceFn, useDraggable, useIntervalFn, useRafFn, useTimeoutFn } from '@vueuse/core'
import { toast } from 'vue-sonner'

import assistantLauncherCat from '@/assets/assistant-folded-cat.png'
import assistantLauncherCatHover from '@/assets/assistant-folded-cat-hover.png'
import AiChatApprovalCard from '@/components/ai-chat/AiChatApprovalCard.vue'
import AiChatAssistantAvatar from '@/components/ai-chat/AiChatAssistantAvatar.vue'
import AiChatCredentialCard from '@/components/ai-chat/AiChatCredentialCard.vue'
import AiChatMessageItem from '@/components/ai-chat/AiChatMessageItem.vue'
import AiMessageContent from '@/components/ai-chat/AiMessageContent.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import {
  Attachment,
  AttachmentActions,
  AttachmentContent,
  AttachmentMedia,
  AttachmentTitle,
} from '@/components/ui/attachment'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type {
  AiChatConfirmation,
  AiChatCredentialDisclosure,
  AiChatTimelineItem,
  AiChatUsageSummary,
} from '@/features/ai/api'
import type { AiChatSkill } from '@/features/ai/api'
import { listAiChatSkills } from '@/features/ai/api'
import { useAiChatMessageSelection } from '@/features/ai/composables/useAiChatMessageSelection'
import { useAiChatResize } from '@/features/ai/composables/useAiChatResize'
import { useAiChatShareImage } from '@/features/ai/composables/useAiChatShareImage'
import { getAiChatMessageImageDataUrl } from '@/features/ai/message-image'
import type { DisplayAiChatMessage } from '@/features/ai/types'
import { useAuthStore } from '@/stores/auth'

interface ChatConversation {
  id: string | number
  title: string
}

type AiChatShareImageMessage = DisplayAiChatMessage & { imageDataUrl?: string }

const props = withDefaults(
  defineProps<{
    modelValue?: boolean
    mode?: 'floating' | 'page'
    title?: string
    placeholder?: string
    welcomeMessage?: string
    messages?: DisplayAiChatMessage[]
    conversations?: ChatConversation[]
    hasMoreConversations?: boolean
    loadingConversations?: boolean
    hasOlderMessages?: boolean
    loadingOlderMessages?: boolean
    currentConversationId?: string | number | null
    streamingMessageId?: string | number | null
    loading?: boolean
    disabled?: boolean
    showMessageActions?: boolean
    approval?: AiChatConfirmation | null
    approvalLoading?: boolean
    approvalCancelling?: boolean
    credentialDisclosure?: AiChatCredentialDisclosure | null
    voiceTranscribing?: boolean
    usage?: AiChatUsageSummary | null
    usageLoading?: boolean
    usageError?: string | null
    canImportEvaluation?: boolean
  }>(),
  {
    modelValue: undefined,
    mode: 'floating',
    title: undefined,
    placeholder: undefined,
    welcomeMessage: undefined,
    messages: undefined,
    conversations: () => [],
    hasMoreConversations: false,
    loadingConversations: false,
    hasOlderMessages: false,
    loadingOlderMessages: false,
    currentConversationId: null,
    streamingMessageId: null,
    loading: false,
    disabled: false,
    showMessageActions: true,
    approval: null,
    approvalLoading: false,
    approvalCancelling: false,
    credentialDisclosure: null,
    voiceTranscribing: false,
    usage: null,
    usageLoading: false,
    usageError: null,
    canImportEvaluation: false,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  send: [message: string]
  sendAttachment: [message: string, file: File]
  voiceSend: [audio: Blob, fileName: string]
  clear: []
  selectConversation: [id: string | number]
  deleteConversation: [id: string | number]
  loadMoreConversations: []
  loadOlderMessages: []
  copyMessage: [message: DisplayAiChatMessage]
  copyMessagesAsMarkdown: [messages: DisplayAiChatMessage[]]
  importMessages: [messages: DisplayAiChatMessage[]]
  retryMessage: [message: DisplayAiChatMessage]
  stop: []
  approveConfirmation: []
  dismissConfirmation: []
  dismissCredential: []
  copyCredential: [credential: AiChatCredentialDisclosure]
  usageOpen: []
}>()

const { t, te, locale } = useI18n()

const attachmentInputRef = ref<HTMLInputElement | null>(null)
const attachedFile = ref<File | null>(null)
const pendingPdf = ref<File | null>(null)
const attachedImagePreview = ref<string | null>(null)

watch(attachedFile, (file, _previous, onCleanup) => {
  if (!file || file.type === 'application/pdf') {
    attachedImagePreview.value = null
    return
  }
  const preview = URL.createObjectURL(file)
  attachedImagePreview.value = preview
  onCleanup(() => URL.revokeObjectURL(preview))
})

const internalOpen = ref(false)
const input = ref('')
const skillMention = ref<{ start: number; end: number; query: string } | null>(null)
const aiChatSkills = ref<AiChatSkill[]>([])
const aiChatSkillsLoading = ref(false)
const aiChatSkillsLoadFailed = ref(false)
const activeAiChatSkillIndex = ref(0)
let aiChatSkillRequestId = 0
let aiChatSkillSearchController: AbortController | undefined
const isComposingInput = ref(false)
const compositionEndedAt = ref(0)
const isRecording = ref(false)
const isPreparingRecording = ref(false)
const usagePopoverOpen = ref(false)
const shareImageRef = ref<HTMLElement | null>(null)
const assistantRootRef = ref<HTMLElement | null>(null)
const assistantLauncherRef = ref<HTMLElement | null>(null)
const shareImageMessages = ref<AiChatShareImageMessage[]>([])
const auth = useAuthStore()
const { isGenerating: isGeneratingImage, generate: generateShareImage } = useAiChatShareImage()

const matchingAiChatSkills = computed(() => {
  const query = skillMention.value?.query.toLocaleLowerCase() ?? ''
  return aiChatSkills.value.filter(
    (skill) =>
      !query ||
      skill.code.toLocaleLowerCase().includes(query) ||
      skill.name.toLocaleLowerCase().includes(query)
  )
})

const searchAiChatSkills = useDebounceFn(async (search: string, requestId: number) => {
  if (requestId !== aiChatSkillRequestId) return
  const controller = new AbortController()
  aiChatSkillSearchController = controller
  try {
    const result = await listAiChatSkills(auth.token, search, controller.signal)
    if (requestId === aiChatSkillRequestId) aiChatSkills.value = result.items
  } catch {
    if (!controller.signal.aborted && requestId === aiChatSkillRequestId) {
      aiChatSkillsLoadFailed.value = true
    }
  } finally {
    if (aiChatSkillSearchController === controller) {
      aiChatSkillSearchController = undefined
      if (requestId === aiChatSkillRequestId) aiChatSkillsLoading.value = false
    }
  }
}, 250)

watch(
  () => skillMention.value?.query,
  (search) => {
    activeAiChatSkillIndex.value = 0
    const requestId = ++aiChatSkillRequestId
    aiChatSkillSearchController?.abort()
    aiChatSkillSearchController = undefined
    if (search === undefined) {
      aiChatSkillsLoading.value = false
      aiChatSkillsLoadFailed.value = false
      return
    }
    aiChatSkillsLoading.value = true
    aiChatSkillsLoadFailed.value = false
    aiChatSkills.value = []
    void searchAiChatSkills(search, requestId)
  }
)

function updateSkillMention(event: Event | HTMLTextAreaElement) {
  const textarea =
    event instanceof HTMLTextAreaElement ? event : (event.target as HTMLTextAreaElement)
  const value = textarea.value
  const cursor = textarea.selectionStart ?? value.length
  const start = value.lastIndexOf('@', cursor - 1)
  if (start < 0 || (start > 0 && !/\s/.test(value[start - 1]!))) {
    skillMention.value = null
    return
  }

  const query = value.slice(start + 1, cursor)
  if (/\s|@/.test(query)) {
    skillMention.value = null
    return
  }

  let end = start + 1
  while (end < value.length && !/\s/.test(value[end]!)) end += 1
  skillMention.value = { start, end, query }
}

function selectAiChatSkill(skill: AiChatSkill) {
  const mention = skillMention.value
  if (!mention) return

  const prefix = input.value.slice(0, mention.start)
  const suffix = input.value.slice(mention.end)
  const separator = suffix && /^\s/.test(suffix) ? '' : ' '
  input.value = `${prefix}@${skill.code}${separator}${suffix}`
  const cursor = prefix.length + skill.code.length + 1 + separator.length
  skillMention.value = null
  nextTick(() => {
    const textarea = document.getElementById('ai-chat-composer-input') as HTMLTextAreaElement | null
    textarea?.focus()
    textarea?.setSelectionRange(cursor, cursor)
  })
}
let mediaRecorder: MediaRecorder | null = null
let activeRecordingStream: MediaStream | null = null
let recordingChunks: Blob[] = []
let discardRecording = false
let componentUnmounted = false
let audioContext: AudioContext | null = null
let audioAnalyser: AnalyserNode | null = null
let audioSource: MediaStreamAudioSourceNode | null = null
let lastWaveformSampleAt = 0

const waveformHeights = ref<number[]>(Array.from({ length: 56 }, () => 8))
const currentTime = ref(Date.now())
const runClock = useIntervalFn(
  () => {
    currentTime.value = Date.now()
  },
  1000,
  { immediate: false }
)
watch(
  () => props.loading,
  (loading) => (loading ? runClock.resume() : runClock.pause()),
  { immediate: true }
)

const usageCloseTimer = useTimeoutFn(
  () => {
    usagePopoverOpen.value = false
  },
  180,
  { immediate: false }
)

const usageNumberFormatter = computed(() => new Intl.NumberFormat(locale.value))

function formatUsageTokens(value: number) {
  return usageNumberFormatter.value.format(value)
}

function formatUsageCost(value: number) {
  return new Intl.NumberFormat(locale.value, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(value)
}

function loadOlderMessagesAtStart() {
  if (props.hasOlderMessages && !props.loadingOlderMessages) emit('loadOlderMessages')
}

function openUsagePopover() {
  usageCloseTimer.stop()
  if (!usagePopoverOpen.value) {
    usagePopoverOpen.value = true
    emit('usageOpen')
  }
}

function scheduleCloseUsagePopover() {
  usageCloseTimer.stop()
  usageCloseTimer.start()
}

function preferredAudioMimeType() {
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((type) =>
    MediaRecorder.isTypeSupported(type)
  )
}

function stopWaveform() {
  stopWaveformFrame()
  audioSource?.disconnect()
  audioAnalyser?.disconnect()
  audioSource = null
  audioAnalyser = null
  void audioContext?.close()
  audioContext = null
  lastWaveformSampleAt = 0
  waveformHeights.value = Array.from({ length: 56 }, () => 8)
}

function updateWaveform() {
  if (!audioAnalyser) return
  const now = performance.now()
  if (now - lastWaveformSampleAt >= 50) {
    lastWaveformSampleAt = now
    const values = new Uint8Array(audioAnalyser.fftSize)
    audioAnalyser.getByteTimeDomainData(values)
    const volume = Math.sqrt(
      values.reduce((total, value) => total + (value - 128) ** 2, 0) / values.length
    )
    const peak = Math.min(volume / 18, 1)
    const nextHeight = Math.round(8 + peak * 28)
    waveformHeights.value = [...waveformHeights.value.slice(1), nextHeight]
  }
}

const { pause: stopWaveformFrame, resume: startWaveformFrame } = useRafFn(updateWaveform, {
  immediate: false,
})

function startWaveform(stream: MediaStream) {
  const browserWindow = window as Window &
    typeof globalThis & {
      webkitAudioContext?: typeof AudioContext
    }
  const AudioContextConstructor = browserWindow.AudioContext || browserWindow.webkitAudioContext
  if (!AudioContextConstructor) return
  audioContext = new AudioContextConstructor()
  audioAnalyser = audioContext.createAnalyser()
  audioAnalyser.fftSize = 256
  audioSource = audioContext.createMediaStreamSource(stream)
  audioSource.connect(audioAnalyser)
  startWaveformFrame()
}

onBeforeUnmount(() => {
  componentUnmounted = true
  aiChatSkillRequestId += 1
  aiChatSkillSearchController?.abort()
  discardRecording = true
  if (mediaRecorder?.state !== 'inactive') mediaRecorder?.stop()
  activeRecordingStream?.getTracks().forEach((track) => track.stop())
  activeRecordingStream = null
  stopWaveform()
  runClock.pause()
})

async function toggleRecording() {
  if (isPreparingRecording.value || props.disabled) return
  if (isRecording.value) {
    mediaRecorder?.stop()
    return
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    toast.error(t('ai_chat.voice.unsupported'))
    return
  }
  isPreparingRecording.value = true
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (componentUnmounted) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    activeRecordingStream = stream
    startWaveform(stream)
    const mimeType = preferredAudioMimeType()
    mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    recordingChunks = []
    discardRecording = false
    mediaRecorder.ondataavailable = (event) => event.data.size && recordingChunks.push(event.data)
    mediaRecorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      if (activeRecordingStream === stream) activeRecordingStream = null
      stopWaveform()
      const blob = new Blob(recordingChunks, { type: mediaRecorder?.mimeType || 'audio/webm' })
      const extension = blob.type.includes('mp4')
        ? 'mp4'
        : blob.type.includes('ogg')
          ? 'ogg'
          : 'webm'
      if (blob.size > 20 * 1024 * 1024) toast.error(t('ai_chat.voice.too_large'))
      else if (!discardRecording && blob.size) emit('voiceSend', blob, `voice-message.${extension}`)
      isRecording.value = false
      mediaRecorder = null
    }
    mediaRecorder.start()
    isRecording.value = true
  } catch {
    activeRecordingStream?.getTracks().forEach((track) => track.stop())
    activeRecordingStream = null
    stopWaveform()
    toast.error(t('ai_chat.voice.permission_denied'))
  } finally {
    isPreparingRecording.value = false
  }
}

function cancelRecording() {
  if (!isRecording.value) return
  discardRecording = true
  mediaRecorder?.stop()
}

const isControlled = computed(() => props.modelValue !== undefined)
const isOpen = computed({
  get: () => (isControlled.value ? Boolean(props.modelValue) : internalOpen.value),
  set: (value) => {
    if (!isControlled.value) {
      internalOpen.value = value
    }
    emit('update:modelValue', value)
  },
})

watch(isOpen, (open) => {
  if (!open) attachedFile.value = null
})

watch(
  () => props.currentConversationId,
  (currentId, previousId) => {
    if (currentId !== previousId) attachedFile.value = null
  }
)

const welcomeMessage = computed(() => props.welcomeMessage || t('ai_chat.welcome'))
const displayMessages = computed(() => {
  if (props.messages) {
    return props.messages.length > 0
      ? props.messages
      : [{ id: 'welcome', role: 'assistant' as const, content: welcomeMessage.value }]
  }

  return []
})

const suggestions = computed(() => [
  t('ai_chat.suggestions.permissions'),
  t('ai_chat.suggestions.audit_logs'),
  t('ai_chat.suggestions.api_keys'),
])
const showSuggestions = computed(
  () =>
    displayMessages.value.every((message) => message.id === 'welcome') &&
    !input.value.trim() &&
    !attachedFile.value &&
    !props.loading &&
    !props.disabled &&
    !props.approval &&
    !props.credentialDisclosure &&
    !isRecording.value &&
    !props.voiceTranscribing
)

const assistantTitle = computed(() => props.title || t('ai_chat.title'))
const inputPlaceholder = computed(
  () =>
    props.placeholder ||
    t(props.loading ? 'ai_chat.input_placeholder_while_generating' : 'ai_chat.input_placeholder')
)
const isStandalone = computed(() => props.mode === 'page')
let assistantLauncherPointerStart: { x: number; y: number } | undefined
let assistantLauncherWasDragged = false

const { style: assistantLauncherDragStyle } = useDraggable(assistantLauncherRef, {
  initialValue: {
    x: Math.max(0, window.innerWidth - 80),
    y: Math.max(0, window.innerHeight - 80),
  },
  containerElement: assistantRootRef,
  restrictInView: true,
  onStart: (_, event) => {
    assistantLauncherPointerStart = { x: event.clientX, y: event.clientY }
    assistantLauncherWasDragged = false
  },
  onMove: (_, event) => {
    if (
      assistantLauncherPointerStart &&
      Math.hypot(
        event.clientX - assistantLauncherPointerStart.x,
        event.clientY - assistantLauncherPointerStart.y
      ) > 3
    ) {
      assistantLauncherWasDragged = true
    }
  },
  onEnd: () => {
    assistantLauncherPointerStart = undefined
  },
})

const { chatHeight, chatWidth, startResize } = useAiChatResize()

const panelStyle = computed(() =>
  isStandalone.value
    ? undefined
    : { height: `${chatHeight.value}px`, width: `${chatWidth.value}px` }
)

const {
  isSelecting: isSelectingMessages,
  selectedKeys: selectedMessageKeys,
  selectableCount: selectableMessageCount,
  selectedMessages,
  getMessageKey,
  start: startMessageSelection,
  cancel: cancelMessageSelection,
  select: selectMessage,
  toggleAll: toggleAllMessages,
  prune: pruneSelectedMessages,
} = useAiChatMessageSelection(displayMessages)

const canImportSelectedMessages = computed(() => {
  const messages = selectedMessages.value
  return (
    props.canImportEvaluation &&
    !props.loading &&
    messages.length >= 2 &&
    messages.length <= 100 &&
    messages.every(
      (message, index) =>
        message.content.trim() &&
        Number.isSafeInteger(Number(message.id)) &&
        Number(message.id) > 0 &&
        message.role === (index % 2 === 0 ? 'user' : 'assistant')
    ) &&
    messages[0]?.role === 'user' &&
    messages.at(-1)?.role === 'assistant'
  )
})

function getConfirmation(timeline?: AiChatTimelineItem[]) {
  return [...(timeline ?? [])].reverse().find((item) => item.kind === 'confirmation')
}

function getConversationBoundaryLabel(message: DisplayAiChatMessage) {
  const confirmation = getConfirmation(message.timeline)
  if (!confirmation || confirmation.kind !== 'confirmation') return ''
  const actionKey = `ai_chat.actions.${confirmation.action}`
  return t('ai_chat.confirmation_separator', {
    action: te(actionKey) ? t(actionKey) : t('ai_chat.actions.generic'),
    status: t(`ai_chat.confirmation_status.${confirmation.status}`),
  })
}

function copySelectedMessagesAsMarkdown() {
  emit('copyMessagesAsMarkdown', selectedMessages.value)
  cancelMessageSelection()
}

function importSelectedMessages() {
  if (!canImportSelectedMessages.value) return
  emit('importMessages', selectedMessages.value)
  cancelMessageSelection()
}

async function generateSelectedMessagesImage() {
  if (selectedMessages.value.length === 0 || isGeneratingImage.value) return

  try {
    shareImageMessages.value = await Promise.all(
      selectedMessages.value.map(async (message) => ({
        ...message,
        imageDataUrl: await getAiChatMessageImageDataUrl(message, auth.token),
      }))
    )
    if (await generateShareImage(() => shareImageRef.value)) cancelMessageSelection()
  } catch {
    toast.error(t('ai_chat.share_image_failed'))
  } finally {
    shareImageMessages.value = []
  }
}

function openAssistant() {
  isOpen.value = true
}

function openAssistantFromLauncher(event: MouseEvent) {
  if (assistantLauncherWasDragged) {
    assistantLauncherWasDragged = false
    event.preventDefault()
    return
  }

  openAssistant()
}

function closeAssistant() {
  attachedFile.value = null
  skillMention.value = null
  isOpen.value = false
}

function clearChat() {
  attachedFile.value = null
  emit('clear')
}

function selectConversation(id: string | number) {
  if (String(id) !== String(props.currentConversationId)) attachedFile.value = null
  skillMention.value = null
  emit('selectConversation', id)
}

function sendMessage(message = input.value) {
  const content = message.trim()
  if ((!content && !attachedFile.value) || props.disabled) {
    return
  }

  if (props.loading) {
    if (!content) return
    emit('send', content)
  } else if (attachedFile.value) {
    emit('sendAttachment', content, attachedFile.value)
    attachedFile.value = null
  } else {
    emit('send', content)
  }
  input.value = ''
  skillMention.value = null
}

function openAttachmentPicker() {
  attachmentInputRef.value?.click()
}

function attachImage(file: File) {
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    toast.error(t('ai_chat.image.unsupported_type'))
    return
  }
  if (file.size > 20 * 1024 * 1024) {
    toast.error(t('ai_chat.image.too_large'))
    return
  }
  attachedFile.value = file
}

function selectAttachment(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name))) {
    if (file.size > 20 * 1024 * 1024) {
      toast.error(t('ai_chat.pdf.too_large'))
      return
    }
    pendingPdf.value =
      file.type === 'application/pdf'
        ? file
        : new File([file], file.name, { type: 'application/pdf' })
  } else {
    attachImage(file)
  }
}

function approvePdf() {
  if (pendingPdf.value) attachedFile.value = pendingPdf.value
  pendingPdf.value = null
}

function stopGeneration() {
  emit('stop')
}

function isCompositionConfirming(event?: KeyboardEvent) {
  const keyCode = event ? (event as KeyboardEvent & { keyCode?: number }).keyCode : undefined

  return (
    isComposingInput.value ||
    event?.isComposing ||
    keyCode === 229 ||
    Date.now() - compositionEndedAt.value < 120
  )
}

function handleSubmit() {
  if (isCompositionConfirming()) {
    return
  }

  sendMessage()
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && skillMention.value) {
    skillMention.value = null
    return
  }

  if (skillMention.value && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    if (matchingAiChatSkills.value.length) {
      event.preventDefault()
      const direction = event.key === 'ArrowDown' ? 1 : -1
      activeAiChatSkillIndex.value =
        (activeAiChatSkillIndex.value + direction + matchingAiChatSkills.value.length) %
        matchingAiChatSkills.value.length
      nextTick(() =>
        document
          .getElementById(`ai-chat-skill-option-${activeAiChatSkillIndex.value}`)
          ?.scrollIntoView({ block: 'nearest' })
      )
    }
    return
  }

  if (event.key !== 'Enter' || event.shiftKey) {
    return
  }

  if (isCompositionConfirming(event)) {
    return
  }

  const selectedSkill = matchingAiChatSkills.value[activeAiChatSkillIndex.value]
  if (skillMention.value && selectedSkill) {
    event.preventDefault()
    selectAiChatSkill(selectedSkill)
    return
  }

  event.preventDefault()
  sendMessage()
}

function handleComposerBlur() {
  skillMention.value = null
}

function handleComposerKeyup(event: KeyboardEvent) {
  if (event.key !== 'Enter' && event.key !== 'Escape') updateSkillMention(event)
}

function handleCompositionStart() {
  isComposingInput.value = true
}

function handleCompositionEnd() {
  isComposingInput.value = false
  compositionEndedAt.value = Date.now()
}

function handlePaste(event: ClipboardEvent) {
  const clipboardImage = Array.from(event.clipboardData?.items ?? [])
    .find((item) => item.kind === 'file' && item.type.startsWith('image/'))
    ?.getAsFile()
  if (clipboardImage) {
    const extension =
      clipboardImage.type === 'image/jpeg'
        ? 'jpg'
        : clipboardImage.type === 'image/webp'
          ? 'webp'
          : 'png'
    attachImage(
      new File([clipboardImage], `clipboard-image.${extension}`, { type: clipboardImage.type })
    )
  }

  const text = event.clipboardData?.getData('text/plain')

  if (!text || !/[\r\n\u2028\u2029]/.test(text)) {
    return
  }

  event.preventDefault()

  const textarea = event.target as HTMLTextAreaElement
  const start = textarea.selectionStart ?? input.value.length
  const end = textarea.selectionEnd ?? input.value.length
  const pastedText = text.replace(/[\r\n\u2028\u2029]+/g, '')
  const nextValue = `${input.value.slice(0, start)}${pastedText}${input.value.slice(end)}`
  const cursorPosition = start + pastedText.length

  input.value = nextValue

  nextTick(() => {
    textarea.setSelectionRange(cursorPosition, cursorPosition)
    updateSkillMention(textarea)
  })
}

watch(
  () => displayMessages.value,
  () => {
    pruneSelectedMessages()
  },
  { deep: true }
)
</script>

<template>
  <div
    ref="assistantRootRef"
    :class="
      isStandalone
        ? 'assistant-chat-root flex size-full flex-col'
        : 'assistant-chat-root pointer-events-none fixed inset-0 z-50'
    "
  >
    <div
      v-if="isOpen"
      :class="[
        'flex flex-col overflow-hidden border bg-card text-card-foreground',
        isStandalone
          ? 'relative size-full max-w-none rounded-none border-0 shadow-none'
          : 'pointer-events-auto absolute right-4 bottom-4 max-w-[calc(100vw-32px)] animate-in rounded-lg shadow-lg slide-in-from-bottom-5 fade-in',
      ]"
      :style="panelStyle"
    >
      <div
        v-if="!isStandalone"
        class="group absolute top-0 left-0 z-60 hidden size-4 cursor-nwse-resize items-center justify-center sm:flex"
        role="separator"
        :aria-label="t('ai_chat.resize_both')"
        @mousedown.prevent="startResize($event)"
      >
        <div
          class="size-2 rounded-br-sm border-r border-b border-border transition-colors group-hover:border-muted-foreground/50"
        />
      </div>

      <div class="flex items-center justify-between border-b bg-card px-4 py-3">
        <div class="flex min-w-0 items-center gap-2">
          <Popover v-model:open="usagePopoverOpen">
            <PopoverTrigger as-child>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                class="size-8 shrink-0 rounded-md border bg-background p-0 transition-colors hover:bg-muted"
                :title="t('ai_chat.usage.open')"
                :aria-label="t('ai_chat.usage.open')"
                @mouseenter="openUsagePopover"
                @mouseleave="scheduleCloseUsagePopover"
              >
                <span class="size-5 shrink-0" aria-hidden="true">
                  <AiChatAssistantAvatar />
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="bottom"
              align="start"
              class="w-80"
              @mouseenter="openUsagePopover"
              @mouseleave="scheduleCloseUsagePopover"
            >
              <div v-if="usageLoading" class="space-y-3" aria-live="polite">
                <div class="grid grid-cols-2 gap-2">
                  <div class="space-y-2 rounded-md border p-3">
                    <div class="h-3 w-16 animate-pulse rounded bg-muted" />
                    <div class="h-5 w-24 animate-pulse rounded bg-muted" />
                  </div>
                  <div class="space-y-2 rounded-md border p-3">
                    <div class="h-3 w-16 animate-pulse rounded bg-muted" />
                    <div class="h-5 w-24 animate-pulse rounded bg-muted" />
                  </div>
                </div>
                <p class="text-xs text-muted-foreground">{{ t('common.loading') }}</p>
              </div>
              <div v-else-if="usageError" class="space-y-3" role="alert">
                <p class="text-sm text-destructive">{{ usageError }}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="w-full"
                  @click="emit('usageOpen')"
                >
                  <RefreshCw class="mr-2 size-3.5" aria-hidden="true" />
                  {{ t('ai_chat.usage.retry') }}
                </Button>
              </div>
              <div v-else-if="usage" class="space-y-3">
                <div class="grid grid-cols-2 gap-2">
                  <div class="rounded-md border bg-muted/30 p-3">
                    <p class="text-xs text-muted-foreground">
                      {{ t('ai_chat.usage.total_tokens') }}
                    </p>
                    <p class="mt-1 text-lg font-semibold tabular-nums">
                      {{ formatUsageTokens(usage.totalTokens) }}
                    </p>
                  </div>
                  <div class="rounded-md border bg-muted/30 p-3">
                    <p class="text-xs text-muted-foreground">
                      {{ t('ai_chat.usage.estimated_cost') }}
                    </p>
                    <p
                      v-if="usage.estimatedCostUsd !== null"
                      class="mt-1 text-lg font-semibold tabular-nums"
                    >
                      {{ formatUsageCost(usage.estimatedCostUsd) }}
                    </p>
                    <p v-else class="mt-1 text-sm font-medium text-muted-foreground">
                      {{ t('ai_chat.usage.amount_placeholder') }}
                    </p>
                  </div>
                </div>

                <dl class="space-y-1.5 border-t pt-3 text-xs">
                  <div class="flex justify-between gap-3">
                    <dt class="text-muted-foreground">{{ t('ai_chat.usage.input_tokens') }}</dt>
                    <dd class="font-medium tabular-nums">
                      {{ formatUsageTokens(usage.inputTokens) }}
                    </dd>
                  </div>
                  <div class="flex justify-between gap-3">
                    <dt class="text-muted-foreground">{{ t('ai_chat.usage.output_tokens') }}</dt>
                    <dd class="font-medium tabular-nums">
                      {{ formatUsageTokens(usage.outputTokens) }}
                    </dd>
                  </div>
                  <div class="flex justify-between gap-3">
                    <dt class="text-muted-foreground">
                      {{ t('ai_chat.usage.cache_read_tokens') }}
                    </dt>
                    <dd class="font-medium tabular-nums">
                      {{ formatUsageTokens(usage.cacheReadTokens) }}
                    </dd>
                  </div>
                  <div class="flex justify-between gap-3">
                    <dt class="text-muted-foreground">
                      {{ t('ai_chat.usage.cache_write_tokens') }}
                    </dt>
                    <dd class="font-medium tabular-nums">
                      {{ formatUsageTokens(usage.cacheWriteTokens) }}
                    </dd>
                  </div>
                  <div class="flex justify-between gap-3">
                    <dt class="text-muted-foreground">{{ t('ai_chat.usage.model_calls') }}</dt>
                    <dd class="font-medium tabular-nums">
                      {{ formatUsageTokens(usage.modelCalls) }}
                    </dd>
                  </div>
                </dl>

                <div v-if="usage.models.length" class="space-y-2 border-t pt-3">
                  <p class="text-xs font-medium">{{ t('ai_chat.usage.by_model') }}</p>
                  <div
                    v-for="model in usage.models"
                    :key="`${model.providerId}:${model.modelId}`"
                    class="flex items-start justify-between gap-3 text-xs"
                  >
                    <span class="min-w-0 break-all text-muted-foreground">{{ model.modelId }}</span>
                    <span class="shrink-0 text-right font-medium tabular-nums">
                      <span class="block">{{ formatUsageTokens(model.totalTokens) }}</span>
                      <span
                        v-if="model.estimatedCostUsd !== null"
                        class="block font-normal text-muted-foreground"
                      >
                        {{ formatUsageCost(model.estimatedCostUsd) }}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            </PopoverContent>
          </Popover>
          <span class="truncate text-sm font-medium">{{ assistantTitle }}</span>
        </div>
        <div class="flex items-center gap-1">
          <Button
            v-if="!isSelectingMessages"
            variant="ghost"
            class="text-muted-foreground"
            size="icon-sm"
            :title="t('ai_chat.select_messages')"
            :aria-label="t('ai_chat.select_messages')"
            :disabled="loading || selectableMessageCount === 0"
            @click="startMessageSelection"
          >
            <ListChecks class="size-4" />
          </Button>
          <Button
            variant="ghost"
            class="text-muted-foreground"
            size="icon-sm"
            :title="t('ai_chat.new_chat')"
            :class="{ 'md:hidden': isStandalone }"
            @click="clearChat"
          >
            <MessageCirclePlus class="size-4" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button
                variant="ghost"
                size="icon-sm"
                class="text-muted-foreground"
                :title="t('ai_chat.history')"
                :class="{ 'md:hidden': isStandalone }"
              >
                <History class="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="max-h-80 w-64 overflow-y-auto">
              <div
                v-if="conversations.length === 0"
                class="p-3 text-center text-xs text-muted-foreground"
              >
                {{ t('ai_chat.no_history') }}
              </div>
              <DropdownMenuItem
                v-for="conversation in conversations"
                :key="conversation.id"
                class="group flex min-w-0 items-center justify-between gap-2"
                @click="selectConversation(conversation.id)"
              >
                <span
                  class="min-w-0 flex-1 truncate"
                  :class="{ 'font-medium': conversation.id === currentConversationId }"
                >
                  {{ conversation.title }}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  class="shrink-0 text-muted-foreground"
                  :title="t('common.delete')"
                  @click.stop="emit('deleteConversation', conversation.id)"
                >
                  <Trash2 class="size-3.5" />
                </Button>
              </DropdownMenuItem>
              <div v-if="hasMoreConversations" class="p-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  class="w-full"
                  :disabled="loadingConversations"
                  @click.stop="emit('loadMoreConversations')"
                >
                  {{
                    loadingConversations
                      ? t('ai_chat.loading_more_history')
                      : t('ai_chat.load_more_history')
                  }}
                </Button>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            v-if="!isStandalone"
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground"
            :title="t('ai_chat.minimize')"
            @click="closeAssistant"
          >
            <Minus class="size-4" />
          </Button>
          <Button
            v-if="!isStandalone"
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground"
            :title="t('common.cancel')"
            @click="closeAssistant"
          >
            <X class="size-4" />
          </Button>
        </div>
      </div>

      <div class="flex min-h-0 flex-1">
        <aside
          v-if="isStandalone"
          class="hidden w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex"
        >
          <div class="flex h-16 shrink-0 items-center justify-between border-b px-2">
            <h2 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {{ t('ai_chat.history') }}
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              :title="t('ai_chat.new_chat')"
              :aria-label="t('ai_chat.new_chat')"
              @click="clearChat"
            >
              <MessageCirclePlus class="size-4" aria-hidden="true" />
            </Button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto p-2">
            <div
              v-if="conversations.length === 0"
              class="rounded-lg px-3 py-6 text-center text-xs text-muted-foreground"
            >
              {{ t('ai_chat.no_history') }}
            </div>
            <div v-else class="space-y-1">
              <div
                v-for="conversation in conversations"
                :key="conversation.id"
                class="group flex min-w-0 items-center gap-1 rounded-lg"
              >
                <Button
                  type="button"
                  variant="ghost"
                  class="h-8 min-w-0 flex-1 justify-start gap-2 rounded-md p-2 text-left text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  :class="{
                    'bg-sidebar-accent font-medium text-sidebar-accent-foreground':
                      conversation.id === currentConversationId,
                  }"
                  @click="selectConversation(conversation.id)"
                >
                  <MessageCircle class="size-3.5 shrink-0" aria-hidden="true" />
                  <span class="min-w-0 flex-1 truncate">{{ conversation.title }}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  class="shrink-0 text-sidebar-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:opacity-100"
                  :title="t('common.delete')"
                  :aria-label="t('common.delete')"
                  @click="emit('deleteConversation', conversation.id)"
                >
                  <Trash2 class="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
            <Button
              v-if="hasMoreConversations"
              type="button"
              variant="ghost"
              size="sm"
              class="mt-2 w-full text-sidebar-foreground"
              :disabled="loadingConversations"
              @click="emit('loadMoreConversations')"
            >
              {{
                loadingConversations
                  ? t('ai_chat.loading_more_history')
                  : t('ai_chat.load_more_history')
              }}
            </Button>
          </div>
          <div v-if="$slots.sidebarFooter" class="shrink-0 border-t p-2">
            <slot name="sidebarFooter" />
          </div>
        </aside>

        <div class="flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            v-if="isSelectingMessages"
            class="flex items-center gap-2 border-b bg-muted/30 px-4 py-2"
          >
            <Checkbox
              :disabled="isGeneratingImage"
              :model-value="
                selectedMessages.length === selectableMessageCount && selectableMessageCount > 0
              "
              :aria-label="t('ai_chat.select_all_messages')"
              @update:model-value="toggleAllMessages($event === true)"
            />
            <span class="min-w-0 flex-1 text-xs text-muted-foreground">
              {{ t('ai_chat.selected_messages', { count: selectedMessages.length }) }}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              :disabled="isGeneratingImage"
              :title="t('common.cancel')"
              :aria-label="t('common.cancel')"
              @click="cancelMessageSelection"
            >
              <X class="size-4" aria-hidden="true" />
            </Button>
            <ButtonGroup>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                :disabled="selectedMessages.length === 0 || isGeneratingImage"
                :title="t('ai_chat.copy_as_markdown')"
                :aria-label="t('ai_chat.copy_as_markdown')"
                @click="copySelectedMessagesAsMarkdown"
              >
                <Copy class="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                :disabled="selectedMessages.length === 0 || isGeneratingImage"
                :title="
                  isGeneratingImage ? t('ai_chat.generating_image') : t('ai_chat.generate_image')
                "
                :aria-label="
                  isGeneratingImage ? t('ai_chat.generating_image') : t('ai_chat.generate_image')
                "
                @click="generateSelectedMessagesImage"
              >
                <LoaderCircle
                  v-if="isGeneratingImage"
                  class="size-4 animate-spin"
                  aria-hidden="true"
                />
                <ImageDown v-else class="size-4" aria-hidden="true" />
              </Button>
              <Button
                v-if="canImportEvaluation"
                type="button"
                variant="outline"
                size="icon-sm"
                :disabled="!canImportSelectedMessages || isGeneratingImage"
                :title="t('ai_chat.add_to_evaluations')"
                :aria-label="t('ai_chat.add_to_evaluations')"
                @click="importSelectedMessages"
              >
                <CircleCheck class="size-4" aria-hidden="true" />
              </Button>
            </ButtonGroup>
          </div>

          <div class="relative min-h-0 flex-1 p-4">
            <MessageScrollerProvider
              auto-scroll
              default-scroll-position="end"
              :scroll-edge-threshold="24"
            >
              <MessageScroller>
                <MessageScrollerViewport @reach-start="loadOlderMessagesAtStart">
                  <MessageScrollerContent
                    :class="isSelectingMessages ? 'gap-y-6 px-3' : 'gap-y-3 px-3'"
                  >
                    <div
                      v-if="loadingOlderMessages"
                      class="flex items-center justify-center gap-2 py-3 text-xs text-muted-foreground"
                      role="status"
                      aria-live="polite"
                    >
                      <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
                      {{ t('ai_chat.loading_older_messages') }}
                    </div>
                    <template
                      v-for="(message, index) in displayMessages"
                      :key="message.id ?? index"
                    >
                      <MessageScrollerItem
                        :message-id="String(message.id ?? index)"
                        :scroll-anchor="message.role === 'user'"
                        class="space-y-3"
                      >
                        <AiChatMessageItem
                          :message="message"
                          :all-messages="displayMessages"
                          :streaming-message-id="streamingMessageId"
                          :current-time="
                            message.status === 'pending' || message.status === 'streaming'
                              ? currentTime
                              : undefined
                          "
                          :loading="loading"
                          :show-message-actions="showMessageActions && !isSelectingMessages"
                          :selectable="isSelectingMessages && !isGeneratingImage"
                          :selected="selectedMessageKeys.has(getMessageKey(message, index))"
                          @copy="emit('copyMessage', $event)"
                          @retry="emit('retryMessage', $event)"
                          @select="
                            (selectedMessage, selected) =>
                              selectMessage(selectedMessage, index, selected)
                          "
                        />
                        <div
                          v-if="getConversationBoundaryLabel(message)"
                          class="my-4 flex w-full items-center gap-3 px-2 text-xs text-muted-foreground"
                          role="status"
                        >
                          <div class="h-px flex-1 bg-border/70" />
                          <CircleCheck
                            class="size-3.5 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                          <span class="shrink-0">{{ getConversationBoundaryLabel(message) }}</span>
                          <div class="h-px flex-1 bg-border/70" />
                        </div>
                      </MessageScrollerItem>
                    </template>
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton>
                  <ChevronDown class="size-3.5" />
                  <span class="sr-only">{{ t('ai_chat.scroll_to_latest') }}</span>
                </MessageScrollerButton>
              </MessageScroller>
            </MessageScrollerProvider>
          </div>

          <div :class="isStandalone ? 'px-16 pt-0' : 'p-3 pt-0'">
            <AiChatCredentialCard
              v-if="credentialDisclosure && !loading && !approval"
              :credential="credentialDisclosure"
              @copy="emit('copyCredential', $event)"
              @dismiss="emit('dismissCredential')"
            />
            <AiChatApprovalCard
              v-if="approval"
              :approval="approval"
              :loading="approvalLoading"
              :cancelling="approvalCancelling"
              :disabled="disabled"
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
                :disabled="voiceTranscribing"
                @click="cancelRecording"
              >
                <X class="size-4" />
              </Button>
              <div v-if="voiceTranscribing" class="flex min-w-0 flex-1 items-center justify-center">
                <span class="text-sm text-muted-foreground">{{
                  t('ai_chat.voice.transcribing')
                }}</span>
              </div>
              <div
                v-else
                class="flex min-w-0 flex-1 items-center justify-center gap-0.5 px-2"
                aria-hidden="true"
              >
                <span
                  v-for="index in 56"
                  :key="index"
                  class="h-9 w-1 origin-center rounded-full bg-muted-foreground/25 transition-transform duration-75"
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
                :title="
                  voiceTranscribing ? t('ai_chat.voice.transcribing') : t('ai_chat.voice.send')
                "
                :aria-label="
                  voiceTranscribing ? t('ai_chat.voice.transcribing') : t('ai_chat.voice.send')
                "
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
                id="ai-chat-skill-menu"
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
                <p
                  v-else-if="matchingAiChatSkills.length === 0"
                  class="assistant-skill-mention-status"
                >
                  {{ t('ai_chat.skill_picker_empty') }}
                </p>
                <button
                  v-for="(skill, index) in matchingAiChatSkills"
                  :id="`ai-chat-skill-option-${index}`"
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
                  id="ai-chat-composer-input"
                  v-model="input"
                  rows="1"
                  :placeholder="inputPlaceholder"
                  :aria-label="t('ai_chat.input_placeholder')"
                  :role="skillMention && !disabled ? 'combobox' : undefined"
                  aria-autocomplete="list"
                  :aria-multiline="skillMention && !disabled ? true : undefined"
                  :aria-expanded="Boolean(skillMention && !disabled)"
                  :aria-controls="skillMention && !disabled ? 'ai-chat-skill-menu' : undefined"
                  :aria-activedescendant="
                    skillMention && matchingAiChatSkills.length
                      ? `ai-chat-skill-option-${activeAiChatSkillIndex}`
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
                  <InputGroupButton
                    v-if="!loading"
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
        </div>
      </div>
    </div>

    <div
      v-else
      ref="assistantLauncherRef"
      class="group pointer-events-auto absolute z-50 touch-none select-none"
      :style="assistantLauncherDragStyle"
    >
      <Button
        variant="ghost"
        :title="assistantTitle"
        :aria-label="assistantTitle"
        @click="openAssistantFromLauncher"
        class="assistant-launcher-button relative z-10 size-16 cursor-grab rounded-xl bg-transparent p-0 text-foreground shadow-none hover:bg-transparent active:cursor-grabbing"
      >
        <span
          class="assistant-launcher-cat relative block size-full"
          :class="{ 'animate-pulse': loading }"
          aria-hidden="true"
        >
          <img
            :src="assistantLauncherCat"
            alt=""
            draggable="false"
            class="size-full object-contain"
          />
          <img
            :src="assistantLauncherCatHover"
            alt=""
            draggable="false"
            class="assistant-launcher-cat-hover pointer-events-none absolute inset-0 size-full object-contain"
          />
        </span>
        <div
          v-if="loading"
          class="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full border-2 border-background bg-primary shadow-sm"
        >
          <div class="size-1 rounded-full bg-primary-foreground" />
        </div>
      </Button>
    </div>

    <div
      v-if="shareImageMessages.length"
      ref="shareImageRef"
      class="ai-chat-share-image-poster pointer-events-none fixed top-0 left-0 z-[-1] w-[720px] bg-white px-10 py-9 text-slate-900 opacity-0"
      aria-hidden="true"
    >
      <header class="mb-7 border-b border-slate-200 pb-5">
        <h1 class="text-xl font-semibold">{{ t('ai_chat.shared_conversation') }}</h1>
        <p class="mt-1 text-sm text-slate-500">
          {{ t('ai_chat.selected_messages', { count: shareImageMessages.length }) }}
        </p>
      </header>
      <div class="space-y-5">
        <article
          v-for="(message, index) in shareImageMessages"
          :key="message.id ?? index"
          class="flex flex-col gap-1.5"
          :class="message.role === 'user' ? 'items-end' : 'items-start'"
        >
          <span class="text-xs font-medium text-slate-500">
            {{ message.role === 'user' ? t('ai_chat.user') : t('ai_chat.assistant') }}
          </span>
          <div
            class="max-w-full rounded-xl px-4 py-3 text-sm leading-6"
            :class="
              message.role === 'user'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-slate-50 text-slate-900'
            "
          >
            <img
              v-if="message.imageDataUrl"
              :src="message.imageDataUrl"
              :alt="t('ai_chat.image.preview')"
              class="mb-3 max-h-[480px] max-w-full rounded-lg object-contain"
            />
            <AiMessageContent
              v-if="message.role === 'assistant' && message.content.trim()"
              :content="message.content"
            />
            <p v-else-if="message.content.trim()" class="break-words whitespace-pre-wrap">
              {{ message.content }}
            </p>
          </div>
        </article>
      </div>
    </div>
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
