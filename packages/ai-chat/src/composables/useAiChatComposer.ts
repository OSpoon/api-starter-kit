import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import { useDebounceFn } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, type Ref, ref, watch } from 'vue'
import { toast } from 'vue-sonner'

import { type AiChatSkill, listAiChatSkills } from '../api'

export function useAiChatComposer(options: {
  disabled: Readonly<Ref<boolean>>
  loading: Readonly<Ref<boolean>>
  open: Readonly<Ref<boolean>>
  conversationId: Readonly<Ref<string | number | null>>
  resetKey: Readonly<Ref<number>>
  send: (message: string) => void
  sendAttachment: (message: string, file: File) => void
}) {
  const { t } = useI18n()
  const auth = useAuthStore()
  const attachmentInputRef = ref<HTMLInputElement | null>(null)
  const attachedFile = ref<File | null>(null)
  const pendingPdf = ref<File | null>(null)
  const attachedImagePreview = ref<string | null>(null)
  const input = ref('')
  const skillMention = ref<{ start: number; end: number; query: string } | null>(null)
  const skills = ref<AiChatSkill[]>([])
  const skillsLoading = ref(false)
  const skillsLoadFailed = ref(false)
  const activeSkillIndex = ref(0)
  let skillRequestId = 0
  let skillSearchController: AbortController | undefined
  const isComposingInput = ref(false)
  const compositionEndedAt = ref(0)

  watch(attachedFile, (file, _previous, onCleanup) => {
    if (!file || file.type === 'application/pdf') {
      attachedImagePreview.value = null
      return
    }
    const preview = URL.createObjectURL(file)
    attachedImagePreview.value = preview
    onCleanup(() => URL.revokeObjectURL(preview))
  })

  const matchingSkills = computed(() => {
    const query = skillMention.value?.query.toLocaleLowerCase() ?? ''
    return skills.value.filter(
      (skill) =>
        !query ||
        skill.code.toLocaleLowerCase().includes(query) ||
        skill.name.toLocaleLowerCase().includes(query)
    )
  })

  const searchSkills = useDebounceFn(async (search: string, requestId: number) => {
    if (requestId !== skillRequestId) return
    const controller = new AbortController()
    skillSearchController = controller
    try {
      const result = await listAiChatSkills(auth.token, search, controller.signal)
      if (requestId === skillRequestId) skills.value = result.items
    } catch {
      if (!controller.signal.aborted && requestId === skillRequestId) {
        skillsLoadFailed.value = true
      }
    } finally {
      if (skillSearchController === controller) {
        skillSearchController = undefined
        if (requestId === skillRequestId) skillsLoading.value = false
      }
    }
  }, 250)

  watch(
    () => skillMention.value?.query,
    (search) => {
      activeSkillIndex.value = 0
      const requestId = ++skillRequestId
      skillSearchController?.abort()
      skillSearchController = undefined
      if (search === undefined) {
        skillsLoading.value = false
        skillsLoadFailed.value = false
        return
      }
      skillsLoading.value = true
      skillsLoadFailed.value = false
      skills.value = []
      void searchSkills(search, requestId)
    }
  )

  watch(options.open, (open) => {
    if (!open) attachedFile.value = null
  })

  watch(options.conversationId, (currentId, previousId) => {
    if (currentId !== previousId) {
      attachedFile.value = null
      skillMention.value = null
    }
  })

  watch(options.resetKey, () => {
    attachedFile.value = null
    skillMention.value = null
  })

  onBeforeUnmount(() => {
    skillRequestId += 1
    skillSearchController?.abort()
  })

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

  function selectSkill(skill: AiChatSkill) {
    const mention = skillMention.value
    if (!mention) return

    const prefix = input.value.slice(0, mention.start)
    const suffix = input.value.slice(mention.end)
    const separator = suffix && /^\s/.test(suffix) ? '' : ' '
    input.value = `${prefix}@${skill.code}${separator}${suffix}`
    const cursor = prefix.length + skill.code.length + 1 + separator.length
    skillMention.value = null
    nextTick(() => {
      const textarea = document.getElementById(
        'ai-chat-composer-input'
      ) as HTMLTextAreaElement | null
      textarea?.focus()
      textarea?.setSelectionRange(cursor, cursor)
    })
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

  function sendMessage(message = input.value) {
    const content = message.trim()
    if ((!content && !attachedFile.value) || options.disabled.value) return

    if (options.loading.value) {
      if (!content) return
      options.send(content)
    } else if (attachedFile.value) {
      options.sendAttachment(content, attachedFile.value)
      attachedFile.value = null
    } else {
      options.send(content)
    }
    input.value = ''
    skillMention.value = null
  }

  function handleSubmit() {
    if (!isCompositionConfirming()) sendMessage()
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

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && skillMention.value) {
      skillMention.value = null
      return
    }

    if (skillMention.value && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      if (matchingSkills.value.length) {
        event.preventDefault()
        const direction = event.key === 'ArrowDown' ? 1 : -1
        activeSkillIndex.value =
          (activeSkillIndex.value + direction + matchingSkills.value.length) %
          matchingSkills.value.length
        nextTick(() =>
          document
            .getElementById(`ai-chat-skill-option-${activeSkillIndex.value}`)
            ?.scrollIntoView({ block: 'nearest' })
        )
      }
      return
    }

    if (event.key !== 'Enter' || event.shiftKey || isCompositionConfirming(event)) return

    const selectedSkill = matchingSkills.value[activeSkillIndex.value]
    if (skillMention.value && selectedSkill) {
      event.preventDefault()
      selectSkill(selectedSkill)
      return
    }

    event.preventDefault()
    sendMessage()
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
    if (!text || !/[\r\n\u2028\u2029]/.test(text)) return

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

  function openAttachmentPicker() {
    attachmentInputRef.value?.click()
  }

  function attachImage(file: File) {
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
    const target = event.target as HTMLInputElement
    const file = target.files?.[0]
    target.value = ''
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

  return {
    attachmentInputRef,
    attachedFile,
    pendingPdf,
    attachedImagePreview,
    input,
    skillMention,
    skills,
    skillsLoading,
    skillsLoadFailed,
    activeSkillIndex,
    matchingSkills,
    isComposingInput,
    compositionEndedAt,
    updateSkillMention,
    selectSkill,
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
  }
}
