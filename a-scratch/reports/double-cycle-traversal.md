# Double traversal of relation cycles - a fix in FluidSignals.js, and what it broke

Status: diagnosis; the change backed out, 2026-12-08 - see §8. Found while testing a release for the social.wiki MyPage
(`packages/social-wiki`), against an uncommitted change to `src/framework/core/js/FluidSignals.js` made for the
reactive-paper artefact.

## 1. Summary

A write into a cycle of relations, e.g. three cells each related to the others in both directions, can compute a cell
of the cycle twice: once along each path by which the change reaches it. The reactive-paper benchmark counts this as a
glitch. An uncommitted change to `FluidSignals.js` fixes it, in two parts:
1. `fluid.cell.shouldMarkObserver` - a cell whose value changes does not mark stale an observer which is clean, not an
   effect, and already updated in the same active fit, unless that observer consumed the changed cell itself. The first
   path to reach a cell wins.
2. Joining fits, in `fluid.cell.enlistInFit` - an update which starts a fit gives that fit to each of its sources which
   has none active, so that further updates from the same write join it. Without this, part 1 never applied, since each
   update from a freshly written cell started a fit of its own.

The change passes every signals, IL and view test. But it breaks the MyPage:
- **Part 2 overflows the stack** as the page loads: the Trust widget and the owner's "Edit live" never appear.
- **Part 1 loses an update**, intermittently: a widget moved within a column disappears from it in about half of the
  runs of the page's test.

This report reduces the overflow to a test of `FluidIL.js`, records what was tried for the lost update, and proposes a
narrower fix for the double traversal: solving a cycle of relations as a unit, which takes about 150 lines.

## 2. The overflow - part 2

### 2.1 The cycle

On the MyPage, `fluid.cell.updateIfNecessary` recursed into the effect `graffitiCommit` of `sw.profilePage` hundreds of
times. That effect reads the page's overlay of edits, a `$reactiveRoot`, and its queries of Graffiti, which are
asynchronous `$compute`s. The JavaScript stack shows the loop:
1. `fluid.cell.get` ends a cell's fit when the fit carries no sources (`FluidSignals.js`, in `get`, near line 799).
2. `fluid.cell.endFits` checks, through `filterFitHolders` and `filterPendingEffects`, whether a pending effect holds
   the fit, and so calls `get` on `graffitiCommit`.
3. Bringing the effect up to date, `findDirtyEdge` scores its edges. `scoreEdge` tests
   `fluid.isConfigUnavailable(source._value)` - and the value of the overlay is an IL proxy, whose `getPrototypeOf`
   calls `get` on the overlay's cell (`fluid.deSignalSoft`).
4. Part 2 has given the overlay's cell the fit, in its `_fit`, though it is only a source. So its `get` ends the same fit
   again, which returns to step 2.

Before part 2, only a fit's targets and a cell written with a source carried the fit. A cell which is only read never
ended one.

### 2.2 The test

`tests/framework-tests/core/js/FluidILTests.js`, after "Async computation test": **"An effect over a reactive root and
an asynchronous computation settles once it resolves"**. Its component, `fluid.tests.commitOverAsync`, is the shape of
`graffitiCommit`: an effect reading a `$reactiveRoot` and an asynchronous `$compute`. The test waits for the computation
to resolve, checks that the effect was notified once, then writes the root and checks that it is notified again.

Reduced from the page: it needs both the reactive root and the asynchronous computation, and fails even with no write.
With a plain member in place of the root, or with the asynchronous computation alone, it passes.

| `FluidSignals.js` | FluidILTests.html, in node |
|---|---|
| committed | 658/658 pass |
| part 1 alone | 658/658 pass |
| the whole change | the suite dies of a stack overflow |
| part 2 alone | the suite dies of a stack overflow |

## 3. The lost update - part 1

With part 1 alone, the page's test lost the widget moved within a column in 2 of 4 runs, while the committed
`FluidSignals.js` passed in every run. In a failing run the column ends without the widget that sat below the one moved
(Mixtapes), and the one moved stays where it was.

A probe of the page under part 1 found the block editor's copy of the column's source, the page's material and the DOM
agreeing, before the move and after it, in a run which passed. So the update is lost only in some interleavings of the
page's asynchronous work - its Graffiti queries and debounced effects.

