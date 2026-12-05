# Unavailable values at turnover - how a social.wiki page lost its bindings

Status: diagnosis and fixes, 2026-12-04. Found while porting a social.wiki profile page to Infusion 6 - see
[../social.wiki/workplan.md](../social.wiki/workplan.md), phases 1a and 2.

## 1. Summary

A profile page rendered by Infusion (`a-scratch/social.wiki/poc/profile.html`) worked until the user did anything.
After the first keystroke in its guestbook form, every element of the page lost its bindings:
- clicks did nothing;
- typing no longer reached the model;
- submitting the form fell through to a native form submission, which navigated the sandboxed frame away.

The page was not doing anything unusual. Its members include Graffiti queries, i.e. async generators, and conditional
markup over what they return, e.g. `<p @if="!hasFriends">`. The failure took six faults, across the template machinery,
the signal graph and `$method`, each of which hid the next. It also surfaced a design question: how unavailable values
should present themselves to `@if` and to ordinary JavaScript.

All six are fixed, with regression tests, together with the leaks and the gap in `fluid.cell.settle` which they
exposed (§3.4, §3.6). Two design changes follow from them:
- an `@if` over an unavailable value short-circuits rather than taking it as false;
- a `$method` with a pending argument defers its invocation rather than receiving `undefined`.

Node: 2732/2732. Browser QUnit: 454/454. Demo scripts: 63/63 steps. The page's smoke test passes in every run.

## 2. The circumstances

The chain starts with something Infusion does by design: the first write to a member of a component remerges the
whole component (`fluid.pathToLive`) - see [live-layer-remerging.md](live-layer-remerging.md).

1. The guestbook input is bound as `value="@{message}"`. The first keystroke writes `message`, the first write to it,
   so the page's root component is remerged and turns over. Every member is recomputed and the template is activated
   afresh: new vnodes, new condition cells and new binding effects. Activation disposes the old template's effects,
   including every event listener and live-state listener on the page.
2. Turnover recomputes the Graffiti queries. Each is a `$compute` returning an async generator, so it goes pending
   until its first poll completes, and so does everything downstream of it: `hasFriends`, `hasEntries`,
   `profileResult.selected`, and the `@if` conditions over them.
3. The new tree must be patched onto the DOM, reusing the existing elements, so that the new vnodes receive their
   elements and the new binding effects attach. That patch did not happen, for the reasons in §3. The page was left
   with elements bound to nothing.

The page's own code met a further consequence: a method run just after turnover reading `self.trustResult.objects`
found an unavailable proxy, whose every property, `map` included, is another unavailable proxy - "objects.map is not
a function". Copied with JSON, the same value threw "circular structure", since its `variety` refers back to itself.

## 3. The faults

### 3.1 Handlers on an element bearing `@if` were never bound (FluidView.js)

`allocateTemplateBlock` passed the element's markup to the block rendering it as configuration
(`view: {$component: {parentTemplate}}`), and configuration is expanded. An attribute whose value begins with `{`,
e.g. `@onclick="{self}.hit()"`, was resolved as an IL reference into a proxy. The binding effect then failed inside,
`onValue.includes is not a function`, and the failure was only logged. Descendants were unaffected, since they lie in
`children`, an array, which is not expanded.

Fix: the markup is held in a cell, as `fluid.templateSlotRecord` already did for `@id` slots.

### 3.2 A to-pending marking lowered a dirty cell (FluidSignals.js, `fluid.cell.markStale`)

The rebuilt tree made the view's `renderView` effect dirty. The effect also reads the `@if` conditions dynamically, and
as one went pending it received a to-pending marking at `CacheCheck`. `markStale` lets a to-pending marking through
even when it does not raise the state, so that the pending transition is recorded. But it then set the state to the
marking's state, lowering the effect from dirty to check, and recorded check as its pre-pending state. When the
condition resolved unchanged, the effect's `shouldBypass` (`fluid.cell.disposableEffect`) took it to have nothing else
to do, and skipped the run. So the new tree was never patched.

Fix: a marking never lowers a cell's state. The pre-pending state records the state the cell actually held, and the
cell keeps the `_dirtyFrom` which made it dirty.

### 3.3 Early cutoff spared cells whose values were not stale (FluidSignals.js, `fluid.cell.markStale`)

When a pending value resolves to the value it held before, Infusion restores the stale values downstream, rather than
recomputing them. That is unsound in two cases, both of which arose:
- **A free computation.** It was run *with* the pending value, not its stale value. The `@if` condition, then free,
  took the pending value as false, and kept false.
