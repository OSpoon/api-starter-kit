export interface AiChatNativeMediaBridge {
  takePhoto(): Promise<File | null>
  choosePhoto(): Promise<File | null>
}

let nativeMediaBridge: AiChatNativeMediaBridge | null = null

export function registerAiChatNativeMediaBridge(bridge: AiChatNativeMediaBridge) {
  nativeMediaBridge = bridge
}

export function isAiChatMobileRuntime() {
  return nativeMediaBridge !== null
}

export function takeAiChatPhoto() {
  return nativeMediaBridge?.takePhoto() ?? Promise.resolve(null)
}

export function chooseAiChatPhoto() {
  return nativeMediaBridge?.choosePhoto() ?? Promise.resolve(null)
}
