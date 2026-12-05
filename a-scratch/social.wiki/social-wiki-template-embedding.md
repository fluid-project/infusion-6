# Where a social.wiki page's layout lives - the page's own source text

Status: options, 2026-12-04, awaiting a decision. Arises from phase 5 (model (b)) of the social.wiki proof of concept -
see [workplan.md](workplan.md) §14 - and the proposal of an outer template: a header and
two columns, populated with widgets (Top Friends, Message Me, Trust, Mixtapes, Guestbook, …) and free markdown in
Infusion's blocks, widgets dragged in from a palette as canned PTF or moved in the source view, the columns' split set
by a `fluid.resizeBar` while editing and held as a CSS rule otherwise. See also
[initial-social-wiki-compatibility.md](../reports/initial-social-wiki-compatibility.md).

## 1. Why a page can't read its own source text

A social.wiki site viewed in the browser never has a URL of its own:
1. the View lens finds the site's newest "Publish site" object in Graffiti, and fetches its `document` media - the HTML,
   as one string;
2. the kernel hands that string to an `<sw-transclude>`, which sets it as the `srcdoc` of a sandboxed iframe
   (`kernel/src/transclude/frame.ts`);
3. inside that frame, the page's address is `about:srcdoc`.

From inside the page, none of the usual routes reaches the text:
- **fetching its own address** - `about:srcdoc` cannot be fetched;
- **reading the iframe's `srcdoc` attribute** - the attribute belongs to the parent frame, and the sandbox gives the page
  an opaque origin, so it cannot reach its parent;
- **`document.documentElement.outerHTML`** - this serialises the live DOM, not the source text. By the time any code can
  call it, scripts have run and changed the document: the kernel's autosizing and its resizer `<div>`; the elements
  Infusion renders and the scripts it injects; Vue mounting, on a Vue page. Serialising also normalises the markup -
  quoting, entities, whitespace.

Social.wiki itself has the same limit. When a page is opened directly at the top level, the kernel serialises the live
DOM to make the `srcdoc` (`kernel/src/bridges/resolution/document.ts`) - the cause of the double boot met in phase 0
(workplan §5.1). The Edit link gets the text only because the browser frame, outside the page, still holds the `srcdoc`
the View lens produced (`editRoute`, `lenses/src/browser/main.ts`).

## 2. The options

### 2.1 The layout as a Graffiti object - data, not markup

- The owner holds one object, e.g. `{"page layout": {header, left, right, split}, describes: owner, time}`. `left` and
  `right` are column markdown, holding widget islands, e.g.
  `<div fluid-layers="sw.widget.trust" fluid-id="trust-1"></div>`, and free markdown blocks.
- It is edited as the profile is: a `replace` referent, shown at once and committed once idle. Each column is a block
  editor, with the palette, drag and drop, and the source view, as the bio has now. The split is a number, written when
  the resize bar is released.
- **For:** it reuses all of phases 1-4, with no publishing and no need for the source text. The HTML becomes a generic
  shell which any owner could run unchanged, with only the owner's DID to change.
- **Against:** the layout is not part of the site's HTML, so the History lens doesn't version it, and Duplicate copies
  the shell but not the layout; a Vue copy of the page ignores the object; it is a new kind of object, which only this
  page reads; phase 5 becomes largely about data rather than the page's source.

### 2.2 The layout in the HTML, the page fetching its own published version

- The layout is written into the page, e.g. as a `<script type="text/markdown">` per column, and a CSS rule for the
  split.
- To edit, the page finds its own newest "Publish site" object and fetches its `document` media - the true source text,
  as the View lens fetches it. It rewrites the layout regions within that text, applies the changes in place, and hands
  the whole text to the Edit lens to publish.
- **For:** the layout belongs to the page - versioned by History, copied by Duplicate - and the text is the real source,
  not a serialisation.
- **Against:** every change of layout is a new site version, published with the guard's prompt, and each new version
  asks afresh for permission to write (workplan §5.8); the page must know its own site name and owner to find its
  version - whether `window.route` tells it is unchecked; the test harness has no published version to fetch, and would
  need a stand-in.

