# Authenticator Mobile Addendum

Follow the repository-level `AGENTS.md`. This package is a standalone,
offline Capacitor TOTP app. It does not call `apps/backend`, and no other
application depends on it; it can be deleted without touching other apps
(see `docs/template-capabilities.md`).

- UI primitives come from `@api-starter-kit/ui` only. Do not import from
  `apps/frontend`, `apps/assistant-*`, or the backend.
- Secrets (TOTP seeds, backup passwords) are never logged, sent over the
  network, or stored outside the native Secure Storage. Browser preview keeps
  accounts in memory only and is for test accounts.
- Native access requires biometrics or device credentials; do not add a path
  that reads accounts while the app is locked.
- Backup format changes must stay backward compatible: restore keeps reading
  every earlier version and legacy passphrases. Bump the format `version`
  rather than editing the meaning of an existing one.
- Keep TOTP, backup, and ordering logic in `src/features/authenticator/services`
  as framework-free modules so `scripts/check-*.mjs` can run them under Node.
  Use `.ts` import extensions inside these modules.
- Any change to TOTP, backup, or vault behavior needs a regression check in
  `scripts/`. Verify with `pnpm --filter ./apps/authenticator-mobile test`,
  `typecheck`, `format:check`, and `build`.
- Locale strings live in `src/main.ts` for `zh` and `en`; update both.
