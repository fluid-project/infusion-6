## Wend and iframes

Q: Consider the requirements of making the interface of [social.wiki](https://social.wiki) editable in place, e.g. for one of these profile pages. Read some docs for [https\://ponder.org.uk/docs/wend/](https://ponder.org.uk/docs/wend/) and [https\://ponder.org.uk/docs/fluid-view/](https://ponder.org.uk/docs/fluid-view/) and their approach for isomorphic editing. How much of such a vision could be delivered within the current nested-iframe rendering model? Is it correct that we couldn't intervene on the inside of the iframe without triggering its URL to update and hence losing any state within it? Do the iframes offer any other kind of impediment? 

A: You're mostly right. If the parent is the one making the change, the only lever it has on a frame's content is its `srcdoc`, and changing that destroys the frame and all its state. But that isn't the only way in. Code running inside the frame can apply edits without a reload, and the real obstacles lie elsewhere.

ponder.org.uk doesn't resolve from here, so I read the same docs from the `amb26/ponder` repo (`content/docs/wend.md`, `content/docs/fluid-view.md`, `notes/prior-art-live-static-editing.md`).

## **How wend and Fluid View do it**

* **The page is booted in place.** The site's own component tree boots over the published static page, so the preview is drawn by the same components and pipeline as the build, not by a separate preview renderer.  
* **Edits keep the page's state.** "Editing the file and reloading it … updates every live instance in place." The SFC is re-evaluated in the running page and its layers are merged again. Bindings are fine-grained cells, so only the affected nodes change, and the component's state stays. Live values are written back into attributes, so the DOM "always serialises to markup that reflects what the user sees".  
* **Edits can be traced back to source.** A provenance record in the page, plus hydrate/dehydrate round-tripping, maps the live page back to its source, and edits are committed to GitHub.  
* **It all runs inside the page.** The "Edit in Infusion" Chrome extension works with the page's own realm and DOM. That is what lets it keep state.

## **Does a change mean a reload?**

**From the parent: yes.** In `init.js`, `Po.render()` compares the incoming `srcdoc` string with the current one. If they differ, `#u()` shows the loading frame, tears down the bridges, removes the iframe and builds a new one. Only a `query` change gets through without a reload (`bridges.setQuery`). The frames have an opaque origin, so the parent can't reach into the DOM either. That leaves no way, from outside, to change a frame's content and keep its state.

**From inside the frame: no.** There are two routes:

* **The kernel's message bridge.** `<sw-transclude>.send("sw-…", payload)` delivers an event inside the child, where `listen()` or `window.onUnhandledEvent` picks it up. If the edited page carries its own runtime for applying edits, as an Infusion page does, the parent can send it source changes and the page applies them itself. That's the wend model, with `postMessage` in place of direct access.  
* **A browser extension.** A content script with `all_frames` and `match_origin_as_fallback` (running in the MAIN world where it needs the page's JS) can be injected into sandboxed `srcdoc`, `blob:` and `data:` frames at any depth. That gets around the nesting entirely, and it is the route "Edit in Infusion" already takes.

## **What else the iframes get in the way of**

1. **Intermediate layers must relay messages.** The page is several frames deep: root, then the Browser lens, then the View lens, then the page. `send()` only reaches one level down. Events travel up on their own through `onUnhandledEvent`, but on the way down each layer has to forward them, and the Browser and View lenses are separately published code (the Browser can be the user's own) that won't relay arbitrary events. An editor in the outer chrome can't reach the page unless every lens in between cooperates. The extension route avoids this problem.  
2. **No shared realm across frames.** Everything crossing a boundary is cloned through `postMessage`. A parent can't hold a node in the child, hit-test it, or draw a selection overlay over it without the child doing the work and reporting coordinates through every frame offset. Click-to-edit and element picking have to be built inside the frame.  
3. **Live state depends on the page's framework, not on iframes.** The profile pages are Vue, using the production build with the template compiled at runtime from a `<template>` element. The production build has no hot-replace hooks, so changing the template means recompiling and remounting the app, which loses its state even inside the frame. In-place edits that keep state need a framework designed for them, like Infusion's cells and layer merging. That holds with or without iframes.  
4. **The source of truth is different.** These pages come from Graffiti as one HTML media blob, a "Publish site" version linked to earlier versions. They aren't markdown in git. Saving would mean posting a new version, signed in through the Guard, not committing to GitHub. There's no provenance record that maps the DOM back to source, and the kernel also changes the document as it loads: it inlines `init.js` in place of its `src` and rewrites URLs. To round-trip faithfully you'd need something like dehydrate for these changes.  
5. **No storage in opaque origins.** `localStorage` and IndexedDB throw there, so drafts, undo history and editor settings either live outside the frame or are lost on every reload.  
6. **The kernel overrides some styles.** The autosize code holds `overflow-*` overrides with `!important` and puts them back with a `MutationObserver`. iframe-resizer adds a `clear: both` div. Anything that serialises the live DOM has to strip these, just as `data-fluid-hydrated` material is stripped.  
7. **Sessions and permissions are tied to frames.** Guard sessions are scoped by a frame's source path (`permission-scope`, `guardSites`). Reloading a page into the same element keeps its id, but a newly created editor frame is a new principal and has to be granted access.

## **How much of this the current model supports**

| Capability | Under the nested-iframe model |
| ----- | ----- |
| Source edited beside a preview that re-renders | Yes. Rewrite the page frame's `srcdoc` from the level just above it. The page's state is lost on every edit. |
| Edits in place that keep state, driven from the parent | Only if the page carries an edit runtime (Infusion-style, not Vue as it is now), and only from the frame directly above it. Deeper than that, each lens has to relay. |
| Click-to-edit on the rendered page | Only with code inside the frame. An overlay from outside can't do it. |
| Full wend-style editing | Through an extension injected into every frame, plus a Graffiti publish path in place of GitHub and some provenance and round-trip record. |

The iframes don't rule out the wend vision. They move it inside the frames. The editing engine has to run in the page's own realm, delivered either by the page itself or by an extension. The kernel's events can carry edits only one frame level at a time, which is the main gap.

