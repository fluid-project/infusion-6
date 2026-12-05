# Inline or imported SFCs for a social.wiki page

Status: open decision, 2026-12-05. Concerns `packages/social-wiki`: how the Infusion MyPage holds the Single File
Components (SFCs) defining its layers when it is published to social.wiki.

## 1. The page's three forms

The page exists in three forms, written from one source by `js/hydrateForGraffiti.js`:

| Form | File | Its SFCs | Its scripts | Infusion | Used for |
|---|---|---|---|---|---|
| Standard | `pages/mypage.html` | `<fluid-import src="%social-wiki/sfc/...">` | by `src`, relative | this checkout's paths | the test harness |
| Hydrated | `pages/mypage-hydrated.html` | inline, each as `<fluid-sfc layer="..."><template>...</template></fluid-sfc>` | inline | paths still to be made absolute | publishing to Graffiti |
| Dev | `pages/mypage-dev.html` | `<fluid-import>`, fetched from a server of this checkout | by absolute URL | by absolute URL | live iteration in the local social.wiki |

The hydration is a manual node step. The page never runs it and never boots into it: each form is a different
document, and the page reads whichever it is given. `js/inlineSFCs.js` is a pure transformation of text, so it could
equally be run in the browser, e.g. by a lens.

In every form the page's own materials are inline: the markdown of its header and columns, the CSS rule holding the
split between them, and its styles (`<style id="sw-styles">`).

## 2. Inlining is not a technical necessity

The workplan's single-file rule (§5.3) was taken to require everything inline. In fact it rules out only *relative*
references:
- a site's version is one document held in Graffiti, run in a sandboxed `srcdoc` frame whose address is `about:srcdoc`,
  so it has no URL against which a relative path could resolve;
- anything named by an absolute URL loads, provided whatever Infusion fetches, e.g. an SFC, is served with
  `Access-Control-Allow-Origin`, since the frame's origin is opaque (`Origin: null`).

Infusion's own files are already loaded this way: from nginx in the dev page, and from a CDN once published. If
`packages/social-wiki` were published to npm, the page could import its SFCs from jsDelivr exactly as the dev page imports
them from nginx, and be a document of a few KB.

## 3. Why inline anyway: the page as its owner's

The reasons to inline are about who owns the page's code.

1. **Editable as the site's source.** A site's version is a document which anyone may edit, fork and publish anew
   through the Edit lens, with its versions chosen by governance. A layer imported only from a CDN cannot be changed
   there: changing it means publishing a new package, which only the package's maintainers can do.
2. **Live editing works on inline text.** The page rebuilds its own text from its materials (`js/swPage.js`). The SFC
   tabs of "Edit source" redefine a layer from an inline `<fluid-sfc>` and write the edit back into it
   (`sw.profilePage.applySFCEdits`), and layers the AI defines are added as new `<fluid-sfc>` elements
   (`swPage.addSFC`). An imported layer has no text in the document to write back to, so its edits could not be
   published. In the dev form the SFC tabs are absent for this reason.
3. **Stability.** An inline copy is fixed at the version published. An import from a CDN changes under the page whenever
   the package is updated, unless it is pinned to a version, and a pinned version receives no fixes.
4. **Self-containment.** A page holding everything it needs depends on no host but Graffiti, and keeps working if a CDN
   is unreachable or the package is withdrawn.

The costs of inlining:
- **Size.** The hydrated page is about 120 KB, nearly all of it the shared widget library, repeated in every user's copy
  and in every version each publishes;
- **No shared fixes.** A fix to a widget reaches a page only when its owner republishes it from a newer template;
- **Diffs.** The Edit lens's diff of a republished page is dominated by library code its owner never touched.

## 4. A middle course: import the library, inline what is the owner's

A page could import the shared library from a CDN, pinned to a version, and hold inline only what is its owner's:
- the materials: layout markdown, split, styles;
- SFCs the owner has edited;
- layers the AI or the owner defined.

This needs one further step: **"make my own copy"** of a library layer, which turns its import into an inline
`<fluid-sfc>` holding the library's text, ready to edit. The SFC tabs would list the imported layers as read-only until
copied. Republishing would then carry only the owner's own changes, and updating the library would be a change to the
one pinned version.

To be checked before choosing it:
- that an inline `<fluid-sfc>` for a layer takes precedence over a `<fluid-import>` of the same layer, whichever is read
  first. This has not been verified. `fluid.acquireInlineSFCs` and `fluid.loadSFCText` define a layer from inline text,
  but how this interacts with an import of the same layer still loading is untested;
- that the rebuilt page keeps the import of a layer which has been copied, or drops it, consistently;
- what "updating the library" means for a page holding copies of some of its layers. Those copies no longer follow the
  library, as a fork would not.

## 5. Options

| | Everything inline (now) | Library imported, owner's changes inline | Everything imported |
|---|---|---|---|
| Editable in the Edit lens | all of it | the owner's parts; the rest after "make my own copy" | materials only |
| Live SFC editing | yes | after copying | no |
| Size of each version | ~120 KB | a few KB plus the owner's changes | a few KB |
| Receives library fixes | only on republishing from a newer template | on moving the pinned version | always, unless pinned |
| Depends on a CDN | no | yes | yes |
| Work needed | none | "make my own copy"; the precedence check (§4) | publish the package to npm |

## 6. Recommendation

Keep everything inline while the widget library is changing fast and is iterated through the dev form, since it costs
nothing and keeps every published page complete and editable. Move to the middle course (§4) once the library is
published to npm and the precedence of inline over imported layers is confirmed, since it keeps the property that
matters - that whatever the owner changed is part of their page - without each copy carrying the whole library.
