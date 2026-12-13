# AI Assistant Desktop

This Tauri package provides the native window and platform integrations for `assistant-web`. It does not implement a separate UI or AI runtime.

## Development and build

Start the backend, then start the Web client and desktop shell in separate terminals:

```bash
pnpm --dir apps/assistant-web dev
pnpm --dir apps/assistant-desktop dev
```

Tauri connects to the Web client at `https://localhost:17070`. The desktop package commands are `dev`, `build`, and `build:app`; its typecheck, lint, test, and format scripts run the corresponding Cargo checks. See the [development guide](../../docs/development.md).

Production builds package the assistant-web `dist/` output. An API server can be selected on first launch; the app checks `/api/v1/health/ready` before saving the origin. Local development uses `https://localhost:13333`. During desktop development the Web origin is `https://localhost:17070`, so backend `CORS_ORIGIN` must include that origin. Remote servers must use HTTPS. Changing the origin clears the stored login token.

The packaged app supports email/password and 2FA. GitHub OAuth is hidden until a native callback flow is available. Automatic updates are not configured; releases require platform signing and distribution setup.

The login screen can remember one account per installation when selected. Credentials are stored in the operating system's secure credential store and are only filled for the configured server origin. Unchecking the option and completing a login removes saved credentials for that server. Linux requires an available Secret Service provider.

The usage summary's receipt action opens a transparent, always-on-top receipt window. macOS raises it above the menu bar and shows it across Spaces; Windows and Linux place the simulated notch at the top center of the primary display's work area. The floating toolbar reuses the Web receipt's theme, replay, copy, download, and close actions.

On macOS, the app declares the microphone usage description for voice recording. Keep Tauri permissions and the Content Security Policy limited to the integrations the app uses. Desktop constraints are in [`AGENTS.md`](AGENTS.md); shared UI and AI behavior are documented in the [assistant-web README](../assistant-web/README.md).
