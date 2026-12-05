# Workplan: an Infusion-rendered, inline-editable social.wiki profile page

Scope: the shortest-term roadmap of `directions.txt` - Infusion 6 in place of Vue 3 as the renderer of a simple
profile page (`social-wiki-page.html`), with an in-page "Edit" button which upgrades the presentation to a wend-style
editable view (rich text and source side by side, drag and drop of images), whose edits are written back to Graffiti.

Sources read: `directions.txt`, `Wend and iframes.md`, the UIST paper (§4, §4.1, §4.3), the profile page dump, the
socialwiki checkout (`kernel/src/init.ts`, `kernel/src/bridges`, `kernel/src/transclude`, `DOCUMENT_AUTHORING.md`,
`browser-imports.mts`, `@graffiti-garden/api`), ponder's `wend.md`, `fluid-view.md` and `fluid-signals.md`, wend's
README, the Edit in Infusion README and `src/components/staticEditing/`.

## 1. What the profile page is, and what "editing" it means

The page is one HTML document. A Vue app with a runtime-compiled `<template id="page-template">` reads six kinds of
Graffiti object, each from a channel keyed by the owner's DID:

| Data | Channel | Schema (value) | Written by |
|---|---|---|---|
| profile | `[owner]` | `name`, `profile picture` (media URL), `bio` (markdown), `describes`, `time` | owner, by `replaceOwnedObjects` (post new, delete old) |
| top connections | `[owner]` | `top connections: string[]`, `time` | owner, as above |
| mixtapes | `mixtapes:<owner>` | `title`, `audio` (media URL), `mixed on`, `time` | owner |
| guestbook | `[owner]` | `content`, `guestbook account`, `time` | any signed-in visitor |
| trust | `[owner]` | `activity: "Trust"`, `account`, `time` | any signed-in visitor |
| handle | - | `actorToHandle(owner)` | - |

The page has two kinds of thing that might be "edited", and they need telling apart, which the directions do not yet
do:

1. **The site's source**, i.e. the HTML document itself. It is edited through the Edit *lens* (an outer frame), and
   each edit is published as a new version that governance selects. Anyone may edit it.
2. **The data shown by the site**, i.e. the Graffiti objects above. These are edited by the page's own code, and only
   by the actor who owns them, since Graffiti data is per-actor.

Dragging an image into the profile and having it "written back to the graffiti store backing the view" is kind 2: a
`postMedia` and then a new profile object with a new `profile picture`. The wend analogue of "markdown source beside
its rendering" for kind 2 is the **bio**, which is markdown rendered by markdown-it. So the proof of concept is:

> The owner presses "Edit" in the page. The About-me card becomes editable in place. The bio is edited through
> Infusion's block editor, with its markdown source in a CodeMirror pane beside it, kept in step. The name is edited
> in place. An image dropped on the avatar, or into the bio, is posted as Graffiti media. "Save" writes a new profile
> object through the data guard.

This is wend's model with the source of truth swapped: a Graffiti object rather than a markdown file in git. It is
simpler than wend's in one respect. The rendered DOM is a pure function of the data, so no provenance record or
dehydration is needed to map the page back to its source. The source *is* the data.

Editing kind 1 (the HTML document, wend-style, beside its rendering) is a separate, later deliverable (§6, phase 5).

## 2. Recommended route into the social.wiki tree

**No kernel or lens changes are needed for the core POC.** A social.wiki site is just an HTML document which loads
`init.js`. Infusion can be loaded from a CDN, since `infusion-6` is on npm (6.7.22), so jsdelivr and unpkg serve it with
CORS. An Infusion profile page is therefore *publishable as an ordinary site version*, e.g. under a test name such as
`infusion-mypage-<random>`, by pasting it into the Edit lens. It then interoperates with the Vue version of the same
profile, since both read the same Graffiti objects. That is the paper's "plural versions interoperate" property, and
it is a good demonstration in itself.

Where the code lives, in order of preference:

1. **A new example directory** in the socialwiki checkout, e.g. `examples/infusion-profile/`, beside `wikify`. It holds
   the page (`index.html`) and its tests, served by the existing `vite preview` on :5173, and touches nothing else. It
   is easiest to offer upstream as a self-contained PR.
