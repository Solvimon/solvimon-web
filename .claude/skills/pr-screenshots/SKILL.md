---
name: pr-screenshots
description: Take before/after Playwright screenshots of the SDK screens a branch changes visually, publish them to the repo's pr-screenshots branch, and fill in the Screenshots section of the pull request. Use whenever a pull request is opened on solvimon-web and the branch changes a `.vue` template or styling under src/, or when asked to "add screenshots to the PR" or "update the screenshots" on an existing one. Don't rerun it on later pushes unless asked. Run from the root of the solvimon-web checkout.
---

# Screenshots for a pull request

Reviewers need to see what a change looks like without checking the branch out. This skill shoots
the affected screens against the Playwright suite's mocked API, so the images are reproducible and
hold no real customer data.

**solvimon-web is a public repository.** Every image published here is world-readable for good, and
deleting it later does not remove it from the branch's history. Shoot the mocked harness and
nothing else — never DEV, TEST or LIVE, never a real checkout link, never a screen holding a
customer's details or a token.

## 1. Decide whether it applies

```bash
git diff --name-only "$(git merge-base origin/main HEAD)" HEAD -- src
```

Continue if the branch changes what a screen renders. That is:

- a `.css` file or the Tailwind config;
- a `.vue` file whose `<template>` or `<style>` changed;
- logic — in a `.vue` `<script>`, a composable or a util — that decides what appears: the text of a
  rendered string, or a control that now shows up, disappears or changes its bounds.

The last one is easy to miss, because the diff lists only `.ts`. DD-4025 is the example: it changed
one composable and one util, and on screen an item's price gained an "on demand" suffix and a
quantity stepper stopped being rendered.

Changes that no screen can show — types, services, test-only logic, a payload the API receives,
translations of strings whose English is unchanged — get no screenshots: skip the skill and say so
in one line.

A change that touches a template but is meant to leave the rendering alone — an added `role` or
`aria-*`, a `div` swapped for a `button`, a class that only restores a default — still gets shot,
because only the shots prove it. It may well end in step 4 with nothing to publish.

## 2. Pick what to shoot

The suite mounts whole screens, named by `ScreenId` in `tests/playwright/support/screen.ts`:
`checkout`, `customer-overview`, `subscription-management`, `subscription-details`, `pay-invoice`,
`payment-methods-management`. A component goes on the screen that mounts it — a form component has
its own mount helper (`mountBillingInformationForm`), the rest go through `mountScreen`.

Find the state that shows the change: an open modal, a validation error, an empty list, a stepper at
its minimum. One shot per visible change, 1–6 shots for most pull requests.

## 3. Write a throwaway spec

Create `tests/playwright/e2e/screenshots.local.spec.ts`. `*.local.spec.ts` is gitignored, so it
can't end up in a commit. Delete it when you're done.

Mount through the support helpers, which answer every request the screen makes — anything they
don't answer is aborted, so an unmocked screen renders its error state. Reuse the fixtures in
`tests/playwright/support/fixtures.ts` and copy the mocking patterns from the spec that already
covers the screen (`checkout.spec.ts` is the fullest).

```ts
import { test, expect } from '@playwright/test';
import { mountCheckout } from '../support/checkout';

const dir = process.env.SHOT_DIR!;

test('plan customization', async ({ page }) => {
    await mountCheckout(page, {});

    const block = page.locator('.sv-plan-customization');
    await expect(block).toBeVisible();

    await block.screenshot({ path: `${dir}/plan-customization.png`, animations: 'disabled' });
});
```

- Crop with `locator.screenshot()` to the changed area plus enough context to place it. Use
  `page.screenshot()` only when the change moves the whole page around.
- Wait for the real content (`toBeVisible` on the changed element), never on a timeout.
- `SHOT_DIR` must sit outside `tests/playwright/test-results/`, which Playwright empties at the
  start of every run. Use the scratchpad.
- The screens live in a shadow root, so a CSS selector only reaches in through the component's
  own classes (`.sv-*`) or a `data-testid`. The existing specs show which.

The fixtures cover the plans the suite already tests, so a plan shape they don't build goes in the
throwaway spec, on top of `aSubscription()`:

- `aPricing` writes `model_type` on the item, while the SDK reads
  `item.product_items[0].model_type`. A hand-built item needs `product_items`, as `aUsagePricing`
  has it. There is no `ONE_OFF` or `on_demand` support to reuse.
- Put each config under `billing_period_configs[].configs[]` keyed by `MONTHLY`: that is the branch
  `getConfigFromPricingItem` takes once a currency config is absent.