Six workflows were reduced to tests of `FluidSignals.js` or `FluidIL.js`, and none lost an update under part 1:
- a lens with an effect writing a further member, and a render reading both;
- two writes in one gesture, to two sources of one render, after a bidirectional relation;
- an effect normalising one end of a bidirectional pair;
- two columns viewing a reactive root through `$lens`es whose path is a reference, as `sw.profilePage.layoutBlocks`
  does, each written in turn;
- the same, with the whole root restored at once, as the page's undo does;
- the same, whilst an effect waits on an asynchronous query, holding a fit open.

The remaining hypothesis, unconfirmed: a fit held open by a pending asynchronous effect spans two separate writes of the
user's, so that part 1 counts an observer updated by the first as "already updated in this fit" when the second
arrives, and does not mark it. Part 1's test - clean, in the same fit, with consumed sources - cannot tell a cell
updated by this write from one updated by an earlier write in a fit which is still open.

## 4. Options

### 4.1 Keep the design, and repair its parts

- Part 2: rather than give the fit to each source's `_fit`, record on the fit the cells it was started from, and look up
  an active fit by those cells, e.g. in one map from cell to fit, emptied as the fit ends. That adds state to fits, not
  cells, and a cell which is only read never carries a fit, so its `get` cannot end one.
- Part 1: tighten "already updated in this fit" so that it cannot match an update made by an earlier write. With no
  new state on cells, the candidate is the chain of cause: the observer's `_dirtyFrom` chain, as `fluid.cell.findCause`
  walks it, must reach the same write as the changed cell's.

This keeps a rule - "do not mark" - which acts everywhere, on every change, in order to fix something which happens only
in cycles. Each part had a consequence far from cycles, and the repair of part 1 rests on a hypothesis not yet
confirmed.

### 4.2 Solve a cycle of relations as a unit (preferred, but not pursued - see §8)

The double traversal happens only within a group of cells joined by relations in both directions. Confine the fix to
such a group:
1. A change to a cell which has a reverse arc - an observer which is also one of its sources, as
   `fluid.cell.needsFit`'s `hasReverseArc` already detects - begins a **solve** of its group.
2. The solve walks the group outward from the changed cell, breadth first, along edges which are part of a reverse arc,
   and computes each cell **once**, from its parent in the walk - so that the shortest path wins by construction, rather
   than by suppressing marks.
3. Whilst it solves, a change within the group marks no other cell of the group. The group's observers outside it are
   collected, and marked once, as the solve ends, with the group's final values.
4. Each cell's other edges from the group can then be checked against the value it took, and a disagreement reported
   with `fluid.log` in dev mode. The reactive-paper notes raised "first path wins" as a silent choice where relations
   disagree; this makes it a diagnostic.

What it leaves alone: fits, their sources, held fits and pending effects, async computations, and every cell outside a
cycle. The existing fit machinery still stops an update coming back along the reverse arc it came by.

The walk stops at an asynchronous edge, and at a cell whose value is unavailable: the part of the group beyond it is
updated by the existing machinery, as now, once the value arrives.

## 5. What option 4.2 takes

From `FluidSignals.js` as it stands (2100 lines), and with the current change's two parts removed (about 30 lines):

| Piece | Where | Lines |
|---|---|---|
| Find the group: breadth-first walk over edges with a reverse arc, stopping at async edges | new `fluid.cell.relationGroup` | 25-30 |
| The solve: compute each cell once from its parent in the walk, by `fluid.cell.update` along the parent's edge | new `fluid.cell.solveGroup` | 35-45 |
| Begin a solve when a cell with a reverse arc changes, outside a solve; within one, mark no cell of the group and collect outside observers | `fluid.cell.commitValue` | 15-20 |
| Mark the outside observers once as the solve ends | end of `solveGroup` | ~10 |
| Report a disagreement in dev mode | end of `solveGroup` | 15-20 |
| Unavailable and pending values, early cutoff, effects within a group | throughout | 20-30 |
| **Source** | | **about 120-155** |
| Tests: the existing regression test, a four-cell cycle, disagreement reported, a cycle with an async edge, two `$lens`es onto one root, and the overflow test of §2.2 | `FluidSignalsTests.js`, `FluidILTests.js` | 120-160 |

