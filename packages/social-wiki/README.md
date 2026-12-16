# social-wiki

Pages of [social.wiki](https://social.wiki) rendered and edited live by Infusion 6, in place of Vue - at present one, a
**MyPage**: a social.wiki profile page, laid out by its owner from widgets. Grown from the proof of concept of
`a-scratch/social.wiki` - see its `workplan.md` (§14) and `social-wiki-template-embedding.md`.

## The page as its own model

A social.wiki site's version is one document, held in Graffiti, with no companion files and no URL of its own - and a
page cannot read its own source text. So the page carries the raw materials it is built from, and rebuilds its own text
from them, never serialising what it renders, in the manner of Webstrates:
- its header and two columns are markdown, held in `<script type="text/markdown">` materials, holding widgets as islands
  and free markdown between them; the split between the columns is a CSS rule, the material `<style id="sw-split">`;
- its SFCs, inline as `<fluid-sfc>`, are materials too - edited in place, they are redefined live, and written back;
- the page is a self-document: marked `data-fluid-self-document`, Infusion's `FluidBoot.js` loads
  `FluidSelfDocument.js` before anything else, which notes what was parsed, and rebuilds the page from it with the
  current text of its materials. `js/swPage.js` adds what is particular to a MyPage - the traces social.wiki's kernel
  leaves, and the page's markdown, styles and split. Publish hands the text rebuilt to social.wiki's Edit lens, as its
  draft.

The page is edited live whenever social.wiki's Edit lens previews it to its owner, signed in - the Edit lens answers the
page's `sw-infusion-live-hello`, and holds its text as its draft. Its editing bar then says "This Infusion page can be
live edited now", beside "Edit source". In the View lens, where nothing would keep its edits, it is never edited.
Whilst it is edited live, each column is edited in place
by Infusion's block editor; a widget is dragged into a column from a palette, as a canned PTF document - landing before
or after a widget dragged over its top or bottom edge, in its place over its middle - or moved in the source; a bar
between the columns sets their split; and an element which is not rich text, e.g. a card or a heading, is given a font
and colours from a bar shown over it as it is clicked, written as a rule of the material `<style id="sw-styles">`.
"Edit source" discloses a panel docked beside the page's `<body>`, outside it, as in wend, a resize bar setting it off:
the source of the header, the columns, the styles and the page's SFCs, by tabs, and, from the sparkles at its foot, "Ask
me anything", conversing with an AI about the page and its widgets - layers it defines are added to the page as SFCs.

## Making a copy your own

Whose page it is - the account whose profile, friends, guestbook and mixtapes it shows, and who alone may edit it live -
is one line of data in its head, not code:

    <script type="application/json" id="sw-owner">"did:plc:..."</script>

A signed-in visitor who is not the owner is offered "Adopt this page", which does this for them: the page as it stands,
with their DID as its owner, is handed to social.wiki's Edit lens as the draft of a new site, which they name as they
publish it (`sw.profilePage.adopt`). Otherwise, publish a copy under a site name of your own with your DID there - by
hand in the Edit lens, or with `hydrateForGraffiti.js --publish --owner <your DID>`. Your DID is shown by
`await new Graffiti().handleToActor("<handle>.graffiti.actor")` in any social.wiki page. The page's root component is
`sw.profilePage` itself, which reads it.

## Layout

- `pages/mypage.html` - the page, in its standard representation: its SFCs imported by `<fluid-import>` from `sfc/`
  through the module `%social-wiki`, and its own scripts loaded by FluidBoot.js's `data-fluid-scripts`, through the same
  module. Its head begins with what matters most to its author - its owner's DID, then the version of Infusion it boots.
- `pages/mypage-hydrated.html` - the page hydrated for Graffiti, as social.wiki would hold it: every SFC inlined as a
  `<fluid-sfc>`. Generated - see below.
- `sfc/` - one Single File Component for each layer, named for it as Infusion derives a layer's name from its file's:
  - `sw-profilePage.vue` - the page: its members held in Graffiti (profile, Trust, guestbook, top friends, mixtapes),
    its layout, its editing, its template and its style; and its parts, `sw-profilePage-*.vue`;
  - `sw-profilePage-editPanel.vue` - the panel editing the page as source, docked beside its body, with "Ask me
    anything"; `sw-profilePage-styleBar.vue` - the bar giving elements which are not rich text a font and colours;
  - `sw-widget-*.vue` - the widgets which may be placed in the layout: About me (with the bio, edited in place), Name,
    Message me, Trust, Top friends, Mixtapes, Guestbook, and Card - a title and free markdown of the owner's own, e.g.
    a status, or what is playing.
- `js/swPage.js` - what is particular to a MyPage as a self-document; `js/sw-graffiti.js` - the adapter onto Graffiti,
  its declarative queries, and writes shown at once and committed once idle; `js/sw-markdown.js` - markdown pipelines
  configured by options.
- `js/inlineSFCs.js` - the hydration for Graffiti, a pure transformation of text, run in node, or in the browser as
  `sw.inlineSFCs`; `js/hydrateForGraffiti.js` - runs it in node.
- `test/` - the page's test (`mypage-test.js`), its support, and the harness server.

## Hydrating for Graffiti

A manual step for now, to move eventually into a lens:

    node packages/social-wiki/js/hydrateForGraffiti.js packages/social-wiki/pages/mypage.html

writes `pages/mypage-hydrated.html`. Paths are resolved as Infusion resolves them: `%infusion-6/...` in this checkout,
`%social-wiki/...` in this package, and any other relative to the page.

## Publishing, and previewing with this checkout

The page boots Infusion by `FluidBoot.js`, which also loads its further scripts, named by their modules in its
`data-fluid-scripts`, and imports its SFCs by `<fluid-import>`, also by module - `%infusion-6/...`,
`%fluid-components/...` and `%social-wiki/...`.

    node packages/social-wiki/js/hydrateForGraffiti.js packages/social-wiki/pages/mypage.html \
        --publish --owner did:plc:... [--cdn <root>] [--package-cdn <root>] [--components-cdn <root>] [--inline]

writes `pages/mypage-published.html` (`js/publishPage.js`): both modules named at a CDN - by default jsDelivr's copy of
this repository, Infusion at the tag of the root package.json's version, and this package at its own tag,
`social-wiki-<version>` (`--package-cdn` to name another root) - the kernel as social.wiki's, and the owner the given
DID. The comments documenting its standard representation are removed, but for the one telling its owner where its DID
is. Its SFCs are inlined only with `--inline`, so that otherwise it refers to them by module. Paste it into a
social.wiki Edit lens.

Wherever it runs, a host on the developer's own machine may override its modules with checkouts - Infusion's
equivalent of `moduleOverrides.json5`. The kernel tells each frame, before its scripts run, the origin of the window
hosting it (`window.guard.id`, a JSON array whose first member is that origin). Where that origin is `localhost`,
`127.0.0.1` or `[::1]`, `FluidBoot.js`, its script marked `data-fluid-dev-host`, honours the host's
`moduleOverrides.json5` (`fluidBoot.hostOverridesUrl`): it
boots the checkout of Infusion named there, and every other module named is acquired at the checkout's root
(`fluid.acquireModules`). Hosted elsewhere, e.g. at https://social.wiki, nothing is looked for. To preview with this
checkout in socialwiki's `vite preview` on :5173, copy `moduleOverrides.localhost.json5` to
`../socialwiki/dist/moduleOverrides.json5`; every edit to an SFC or script here is then seen on the Edit lens's Refresh.

The bootstrap fetched from the CDN must be one which honours `data-fluid-dev-host` and `data-fluid-self-document`, which
no released version of Infusion yet does - until one is, publish with `--cdn` naming a copy which does. The
default CDN is the tag of this checkout's version, which must therefore have been released. To publish against a commit
not yet released, pass `--cdn` the root of its copy, e.g. jsDelivr's copy of a pushed commit,
`https://cdn.jsdelivr.net/gh/fluid-project/infusion-6@<commit>/`.

## Releases

The package is released at versions of its own, apart from Infusion's, as a workspace of this repository: `npm run
release` packs it and tags it `@fluid-project/social-wiki@<version>`, as it does wend, and since it declares
`cdnTagged`, also tags the same commit `social-wiki-<version>` (`scripts/releaseAssets.js`, `cdnTagOf`). A published
page reaches its SFCs and scripts as the module `%social-wiki` at jsDelivr's copy of `packages/social-wiki/` at that
second tag, since jsDelivr takes no ref holding a slash. A change here is released by bumping this package's version
alone, in its package.json and in its entry in the root package-lock.json; its `peerDependencies` name the Infusion it
needs, raised only when it comes to need something newer. The components it imports, e.g. the block editor, are
Infusion's, released apart from it as `@fluid-project/fluid-components` and declared to the page as the module
`%fluid-components`
- a published page names them at their own tag, `fluid-components-<version>` (`--components-cdn` to name another root).
See a-scratch/reports/separately-versioned-components.md.

## Testing

    node packages/social-wiki/test/mypage-test.js

serves this checkout and the built `dist` of a socialwiki checkout beside it (`../socialwiki/dist`), whose test kernel,
`init-test.js`, backs Graffiti with GraffitiLocal in the browser - no guard, no network. It runs the page in its
standard representation, then hydrated, from memory, and checks its layout, Trust committed to Graffiti, the page
rebuilding its own text to a fixed point, the layout edited live, its source, its SFCs redefined in place, and cards.

## Not yet

- The package is not yet a workspace of Infusion's root `package.json`, which would change its `package-lock.json`.
