# Contributing

## Getting started

Follow the [setup guide](docs/development/setup.md) to configure your local environment and private package registry access, then install dependencies:

```sh
npm install
```

Run the playground to iterate on components in real time:

```sh
npm run playground:dev
```

## Development workflow

Work on a feature branch off `main`. Link every PR to the issue it addresses. Before opening a PR, make sure the following pass locally:

```sh
npm run type-check     # TypeScript + Vue template types
npm run lint           # ESLint (auto-fixes on save)
npm run format         # Prettier (rewrites files in place)
npm run test:unit      # Vitest unit tests
npm run build          # Full SDK build (what gets published)
```

`npm run build` produces the publishable artifact, in which `TEST` and `LIVE` are the only
environments that resolve. The playground and the e2e test app run against `DEV`, so they need
`npm run build:internal` (or `npm run watch`, which sets the same flag) — see
[Environments](docs/development/environments.md).

CI runs the non-mutating variants of these (`lint:ci`, `format:check`) on every PR, along with
coverage and bundle size comparisons posted as PR comments. All checks must be green before merge.

After the build, CI also checks the types a consumer of the published package gets
(`types:check-published`, `types:check-consumer`) and that the bundle names no internal
infrastructure (`bundle:check-contents`). Run them locally after `npm run build` when you touch
anything on the public surface — see [Public Types](docs/development/public-types.md) and
[Environments](docs/development/environments.md).

A `pre-commit` hook runs ESLint and Prettier over staged files via `lint-staged`, so committed code
is formatted and lint-clean by default. It fails the commit on any lint error that cannot be
auto-fixed. Set `SKIP_LINT_STAGED=1` to bypass it for a work-in-progress commit — CI will still
reject the change.

Formatting is owned entirely by Prettier; ESLint's formatting rules are switched off (see
`skipFormatting` in `eslint.config.mjs`), so the two never disagree. Generated-but-committed files
(`src/translations/`, `tailwind.css`, `package-lock.json`) are listed in `.prettierignore` and keep
their generator's formatting.

## PR scope

Keep PRs small and focused — one logical change per PR. Do not mix the following in a single PR:

- Behavior changes
- Refactors or code cleanup
- Formatting or style fixes
- Dependency upgrades

Mixing concerns makes PRs harder to review and harder to revert safely. If you find cleanup worth doing, open a separate PR.

## PR description

Fill in the PR template completely. A good PR description includes:

- **What changed** — a brief summary of the change
- **Why** — the motivation or linked issue
- **Screenshots or examples** — for any visual or API change
- **Breaking changes** — if behavior or the public API changes in a non-backwards-compatible way
- **Migration notes** — what consumers need to do to adopt the change
- **Test evidence** — what was tested and how; CI results alone are not sufficient for non-trivial changes

## Review rules

- At least one approval is required before merge
- Do not merge your own PR for meaningful changes
- Public API changes require explicit maintainer approval
- Sensitive areas (release workflows, CI configuration, auth-related code) follow CODEOWNERS and require approval from the designated owners
- Branch protection is enforced via GitHub rulesets; do not bypass required status checks

## Commit messages

This project uses [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/). Every commit message must follow the format:

```
<type>(<scope>): <description>
```

Common types:

| Type       | When to use                                             |
| ---------- | ------------------------------------------------------- |
| `feat`     | A new feature or capability                             |
| `fix`      | A bug fix                                               |
| `docs`     | Documentation changes only                              |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `test`     | Adding or updating tests                                |
| `chore`    | Build process, tooling, or dependency changes           |

The scope is optional but encouraged — use the component or area being changed (e.g. `feat(checkout)`, `fix(invoice)`).

Commit messages are used to generate the changelog entries in `CHANGELOG.md`. A clear, descriptive commit message makes it straightforward to write accurate release notes and helps reviewers understand what changed and why.

## Code conventions

**TypeScript** — strict mode is enabled. Avoid `any`; use `unknown` and narrow where needed.

**Imports** — use the `@/` path alias for all imports from `src/`. Relative imports are not allowed outside of test files.

**Vue components** — PascalCase filenames and component names. Custom elements follow the `solvimon-*` naming convention.

**No console statements** — except inside the playground and test app.

**Tests** — co-locate unit tests with the source file they cover (`Component.spec.ts` next to `Component.vue`). Tests for CI scripts live in `scripts/ci/`.

**Comments** — only when the _why_ is non-obvious. Do not describe what the code does.

## Testing

Run unit tests in watch mode during development:

```sh
npm run test:unit
```

Run with coverage:

```sh
npm run test:coverage
```

Run end-to-end tests:

```sh
npm run test:e2e
```

See [Testing](docs/development/testing.md) for what the unit-test mocks do, running the e2e suite against the right build and port, and writing e2e tests that wait for what they assert on.

### End-to-end tests