The module-level state is one variable, the group being solved, so that cells gain no fields. The solve uses only what
cells already hold: `_inEdges`, `_observers`, `_state` and `_value`.

The risk lies in two places:
- An effect within a group, e.g. one which writes back to one of its cells, as an editor's does. The solve should
  compute only non-effect cells, and leave effects to be scheduled as now, once it ends.
- The order of a group's cells relative to fits started within it. The solve runs inside the update which began it, so
  each `fluid.cell.update` it makes enlists in the same fit, as now.

The MyPage's test (`node packages/social-wiki/test/mypage-test.js`) is the check that the fix is safe in a real page: it
exercised both failures of the current change. Run it several times, since the lost update of §3 was intermittent.

## 6. Method

The working tree was never changed to test a variant. A script replaced the text of chosen files as node read them, so
that the harness served the variant:
- `run-head-files.js` - `HEAD_FILES=<path>=<copy>,...` replaces each file as `fs.readFile`, `fs.readFileSync` or
  `fs.promises.readFile` reads it. It reaches what a test serves in-process - the MyPage harness, and Infusion loaded in
  node - but not a site built in a child process, as the extension's scenarios build theirs;
- the variants: the committed `FluidSignals.js`, the whole change, and each part alone;
- for the extension's drop scenario, which builds its site in a child process, the committed tree was exported with
  `git archive HEAD` instead.

These scripts are in the session's scratch directory, not in the repository.

## 7. Further findings

### 7.1 What the reactive-paper session intended, and what it checked

The change was made by the Claude session working in `../reactive-paper`, whose artefact runs a benchmark of reactive
systems' scenarios against fluid.cell, vendored from this checkout. Its first version was a "wave" counter - a field on
every cell recording the write which last gave it a value - which was rejected as costing a field on every cell. The
second, the change examined here, used fits instead, adding no state to cells. That session checked:
- the signals, IL and view suites: 1576 of 1576, the baseline 1574 and the regression test's two assertions;
- ten further QUnit pages - core, MicroSQL, SFC, PTF, the components and TodoList - 756 of 756;
- the artefact's 14 scenarios, with no cell evaluated twice in any step, and a four-cell cycle.

It flagged part 2 itself as the risk, since it changes fit membership for any update whose source has no active fit,
not only in cycles. None of the suites it ran boots a page with lenses, asynchronous queries and effects together, as
the MyPage does.

### 7.2 The rest of the release checks, with the change in place

Lint, `npm test`, `test:server`, `test:packages`, `test:browser-qunit` and `test:browser` all passed with the change, as
did 16 of the extension's 17 scenarios. The one which failed, the drop scenario, fails identically on the committed tree,
and so is not the change's. Only the MyPage's test, and the test of §2.2, found it out.

### 7.3 A stray rejection in FluidILTests.js

A first draft of the test of §2.2 failed even against the committed code, with a rejection "Cannot access member
setInterval of component at path circularComponent-...". The rejection is a leftover of the earlier test "FLUID-7002
circularity", whose unavailable component is never destroyed, and it was attributed to the draft because the draft's
own assertions were failing at the time - `fluid.peekMember` returns a `$transient` member's holder, not its value. Once
the test kept its log outside the component, as AGENTS.md asks, the suite passed. The leftover remains, and may be
attributed to some other asynchronous test which fails in future.

## 8. Outcome

Option 4.2, at 120-155 lines of source and as many of tests, was judged too costly for the double traversal, which no
user of Infusion has met. The change was backed out:
- `src/framework/core/js/FluidSignals.js` and `tests/framework-tests/core/js/FluidSignalsTests.js` are as committed;
- the change itself is kept beside this report as `double-cycle-traversal.patch` - `git apply` it to restore it;
- the test of §2.2 is kept in `FluidILTests.js`, as a guard against any later fix which joins fits as part 2 did.

The reactive-paper artefact vendors its own copy of `FluidSignals.js`, and may carry the change there, for its
measurement, with §3's caveat: under the change, an update may be lost where a fit is held open across writes.