### 2.3 The layout in the HTML, the page serialising itself at startup

- As social.wiki's top-level mode does: the first script captures `document.documentElement.outerHTML` at
  `DOMContentLoaded`, before Infusion or Vue render, and the page edits that text and hands it to the Edit lens.
- **For:** simplest, and it works in the harness.
- **Against:** it reverses the decision never to read the source back from the live page (workplan §5.9); whatever the
  kernel or earlier scripts have changed by then is published; normalisation makes noisy diffs; and pages republished so
  may drift from what their author wrote - see §3.

### 2.4 Ask social.wiki's browser frame for the text

- The page asks the browser frame for its `srcdoc` through an `sw-` event, and receives the true text.
- **For:** the cleanest way to the real text.
- **Against:** it needs a change to socialwiki, which model (b) was chosen to avoid - it belongs with model (a).

### Recommendation as first made

2.1 as the start: the layout, palette, widgets and resize bar now, with only the machinery that already exists, keeping
the layout clear of the question of the HTML. Should the layout later belong to the page's HTML, the same column
markdown can move into it under 2.2, with no change to the widgets. 2.3 was then raised as attractive, which §3
examines.

## 3. Option 2.3 - normalisation and accumulation

"Drift from what the author wrote" overstated a gradual effect: normalisation does most of its work on the first round
trip. The gradual risk lies in the timing of the capture.

### 3.1 Normalisation happens mostly once

Serialising a parsed document is close to a fixed point: parse the output, serialise it again, and the same text
results. So the first publication through 2.3 rewrites the author's markup once, and later round trips leave it alone.
Among the changes:
- `required` becomes `required=""`, `<br/>` becomes `<br>`, unquoted attribute values are quoted, entities such as
  `&nbsp;` become the literal character, and `<!DOCTYPE html>` changes case;
- elements the parser implies are inserted: `<tbody>`, and `<html>`, `<head>` and `<body>` where the author left them
  out;
- markup the parser restructures is rewritten - a `<div>` within a `<p>`, or stray content in a table, is moved, which
  changes the author's structure;
- whitespace around `<head>` and `<body>` is moved.

The text of scripts and of `<style>`, comments, the order of attributes, and the content of `<template>` - and so every
`<fluid-sfc>` block - come through verbatim. For a page such as the port, the one-time change would be small and mostly
cosmetic, but the first published diff would show changes the author never made.

### 3.2 Accumulation is the gradual risk

If anything has changed the DOM before the capture, the change is published. When the new version boots, the same code
changes it again, and the next capture takes in both - so injected elements, attributes or styles could pile up with
each republication. Whether this happens depends on what runs before the capture:
- the kernel's `init.js` runs first, and its synchronous work in the frame may already have touched the document;
- module scripts, e.g. a Vue page's `createApp(...).mount`, run *before* `DOMContentLoaded`, so a Vue page would be
  captured after it has mounted;
- Infusion boots on `DOMContentLoaded`, so a capture listener registered earlier, by the first script in the head, runs
  before it.

For the port, capturing at `DOMContentLoaded` from a listener registered first should precede Infusion's rendering.
What the kernel has done by then is the open question, and it can be measured rather than argued.

### 3.3 Making 2.3 safe

1. Capture from a `DOMContentLoaded` listener registered by the first script in the head.
2. Test for a fixed point: in the harness, under the kernel, capture the page, boot the captured text, capture again,
   and check that the two texts are identical - which shows that nothing accumulates. Separately, diff the first
   capture against the source file, to see exactly what normalisation changes once.
3. Strip anything the test shows the kernel injecting, as wend strips `data-fluid-hydrated`.

If the test passes, 2.3 is sound, at the cost of one cosmetic normalisation on its first publication. Proposed next
step: run this measurement before building the layout on 2.3.

## 4. Decided: the page rebuilds itself from its materials

(2026-12-04.) The options of §2 set up a false dichotomy. Following wend's model - a running page is self-sufficient,
and carries a trace of the raw materials it is built from - the page's text is *regenerated* from its materials, and the
rendered DOM is never serialised. This is the Webstrates idiom of the live document as its own model, kept as far as
the materials allow.

