# Lenses and the lossy complement - keeping what the markdown cannot hold

Status: analysis and prototype, 2026-12-10. Found while editing a social.wiki MyPage in place - see
[../social.wiki/workplan.md](../social.wiki/workplan.md). See also [options-for-structural-lenses.md](options-for-structural-lenses.md)
on Infusion's own `$lens`.

## 1. Summary

The block editor keeps a block of the page and its markdown in step. A block typed into is committed as it is typed:
its DOM is read back to markdown, written to the source, and the source rendered afresh. Rendering afresh rewrote the
very block being typed into whenever the markdown could not hold all that the DOM did. The commonest case is a space
just typed at the end of a paragraph. The text node was rewritten, the space was lost, and the browser dropped the
caret to the start of the block. What was typed next landed there, e.g. "then vii) When you are happy with the results,".

In the vocabulary of bidirectional transformations, the DOM is a source, its markdown a view, and what the view does not
hold is the source's *complement*. We had no `put`, only a `create`: the view was rendered without regard to the source
it was rendered over, so the complement was discarded. Writing back an unchanged view must change nothing - the
**GetPut** law - and that law failed whenever reading the view was lossy.

The prototype restores GetPut up to an equivalence, as a *quotient lens* does. A parent element may carry a
*canonizer*. A child node equivalent under it to what the rendering would write is kept as it stands, rather than
patched, and adopted as the rendering's own. The block editor gives its container the markdown serializer's existing
canonical form as the canonizer. Every test passes, including new regression tests at the framework and page levels.

## 2. The geometry - who writes what

The failure was not a race. It happened in one synchronous step, within the page's frame, and reproduced in the test
harness with no Edit lens around the page and Graffiti held locally.