There is no API and no test environment to run against, so the e2e suite answers every request in
the browser and asserts on it. With a mocked backend the payload the SDK sends is as much the
subject of a test as what the screen renders off the response, so tests assert on both.

The pieces live in `tests/playwright/support/`:

- `api-mock.ts` — routes every request the page makes. Endpoints the screen under test reaches are
  answered from the test; anything else is recorded as unmatched and aborted, so a call added to a
  screen cannot escape to a real host. Every test ends by asserting `unmatchedCalls()` is empty.
- `fixtures.ts` — response builders. Wire-format stubs carrying only the fields the screen reads,
  built per test rather than stored as JSON dumps that drift from the contract without failing.
- `screen.ts` — what every screen shares: installing the mocks, handing the app its scenario, and
  reading back what the host was told.
- one file per screen (`checkout.ts`, `payInvoice.ts`, …) — its default mocks and its locators. A
  new screen gets its own file of that shape and a spec beside the others.
- `stripe-stub.ts` — stands in for Stripe.js, which the SDK loads from a URL it names. Everything
  between the payment form and `/payments/authorize` stays real. Adyen is bundled and talks to
  Adyen's hosts over a private protocol, so there is no seam to stand in at; it stays covered by
  the component specs.

The test app (`tests/app`) takes its scenario from `window.__SOLVIMON_TEST_CONFIG__` — which screen
to mount, the portal object, the screen configuration, the environment — and records what the host
is told in `window.__SOLVIMON_EVENTS__`: log entries, the `ready` and `error` events, and the
`action-request` events a screen hands back. Several flows end there rather than in the SDK, so
that is where they are asserted.

One thing to know when reading or writing these tests: requests are answered with a named
`access-control-allow-origin` and `access-control-allow-credentials: true`, because the identity
token calls are credentialed and a credentialed request cannot use a wildcard. CORS therefore no
longer rejects a credentialed request on the SDK's behalf, and a screen that loads tells you
nothing about what its requests carried. What a call was sent with is asserted on the recorded
headers instead — see `sends no credentials with any request` in `checkout.spec.ts`.

## Public API and package hygiene

Any change that affects what consumers see when they install `@solvimon/solvimon-web` requires extra care:

- **Semver** — classify the change as `patch`, `minor`, or `major` and note it in the PR description and changelog entry. Public API removals or breaking behavior changes are `major`.
- **Changelog** — every published version requires a matching entry in `CHANGELOG.md`. The release pipeline enforces this; the tag will not be created without it.
- **Package exports** — if you add or remove an entry point, update the `exports` field in `package.json` and verify the build output matches.
- **Generated files** — do not hand-edit files under `dist/`. They are produced by `npm run build` and must not be committed.
- **Examples and docs** — update the README or relevant docs when public-facing behavior changes.

## Security hygiene

- **No secrets** — never commit tokens, credentials, API keys, private URLs, or debug logs. `.env` and `.env.*` files (other than `.env.example`) are gitignored for this reason.
- **Dependencies** — before adding a new dependency, justify why it is needed. Prefer actively maintained packages with a healthy release cadence. Check download counts, last publish date, and open issues before adding. Avoid packages that pull in large transitive dependency trees without good reason.
- **Dependency updates** — Dependabot monitors this repository. Review and merge security updates promptly. `npm audit` should report zero high or critical vulnerabilities on `main`.
- **CI scripts** — treat CI configuration and scripts as security-sensitive. Changes to `.github/workflows/` and `scripts/ci/` require careful review; a compromised workflow can exfiltrate secrets or publish malicious releases.

## Releasing

See the [publishing guide](docs/development/publish.md) for the full release flow. The short version:

1. Bump the version with `npm run version:bump`.
2. Add a changelog entry for the new version.
3. Open a PR to `main` and merge after approval.
4. GitHub Actions creates the release tag and publishes to npm automatically.

**Publishing protection** — npm publishing uses npm trusted publishing (OIDC): the release workflow gets a short-lived credential per run, so no npm token is stored anywhere. npm 2FA is required on all accounts with publish access to `@solvimon`.

## The consumer host suite

`npm run test:consumer-host` builds a page that is not ours — plain TypeScript, no framework of its
own — against the package as `npm pack` produces it, and drives it with Playwright. It is a
separate configuration from the main e2e suite on purpose: that one runs our own Vue test app
linked to the workspace, which is the thing this is here not to be.

It runs in the Build job, beside the other release gates, and it fails the build when a host that
is not us can no longer mount a screen, is left with a blank element instead of being told why, or
loses the `sv-*` class names it writes CSS against.

The fixture is built outside the repository, as the consumer type check is: Node and every bundler
resolve from a file's real path, so a fixture inside the repo walks up into this repository's own
`node_modules` and finds packages no consumer can install.

What it does **not** cover: a payment put through a real gateway. The suite answers every request
from a mock, so the gateway SDKs are stubbed. A release is still to be smoke-tested against TEST
before it is promoted — see DD-4094.
