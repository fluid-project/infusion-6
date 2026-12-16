# fluid-components

Infusion 6's components, released apart from the framework as `@fluid-project/fluid-components`, so that a change to
one of them does not bump Infusion. A page declares them as a module, e.g.

    <fluid-module id="fluid-components" src="../node_modules/@fluid-project/fluid-components/"></fluid-module>
    <fluid-import src="%fluid-components/sfc/fluid-liveExample.vue"></fluid-import>

| Directory | What |
|---|---|
| `staticEditing/` | Editing a page in place: the block editor, its markdown serializer, the editing panel and its source view, `fluid.withEditing`, and the "Ask me anything" panel of the editor. Loaded into a page by the "Edit in Infusion" extension from the site's own copy, which wend publishes, by the entry points of `editorEntries.json5` |
| `edit/` | The in-browser editor of a page's layers and substrate, `fluid.edit` - declared to a page as its own module, `<fluid-module id="fluid-edit" src=".../fluid-components/edit/">`, beside `fluid-components`, which it needs for the resize bar |
| `askAnything/` | The "Ask me anything" panel, and Infusion's protocol of conversing with a model about an arena, `fluid-ai.js` and `fluid-ai-arena.js` |
| `sfc/` | The resize bar, the layer picker and the live example |
| `tooltip/` | Tooltips, by Popper |

Files here refer to one another by relative path, and to Infusion's own, e.g. its libraries, by `%infusion-6/...`. Each
component declares every file it relies on - by its SFC's `<script src>`, `<style src>` and `<fluid-import>`, or for any
other, e.g. an image it shows, by writing it as `%fluid-components/...` - so that what a page needs may be found by
following them from what it imports. `editorEntries.json5` names the entry points of editing a page in place: for each layer
an editing client demands, the file defining it. wend publishes them, with all they rely on, beside a site, and names
them in each page's provenance - see `dependencyClosure` in wend's `js/trace.js`. The
package's `peerDependencies` name the least Infusion it needs - raised with a change here which uses something newer in
the framework. Its tests are still Infusion's, in `tests/framework-tests/components/`, run by `npm test`.

Released by `npm run release` as a workspace of this repository, tagged `@fluid-project/fluid-components@<version>`,
and also `fluid-components-<version>`, the tag by which jsDelivr serves it to a published page - see
`scripts/releaseAssets.js` `cdnTagOf`, and a-scratch/reports/separately-versioned-components.md.
