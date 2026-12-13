# AI Assistant Mobile

Capacitor iOS and Android shell for the existing assistant client. The app uses the routes, authentication, conversation state, shared chat UI, and API client from `apps/assistant-web` and `apps/frontend`; it does not add a second chat implementation or backend API.

Voice input records a short clip, sends it to the existing ASR endpoint, and submits the transcript as a normal message. Assistant replies can be read aloud from the existing audio player. This client does not provide live, full-duplex voice conversations.

The attachment menu can take a photo, choose one from the photo library, or use the existing file picker for images and PDFs. The camera captures JPEG; selected photos are resized by the native picker when supported and pass through the shared image size and format checks before they are sent.

On first launch, choose the API server in the connection screen. Remote servers must use HTTPS and allow both native origins in `CORS_ORIGIN`: `capacitor://localhost` for iOS and `https://localhost` for Android. The local development server reuses the backend certificates, listens on `https://localhost:17080`, and proxies `/api/v1` to `https://localhost:13333` by default. When backend `HTTPS_ENABLED=false`, the mobile page stays on HTTPS and the proxy target returns to `http://localhost:13333`. A phone opening that page, or the installed app connecting to the local API, must trust the development CA and use the host LAN address instead of the phone's own localhost.

## Development and native builds

```sh
pnpm --dir apps/assistant-mobile dev
pnpm --dir apps/assistant-mobile typecheck
pnpm --dir apps/assistant-mobile build
pnpm --dir apps/assistant-mobile cap:sync
pnpm --dir apps/assistant-mobile cap open ios
pnpm --dir apps/assistant-mobile cap open android
```

The installed app requests microphone permission when voice recording starts and camera/photo access when the user chooses those attachment actions. Build and install the iOS app with Xcode and the Android app with Android Studio. Set `VITE_API_URL` at build time only when all installations should default to the same API server; otherwise the connection screen lets users choose their server.

The launcher icon and native splash screens use the shared assistant logo at `apps/frontend/src/assets/assistant-logo.svg`. The `assistant-mobile` workflow in the root `codemagic.yaml` builds an Android debug APK and a development-signed iOS IPA.

For Personal Team profile refresh, certificate export, and Codemagic setup, see the [iOS device signing guide](../../docs/mobile-ios-signing.md).
