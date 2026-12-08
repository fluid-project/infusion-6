# `container` vs `renderedContainer` - what each means, and which uses could target `container`

Status: diagnosis and inventory, 2026-12-08. Nothing in Infusion is changed. Found while investigating why the energy
charts in ponder's post `2026-11-30-carbon-footprint-of-human-developers` stopped rendering. As an interim fix, ponder's
`static/sfc/energy-chartBase.vue`, `energy-chartSvg.vue` and `energy-chartChartJs.vue` now read
`{self}.view.renderedContainer` instead of `{self}.view.container`. That change is in ponder's working tree, uncommitted.

## 1. Summary

`renderedContainer` holds the same element as `container`, but it is set only once the view has rendered into it. Every
use in the inventory (§5) relies on that timing, and almost none say so. If `renderedContainer` became the standard path
for authors, they would have to understand a framework ordering problem. The proposal (§6) is to fix it in Infusion so
that `container` itself means "the element with my markup in it".

## 2. The symptom

In the live post, both charts showed only their titles. `.energy-legend` and `.energy-area` were empty, and nothing was
logged to the console. With puppeteer (infusion-6's own, using the Chrome under `node_modules/.cache/puppeteer`):
- both widgets instantiate with their full layers and data, and their views have their containers;
- `energy.renderLegend`, `renderSvg` and `renderChartJs` all run and fill the legend and the chart area, about 263 ms
  into page load;
- in the same tick, `fluid.renderView` → `fluid.patchChildren` → `fluid.placeChildNodes` → `fluid.assignChildNodes`
  (`FluidView.js:4046`) removes everything they drew;
- the effects never run again, because their inputs don't change.

None of these is the cause, each tested by substituting the served files: the in-place edit that split the post into two
`fluid-layers` widgets (the old `energy.driver` page fails the same way); mixing `fluid.topLevelWidget` into the chart
layers; Infusion 6.7.20 vs 6.7.22. Switching the three effects to `renderedContainer` fixes the live page.

## 3. The two members

- **`container`** is where the view will render. For an island or top-level widget it is the existing element, possibly
  server-rendered, and it is set as soon as the component exists. For a nested view it is the parent's `@id` element,
  set when the parent patches that element but before this view patches inside it.
- **`renderedContainer`** is the same element. The root vnode is patched onto `container` itself (`fluid.renderView` →
  `patchChildren(root, container, true)`), so the two never differ in identity. It is set through `vnode.elementSignal`
  in `fluid.bindDom`, inside the `renderView` effect (wired up by `fluid.bindContainer`, `FluidView.js:2362`), so
  anything depending on it runs after the patch. It never changes on later re-renders, so it doesn't fire again after
  them. That is why `fluid.blockEditor.bind` adds a `requestAnimationFrame` on top ("After the rendering of `html` has
  been patched into the container").

The ponder docs mostly agree. `fluid-view.md:583` describes `renderedContainer` as "A signal holding the element once it
has been rendered", and the codemirror example at :820 uses it purely so that `bind` "runs only once the markup exists".
But :526-527 then says "From JavaScript this is `that.view.container`", which treats the two as the same thing.

## 4. What 48bdd80 was trying to do

The first render of an element that already has children is handled by the `else` branch of `fluid.assignChildNodes`.
48bdd80 (2026-11-27, first released in 6.7.18) changed that branch:
- **Before:** children were claimed by position, or by `fluid.alignChildNodes` if that failed, and then all unclaimed
  children were removed, in every case.
- **After:** children are aligned in order. If every vnode finds its node, the extra children are taken to be someone
  else's and left alone, e.g. a stylesheet a widget prepended to `<head>`, or a node from a browser extension. If any
  vnode finds none, the old behaviour applies.

The aim was tolerant hydration: adopt server markup without rewriting nodes others inserted. The evidence it uses for
"these extras are someone else's" is that every vnode found its node. With zero vnodes there is no evidence, so it treats
every child as stale server output ("An element rendering nothing has no markup of its own by which to tell others' -
all is taken as stale").

So this is not a regression from 48bdd80: the old rule removed the charts' content just as the new one does. It hasn't
been established when the charts last rendered or what changed. A likely candidate is when wend began server-rendering
widget islands, so that a first patch now happens over existing markup, but that is unchecked.

The underlying problem: on the first patch, the reconciler can't tell stale server-rendered children from children that
client code added just before the patch. Ordering is the only thing that separates them, and `renderedContainer` is how
authors have been buying that ordering.

## 5. Inventory

Paths are relative to infusion-6 unless marked as ponder. Copies under `docs/` are left out.

**A. Touch only the container element itself** (listeners on it, `contains()` at event time, its own style). These could
legitimately use `container`:

| Use | What it does |
|---|---|
| `src/components/sfc/fluid-layerPicker.vue:52,58` | handler arg; `bindCloser` calls `container.contains(event.target)` at event time |
| `src/framework/edit/sfc/fluid-editor-menu.vue:44` | dismissal, same pattern |
| `src/components/sfc/fluid-resizeBar.vue:36` | pointer listeners and style on the bar element itself |
| `packages/social-wiki/sfc/sw-profilePage-layoutBlocks.vue:24`, `sw-widget-about.vue:28`, `sw-widget-card.vue:32` (`hostBlockEdits`) | listeners on the container; checks `event.target === container` |
| `packages/social-wiki/sfc/sw-widget-card.vue:38` (`bindPlaceholder`) | delegated `focusin` on the container |
| `packages/social-wiki/sfc/sw-profilePage-styleBar.vue:14` | click listener on the container; the bar is created separately |
| `packages/social-wiki/sfc/sw-profilePage.vue:254-255, 1242` | resize targets and their `flexBasis`, all on the element itself |

One caveat: binding before the render is only safe if nothing in the handler assumes the template's content exists yet.

**B. Append their own content into the container.** These are exposed to exactly the bug the charts hit:

| Use | What it does |
|---|---|
| `src/components/staticEditing/sfc/fluid-sourceView.vue:27` | `parent.appendChild(mirror)` |
| `packages/wend-theme-beautiful/sfc/beautifulWend-comments-giscus.vue:22` | `giscus.mount` into a template that is an empty `<div class="giscus">`, the same shape as `.energy-legend` |
| `demo/tldraw/sfc/fluid-demos-inspector.vue:121` (`bindEditor`) | `innerHTML = ""`, then appends |
| ponder `static/sfc/energy-chart*.vue` (the interim fix) | fill `.energy-legend` and `.energy-area` |

With plain `container`, all of these lose their content on a hydrating first patch.

**C. Query the template's descendants.** These need the patched DOM:

| Use | What it does |
|---|---|
| `src/components/sfc/fluid-liveExample.vue:43` | `.fl-live-example-*` panes |
| `src/framework/edit/sfc/fluid-codemirror.vue:33` | `container.firstElementChild` |
| `src/components/staticEditing/sfc/fluid-blockEditor.vue:35` | `querySelectorAll("[data-fluid-block]")`, plus `requestAnimationFrame` |
| `src/components/staticEditing/sfc/fluid-staticEditor.vue:100` | `panel.querySelector(...)` |
| `demo/tldraw/sfc/fluid-demos-inspector.vue:53` | `.fl-inspector-containment` and `-hierarchy` |
| `demo/tldraw/sfc/fluid-demos-inspector.vue:78,79,84` | `pane()` derives child containers by `querySelector` |
| ponder `static/sfc/ponder-codeBox.vue:23`, `wend/sfc/shortcodes/wend-shortcode-vizreactive.vue:16`, `wend-shortcode-stabilization.vue:14` | `querySelector` on template parts |
| `tests/framework-tests/core/js/FluidViewTests.js:638` | `insertChildContainer(..., renderedContainer)` |

On a hydrating render these descendants happen to exist before the patch, but they may be stale nodes that the patch then
replaces. On a fresh client render they don't exist yet. With plain `container` these would work only sometimes.

There is an inconsistency: `src/framework/edit/sfc/fluid-fullPageEditor.vue:27,39` does the same `insertChildContainer`
job against plain `view.container`, while the test does it against `renderedContainer`.

**D. Reflective uses, which are legitimate as they are:**
- `src/components/askAnything/fluid-ai-arena.js:1413` asks "has this rendered?" via `isUnavailable(renderedContainer)`,
  and `:1447` uses `fluid.renderedContainerFor`.
- `src/framework/edit/sfc/fluid-editorRoot.vue:236` locates the element for a shadow with `fluid.renderedContainerFor`.
- `tests/framework-tests/core/js/FluidViewTests.js:72-79, 1340` are assertions.
- `src/components/staticEditing/js/fluid-staticEditing.js:649` lists it among the framework members.

These are about the render state itself, not about getting at the DOM.

Not classified: `tests/framework-tests/server/roundtrip/sfc/parts/fluid-tests-rt-panel.vue:19`, whose `bindWidget` hands
the container to a test widget library that wasn't read. By its shape it is probably B or C.

## 6. Implication and proposal

Only group A could switch to `container` today. Groups B and C, which cover most author-style code (charts, embeds,
editors, demos), really mean "the element with my markup in it". That is what an author will assume `container` means.
The fix belongs in Infusion rather than in advice to authors:

1. **Change what `container` means to authors (preferred).** Move the rendering input into a framework-internal member:
   the one `renderView` reads and subcomponent injection writes, e.g. `targetContainer`. Publish `container` from
   `fluid.bindContainer` instead, so that it is the rendered element. Groups A, B and C could then all use `container`,
   and `renderedContainer` becomes an alias to deprecate. The places that read `view.container` as a rendering input
   would need checking:
   - `src/framework/edit/sfc/fluid-fullPageEditor.vue:27,39,81`
   - `src/framework/core/js/FluidView-browser.js:252`
   - `src/framework/edit/sfc/fluid-edit.vue:20`
   - the child-container wiring in `FluidView.js` around lines 3509 and 3625
2. **A backstop in the reconciler.** Record an element's children when it is first adopted for hydration, e.g. when it is
   registered as an island, before any client effects run. On the first patch, only those recorded children can be
   treated as stale. Anything added later is someone else's, which is the distinction 48bdd80 was reaching for. This
   alone fixes group B but not group C.

Neither fixes the re-render case that `blockEditor` covers with `requestAnimationFrame`: an effect that needs content
patched after the element first rendered. That would need something like a per-render signal, if it is worth having.

## 7. Option 1, implemented and migrated

Status: uncommitted in the infusion-6 and ponder working trees, 2026-12-08. Since Infusion 6 has no external users, the
change favours consistency over compatibility: there is one input and one published element, and every use in both
trees is migrated.

Results:
- **`npm test`** passes 2788/2788. The baseline, with the source files at HEAD, passed 2775/2775. The difference is
  the new tests, less one assertion about `renderedContainer`, which is no longer a member.
- **`npm run test:server`**, **`test:browser-qunit`** (472 tests in Chrome) and **`test:browser`** (63 demo steps) all
  pass.
- **The social-wiki page test** (`packages/social-wiki/test/mypage-test.js`) passes.
- **eslint** is clean on every changed file.
- **Against the live ponder post**, with infusion-6's sources served from the working tree, the energy charts render
  through plain `{self}.view.container`, as they were first written.

### The model

- **`targetContainer`** is the element the view renders into, and the only input. It is supplied by the framework (an
  `@id` or `@if` element, an island, an element booting itself, or the `container` argument of a creator, forwarded by
  `fluid.upgradeFreeComponentArgs`) or by configuration (`view: {$component: {targetContainer: ...}}`). It defaults to
  unavailable. `renderView` patches into it.
- **`container`** is the element authors use. It is a free `$compute` of `fluid.publishedContainer(self,
  targetContainer, templateTree)`, defined once on `fluid.viewComponent`:
  - once the view has rendered, it is the rendered element;
  - for a view with no template (unavailable of the "config" variety), it is the target element at once;
  - whilst the template is pending, it is nothing.
- **A view that writes its markup other than through `renderView`** declares `container: "{self}.targetContainer"`.
  These are `fluid.markdownBlock`, which sets `innerHTML`, and `fluid.fullPageEditor`, whose `renderView` is an
  identity so that it doesn't obliterate the page.
- **`renderedContainer` is gone as a member**, leaving a view two: `targetContainer` and `container`. Its machinery
  survives as a cell held on the view's shadow, `fluid.renderedElementCell(viewShadow)`:
  - `fluid.bindContainer` relays the root vnode's element into it as the root is patched;
  - `fluid.publishedContainer` reads it with `.get()`, so it is tracked as a dynamic source of `container`;
  - after `fluid.disableRendering`, the relayed element persists, as it did for `renderedContainer`.
  The AI arena's "has this view rendered?" diagnosis asks `fluid.isViewRendered(viewShadow)`, which reads the same
  cell.
- **`fluid.renderedContainerFor(shadow)`** is renamed `fluid.containerFor(shadow)`, and reads `container`.
- **A `$for` list member** has no `targetContainer`, so its own `renderView` never runs. Its `container` becomes its
  root element once the list has rendered it.

### What moved

- Configuration writing a view's `container` now writes `targetContainer`:
  - `fluid.outputDocumentView` (browser and node), `fluid.globalDismissal`, `fluid.selfTemplateRootViewComponent`;
  - `fluid.edit`'s page editor and `fluid.fullPageEditor`'s four children;
  - static editing's AI bar, `extension/edit-in-infusion/js/bridge.js`;
  - social-wiki's edit panel, its AI bar and its resize bar;
  - tldraw's host potentia and resize bar, and the inspector's resize bar;
  - the tests which configure views.
  `fluid.tldraw.writeShapeConfig` deletes `targetContainer` from the host's material.
- Every `{self}.view.renderedContainer` and `.view.renderedContainer` path became `view.container` (31 uses):
  - infusion-6: `fluid-blockEditor.vue`, `fluid-staticEditor.vue`, `fluid-sourceView.vue`, `fluid-layerPicker.vue`,
    `fluid-resizeBar.vue`, `fluid-liveExample.vue`, `fluid-editor-menu.vue`, `fluid-codemirror.vue`, the social-wiki
    SFCs, `beautifulWend-comments-giscus.vue`, `fluid-demos-inspector.vue` and the round-trip test panel;
  - ponder: `ponder-codeBox.vue` and wend's `stabilization` and `vizreactive` shortcodes.
  The energy charts are back to their committed text.
- `packages/social-wiki/pages/mypage-hydrated.html` is regenerated by `hydrateForGraffiti.js`. Its diff is only this
  migration.
- The PTF special case for a framework-injected `container` record is gone, since none is injected.
- Docs (ponder):
  - `fluid-view.md` describes `targetContainer` and `container` as above, drops `renderedContainer`, and moves the
    codemirror example to `{self}.view.container`;
  - `fluid-integration-language.md` names `targetContainer` as where a creator forwards its `container`;
  - `fluid-ptf.md` and the fluid-zip check already told authors to use `{self}.view.container`. That advice is now
    correct.

### Tests added (`tests/framework-tests/core/js/FluidViewTests.js`)

- **Island hydration, both routes.** An island whose effect draws into an empty template element through
  `{self}.view.container` keeps its drawing when booted over markup from a static build, whilst a stale child left by
  the build is removed. One test boots it within verbatim content, the other through the document's self-boot. Both
  fail against HEAD.
- **A view with no template** publishes the element it was given as its container.
- **A view whose template is pending** publishes its container only once rendered.
- The FLUID-7019 test now also checks `targetContainer` and `fluid.containerFor`.

### Remaining

- **Ponder's working tree now needs this Infusion.** `ponder-codeBox.vue`, the two shortcodes and the docs now assume
  the new model, and the energy charts depend on it again. ponder should be pushed only once an Infusion release and
  a wend release carrying it are in its `package.json`. A local build already uses the checkout, through
  `moduleOverrides.json5`.
- **Re-renders.** An effect that needs content patched after the element first rendered, like the
  `requestAnimationFrame` in `fluid.blockEditor.bind`, is still not served by any signal.
- **The social-wiki page test** logs "pending I/O" messages and a 404 as it runs. It hasn't been checked whether these
  also appear at HEAD.
