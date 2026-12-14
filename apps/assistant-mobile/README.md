# AI Assistant Mobile

Capacitor iOS and Android shell for the existing assistant client. The app uses the routes, authentication, conversation state, shared chat UI, and API client from `apps/assistant-web` and `apps/frontend`; it does not add a second chat implementation or backend API.

Voice input records a short clip, sends it to the existing ASR endpoint, and submits the transcript as a normal message. Assistant replies can be read aloud from the existing audio player. This client does not provide live, full-duplex voice conversations.

The attachment menu can take a photo, choose one from the photo library, or use the existing file picker for images and PDFs. The camera captures JPEG; selected photos are resized by the native picker when supported and pass through the shared image size and format checks before they are sent.

- Select the API server on first launch. Remote servers require HTTPS.
- Allow `capacitor://localhost` (iOS) and `https://localhost` (Android) in `CORS_ORIGIN`.
- For device testing, trust the development CA and use the host LAN address. See [local HTTPS](../../docs/getting-started.md#本地连接).

## Development and native builds

```sh
pnpm --dir apps/assistant-mobile dev
pnpm --dir apps/assistant-mobile typecheck
pnpm --dir apps/assistant-mobile build
pnpm --dir apps/assistant-mobile cap:sync
pnpm --dir apps/assistant-mobile cap open ios
pnpm --dir apps/assistant-mobile cap open android
```

- Build and install with Xcode or Android Studio. Set `VITE_API_URL` at build time for a shared default server.
- The app requests microphone, camera and photo access when the user selects the corresponding action.

The launcher icon and native splash screens use the shared assistant logo at `apps/frontend/src/assets/assistant-logo.svg`. The `assistant-mobile` workflow in the root `codemagic.yaml` builds an Android debug APK and a development-signed iOS IPA.

For Personal Team profile refresh, certificate export, and Codemagic setup, see the [iOS device signing guide](../../docs/mobile-ios-signing.md).
