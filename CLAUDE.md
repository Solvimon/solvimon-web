# Claude Code Guidelines

## Security

Apply these checks whenever writing or reviewing code in this repository.

### Path traversal (Node.js scripts)

Any file path derived from external input (arguments, config, environment) must be normalised and confirmed to sit inside the intended directory before use. See the existing guard in `scripts/check-translations.mjs` as the reference pattern:

```ts
const filePath = path.normalize(path.join(baseDir, untrustedSegment));
if (!filePath.startsWith(baseDir + path.sep)) {
    throw new Error(`Suspicious path: ${filePath}`);
}
```

### XSS

- Vue 3 templates escape output by default — keep it that way.
- Never use `v-html` with content that originates from user input or API responses.
- ICU translation strings may contain `<strong>` and similar tags rendered via `v-html`; only safe, hard-coded tags are acceptable there — never interpolate user data into those strings.

### Authentication & tokens

- The bearer token is injected by `createRequestService` — do not read or forward `accessToken` anywhere else.
- Never log tokens, credentials, or full authorization headers (not even to `console.error`).
- Token parsing (`parseToken` in `src/utils/token.ts`) must stay within a try/catch; never let a malformed token propagate uncaught.

### API requests

- Always use `createRequestService` for API calls — it handles auth headers and error propagation consistently.
- URL construction uses `new URL()` + `searchParams.append()` — never build URLs by string concatenation.
  Put ids in a path with `buildUrl` (`src/services/requests.lib.ts`), which encodes each as one segment.
- Requests send `credentials: 'omit'`, and callers cannot set `credentials`, to prevent credential
  leakage in cross-origin requests. The only exception is the identity token pair — `/oauth/token` and
  `/oauth/refresh-token` — which authenticate on an `HttpOnly` refresh cookie. `src/services/tokens.ts`
  opts in with `createRequestService({ includeRefreshCookie: true })`, and `requests.ts` sends
  `include` only to those two paths. Do not opt in anywhere else.

### Input validation

- Use Vuelidate (`@vuelidate/core`) for all form validation. Do not roll custom validation logic for fields like email, VAT numbers, or amounts.
- Validate and sanitise query parameters read via `getQueryParam` before using them in any logic.

### Secrets

- Never hard-code API keys, tokens, or passwords.
- `.env` files must not be committed (already in `.gitignore`).

## Code style

- **TypeScript** — prefer explicit types on public function signatures; avoid `any`.
- **Composables** — side-effectful logic belongs in a composable, not directly in `<script setup>`. Name composables `use*`.
- **Services** — API calls belong in `src/services/`. Use `createRequestService` and return typed response interfaces.
- **Imports** — use the `@/` alias for internal imports; no relative paths that traverse more than one level (enforced by ESLint).
- **Lodash** — use named imports from `lodash-es`, never the default import.
- **Formatting** — Prettier owns all formatting; ESLint's formatting rules are disabled via `skipFormatting`. Never hand-format to taste — run `npm run format`. CI fails on `npm run format:check` and on any ESLint warning (`lint:ci` runs with `--max-warnings 0`).

## Logging

Hosts receive the SDK's logs through `onLog`, and many pipe them straight into their own monitoring,
so the level is what separates a defect from an expected condition for whoever triages it.

- A refusal the SDK **recognises and answers with its own user-facing message** is `logger.warn` with
  the matching `WarnCode`. Keep the `*_FAILED` error codes for a request that really did fail. The
  pattern is a two-branch catch: see `useChargeOnDemandOrder` (`ON_DEMAND_CHARGE_FAILED` vs
  `ON_DEMAND_CHARGE_REFUSED`) and `usePromotionCode` (`PROMOTION_CODE_REJECTED`).
- This matters most on a debounced path. A preview that reruns on every change turns one handled
  refusal into an error per keystroke, which buries the failures that are real.
- Prefer an existing code over a new one. `WarnCode` and `ErrorCode` are exported to hosts, so adding
  one changes the public type surface: `npm run build && npm run api:update`, and say so in the
  CHANGELOG, since a host's `onLog` sees it.
