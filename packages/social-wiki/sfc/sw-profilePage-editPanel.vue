<script>
"use strict";

// The panel editing the page as source, disclosed beside the page from "Edit source" whilst its owner edits it live -
// as the panel of "Edit in Infusion" is beside a wend page (fluid-staticEditor.vue). It is rendered outside the page's
// <body>, into a container of its own which the page makes beside it (sw.profilePage.makePanel), and docked there by
// the `fl-docking-area-mode` of the root element, the body scrolling within its share, a fluid.resizeBar setting the
// panel off - see sw.profilePage.dock. It holds the source of the page's materials - its header, its columns and its
// styles - and of its SFCs, chosen by tabs, and, popped out from the sparkles at its foot, "Ask me anything", conversing
// with an AI about the page and its widgets, loaded as it is first opened - see sw.profilePage.ai
fluid.def("sw.profilePage.editPanel", {
    $layers: "fluid.component",
    // {Element} The container beside the page's body into which the panel renders - supplied by the page
    panelContainer: null,
    // Whether "Ask me anything" is disclosed, and whether it is shown - shown as it is opened, hidden once closed
    aiOpen: false,
    aiHidden: true,
    toggleAI: "$method:sw.profilePage.ai.toggle({self}, {profilePage})",
    // Where the page's modules are bound - each at the root it was acquired from, and whether a host on this machine
    // overrode it - see ../js/swDevHost.js
    moduleRoots: "$compute:sw.profilePage.moduleRoots()",
    // The markdown, or other text, of the material or SFC chosen - see sw.profilePage.showLayoutSource
    layoutSource: {
        $component: {
            $layers: "fluid.sourceView"
        }
    },
    sourceTabList: {
        $component: {
            $layers: "sw.profilePage.sourceTab",
            $for: {source: "{profilePage}.sourceTabs", valueAs: "tab"}
        }
    },
    view: {
        $component: {
            targetContainer: "{editPanel}.panelContainer"
        }
    }
});

/**
 * Describe where the page's modules are bound, e.g. "infusion-6 @6.8.0 · social-wiki @6.8.0", or the root of a
 * checkout overriding one, marked as such
 * @return {String} The description
 */
sw.profilePage.moduleRoots = function () {
    const overrides = window.fluidModuleOverrides || {};
    return ["infusion-6", "social-wiki"].filter(name => fluid.module.modules[name]).map(name => {
        const url = fluid.module.modules[name].url;
        const ref = /cdn\.jsdelivr\.net\/gh\/[^@]+@([^/]+)/.exec(url);
        return name + " " + (ref ? "@" + ref[1] : url) + (overrides[name] ? " (overridden here)" : "");
    }).join(" · ");
};

fluid.registerNamespace("sw.profilePage.ai");

// The share of the panel's height which "Ask me anything" takes as it is first opened
sw.profilePage.ai.basis = "45%";

/**
 * Open "Ask me anything" from the sparkles at the panel's foot, or close it into them. It is made once, the first time
 * it is opened, and thereafter only shown and hidden, keeping its conversation
 * @param {Object} panel - The edit panel
 * @param {Object} page - The profile page
 * @return {Promise} Resolves once it is shown, or hidden
 */
sw.profilePage.ai.toggle = async function (panel, page) {
    const open = !fluid.peekMember(panel, "aiOpen");
    panel.aiOpen = open;
    panel.aiHidden = !open;
    fluid.cell.stabilize();
    if (open) {
        const element = fluid.unwrapProxy(fluid.peekMember(panel, "panelContainer"));
        const unwrapped = fluid.unwrapProxy(panel);
        if (!unwrapped.aiMade) {
            unwrapped.aiMade = sw.profilePage.ai.make(element, page);
        }
        try {
            await unwrapped.aiMade;
        } catch (error) {
            unwrapped.aiMade = null;
            panel.aiOpen = false;
            panel.aiHidden = true;
            fluid.cell.stabilize();
            fluid.log("Ask me anything can't be opened: ", error);
        }
    }
};

/**
 * Make "Ask me anything" and the bar setting it off from the source above it - loading its SFCs from Infusion's own,
 * with the machinery of conversing, and an assistant conversing about the page
 * @param {Element} element - The panel's element
 * @param {Object} page - The profile page
 * @return {Promise<Object>} Resolves `{component, bar}` once made
 */