**Materials** are elements whose text the browser keeps verbatim, and which nothing renders into:
- the text of a `<script>` - including traces of `type="text/markdown"`, e.g. each column's markdown, and the split
  between the columns - is kept exactly as written; neither the kernel nor Infusion touches it;
- the content of a `<fluid-sfc>`'s `<template>` is inert. Reading it is a serialisation, but of markup in which nothing
  has run - as Infusion already reads it for `fluid.loadSFCText`;
- the rendered region is not a material: it is a mount point, `<div fluid-layers="sw.myPage">`, written out bare, and
  never read back.

**The page holds its own build.** Wend's page points back to its source in a repository, regenerated by an external
build. A social.wiki page has no repository: the document is its own repository, and holds its own build. An inline
generator script holds the document's fixed shell - the doctype, the head, `init.js`, the libraries - and at startup
records its own text through `document.currentScript.textContent`. A new version is the shell filled with each
material's current text, and the generator's own. An edit changes a material, e.g. a column's markdown; the whole
document is rebuilt as text and handed to the Edit lens to publish - no capture of the DOM, no traces of the kernel, and
no normalisation outside the SFCs' templates.

**Hand edits** made without respect for the document's structure are not meant to survive: the shell is fixed by the
generator, and an edit outside the materials is lost when the page next rebuilds itself. Edits to the materials'
text, e.g. through the Edit lens's own source editor, survive, since the rebuild reads the materials.

**Obstacles met so far, in practice:**
1. The block editor announced its edits on the document, so that several on one page - the bio and the two columns -
   could not be told apart. Fixed in Infusion: each is announced from its own container, bubbling to the document, so
   that the extension, listening there, is unaffected (`fluid.blockEditor.announce`).
2. Block editors could not nest - the bio's sits within a column's, which would take typing in the bio as its own.
   Fixed in Infusion: a container is marked `data-fluid-block-container`, and acts only on events from within its own
   blocks (`fluid.blockEditor.ownsEvent`).

## 5. The first increment, and what it met in practice

`a-scratch/social.wiki/poc/mypage.html`, tested by `node/mypage-test.js` - since moved to `packages/social-wiki` (workplan §16). Derived from `profile.html`, which
is kept, with its smoke test, as it was.

**What it does.** The generator, the first script in the head (`window.swPage`), notes what was parsed at
`DOMContentLoaded`, before Infusion renders anything. The page's header and two columns are markdown, held in
`<script type="text/markdown">` materials (`sw-header`, `sw-left`, `sw-right`); the split between the columns is a CSS
rule, the material `<style id="sw-split">`, which alone applies it outside editing. The page reads the materials as it
boots, renders each through a markdown pipeline passing raw markup, with each widget an island, and writes each back
into its element as it is edited. The widgets - About me (with the bio, edited in place as before), Name, Message me,
Trust, Top friends, Mixtapes and Guestbook - are layers of their own, placed as islands. Editing the page, by its owner,
makes each column a block editor, shows a palette from which a widget is dragged into a column as a canned PTF
document, and puts a `fluid.resizeBar` between the columns, whose split is written into the rule when released.
Publish rebuilds the page's text from its materials and hands it to the Edit lens as its draft.

**Checked:** the layout built from the materials; the text rebuilt holding neither what was rendered nor the kernel's
traces; the text rebuilt booting, rendering the same layout, and rebuilding itself unchanged - a fixed point; a widget
dragged from the palette rendered in its column and written into its material in the document; the split written into
its rule; Publish handing the text to the Edit lens as the draft of the owner's MyPage, to return to the page once
published; and the text published booting with the widget and the split, applied by the rule alone.