```
┌─ top window: social.wiki kernel ─────────────────────────────────────────────┐
│  URL: #/e?draft=<whole page>&draftSeq=N/<site>                               │
│  ┌─ Edit lens frame ───────────────────────────────────────────────────────┐ │
│  │  editorHtml (the draft)          Publish → Graffiti (only here)         │ │
│  │  ┌─ preview frame: the page (Infusion) ──────────────────────────────┐  │ │
│  │  │  ① block editor (contenteditable DOM)                             │  │ │
│  │  │  ② hosts: card.content.body / the column's material                │  │ │
│  │  │  ③ Infusion's rendering: source → markdown-it → vTree → patch      │  │ │
│  │  │  ④ swPage materials (<script> text) → rebuild() → page text       │  │ │
│  │  │  ⑤ the Edit source panel (CodeMirror), showing the page text       │  │ │
│  │  │  ⑥ Graffiti referents: profile, trust, guestbook, and queries      │  │ │
│  │  └───────────────────────────────────────────────────────────────────┘  │ │
│  └─────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Within the frame, synchronously.** 300ms after typing stops, `fluid.blockEditor.commitLive` serialises the block,
  `setSource` announces the source, its host writes it, and `editSource` → `editedHtml` → `vTree` → `renderView` patches
  the container. This is where the caret was lost.
- **The page to the lens, one way.** `sendLiveSource` (debounced 800ms) writes the materials into the document,
  rebuilds its text and emits `sw-infusion-live-source`. The lens takes it as `editorHtml` and, 500ms later, writes it to
  the top-level URL as `draft` with a fresh `draftSeq`. Its echo through `querychange` is recognised by `draftSeq` and
  ignored, and text from the page is never rendered back into the preview. Nothing returns into the frame.
- **Graffiti.** A card's body and the layout reach Graffiti only when the lens publishes. The profile, trust and the
  guestbook are written through `sw.graffiti.referents` - shown at once, posted once idle - see
  [optimistic-concurrency-for-graffiti.md](optimistic-concurrency-for-graffiti.md). Query results re-render their own
  widgets, never a card's body.

## 3. The theory

- **Lenses** (Foster, Greenwald, Moore, Pierce, Schmitt, 2007): `get: S → V` and `put: V × S → S`, well-behaved when
  **PutGet** `get(put(v, s)) = v` and **GetPut** `put(get(s), s) = s` hold. `put` is given the old source so that what
  the view does not hold - the complement - may be restored from it. The idea is Bancilhon and Spyratos's *constant
  complement* (1981), for view update in databases.
- **Quotient lenses** (Foster, Pilkiewicz, Pierce, ICFP 2008): the laws hold only up to equivalences the programmer
  specifies, implemented by *canonizers* applied at the lens's edges. The motivating case is exactly ours - inessential
  whitespace which does not survive a round trip.
- **Symmetric lenses** (Hofmann, Pierce, Wagner, POPL 2011): neither side holds all the information, and the lens keeps
  the complement as state of its own, `putr: X × C → Y × C`.
- **Resourceful (dictionary) lenses** (Boomerang - Bohannon et al., POPL 2008), and **matching lenses** (Barbosa et al.,
  ICFP 2010): the source is divided into *chunks*, which `put` reuses, aligned by key. Alignment is the hard part -
  chunks reordered, or lacking a stable key, are mangled or lost.
- **Edit lenses** (Hofmann, Pierce, Wagner, POPL 2012; Wagner's dissertation, 2014): changes, rather than whole states,
  are carried across.

### 3.1 Our case, in these terms

| Lens notion | The block editor |
|---|---|
| source S | a block's DOM, as typed into |
| view V | its markdown, in the source |
| `get` | `fluid.markdownSerializer.block` |
| `put` | rendering the source, and patching it onto the container |
| complement | a space at a block's edge, non-breaking spaces, the source's wrapping, the caret and selection, nodes the browser made |
| chunks, by key | blocks, aligned by index and lines - as `fluid.blockEditor.apply` already aligns them |
| canonizer | `fluid.markdownSerializer.canonical` - attributes sorted, whitespace collapsed, the editor's own marks disregarded |
| an edit | a live commit: block *i* is now *m* |

Patching was a `create`, V → S: the rendering of the view was written over the DOM, and kept only what happened to be
equal - the patcher writes a text node only if its text differs. That is GetPut judged in the source's space, where a
lossy round trip is never equal. Judged in the view's space, the DOM typed into and the DOM rendered from its own
markdown are the same: GetPut says to keep it.

## 4. Approaches considered

| Approach | What it is | Outcome |
|---|---|---|
| Suppress the rendering after our own commit, by a `source` marker excluded by `renderView` and `bindBlocks` | Don't patch at all | Fails. The `vTree` is computed afresh regardless, and the bindings it holds - islands included - are attached only by patching. The SFC check of the MyPage test found a widget island bound to elements never placed. Nor may the marker be `"self"`, which also marks whatever the user does through the component's template (`fluid.domSources`). Suppressing upstream of the `vTree` would need computations, not only effects, to exclude a source |
| Don't commit what doesn't round-trip | `commitLive` skips a commit whose rendered text, whitespace collapsed, differs from what is typed | Works, but steps around the missing `put` - the source lags while a block ends in a space, and only the live commit is covered |
| **Patch up to an equivalence (quotient lens)** | A node equivalent under its parent's canonizer is kept, and adopted | **Prototyped - §5** |
| Render from a copy of the source, held back from live commits | Suppression upstream of the `vTree` | Writing the copy as a member provokes the first-write remerge (see [live-layer-remerging.md](live-layer-remerging.md)), and leaving a block must sync it |

## 5. The prototype

### 5.1 Framework - `src/framework/core/js/FluidView.js`

- `fluid.viewComponent` has a member `canonizer` - the global name of a function rendering a node canonically, or null.
  It is an argument of `renderView`, which resolves it and sets it on the container as `flCanonizer`, private to the
  patcher - so that withdrawing or changing it renders the view afresh.
- `fluid.placeChildNodes` reads `element.flCanonizer`. For each child node reused for a vnode, should
  `fluid.isKeptAsItStands(canonizer, node, vnode)` hold, the node is not patched but adopted, `fluid.adoptAsRendered`.
- `fluid.isKeptAsItStands` - the node is an element, the vnode binds nothing (`fluid.isInertVNode`), and the canonizer
  renders the node as it stands, and the vnode's markup made detached (`fluid.detachedNodeFromVNode`), alike.
- `fluid.isInertVNode` - no `elementSignal`, island, fragment slot, template slot, interpolated text or bound attribute,
  anywhere beneath. Only then does leaving it unpatched lose nothing but the writing of its markup.
- `fluid.adoptAsRendered` - the kept node and all within it are marked `flOwned`, and its elements `flPatched`, since by
  the equivalence they *are* the rendering. A later patch reuses them, and `fluid.blockEditor.sweepUnrendered`, which
  removes nodes the rendering did not make, leaves them alone. Without this, a word made bold was kept and then swept
  away - the block editor scenario's step 2 found the paragraph reduced to "To ".

### 5.2 The canonizer - `src/components/staticEditing/js/fluid-markdownSerializer.js`

`fluid.markdownSerializer.canonical` already collapsed whitespace and disregarded the editor's own attributes. It now also
trims whitespace at the inner edges of a block element, which markdown cannot hold. The same canonizer serves
`roundTrips`, which decides whether a block is edited in place - so a paragraph ending in a space just typed stays
editable.

### 5.3 The block editor - `src/components/staticEditing/sfc/fluid-blockEditor.vue`

`fluid.blockEditor` contributes to its view's record, as `fluid.withEditing` contributes its `template`:

```js
view: {
    $component: {
        canonizer: "$compute:fluid.blockEditor.canonizer({$parent}.blockEditing)"
    }
}
```

`fluid.blockEditor.canonizer` gives `"fluid.markdownSerializer.canonical"` whilst blocks are edited in place, and null
otherwise - so that ceasing to edit renders the blocks to exactly what their source renders. `commitLive` is as it was: every pause commits. The `renderedText` guard of §4 is gone.

### 5.4 Tests

- **Framework:** "Nodes equivalent under their parent's canonizer are kept as they stand", in
  `tests/framework-tests/core/js/FluidViewTests.js` - a block ending in a typed space keeps its element, its text node
  and the space; a differing block is patched; an element made outside the rendering is kept and adopted; without a
  canonizer, the block is patched as before. The canonizer is declared on the view, and withdrawn by writing the member.
  4 of its 8 assertions fail against the former `FluidView.js`.
- **Page:** "A pause in typing after a space keeps the space, and the caret where the typing left it", in
  `packages/social-wiki/test/mypage-test.js`, typed with the real keyboard. It fails with the canonizer unset.
- **Regression:** node QUnit 2788/2788, browser QUnit 472/472, the MyPage test, and all 17 of the extension's scenarios.

## 6. Open questions

- **One canonizer for two judgements.** `roundTrips`, which decides whether a block is editable, compares by
  `canonicalChildren`, built on the same `canonical` - so the two cannot drift apart today. Passing it the view's
  declared canonizer would make that explicit.
- **Depth.** Only the children of the element bearing the canonizer are judged - a block, not a run of text within it.
  Blocks are the chunks of §3, which suits markdown; a canonizer at every level would need a canonical form at each.
- **Bindings beneath.** A vnode binding anything, e.g. an island within a paragraph such as the MyPage name widget in
  its header, is always patched. A canonizer might ignore islands' interiors, and the patch might bind the vnode's
  elements to the nodes kept, but neither is needed yet.
- **What becomes redundant.** `fluid.blockEditor.restoreFocus`'s restoring of the caret by offset, after a live commit,
  now finds the caret where it was. It still serves a block rendered afresh for other reasons, e.g. one whose markdown
  does change it on rendering, so it is kept.
- **Edits rather than states.** A live commit could be carried as an edit, block *i* is now *m*, as edit lenses would
  have it, sparing the segmentation and rendering of the whole source on each pause. The equivalence makes this a matter
  of cost, not correctness.
- **Elsewhere.** Infusion's `$lens` has `forward` and `backward` arcs. `backward` receives the value written as `{0}`,
  but its other arguments may already name the source, as `hortis.urlMappedFilter.encode` names `{hashManager}.hash` -
  so a `put` can be written today, without new machinery. What `$lens` lacks is the quotient - see §7.

## 7. Toward a framework feature

Status: scoped, 2026-12-11, and deferred until a second use case arrives - see §7.7. Should the quotient of §5 become a
feature of `$lens`?

### 7.1 Rendering is already a `put`

The obstacle expected was that rendering is imperative, and so hard to express as a lens. It is not the obstacle. The
patcher is already a `put` in form: `fluid.patchChildren(vnode, element)` is given the new view and the old DOM, and
`fluid.assignChildNodes` aligns the old DOM's children with the vnodes by key, else by position, and reuses them. That
is the resourceful lens of Boomerang (§3) almost exactly - the source divided into chunks, aligned by key, reused by
`put`. What it lacked was the quotient - a node was kept only when its text was strictly equal - and §5 supplied it at
the one point where chunks are aligned, `fluid.placeChildNodes`. The lens structure is already within the imperative code.

### 7.2 What does obstruct a `$lens`

- **The DOM is not a value in a cell.** `$lens` joins two sites, each holding a value. Most of the DOM's complement is
  node identity rather than value - the caret, focus, selection, nodes the browser made. A lens over values cannot
  carry it however it is written; only a `put` which reuses nodes keeps it.
- **The equivalence is judged per chunk, the graph sees a whole.** Cutting the update off higher up failed (§4): the
  `vTree` is one value for the whole tree, and its bindings are attached only by patching. A cell-level quotient would
  judge a whole `vTree` equivalent or not, where the editor needs a judgement per block, the others still patched.
- **The way back is driven by events, not by writes to a site.** DOM → markdown runs through `commitLive` → `setSource`
  → the host's write. As a `$lens` backward arc, the container's DOM would need to become a writable site.

### 7.3 Three routes

| Route | What | Cost | Verdict |
|---|---|---|---|
| **A. A quotient on `$lens`** | `$lens` accepts `equiv`. A value written through it is held whilst its source's rendering stays equivalent | Small - `fluid.expandLensRecord`, `fluid.putThroughLens` | Do now - §7.4 |
| **B. A declared quotient for the patcher** | The view declares its canonizer and its reading-back together, judged at chunk boundaries at any depth | Moderate - FluidView.js, the block editor | Do when the canonizer next needs another depth, or a second editor - §7.5 |
| **C. A lens between DOM and source** | The block editor's commit loop declared as a lens - forward the rendering, backward the serializer, chunks by block | Large - the DOM as a site, edit lenses, backward arcs as edges (see [options-for-structural-lenses.md](options-for-structural-lenses.md)) | Defer until a second in-place editor exists |

B does not make the DOM a site, and is not a `$lens`. Only half of a lens moves into the framework - the `put`, with its
quotient. The canonizer is plain data on the view, read as it patches, so the graph need know nothing of the DOM. The
`get`, reading the DOM back to its source, stays the editor's own, driven by its events: no backward arc is added. What B
adds is that the `get` is *declared* beside the canonizer, so that the GetPut law - `canonizer(render(read(node))) ===
canonizer(node)` - is stated in one place and may be checked, rather than holding because two pieces of code happen to
call the same function. Making the `get` a backward arc proper is route C.

### 7.4 Sketch of A - `$lens` with `equiv`

The quotient half already exists for values: a cell may be constructed with `equiv` (`fluid.cell`, FluidSignals.js), as
may a `$compute` record (`fluid.expandComputeRecord`, FluidIL.js). The same bug in miniature is an input bound through a
parse and a format: `"1.50"` typed is parsed to `1.5`, which formats back as `"1.5"` and is rewritten into the input, as
is a trailing `"."` eaten. `fluid.applyAttr` guards only against writes which change nothing.

The declaration:

```js
price: {$lens: {
    source: "{order}.price",
    forward: "fluid.tests.formatPrice({0})",
    backward: "fluid.tests.parsePrice({0})",
    // The written value is held whilst the source's rendering is equivalent to it - PutGet up to the equivalence
    equiv: "fluid.tests.samePrice"
}}
```

`fluid.cell.equiv` alone does not suffice: it keeps the value the cell *held*, which is the lens's value before the
write. The lens must instead come to hold the value *written*. So the lens's computation prefers a held write while its
fresh rendering is equivalent:

```js
// In fluid.expandLensRecord
const equiv = record.equiv === undefined ? null : fluid.resolveEquiv(record.equiv, shadow, [...lensSegs, "equiv"]);
const dispatch = fluid.makeFuncDispatcher(func);
const togo = fluid.cell(undefined, equiv ? {name, equiv} : {name}).computed(function (...args) {
    const fresh = dispatch(...args);
    const written = togo.written;
    let result = fresh;
    if (written !== undefined && equiv && !fluid.isUnavailable(fresh) && equiv(written, fresh)) {
        // GetPut up to the equivalence - what was written is kept, with whatever its source cannot hold
        result = written;
    } else {
        // The source has moved on to something not equivalent - the write is spent
        togo.written = undefined;
    }
    return result;
}, fluid.flattenedArgCells(resolvedArgs, name));
togo.written = undefined;
```

```js
// In fluid.putThroughLens, before the write to the source
if (lens.equiv) {
    lens.written = updated;
}
```

- `fluid.resolveEquiv` factors out the resolution `fluid.expandComputeRecord` already does for `$compute`'s `equiv`.
- The lens's value changes from the old value to the written one, and so notifies - correctly, since PutGet now holds up
  to the equivalence. A binding of an input's `value` to it then writes what the input already shows, which
  `fluid.applyAttr`'s guard skips, keeping the caret.
- A write the source refuses, or rewrites to something inequivalent, is spent: the source wins, as now.
- `writer.lastWrite` already records the value written; `fluid.cell.explain` would report the lens as kept by `equiv`.
- Tests: in FluidILTests, a lens whose format and parse do not round-trip - a write held; a write rewritten upstream to
  something inequivalent not held; a write through a path beneath the lens; no `equiv`, behaviour as today.

### 7.5 Sketch of B - a declared quotient for the patcher

The view declares the pair as one record, in place of §5's bare `canonizer`:

```js
// fluid.viewComponent
// The equivalence up to which this view's rendering holds, should it be edited in place - `canonizer`, the global
// name of a function rendering a node canonically as a String, and `read`, optionally, of one reading a node back
// to its source. A chunk of the rendering - a child of the container, or of an element marked as a chunk boundary -
// which is equivalent under the canonizer to what is rendered is kept as it stands. Null if every node is patched
quotient: null,
renderView: "$effect:fluid.renderView({self}, {self}.targetContainer, {self}.vTree, {self}.quotient)",
```

```js
// fluid.blockEditor contributes
view: {
    $component: {
        quotient: "$compute:fluid.blockEditor.quotient({$parent}.blockEditing)"
    }
}

