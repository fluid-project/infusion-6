# Separately versioned components - social-wiki and fluid-components

Status: steps 1 and 2 done in the working tree, 2026-12-11 - see §5 for step 2 as done. Sequel to the deferral of the lens work in
[lenses-and-the-lossy-complement.md](lenses-and-the-lossy-complement.md) §7.7.

## 1. Summary

Everything beneath `src/` is released as Infusion, so a change to a component - the block editor, the source view,
askAnything - or to social.wiki's pages bumps Infusion's version, though the framework has not changed. Of the 15
releases of Infusion before 6.9.0, **8 changed nothing in `src/framework/` but `fluid.version`** in FluidCore.js - each
was made only to carry a change to `src/components/`, the extension, or both.

The plan, in two steps:

1. **social-wiki** is released at versions of its own, as a workspace beside wend - done, §3.
2. **fluid-components**: `src/components/` moves to `packages/fluid-components`, a workspace released apart from
   Infusion and loaded as the module `%fluid-components`. staticEditing goes with it, since it can work without the
   extension, which is kept as light as it can be; and so does the in-browser editor, `src/framework/edit/`, still
   loaded as the module `%fluid-edit`. Infusion is left as the framework alone. §4.

What the split does not remove: the components reach into the framework's internals - `flOwned`, `flPatched`,
`fluid.isForeignFrameworkNode`, the view's `canonizer` - so that a change spanning both, as the quotient of the lens
report did, still releases both. But then the framework has really changed, and its bump is earned. What is saved is
the bump which changes only the version.

## 2. What was released together, and why

| | Lives in | Released as | Loaded as |
|---|---|---|---|
| The framework | `src/framework/` | `infusion-6`, tagged by bare version, e.g. `6.9.0` | `%infusion-6/src/framework/...` |
| The in-browser editor | `src/framework/edit/` | with the framework | `%fluid-edit/...`, a module declared at that path |
| Components | `src/components/` | with the framework | `%infusion-6/src/components/...` |
| social-wiki | `packages/social-wiki/` | was private - with each Infusion release, by riding its CDN tag | `%social-wiki` |
| wend, wend-theme-beautiful, fluid-lint, ... | `packages/*` | workspaces, `@fluid-project/<name>@<version>` | npm dependencies, or `%wend...` |
| Edit in Infusion | `extension/edit-in-infusion/` | `edit-in-infusion@<version>` | a Chrome extension |

`scripts/publishOutdated.js` already releases each workspace by its own version and tag, attaching its tarball to a
GitHub release, so the mechanism for a package released apart exists - what remained was to make use of it.

## 3. Step 1 - social-wiki, done

### 3.1 What changed

- `packages/social-wiki/package.json` - no longer `private`; `publishConfig.access` public, as its fellows; declares
  `cdnTagged`, §3.2.
- Root `package.json` - `packages/social-wiki` added to `workspaces`, after wend-theme-beautiful. `npm run release` then
  packs, tags and releases it as `@fluid-project/social-wiki@<version>`.
- Root `package-lock.json` - edited by hand to match, as `npm install` would write it: the workspace in the two lists
  of workspaces, its link under `node_modules/@fluid-project/social-wiki`, its entry under `packages/`, and in the
  lockfile v2's `dependencies`. Its one dependency, markdown-it 14.3.3, is already hoisted at the root. The next
  `npm install` may reorder these entries.
- `packages/social-wiki/README.md`, "Releases" - rewritten for versions of its own.

### 3.2 The CDN tag

A page published for Graffiti (`hydrateForGraffiti.js --publish`, `js/publishPage.js`) names its modules at jsDelivr's
copy of this repository. It used one root for both, Infusion's tag, the social-wiki module at
`packages/social-wiki/` beneath it - so the package was in effect released with Infusion. At versions of its own, it
needs a root of its own; but its release tag, `@fluid-project/social-wiki@0.3.0`, holds a slash, which jsDelivr's
`gh/<repo>@<ref>/` takes no ref holding.

So a workspace may declare `cdnTagged` in its package.json, and a release then also tags the same commit by its
unscoped name and version, e.g. `social-wiki-0.3.0` - with no GitHub release of its own:

- `scripts/releaseAssets.js` - `releaseAssets.cdnTagOf(pkg)`, the tag, or null for a package declaring none.
- `scripts/publishOutdated.js` - `tagForCdn(pkg)`, made beside the package's tag in both the tarball and the `--npm`
  routes, pushed unless `--no-github`, reused if it names HEAD; checked with the others for a clash before anything is
  tagged.
- `js/publishPage.js` - takes `options.packageCdn`, the root of the package at the CDN, in place of
  `cdn + packagePath`; `swPublish.packagePath` is gone.
- `js/hydrateForGraffiti.js` - `hydrate.defaultPackageCdn()`,
  `https://cdn.jsdelivr.net/gh/fluid-project/infusion-6@social-wiki-<version>/packages/social-wiki/`, and the option
  `--package-cdn` to name another.
- `test/mypage-test.js` - publishes with a `packageCdn` of its own, checks that the page names it for
  `<fluid-module id="social-wiki">`, and answers it from the checkout.

### 3.3 Checked

- The MyPage test, `node packages/social-wiki/test/mypage-test.js`, passes in full, published page included.
- `releaseAssets.packageDirs()` lists `packages/social-wiki`, with tags `@fluid-project/social-wiki@0.3.0` and
  `social-wiki-0.3.0`; the other packages declare no CDN tag.
- ESLint is clean on the files changed; `npm run release:dry-run` was not run, since it packs every package.

### 3.4 Left over

- `hydrateForGraffiti.js` requires `minimist`, which the package does not declare - it is found hoisted from Infusion's
  own dependencies. Declare it before the package is installed anywhere but this repository.
- The first release of social-wiki makes `social-wiki-0.3.0`; a page published before it must pass `--package-cdn`.
- The components it imports - the block editor, the source view, the resize bar - are still Infusion's, at
  `%infusion-6/src/components/...`, until step 2.

## 4. Step 2 - fluid-components, as planned

### 4.1 What moves

`src/components/` moves whole to `packages/fluid-components/`, keeping its layout beneath, so that a path
`%infusion-6/src/components/X` becomes `%fluid-components/X`:

| Moves | Files |
|---|---|
| `sfc/` | `fluid-resizeBar.vue`, `fluid-liveExample.vue`, `fluid-layerPicker.vue` |
| `staticEditing/` | `fluid-blockEditor.vue`, `fluid-sourceView.vue`, `fluid-staticEditor.vue`, `fluid-editAskAnything.vue`, `fluid-staticEditing.js`, `fluid-markdownSerializer.js`, `fluid-withEditing.js`, `fluid-zip.js`, an image |
| `askAnything/` | `fluid-askAnything.vue`, `fluid-askAnythingEntry.vue`, `fluid-markdownBlock.vue`, `fluid-ai.js`, `fluid-ai-arena.js` |
| `tooltip/` | `fluid-tooltip.vue` |

**staticEditing goes into fluid-components**, not into the extension: it can edit a page in place without the
extension - as social.wiki's MyPage does - and the extension is kept as light as it can be, a bridge which loads the
editing code from the site rather than carrying it.

**The in-browser editor, `src/framework/edit/`, goes into fluid-components too**, as `edit/`. It is a module apart
already, in all but its release: it has a package.json of its own (`fluid-edit`, `6.0.0-pre`), pages load it as
`<fluid-module id="fluid-edit" src=".../src/framework/edit">` and import `%fluid-edit/sfc/fluid-edit.vue`, and nothing
of the extension, staticEditing, wend or social.wiki imports it - only the demos and the extension's test harness. Some
2900 lines:

| SFC | Layers |
|---|---|
| `fluid-edit.vue` | `fluid.edit` - what a page instantiates |
| `fluid-editorRoot.vue` | `fluid.editorRoot` |
| `fluid-fullPageEditor.vue` | `fluid.fullPageEditor` |
| `fluid-editor.vue` | `fluid.editor`, `.sfc`, `.javascript`, `.json` |
| `fluid-editor-menu.vue` | `fluid.editor.menu`, `.filterLayers`, `.inspect`, `.selfEdit` |
| `fluid-editor-editorsPane.vue` | `fluid.editor.editorsPane` |
| `fluid-editor-historyPane.vue` | `fluid.editor.historyPane`, `fluid.editor.historyList` |
| `fluid-editor-layerList.vue` | `fluid.editor.layerList` |
| `fluid-editor-substratePane.vue` | `fluid.editor.substratePane` |
| `fluid-codemirror.vue` | `fluid.codemirror` |

with `js/editorRoot.js`, `js/substrateTree.js`, `js/defMaps.js`, `js/layerColourManager.js` and `css/FluidEdit.css`.
Beyond the framework, it imports `fluid-resizeBar.vue` from the components, and fluid-lint and lezer from
`%infusion-6/src/lib`.

A module's name is what a page declares, so `<fluid-module id="fluid-edit" src=".../fluid-components/edit">` keeps
every `%fluid-edit/...` reference as it is - only the `src` of the declarations changes. Its package.json goes, the
version being fluid-components'. One package to release, rather than a sixth.

### 4.2 Dependencies to settle first

- **resizeBar.** `fluid-fullPageEditor.vue` imports `%infusion-6/src/components/sfc/fluid-resizeBar.vue` - the framework
  depending on a component. With the editor in fluid-components beside resizeBar, the import is within one package,
  `%fluid-components/sfc/fluid-resizeBar.vue`, and resizeBar stays where it is.
- **The core names the editor's layer.** `fluid.activateTemplate` (`FluidView.js:3478`, marked there an "awful hack")
  reads `{fluid.editorRoot}.selfEditing`, through `fluid.editorRootRef`. The core is to own something neutral which
  the editor writes - e.g. a framework-level cell `fluid.selfEditing`, false until an editor sets it - so that the core
  knows nothing of `fluid.editorRoot`. The mirrored copy in `src/framework/core/mjs/FluidView.mjs` follows, as its
  build does. The typedef of `renderPass` in `FluidIL.js:691`, documented as "written by the editor, in
  src/framework/edit", is to describe a member written by a tool inspecting the substrate, by name of no package.
- **The editor reaches deep.** `substrateTree.js` walks shadows, and writes `renderPass` onto them. More of the
  editor's changes than of the components' will need a framework release in step, so its peer range is to be kept
  tight. Changes to the editor alone - its menus, panes, styling - still bump no Infusion.

### 4.3 The plan, in order

1. **Decouple `selfEditing`** (§4.2) in the core, and have `fluid.editorRoot` write the neutral cell. Releasable alone,
   as an Infusion release, with the editor still in place - and the release which fluid-components' peer range names
   as its least.
2. **Make the package.** `packages/fluid-components/package.json` - `@fluid-project/fluid-components`, version 1.0.0,
   `publishConfig.access` public, peer `infusion-6 >=` the release of step 1, `cdnTagged`, so that it is tagged
   `fluid-components-<version>` for jsDelivr too. Add it to the root's `workspaces` **before** wend,
   wend-theme-beautiful and social-wiki, which come to depend on it, and to `package-lock.json`.
3. **Move the files**: `src/components/*` → `packages/fluid-components/*`, and `src/framework/edit/*` →
   `packages/fluid-components/edit/`, dropping its package.json. fullPageEditor's import of resizeBar becomes
   `%fluid-components/sfc/fluid-resizeBar.vue`. Their tests, `tests/framework-tests/components/` →
   `packages/fluid-components/test/`, still run by `npm test` - whatever lists the test pages fqunit runs (to be found)
   names them at their new place. Those tests which load components from other test directories (`FluidPTFTests.html`,
   `TldrawAITests.html`) are repointed.