- **A cell allocated after the value went pending.** E.g. a condition made by the re-activation at turnover. Its
  first value was the unavailable value, with no stale value behind it, so it was "restored" to `undefined`.

Fix: both are marked dirty and recomputed, as effects already were.

### 3.4 Async iterators: superseded, and pulled tracked (FluidSignals.js, `fluid.cell.bindIterable`)

When a computation returning an async iterator ran again, the earlier iterator was never returned. It went on running
(the page's discoveries went on polling) and could still deliver into the cell. Its body also ran while the cell was
the updating cell, the first time within the cell's update, so its reads could be tracked against whatever was then
updating.

Fix: an iterator superseded by a later run is returned, so that a generator's `finally` runs, and anything it delivers
afterwards is ignored. Iterators are pulled untracked: a computation's dependencies are its arguments, not what its
iterator reads.

A cell abandoned rather than recomputed - one whose record changed as its component turned over, or one of a
destroyed component - now has its iterator returned too, by `fluid.disposeLayerEffects` through
`fluid.cell.releaseIterable`. That function already disposed abandoned effects, bindables and components, but a
`$compute` cell has no `dispose`.

A limit of JavaScript applies here: an async generator suspended at an `await` cannot be returned. `return()` takes
effect only when it next reaches a `yield`. A stream which waits indefinitely for changes, as a query does, must
therefore be written as an iterator whose `return()` takes effect at once. The proof of concept's `sw.graffiti.session`,
`discover` and `query` are now such iterators, built on `sw.graffiti.latestStream`. A generator written in the obvious
way would leak exactly as before, whatever Infusion does.

Test: "The iterator of a superseded or abandoned asynchronous computation is returned" in `FluidILTests.js`.

### 3.5 One pending condition held up the whole view (FluidView.js) - found after the change in §4.1

An effect which is not free skips its run when it reads an unavailable value dynamically
([fluid-signals](https://ponder.org.uk/docs/fluid-signals/), "Effects"). Once `@if` conditions short-circuited (§4.1),
the view's render, reading them as it patched, was skipped while any of them was pending. That left the page unbound
for as long as anything a condition depended on was pending. Rapid typing just after the first keystroke reached the
DOM but not the model.

Fix: the rendering reads not the condition but a free *presence* signal for each conditional element
(`fluid.blockPresence`). It follows the condition while the condition is known, and otherwise holds the element as it
stands. The condition itself remains unavailable; the decision to hold is a rendering policy, which is why it, not the
condition, is free.

### 3.6 `fluid.cell.settle` did not see a value pending behind a condition (FluidView.js)

`settle` waits while a fit is held open by a pending effect. While the `@if` condition was free, it turned a pending
value into `false`, so nothing appeared to be awaited, and `settle` resolved before the value arrived. That matters
beyond tests, since a static rendering is written once the graph settles. Once conditions short-circuited, the block
effect handled the unavailable condition in its body, and so was not pending either.

Fix: while the condition is unavailable, the block effect returns it, so that while the condition is pending the
effect is too, as `fluid.cell.waitFor`'s watcher is. `settle` now waits until every conditional element's fate is
decided. The test of §3.3 now awaits `settle` rather than polling the markup.

## 4. Semantic changes

### 4.1 `@if` short-circuits on an unavailable condition

Previously, as for `$if`, an unavailable value was taken as false, through a free computation. The element was
withdrawn while its value was pending, and `@else` inserted - so turnover removed and re-inserted every conditional
element.

Now the condition is not free: an unavailable value makes it unavailable, as for any computation. While it is
unavailable:
- the block effect neither creates nor withdraws the block;
- the rendering leaves the element as it stands, present if its block was shown when its condition was last known.
  This is recorded per block member on the shadow (`shownBlocks`), since re-activation makes fresh vnodes;
- an `@else`, whose condition is the negation, is likewise left as it stands.

A condition which is pending when the element is first rendered renders neither branch until it is known.

Tests: "An element bearing @if is left as it stands whilst its condition is unavailable" and "A view re-renders
after turnover once a condition computed asynchronously is available" in `FluidViewTests.js`.

Docs to update: [fluid-view](https://ponder.org.uk/docs/fluid-view/), "Conditional elements", says "as for `$if`, an
unavailable value counts as false". `$if` itself is unchanged - whether it should follow is an open question.

### 4.2 A `$method`'s unavailable arguments

Previously an unavailable argument was passed to the function as `undefined` (`fluid.expandMethodRecord`, under
"TODO: if it is unavailable, await a promise for them"), so a method could act on data it did not have.

Now, for a method with `args`:

| Arguments | Behaviour |
|---|---|
| All available | Invoked at once, synchronously, as before |
| Any pending | Deferred - see below. Returns a promise |
| Any failed (an error, or a configuration failure) | Not invoked. Logged, and the unavailable value returned |
| A positional `{N}` not supplied at the call site | `undefined`, as before and as in JavaScript - it is absent, not unavailable (`fluid.absentArgument`) |

A deferred invocation (`fluid.deferMethodInvocation`):
- waits, through `fluid.cell.waitFor`, until every argument is available;
- invokes the function once, with those first available values;
- stabilises the graph after it, since nothing else will;
- carries the update sources of the call which requested it, e.g. `"dom"` for a user's click, so that source-tracked
  effects treat it as the user's action;
- resolves with the function's result. Should an argument fail meanwhile, it logs and resolves with the unavailable
  value. It does not reject, since many callers, e.g. a DOM event handler, discard what a method returns, and a
  rejection would go unhandled - under node, fatally.

Tests: "A method whose argument is pending is invoked once it is available" in `FluidILTests.js`, beside the existing
"Missing method arguments resolve to undefined".

The page's methods became simpler. `toggleTrust` declares what it acts on,
`args: ["{self}", "{self}.trustResult", "{self}.session"]`, and receives plain values. A click during turnover is
acted on once they are known. The availability check, the deep copy and the reads off `self` are gone.

#### Does deferral confound existing callers?

The return type of a method now depends on the state of its arguments: a value when they are available, a promise
when one is pending. A caller using the result synchronously would receive a promise only in the pending case. In the
existing code:
- **Event handlers** discard the result. `fluid.history.withinGesture` already treats a returned promise as extending
  the gesture.
- **Effects which invoke methods**, e.g. `commitValid` in the `$method` docs, discard the result too, and nothing about
  them is pending in the cases the tests exercise.
- **Callers which use a method's result**, e.g. `fluid.tests.missingMethodArgs`, pass available arguments, and receive
  values as before. No test in the suite depended on receiving `undefined` for an unavailable argument.

#### Repeated invocations act in turn

Repeated deferred invocations are not coalesced: two clicks on a toggle express the intent to toggle twice. But nor
may they simply each wait for their arguments. Each would then receive the same first available values, and act on
the same world: two clicks on Trust while the page turned over would trust twice, not trust and untrust. In the page
itself, the second would have been dropped by its busy flag.

So the deferred invocations of a method form a queue. Each waits for the one before it to complete, including any
promise its function returns, and only then for its own arguments, whose values are then current. An invocation made
while others are queued joins the queue, even if its arguments are available, so that invocations act in the order
made.

Test: "Invocations of a method deferred whilst its arguments are pending act in turn" in `FluidILTests.js`. It fails
if each invocation awaits only its own arguments.

How the Vue page avoided the hazard: it disabled the Trust button while the trust choices were first loading, and
while a write was in flight (`:disabled="session === undefined || (session && (trustLoading || trustBusy))"`). And its
data never went pending again after the first load, since Vue has no turnover, and `useGraffitiDiscover` keeps the last
array while it polls afresh. An Infusion page may equally disable a control while what it acts on is pending. The
queue is the method's own guarantee, since a method cannot know whether its caller did so.

Remaining risks:
- A deferred invocation whose component is destroyed while it waits is never made, and its promise never settles. It
  holds its watcher until then.
- A method without `args` (the fast path, `func(that, ...args)`) is untouched: it receives the component, and reads
  whatever it reads - but see §5.

## 5. Unavailable values in ordinary JavaScript

Imperative code which reads a member through the component proxy while it is pending receives an unavailable value
dressed as data. It is a proxy, and every property of it, e.g. `.objects`, `.map` or `.length`, is another unavailable
proxy. So code written for an array fails at a distance ("map is not a function"), not where the value was read.
Relatedly, `fluid.isPending` tests `instanceof`, which such a proxy fails, while `fluid.isUnavailable` recognises it.

Resolved: reading a member through a component's proxy, outside a computation, while it is unavailable is now an
error (`fluid.readUnavailableMember`). It throws a `fluid.FluidError` which bears the unavailable value, and says why the
member is unavailable. This extends the existing rule for a member of a component which is itself unavailable
(`fluid.readUnavailableComponent`). Within a computation, the member still reads as unavailable, so that the
computation short-circuits and runs again. The function of a `$method` runs untracked, and so counts as outside a
computation - the case the rule is for.

Code which must inspect a member which may be unavailable reads it with `fluid.peekMember(component, path)`, which
returns its value plainly, unavailable or not.

There is no flag to restore the old behaviour for tests, since agents learn from what tests show. Tests which asserted
`fluid.isUnavailable(that.member)` now assert the framework's exception, with `assert.unavailableRead(() => that.member,
message)` in `qunit-fluid.js`, or inspect the value with `fluid.peekMember`. Fifteen assertions were converted. No
framework code read pending members imperatively: the node, browser and demo suites pass unchanged apart from those
assertions.

## 6. Turnover itself, and what remains

Turnover is not the fault. It is how a component takes up any change to what it is, and it should be harmless.
Everything harmful seen here came from one of two sources:
- **External state held where turnover recreates it.** The page made its Graffiti connection in a `$compute`. Turnover
  made a fresh connection, which never heard the session events its predecessor had, so the session stayed pending,
  and everything gated on it with it. A connection is a resource in the world, and is now bound as one:
  `graffiti: {$bindable: {bind: "sw.graffiti.connect()", onceOnly: true}}`. A bindable lives as long as its record, so
  it is carried across turnover. The smoke test checks that one connection is made, however often the page turns over.
- **Faults in how turnover met pending values**, §3.1-3.6, all now fixed.

What turnover still costs is re-fetching: every query on the component restarts, since the cells holding them are made
afresh. That is waste, not a fault.

Questions examined and closed:
- **The window between activation and patch.** Activation disposes the old template's effects, and only the patch
  binds the new ones. Input arriving between the two would be lost. Activation runs within the computation of the
  view's tree, and the patch within its `renderView` effect, in the same stabilisation - unless `renderView` is held
  back. The only thing found to hold it back was a dynamic read of an unavailable `@if` condition, now replaced by the
  presence signal (§3.5). If the tree itself is pending, activation does not run, and nothing is disposed. Retaining the
  old listeners until the patch would be a defensive restructuring with no known case to answer. The smoke test, which
  types without delay straight after the turnover the first keystroke causes, lost keystrokes before §3.5 and no longer
  does.

Nothing found here remains open. The two design questions are settled: unavailable reads in imperative code throw
(§5), and repeated deferred invocations act in turn (§4.2).

## 7. Changes

- `src/framework/core/js/FluidView.js`:
  - `allocateTemplateBlock`: the markup is held in a cell (§3.1); the block is left as it stands while its condition
    is unavailable, recorded in `shownBlocks`, and its effect is pending meanwhile (§3.6);
  - `fluid.parseBlockCondition`: the condition short-circuits (§4.1);
  - `fluid.blockPresence` and `fluid.isAbsentBlock` (§3.5).
- `src/framework/core/js/FluidSignals.js`: `fluid.cell.markStale` (§3.2, §3.3), `fluid.cell.bindIterable` and
  `fluid.cell.releaseIterable` (§3.4).
- `src/framework/core/js/FluidIL.js`:
  - `fluid.expandMethodRecord` - deferral, and its queue - with `fluid.deferMethodInvocation`, `fluid.absentArgument`
    and `fluid.makeArgResolver` (§4.2);
  - `fluid.readUnavailableMember` and `fluid.peekMember` (§5);
  - `fluid.disposeLayerEffects` (§3.4).
- `tests/framework-tests/core/js/FluidViewTests.js`:
  - "An element bearing @if keeps its event handlers, and its descendants their live bindings";
  - "A view re-renders after turnover once a condition computed asynchronously is available";
  - "An element bearing @if is left as it stands whilst its condition is unavailable".
- `tests/test-core/qunit/js/qunit-fluid.js`: `QUnit.assert.unavailableRead` (§5), and fifteen assertions converted to it
  or to `fluid.peekMember` across `FluidILTests.js` and `FluidViewTests.js`.
- `tests/framework-tests/core/js/FluidILTests.js`:
  - "A method whose argument is pending is invoked once it is available";
  - "Invocations of a method deferred whilst its arguments are pending act in turn";
  - "The iterator of a superseded or abandoned asynchronous computation is returned".

### Diagnostic method

What worked, for the record - each step is in the tools AGENTS.md describes:
- **Bisection inside the sandboxed page.** Variants of the page held in the harness, adding the page's features to a
  minimal one, and removing them from the full one, isolated "an `@if` over a value derived from a query". Two
  plausible suspects, async members alone and subcomponents, were cleared on the way.
- **Wrapping `fluid.cell.update` and `fluid.cell.commitValue`** in the page, filtered on cell names. This showed which
  cells ran after turnover, and that the view's `renderView` effect did not.
- **Wrapping `fluid.cell.markStale`** for that one effect. This showed its state lowered from 2 to 1 by a to-pending
  marking, with its pre-pending state recorded as 1.
- **`fluid.cell.explain`** on the failing binding effect, which reported the error it had swallowed:
  `onValue.includes is not a function`.
