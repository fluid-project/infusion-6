# Profiling the pause on "Edit in Infusion"

Status: profiled, and the loading changed in the working tree, 2026-12-09. Measured with the extension's test harness
(`extension/test/harness.js`) against the mock GitHub, hosting ponder (`siteDir`) as well as `packages/wend-test-site`,
in Chrome for Testing - the scripts used are in the session's scratchpad, not committed.

## 1. Summary

The pause is dominated by network round trips, not by the IL framework. A published page is static until the extension
activates, which then loads and boots Infusion, the page's tree and the editor. On ponder's home page that is **138
requests, 3.7 MiB** (uncompressed, as the mock serves it). They were fetched in **33 sequential waves**, so the pause
scales with round-trip time:

| ponder home page | before | after |
|---|---|---|
| activation, no emulated latency | 430-480 ms | 385-410 ms |
| activation, 50 ms emulated latency | ~3.5 s | ~1.7 s |
| sequential waves of requests (50 ms) | 33 | 3-5 |

CPU time is about 300 ms of script on the home page (240 components, about 10,000 cell runs), spread thinly across
the framework's machinery. No one cell or function dominates, which confirms earlier findings. It was not reduced
appreciably.

## 2. Where the waves came from

1. **Scripts loaded one at a time.** `bridge.ops.load` (the site's markdown renderer: markdown-it, its plugins,
   highlight, KaTeX, wend's pipeline) and the framework loop in `bridge.migrate` (9 Infusion core files, then
   `pageBoot.js`) each awaited one script before inserting the next. That was about 19 round trips before the page's
   model was even requested. `bridge.bootEditor` (fluid-lint, fluid-staticEditing) and `bridge.loadBlockEditor` (the
   serializer, then `fluid-blockEditor.vue`) did the same.
2. **Steps discover what they need late.** The page's model is fetched only once `pageBoot.js` has run. The editor's
   files are requested only once migration finishes.
3. **The YAML parser is an unbundled ES module graph.** Imported by `bridge.setHeldPosts` as the editor first renders,
   about 70 files arrived in about 9 levels of import discovery.
4. **SFCs load lazily.** The theme's SFCs come in one wave once the page tree boots, then a second wave (e.g.
   `beautifulWend-tags.vue`) once the components using them render. The editor's SFCs (tooltip, layer picker, resize
   bar, popper) follow similarly.

## 3. Changes (extension, wend-theme-beautiful)

- `bridge.loadScript` inserts scripts with `async = false`. Scripts inserted together are then fetched in parallel but
  run in the order inserted. `ops.load`, `migrate`, `bootEditor` and `loadBlockEditor` insert their scripts together
  (`Promise.all`) rather than awaiting each, so execution order is unchanged.
- A new bridge request, `prefetch`, sent by `edit.boot` before any other step and awaited by none, preloads
  (`<link rel="preload">`) what boot will fetch:
  - the renderer's scripts, Infusion's core files and `pageBoot.js`, any already in the page passed over;
  - the page's model, as `fetch`, `crossorigin="anonymous"`, matching `pageBoot.js`'s `fetch`;
  - `fluid-withEditing.js`, `fluid-lint.js`, `fluid-staticEditing.js`, `fluid-sourceView.vue`, `fluid-staticEditor.vue`,
    and with blocks `fluid-markdownSerializer.js` and `fluid-blockEditor.vue`.
  It also starts `import()` of the YAML parser, which `setHeldPosts` then awaits rather than importing afresh.
- `beautifulWend.formatDate` keeps one `Intl.DateTimeFormat` per language rather than calling `toLocaleString`, which
  makes a formatter each call. This saves about 5 ms on the home page's ten previews.

No preload goes unused on the home page, a post or a list page (Chrome warns of one within seconds; none is logged).
`npm run test:extension` passes, 17 scenarios with 364 checks, as do `npm test` and `npm run test:server`.

These need releases of Edit in Infusion (1.0.16) and wend-theme-beautiful (1.4.1).

## 4. CPU: what the profile shows