4. **Repoint the consumers**, `%infusion-6/src/components/` → `%fluid-components/`, and `src/framework/edit` →
   `.../fluid-components/edit` in each declaration of the module `fluid-edit`:
   - social.wiki's pages, both `<fluid-import>` and the bare paths of `data-fluid-scripts`, which today resolve
     against Infusion's root, and are to name their module; `moduleOverrides.localhost.json5` gains
     `fluid-components`; `publishPage.js` names it at its own CDN tag, as social-wiki's own (§3.2), and
     `hydrateForGraffiti.js` resolves it among `hydrate.modules`.
   - wend - the list of `js/trace.js` (lines 611-621) names each file by module, and a site built by wend copies out
     and declares `%fluid-components` as it does `%infusion-6`; `@fluid-project/fluid-components` becomes a
     dependency of wend, or a peer.
   - The demos declaring `fluid-edit` (`demo/todo-list-sfc`, `demo/todo-list-assign`, `demo/compose-edit`,
     `demo/tldraw`), and the extension's test harness, `extension/test/harness.js`.
   - `docs/` - the mirrored copies there follow whatever builds them.
   - The `lint` script, and `eslint.config.js`'s patterns for the components' environments.
5. **The extension's bridge.** `bridge.js` sets `editingDir = "src/components/staticEditing/"`, relative to the
   site's Infusion (`bridge.frameworkRoot`), and imports resizeBar by the same root. It is to find the editing code as
   the module `%fluid-components`, which the site declares, falling back - for a site not yet moved - to Infusion's old
   path, for as long as such sites are to be supported. The extension knows a module name, and nothing of where the
   module lives. Its README and `STORE.md` say where the editing code comes from.
6. **`npm run test:packed`** installs fluid-components' tarball beside Infusion's in `packages/wend-test-site`, so that
   the extension's scenarios run against the packages as released. `scripts/useRelease.js` and
   `scripts/updatePeers.js` point a site at fluid-components' release too.
7. **AGENTS.md** - "Bumping versions" names fluid-components among the packages bumped apart, and says that a change
   to a component or the editor bumps it alone, unless it needs a framework change, when the peer range is raised with
   Infusion's release.

### 4.4 Risks

- **A site upgraded in part.** A site on a new Infusion and an old wend, or the reverse, finds the components at
  neither place. Release Infusion without its components, fluid-components, wend and the extension in one release,
  and raise each one's peer range so that npm reports a mismatch.
- **Peer ranges kept honest.** The coupling of §1 means that a component may need a framework feature newer than its
  peer range admits. `test:packed` catches this only for the versions it installs; a component's change which uses a
  new framework function raises the range in the same change.
- **The extension's fallback.** It must be dropped some day, or it accumulates; say for how long in the bridge.

### 4.5 Size

Mostly mechanical: about 35 files moved, ~40 references repointed, a package manifest and its lockfile entries, and the
bridge's lookup of the editing code - perhaps 20-40 lines of new code in the bridge, wend and the release scripts, the
rest paths. Step 1's decoupling of `selfEditing` is a few lines in the core and the editor, but touches template
activation, so it wants the whole test suite and the editor's demos run. The test suite, the extension's scenarios and `test:packed` are what say it is done.

## 5. Step 2 - as done

The plan of §4.3, with these departures:

- **`selfEditing`, §4.3 item 1.** The core names no layer of the editor's, but one of its own: `fluid.templateFilter`
  (FluidView.js), of `$variety: "frameworkAux"`, with members `filtering`, false, and `filterTemplate`, the identity.
  `fluid.activateTemplate` resolves `{fluid.templateFilter}.filtering`, as it resolved `{fluid.editorRoot}.selfEditing`
  - once, from the first template activated - and whilst it is true calls the component's `filterTemplate`.
  `fluid.editorRoot` bears the layer, with `filtering: "{self}.selfEditing"`, and its `filterForSelfEditing` method
  renamed `filterTemplate`. The mechanism is unchanged - the filtering lapses with the editor - only the name the core
  knows. `"framework"` would not do: such layers place their components in scope under no name of theirs, so that the
  reference found nothing and self-editing marked nothing editable - the compose-edit demo's step 4 found it. The ES
  module copies of the core, `src/framework/core/mjs/`, are no longer generated, and were deleted but for
  `FluidSignals.mjs` and `FluidCore.mjs`, which samples use - see the head of `es6-transform.js`.
