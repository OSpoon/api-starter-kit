# Authenticator Mobile

A Capacitor companion app for the project's 2FA accounts. It supports project TOTP setup QR scanning and manual entry, live codes, search, copy, edit/delete, and manual or alphabetical ordering. It can create six-digit-password encrypted offline backups and restore this app's backups by merging accounts.

The app is standalone and offline: it does not call the backend. To protect a backend administrator account, scan the QR code from the backend's 2FA setup page; it is a standard `otpauth://` URI, so no integration is needed. The vault is stored as a versioned envelope; older bare-array vaults are read and rewritten on the next save, and unreadable data keeps the app locked instead of being overwritten. The H5 UI reuses the shared shadcn-vue primitives from `@api-starter-kit/ui`, with authenticator-specific theme tokens.

| Surface         | Storage and access                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| iOS and Android | Secure Storage with iCloud sync disabled. Launch and foreground access require biometrics or device credentials. Failed authentication or missing screen lock keeps accounts locked. |
| Browser preview | In-memory accounts only, without native authentication. Use test accounts.                                                                                                           |
| Offline backups | PBKDF2-SHA256 and AES-256-GCM with a six-digit password. Restore also accepts legacy passphrases.                                                                                    |

```sh
pnpm --dir apps/authenticator-mobile dev
pnpm --dir apps/authenticator-mobile check:totp
pnpm --dir apps/authenticator-mobile build
pnpm --dir apps/authenticator-mobile exec cap sync
pnpm --dir apps/authenticator-mobile exec cap open ios
pnpm --dir apps/authenticator-mobile exec cap open android
```

The native QR scanner requires the installed iOS or Android app.

## Cloud builds

The repository root `codemagic.yaml` defines a manually triggered Codemagic workflow named **Authenticator Mobile (Android + iOS Device)**. It builds an Android debug APK and a development-signed iOS IPA. iOS signing requires a matching Apple Development certificate and provisioning profile in Codemagic; the profile must include the iPhone's registered device identifier and remain valid for installation.

For Personal Team profile refresh, certificate export, and Codemagic setup, see the [iOS device signing guide](../../docs/mobile-ios-signing.md).
