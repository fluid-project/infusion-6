# Fine-grained arguments, untracked bodies, and retiring `$reactiveRoot`

Status: investigated 2026-12-18, nothing implemented. Arose from reporting effects which mutate material they read -
`fluid.checkMutationInEffect` and `fluid.cell.describeSelfInvalidation` in Infusion 6.12.1 - and the question whether
such effects, and much else, would be simpler if the bodies of `$compute` and `$effect` records gathered no dependencies
of their own.

## 1. The question

The body of a `$method` runs untracked (`fluid.expandMethodRecord`), as does a `$bindable`'s binder, and writes through
`fluid.setForComponent`. The bodies of `$compute` and `$effect` do not: a read within them, e.g. `self.renders` or
`filter.acceptor`, becomes a dependency alongside the declared `args`. Were they untracked, an effect could not make
itself stale by reading and then writing a member, and a record's dependencies would be readable from its `args` alone.
Three findings below say what that would break, what it would cost, and how it bears on the earlier proposal to retire
`$reactiveRoot`.

## 2. Untracking every body breaks the renderer

Wrapping the body of each `$compute` (`dispatchWithOldValue` in `fluid.expandComputeRecord`) and each live `$effect`
(`fluid.expandLiveEffectRecord`) in `fluid.cell.untracked`, args still tracked, `npm test` gave 2716/2768 - 52
assertions failing in 23 tests, and some 77 assertions not reached against the 2845 of an unaltered run. Most damage is
in the renderer: conditional rendering, `@if`/`@else` (including FLUID-7013's long form), keyed lists keeping their
nodes, claiming markup from an earlier rendering, re-rendering after turnover, `@id` with `null`; also the popup,
source-tracking and resizeBar tests, the five Todo List With Assignees tests, and FluidIL tests which pin the current
behaviour, e.g. "Members read through a component within a computation are its dependencies".

A separate attempt to keep framework records tracked, deciding by `fluid.layerForSite`, was void: it returned no layer
for any record, so every body had been untracked. A split between framework and user records must be written on the
records themselves, e.g. as `dynamicDependencies: true`, not inferred.

## 3. Which bodies read beyond their arguments

Instrumenting each body to log the cells it read beyond its declared args, with tracking as normal, over the full
`npm test`, found 32 distinct records. They fall into three groups.

**Group 1 - framework sources, which would carry `dynamicDependencies: true`.** By far the most reads.
- `vTree` - `$layers`, `elideParent`, `partialTemplateLayers` and `filtering` of child components;
- `templateTree` - `template`, `template.sfcLayer`, `parentTemplate`;
- `container` - the rendered element of the view;
- `renderView` - `view.vTree` and the presence cells of `@if` conditions;
- records looking up layers, reading `fluid.layerStore` and layer definitions, e.g. `typeLayers`, `chosen`.

**Group 2 - user code reaching through a component to a member it did not declare.** Each can become a static arg:
- the assignee demo's `filteredTodos` reads `filter.acceptor` of each component collected by
  `{filters fluid.demos.filter}` - see §4;
- `fold` reads `isActive` and `filterState` of child components - probably the same collecting form;
- `reading` (`sibling.value`), `renderPoints` (`polar.length`, `polar.angle`), `urls,read` (`couch`),
  `resources,schema,parsed` (`schema`, `generateSchema`) - each a plain `{context}.path` arg;
- `$effect` bodies reading members of `{self}`, e.g. `record`, `commit`, `listenPaneHash`. `record` is the
  self-invalidating pattern which 6.12.1 reports, and its test would change rather than be ported.

Many of these are tests written to pin today's behaviour, whose expectations would be inverted.

**Group 3 - reads into the value of a declared arg.** The most numerous in user code: `todos.N.completed`,
`assignees.N`, `state.entries.N.estimated`, `items.length`, `candidates.N`, `state.images.N`. An arg arrives as a proxy,
and reading into it subscribes to the finer `$sitedRef` too - but see §5.

**To check:** whether static args give the same timing where availability arrives asynchronously (`data` and
`container` of `fluid.tests.asyncBindable`, the FLUID-7036 test of an unread `$bindable`), and for `chosen`, which
chooses among the layers defined.

## 4. The collecting reference takes a path

`{filters fluid.demos.filter}.acceptor` yields the array of the values at `acceptor` in each matching component, as
`{self fluid.tests.editor}.editorName` does in FluidILTests ("Selector reference with a path yields the array of values
at that path in each match"). Those tests only change which components match; rewriting the demo's `filteredTodos` as

```js
filteredTodos: {
    $compute: {
        func: (acceptors, todos) => todos.filter(todo => acceptors.every(acceptor => acceptor(todo))),
        args: ["{filters fluid.demos.filter}.acceptor", "{self}.todos"]
    }
}
```

passes all 147 checks of TodoListTests and TodoListAssignTests with bodies tracked, so a change to a member within an
already matched component is delivered too. With `$compute` bodies untracked, the filtering tests then passed, and the
two remaining failures - the assignee facet and inserting whilst filtered - came from framework records (group 1), the
facet being enabled through a `$linkage` and a `fluid.partialViewComponent`.

## 5. A declared arg is coarse: fine-grained reads buy nothing today

A probe declared `{self}.items` on a `$reactiveRoot` array of two objects, with three computations - `shallow` reading
only `items.length`, `deep` reading `items[0].a`, and `other` reading `items[0].a` within `fluid.cell.untracked`:
- a write to `items.1.b` re-ran all three, `shallow` included, though nothing it read had changed;
- after a write to `items.0.a`, `other` held the new value as `deep` did, through its declared arg alone.

Because a write is an immutable update of the root, the arg's cell - the root's value - changes on every write beneath
it. The finer `$sitedRef` dependencies which reads into it create never cause a re-run that the arg would not have
caused. Group 3's reads are therefore redundant overhead: untracking them loses no precision, since there is none. Only
a component delivered as an arg (`{self}`, `{filters ...}`) fails to change when a member beneath it does - which is
group 2. Not checked: plain material members and `$lens` sites, though the same immutable update is expected.

## 6. Other frameworks

From general knowledge, not checked against their documentation in this investigation:
- **Vue 3** - `reactive()` gives mutable deep proxies tracking each property read. Iterating an array subscribes to its
  length and keys; reading `todo.completed` subscribes to that property alone, so a filter over todos re-runs when a
  `completed` changes but not when a `text` does. Since 3.4 a computed recomputing to an equal value does not notify its
  dependents. `shallowRef`/`shallowReactive`, replaced wholesale, are the explicit coarse option - our present model.
- **Svelte 5** (`$state`, with `$state.raw` as the coarse option) and **MobX** - likewise fine-grained per property.
- **Solid** - stores make a signal per property; `reconcile` diffs incoming immutable data into a store so that only
  the properties which changed notify.
- **React with Redux or Immer** - immutable updates with structural sharing. Selectors re-run on every change and are
  compared with `===`; an unchanged subtree keeps its identity, so nothing downstream of it re-renders.

We are closest to Redux - immutable updates and coarse args - whilst our proxies already subscribe by path as Vue's do.

## 7. Three axes, not two work packages

Untracked bodies and the retirement of immutable updates looked to be in conflict - with neither dynamic tracking nor
immutable roots, nothing would see fine-grained change. They separate into three axes:

| Axis | Choices | Today |
|---|---|---|
| Storage - how a write is applied | immutable update of the member / in-place mutation | immutable |
| Notification - who hears of a write to `items.1.b` | readers of the root's value / readers of that path | root |
| Tracking scope - which reads in a body are dependencies | all / reads into declared args only / none | all |

The **fine-grained arg mode** proposed is:
- **storage** stays immutable, keeping frozen, mat-forming material, snapshot reads, history and layering;
- **notification** is by path - a write already knows its path (`fluid.setForComponent(shadow, path, ...)`) and would
  notify the `$sitedRef`s at and beneath it, rather than all readers of the root;
- **tracking** is within args only - an arg read into subscribes to the paths read and to the shape (keys, length) of
  what was iterated, not to the root's identity; reads reaching through a component to an undeclared member are not
  tracked, except in records bearing `dynamicDependencies: true`.

"Untracked bodies" in the sense needed thus means no tracking reaching outside the args, not no tracking. Total
untracking would defeat the fine-grained mode; mutable storage without path notification would too, since nothing would
tell `todos.2.completed` that it changed. Path notification is required whichever storage is chosen - Vue reaches it by
mutation, Solid's `reconcile` by diffing immutable data.

## 8. Bearing on retiring `$reactiveRoot`

Making definition material mat-forming (`fluid.definitionMaterialIsMatForming = true`, FluidIL.js) prompted the
question whether `$reactiveRoot`, "always a feature likely to confuse a naive user", could go - see transcript
43-social-wiki-init, and [nested-writes-to-plain-material.md](nested-writes-to-plain-material.md). It was found to do
four jobs:
1. **Plain data writable at depth through proxies** - taken over by mat-forming definition material; done.
2. **Roots holding references kept in step as links** (`fluid.extractReactiveLinks`) - open: members mixing literals and
   references keep their former treatment.
3. **History** - writes beneath a reactive root of a user component are recorded, at the whole of the root, and plain
   members are not. Proposed: an opt-out marker for ephemeral state, e.g. a `$transient` tracked but not recorded - see
   [transient-state.md](transient-state.md).
4. **Roots deep within a member** - judged a non-issue: "Reads still track paths, so dependencies stay fine-grained;
   only the unit of an immutable write gets coarser, which seems harmless."

§5 shows job 4's judgement does not hold for a declared arg: reads do track paths, but the root's cell changes on every
write and re-runs the reader regardless, so the unit of write is the unit of notification. Making every definition
member an implicit root extends that coarseness from the members a user marked to all of them. Transcript
39-wend-live-editing met the same problem from tracing: the reactive roots of pages and config were "too coarse on their
own", the finer detail lying in the `$sitedRef` cells for each path.

Retiring `$reactiveRoot` therefore depends on the fine-grained work rather than conflicting with it: job 1 is done,
job 3 needs the ephemeral marker, job 2 the link machinery for mixed members, and job 4 path notification.

## 9. Proposed order of work

1. **Path notification.** Nothing gains precision without it; it also answers job 4 of §8.
2. **Args-only tracking**, with `dynamicDependencies: true` on the group 1 framework records. Find which records need it
   by running with every body untracked but those flagged, until the renderer's tests pass.
3. **Port group 2** to static args - the collecting form with a path for `filteredTodos` and `fold`, plain context
   references elsewhere - and rewrite the tests pinning the present behaviour. Check the asynchronous and dynamic-layer
   cases of §3.
4. **Retire `$reactiveRoot`** as something users write, once the ephemeral marker and links for mixed members are in
   place.

The 6.12.1 reports of an effect mutating material it reads would then apply only to records with
`dynamicDependencies: true`, and might be withdrawn.

## 10. Material

- The log of body reads by record: produced by temporarily wrapping each body with a probe comparing
  `fluid.trackingVars.CurrentGetsIndex` and `CurrentGets` before and after; not kept in the tree.
- All experiments were made on temporary copies; `src/framework/core/js/FluidIL.js` and
  `demo/todo-list-assign/sfc/fluid-demos-todoList.vue` were restored after each.
