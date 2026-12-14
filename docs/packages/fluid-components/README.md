# fluid-components

Infusion 6's components, released apart from the framework as `@fluid-project/fluid-components`, so that a change to
one of them does not bump Infusion. A page declares them as a module, e.g.

    <fluid-module id="fluid-components" src="../node_modules/@fluid-project/fluid-components/"></fluid-module>
    <fluid-import src="%fluid-components/sfc/fluid-liveExample.vue"></fluid-import>

| Directory | What |
|---|---|
| `staticEditing/` | Editing a page in place: the block editor, its markdown serializer, the editing panel and its source view, `fluid.withEditing`, and the "Ask me anything" panel of the editor. Loaded into a page by the "Edit in Infusion" extension from the site's own copy, which wend publishes - see `editingFiles` in wend's `js/trace.js` |
| `edit/` | The in-browser editor of a page's layers and substrate, `fluid.edit` - declared to a page as its own module, `<fluid-module id="fluid-edit" src=".../fluid-components/edit/">`, beside `fluid-components`, which it needs for the resize bar |
| `askAnything/` | The "Ask me anything" panel, and Infusion's protocol of conversing with a model about an arena, `fluid-ai.js` and `fluid-ai-arena.js` |
| `sfc/` | The resize bar, the layer picker and the live example |
| `tooltip/` | Tooltips, by Popper |

Files here refer to one another by relative path, and to Infusion's own, e.g. its libraries, by `%infusion-6/...`. The
package's `peerDependencies` name the least Infusion it needs - raised with a change here which uses something newer in
the framework. Its tests are still Infusion's, in `tests/framework-tests/components/`, run by `npm test`.

Released by `npm run release` as a workspace of this repository, tagged `@fluid-project/fluid-components@<version>`,
and also `fluid-components-<version>`, the tag by which jsDelivr serves it to a published page - see
`scripts/releaseAssets.js` `cdnTagOf`, and a-scratch/reports/separately-versioned-components.md.