- A composable used by more than one feature takes the predicate that recognises the refusal from its
  caller, rather than importing the feature's code.

Adding a branch and its copy without moving the logging with it is the easy miss — check it when
writing an error path and when reviewing one.

## Bundle size

Each public screen and component is its own build entry, and `@solvimon/solvimon-web/core` loads them with `import()` per registered id. A client downloads only the entries for the screens and components it mounts, plus the shared chunks those entries import. Keep that true:

- **Shared base chunk.** Everything imported by the providers, `src/utils/customElements.ts`, and other code every entry uses ends up in one chunk (`customElements-*.mjs`) that every entry loads. Adding to it costs every client; put entry-specific logic in the entry or the feature that uses it.
- **Heavy or optional dependencies.** Payment SDKs, their stylesheets, and anything only one provider or branch needs are loaded with `import()` at the point of use, never as a static import from a module an entry loads up front.
- **Registries.** Do not add maps or switches that statically import every screen, component, or variant; one entry would then pull in all of them. `src/public/core/registry.ce.ts` loads by id with `import()` for this reason.
- **Side effects.** The package declares `"sideEffects": false`. Modules must not register elements, mutate globals, or run setup on import, except in the `*.entry.ce.ts` files whose job that is.
- **Styles.** `.sdk/tailwind.css` is inlined once and adopted by every entry's shadow root, so every Tailwind class used anywhere grows it for all clients. Reuse existing classes and theme tokens over arbitrary values, and avoid `<style>` blocks unless Tailwind cannot express the rule.
- **New dependencies.** Check what a dependency adds to the entries that import it before adding it; a dependency used by one screen must not end up in the shared chunk.

When a change touches the shared chunk, an entry's imports, styles, or dependencies, run `npm run build` before and after and compare the size of the affected entries and of `customElements-*.mjs` in `dist/`. `npm run analyze` shows what each chunk contains.

CI fails when an entry's brotli size outgrows its cap in `scripts/ci/bundle-budget.json`. Raise a cap only on purpose: `node scripts/ci/measure-bundle.mjs > sizes.json && node scripts/ci/check-bundle-budget.mjs sizes.json --update`, and say why in the pull request.

## Public API

CI fails when the public type surface — every declaration a consumer can reach — differs from
`api/public-api.snap`. Change it only on purpose: `npm run build && npm run api:update`, commit the
snapshot, and say in the pull request what changed for hosts. See
[docs/development/public-types.md](docs/development/public-types.md).

## Testing

- Unit tests live next to the file they test (`foo.spec.ts` beside `foo.ts`).
- Use `@vue/test-utils` for component tests and Vitest for everything else.
- Do not mock the HTTP layer with fake data unless testing error paths — prefer testing the composable/service logic directly.
- Name tests by the behaviour they check, and add them to the spec beside their source (or an e2e file named by its subject) rather than a new file per change. Test and file names, `describe` titles and comments carry no ticket numbers (`DD-1234`), review rounds, or who wrote or reviewed the test ("tester", "implementer", "tested independently"); a reader later knows none of that. This holds for tests written by agents reviewing a change too. `npm run tests:check-labels` enforces it in CI and on commit.

## Translations

- All user-visible strings must go through `$t()` with a string-literal ID and a `defaultMessage`.
- Run `/translate` after adding new strings to keep all locale files in sync.
- Never put user-supplied data inside a translation string that is rendered with `v-html`.
- See [docs/development/translations.md](docs/development/translations.md) for the full i18n workflow.

## Pull requests

- A pull request that changes what a screen looks like carries screenshots of it. Run the
  `pr-screenshots` skill, which shoots the before and after against the mocked Playwright suite and
  fills in the template's **Screenshots / examples** section.
- This repository is public. A screenshot of DEV, TEST or LIVE publishes whatever is on the screen,
  so only the mocked suite is ever shot.

## Releasing

- Follow the steps in [docs/development/publish.md](docs/development/publish.md).
- Run `/create-release` to bump the version, draft the changelog, and validate before opening a PR.