**Obstacles met**, beyond §4's two:
3. **The kernel rewrites the page in every frame.** It replaces `<script src="https://social.wiki/init.js">` with an inline
   copy of its runtime, keeping the element's other attributes (`transclude/frame.ts`), and appends an import map of
   `blob:` URLs (`browser-imports.ts`). Both were in what was parsed, and would have been published. The generator now
   knows the kernel's traces: the page marks its kernel's script `data-sw-kernel`, which the swap keeps, and writes it
   back by the URL every page names it by - the kernel's own normalisation as it serialises a page; an import map whose
   every entry is a `blob:` URL is passed over, as is an icon the kernel promotes (`data-sw-promoted-icon`). The harness
   names its test kernel in the page, and the text rebuilt names `https://social.wiki/init.js`, which the test serves
   from the test kernel.
4. **Script text has its own syntax.** Here *the generator* is the page's own build - the first inline `<script>` of its
   head, defining `window.swPage`, which notes what was parsed and writes the document's text out again - and *the
   parser* is the browser's HTML parser, the standard algorithm turning the text into the DOM. Inside a `<script>`, the
   parser knows nothing of JavaScript: it looks only for the text `</script`, and the element ends at its first
   occurrence, even within a JavaScript string. The generator first held `"</script>"` in a string, so that the parser
   ended its element there, ran what came before, which failed to parse, and `swPage` was never defined. Such text is
   now written in two parts, `"<" + "/script>"`. `"<!--"` is a like hazard: it puts the parser into an escaped state, in
   which a later `<script` may stop the true closing tag from being recognised - it too is written in two parts. A
   material's markdown, held within `<script type="text/markdown">`, meets the same rule: were the owner to type
   `</script`, the element would end early - so it is written as `<\/script`, and read back as `</script`.
5. **The parser moves elements.** HTML defines which elements may stand in `<head>` - `meta`, `title`, `script`,
   `style`, `link` and a few others. On meeting any other in the head, the parser closes the head and begins the body,
   whatever the text says. The page lists Infusion's own elements - `<fluid-module>`, `<fluid-import>`, `<fluid-sfc>` -
   among the head's scripts; they are not head elements, so at the first `<fluid-module>` the head ends, and it and
   everything after it, Infusion's remaining scripts and the SFC among them, are parsed into the body. The page works
   alike either way, since the scripts still run in order; but the generator rebuilds from what was parsed, so the first
   text rebuilt places them in the body, not where the author wrote them. This happens once: the text rebuilt parses to
   the same structure, and rebuilds to the same text - the fixed point the test checks. Should it matter, the source
   could be written with these elements in the body from the first.
6. **A write to a path within a member did not reach it.** `page.materials[name] = text` left the member unchanged; the
   materials are written whole (`sw.profilePage.setMaterial`), as the profile is. Diagnosed as a general fault in
   Infusion: material which is not mat-forming is handed out bare rather than as a proxy, so that a write within it
   mutates it in place, notifying nothing, and altering the layer's very definition. Resolved: the material of a layer's
   definition is now frozen as it is defined, so that such a write throws - see
   [nested-writes-to-plain-material.md](../reports/nested-writes-to-plain-material.md).
7. **A view takes the place of the element it is rendered into**, so that a class on that element - e.g. one stretching
   the resize bar - is lost. A component is styled by the classes its own template gives it.
8. **A widget's id is unique within its column only**, as the block editor allocates it (`trust-1` in each column),
   which is sufficient, since each column's widgets are members of its own component.
9. **The page's own address.** A site does not know its own name or address (DOCUMENT_AUTHORING.md), but a copy of
   MyPage is its owner's site named `mypage`, by the convention by which every copy composes its friends' addresses; so
   the page composes its own from its owner's handle, and navigates to
   `#/e?draft=…&redirect_route=#/v?/mypage…`, as the authoring guide gives an Edit address.

**Since added** (the test now has 25 checks):
- **A source view of the layout's markdown**, in the editing toolbar, with a tab for each material - the header, the left
  column and the right column. It follows the block in hand: a block focused in a column shows that column's markdown,
  its lines brought into view, through the block editor's focus event, now announced from its own container. A widget is
  moved there as any markup is, and an image dropped there is posted as media, as into the bio's source.
- **Free markdown between widgets**, added in the source, renders as editable blocks, and text typed into them in place
  is written into the column's material, and shown in the source.