On the home page, about 300 ms of script:
- **`fluid.cell.stabilize`** and the cell machinery account for about 175 ms inclusive. By cell, the largest kind is
  `fluid.listViewTree` at 19 ms; nothing else exceeds 10 ms. Over 10,000 cell runs for 240 components, about 40 each:
  `$sitedRef`, flattened arguments, context resolution, merging, instance computation, effect scheduling, DOM binding.
- **`fluid.possiblyRenderError`** shows 32 ms inclusive, but it is not extra work. It reads `vTree`, which is where
  each view's tree is first computed; rendering would compute it anyway.
- **Layers arriving late cause re-merges.** There are 326 instance computations for 240 components. A component whose
  layer's SFC has not arrived merges with the layer pending, then again once the layer store defines it. Each post
  preview's `tags` merges three times, waiting on `beautifulWend.tags`. Avoiding this would need a page's SFCs to be
  known and loaded before its tree is booted, e.g. by recording the SFCs each page uses in its provenance at build
  time and preloading those.
- **fluid-lint** accounts for about 50 ms, mostly evaluating and starting its 654 KiB CodeMirror bundle.
- **Compilation** (`(program)`) accounts for about 50 ms, scaling with the 3.7 MiB of script.

## 5. Further changes (wend)

**A page's SFCs before its tree boots.** `pageBoot.js` already loaded the files of `slice.layers` before booting, so
that the tree's first rendering is its last. But the build formed that list only from the layer inputs its trace
reached. The trace walks upstream from the page's effects, and doesn't reach the layers of every component, e.g. the
tags of each post preview, or the big-image header. Those layers' SFCs then arrived in a second wave, and every component
bearing them merged twice. `wend.trace.pageModel` now adds the layers borne by every component of the document's tree
as it stands once rendered (`wend.trace.documentLayers`). On ponder's home page `slice.layers` grows from 41 to 43
(`beautifulWend.tags`, `beautifulWend.header.bigimg`). Those SFCs join the first wave, each preview's tags merges once,
and instance computations fall from 326 to 305.

**The YAML parser as one module.** `packages/wend/scripts/bundleYaml.mjs` (`npm run bundle-yaml` in wend, with the
root's esbuild) bundles yaml's browser build into `packages/wend/lib/yaml-<version>/index.js`: 103 KB, minified, and
committed like fluid-lint's bundle. `wend.trace.yamlBuild` publishes it as `js/fluid-markdown/yaml-<version>-bundled/`.
The suffix makes a site that published the unbundled tree under `yaml-<version>` replace it; the old directory is pruned
as no page names it. Its version is wend's own dependency on yaml, the one the build reads front matter with.

| ponder home page, built with this checkout's wend | 50 ms emulated latency | no latency | requests |
|---|---|---|---|
| before any change | ~3.5 s | 430-480 ms | 138 |
| after §3 | ~1.7 s | 385-410 ms | 138 |
| after §5 | ~1.3 s | ~355 ms | 67 |

The extension's mock links a site's own `node_modules` when it has one (`mockGitHub.copyTree`). Measuring ponder there
builds it with ponder's installed wend, not the checkout's, so §5 was measured on a copy of ponder whose `node_modules`
links to Infusion's root.

`npm test`, `npm run test:server` and `npm run test:extension` (17 scenarios, 364 checks) pass, and lint is clean.
These need a release of wend (1.4.10), and sites rebuilt with it.

## 6. Remaining candidates

1. **Payload.** Several of the renderer's scripts are unminified: markdown-it-attrs is 373 KB, KaTeX 277 KB. With the
   framework's own files, that is about 3.4 MiB before compression. GitHub Pages compresses, which helps on the wire but
   not with parse and compile time.
2. **The editor's own SFCs** (tooltip, layer picker, resize bar, popper) still load a wave or two after the editor's
   first script. They could be prefetched like the rest.
3. **Reduce IL bookkeeping per component.** About 40 cell runs each is the framework's design. Reducing it is the
   radical rewrite the question set aside.