sw.profilePage.ai.make = async function (element, page) {
    fluid.loadImportMap({
        "fluid.staticEditing.askAnything": {path: "%infusion-6/src/components/staticEditing/sfc/fluid-editAskAnything.vue"}
    }, document);
    await fluid.cell.waitFor(fluid.subscribeDocToInjections("fluid.staticEditing.askAnything", document));
    // The panel it imports brings the machinery of conversing - fluid-ai.js and fluid-ai-arena.js
    await fluid.cell.waitFor(fluid.subscribeDocToInjections("fluid.askAnything", document));
    // A page in social.wiki holds no key of a local service beside it
    fluid.ai.localService.keyUrl = null;
    sw.profilePage.ai.defineLayers();
    sw.profilePage.ai.assistant = sw.profilePage.ai.makeAssistant(sw.profilePage.ai.editOf(page));
    const main = element.querySelector(".sw-edit-main");
    const ai = element.querySelector(".sw-edit-ai");
    ai.style.flexBasis = sw.profilePage.ai.basis;
    const component = fluid.initFreeComponent("sw.profilePage.askAnything", {container: ai});
    const bar = fluid.resizeBar({
        before: main,
        after: ai,
        axis: "vertical",
        minBefore: 120,
        minAfter: 160,
        view: {$component: {targetContainer: element.querySelector(".sw-edit-ai-bar"), elideParent: true}}
    });
    await fluid.cell.settle();
    return {component, bar};
};

// The prompt's stanzas for a page of social.wiki, in place of those for a page of wend
sw.profilePage.ai.introduction = `You are an assistant embedded in the live editor of a social.wiki profile page, a \
"MyPage", rendered by Fluid Infusion 6, a framework in which an application is made of named layers of declarative \
configuration which any party may add to or override. The page is its own model: its header and its two columns are \
markdown, which may hold widgets - live Infusion components, each written into the markdown as an element bearing \
\`fluid-layers\`, naming its layers, \`fluid-id\`, its id, and \`fluid-potentia\`, its configuration - and it also \
holds its own Single File Components, defining the layers of its widgets, and a stylesheet of the styles its owner gave \
elements of the page. What the page shows of its owner - their profile, friends, guestbook and mixtapes - is data held \
in Graffiti, rendered by the widgets, and is not part of the page's source. Besides answering the user's questions \
about the page and its widgets, you can reflect on its widgets and alter them - adapting them, composing them and \
creating new ones - by replying with a document in Infusion's Potentia Transmission Format (PTF), which is applied \
directly to the page. The documentation of the framework follows, then the rules for your response and some strategy \
hints, and finally the current state of the page, its widgets and the user's selection.`;

sw.profilePage.ai.placingRules = `## Placing widgets in the page

The workspace ends with a part holding the source the user is editing - one of the page's markdown materials, \
\`header.md\`, \`left.md\` or \`right.md\`, its stylesheet, \`styles.css\`, or one of its SFCs - in which the user's \
cursor is marked by the element <fluid-infusion-cursor/>. A fresh widget is pasted into that source where the cursor \
stands, as a block of its own - several fresh widgets one after another - so that "put a widget here" means at the \
cursor; fresh widgets may be placed only while the user edits a markdown material. The cursor never stands within a \
widget's element. The marker is not part of the page: never write it yourself. Never send a \`markdown\` or \`source\` \
part. Your changes to widgets are written into the markdown for you: a fresh widget is inserted, a widget deleted by \
a \`delete\` part naming its id is removed from it, and a widget altered is written back into it - so never patch a \
widget's element. To change any other text of the source, send a \`patch\` part whose \`Target\` is \`file:\` followed \
by the part's filename, e.g. \`Target: file:left.md\`. Copy each SEARCH text from the source as shown, which may include \
the cursor's or the selection's markers - these are not part of the page, and are dropped from whatever you write. A \
layer you define is added to the page as an SFC of its own, published with it.`;

sw.profilePage.ai.pageHints = `* A widget is laid out by the column holding it, whose width its owner sets, and is \
saved into the page with its live state when the page is published. The page's data is read from Graffiti by the \
page's own layer, sw.profilePage, whose members a widget may refer to as \`{profilePage}\`, e.g. \
\`{profilePage}.displayName\` or \`{profilePage}.profile\`.
* To change how the page looks - its background, fonts or colours - add CSS rules to its own stylesheet, the element \
\`<style id="sw-styles">\` at the end of its head (the source \`styles.css\`), whose rules take precedence over \
those of its SFCs. Leave \`<style id="sw-split">\` holding only the split between the columns.`;

/**
 * Define the layers of the assistant - its system prompt, as for a wend page with the stanzas of this page's in place of
 * its own, and the panel - once the layers they derive from are loaded
 */
