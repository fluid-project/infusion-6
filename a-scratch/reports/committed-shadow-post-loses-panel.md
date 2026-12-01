# A new post committed at its shadow URL loses its panel, and a test passed by racing it

## Symptom

On 2026-12-01, while wend 1.4.1's change to line-breaking provenance records was being tested, the list scenario
(`extension/test/list-scenario.js`) failed in about a third of its runs, always with
`TimeoutError: Waiting failed: 15000ms exceeded`. It had passed 28/28 every time it was run on 2026-11-30, when the
shadow URL work was finished. The same failure occurred with the line-breaking change removed, so that change was not
its cause.

The failure looked suspicious because its explanation shifted three times as it was investigated. Each wrong turn is
recorded below, since each is a trap the next investigator may fall into.

## Investigation

### 1. Misreading where it failed

The harness (`extension/test/harness.js`) prints each expectation as it is met, and the scenario stopped after 14 of
its 28. The first failing runs were read as failing at step 2, waiting for the shadow URL after "+" was clicked. That
was wrong: the 14th expectation is "Its shadow URL, reloaded, renders it again", at the end of step 3, and the stack
of the timeout names `list-scenario.js:99`, the wait in step 4. The cause was then guessed to be per-frame
(`requestAnimationFrame`) polling of `waitForFunction` in a page not in the foreground.

### 2. Polling ruled out

- The list page was `visible` and focused when "+" was clicked, and its shadow URL arrived within 105ms.
- Waiting with `polling: 100` instead of per-frame polling still failed, in one of two runs.
- A 6 second sleep in place of the wait at line 50 happened to give a passing run. This was coincidence, since
  passing runs were in the majority anyway.

So "fix the polling" would not have fixed it.

### 3. What step 4 sees

Step 4 clicks Commit on the shadow page, freshly reloaded, and waits for the panel's `data-fluid-claim-state` to be
`committed`. Probes over 9 runs showed:

- Before the click, every run: `{ready: true, state: "uncommitted", disabled: false}`, so the click is never early.
- When the wait times out: `{state: "none", disabled: true}`, still on the shadow URL.
- Sampling every 50ms with `page.evaluate`, from the click:

```
14ms   uncommitted  /post/#fluid-shadow=...
67ms   none         /post/#fluid-shadow=...
~3600ms  (the page reloads, as the poll finds the post published)
~4000ms  none        /post/2026-12-01-a-post-written-in-place/   (the redirect)
```

`committed` was never sampled. A per-frame wait running alongside it caught `committed` at 63ms in the passing runs
and missed it in the failing ones. **The panel shows `committed` for only a few milliseconds, and then `none` for the
3.5 seconds until the post is published.** The test passed only when the browser happened to draw a frame within that
window. On 2026-11-30 the timing evidently always favoured it.

### 4. The cause

`fluid.staticEditing.commit` (`src/components/staticEditing/js/fluid-staticEditing.js`) runs as follows:

1. `showClaimOf(edit, path, claim)` records the committed claim in `edit.newClaims`, and the panel shows `committed`.
2. Since the claim is `committed`, `closeOtherTabs(edit)` is called, closing the tabs opened to make edits, which are
   now committed.
3. `closeOtherTabs` keeps only the page's own source. **A list page has no source of its own** (`own === null`), so
   it clears `edit.creating` and calls `switchTarget(edit, null)`.
4. With no target, `updatePanel` finds no claim and shows `claimState: "none"`, with Commit and Discard disabled.

Before shadow URLs, a new post was written from the list as a placeholder, and closing its tab after committing was
reasonable. Now the shadow URL is the post's page in all but name, and its own source is the post. After committing,
the user stays on the post's page, which shows "No edits" rather than the amber "committed, waiting for the site to be
rebuilt" state the post's own page would show. This is a regression from the shadow URL work.

## Remedy

### App

At a shadow URL, the page's own source is the post the shadow names (`edit.shadowPath`). `closeOtherTabs`, and
anything else asking for the page's own source, should treat it as such: keep its tab, keep it the target, and keep
`edit.creating` until it is published, when `followShadow` redirects to its real page. A helper such as
`ownSourcePath(edit)` (the provenance's source, or else the shadow's) would cover each use.

### Test

Line 99 waited for a state the app shows only transiently, so the scenario did not catch the bug. It passed by luck. Once the app
keeps `committed` on the shadow page, the wait is sound as it stands, and it would then detect a regression of this
kind. A further expectation, that the panel still shows `committed` just before `mock.idle()`, would make that
explicit. No change to its polling is needed.

## Open question

Why the race always went one way on 2026-11-30 and goes the other in a third of runs on 2026-12-01 is unexplained. The
code under test was the same (commit `ec20280`, plus only wend's line-breaking change, shown not to matter). Machine
load is the likeliest explanation, but it was not measured.

## Resolution

- `closeOtherTabs` now takes the page's own source, on a page with no source of its own, to be the post its shadow URL
  names (`edit.shadowPath`), and keeps `edit.creating` for it. Committed, the post stays shown, edited and marked
  `committed` until it is published and `followShadow` redirects to its own page.
- The list scenario expects, 500ms after the commit, that the panel still shows `committed`, at the shadow URL, with
  one tab. Before the fix it showed `none`.
- A second race was found while verifying, in step 2: the scenario checked at once that the post's page replaced the
  list, though the page is rendered only after the YAML parser is imported, a little after the panel shows the new
  post. The check now waits for it.
- The list scenario then passed 8 of 8 runs, and every other extension scenario passed.