- `aSubscription` lists an add-on both on its category and in the `Add-ons` group, so the plan
  editor renders it twice. Crop to `.sv-plan-customization__group` rather than trying to drop one —
  emptying `pricing_categories[0].pricings` hides the whole block, which is what
  `showPlanCustomizationEditor` reads.

## 4. Shoot after and before

The test app loads the SDK from this checkout's `dist`, so **every run needs a fresh `npm run build`
first** — otherwise the shots are of whatever was built last. If the user has `npm run watch`
running, it rebuilds `dist` underneath the run: ask them to stop it, or the before-run will be of
the branch.

The working tree must be clean, because the before-run checks out the merge base.

```bash
SHOTS=<scratchpad>/pr-screenshots

npm run build
SHOT_DIR=$SHOTS/after npx playwright test tests/playwright/e2e/screenshots.local.spec.ts --project=chromium

git switch --detach "$(git merge-base origin/main HEAD)"
npm run build
SHOT_DIR=$SHOTS/before npx playwright test tests/playwright/e2e/screenshots.local.spec.ts --project=chromium
git switch -
npm run build
```

The spec is untracked, so it survives both switches. `--project=chromium` keeps it to one browser;
webkit is for Apple Pay. A test app left running from another checkout fails the run in global setup
with a message naming the checkout it serves — set `PLAYWRIGHT_PORT` to a free port and rerun.

Skip the before-run for a screen or state that does not exist on `main`. Delete the spec once both
runs are done, and leave `dist` rebuilt from the branch.

**Look at every PNG (Read it) before publishing.** A spinner, an error state from a missing mock, or
the wrong tab is worse than no screenshot. Fix the spec and shoot again. This is also the moment to
check that nothing real slipped into the frame — see the warning at the top.

### Stop here when nothing moved

Compare each before/after pair before going further:

```bash
for f in "$SHOTS/after"/*.png; do
  cmp -s "$f" "$SHOTS/before/$(basename "$f")" && echo "same: $(basename "$f")" || echo "DIFFERS: $(basename "$f")"
done
```

Sub-pixel noise makes a pair differ by a few bytes while looking identical; trust your eyes on the
two PNGs over `cmp` alone.

If every pair is the same, publish nothing. The branch holds over a thousand images already, in a
public repository that every clone carries, and a pair of identical pictures tells a reviewer less
than a sentence does. Delete the shots, skip steps 5 and 6, and put one line under the pull
request's **Screenshots / examples** heading instead, naming what was checked:

```markdown
## Screenshots / examples

None: the seats row renders identically before and after. Checked the collapsed and open states of
the checkout's plan customization against the mocked suite.
```

Publish the pairs that do differ, and cover the rest with that line.

## 5. Publish the images

Images live on the `pr-screenshots` branch, which is never merged, so they stay out of `main`'s
history and out of the published package. Nothing is checked out: each file goes up through the
Contents API.

```bash
REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)

# Once, if the branch does not exist yet.
gh api "/repos/$REPO/git/refs" -f ref=refs/heads/pr-screenshots \
  -f sha="$(gh api "/repos/$REPO/git/ref/heads/main" --jq .object.sha)"
```

Upload each file under the pull request's number, so a rerun replaces the same paths:

```bash
put() {  # put <local file> <path on the branch>
  local sha
  sha=$(gh api "/repos/$REPO/contents/$2?ref=pr-screenshots" --jq .sha 2>/dev/null)
  gh api -X PUT "/repos/$REPO/contents/$2" -f branch=pr-screenshots \
    -f message="screenshots: $2" -f content="$(base64 -i "$1")" \
    ${sha:+-f sha="$sha"}
}

put "$SHOTS/after/plan-customization.png" "pr-271/after-plan-customization.png"
```

They render from
`https://raw.githubusercontent.com/<owner>/<repo>/pr-screenshots/pr-271/after-plan-customization.png`.

## 6. Add them to the pull request

The template already has a `## Screenshots / examples` heading. Fill it in:

```markdown
## Screenshots / examples

|                    | Before                                                                 | After                                                                 |
| ------------------ | ---------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Plan customization | ![](https://raw.githubusercontent.com/…/before-plan-customization.png) | ![](https://raw.githubusercontent.com/…/after-plan-customization.png) |
```

For a screen that is new on this branch, use a single **After** column.

Read the current body (`gh pr view <n> --json body --jq .body`), replace that section in it, and
write it back with `gh pr edit <n> --body-file <file>`. **Check the file is non-empty before the
edit** — a body file that came out empty wipes the description. Keep the rest of the body as it was.

## 7. Report

List which screens you shot and which changed files you didn't cover, and why.