2. **Small, optional kernel touches**, each separable:
   - add `@graffiti-garden/wrapper-synchronize` to `browser-imports.mts`, so that a non-Vue page gets the same
     post/delete-aware discover streams that `wrapper-vue` uses internally (it creates a `GraffitiSynchronize` in
     `plugin.ts` but doesn't export it). Without this, the Infusion adapter has to poll and patch its own writes in
     optimistically (see §5.4).
   - Nothing else is needed for phases 1-4.
3. **Infusion-side code** that is generic, not social.wiki-specific: the Graffiti cell adapter, the markdown pipeline
   adapter and a "data host" for the block editor (§4). Once they stabilise, these belong in Infusion
   (`src/components/graffiti/` or a package beside wend), loaded from the CDN like the rest of Infusion.

## 3. Delivery and testing

- **Unit-level, no guard, no network:** a *top-level* page which loads `http://localhost:5173/init-test.js`. Built by
  `kernel/esbuild.config.mts` with `TEST_GRAFFITI=true`, it backs `window.Graffiti` with `GraffitiLocal`: in-browser,
  no login server, no guard pop-ups. This is how the kernel's own browser tests run (`kernel/test/fixtures/*.html`).
  Seed the store with a profile, guestbook entries and so on, then drive it with Playwright, as `kernel/test/browser`
  does. Assertions: the page renders like the Vue page; Edit, then typing into the bio, updates the source pane and
  the reverse; dropping a file onto the avatar calls `postMedia` and then `post` with the new URL; Save
  deletes the old profile object.
- **Side by side with the real thing:** `npm run dev` in socialwiki, then open the page through the browser at
  `http://localhost:5173/#/v?/<test-name>` against real Graffiti, signed in as a test identity. This exercises the
  data guard, the nested View lens frame and media.
- **Infusion under test:** load Infusion from the local checkout rather than the CDN while developing, via
  FluidBoot's `data-fluid-dev-mode` / `moduleOverrides.json5`, or a plain absolute `src`. Note the CORS requirement in
  §5.2.
- (Per standing instructions, `npm run dev` / `predev` scripts are to be read before they are run. `predev` runs the
  three workspace builds and `tsx build.mts --link`, all writing within the socialwiki checkout.)

## 4. Components to build

1. **`sw.graffiti` - Graffiti as cells.** A component wrapping `new window.Graffiti()`:
   - `session` - a cell fed from `sessionEvents` (`initialized`, `login`, `logout`), starting *pending*, as Vue's
     `undefined`;
   - `discover(channels, schema)` - an async generator which folds the `discover`/`continueDiscover` stream (with its
     tombstones) into an array of live objects, re-yielding on every change. Infusion's `$compute` takes an
     AsyncIterator directly (fluid-signals, "Asynchronous computations"), so
     `profiles: "$compute:sw.graffiti.discover({graffiti}, ...)"` is a live member;
   - `media(url, accept)` - a promise of a data URL, cached by URL, standing in for `<graffiti-get-media>`;
   - `handle(actor)` - a cached promise for `actorToHandle`;
   - `post`, `delete`, `postMedia`, `replaceOwned(previous, value, channels)` - methods, each writing the result back
     into the relevant discover cell at once, so the view doesn't wait for a poll.
2. **The profile page in Infusion.** `fluid.def` layers per card (`sw.profile.about`, `.friends`, `.mixtapes`,
   `.guestbook`, `.trust`) with `fluid.templateViewComponent` templates as strings or as inline `<template>`
   elements. The page must stay one file, so separate `.vue` SFC files are out (see §5.3). It is visually identical to
   the Vue page, and keeps its CSS verbatim.
3. **The Edit upgrade.** The Edit button adds editing layers to the About card at runtime, by the same mechanism as
   `fluid.editRoot`'s `$linkage` in `fluid-withEditing.js`. The "island filling" is an `$if`/layer swap, not a remount.
   The page's state (audio playing in the mixtape card, guestbook draft) survives, which is the point to show against
   Vue.
4. **`sw.markdown` - a markdown pipeline adapter.** The block editor and `fluid.withEditing` call a global pipeline
   (`window[renderer]`) with `make`, `browserLibs`, `renderSource`, `renderBody`, `segment` and `splitFrontMatter`, as
   wend's `js/markdown.js` provides. Write a social.wiki one over markdown-it 15 with the page's options (`html: false`,
   `linkify: true`, `breaks: true`), plus a rule rendering Graffiti media URLs (§5.6).
5. **`sw.editHost` - the data host, in place of the extension.** The block editor talks to the extension through
   document events: `fluid-block-edit-source`, `fluid-block-edit-drop`, `fluid-block-edit-files`, and the
   `window.fluidEditBridge` global. A small in-page component answers them. It holds the draft bio in a cell, fills
   drop slots by `postMedia`, and commits on Save by `replaceOwned`. Reuse `fluid-blockEditor.vue`,
   `fluid-sourceView.vue`, `fluid-withEditing.js` and `fluid-markdownSerializer.js`. Do *not* reuse
   `fluid-staticEditing.js`, whose 4,000 lines are mostly claims, GitHub and provenance.

## 5. Architectural obstacles not yet articulated

1. **A top-level page runs its scripts twice.** *(Corrected and resolved in phase 0.)* At top level, `init.js`
   serialises the *live* document at `DOMContentLoaded`, transcludes the copy, and empties the original. Every script
   after `init.js` has already run at top level by then. Infusion registers its boot listener on `document` and the
   kernel registers its listener on `window`. Since `DOMContentLoaded` reaches `document` before it bubbles to
   `window`, **Infusion boots the original completely before the kernel copies it**, whatever the order of
   registration. The copy then carries:
   - the SFC scripts Infusion injected, placed ahead of Infusion's own files, where they fail (`fluid is not defined`),
     and which Infusion in the frame then adopts as already run, leaving the layer undefined;
   - the markup Infusion rendered;
   - with FluidBoot.js, the `<script>`s it `document.write`s, which FluidBoot writes again in the frame.

   Resolution: Infusion now honours a global `fluidSuppressBoot` (FluidView-browser.js), which a page sets at top
   level only: `<script>if (window.top === window) {window.fluidSuppressBoot = true;}</script>`. A global isn't carried
   into the copy, as an attribute would be. Pages list Infusion's files directly rather than through FluidBoot, as a
   hydrated page does. This only arises for pages opened directly; sites delivered through the View lens are never at
   top level.
2. **Infusion's loader needs CORS from an opaque origin.** In a sandboxed `srcdoc` frame, fetches send
   `Origin: null`. Classic `<script src>` is fine. But FluidBoot's XHRs (module maps, overrides) and `fluid.fetch`
   of SFCs and `fluid-modules.json` need `Access-Control-Allow-Origin`. jsdelivr and unpkg send it. A local Infusion
   checkout served for development must too: vite preview does by default, but `http-server` and others may not.
   Bundling `dist/fluid.boot.min.js` as a single script avoids most of this.
3. **The single-file rule versus SFC files.** Social.wiki documents may have no companion files. The page's own layers
   can't be `.vue` files on its server; only Infusion's own SFCs, e.g. the block editor, can come from the CDN.
   Infusion has no public API to register an SFC from inline text. `fluid.readSFC(name).textSignal` plus
   `fluid.parseSFC` is the internal route. Either use plain `fluid.def` with string templates (recommended for the
   POC), or add a small `fluid.sfcFromText(layerName, text)` / `<fluid-sfc>` element to Infusion. The latter would
   make Infusion sites authorable within social.wiki's own conventions, and with the AI authoring prompt.
4. **`breaks: true` is at odds with the block editor's round trip.** The page renders single newlines as `<br>`.
   `fluid.markdownSerializer` assumes wend's pipeline and rewraps paragraphs (`wrapParagraph`), which would turn a
   user's line breaks into soft breaks and so change the rendering. Either the serialiser has to learn a "hard breaks"
   mode, or many bio paragraphs fail `roundTrips` and are editable only through the source pane. This must be settled
   before the side-by-side demo looks right.
5. **Every write passes through the data guard.** Each `post`, `delete` and `postMedia` from a site may pop a
   confirmation. Wend's live claims, where each keystroke updates a held edit, have no analogue: there is no
   `localStorage` or IndexedDB to hold drafts, and a draft in Graffiti is itself a guarded write. The design has to be
   "edit locally in cells, commit once on Save". A Save writes three times (postMedia, post, delete old), and "Allow
   for all similar data" mitigates only after the first. Drafts are lost on reload, unlike wend's claims.
6. **Images aren't URLs.** A Graffiti media URL is resolved by `getMedia` to a Blob, and the Vue page turns it into a
   data URL. There are no service workers in the sandbox, so wend's preview-worker trick of answering for not-yet-
   published images is unavailable. And `html: false` markdown can't hold an `<img>` with a resolved `src`. Images
   in the bio therefore need a markdown-it rule which emits an island, e.g.
   `<span fluid-layers="sw.media" data-url=...>`, that the view resolves asynchronously. This also changes what the
   Vue version of the page renders for the same bio: it would show a broken image, which breaks interoperability
   unless the Vue page is taught the same rule. The avatar drop has none of these problems and should be the first
   demo.
7. **Only the owner can edit data, but anyone can edit the site.** The Edit button for data is owner-only
   (`isOwner`). For everyone else, "Edit" should mean the Edit lens (kind 1). Two "Edit" affordances in one browser
   will confuse unless they're named differently.
8. **New versions lose permissions.** The guard grants "similar data" permissions until "the site is changed".
   Every republished version of the POC page during development starts again with pop-ups. Test with `init-test.js`.
9. **The kernel's DOM mutations.** The autosize bridge holds `overflow` overrides with `!important` and restores them
   with a `MutationObserver`, and iframe-resizer appends a div. These are harmless for data editing, since the DOM is
   never serialised, but phase 5 (editing the HTML source from the live DOM) must strip them, as wend strips
   `data-fluid-hydrated`. **Decided** (2026-12-04): phase 5 holds the page's source as text and never serialises the
   live DOM - see ../reports/initial-social-wiki-compatibility.md §2.
10. **The iframe hierarchy is *not* on the critical path, provided the editor lives in the page.** The only
    cross-frame traffic in phases 1-4 is Graffiti RPC, which the kernel already bridges. The medium-term avatar
    machinery is needed only if the source pane is meant to live in the Edit lens (an outer frame) while the rich
    view lives in the site frame. That is the natural shape for kind-1 editing (phase 5), and is where the first
    piece of cross-frame reactivity should be built: one cell, the document's source text, mirrored across one
    boundary by `sw-` events.
11. **Terminology clash.** Infusion already has `fluid.avatar(layerName)`, an inert trial instance of a layer. That
    is a different notion from the remote-standing avatars of the medium-term roadmap, and needs a different name in
    one place or the other before that work starts.

## 6. Phases

| # | Deliverable | Depends on | Well specified now? |
|---|---|---|---|
| 0 | Test harness: `poc/profile.html` on `init-test.js`, `packages/social-wiki/test/harness-server.js`, `poc/node/smoke-test.js` (puppeteer) | - | **Done** - 12 checks pass |
| 1 | `sw.graffiti` adapter: session, discover-as-async-iterator, media, handle, writes | 0 | Largely done - session, discover, media, writes exercised by the smoke test; handle untested |
| 1a | Declarative Graffiti queries (§8) | 1 | **Done** - `sw.graffiti.query`, `add`, `replace` |
| 2 | Read-only Infusion port of the profile page, at visual parity with the Vue page, with guestbook and trust writes working | 1, §5.1-5.3 | **Done** - smoke test passes in full; see §9 |
| 3 | Edit upgrade, part 1: name in place, and avatar drag-drop to `postMedia` + `replaceOwned`, with Save/Cancel | 2 | **Done** - see §10 |
| 4 | Edit upgrade, part 2: bio through `fluid.blockEditor` + `fluid.sourceView` side by side, via `sw.markdown` and `sw.editHost` | 3, §5.4, §5.6 | **Done** - see §12 |
| 4a | Mixtapes, as Theia's page has them (§13) | 3, §11 | Yes |
| 5 | Kind-1 editing - model (b): the page as its own model, rebuilding its text from the materials it carries, its layout of widgets edited in place, published by handing its text to the Edit lens | 4 | **First increment done** - `packages/social-wiki` - `pages/mypage.html`, `test/mypage-test.js`; see social-wiki-template-embedding.md §4-5 |
| 5b | Editing the page's own static content in place, e.g. Ana's status and playlist | 5 | **Done as widgets** - such content is a card (`sw.widget.card`), dragged into a column and edited in place; see social-wiki-template-embedding.md §5 |
| 6 | Publish the POC page to social.wiki under a test name, on genuine Graffiti (§15) | 4a | Yes, once a test identity is chosen |

## 7. Decisions (2026-12-04)

- The POC is data editing (kind 2). Kind 1 is deferred to phase 5.
- Everything in the bio is in scope: its text, its overall structure, and images and other material drawn from
  addressable Graffiti objects and media.
- `wrapper-synchronize` is exposed through the import map by a local, signposted edit of socialwiki's
  `browser-imports.mts` (not upstream). `sw-graffiti.js` (now `packages/social-wiki/js/`) uses `GraffitiSynchronize.synchronizeDiscover`,
  polling with `continueDiscover` as wrapper-vue does. The kernel must be rebuilt for the edit to take effect.
- The single-file rule is met by `<fluid-sfc layer="..."><template>SFC</template></fluid-sfc>`, implemented in Infusion
  as `fluid.acquireInlineSFCs` (FluidView.js) over `fluid.loadSFCText` (FluidPTF.js), and tested in
  FluidViewSFCTests.js against `testData/inline-sfc/index.html`. §5.3 is resolved.

## 8. Declarative Graffiti queries

Phase 0 needs four members to express one referent, "the owner's profile": `channels`, `profileSchema`, `profiles`
(the discover stream) and `profile` (filtered to own objects, reduced to the newest). Each is an opaque function call.
Nothing in the component tree says *what* `profile` refers to, so nothing can:
- **write back to it.** An edit must target the query, not an object, since every save replaces the object and its URL
  (§1). The edit host of phase 4 needs, from the referent itself, how to replace it: which channels, which previous
  objects to delete, what `value` shape to post;
- **embed it.** Material in the bio, e.g. an image, is a Graffiti media or object URL. An island rendering it, and the
  block editor inserting one, need a referent encoding which survives in markup, e.g. in an island's `data-` attributes
  or its potentia;
- **move it.** A declarative record can be serialised, so it can be sent across a frame boundary, which is the
  medium-term avatar work, and linted, which is the long-term capability work: a query names exactly the channels it
  reaches.

Proposal: short term, in its minimal form. Define a record shape, e.g.

    profile: {$compute: {func: "sw.graffiti.query", args: [{
        channels: ["{self}.owner"],
        schema: "{self}.profileSchema",
        where: {actor: "{self}.owner", "value.describes": "{self}.owner"},
        select: "newest"      // or "all", sorted by a path
    }, "{self}.graffiti", "{self}.session"]}}

The record is interpreted by plain functions in `sw-graffiti.js`, and gives, beside the value, a `replace(value)` write
path. No new Integration Language directive is needed yet. Promote it to a directive, e.g. `$graffiti`, with a
`$lens`-like write-back, once the medium-term avatar work needs the record to be a first-class, transmissible part of
the tree.

## 9. Found while porting (phase 2)

The full account, with the later `@if` and `$method` changes, is [../reports/unavailable-values-at-turnover.md](../reports/unavailable-values-at-turnover.md).

Infusion fixes, each with a regression test in `tests/framework-tests/core/js/FluidViewTests.js`:
- The handler of an element bearing `@if`, e.g. `@onclick="{self}.hit()"`, was never bound. The block's markup was
  passed as configuration and expanded, so the value was resolved as a reference. It is now held in a cell, as template
  slots already were (`allocateTemplateBlock`, FluidView.js).
- After the first write to a member remerged a component (`fluid.pathToLive`), its view could lose every binding.
  Two faults in `fluid.cell.markStale` (FluidSignals.js):
  - a to-pending marking at CacheCheck could *lower* a cell already made dirty, recording CacheCheck as its pre-pending
    state, so the effect rendering the rebuilt tree bypassed its run;
  - early cutoff spared a free computation which had been run with the pending value itself, e.g. an `@if` condition,
    which then kept the `false` it computed from it.
- `fluid.cell.bindIterable` now pulls an async iterator untracked, returns one superseded by a later run of its
  computation, and ignores anything a superseded one delivers.

Since resolved: the turnover-related leaks and gaps, and the Graffiti connection, now a `$bindable`. What remains open is
listed in the report's §6: unavailable proxies reaching ordinary JavaScript, and repeated deferred invocations - both
design decisions.

## 10. Phase 3 - editing the profile in place

The owner, and only the owner, is offered Edit on the About card once their profile is known. Editing:
- the name is edited in place, in an input standing for the heading;
- an image dropped onto the picture, or chosen by "Change photo", is previewed at once - anything else is refused;
- Save posts any new picture as Graffiti media, then replaces the owner's profile objects with one new one
  (`sw.graffiti.replace`), keeping the bio; Cancel abandons the draft.

Controls are disabled, as the Vue page disables them, while what they act on cannot be acted on:
- Trust: while the session is unknown, or, signed in, while the visitor's trust is pending or being written;
- Save: while saving, while the profile is pending, when not signed in, or when the name is empty;
- Cancel and Change photo: while saving.

Each of these is a free computation, `$compute` with `isFree: true`, a new option of Infusion's `$compute` records. A
computation which short-circuited would be unavailable while what it depends on is pending, and an attribute bound to
an unavailable value is removed - so the control would be *enabled* exactly while it should not be. Test: "A free
computation is run whilst its argument is unavailable" in `FluidILTests.js`. fluid-lint accepts the key, and its
browser bundle, `src/lib/fluid-lint/fluid-lint.js`, is rebuilt.

The smoke test checks each step: Edit offered to the owner, the name offered as it stands, Save disabled while the
name is empty, a dropped image previewed, the saved name and picture shown, Graffiti holding the one new profile with
its picture posted as media, and Edit offered again.

## 11. Optimistic writes

Every edit to the page's Graffiti state is shown at once, and committed after a moment's idleness, last write winning -
see [../reports/optimistic-concurrency-for-graffiti.md](../reports/optimistic-concurrency-for-graffiti.md), which records
the design, its implementation in `sw.graffiti.referents`, and what it exposed in Infusion. The profile, Trust and the
guestbook are held so. The connections and mixtapes, which the page shows but does not yet edit, are read as before.

## 12. Phase 4 - the bio edited in place and as source

While its owner edits the profile, the bio is edited in place by Infusion's block editor, with its markdown in
Infusion's source view beneath it. Each edit, from either, writes the bio through the profile's lens - shown at once,
and committed once idle, as every edit of the page is (§11).

- **The bio** is a component bearing `fluid.withEditing` and `fluid.blockEditor`, whose `editSource` is the profile's bio
  while editing, rendered by the bio's own pipeline, `swBioMarkdown` (`sw.markdownPipeline`). The pipeline declares
  `breaks`, so that the block editor writes a line break as a newline and never rewraps
  ([../reports/placeholders-and-graffiti-media.md](../reports/placeholders-and-graffiti-media.md), §4).
- **The source view** is a `fluid.sourceView` subcomponent, shown while editing, kept showing the bio by an effect, its
  edits taken by a handler of `fluidsourcechange`.
- **The page is the editors' host**, in place of the "Edit in Infusion" extension: a `$bindable` listens on the document
  for the block editor's `fluid-block-edit-source`, writing the bio, and `fluid-block-edit-drop`, posting each image
  dropped as Graffiti media and filling the place it was dropped with `![name](graffiti:…)`. Images dropped into the
  source view are posted and inserted alike. The bio's pipeline renders each as an island, which fetches it.
- Infusion's static editing is loaded from Infusion itself: fluid-lint's bundle, for CodeMirror 6, the serialiser and
  `fluid-withEditing.js`, and the two SFCs, by `<fluid-import>`.

The smoke test checks:
- editing shows the bio's markdown as source beside it, and makes its paragraph, holding a line break and an image,
  editable in place;
- an edit to the source is rendered at once, and committed once idle;
- an edit in place is written back as markdown, a line break as a newline and the image's URL kept, shown as source,
  and committed once idle;
- an image dropped into the bio is posted as Graffiti media, written into the source where it was dropped, and
  committed once idle, keeping the bio's existing image;
- an image dropped into the source view is posted as media, inserted into the source as a block, keeping the bio's
  other images whole, rendered in the bio, and committed once idle;
- Done removes the source view, and ends editing in place.

Found in testing:
- **The bio's `editSource` must be writable.** The block editor's live commit writes its component's `editSource`, as
  the extension's bridge sets it on a wend page, where it is a plain member. On the bio it was a `$compute` of the
  profile, which the write replaced, detaching it - after the first edit in place, nothing written to the bio, e.g. an
  image dropped, was rendered. It is now a `$lens` onto the profile's `bio`, so that the editor's writes reach the
  profile, and the profile's changes reach the editor.
- **Every image is replaceable, as a widget is.** Decided: an image dropped onto any image in a block edited in place -
  written as markdown, or rendered as an island - takes its place, an outline over it shown while it is dragged there,
  as over a widget (`fluid.blockEditor.imageOf`, `imageSlot`, `replaceImage` in fluid-blockEditor.vue). The block holding
  it is written again, with the new image in its place. Anything else dropped onto an image, e.g. a widget, falls after
  its block.
- **A split at the caret lost an image ending a paragraph.** Splitting a paragraph, e.g. for a drop at the caret, kept
  its head and tail only if they held text, so that a tail holding an image alone was dropped, and the image with it.
  This, rather than any replacement, is what lost the bio's image in the first drop test. A part holding an image or a
  widget is now kept (`fluid.blockEditor.holdsContent`).

The smoke test checks both: the outline shown over an image dragged onto, the image replaced with the text around it
and the other images kept, and committed - and that a split just before an image ending a paragraph keeps it. Neither
change has yet been run against the "Edit in Infusion" extension's scenarios, which the sandbox here declined to run -
`node extension/test/block-editor-scenario.js`, `drop-scenario.js` and `widget-scenario.js` are those touching them.

## 13. Mixtapes (phase 4a)

As in Theia Henderson's page (`social-wiki-page.html`). Each mixtape is its own Graffiti object, in the channel
`"mixtapes:" + owner`, of the shape `{title, audio, "mixed on", "mixtape account": owner, time}`, where `audio` is a
Graffiti media URL and `"mixed on"` an optional date, `YYYY-MM-DD`. The Vue page:
- shows the owner's mixtapes, newest first, each as a title, its date and an `<audio controls>`. The audio is fetched
  whole through `<graffiti-get-media>` and played from a data URL, showing "Loading audio…" or "Could not load this
  audio." meanwhile. The newest is preloaded and autoplays, with a note if the browser blocks it;
- adds one with a form - title, date and audio file - posting the file with `postMedia`, then the object;
- deletes one by deleting the object, then its media with `deleteMedia`.

In the port:
- a `collection` referent, `graffiti.mixtapes` (§11), over a query of the mixtape channel, filtered to the owner, sorted
  newest first;
- a media island for the audio, as `sw.profilePage.mediaImage` is for images - generalised to a media element taking the
  element's kind, or a second layer, `sw.profilePage.mediaAudio`, setting `src` from `getMedia`;
- adding a mixtape writes an entry holding the File, shown at once and playable from a Blob URL, its media posted on
  commit and its URL substituted, as the profile's picture is;
- deleting one removes the entry; the commit deletes the object, and then its media - which the collection policy must
  learn, since it deletes only objects now;
- autoplay of the newest, and the blocked-autoplay note, as in Vue.

The smoke test should check: a mixtape added shows at once and is committed once idle, its audio posted as media; one
deleted disappears at once, and its object and media are deleted.

## 14. Phase 5 - editing the page's own source, live (design)

### 14.1 What the Edit lens does now

The Edit lens (socialwiki `lenses/src/edit`) is a Vue app in a frame of its own. It holds the page's source as one string
(`editorHtml`), edited in CodeMirror, by the AI path, or from local files. Its preview is an `<sw-transclude>` given the
source as `srcdoc` (`previewHtml`):
- each change, after 500 ms (`DEBOUNCE_DELAY`, with "Auto-refresh"), or on "Refresh", replaces the `srcdoc`, and so
  **reloads the preview from scratch** - the kernel, the page's libraries, its discoveries and its state;
- the draft is persisted in the route, as the query parameter `draft`, numbered by `draftSeq` so that a stale echo of
  the route does not overwrite newer typing - so a draft survives a reload of the lens;
- Publish posts the document as media and a "Publish site" object (`createSiteVersion`, confirmed with the guard).

So no state survives an edit, and the page is reread from Graffiti every time.

### 14.2 Goal

An edit to the source appears in the running page without reloading it: the page keeps its state - its discoveries,
its overlays, an edit in progress - and only what the edit changed is rendered again. This is what Infusion's live
reloading of SFCs already does on a wend site: a layer redefined is merged again, and its components turn over in
place. Publishing is unchanged.

### 14.3 The page as SFCs

The page must hold its layers in a form Infusion can redefine. The port's page should be authored as `<fluid-sfc>`
blocks (Infusion's inline SFC), one per layer, in a document otherwise holding only its head, its libraries and its
boot: the profile page, the bio, the media islands, and later mixtapes. Then an edit to the source is classified by
where it falls:
- **within a `<fluid-sfc>`** - its text is passed to `fluid.loadSFCText(layerName, text)`, redefining the layer. Its
  template, script and style are applied in place, and its components turn over; state held in Graffiti, and in the
  overlay, is unaffected;
- **elsewhere** - the head, a library, the boot, or a `<fluid-sfc>` added or removed - the page is reloaded, as now.

Classifying an edit is a comparison of the old source with the new, block by block: parse both, match `<fluid-sfc>`
blocks by name, and compare the rest as text. A page with no `<fluid-sfc>`, e.g. a Vue page, always reloads, as now.

### 14.4 The cross-frame source cell

The lens and the page are in different frames, so the source crosses a frame boundary - the first piece of cross-frame
reactivity (§5.10):
- the lens holds the source, and sends each change to the preview as an `sw-` event, rather than replacing its
  `srcdoc` - e.g. `sw-source-update`, `{text, seq}`;
- the page holds the source it is running as a cell. On an update, it classifies the edit (§14.3) and applies it in
  place, or asks to be reloaded with the new source - e.g. `sw-source-reload` - for the lens to replace the `srcdoc`;
- the page holds the source as text, given it at boot by the lens, and never reads it back from the live DOM - so the
  kernel's changes to the DOM never reach it (decided - §5.9).

`seq` orders updates, as `draftSeq` orders drafts. The page applies an update only if it is newer than the last.

### 14.5 Decision open: where the source editor lives

- **(a) In the Edit lens, extended.** A local, signposted change to socialwiki's Edit lens: when the preview declares
  that it can take updates in place (e.g. by an event at boot, `sw-live-source`), the lens sends updates rather than
  reloading. Everything else - drafts in the route, the AI path, Publish - is kept. This is what the directions describe,
  and every page gains it at once, but it is a change to socialwiki, to be proposed upstream.
- **(b) In the page.** The page hosts its own source pane, as phase 4's bio has its source view, applying edits in
  place. Its editing code is not copied into it: `fluid.sourceView` and the block editor are Infusion's SFCs, loaded from
  the CDN, and loaded only when editing begins, as the Vue page loads Vditor. What it would lack is what lives in the
  lens's own code, which no page can load: publishing a version (`createSiteVersion` - the media, the "Publish site"
  object, its "previous versions", the guard's confirmation), the site's protection (who may publish), drafts kept in
  the route, the diff and the AI path. Rather than reimplement these, the page's Publish can hand its source to the
  lens, navigating to the Edit lens with the source as its `draft` - the lens then shows the diff and publishes, as for
  any edit. It needs no change to socialwiki, but the page holds its source text only for its own owner's edits, and
  the live preview is the page itself rather than the lens's.

(a) gives every page live editing from the lens, and is the shape the medium-term roadmap of remote avatars expects;
(b) needs no change to socialwiki, and keeps its publishing by handing off to the lens. Both need the same page side
(§14.3) - (b) differs only in where the editor sits, and in the cross-frame protocol being needed only for the hand-off.
(b) is the cheaper first step, and (a) can follow it, reusing the page side whole.

### 14.6 Phase 5b - editing the page's static content in place

Much of what makes a copy of `mypage` its owner's is written into its HTML rather than held in Graffiti - Ana's status,
location, mood and playlist (see ../reports/initial-social-wiki-compatibility.md §3). Once the page is SFCs and its
source is live (§14.3, §14.4), such text in a template could be edited in place in the running page, as wend's block
editor edits a page - each change written back into the template in the source, which is then applied in place and
published. This needs a mapping from a rendered element to its place in its template's text, which Infusion's template
compiler would have to supply. It is not yet designed.

### 14.7 Tests

- an edit to a layer's template, e.g. a heading's text, appears in the page without a reload - a marker set on `window`
  survives, as do an overlay in flight and the guestbook's entries;
- an edit to a layer's script or style is applied in place;
- an edit to the head reloads the page;
- a stale update, older than the last applied, is ignored.

### 14.8 Decided: model (b), the page as its own model (2026-12-04)

The page's layout - a header and two columns of widgets and free markdown, split by a resize bar while edited - is held
in materials the document carries, from which the page rebuilds its own text; Publish hands the text to the Edit lens.
See social-wiki-template-embedding.md §4 for the model, and §5 for the first increment and the obstacles it
met.

## 15. Phase 6 - publishing on genuine Graffiti

Interoperation with the Vue pages needs no work beyond keeping to the shapes of the objects they read and write: a page
is self-contained, and pages meet only in their data (../reports/initial-social-wiki-compatibility.md §1, a non-item).

What remains:
- load the real kernel, `init.js`, rather than `init-test.js`, and drop the harness's fixed owner, taking the owner as a
  Vue page does, as a constant - set for the test identity;
- publish the page under a test name, as a site of a test identity, which must be chosen;
- check it against genuine Graffiti, through the data guard: the guard's prompts, the first time each kind of write is
  made, and again for each new version of the site (§5.8); media URLs of the decentralised implementation passing the
  bio's test, `graffiti:` (report §1); and the latency of commits, which has only been measured against GraffitiLocal;
- check that a Vue copy of `mypage` reading the test identity's profile, guestbook and Trust sees what the port wrote.

## 16. Moved to a package (2026-12-05)

The self-templating page now lives in `packages/social-wiki`, structured as wend is - see its README. Its one inline SFC
is broken out into an SFC for each layer, in `sfc/`; the page, in its standard representation, imports them by
`<fluid-import>` through the module `%social-wiki`, and is hydrated for Graffiti - every SFC inlined as a `<fluid-sfc>`,
and its own scripts inlined - by `js/hydrateForGraffiti.js`, a manual step for now, writing `pages/mypage-hydrated.html`,
to move eventually into a lens. The hydration itself, `js/inlineSFCs.js`, is a pure transformation of text, run in node
or the browser. `poc/profile.html` and its smoke test remain here, using the package's scripts and harness.
