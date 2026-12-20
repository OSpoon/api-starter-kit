import { useI18n } from 'vue-i18n'
import { useRafFn } from '@vueuse/core'
import { onBeforeUnmount, type Ref, ref } from 'vue'
import { toast } from 'vue-sonner'

export function useAiChatVoiceRecorder(options: {
  disabled: Readonly<Ref<boolean>>
  send: (audio: Blob, fileName: string) => void
}) {
  const { t } = useI18n()
  const isRecording = ref(false)
  const isPreparingRecording = ref(false)
  const waveformHeights = ref<number[]>(Array.from({ length: 56 }, () => 8))
  let mediaRecorder: MediaRecorder | null = null
  let activeRecordingStream: MediaStream | null = null
  let recordingChunks: Blob[] = []
  let discardRecording = false
  let componentUnmounted = false
  let audioContext: AudioContext | null = null
  let audioAnalyser: AnalyserNode | null = null
  let audioSource: MediaStreamAudioSourceNode | null = null
  let lastWaveformSampleAt = 0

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
    if (now - lastWaveformSampleAt < 50) return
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

  function preferredAudioMimeType() {
    return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((type) =>
      MediaRecorder.isTypeSupported(type)
    )
  }

  onBeforeUnmount(() => {
    componentUnmounted = true
    discardRecording = true
    if (mediaRecorder?.state !== 'inactive') mediaRecorder?.stop()
    activeRecordingStream?.getTracks().forEach((track) => track.stop())
    activeRecordingStream = null
    stopWaveform()
  })

  async function toggleRecording() {
    if (isPreparingRecording.value || options.disabled.value) return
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
        else if (!discardRecording && blob.size) options.send(blob, `voice-message.${extension}`)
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

  return { isRecording, isPreparingRecording, waveformHeights, toggleRecording, cancelRecording }
}