sw.profilePage.ai.defineLayers = function () {
    fluid.def("sw.profilePage.ai.systemPrompt", {
        $layers: "fluid.staticEditing.ai.systemPrompt",
        stanzas: {
            introduction: {text: sw.profilePage.ai.introduction},
            placingRules: {order: 35, text: sw.profilePage.ai.placingRules},
            pageHints: {order: 45, text: sw.profilePage.ai.pageHints}
        },
        workspaceCaption: "The following PTF document holds every Infusion widget of the page, with the definitions of the "
            + "layers they use, followed by the source the user edits, marked with the user's cursor or selection:"
    });
    fluid.def("sw.profilePage.askAnything", {
        $layers: "fluid.askAnything",
        assistant: "sw.profilePage.ai.assistant"
    });
};

// The assistant offered to "Ask me anything", made as it is first opened
sw.profilePage.ai.assistant = null;

/**
 * The page as the assistant of wend's editing panel sees its editor - see fluid-editAskAnything.vue: the source view,
 * the path of what it shows, the elements of the blocks holding the page's widgets, and the widgets which may be made
 * @param {Object} page - The profile page
 * @return {Object} `{source, targetPath, blocks, state}`, read as they now stand
 */
sw.profilePage.ai.editOf = function (page) {
    return {
        get source() {
            return fluid.unwrapProxy(fluid.peekMember(page, "editPanel.layoutSource.controller"));
        },
        get targetPath() {
            return sw.profilePage.sourcePathOf(fluid.peekMember(page, "sourceMaterial"));
        },
        get blocks() {
            return ["header", "left", "right"].map(name => fluid.unwrapProxy(fluid.peekMember(page, name + ".view.container")))
                .filter(element => element && !fluid.isUnavailable(element));
        },
        state: {
            widgetLayers: sw.profilePage.widgets.map(widget => ({layer: widget.layer}))
        }
    };
};

/**
 * Add the layers the assistant defined to the page, each as an SFC of its own, so that the page published holds them
 * @param {Object[]} files - The layers, as by fluid.blockEditor.layerFiles - `{layer, kind, text}` each
 */
sw.profilePage.ai.addLayerFiles = function (files) {
    sw.profilePage.addLayerFiles(files);
};

/**
 * Make the bridge through which the assistant reflects on and alters the page - wend's, as fluid-editAskAnything.vue
 * makes it, with the layers defined held in the page rather than in a claim on a repository
 * @param {Object} edit - The page as seen by the assistant - see sw.profilePage.ai.editOf
 * @return {ArenaBridge} The bridge
 */