- **Tests stay in Infusion's tree**, `tests/framework-tests/components/`, repointed rather than moved, since their
  pages reach the framework, QUnit and the fqunit runner by paths relative to `tests/`, and `package.json`'s
  `infusion.tests` lists them for `npm test`. Moving them into the package is left for later.
- **The editor's `$importMap`** cannot name a path relative to its file, as an SFC's `<fluid-import>` can - a
  definition binds to nothing of its environment - so `fluid.fullPageEditor` imports
  `%fluid-components/sfc/fluid-resizeBar.vue`, and a page using the editor declares both `fluid-components` and
  `fluid-edit`. Within the package, files otherwise refer to one another by relative path, and to Infusion's
  `src/lib/` by `%infusion-6/...` - popper and snarkdown were relative paths into `src/lib`, and are now so named.
- **wend** publishes the components a site needs at `js/fluid-components/`, beside `js/infusion-6/`, and records them
  in a page's migration as the module `fluid-components`, among the site's own modules - so that `insertBoot` declares
  it to every page booting Infusion, and the extension declares it as it declares every module of a migration.
  `wend.trace.editingFiles` now names paths within the components; `editingInfusionFiles` names the files of Infusion's
  `src/lib/` they load. `moduleReferences` generalises `infusionReferences`, and `componentReferences` finds what
  content and the host document import by `%fluid-components/...`, e.g. a live example. `publishInfusion` publishes
  either module. buildSite.js locates the components (`locateComponents`): a `fluid-components` override, else
  `packages/fluid-components` of an Infusion checkout, else beside an installed Infusion in `node_modules`, else as the
  site installs them - failing with a message naming `scripts/useRelease.js`.
- **The extension** finds the editing code by `bridge.componentsRootOf(migration)` - the page's module
  `fluid-components`, else, for a site built before the split, `src/components/` within its copy of Infusion
  (`bridge.legacyComponentsDir`, to be dropped once no such site is edited). `edit.js` passes the same root to the
  prefetch. The extension carries no component of its own.
- **Sites.** `scripts/useRelease.js` adds `@fluid-project/fluid-components` to a site depending on wend which lacks it,
  and `updatePeers.js` labels it. `packages/wend-test-site` depends on it. A site's host document importing a component,
  e.g. ponder's `%infusion-6/src/components/sfc/fluid-liveExample.vue`, must be repointed by hand to
  `%fluid-components/sfc/fluid-liveExample.vue`, and declare `<fluid-module id="fluid-components"
  src="../node_modules/@fluid-project/fluid-components/">` - ponder's `wend/site.html` does so today.
- **social.wiki** declares `fluid-components` in its page, names its boot scripts and imports by it, and publishes it
  at its own CDN tag (`--components-cdn`, `hydrate.defaultComponentsCdn`). `mypage-hydrated.html` and
  `mypage-published.html` were regenerated - the latter at this checkout's localhost roots, as it was before.
- **Docs.** build.js copies `packages/fluid-components` to `docs/packages/fluid-components`, where the demos find it.
  `docs/` itself was not rebuilt.
- **Versions.** fluid-components is 1.0.0, its peer `infusion-6 >=6.9.0` - to be raised to the Infusion release which
  carries `fluid.templateFilter`, since the editor it holds needs it. No version was bumped.

### 5.1 Checked

- `npm test`: 2813/2813. `npm run test:browser-qunit`: 477/477. `npm run test:browser`: 63/63 demo steps,
  compose-edit's self-editing included.
- The MyPage test, published page included, with fluid-components overridden by the host's checkout and named at its
  own CDN root.
- `npm run test:extension`: 17 scenarios, 368 checks, built with this checkout (wend finds the components in
  `packages/fluid-components`).
- `npm run test:packed`: the same, against `wend-test-site` installed from the packed tarballs, fluid-components'
  among them (wend finds it beside the installed Infusion).
- ESLint clean on everything touched. Not done: `npm install` to link the new workspaces in `node_modules`, a rebuild
  of `docs/`, and any change to the sites beside this checkout, e.g. ponder.
