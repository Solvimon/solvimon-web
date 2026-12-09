[← Developer Documentation](readme.md)

# Publishing The SDK

The SDK is published as `@solvimon/solvimon-web` to the public npm registry.

Publishing is automated through GitHub Actions. You do not publish or tag
manually during the normal release flow.

## How Publishing Works

One workflow does all of it: `create-release-tag.yml`, on every push to `main`
that touches `package.json`.

1. Bump the version in the root `package.json`.
2. Add release notes for the same version in `CHANGELOG.md`.
3. Merge the release commit to `main`.
4. The workflow compares the version against the one in the commit it replaced.
   Unchanged, it stops here.
5. It runs `npm run changelog:check`, which insists on a non-empty section for
   that exact version.
6. It checks no `v<version>` tag exists yet.
7. The `Create release tag` job waits for a reviewer to approve the `npm`
   environment. Nothing is installed or uploaded before that.
8. It publishes to npm, a prerelease such as `0.1.0-alpha.30` under the `next`
   tag and a stable version under `latest`. `prepublishOnly` runs the publish
   guard, the changelog check, the unit tests, the build, and the bundle and
   type gates before anything is uploaded.
9. Only once the publish has gone through does it create the `v<version>` tag,
   and then the GitHub release from the matching changelog section.

The order matters: a tag pointing at a version that never reached the registry
is the state a release has to be dug out of by hand.

> **Approving the `npm` environment publishes the version.** npm versions are
> immutable — a wrong version cannot be replaced, only deprecated and
> superseded.

`main` only takes a pull request whose CI checks have passed, admins included, so
what reaches the workflow has been through the full suite, e2e included. Only
`main` can deploy to the `npm` environment, and its required reviewers are set
under Settings → Environments. The publish runs the
unit tests once more on the commit it releases.

## Bumping The Version

From the repository root:

```bash
npm run version:bump
```

This prompts for the bump type. While the version carries a prerelease tag —
every `0.1.0-alpha.*` — **`prerelease` is the one you want**:

| Bump         | `0.1.0-alpha.25` becomes | Note                                    |
| ------------ | ------------------------ | --------------------------------------- |
| `prerelease` | `0.1.0-alpha.26`         | stays in alpha, publishes as `next`     |
| `patch`      | `0.1.0`                  | **leaves alpha**, publishes as `latest` |
| `minor`      | `0.1.0`                  | **leaves alpha**, publishes as `latest` |
| `major`      | `1.0.0`                  | **leaves alpha**, publishes as `latest` |

`npm version patch` strips the prerelease tag rather than incrementing it. On an
alpha version, `patch` and `minor` both land on the same stable `0.1.0`, which
then goes to npm under the `latest` tag where every consumer installing the
package without a version will pick it up.

The non-interactive equivalents:

```bash
npm run version:prerelease
npm run version:patch
npm run version:minor
npm run version:major
```

These update `package.json` and `package-lock.json`. They do not tag.

## Release Steps

1. Make your SDK changes.
2. Run `/create-release` in Claude Code — it bumps the version, drafts the
   changelog, and tells you the commit message and files to stage.
3. Commit and open a pull request to `main`.
4. Once it merges, approve the `npm` environment on the `Create Release Tag`
   run, then watch it finish.
5. Verify that the package is on npm and that a `v<version>` tag and GitHub
   release exist.

## Re-running A Release

`Create Release Tag` can be run by hand from the Actions tab — use this when a
publish failed partway. A manual run has no previous commit to compare against,
so it asks the tags instead: it releases the version in `package.json` when no
`v<version>` tag exists yet, and stops when one does. The optional `version`
input is a safety check rather than an override — it must match `package.json`,
and the run fails if it does not.

## Changelog Requirement

Every published version must have a matching changelog section:

```markdown
## [0.2.3] - 2026-05-05

### Added

- Describe the release.
```

The heading must name the version exactly. `## [0.1.0-alpha.25]` is not a
section for `0.1.0`, and a release whose section is missing or empty is not
published.

```bash
npm run changelog:check
```

## What Gates A Publish

`prepublishOnly` runs before npm receives anything:

| Gate                    | What it holds                                          |
| ----------------------- | ------------------------------------------------------ |
| `publish:guard`         | refuses to publish from anywhere but CI                |
| `changelog:check`       | the version has release notes of its own               |
| `test:unit -- --run`    | the unit tests pass on the commit being released       |
| `build`                 | type-check and a clean production build                |
| `bundle:check-contents` | no internal hostname reached the bundle                |
| `types:check-published` | the published declarations resolve for a consumer      |
| `types:check-consumer`  | a fixture consumer compiles against the packed tarball |

CI runs the same checks on every pull request, plus the e2e suite against the
build that gets published.

## Required GitHub Secrets

| Secret             | Description                                                    |
| ------------------ | -------------------------------------------------------------- |
| `GITLAB_NPM_TOKEN` | GitLab token for installing private `@solvimon/*` dependencies |

There is no npm token. The publish authenticates through trusted publishing,
described below.

Tagging and the GitHub release use the workflow's own `GITHUB_TOKEN`, granted
`contents: write` in the workflow itself. No separate release token is needed.

## Trusted Publishing

npm accepts the publish through trusted publishing (OIDC). The `Create release
tag` job has `id-token: write`, and npm exchanges the run's OIDC token for a
credential that lasts only for that publish. Because the repository is public,
npm also attaches a provenance attestation to every version.

npm trusts only the publisher configured on npmjs.com, under
`@solvimon/solvimon-web` → Settings → Trusted Publisher:

| Field                | Value                    |
| -------------------- | ------------------------ |
| Organization or user | `Solvimon`               |
| Repository           | `solvimon-web`           |
| Workflow filename    | `create-release-tag.yml` |
| Environment name     | `npm`                    |
| Allowed actions      | `npm publish`            |

Every field must match exactly. Renaming the workflow file or the `npm`
environment stops publishing until the trusted publisher is updated to match.
Trusted publishing needs npm 11.5.1 or later, which the Node version in `.nvmrc`
ships.

An unused trusted publisher **expires**. The first OIDC release failed with
`E404` on `npm publish` for exactly that reason, a week after it was set up,
with every field matching. If a release fails that way, check the publisher's
status on npmjs.com before looking anywhere else.

### Closing the token path

Trusted publishing is what the repository uses. What stops anything else from
publishing is in two places:

- **In the repository**, `npm run publish:check-lockdown` fails the build if a
  workflow ever authenticates to `registry.npmjs.org` with a token, or if the
  job that runs `npm publish` loses `id-token: write` or its `npm` environment.
  That is the half a pull request can change by accident.
- **On npmjs.com**, under `@solvimon/solvimon-web` → Settings, publishing access
  must be set to **"Require two-factor authentication and disallow tokens"**,
  and the old `NPM_TOKEN` credential must be revoked under the account's access
  tokens. Neither is visible from here, and neither can be checked by CI.

Until both account settings are made, a granular access token can still publish
this package: OIDC is what we use, not yet what we require. npm also stops
letting 2FA-bypass tokens publish directly around **January 2027**, after which
such a token can only stage a publish for a human to approve — so a token left
alive is a release that one day falls back onto a path that no longer works.

## Node Version

CI and the publish run on the version in `.nvmrc`, the latest Node LTS. Its npm
refuses to publish a prerelease without a tag, which is why the workflow names
one. `package.json` declares the floor consumers need in `engines.node`, which
is independent of it.

## Consuming The SDK

```bash
npm install @solvimon/solvimon-web@next
```

While the SDK is in alpha, new versions are published under `next`. A plain
`npm install @solvimon/solvimon-web` installs whatever `latest` points at, which
stays on `0.1.0-alpha.29`, the last alpha published there, until a stable
version is released. Pinning an exact version works either way.

## Troubleshooting

If the SDK does not publish after merging a version bump:

1. Check whether the merged commit changed the root `package.json` version — the
   workflow only runs for pushes that touch `package.json`.
2. Check whether `CHANGELOG.md` has a section naming that exact version.
3. Check whether `v<version>` already exists as a tag.
4. Check whether the trusted publisher on npmjs.com still matches the
   repository, `create-release-tag.yml` and the `npm` environment. A mismatch
   fails the publish with a 404 or an authorization error.
5. Check whether that version is already on npm. Versions are immutable and
   cannot be republished.
6. Read the `Create Release Tag` run; a failed `prepublishOnly` gate shows there.