sw.profilePage.ai.makeBridge = function (edit) {
    const ai = fluid.staticEditing.ai;
    const sentRecord = ai.sentRecordOf(edit);
    const componentsOf = widgets => new Map([...widgets].filter(([, widget]) => widget.component).map(([id, widget]) => [id, widget.component]));
    const isAvailable = (widgets, id) => !!widgets.get(id) && !fluid.isUnavailable(fluid.ptf.componentToShadow(widgets.get(id)).availableInstance.get());
    const gatherWorkspace = function () {
        const widgets = ai.pageWidgets(edit);
        const selected = [...widgets].filter(([, widget]) => widget.record.selectedIsland === widget.island).map(([id]) => id);
        return {
            widgets: [...widgets].map(([id, widget]) => ({id, layerName: widget.island.getAttribute("fluid-layers").split(/\s+/)[0], component: widget.component})),
            selectedIds: selected,
            availableLayers: edit.state.widgetLayers.map(entry => entry.layer)
        };
    };
    const applyPlan = async function (plan) {
        const summary = [], problems = [];
        const widgetChanges = plan.layers.length + plan.deletions.length + plan.updates.length + plan.creations.length > 0;
        if (plan.sourceEdits) {
            const sent = sentRecord.sent();
            const changed = ai.applySourceEdits(sent, plan.sourceEdits, problems);
            if (changed && ai.writeSource(sent, changed)) {
                plan.sourceEdits.forEach(sourceEdit => summary.push(sourceEdit.op === "patch" ?
                    `Patched ${sent.path}, in ${sourceEdit.blocks.length} place${sourceEdit.blocks.length === 1 ? "" : "s"}` :
                    `Replaced the selected text ${sent.selectionId} of ${sent.path}`));
            } else if (changed) {
                problems.push(`The source ${sent.path} has changed since it was sent to you, so your changes to it were not `
                    + "made - tell the user, who may ask again");
            }
        }
        if (widgetChanges && !/\.md$/.test(edit.targetPath)) {
            problems.push("The user is editing no markdown of the page, into which widgets could be written - they must choose "
                + "the header or a column in the source view");
        } else if (widgetChanges) {
            const before = ai.pageWidgets(edit);
            const existingProblems = new Set(fluid.ai.arena.diagnoseAll(componentsOf(before)));
            const constructedIds = new Set();
            const layerFiles = fluid.blockEditor.layerFiles(plan.layers);
            fluid.ai.arena.registerLayers(plan, summary, problems);
            sw.profilePage.ai.addLayerFiles(layerFiles);
            plan.deletions.forEach(id => {
                if (ai.replaceIsland(edit, id, "")) {
                    summary.push(`Deleted widget ${id}`);
                } else {
                    problems.push(`The page holds no widget ${id} to be deleted`);
                }
            });
            for (const change of plan.updates) {
                const widget = before.get(change.key);
                if (change.rebuild) {
                    const {markup, files} = fluid.blockEditor.widgetFromParts(change.parts, edit.source.getText(), change.key);
                    sw.profilePage.ai.addLayerFiles(files);
                    ai.replaceIsland(edit, change.key, markup);
                    constructedIds.add(change.key);
                    summary.push(`Replaced widget ${change.key} with one constructed from layer ${change.layerName}`);
                } else if (widget && widget.component) {
                    await fluid.ai.arena.applyInPlace(widget.component, change.key, change, problems, () => isAvailable(componentsOf(ai.pageWidgets(edit)), change.key));
                    fluid.blockEditor.saveIsland(widget.record, widget.island);
                    summary.push(`Updated widget ${change.key}`);
                } else {
                    problems.push(`The page holds no widget ${change.key}, or it has not yet been constructed, so your parts could not be applied to it`);
                }
            }
            let pos = ai.pastePosition(edit.source, edit.source.view.state.selection.main.head);
            for (const change of plan.creations) {
                try {
                    const {markup, files, id} = fluid.blockEditor.widgetFromParts(change.parts, edit.source.getText());
                    sw.profilePage.ai.addLayerFiles(files);
                    edit.source.insertBetween(markup, pos, edit.source.view.state.doc.lineAt(pos));
                    pos = ai.pastePosition(edit.source, edit.source.view.state.selection.main.head);
                    constructedIds.add(id);
                    summary.push(`Created widget ${JSON.stringify(change.key)} as ${id} from layer ${change.layerName}, pasted at the cursor`);
                } catch (error) {
                    problems.push(`The widget ${JSON.stringify(change.key)} could not be pasted: ${fluid.ai.describeError(error)}`);
                }
            }
            const after = await ai.awaitWidgets(edit, [...constructedIds]);
            [...constructedIds].filter(id => !after.get(id) || !after.get(id).component).forEach(id => problems.push(`The widget ${id} was not rendered by the page`));
            const components = componentsOf(after);
            problems.push(...await fluid.ai.arena.diagnoseSettled(components, constructedIds, existingProblems, id => isAvailable(components, id)));
        }
        return {summary, problems: [...new Set(problems)]};
    };
    return {gatherWorkspace, applyPlan, isReady: () => !!edit.source};
};

/**
 * Make the assistant through which "Ask me anything" reflects on and alters the page
 * @param {Object} edit - The page as seen by the assistant - see sw.profilePage.ai.editOf
 * @return {AIAssistant} The assistant
 */
sw.profilePage.ai.makeAssistant = function (edit) {
    return fluid.ai.arena.makeAssistant(sw.profilePage.ai.makeBridge(edit),
        {promptLayer: "sw.profilePage.ai.systemPrompt", host: fluid.staticEditing.ai.makeHost(edit)});
};
</script>

<template>
    <div class="sw-edit-panel">
        <header class="sw-edit-head"><strong>Edit source</strong>
            <button type="button" class="sw-edit-close" title="Close the source" aria-label="Close the source"
                    @onclick="{profilePage}.togglePanel()">×</button></header>
        <!-- The source view announces what happens in it as events, which bubble to here - see fluid.sourceView.bind -->
        <div class="sw-edit-main" @onfluidsourcechange="{profilePage}.layoutSourceChanged({0})"
             @onfluidsourcedrop="{profilePage}.layoutSourceDrop({0})">
            <div class="source-tabs" role="tablist" @id="sourceTabList"></div>
            <p class="sw-edit-note" hidden="@{{profilePage}.pageDraftHidden}">This edit lies outside the page's materials and
                SFCs, so takes effect only once the page is published or reloaded.</p>
            <div class="layout-source" @id="layoutSource"></div>
        </div>
        <!-- "Ask me anything", set off by a bar sharing the panel's height with the source - made as it is first opened -->
        <div class="sw-edit-ai-bar" hidden="@{aiHidden}"></div>
        <div class="sw-edit-ai" hidden="@{aiHidden}"></div>
        <footer class="sw-edit-foot">
            <button type="button" class="sw-edit-ai-toggle" title="Ask me anything - converse with an AI about this page and its widgets"
                    aria-expanded="@{aiOpen}" @onclick="{self}.toggleAI()"><svg width="16" height="16"
                    viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9zM5 15l.7 1.8 1.8.7-1.8.7L5 20l-.7-1.8-1.8-.7 1.8-.7z"></path></svg>
                <span>Ask me anything</span></button>
            <span class="sw-edit-modules" title="Where the page's modules are loaded from">@{moduleRoots}</span>
        </footer>
    </div>
