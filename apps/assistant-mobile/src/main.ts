import '../../assistant-web/src/assets/main.css'

import { registerAiChatNativeMediaBridge } from '@api-starter-kit/ai-chat/native-media'
import { imageExtensionFromMime } from '@api-starter-kit/ai-chat/image-mime'
import { mountAssistantApp } from '@api-starter-kit/assistant-shell/mount'
import { Camera, EncodingType } from '@capacitor/camera'
import { Capacitor } from '@capacitor/core'

import App from '@/App.vue'
import i18n, { loadLocaleMessages } from '@/i18n'

function getPluginErrorCode(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error ? error.code : null
}

async function photoFile(webPath: string | undefined) {
  if (!webPath) return null

  const response = await fetch(webPath)
  if (!response.ok) throw new Error('Unable to read selected photo')

  const blob = await response.blob()
  const type = blob.type || 'image/jpeg'
  const extension = imageExtensionFromMime(type, 'jpg')

  return new File([blob], `assistant-photo.${extension}`, {
    type,
  })
}

if (Capacitor.isNativePlatform()) {
  registerAiChatNativeMediaBridge({
    async takePhoto() {
      try {
        const result = await Camera.takePhoto({
          quality: 85,
          targetWidth: 2048,
          targetHeight: 2048,
          encodingType: EncodingType.JPEG,
        })
        return await photoFile(result.webPath)
      } catch (error) {
        if (getPluginErrorCode(error) === 'OS-PLUG-CAMR-0006') return null
        throw error
      }
    },
    async choosePhoto() {
      try {
        const { results } = await Camera.chooseFromGallery({
          quality: 85,
          targetWidth: 2048,
          targetHeight: 2048,
        })
        return await photoFile(results[0]?.webPath)
      } catch (error) {
        if (getPluginErrorCode(error) === 'OS-PLUG-CAMR-0020') return null
        throw error
      }
    },
  })
}

await mountAssistantApp({
  rootComponent: App,
  i18n,
  loadLocaleMessages,
  accountViews: {
    login: () => import('@/views/LoginView.vue'),
    changePassword: () => import('@/views/ChangePasswordView.vue'),
    profile: () => import('@/views/ProfileView.vue'),
  },
})