- **Widgets survive their column being written again.** Each widget's component is a member of its column's, named by
  its `fluid-id`, which a move keeps - so that even a widget moved keeps its component, and nothing a widget holds, e.g.
  an edit in progress in the bio, is lost as its column is rewritten. Its *element* need not survive: the view patches
  the column's elements in place, by position, so that an element's `fluid-id` attribute may come to name another
  widget's content - the element is not the measure of a widget's identity.

**Since added, 2026-12-05:**
- **The definition binds to nothing outside it** (AGENTS.md, "Layer definitions"). `materials` was `swPage.readMaterials()`,
  a call made as the layer was defined. It is now literal definition material, `{header: "", left: "", right: "",
  loaded: false}`, read from the document once the page is made, by a `$bindable` bound once
  (`sw.profilePage.loadMaterials`), and - being definition material, so mat-forming
  (../reports/nested-writes-to-plain-material.md §7-8) - one column is written within it, `page.materials[name] = text`.
  This needed a member once so marked to stay so when written whole, when its merged material is the cell of the live
  layer holding what was written (Infusion, `fluid.markDefinitionMaterial`). `...sw.graffiti.referents({…})` still
  breaks the rule, and is left as it is for now.
- **The page's SFC edited in place.** The source view offers a tab for each `<fluid-sfc>` the document carries. An edit
  there is held by layer (`sfcEdits`), and, once the editing has rested (a debounced `$effect`), written into the
  `<fluid-sfc>`'s `<template>` and given to `fluid.loadSFCText`, which redefines the layer in place: the page is not
  reloaded, and keeps its state - still edited, its layout as it was - and the page rebuilt holds the SFC as edited.
- **A source view's announcements carry its tag** (Infusion, `fluid.sourceView`): a host may name what the view shows,
  and each edit and drop carries the name as it stood when it was made - so that a host switching the view between
  texts acts on an edit as one of the text it was made in, not of what the view shows by the time the host acts.
- **A path into a method's argument was resolved once, for good** (Infusion, `fluid.fetchContextReference`). A `$method`
  argument such as `{0}.detail.text` was cached per component, by its text, with the argument's value captured as it was
  first resolved - so that every later invocation was given the first's value. This, not a deferral, is what wrote the
  right column's markdown into the page's SFC when the SFC was first edited. A reference into a local context is now
  never cached. Test: "A path into a method's argument is resolved afresh for each invocation", in FluidILTests.js.

**Since added, 2026-12-05, continued:**
- **"Edit live".** The page's own edit button is named so, to set it apart from social.wiki's Edit link, which opens
  the Edit lens on the page's source.
- **The referents written out.** The page's three referents in Graffiti - profile, Trust, guestbook - are written out as
  literal members, as `sw.graffiti.referents` would make them, rather than spliced from a call to it, so that the
  definition binds to nothing outside it. Checked: Trust given through its widget is shown at once and committed.
- **Cards - static content as widgets.** Much of what makes a copy of MyPage its owner's is text written into its HTML -
  Ana's status, location and mood, her "now playing" list (../reports/initial-social-wiki-compatibility.md §3). Rather
  than editing a template's text in place (workplan §14.6), which would need the template compiler to map an element
  back to its place in a template, such content is a widget of the owner's own: `sw.widget.card`, a title and a body of
  free markdown, dragged from the palette ("Card") into a column. Whilst the page is edited, its title is an input, and
  its body is edited in place by a block editor of its own, nested within its column's. What it holds is written into
  its element's `fluid-potentia`, in its column's markdown, as the column's block editor saves a widget which is left -
  so that it is held by the page's materials, and rebuilt with the page.
- **A widget left is saved whatever was focused within it** (Infusion, `fluid-blockEditor.vue`). Since block editors
  ignore events from one nested within them, the column did not hear focus leave the card's body - so did not save the
  card. Leaving a widget now saves it whether focus was within it or within an editor nested in it.

The test of the page now has 35 checks.

**Not yet done:** a check against the real kernel and Edit lens.