fluid.blockEditor.quotient = on => on ? {
    canonizer: "fluid.markdownSerializer.canonical",
    read: "fluid.markdownSerializer.block"
} : null;
```

**Depth.** Today `flCanonizer` sits on the container, and only its children are judged. Instead the canonizer is
carried down the patch, and judged wherever a vnode is a chunk boundary - the container's children by default, and any
element marked in the template:

```html
<section fl-chunks>...</section>   <!-- each child of this section judged as a chunk -->
```

`fluid.placeChildNodes` then asks `element.flChunks || element === root`, rather than reading `element.flCanonizer`,
and the resolved canonizer is passed as an argument of `fluid.patchChildren` rather than set on an element. An editor
of runs within a block would mark the block, so that a word made bold is kept while a sibling run is patched.

**One judgement, declared once.** `fluid.markdownSerializer.roundTrips` is given the declared canonizer rather than
calling `canonicalChildren` itself - `fluid.blockEditor.apply` reads it from the view's `quotient`. Whether a block may
be edited in place and whether it is kept as it stands are then the same judgement by construction, closing the first
question of §6.

**The law, checked.** With `read` declared, a test helper - or a debug mode of the patcher, with logging on - checks
GetPut for each chunk kept:

```js
fluid.checkQuotient = function (quotient, node, render) {
    const canonizer = fluid.getGlobalValue(quotient.canonizer);
    const read = fluid.getGlobalValue(quotient.read);
    return canonizer(render(read(node))) === canonizer(node);
};
```

reporting a chunk which fails as one whose canonizer is too coarse - one which would keep a node whose source renders
it differently, which is how content is silently lost.

**Other editors.** The CodeMirror source panel, or a contenteditable bound through `fluid.liveStateAttrs`, would declare
a pair of their own and get the same guarantee for their caret. None needs the DOM to be a site.

### 7.6 Estimates

Estimated from the sketches, in the house style - JSDoc on every function, braced `if`/`else` - and good to perhaps
half again either way, since nothing is built.

| | Core framework | Outside the core | Tests |
|---|---|---|---|
| **A** | ~40-60 lines, `FluidIL.js`: `fluid.resolveEquiv`, factored out of `fluid.expandComputeRecord` (~15, ~8 net); the lens's computation keeping the written value (~20); its `written` record in `fluid.putThroughLens` (~5); JSDoc and typedef (~8) | - | ~80-120 lines, FluidILTests |
| **B** | ~40-70 lines in `FluidView.js` beyond the prototype's ~80, all of which stay: the `quotient` record (~15, replacing ~8); the canonizer carried down the patch in place of `flCanonizer` (~10 changed); the chunk boundary marked at template parse and judged in `fluid.placeChildNodes` (~15-25); `fluid.checkQuotient` and its hook whilst logging (~20-25) | ~15-25 lines: `fluid.blockEditor.quotient`, `roundTrips` given the canonizer | ~60-100 lines, FluidViewTests |
| **Together** | ~80-130 lines | | ~150-220 lines |

A is the more self-contained. Its one risk is the lens's computation reading its own cell, `togo`; should the cell
layer object, the written value is held in a cell of its own, ~15 lines more.

### 7.7 Decision

Neither A nor B is built for now. The prototype of §5 stays as it is - the view's bare `canonizer`, judged at the
container's children - since it serves its one user, the block editor, fully. Each route waits for a second case:

- **A** - a value bound through a lens whose arcs do not round-trip, e.g. an input bound through a parse and a format,
  where what is typed is rewritten as it is typed.
- **B** - a second in-place editor, e.g. the CodeMirror source panel or a contenteditable bound through
  `fluid.liveStateAttrs`, or the block editor needing a canonizer below its blocks, e.g. at runs of text.
- **C** - not before B has a second user.

On either arrival, §7.4 or §7.5 is the starting point, and its tests listed there the first to write.

## 8. Sources

- J. N. Foster, A. Pilkiewicz, B. C. Pierce, [Quotient Lenses](https://repository.upenn.edu/cis_papers/390), ICFP 2008
- M. Hofmann, B. C. Pierce, D. Wagner, Symmetric Lenses, POPL 2011 - [slides](https://www.cs.ox.ac.uk/projects/tlcbx/ssbx/hofmann.pdf)
- A. Bohannon et al., [Boomerang: Resourceful Lenses for String Data](https://repository.upenn.edu/cis_reports/757), POPL 2008
- D. M. J. Barbosa et al., [Matching Lenses: Alignment and View Update](https://www.cis.upenn.edu/~bcpierce/papers/alignment.pdf), ICFP 2010
- D. Wagner, [Symmetric Edit Lenses: A New Foundation for Bidirectional Languages](https://www.cis.upenn.edu/~bcpierce/papers/wagner-thesis.pdf), PhD dissertation, 2014
- J. N. Foster, [Bidirectional Programming Languages](https://www.cs.tufts.edu/~nr/cs257/archive/nate-foster/jnfoster-dissertation.pdf), PhD dissertation, 2009