</template>

<style>
/* The panel is docked beside the page's <body>, outside it, as the panel of "Edit in Infusion" is beside a wend page -
   see fluid-staticEditor.vue. Whilst it is shown, the root element lays out the body, the bar setting the panel off and
   the panel side by side, and the body scrolls within its share. Otherwise both are hidden */
html[fl-docking-area-mode~="edge"] {
    display: flex;
    height: 100vh;
    overflow: hidden;
}

html[fl-docking-area-mode~="edge"] > body {
    flex: 1 1 auto;
    min-width: 0;
    height: 100vh;
    margin: 0;
    box-sizing: border-box;
    overflow-y: auto;
    contain: paint;
}

html:not([fl-docking-area-mode~="edge"]) > .sw-edit-panel,
html:not([fl-docking-area-mode~="edge"]) > .sw-edit-resize-bar {
    display: none;
}

/* Until it is bound as a fluid.resizeBar, a ridge setting the panel off */
.sw-edit-resize-bar {
    flex: 0 0 4px;
    background: rgba(128, 128, 128, 0.35);
}

.sw-edit-panel {
    flex: 0 0 min(40vw, 640px);
    min-width: 0;
    height: 100vh;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 8px;
    box-sizing: border-box;
    padding: 10px 12px;
    background: #fbfbfa;
    color: #1a1a1a;
    border-left: 4px solid #888;
    font: 14px/1.4 system-ui, sans-serif;
    animation: sw-edit-panel-in 0.15s ease-out;
}

@keyframes sw-edit-panel-in {
    from { opacity: 0; }
}

.sw-edit-panel button {
    font: inherit;
    color: inherit;
}

.sw-edit-head {
    display: flex;
    align-items: center;
    gap: 8px;
}

.sw-edit-close {
    margin-left: auto;
    border: 0;
    background: none;
    font-size: 20px !important;
    line-height: 1;
    cursor: pointer;
}

/* What edits the page as source, scrolling within the share of the panel's height which "Ask me anything" leaves it */
.sw-edit-main {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: auto;
}

.sw-edit-panel .source-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
}

.sw-edit-panel .source-tab {
    padding: 2px 8px;
    border: 1px solid #c8ccd2;
    border-bottom: 0;
    border-radius: 4px 4px 0 0;
    background: #eef0f3;
    color: #333;
    cursor: pointer;
    font-size: 12px;
}

.sw-edit-panel .source-tab[aria-pressed="true"] {
    background: #fff;
    color: #111;
    font-weight: 600;
}

.sw-edit-note {
    margin: 4px 0;
    padding: 4px 8px;
    border-left: 3px solid #d69e2e;
    background: #fffaf0;
    font-size: 12px;
}

.sw-edit-note[hidden] {
    display: none;
}

.sw-edit-panel .layout-source {
    flex: 1 1 auto;
    min-height: 0;
    border: 1px solid #c8ccd2;
    background: #fff;
}

.sw-edit-panel .layout-source .cm-editor {
    height: 100%;
    color: #222;
    font-size: 13px;
}

.sw-edit-ai-bar {
    flex: 0 0 4px;
    background: rgba(128, 128, 128, 0.35);
    cursor: row-resize;
}

.sw-edit-ai {
    flex: 0 0 45%;
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
}

.sw-edit-ai-bar[hidden],
.sw-edit-ai[hidden] {
    display: none;
}

.sw-edit-foot {
    display: flex;
    align-items: center;
    gap: 8px;
}

.sw-edit-modules {
    margin-left: auto;
    overflow: hidden;
    color: #718096;
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.sw-edit-ai-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 10px;
    border: 1px solid #a0aec0;
    border-radius: 14px;
    background: #fff;
    cursor: pointer;
}

.sw-edit-ai-toggle[aria-expanded="true"] {
    background: #ebf4ff;
    border-color: #2b6cb0;
    color: #2b6cb0;
}
</style>
