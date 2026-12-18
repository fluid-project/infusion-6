<!-- What the panel imports, each loaded once its layer is demanded: its source view, the picker of the site's widgets,
     the tooltips of its controls, "Ask me anything" and the bar setting that off - see fluid.staticEditor.makeAI -->
<fluid-import src="fluid-sourceView.vue"></fluid-import>
<fluid-import src="../../sfc/fluid-layerPicker.vue"></fluid-import>
<fluid-import src="../../tooltip/fluid-tooltip.vue" layer="fluid.titleTooltips"></fluid-import>
<fluid-import src="fluid-editAskAnything.vue" layer="fluid.staticEditing.askAnything"></fluid-import>
<fluid-import src="../../sfc/fluid-resizeBar.vue"></fluid-import>

<script>
"use strict";

// The panel editing a statically published page in place, docked beside the page - its content edited in place in the
// page's own blocks (fluid-blockEditor.vue) and as source (fluid-sourceView.vue), its framing, and new posts of a list.
// Made by an editing client, e.g. the "Edit in Infusion" extension's bridge, into a container of its own beside the
// page's <body>, once the page has been made live - its component tree booted over it from the site's own copy of
// Infusion. Whatever else it relies on it imports itself, above. What only the editing client may do - hold claims,
// read the repository and commit to it - is asked of it through the relay - see fluid.staticEditor.send

fluid.def("fluid.staticEditor", {
    $layers: "fluid.component",
    // {Object} The page's provenance record - must be supplied by the creator
    provenance: fluid.unavailable({cause: "Provenance of the page edited not configured", variety: "config"}),
    // {Object} The editing client's configuration - `prefs`, the user's preferences, `pollInterval`, in ms, and
    // `localCopyCheck`, whether a page served locally is told of as a local copy - see fluid.staticEditor.bind
    config: {},
    // What the panel shows, written by its controller - see fluid.staticEditor.bind
    state: {
        $reactiveRoot: {
            hidden: true,
            // "edit", or "local" on a local copy of the site, which is not edited - the panel shows only that it is a
            // local copy, and where it is published - see fluid.staticEditor.showLocalCopy
            mode: "edit",
            localCopyText: "",
            localCopyHref: "",
            localCopyLinkHidden: true,
            // Whether the panel shows the source it edits, so that what drives it may proceed
            ready: false,
            path: "",
            // Where the source edited is shown on GitHub, and the last commit a person made to it - see
            // fluid.staticEditor.showHistory
            pathHref: "",
            updatedHidden: true,
            updatedBy: "",
            updatedByHref: "",
            updatedDate: "",
            updatedHref: "",
            updatedTitle: "",
            status: "",
            statusKind: "",
            // A notice that a base of the site has moved on since it was built, offering to rebuild it
            basesHidden: true,
            basesText: "",
            basesDisabled: false,
            // The notice offering to make a variant of the site - shown at once if the user can't commit to it, and as
            // a variant is made - see fluid.staticEditor.checkAccess
            variantHidden: true,
            variantText: "",
            variantDisabled: false,
            variantMakeHidden: false,
            variantHref: "",
            variantLinkHidden: true,
            stateText: "",
            claimState: "none",
            commitDisabled: true,
            discardDisabled: true,
            // Where the edits held on the site are, while the source the panel edits holds none - see
            // fluid.staticEditor.showHeldElsewhere
            heldElsewhereHidden: true,
            heldElsewhereText: "",
            heldElsewhereHref: "",
            heldElsewhereLinkHidden: true,
            heldElsewhereLinkText: "",
            framingRowHidden: true,
            configHidden: true,
            newHidden: true,
            framing: false,
            sourceHidden: true,
            sourceOpen: false,
            // The site's widgets which may be inserted, as `{layer, note}`, whether published or held in this browser,
            // the one chosen, and whether any are unused - see fluid.staticEditor.refreshWidgets
            widgetLayers: [],
            widgetChoice: "",
            widgetsHidden: true,
            cleanupDisabled: true,
            // Naming the layers it would delete - see fluid.staticEditor.cleanupTitle
            cleanupTitle: "Clean up unused layers",
            // Whether the "Ask me anything" panel is disclosed at the panel's foot - see fluid.staticEditor.toggleAI
            // The logo of the header, beside the editor's own SFCs - see fluid.staticEditor.bind
            logoSrc: "",
            aiHidden: true,
            aiOpen: false,
            // Whether the tabs of the sources opened are shown, and the kind of the one shown - see fluid.staticEditor.renderTabs
            tabsHidden: true,
            tabKind: "",
            // Whether Insert is offered - only once a widget is chosen
            insertDisabled: true
        }
    },
    layerPicker: {
        $component: {
            $layers: "fluid.layerPicker",
            layers: "{staticEditor}.state.widgetLayers",
            choice: "{staticEditor}.state.widgetChoice",
            title: "The site's widgets - choose one to insert, or delete one"
        }
    },
    sourceView: {
        $component: {
            $layers: "fluid.sourceView"
        }
    },
    controller: {
        $bindable: {
            bind: "fluid.staticEditor.bind({self}.state, {self}.sourceView.controller, {self}.view.container, {self}.provenance, {self}.config)",
            unbind: "fluid.staticEditor.unbind({boundValue})",
            // Bound once, since its arguments include the reactive state which it writes
            onceOnly: true
        }
    },
    // Each control of the panel is answered by its controller
    close: "$method:fluid.staticEditor.dock({self}.controller, false)",
    commit: "$method:fluid.staticEditor.commit({self}.controller)",
    discard: "$method:fluid.staticEditor.discardAll({self}.controller)",
    widgetChosen: "$method:fluid.staticEditor.widgetChosen({self}.controller, {0}:event)",
    widgetDelete: "$method:fluid.staticEditor.widgetDelete({self}.controller, {0}:event)",
    insertWidget: "$method:fluid.staticEditor.insertWidget({self}.controller)",
    toggleAI: "$method:fluid.staticEditor.toggleAI({self}.controller)",
    cleanUpLayers: "$method:fluid.staticEditor.cleanUpLayers({self}.controller)",
    framingChanged: "$method:fluid.staticEditor.framingChanged({self}.controller, {0}:event)",
    rebuildBases: "$method:fluid.staticEditor.rebuildBases({self}.controller)",
    makeVariant: "$method:fluid.staticEditor.makeVariant({self}.controller)",
    editConfig: "$method:fluid.staticEditor.editConfig({self}.controller)",
    titleInput: "$method:fluid.staticEditor.titleInput({self}.controller, {0}:event)",
    sourceChanged: "$method:fluid.staticEditor.sourceChanged({self}.controller, {0}:event)",
    sourceCursor: "$method:fluid.staticEditor.sourceCursor({self}.controller, {0}:event)",
    sourcePaste: "$method:fluid.staticEditor.sourcePaste({self}.controller, {0}:event)",
    sourceDrop: "$method:fluid.staticEditor.sourceDrop({self}.controller, {0}:event)",
    sourceSite: "$method:fluid.staticEditor.sourceSite({self}.controller, {0}:event)"
});

// Its logic, fluid.staticEditor, follows:

// The editing of a statically published page in place - the logic of the editing panel, fluid.staticEditor, which
// holds a controller of it made by `fluid.staticEditor.bind`. On a page bearing a Fluid provenance record, written by
// the site's build (wend's js/trace.js), whose component tree has been booted over it from the site's own copy of
// Infusion, it:
//  - shows any claim held on the page's sources over the page, styled by its state, so that an edit appears to have
//    been made at once - the claim's text is given to the page's live components, which render it as the build did;
//  - on activation, opens the panel, editing the source in place in the page's blocks, and as source;
//  - commits a claim on request;
//  - polls the published trace, dropping a claim once the trace records its hash - the site has published it.
// It runs in the page's own world, and holds nothing privileged. What only an editing client may do - hold claims,
// read the repository and commit to it - it asks of the client through the relay: a DOM event
// `fluid.staticEditor.relayRequest` {requestId, type, ...} on the document, answered by
// `fluid.staticEditor.relayReply` {requestId, ok, result | error} - e.g. by the content script of the "Edit in Infusion" extension, which confirms every
// commit with the user itself. The page's migration and rendering are asked of the extension's bridge, which shares
// this world, as `window.fluidEditBridge`.

// The DOM events of the relay to the editing client
fluid.staticEditor.relayRequest = "fluid-edit-relay-request";
fluid.staticEditor.relayReply = "fluid-edit-relay-reply";

// The DOM event, on the document, by which the editing client asks for the panel to be opened
fluid.staticEditor.activateEvent = "fluid-edit-activate";
// Dispatched on the document when a claim is removed from another page - see fluid.staticEditor.claimRemoved
fluid.staticEditor.claimRemovedEvent = "fluid-edit-claim-removed";

/**
 * Ask the editing client for something only it may do, through the relay, unwrapping its reply
 * @param {Object} edit - The controller
 * @param {Object} message - The message, with its `type`, e.g. "claim-get"
 * @return {Promise<Any>} The result of handling it
 */
fluid.staticEditor.send = function (edit, message) {
    const requestId = String(++edit.requestCount);
    return new Promise((resolve, reject) => {
        const listener = event => {
            const reply = JSON.parse(event.detail);
            if (reply.requestId === requestId) {
                document.removeEventListener(fluid.staticEditor.relayReply, listener);
                if (reply.ok) {
                    resolve(reply.result);
                } else {
                    reject(new Error(reply.error || "No reply from the editing client"));
                }
            }
        };
        document.addEventListener(fluid.staticEditor.relayReply, listener);
        document.dispatchEvent(new CustomEvent(fluid.staticEditor.relayRequest, {detail: JSON.stringify({...message, requestId})}));
    });
};

/**
 * Hash text as the site's build hashes its sources - see wend's siteModel.hashText
 * @param {Object} edit - The controller
 * @param {String} text - The text
 * @return {Promise<String>} "sha256-" followed by the hex digest of its UTF-8 encoding
 */
fluid.staticEditor.hashText = (edit, text) => fluid.staticEditor.hashBytes(edit, new TextEncoder().encode(text));

/**
 * Hash bytes as the site's build hashes its static files - see wend's trace.staticHashes
 * @param {Object} edit - The controller
 * @param {Uint8Array} bytes - The bytes
 * @return {Promise<String>} "sha256-" followed by the hex digest of the bytes
 */
fluid.staticEditor.hashBytes = async function (edit, bytes) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return "sha256-" + [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
};

/**
 * Ask the bridge, in this world, to do something to the page - see the extension's bridge.js
 * @param {Object} edit - The controller
 * @param {Object} request - The request, with its `op` and arguments
 * @return {Promise<Any>} The result
 */
fluid.staticEditor.ask = async function (edit, request) {
    const op = window.fluidEditBridge.ops[request.op];
    if (!op) {
        throw new Error("Unknown request " + request.op);
    }
    return op(request);
};

/**
 * The renderer of markdown which the page's provenance names - the site's own pipeline, published by its build,
 * which the page's migration has loaded
 * @param {Object} edit - The controller
 * @return {Promise<Object>} The renderer's record from the provenance, `{scripts, global}`
 */
fluid.staticEditor.loadRenderer = function (edit) {
    const renderer = edit.provenance.renderers && edit.provenance.renderers.markdown;
    return renderer ? Promise.resolve(renderer) :
        Promise.reject(new Error("This page's provenance names no renderer of markdown"));
};

/**
 * Fetch the site's published trace, bypassing caches
 * @param {Object} edit - The controller
 * @return {Promise<Object|null>} The trace, or null if it can't be fetched
 */
fluid.staticEditor.fetchTrace = async function (edit) {
    let togo = null;
    try {
        // Relative to the page's own location, not to any <base> it declares
        const url = new URL(edit.provenance.trace, location.href);
        url.searchParams.set("t", String(Date.now()));
        const response = await fetch(url, {cache: "no-store"});
        togo = response.ok ? await response.json() : null;
    } catch (error) {
        togo = null;
    }
    return togo;
};

/**
 * Mark each block with the claim's state, and label it. Beside the label of an edit not yet committed are its
 * Commit and Discard edits buttons, as in the panel, so that it may be committed or discarded from the page itself
 * @param {Object} edit - The controller
 * @param {String|null} state - The state, or null to clear the marking
 * @param {String} [text] - The label's text
 */
fluid.staticEditor.markBlocks = function (edit, state, text) {
    edit.blocks.forEach(block => {
        const row = block.previousElementSibling && block.previousElementSibling.classList.contains("fluid-edit-label-row") ?
            block.previousElementSibling : null;
        if (state) {
            block.setAttribute("data-fluid-claim-state", state);
            const rowNode = row || fluid.staticEditor.makeLabelRow(edit, block);
            const labelNode = rowNode.querySelector(".fluid-edit-label");
            labelNode.className = "fluid-edit-label fluid-edit-label-" + state;
            labelNode.textContent = text;
            fluid.staticEditor.renderLayerChanges(rowNode, state === "published" ? [] : fluid.staticEditor.layerChanges(edit, edit.claim));
            rowNode.querySelector(".fluid-edit-label-commit").hidden = state !== "uncommitted";
            rowNode.querySelector(".fluid-edit-label-discard").hidden = state !== "uncommitted" && state !== "conflict";
        } else {
            block.removeAttribute("data-fluid-claim-state");
            if (row) {
                row.remove();
            }
        }
    });
};

/**
 * @typedef {Object} LayerChange
 * @property {String} layer - The name of the widget's layer
 * @property {String} change - "added", "modified" or "deleted"
 */

/**
 * The changes a claim holds to the site's widgets - the SFCs among its further files, each added, modified or
 * deleted with it - so that they may be shown with it, though its text, e.g. a page whose only widget is deleted
 * together with its layer, may show nothing of them
 * @param {Object} edit - The controller
 * @param {Claim|null} claim - The claim
 * @return {LayerChange[]} The changes, by layer
 */
fluid.staticEditor.layerChanges = function (edit, claim) {
    const dir = edit.provenance.widgets ? edit.provenance.widgets.dir + "/" : null;
    const files = claim && claim.files ? claim.files : {};
    return dir ? Object.entries(files).filter(([path]) => path.startsWith(dir) && path.endsWith(".vue")).map(([path, file]) => ({
        layer: fluid.fileStemToLayerName(path.substring(dir.length).replace(/\.vue$/, "")),
        change: file.content === null ? "deleted" : file.baseSha ? "modified" : "added"
    })).sort((a, b) => a.layer.localeCompare(b.layer)) : [];
};

/**
 * Show a claim's changes to the site's widgets at the end of the label of its blocks, a tag for each - see
 * layerChanges. The label's text is set afresh before, which removes any shown before
 * @param {Element} row - The row
 * @param {LayerChange[]} changes - The changes
 */
fluid.staticEditor.renderLayerChanges = function (row, changes) {
    let holder = row.querySelector(".fluid-edit-label-layers");
    if (changes.length > 0) {
        if (!holder) {
            holder = document.createElement("span");
            holder.className = "fluid-edit-label-layers";
            row.querySelector(".fluid-edit-label").appendChild(holder);
        }
        holder.replaceChildren(...changes.map(({layer, change}) => {
            const tag = document.createElement("span");
            tag.className = "fluid-edit-label-layer fluid-edit-label-layer-" + change;
            tag.setAttribute("data-layer", layer);
            tag.setAttribute("data-change", change);
            tag.textContent = layer + " " + change;
            tag.title = "The widget layer " + layer + " is " + change + " with this edit";
            return tag;
        }));
    } else if (holder) {
        holder.remove();
    }
};

/**
 * Make the row labelling a block with its claim's state, before the block - the label, and the buttons committing
 * and discarding the edit, which act as the panel's do
 * @param {Object} edit - The controller
 * @param {Element} block - The block
 * @return {Element} The row
 */
fluid.staticEditor.makeLabelRow = function (edit, block) {
    const row = document.createElement("div");
    row.className = "fluid-edit-label-row";
    row.setAttribute("data-fluid-edit-ui", "");
    const label = document.createElement("span");
    label.className = "fluid-edit-label";
    row.appendChild(label);
    const button = (className, text, action) => {
        const node = document.createElement("button");
        node.type = "button";
        node.className = "fluid-edit-label-button " + className;
        node.textContent = text;
        node.addEventListener("click", () => action(edit));
        row.appendChild(node);
    };
    button("fluid-edit-label-commit", "Commit", edit => fluid.staticEditor.actOnPageClaim(edit, fluid.staticEditor.commit));
    button("fluid-edit-label-discard", "Discard edits", edit => fluid.staticEditor.actOnPageClaim(edit, fluid.staticEditor.discard));
    return block.parentNode.insertBefore(row, block);
};

/**
 * Commit or discard the edit of the page's own content, from the buttons beside its label - the panel is turned to
 * that content first, should it be editing another source, e.g. the page's footer
 * @param {Object} edit - The controller
 * @param {Function} action - `fluid.staticEditor.commit` or `fluid.staticEditor.discard`, acting on the source the
 * panel edits
 * @return {Promise} Resolves once it has acted
 */
fluid.staticEditor.actOnPageClaim = async function (edit, action) {
    const path = edit.claim && edit.claim.path;
    if (path && path !== edit.targetPath) {
        await fluid.staticEditor.switchTarget(edit, path);
    }
    if (path) {
        await action(edit);
    }
};

// The label shown on blocks in each state
fluid.staticEditor.stateLabels = {
    uncommitted: "Edited in this browser - not yet committed",
    committed: "Committed - waiting for the site to be rebuilt and published",
    conflict: "Conflict - the source has changed since this edit was begun",
    published: "Published"
};

/**
 * Show a claim over the page's blocks - rendering its text into them, and marking them with its state - or, with
 * no claim, restore the published blocks
 * @param {Object} edit - The controller
 * @param {Claim|null} claim - The claim
 * @return {Promise} Resolves once the claim is shown
 */
fluid.staticEditor.showClaim = async function (edit, claim) {
    edit.claim = claim;
    let message = claim ? claim.message : null;
    try {
        await fluid.staticEditor.showText(edit, claim ? claim.text : null, claim);
    } catch (error) {
        message = String(error.message || error);
    }
    if (claim) {
        fluid.staticEditor.markBlocks(edit, claim.state, fluid.staticEditor.stateLabels[claim.state] + (message ? " - " + message : ""));
    } else {
        fluid.staticEditor.markBlocks(edit, null);
    }
    fluid.staticEditor.updatePanel(edit);
    fluid.staticEditor.updateBadge(edit);
};

/**
 * Tell the extension what the page is showing, for the mark on its icon - whether any claim is held on a source it
 * renders, and whether the editor is open
 * @param {Object} edit - The controller
 */
fluid.staticEditor.updateBadge = function (edit) {
    const claims = fluid.staticEditor.allClaims(edit);
    fluid.staticEditor.send(edit, {type: "fluid-provenance-found", sourcePath: edit.provenance.source ? edit.provenance.source.path : edit.provenance.page,
        claimState: claims.length > 0 ? claims[0].state : null, open: !edit.state.hidden}).catch(() => null);
};

/**
 * Find the record of a source of the page's framing
 * @param {Object} edit - The controller
 * @param {String} path - The source's path
 * @return {Object|undefined} Its record from the provenance, `{path, layer, label, hash}`
 */
fluid.staticEditor.framingOf = (edit, path) => (edit.provenance.framing || []).find(framing => framing.path === path);

/**
 * Find the claim held on a source the page renders
 * @param {Object} edit - The controller
 * @param {String} path - The source's path
 * @return {Claim|null} The claim, or null
 */
fluid.staticEditor.claimOf = (edit, path) => fluid.staticEditor.framingOf(edit, path) ? edit.framingClaims[path] || null :
    fluid.staticEditor.isNewPost(edit, path) ? edit.newClaims[path] || null : edit.claim;

/**
 * Whether a source is a new post, not yet in the repository, of the section a list page lists
 * @param {Object} edit - The controller
 * @param {String} path - The source's path
 * @return {Boolean} `true` if it is
 */
fluid.staticEditor.isNewPost = (edit, path) => !edit.provenance.source && !fluid.staticEditor.framingOf(edit, path) && !!path;

/**
 * List every claim held on a source the page renders
 * @param {Object} edit - The controller
 * @return {Claim[]} The claims
 */
fluid.staticEditor.allClaims = (edit) => [edit.claim, ...Object.values(edit.framingClaims), ...Object.values(edit.newClaims)].filter(claim => claim);

/**
 * Mark the elements rendering a source of the page's framing with its claim's state - or, while the framing is
 * being edited, as editable
 * @param {Object} edit - The controller
 * @param {Object} framing - The source's record from the provenance
 * @return {Promise} Resolves once marked
 */
fluid.staticEditor.markFraming = function (edit, framing) {
    const claim = edit.framingClaims[framing.path];
    // Whilst the panel is closed, the framing is marked only with a claim held on it
    const state = claim ? claim.state : !edit.framingMode || edit.state.hidden ? null : edit.targetPath === framing.path ? "editing" : "editable";
    const label = claim ? framing.label + ": " + fluid.staticEditor.stateLabels[claim.state] + (claim.message ? " - " + claim.message : "") :
        framing.label + (state === "editing" ? " - editing, shared by every page" : " - shared by every page, click to edit");
    // The configuration renders nowhere of its own - its claim is shown in the panel, and on the elements it changes
    // only as they change
    return framing.layer ? fluid.staticEditor.ask(edit, {op: "markLayer", layer: framing.layer, path: framing.path, state, label}).then(count => {
        fluid.staticEditor.anchorFraming();
        // The framing edited is edited in place too, its literal text, beside its source
        fluid.staticEditor.framingInPlace(edit, framing, edit.framingMode && !edit.state.hidden && edit.targetPath === framing.path);
        return count;
    }) : Promise.resolve(0);
};

/**
 * Position relatively, as the anchor of its label, each element marked as rendering framing which the page positions
 * statically - one the page positions itself, e.g. a navbar fixed at the top of the window, keeps its own position,
 * which a relative one would lose, collapsing it into the flow of the page. Elements no longer marked cease to be
 * anchors
 */
fluid.staticEditor.anchorFraming = function () {
    document.querySelectorAll("[data-fluid-framing-anchor]:not([data-fluid-framing])").forEach(element => element.removeAttribute("data-fluid-framing-anchor"));
    document.querySelectorAll("[data-fluid-framing]:not([data-fluid-framing-anchor])").forEach(element => {
        if (getComputedStyle(element).position === "static") {
            element.setAttribute("data-fluid-framing-anchor", "");
        }
    });
};

// The tooltip of text of the framing which its template interpolates, rather than writes, and so is not edited in place
fluid.staticEditor.templatedTitle = "This material is templated, try using \"Ask Anything\" to modify it if you are not happy editing the source template";

/**
 * Make the elements rendering a source of the framing editable in place, or cease to. The text its template writes
 * literally may be typed into, and is written back into the template - see commitFramingText. Text the template
 * interpolates, e.g. "@{author.name}", is shown as such, highlighted and not editable: an element holding any is
 * marked as templated. Each text node records the text it was rendered with, by which its edit is found in the
 * template. Done afresh each time the framing renders, since its rendering may replace what is marked
 * @param {Object} edit - The controller
 * @param {Object} framing - The source's record from the provenance
 * @param {Boolean} on - Whether it is edited in place
 */
fluid.staticEditor.framingInPlace = function (edit, framing, on) {
    document.querySelectorAll("[data-fluid-framing-editable]").forEach(root => {
        if (!on || root.getAttribute("data-fluid-framing") !== framing.path) {
            root.removeAttribute("contenteditable");
            root.removeAttribute("data-fluid-framing-editable");
            root.querySelectorAll("[data-fluid-templated]").forEach(element => {
                ["contenteditable", "data-fluid-templated", "title"].forEach(name => element.removeAttribute(name));
            });
        }
    });
    if (on) {
        document.querySelectorAll(`[data-fluid-framing="${CSS.escape(framing.path)}"]`).forEach(root => {
            // Nodes not of the rendering, e.g. typed before the template was written, are not shown - see sweepUnrendered
            if (fluid.blockEditor && fluid.blockEditor.sweepUnrendered) {
                fluid.blockEditor.sweepUnrendered(root, {kind: "island"});
            }
            root.setAttribute("contenteditable", "true");
            root.setAttribute("data-fluid-framing-editable", "");
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                node.flRenderedText = node.nodeValue;
                delete node.flSourceRange;
                if (node.flBound && node.parentElement !== root) {
                    node.parentElement.setAttribute("contenteditable", "false");
                    node.parentElement.setAttribute("data-fluid-templated", "");
                    node.parentElement.setAttribute("title", fluid.staticEditor.templatedTitle);
                }
            }
        });
    }
};

/**
 * The template of an SFC - its top-level `<template>` block, as Infusion parses the SFC (see `fluid.sfcBlocks`),
 * from its opening tag to its closing tag, which may bear attributes, and which no `<template>` written within a
 * script or a string is taken for
 * @param {String} source - The SFC's text
 * @return {Object|null} `{from, text}` - where it begins in the source, and its text - or null if it has none
 */
fluid.staticEditor.templateOf = function (source) {
    const block = fluid.sfcBlocks(fluid.parseHTMLToTree(source), "template")[0];
    // The block's end is that of its closing tag - its content ends where that tag opens
    const close = block ? source.lastIndexOf("</", block.end) : -1;
    return block && close >= block.start ? {from: block.start, text: source.substring(block.start, close)} : null;
};

/**
 * Find the range of the source from which a text node was parsed, as Infusion's renderer records it on the node (see
 * `flTemplateRange` in FluidView.js) - valid only while the source still holds, there, the node's template text,
 * since the range indexes the text as it was last parsed, which typing in the source or the page runs ahead of
 * until the page next renders. A template held other than in an SFC's <template>, e.g. as a string of its layer's
 * definition, is parsed from text other than the source, and its ranges are not found valid
 * @param {Text} node - The text node
 * @param {String} source - The SFC's text, as it now stands
 * @return {Object|null} `{from, to}` - the range of the source holding the node's template text, less any whitespace
 * about it - or null if the node bears no range, or it is no longer valid
 */
fluid.staticEditor.carriedRange = function (node, source) {
    const range = node.flTemplateRange;
    const template = fluid.staticEditor.templateOf(source);
    let togo = null;
    if (range && template && range.start >= template.from && range.end <= template.from + template.text.length &&
        node.flTemplateText !== undefined) {
        const raw = source.substring(range.start, range.end);
        if (fluid.decodeHtmlEntity(raw) === node.flTemplateText && raw.trim() !== "") {
            togo = {from: range.start + raw.length - raw.trimStart().length, to: range.end - (raw.length - raw.trimEnd().length)};
        }
    }
    return togo;
};

/**
 * Find, by search, where in the source of the framing a text node of it is rendered from - the one place in the
 * SFC's template outside its tags at which the node's template text is written, entities and runs of whitespace as
 * the template writes them. A node whose text is found nowhere, or more than once, has no range
 * @param {Text} node - The text node
 * @param {String} source - The SFC's text
 * @param {String} [text] - The text to be found - by default the node's template text, or else its text
 * @return {Object|null} `{from, to}` - the range of its template text in the source - or null
 */
fluid.staticEditor.searchedRange = function (node, source, text) {
    const template = fluid.staticEditor.templateOf(source);
    const sought = (text ?? node.flTemplateText ?? node.nodeValue ?? "").trim();
    let togo = null;
    if (template && sought !== "") {
        const pattern = new RegExp(fluid.staticEditor.templateTextPattern(sought), "g");
        const matches = [...template.text.matchAll(pattern)].filter(match => !/^[^<]*>/.test(template.text.substring(match.index + match[0].length)));
        if (matches.length === 1) {
            togo = {from: template.from + matches[0].index, to: template.from + matches[0].index + matches[0][0].length};
        }
    }
    return togo;
};

/**
 * Find where in the source of the framing a text node of it is rendered from - by the range the renderer recorded
 * on it, while that is valid, or else by searching the template for its text
 * @param {Text} node - The text node
 * @param {String} source - The SFC's text
 * @return {Object|null} `{from, to}` - the range of its template text in the source, less any whitespace about it -
 * or null if it can't be found
 */
fluid.staticEditor.framingRange = (node, source) => fluid.staticEditor.carriedRange(node, source) || fluid.staticEditor.searchedRange(node, source);

/**
 * Find where in the source of the framing a position within one of its text nodes is rendered from - within text
 * written literally, the position matching the characters before it, and within text interpolated from a value,
 * the start of the reference
 * @param {Text} node - The text node
 * @param {Number} offset - The position within its text
 * @param {String} source - The SFC's text
 * @return {Number|null} The position in the source, or null if the node's range can't be found
 */
fluid.staticEditor.framingSourcePosition = function (node, offset, source) {
    const range = fluid.staticEditor.framingRange(node, source);
    let togo = null;
    if (range && node.flBound) {
        togo = range.from;
    } else if (range) {
        const text = node.nodeValue;
        const lead = text.length - text.trimStart().length;
        const before = text.substring(lead, Math.max(lead, offset));
        const sticky = new RegExp(fluid.staticEditor.templateTextPattern(before), "y");
        sticky.lastIndex = range.from;
        const match = before === "" ? null : sticky.exec(source);
        togo = Math.min(range.to, range.from + (match ? match[0].length : 0));
    }
    return togo;
};

/**
 * Show, in the framing edited in place, the text rendered from where the source view's cursor stands - the text
 * node whose template text holds it is highlighted, by the CSS Custom Highlight API, and scrolled into view
 * @param {Object} edit - The controller
 * @param {Number} pos - The cursor's position in the source
 */
fluid.staticEditor.showFramingPosition = function (edit, pos) {
    const root = document.querySelector(`[data-fluid-framing="${CSS.escape(edit.targetPath || "")}"]`);
    let found = null;
    if (root && edit.source && typeof(pos) === "number") {
        const source = edit.source.getText();
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const range = fluid.staticEditor.framingRange(node, source);
            if (range && pos >= range.from && pos <= range.to && (!found || range.to - range.from < found.range.to - found.range.from)) {
                found = {node, range};
            }
        }
    }
    if (typeof(CSS) !== "undefined" && CSS.highlights) {
        if (found) {
            const range = document.createRange();
            const text = found.node.nodeValue;
            range.setStart(found.node, text.length - text.trimStart().length);
            range.setEnd(found.node, text.trimEnd().length);
            CSS.highlights.set("fluid-framing-cursor", new Highlight(range));
            const bounds = range.getBoundingClientRect();
            if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
                found.node.parentElement.scrollIntoView({block: "center", behavior: "smooth"});
            }
        } else {
            CSS.highlights.delete("fluid-framing-cursor");
        }
    }
    edit.framingCursorNode = found ? found.node : null;
};

/**
 * Respond to the selection of the page moving - one within the framing edited in place moves the source view's
 * cursor to where the text selected is rendered from. A selection within templated text, which can't be typed into,
 * stands at the start of its reference
 * @param {Object} edit - The controller
 */
fluid.staticEditor.onFramingSelection = function (edit) {
    const selection = document.getSelection();
    const anchor = selection && selection.rangeCount > 0 ? selection.anchorNode : null;
    const root = anchor ? (anchor.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor).closest("[data-fluid-framing-editable]") : null;
    if (root && root.getAttribute("data-fluid-framing") === edit.targetPath && edit.source) {
        let node = anchor;
        let offset = selection.anchorOffset;
        if (node.nodeType !== Node.TEXT_NODE) {
            const walker = document.createTreeWalker(node.childNodes[offset] || node, NodeFilter.SHOW_TEXT);
            node = walker.nextNode();
            offset = 0;
        }
        const pos = node ? fluid.staticEditor.framingSourcePosition(node, offset, edit.source.getText()) : null;
        if (pos !== null) {
            edit.source.showPosition(pos);
            fluid.staticEditor.showFramingPosition(edit, pos);
        }
    }
};

/**
 * What a template reference written in the source the panel edits may name - the contexts in scope of the component
 * rendering it, and the members of each - for completing them as they are typed - see fluid.sourceView's
 * `templateCompletions`. Known only of a source of the framing, whose component the page renders
 * @param {Object} edit - The controller
 * @return {Object|null} `{contexts(), members(context)}` - the names of the contexts in scope, and the members, as
 * `{name, detail}`, of a context, or of the component itself for null - or null if no component renders the source
 */
fluid.staticEditor.templateScope = function (edit) {
    const target = fluid.staticEditor.target(edit);
    const framing = target && target.framing;
    const root = fluid.globalInstantiator && fluid.globalInstantiator.rootComponent;
    const component = framing && framing.layer && root ? fluid.queryILSelector(root, framing.layer).find(one => !fluid.isUnavailable(one)) : null;
    const shadow = component ? component[fluid.metadataSymbol] : null;
    return shadow ? {
        contexts: () => fluid.staticEditor.scopeContexts(shadow),
        members: context => {
            const rec = context === null ? null : shadow.ownScope[context];
            const scoped = context === null || context === "self" ? shadow : rec ? rec.value : null;
            return scoped ? fluid.staticEditor.scopeMembers(scoped) : [];
        }
    } : null;
};

/**
 * The names of the contexts in scope of a component, as its template's references `@{{context}.path}` resolve them
 * @param {Shadow} shadow - The component's shadow
 * @return {String[]} The names, sorted, "self" amongst them
 */
fluid.staticEditor.scopeContexts = function (shadow) {
    const names = new Set(["self"]);
    // A scope holds its parent's as its prototype - each name in any is in scope
    for (const name in shadow.ownScope) {
        if (typeof(name) === "string" && !name.startsWith("$")) {
            names.add(name);
        }
    }
    return [...names].sort();
};

// How deep the members of a component are offered for completing a template's references, e.g. "author.name"
fluid.staticEditor.scopeDepth = 2;

/**
 * Describe a value for completing a reference to it - its text, or what kind of value it is
 * @param {any} value - The value
 * @return {String} The description
 */
fluid.staticEditor.describeValue = function (value) {
    const text = typeof(value) === "string" ? JSON.stringify(value) : typeof(value) === "number" || typeof(value) === "boolean" ? String(value) :
        Array.isArray(value) ? "array of " + value.length : value === null ? "null" : typeof(value) === "object" ? "object" : typeof(value);
    return text.length > 40 ? text.substring(0, 39) + "…" : text;
};

/**
 * The members of a component which its template, or another's, may refer to - each top-level member its layers
 * define, other than the framework's own, and the members of those holding plain objects, to `scopeDepth`
 * @param {Shadow} shadow - The component's shadow
 * @return {Object[]} `{name, detail}` for each - its path, e.g. "author.name", and a description of its value
 */
fluid.staticEditor.scopeMembers = function (shadow) {
    const togo = [];
    const visit = (path, value, depth) => {
        const plain = value !== null && typeof(value) === "object" && !Array.isArray(value) && !fluid.isComponent(value) && !fluid.isSignal(value) &&
            Object.getPrototypeOf(value) === Object.prototype;
        togo.push({name: path, detail: fluid.staticEditor.describeValue(value)});
        if (plain && depth < fluid.staticEditor.scopeDepth) {
            Object.keys(value).filter(key => !key.startsWith("$")).forEach(key => visit(path + "." + key, value[key], depth + 1));
        }
    };
    Object.keys(shadow.layerMap || {}).filter(key => !key.startsWith("$") && !fluid.staticEditor.frameworkMembers.has(key)).sort().forEach(key => {
        let value;
        try {
            value = fluid.deSignal(fluid.getForComponent(shadow, key));
        } catch (error) {
            value = undefined;
        }
        if (typeof(value) !== "function") {
            visit(key, value, 1);
        }
    });
    return togo;
};

// Members which every component has of the framework, not offered for completing a template's references
fluid.staticEditor.frameworkMembers = new Set(["view", "template", "container", "elideParent", "events", "targetContainer"]);

/**
 * Respond to text typed into the framing edited in place - it is written back into the template a moment after the
 * typing stops, as text typed into the page's blocks is
 * @param {Object} edit - The controller
 * @param {InputEvent} event - The input
 */
fluid.staticEditor.onFramingInput = function (edit, event) {
    const root = event.target && event.target.closest ? event.target.closest("[data-fluid-framing-editable]") : null;
    if (root) {
        clearTimeout(edit.framingInputTimer);
        edit.framingInputTimer = setTimeout(() => fluid.staticEditor.commitFramingText(edit, root)
            .catch(error => fluid.staticEditor.setError(edit, error)), 400);
    }
};

// The entities by which a template may write characters, beside their numeric forms
fluid.staticEditor.namedEntities = {"\u00a0": "nbsp", "\u00a9": "copy", "\u2022": "bull", "&": "amp", "<": "lt", ">": "gt",
    "\"": "quot", "'": "apos", "\u2014": "mdash", "\u2013": "ndash", "\u00ae": "reg", "\u2122": "trade", "\u2026": "hellip"};

/**
 * Make the pattern of the regular expression matching text as a template may write it - each character as itself or
 * as an entity, and each run of whitespace as any run of whitespace, as the template's markup may break its lines
 * @param {String} text - The text, as rendered
 * @return {String} The pattern
 */
fluid.staticEditor.templateTextPattern = function (text) {
    return [...text.replace(/[ \t\r\n]+/g, " ")].map(char => {
        let togo;
        if (char === " ") {
            togo = "\\s+";
        } else {
            const code = char.codePointAt(0);
            const named = fluid.staticEditor.namedEntities[char];
            const forms = [char.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"), "&#" + code + ";", "&#x" + code.toString(16) + ";", ...(named ? ["&" + named + ";"] : [])];
            togo = "(?:" + forms.join("|") + ")";
        }
        return togo;
    }).join("");
};

/**
 * Write text as a template's markup holds it - its markup characters, and non-breaking spaces, as entities
 * @param {String} text - The text
 * @return {String} The markup
 */
fluid.staticEditor.templateText = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\u00a0/g, "&nbsp;");

/**
 * Write the text typed into the framing edited in place back into its template - each text node whose text differs
 * from that it was rendered with is found in the template's markup by the range the renderer recorded on it, while
 * the source still holds its text there, or else by searching for what it was rendered with, and the part of it
 * which changed is replaced. The source as rewritten is then the edit of the source, as one typed into its view. A
 * text which can't be found exactly once in the template is not written, and the user told to edit the source
 * @param {Object} edit - The controller
 * @param {Element} root - The element rendering the framing
 * @return {Promise} Resolves once the template is written
 */
fluid.staticEditor.commitFramingText = async function (edit, root) {
    const path = root.getAttribute("data-fluid-framing");
    if (path === edit.targetPath && edit.source) {
        root.normalize();
        const source = edit.source.getText();
        const template = fluid.staticEditor.templateOf(source);
        const problems = [];
        // Each node's change, as an edit of the source as it now stands - applied once all are found, from the last
        const edits = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node && template !== null; node = walker.nextNode()) {
            // Compared less the whitespace about them, which is the template's layout - the page collapses, or drops,
            // it as it is typed into, and the template keeps its own
            const was = node.flRenderedText === undefined ? undefined : node.flRenderedText.trim();
            const now = node.nodeValue.trim();
            if (was !== undefined && was !== now && !node.flBound) {
                // The part which changed, between what is common to the start and the end of the text
                let prefix = 0;
                while (prefix < was.length && prefix < now.length && was[prefix] === now[prefix]) {
                    ++prefix;
                }
                let suffix = 0;
                while (suffix < was.length - prefix && suffix < now.length - prefix && was[was.length - 1 - suffix] === now[now.length - 1 - suffix]) {
                    ++suffix;
                }
                // Matched against the range of the template's text less the whitespace about it, which is the
                // range found
                const parts = "^(" + fluid.staticEditor.templateTextPattern(was.substring(0, prefix)) + ")(" +
                    fluid.staticEditor.templateTextPattern(was.substring(prefix, was.length - suffix)) + ")(" +
                    fluid.staticEditor.templateTextPattern(was.substring(was.length - suffix)) + ")$";
                // Where the node's text was rendered from - the range the renderer recorded, should the source still
                // hold the node's text there, within which the change is placed exactly; or else the one place the
                // template holds the text, outside its tags
                const carried = fluid.staticEditor.carriedRange(node, source);
                const searched = carried ? null : fluid.staticEditor.searchedRange(node, source, was);
                const range = carried || searched;
                const match = range ? new RegExp(parts).exec(source.substring(range.from, range.to)) : null;
                if (was === "" || !match) {
                    problems.push(JSON.stringify(was.trim().substring(0, 40)));
                } else {
                    const at = range.from + match[1].length;
                    edits.push({from: at, to: at + match[2].length, insert: fluid.staticEditor.templateText(now.substring(prefix, now.length - suffix))});
                    node.flRenderedText = node.nodeValue;
                }
            }
        }
        if (template === null) {
            fluid.staticEditor.setError(edit, "The source has no <template> into which what is typed could be written - edit the source instead");
        } else if (problems.length > 0) {
            fluid.staticEditor.setError(edit, "What was typed into " + problems.join(", ") + " can't be found once in the template - edit the source instead");
        } else {
            const text = edits.sort((a, b) => b.from - a.from).reduce((text, one) => text.substring(0, one.from) + one.insert + text.substring(one.to), source);
            if (text !== source) {
                edit.source.setText(text);
                await fluid.staticEditor.onInput(edit, text);
            }
        }
    }
};

/**
 * Show a claim on a source of the page's framing - the page is migrated, and the claim's text given to the live
 * tree as the SFC defining the framing's layer, so that every component of the layer renders from it - or, with no
 * claim, restore the framing as published
 * @param {Object} edit - The controller
 * @param {Object} framing - The source's record from the provenance
 * @param {Claim|null} claim - The claim
 * @return {Promise} Resolves once the claim is shown
 */
fluid.staticEditor.showFraming = async function (edit, framing, claim) {
    const had = edit.framingClaims[framing.path];
    if (claim) {
        edit.framingClaims[framing.path] = claim;
    } else {
        delete edit.framingClaims[framing.path];
    }
    try {
        if (claim) {
            await fluid.staticEditor.applyFraming(edit, framing, claim.text);
        } else if (had) {
            await fluid.staticEditor.applyFraming(edit, framing, edit.bases[framing.path] ? edit.bases[framing.path].text : had.baseText);
        }
        await fluid.staticEditor.markFraming(edit, framing);
    } catch (error) {
        fluid.staticEditor.setError(edit, error);
    }
    fluid.staticEditor.updatePanel(edit);
    fluid.staticEditor.updateBadge(edit);
};

/**
 * Give the text of a source of the framing to the page's live tree - an SFC's as the definition of its layer, the
 * site's configuration as a patch of the root of the tree
 * @param {Object} edit - The controller
 * @param {Object} framing - The source's record from the provenance
 * @param {String} text - Its text
 * @return {Promise} Resolves once the tree has rendered it
 */
fluid.staticEditor.applyFraming = function (edit, framing, text) {
    return framing.kind === "patch" ? fluid.staticEditor.ask(edit, {op: "setPatch", text}) : fluid.staticEditor.ask(edit, {op: "setLayerSource", layer: framing.layer, text});
};

/**
 * Show a claim on whichever source of the page it is held on
 * @param {Object} edit - The controller
 * @param {String} path - The source's path
 * @param {Claim|null} claim - The claim, or null to show the source as published
 * @return {Promise} Resolves once shown
 */
fluid.staticEditor.showClaimOf = function (edit, path, claim) {
    const framing = fluid.staticEditor.framingOf(edit, path);
    let togo;
    if (framing) {
        togo = fluid.staticEditor.showFraming(edit, framing, claim);
    } else if (fluid.staticEditor.isNewPost(edit, path)) {
        if (claim) {
            edit.newClaims[path] = claim;
        } else {
            delete edit.newClaims[path];
        }
        fluid.staticEditor.updatePanel(edit);
        fluid.staticEditor.updateBadge(edit);
        // Listed, and at its shadow URL rendered, as the site will once it is published - and there, if it is edited
        // in place, its blocks are given its text, as showText gives a page's own blocks the text of its claim
        togo = fluid.staticEditor.showHeldPosts(edit).then(() => {
            // A claim of an edit in place since moved on is not shown - the newer edit's claim follows - see onBlockEdit
            const current = edit.blockEditText === undefined || claim.text === edit.blockEditText;
            if (claim && claim.text === edit.blockEditText) {
                edit.blockEditText = undefined;
            }
            return claim && current && edit.shadowEditing && path === edit.shadowPath ? fluid.staticEditor.setShadowEditing(edit, claim) : null;
        });
    } else {
        togo = fluid.staticEditor.showClaim(edit, claim);
    }
    return togo;
};

/**
 * Show the text of a source in the page's blocks, or with null the blocks as published. The text is given to the
 * live components rendering the blocks, so that Infusion renders them as the build did
 * @param {Object} edit - The controller
 * @param {String|null} text - The text of the source, front matter and all, or null
 * @param {Claim|null} claim - The claim whose text it is
 * @return {Promise} Resolves once the text is shown
 */
fluid.staticEditor.showText = async function (edit, text, claim) {
    if (text !== null && edit.blockEditText !== undefined && text !== edit.blockEditText) {
        // A claim held of an edit in the page which has since moved on - the page already shows the newer edit,
        // whose claim follows - see onBlockEdit
    } else if (text !== null) {
        if (text === edit.blockEditText) {
            edit.blockEditText = undefined;
        }
        // The layers of widgets pasted into the claim, not yet published, are defined first
        await fluid.staticEditor.registerClaimLayers(edit, claim);
        await fluid.staticEditor.ask(edit, {op: "setSource", text});
    } else {
        edit.blockEditText = undefined;
        if (edit.shownText) {
            // The blocks' components were booted from a claim's text - the page as published is restored by reloading
            location.reload();
        }
    }
    edit.shownText = text !== null;
};

/**
 * Define in the page the layers a claim's further files hold - the SFCs of widgets pasted into it, which the site
 * does not publish until the claim is committed
 * @param {Object} edit - The controller
 * @param {Claim|null} claim - The claim
 * @return {Promise} Resolves once defined
 */
fluid.staticEditor.registerClaimLayers = async function (edit, claim) {
    const dir = edit.provenance.widgets ? edit.provenance.widgets.dir + "/" : null;
    const decode = content => new TextDecoder().decode(fluid.staticEditor.decodeBase64(edit, content));
    const layers = dir && claim && claim.files ? Object.entries(claim.files).filter(([path, file]) => path.startsWith(dir) &&
        file.content !== null && /\.(vue|js)$/.test(path)).map(([path, file]) => ({
        layer: fluid.fileStemToLayerName(path.substring(path.lastIndexOf("/") + 1).replace(/\.(vue|js)$/, "")),
        kind: path.endsWith(".vue") ? "sfc" : "js",
        // The claim's layers replace the page's, which are those it was published with
        text: decode(file.content)
    })) : [];
    // Images the claim brings, e.g. dropped, are shown before they are published
    await fluid.staticEditor.previewImages(edit, claim && claim.files || {});
    return layers.length > 0 ? fluid.staticEditor.ask(edit, {op: "registerLayers", layers, override: true}) : 0;
};

/**
 * Store a claim, and show it
 * @param {Object} edit - The controller
 * @param {Claim} claim - The claim
 * @return {Promise<Claim>} The claim as stored
 */
fluid.staticEditor.putClaim = async function (edit, claim) {
    const stored = await fluid.staticEditor.send(edit, {type: "claim-put", claim});
    await fluid.staticEditor.showClaimOf(edit, stored.path, stored);
    return stored;
};

/**
 * Compare the claim with the published trace: drop it if the trace records its hash, and those of its further files,
 * and mark it as in conflict if the trace records neither its hash nor that of its base, i.e. the source was changed
 * by another
 * @param {Object} edit - The controller
 * @param {Object} trace - The published trace
 * @param {Claim} claim - The claim
 * @return {Promise<Boolean>} `true` if the claim has been published
 */
fluid.staticEditor.reconcile = async function (edit, trace, claim) {
    // The hash the trace records of a file - a content file's, or a static file's, e.g. an image's
    const publishedOf = path => trace ? (trace.sources || {})[path] ?? (trace.staticFiles || {})[path] : undefined;
    const published = publishedOf(claim.path);
    // A claim with further files is published once every one of them is - each written as edited, or removed
    const filesPublished = Object.entries(claim.files || {}).every(([path, file]) => file.hash === null ?
        publishedOf(path) === undefined : publishedOf(path) === file.hash);
    let togo = false;
    if (published === claim.hash && filesPublished) {
        await fluid.staticEditor.send(edit, {type: "claim-remove", id: claim.id, reason: "published"});
        togo = true;
    } else if (published !== undefined && published !== claim.baseHash && claim.state !== "conflict") {
        await fluid.staticEditor.putClaim(edit, {...claim, state: "conflict", message: "the published source is neither the one edited nor this edit"});
    }
    return togo;
};

/**
 * Poll the published trace while a claim is committed, until the trace records it
 * @param {Object} edit - The controller
 */
fluid.staticEditor.poll = function (edit) {
    clearTimeout(edit.pollTimer);
    // Any claim held is polled - one shown here may have been committed from another page, e.g. one of the framing
    if (fluid.staticEditor.allClaims(edit).length > 0) {
        edit.pollTimer = setTimeout(() => fluid.staticEditor.pollOnce(edit).catch(error => {
            // Reported, and polled again, should the relay recover
            fluid.staticEditor.setError(edit, error, "The editor can't reach the extension: ");
            fluid.staticEditor.poll(edit);
        }), edit.pollInterval);
    }
};

/**
 * Read once each claim the page holds, and the published trace, as `poll` does each time it fires
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once read, and the next poll set, or the page reloaded should a claim be published
 */
fluid.staticEditor.pollOnce = async function (edit) {
    let published = false;
    // Each claim is read afresh, since another page may have committed, or discarded, it
    for (const claim of fluid.staticEditor.allClaims(edit)) {
        const fresh = await fluid.staticEditor.send(edit, {type: "claim-get", repo: claim.repo, path: claim.path});
        if (!fresh && claim.state === "committed") {
            // Gone once committed - another page showing it found it published first, and dropped it. This page is
            // reloaded too, since shown without its claim it would revert to the page as it loaded, from before the edit
            published = true;
        } else if (!fresh || fresh.state !== claim.state || fresh.hash !== claim.hash) {
            await fluid.staticEditor.showClaimOf(edit, claim.path, fresh || null);
        }
    }
    const trace = await fluid.staticEditor.fetchTrace(edit);
    for (const claim of trace ? fluid.staticEditor.allClaims(edit).filter(one => one.state === "committed") : []) {
        published = await fluid.staticEditor.reconcile(edit, trace, claim) || published;
    }
    if (published) {
        fluid.staticEditor.reloadPublished(edit);
    } else if (!edit.reloading) {
        fluid.staticEditor.poll(edit);
    }
};

/**
 * Show the page's claims as published, and reload it to show the site as rebuilt - once, however many times asked,
 * since both a poll and a notice from another page may find a claim published
 * @param {Object} edit - The controller
 */
fluid.staticEditor.reloadPublished = function (edit) {
    if (!edit.reloading) {
        edit.reloading = true;
        clearTimeout(edit.pollTimer);
        fluid.staticEditor.markBlocks(edit, "published", fluid.staticEditor.stateLabels.published + " - reloading the page");
        setTimeout(() => location.reload(), 1500);
    }
};

/**
 * Respond to the removal of a claim by another page, of which the service worker tells every other page - see
 * "claim-remove" in the extension's background.js. A claim this page shows which was removed as published is
 * published here too, and the page reloads, whatever this page last knew of it - committed or not, since another
 * page may have committed it since this one last polled. One removed as discarded, or moved, is shown gone
 * @param {Object} edit - The controller
 * @param {Object} removal - `{id, reason}` - the claim's key, and why it was removed: "published", "discarded" or "moved"
 * @return {Promise} Resolves once shown
 */
fluid.staticEditor.claimRemoved = async function (edit, removal) {
    const claim = fluid.staticEditor.allClaims(edit).find(one => one.id === removal.id);
    if (claim && removal.reason === "published") {
        fluid.staticEditor.reloadPublished(edit);
    } else {
        if (claim) {
            await fluid.staticEditor.showClaimOf(edit, claim.path, null);
        }
        // Whether anything is left to commit or discard, and where, may have changed with it
        await fluid.staticEditor.refreshClaims(edit);
    }
};

/**
 * The record of the source the panel edits
 * @param {Object} edit - The controller
 * @return {Object|null} `{path, hash, label, framing, creating}` - its path, the hash this page was published from,
 * its label, its framing record if it is a source of the framing, and whether it is a new post, not yet in the
 * repository - or null, on a page with no source of its own, e.g. a list, while nothing is chosen to edit
 */
fluid.staticEditor.target = function (edit) {
    const framing = fluid.staticEditor.framingOf(edit, edit.targetPath);
    let togo = null;
    if (framing) {
        togo = {path: framing.path, hash: framing.hash, label: framing.label, framing, creating: false};
    } else if (edit.creating && edit.targetPath === edit.creating.path) {
        togo = {path: edit.creating.path, hash: null, label: "A new post", framing: null, creating: true};
    } else if (edit.provenance.source && edit.targetPath === edit.provenance.source.path) {
        togo = {path: edit.provenance.source.path, hash: edit.provenance.source.hash, label: "This page's content", framing: null, creating: false,
            // A source the site inherits from one of its bases, not yet its own - see `inherited` in the provenance
            inherited: edit.provenance.source.inherited || null};
    }
    return togo;
};

// The key, in the page's sessionStorage, of whether the editor is open - so that it stays open as the user
// navigates the site in the tab, e.g. from a list to a post
fluid.staticEditor.sessionKey = "fluid-edit-open";

/**
 * Remember, for this tab, whether the editor is open, and whether the framing is being edited
 * @param {Object} edit - The controller
 */
fluid.staticEditor.rememberSession = function (edit) {
    try {
        if (!edit.state.hidden) {
            sessionStorage.setItem(fluid.staticEditor.sessionKey, JSON.stringify({framing: edit.framingMode}));
        } else {
            sessionStorage.removeItem(fluid.staticEditor.sessionKey);
        }
    } catch (error) {
        // A page denying storage forgets the editor on navigating
    }
};

/**
 * Read what was remembered for this tab by rememberSession
 * @return {Object|null} `{framing}` if the editor was open, or null
 */
fluid.staticEditor.recallSession = function () {
    let togo = null;
    try {
        togo = JSON.parse(sessionStorage.getItem(fluid.staticEditor.sessionKey) || "null");
    } catch (error) {
        togo = null;
    }
    return togo;
};

/**
 * Save one of the user's preferences for the panel - kept by the editing client, e.g. in the extension's own
 * storage, since they are its settings, read by every panel on every site, rather than data edited
 * @param {Object} edit - The controller
 * @param {String} key - The preference, e.g. "sourceOpen"
 * @param {Any} value - Its value
 */
fluid.staticEditor.setPref = function (edit, key, value) {
    edit.prefs[key] = value;
    fluid.staticEditor.send(edit, {type: "prefs-set", prefs: edit.prefs}).catch(() => null);
};

/**
 * Fold or unfold the source, as the user last chose - unless the target can only be edited as source: framing, a
 * new post, or content whose blocks can't be, or aren't, edited in the page
 * @param {Object} edit - The controller
 */
fluid.staticEditor.updateSourceOpen = function (edit) {
    const target = fluid.staticEditor.target(edit);
    const needed = !!target && (!!target.framing || target.creating || edit.inPageUnavailable);
    edit.state.sourceHidden = !target;
    edit.state.sourceOpen = needed || !!edit.prefs.sourceOpen;
};

/**
 * Begin editing: open the panel, showing the source it edits. The page is first made live, before the panel is
 * shown, so that it appears once, settled, rather than being withdrawn and restored as the page's tree boots
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once the panel shows its source
 */
fluid.staticEditor.activate = function (edit) {
    edit.activating = (edit.activating || Promise.resolve()).catch(() => null).then(async function () {
        fluid.staticEditor.updateSourceOpen(edit);
        fluid.staticEditor.dock(edit, true);
        await fluid.staticEditor.showTarget(edit);
    });
    return edit.activating;
};

// The months, as the panel's header writes a date
fluid.staticEditor.months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Write a date as the panel's header shows it, in the user's own time - e.g. "25th Nov 2026 14:45"
 * @param {Date} date - The date
 * @return {String} The date written
 */
fluid.staticEditor.formatDate = function (date) {
    const day = date.getDate();
    const suffix = day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th";
    const pad = number => String(number).padStart(2, "0");
    return day + suffix + " " + fluid.staticEditor.months[date.getMonth()] + " " + date.getFullYear() + " " +
        pad(date.getHours()) + ":" + pad(date.getMinutes());
};

/**
 * Find where the source the panel edits lies in a repository - for one inherited from a base, in the base
 * @param {Object} edit - The controller
 * @param {Object} target - The target, as by fluid.staticEditor.target
 * @return {Object} `{repo, ref, path}`
 */
fluid.staticEditor.sourceLocation = function (edit, target) {
    return target.inherited ? {repo: target.inherited.repo, ref: target.inherited.sha, path: target.inherited.path} :
        {repo: edit.provenance.repo, ref: edit.provenance.branch, path: target.path};
};

/**
 * Show, in the panel's header, a link to the source edited on GitHub, and who last changed it and when - the last
 * commit a person made to it, passing over any a bot made, e.g. the site's rebuild. Nothing is shown of a new post,
 * which has no history
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once shown
 */
fluid.staticEditor.showHistory = async function (edit) {
    const target = fluid.staticEditor.target(edit);
    const shown = edit.historyCount = (edit.historyCount || 0) + 1;
    edit.state.updatedHidden = true;
    if (target && !target.creating) {
        const location = fluid.staticEditor.sourceLocation(edit, target);
        edit.state.pathHref = "https://github.com/" + location.repo + "/blob/" + encodeURIComponent(location.ref) + "/" +
            location.path.split("/").map(encodeURIComponent).join("/");
        try {
            const history = await fluid.staticEditor.send(edit, {type: "source-history", ...location});
            // Shown only if the panel still edits the source asked about
            if (shown === edit.historyCount) {
                edit.state.pathHref = history.fileUrl;
                const commit = history.commit;
                if (commit) {
                    const date = new Date(commit.date);
                    Object.assign(edit.state, {
                        updatedBy: commit.login || commit.name,
                        // An author GitHub knows no account of is linked to the commit itself
                        updatedByHref: commit.profileUrl || commit.url,
                        updatedDate: fluid.staticEditor.formatDate(date),
                        updatedHref: commit.url,
                        updatedTitle: commit.sha.substring(0, 7) + " - " + date.toString(),
                        updatedHidden: false
                    });
                }
            }
        } catch (error) {
            // The history can't be read, e.g. offline - the header shows the source's link alone
        }
    } else {
        edit.state.pathHref = "";
    }
};

/**
 * Show the source the panel edits - the claim's text on it, or else the source as it stands in the repository
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once shown
 */
fluid.staticEditor.showTarget = async function (edit) {
    const target = fluid.staticEditor.target(edit);
    edit.state.ready = false;
    edit.state.path = target ? target.path : edit.provenance.page;
    fluid.staticEditor.showHistory(edit);
    edit.state.newHidden = !(target && target.creating);
    fluid.staticEditor.updateSourceOpen(edit);
    await Promise.all((edit.provenance.framing || []).map(framing => fluid.staticEditor.markFraming(edit, framing)));
    fluid.staticEditor.markSourced(edit).catch(error => console.error("Edit in Infusion: what other sources supply can't be marked", error));
    if (!target) {
        fluid.staticEditor.setStatus(edit, (fluid.staticEditor.section(edit) ? "Choose + at the head of the list to write a new post, or click a post to edit it. " : "") +
            ((edit.provenance.framing || []).length ? "Tick \"Also edit framing\" to edit what every page shares." : ""));
    } else {
        const claim = fluid.staticEditor.claimOf(edit, target.path);
        edit.source.setLanguage(target.path);
        if (claim) {
            edit.source.setText(claim.text);
            fluid.staticEditor.setStatus(edit, claim.message || "");
        } else if (edit.bases[target.path]) {
            edit.source.setText(edit.bases[target.path].text);
            fluid.staticEditor.setStatus(edit, "");
        } else {
            await fluid.staticEditor.readTarget(edit, target);
        }
        // The blocks are edited in place once the page is live, unless the repository's source differs from the
        // one the page was published from, which would change the page before any edit
        if (!target.framing && !target.creating && !edit.blockEditing) {
            const base = edit.bases[target.path];
            if (claim || base && base.hash === target.hash) {
                await fluid.staticEditor.setBlockEditing(edit, true);
            } else {
                edit.inPageUnavailable = true;
                fluid.staticEditor.updateSourceOpen(edit);
            }
        }
    }
    fluid.staticEditor.updatePanel(edit);
    // Marked ready once rendered, so that what drives the panel finds it showing what it edits
    await fluid.cell.settle();
    edit.state.ready = true;
    await fluid.cell.settle();
    fluid.staticEditor.holdRoom(edit);
    if (target && !target.framing) {
        fluid.staticEditor.learnSite(edit).then(() => fluid.staticEditor.learnHeadings(edit, edit.source.getText()));
    }
    if (!edit.basesChecked) {
        edit.basesChecked = true;
        fluid.staticEditor.checkBases(edit);
        fluid.staticEditor.checkAccess(edit);
    }
};

/**
 * Read the source the panel edits from the repository, as the base of any edit of it
 * @param {Object} edit - The controller
 * @param {Object} target - The target, as given by fluid.staticEditor.target
 * @return {Promise} Resolves once read, or its failure shown
 */
fluid.staticEditor.readTarget = async function (edit, target) {
    edit.source.setText("");
    fluid.staticEditor.setStatus(edit, "Reading " + target.path + " from " + edit.provenance.repo + " ...");
    try {
        // A source of the framing which the site forks from one of its modules - e.g. its theme's footer - and has
        // not yet forked is read as published, and its first commit creates the fork - see `origin` in the provenance
        const origin = target.framing && target.framing.origin;
        // A source inherited from one of the site's bases is read from the base, at the commit the site was built from,
        // and its first commit likewise creates the site's own copy of it
        const inherited = target.inherited;
        const source = origin ? {text: await (await fetch(new URL(origin, location.href), {cache: "no-store"})).text(), sha: undefined} :
            inherited ? {text: (await fluid.staticEditor.send(edit, {type: "base-read", repo: inherited.repo, ref: inherited.sha, path: inherited.path})).text, sha: undefined} :
                await fluid.staticEditor.send(edit, {type: "source-read", repo: edit.provenance.repo, branch: edit.provenance.branch, path: target.path});
        const hash = await fluid.staticEditor.hashText(edit, source.text);
        edit.bases[target.path] = {text: source.text, sha: source.sha, hash};
        if (edit.targetPath === target.path) {
            edit.source.setText(source.text);
        }
        fluid.staticEditor.setStatus(edit, hash !== target.hash ? "The repository's source differs from the one this page was published from - edits are based on the repository's" :
            target.framing ? "Shared by every page of the site" +
                (origin ? " - the site's own copy of it, " + target.path + ", is made on committing" : "") :
                inherited ? "This page's source is one this site inherits from " + inherited.repo + " - the site's own copy of it is made on committing" : "");
    } catch (error) {
        fluid.staticEditor.setError(edit, error);
    }
};

/**
 * Edit the page's own blocks in place, or cease to - its source is given to them first, so that they know the lines
 * each was rendered from
 * @param {Object} edit - The controller
 * @param {Boolean} on - Whether to edit in place
 * @return {Promise} Resolves once the blocks are edited in place, or not
 */
fluid.staticEditor.setBlockEditing = async function (edit, on) {
    const text = edit.claim ? edit.claim.text : edit.bases[edit.provenance.source.path]?.text;
    let togo = false;
    if (edit.blocks.length > 0 && text !== undefined) {
        if (on && !edit.claim) {
            await fluid.staticEditor.ask(edit, {op: "setSource", text});
        }
        await fluid.staticEditor.ask(edit, {op: "setBlockEditing", on});
        togo = on;
    }
    edit.blockEditing = togo;
    // The page's blocks can't be edited in place, e.g. since it couldn't be made live - the source is shown instead
    edit.inPageUnavailable = on && !togo;
    fluid.staticEditor.updateSourceOpen(edit);
    return togo;
};

/**
 * Receive an edit made in place in one of the page's blocks - the whole source, with the block's lines replaced
 * @param {Object} edit - The controller
 * @param {String} text - The edited source
 */
fluid.staticEditor.onBlockEdit = function (edit, text) {
    // The page's own source, or the post it renders at its shadow URL
    const path = edit.provenance.source ? edit.provenance.source.path : edit.shadowEditing ? edit.shadowPath : null;
    if (path) {
        edit.targetPath = path;
        // The newest edit in the page, which the page already shows - see showText
        edit.blockEditText = text;
        edit.source.setText(text);
        fluid.staticEditor.onInput(edit, text).catch(error => fluid.staticEditor.setError(edit, error, "Your edit could not be held: "));
    }
};

/**
 * Learn the site's pages and images from its published trace, once, so that links typed in the source view may be
 * completed - see fluid-sourceView.vue. Lists' further pages, e.g. "/post/page/2/", are left out
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once learned, or the trace could not be had
 */
fluid.staticEditor.learnSite = function (edit) {
    edit.sitePromise = edit.sitePromise || fluid.staticEditor.fetchTrace(edit).then(trace => {
        if (trace && trace.pages) {
            edit.site = {
                page: edit.provenance.page,
                pages: Object.entries(trace.pages).filter(([path]) => !/\/page\/\d+\/$/.test(path))
                    .map(([path, record]) => ({path, title: record.title, kind: record.kind, source: record.source || null, headings: record.headings || []})),
                // The headings of the page's own source as edited, once learned - see learnHeadings
                ownHeadings: null,
                assets: trace.assets || [],
                // The hashes of the site's static files, so that a pasted widget's layers already held are not written
                staticFiles: trace.staticFiles || {},
                // The site's sources, so that a new post is given a path no other source holds
                sources: Object.keys(trace.sources || {}),
                // The site's widgets, `{path, inherited, uses}` by layer, and the layers each page held as built,
                // with its source, for telling which are unused - see unusedLayers. A site built before they were
                // traced records neither
                widgets: trace.widgets || null,
                pageLayers: Object.values(trace.pages).map(record => ({source: record.source || null, layers: record.layers || []}))
            };
        }
    });
    return edit.sitePromise;
};

/**
 * @typedef {Object} WidgetLayer
 * @property {String} layer - The name of its layer
 * @property {String} path - The path of its SFC in the repository, e.g. "static/sfc/fluid-demos-counter.vue"
 * @property {Boolean} held - `true` if it is held in this browser, by a claim, rather than published by the site
 * @property {Boolean} inherited - `true` if a base of the site holds it, so that it is not the site's own to delete
 * @property {String[]} uses - The layers of the other widgets it names, which it may make or build on
 * @property {Claim} [claim] - For one held, the claim holding it
 */

/**
 * Find the path of a widget's SFC in the repository from its layer, as wend names them
 * @param {Object} edit - The controller
 * @param {String} layer - The layer, e.g. "fluid.demos.counter"
 * @return {String|null} The path, e.g. "static/sfc/fluid-demos-counter.vue", or null if the site holds no widgets
 */
fluid.staticEditor.widgetPath = (edit, layer) => edit.provenance.widgets ? edit.provenance.widgets.dir + "/" + fluid.layerNameToFileStem(layer) + ".vue" : null;

/**
 * List the layers of the widgets which a source holds, as their elements' `fluid-layers` attributes name them - the
 * islands of markdown, as it parses, or the elements of other markup, e.g. an SFC's template, as the browser parses
 * it - so that what is merely written in text, e.g. in a code block, is not taken for a widget
 * @param {String} text - The source
 * @param {String} [path] - The path of its file, by whose extension it is told for markdown - by default it is
 * @param {String} [rendererName] - The global name of the markdown pipeline - by default "wendMarkdown"
 * @return {String[]} The layers, each once
 */
fluid.staticEditor.layersOf = function (text, path, rendererName) {
    const found = new Set();
    const renderer = rendererName || "wendMarkdown";
    // Markdown is parsed as its pipeline parses it, once loaded - until then, as markup, as which its islands parse
    if (text && (!path || /\.md$/.test(path)) && window[renderer] && fluid.blockEditor) {
        fluid.blockEditor.islandsOf(text, renderer).forEach(island => island.layers.forEach(layer => found.add(layer)));
    } else if (text) {
        const holder = document.createElement("template");
        holder.innerHTML = text;
        holder.content.querySelectorAll("[fluid-layers]").forEach(element => element.getAttribute("fluid-layers").split(/\s+/)
            .filter(layer => layer).forEach(layer => found.add(layer)));
    }
    return [...found];
};

/**
 * List the widgets of the site as this browser sees it - those it publishes, less any whose deletion is held, and
 * those held in claims, not yet committed - from the site's trace, and every claim held on its repository
 * @param {Object} edit - The controller
 * @param {Claim[]} claims - Every claim held on the site's repository
 * @return {WidgetLayer[]} The widgets, sorted by layer
 */
fluid.staticEditor.siteWidgets = function (edit, claims) {
    const dir = edit.provenance.widgets ? edit.provenance.widgets.dir + "/" : null;
    const published = edit.site && edit.site.widgets ? edit.site.widgets :
        Object.fromEntries(((edit.provenance.widgets || {}).layers || []).map(widget => [widget.layer, {path: fluid.staticEditor.widgetPath(edit, widget.layer), inherited: false, uses: []}]));
    const files = {};
    // What is pending, not yet in a claim, is the newest of all
    [...claims, {files: edit.pendingFiles, pending: true}].forEach(claim => Object.entries(claim.files || {}).forEach(([path, file]) => {
        if (dir && path.startsWith(dir) && path.endsWith(".vue")) {
            files[path] = {file, claim};
        }
    }));
    const widgets = new Map(Object.entries(published).map(([layer, record]) => [layer, {layer, path: record.path, held: false,
        inherited: !!record.inherited, uses: record.uses || [], topLevel: record.topLevel}]));
    Object.entries(files).forEach(([path, {file, claim}]) => {
        const layer = fluid.fileStemToLayerName(path.substring(dir.length).replace(/\.vue$/, ""));
        if (file.content === null) {
            widgets.delete(layer);
        } else {
            widgets.set(layer, {layer, path, held: true, inherited: false, uses: [], claim: claim.pending ? null : claim,
                text: new TextDecoder().decode(fluid.staticEditor.decodeBase64(edit, file.content))});
        }
    });
    // What those held name is read from their text, against every layer known
    const layers = [...widgets.keys()];
    widgets.forEach(widget => {
        if (widget.text !== undefined) {
            widget.uses = layers.filter(layer => layer !== widget.layer && widget.text.includes("\"" + layer + "\""));
        }
    });
    return [...widgets.values()].sort((a, b) => a.layer.localeCompare(b.layer));
};

/**
 * The layers the site's pages hold as built, other than those of a page whose source is held in a claim, committed
 * or not, or is being edited in the panel - what the claim or the edit holds stands for it instead, since the site
 * has not been built from it yet. A page with no source of its own, e.g. a list of posts, is not counted - what it
 * shows of a widget is drawn from the posts it lists, or from the site's templates, which every page shows
 * @param {Object} edit - The controller
 * @param {Claim[]} claims - Every claim held on the site's repository
 * @return {String[]} The layers
 */
fluid.staticEditor.builtPageLayers = function (edit, claims) {
    const superseded = new Set([...claims.map(claim => claim.path), edit.targetPath].filter(path => path));
    return (edit.site ? edit.site.pageLayers : []).filter(page => page.source && !superseded.has(page.source))
        .flatMap(page => page.layers);
};

/**
 * Determine which of the site's widgets are used nowhere - neither on any page the site publishes, nor in any edit
 * held in this browser, committed or not, nor by any widget which is used, which may make or build on it - and so
 * may be deleted. A page whose source is edited counts by its edit rather than as it was built, so that a widget
 * becomes unused as soon as the last of its uses is deleted from it - see builtPageLayers. One held by a base of the
 * site is not the site's own to delete, and is never listed
 * @param {Object} edit - The controller
 * @param {WidgetLayer[]} widgets - The site's widgets, as by `siteWidgets`
 * @param {Claim[]} claims - Every claim held on the site's repository
 * @return {WidgetLayer[]} Those unused
 */
fluid.staticEditor.unusedLayers = function (edit, widgets, claims) {
    const byLayer = new Map(widgets.map(widget => [widget.layer, widget]));
    const roots = [...fluid.staticEditor.builtPageLayers(edit, claims), ...claims.flatMap(claim => fluid.staticEditor.layersOf(claim.text, claim.path)),
        ...fluid.staticEditor.layersOf(edit.source ? edit.source.getText() : "", edit.targetPath)];
    const used = new Set();
    const reach = layer => {
        if (!used.has(layer)) {
            used.add(layer);
            (byLayer.get(layer) ? byLayer.get(layer).uses : []).forEach(reach);
        }
    };
    roots.forEach(reach);
    return widgets.filter(widget => !used.has(widget.layer) && !widget.inherited);
};

/**
 * The layers a widget's SFC names as those of its own layer, from its text - those of the `$layers` of the
 * definition of the layer it is named for
 * @param {String} text - The SFC's text
 * @param {String} layer - Its layer
 * @return {String[]} The layers its definition names, or an empty array if none is found
 */
fluid.staticEditor.declaredLayers = function (text, layer) {
    const start = text.indexOf("fluid.def(\"" + layer + "\"");
    const def = start === -1 ? "" : text.substring(start);
    const match = /\$layers\s*:\s*(\[[^\]]*\]|"[^"]*")/.exec(def);
    return match ? [...match[1].matchAll(/"([^"]+)"/g)].map(found => found[1]) : [];
};

/**
 * Whether a widget of the site may be inserted into content as a widget of its own - whether its layer reaches
 * fluid.topLevelWidget, rather than being one from which such widgets are made, e.g. one of their data. A published
 * widget is known to be by the site's trace. One held in this browser is judged by the layers it names - by the
 * layers Infusion knows, if it has loaded it, and else by its text, through the layers of the site's other widgets.
 * A published widget of a site built before its trace recorded this is offered, as before
 * @param {WidgetLayer} widget - The widget, as by `siteWidgets`
 * @param {Map<String, WidgetLayer>} byLayer - The site's widgets, by layer
 * @param {Set<String>} [visiting] - The layers whose judgement is under way, against a cycle of layers
 * @return {Boolean} `true` if it may be inserted
 */
fluid.staticEditor.isTopLevelWidget = function (widget, byLayer, visiting = new Set()) {
    let togo;
    const ancestors = fluid.ptf && fluid.ptf.layerAncestors ? fluid.ptf.layerAncestors(widget.layer) : null;
    if (ancestors && ancestors.size > 0) {
        togo = ancestors.has("fluid.topLevelWidget");
    } else if (widget.text !== undefined) {
        visiting.add(widget.layer);
        togo = fluid.staticEditor.declaredLayers(widget.text, widget.layer).some(layer => layer === "fluid.topLevelWidget" ||
            byLayer.has(layer) && !visiting.has(layer) && fluid.staticEditor.isTopLevelWidget(byLayer.get(layer), byLayer, visiting));
    } else {
        togo = widget.topLevel !== false;
    }
    return togo;
};

/**
 * Bring the panel's list of widget layers up to date - those of the site's widgets which are top-level, and so may
 * be inserted, whether published or held in this browser
 * @param {Object} edit - The controller
 * @return {Promise<WidgetLayer[]>} The site's widgets, as by `siteWidgets`
 */
fluid.staticEditor.refreshWidgets = async function (edit) {
    await fluid.staticEditor.learnSite(edit);
    const claims = await fluid.staticEditor.send(edit, {type: "claim-list", repo: edit.provenance.repo, prefix: ""}).catch(() => []);
    const widgets = fluid.staticEditor.siteWidgets(edit, claims || []);
    const byLayer = new Map(widgets.map(widget => [widget.layer, widget]));
    const topLevel = widgets.filter(widget => fluid.staticEditor.isTopLevelWidget(widget, byLayer));
    edit.widgets = widgets;
    edit.widgetClaims = claims || [];
    edit.state.commitDisabled = !fluid.staticEditor.commitCandidate(edit);
    edit.state.discardDisabled = fluid.staticEditor.discardable(edit).length === 0;
    fluid.staticEditor.showHeldElsewhere(edit);
    edit.state.widgetLayers = topLevel.map(widget => ({layer: widget.layer, note: widget.held ? "held in this browser" : widget.inherited ? "from a base" : ""}));
    // Offered too in completing the `fluid-layers` of a widget's element typed into the source - see fluid-sourceView.vue
    if (edit.site) {
        edit.site.widgetLayers = edit.state.widgetLayers;
    }
    // None is chosen until the user chooses one, and Insert is offered only then
    if (!topLevel.some(widget => widget.layer === edit.state.widgetChoice)) {
        edit.state.widgetChoice = "";
    }
    fluid.staticEditor.renderTabs(edit);
    edit.state.widgetsHidden = !edit.provenance.widgets;
    const unused = fluid.staticEditor.unusedLayers(edit, widgets, edit.widgetClaims);
    edit.state.cleanupDisabled = unused.length === 0;
    edit.state.cleanupTitle = fluid.staticEditor.cleanupTitle(unused);
    return widgets;
};

/**
 * The tooltip of "Clean up unused layers" - naming each layer it would delete, with its file
 * @param {WidgetLayer[]} unused - The layers used nowhere, as by `unusedLayers`
 * @return {String} The tooltip's text
 */
fluid.staticEditor.cleanupTitle = function (unused) {
    return "Clean up unused layers - " + (unused.length === 0 ? "every widget of the site is used, so there is none to delete" :
        "delete these, used nowhere on the site, nor in any edit held in this browser:\n" +
        unused.map(widget => "  " + widget.layer + (widget.path ? " (" + widget.path + ")" : "")).join("\n"));
};

/**
 * Respond to a layer chosen in the panel's list of widgets
 * @param {Object} edit - The controller
 * @param {CustomEvent} event - The picker's "fluidlayerchoose", whose `detail` holds the `layer`
 */
fluid.staticEditor.widgetChosen = function (edit, event) {
    edit.state.widgetChoice = event.detail.layer;
    fluid.staticEditor.renderTabs(edit);
};

/**
 * Insert a widget of the layer chosen in the panel's list into the source the panel edits, at its cursor, as a block
 * of its own - as one pasted there is
 * @param {Object} edit - The controller
 */
fluid.staticEditor.insertWidget = function (edit) {
    const layer = edit.state.widgetChoice;
    const target = fluid.staticEditor.target(edit);
    if (layer && target && !target.framing) {
        const source = edit.source.getText();
        const id = fluid.blockEditor && fluid.blockEditor.allocateId ? fluid.blockEditor.allocateId(source, layer) : layer.substring(layer.lastIndexOf(".") + 1) + "-1";
        edit.source.insertBlock(fluid.ptf.islandMarkup({layers: [layer], id}));
    }
};

/**
 * Remove widgets' SFCs from the site, or from this browser - one held in a claim, not yet committed, is dropped from
 * it; one the site publishes is deleted from the repository with the next commit of the source the panel edits,
 * its deletion held as a further file of its claim. Their layers cease to be defined in the page
 * @param {Object} edit - The controller
 * @param {WidgetLayer[]} doomed - The widgets
 * @return {Promise} Resolves once they are removed
 */
fluid.staticEditor.removeWidgets = async function (edit, doomed) {
    for (const widget of doomed) {
        if (widget.held && widget.claim) {
            const files = {...widget.claim.files};
            delete files[widget.path];
            await fluid.staticEditor.putClaim(edit, {...widget.claim, files: Object.keys(files).length > 0 ? files : undefined});
        } else if (widget.held) {
            delete edit.pendingFiles[widget.path];
        } else {
            const read = await fluid.staticEditor.send(edit, {type: "source-read", repo: edit.provenance.repo, branch: edit.provenance.branch, path: widget.path});
            edit.pendingFiles[widget.path] = {content: null, baseSha: read.sha, hash: null};
        }
        if (fluid.deleteLayer) {
            fluid.deleteLayer(widget.layer);
        }
    }
    if (doomed.some(widget => !widget.held)) {
        // The deletions are held in the claim on the source the panel edits, as its next edit would hold them
        await fluid.staticEditor.onInput(edit, edit.source.getText());
    }
    await fluid.staticEditor.refreshWidgets(edit);
};

/**
 * Respond to the deletion of a layer asked for in the panel's list of widgets - after the user confirms it, naming
 * where it is used, since what uses it will no longer work
 * @param {Object} edit - The controller
 * @param {CustomEvent} event - The picker's "fluidlayerdelete", whose `detail` holds the `layer`
 * @return {Promise} Resolves once it is deleted, or not
 */
fluid.staticEditor.widgetDelete = async function (edit, event) {
    const widgets = await fluid.staticEditor.refreshWidgets(edit);
    const widget = widgets.find(one => one.layer === event.detail.layer);
    const target = fluid.staticEditor.target(edit);
    if (!widget) {
        fluid.staticEditor.setError(edit, "The site holds no widget " + event.detail.layer);
    } else if (widget.inherited) {
        fluid.staticEditor.setError(edit, widget.layer + " is held by a base of the site, and can't be deleted from it");
    } else if (!widget.held && (!target || target.framing)) {
        fluid.staticEditor.setError(edit, "A widget is deleted from the site with the page's own content - choose it to edit first");
    } else {
        const unused = fluid.staticEditor.unusedLayers(edit, widgets, edit.widgetClaims).some(one => one.layer === widget.layer);
        // eslint-disable-next-line no-alert
        const confirmed = window.confirm("Delete the widget " + widget.layer + (widget.held ? ", held in this browser" : " from the site, with your next commit") +
            "?" + (unused ? "" : " It is still used - where it is used, it will no longer work."));
        if (confirmed) {
            await fluid.staticEditor.removeWidgets(edit, [widget]);
            fluid.staticEditor.setStatus(edit, "Deleted the widget " + widget.layer + (widget.held ? "" : " - commit to delete it from the site"));
        }
    }
};

/**
 * Delete every widget of the site which is used nowhere - on no page it publishes, in no edit held in this browser,
 * and by no widget which is used - after the user confirms it
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once they are deleted, or not
 */
fluid.staticEditor.cleanUpLayers = async function (edit) {
    const widgets = await fluid.staticEditor.refreshWidgets(edit);
    const target = fluid.staticEditor.target(edit);
    const committable = !!target && !target.framing;
    const unused = fluid.staticEditor.unusedLayers(edit, widgets, edit.widgetClaims).filter(widget => widget.held || committable);
    if (unused.length === 0) {
        fluid.staticEditor.setStatus(edit, "Every widget of the site is used" + (committable ? "" : " - or is deleted only with the page's own content"));
    } else {
        // eslint-disable-next-line no-alert
        const confirmed = window.confirm("Delete these widgets, used nowhere on the site nor in any edit held in this browser?\n\n" +
            unused.map(widget => widget.layer + (widget.held ? " (held in this browser)" : "")).join("\n"));
        if (confirmed) {
            await fluid.staticEditor.removeWidgets(edit, unused);
            fluid.staticEditor.setStatus(edit, "Deleted " + unused.length + " unused widget" + (unused.length === 1 ? "" : "s") +
                (unused.some(widget => !widget.held) ? " - commit to delete them from the site" : ""));
        }
    }
};

/**
 * Slide "Ask me anything" open from the sparkles at the panel's foot, or closed into them. It is made once, the
 * first time it is shown, and thereafter only shown and hidden, keeping its conversation. The share of the panel's
 * height its bar last gave it is remembered, in the user's preferences, and it slides open to that share each time
 * it is shown - whilst it is hidden, what edits the page takes the whole of the panel
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once it is shown, or hidden
 */
fluid.staticEditor.toggleAI = async function (edit) {
    const open = !edit.state.aiOpen;
    const panel = document.querySelector(".fluid-edit-panel");
    const main = panel.querySelector(".fluid-edit-main");
    const ai = panel.querySelector(".fluid-edit-ai");
    edit.state.aiOpen = open;
    if (open) {
        const split = edit.prefs.aiSplit;
        const basis = split && split.ai ? split.ai : fluid.staticEditor.aiBasis;
        // What edits the page takes whatever the panel leaves - its own share, as the bar last wrote it, is not needed
        main.style.removeProperty("flex-basis");
        main.style.removeProperty("flex-grow");
        edit.state.aiHidden = false;
        fluid.staticEditor.holdMainRoom(main);
        await fluid.staticEditor.slideAI(edit, ai, "0px", basis);
        if (!edit.ai) {
            edit.ai = fluid.staticEditor.makeAI(edit, panel, main, ai);
        }
        try {
            await edit.ai;
        } catch (error) {
            edit.ai = null;
            edit.state.aiOpen = false;
            edit.state.aiHidden = true;
            fluid.staticEditor.setError(edit, error, "Ask me anything can't be opened, since ");
        }
    } else {
        fluid.staticEditor.rememberAISplit(edit, main, ai);
        // What edits the page gives up the share the bar last wrote it, so that it grows into what is left as
        // "Ask me anything" slides closed, rather than holding its height until it is hidden
        main.style.removeProperty("flex-basis");
        main.style.removeProperty("flex-grow");
        await fluid.staticEditor.slideAI(edit, ai, ai.style.flexBasis || fluid.staticEditor.aiBasis, "0px");
        // Unless opened again as it slid
        if (!edit.state.aiOpen) {
            edit.state.aiHidden = true;
        }
    }
};

// The least height of the source's editor, as its styles give it
fluid.staticEditor.editorLeast = 36;

/**
 * Keep what edits the page from being shrunk, by "Ask me anything" or its bar, beneath the room its controls need -
 * its editor may shrink to its least height, showing a scrollbar, but no further, so that its controls are not
 * scrolled away. The Commit and Discard buttons are beneath it, outside what scrolls, so are always in view.
 * Measured afresh each time the bar is taken, or the panel opened, since what the
 * controls need varies with what is edited
 * @param {Element} main - What edits the page
 */
fluid.staticEditor.holdMainRoom = function (main) {
    const host = main.querySelector(".fluid-edit-source[open] .fluid-edit-source-host");
    const shrinkable = host ? Math.max(0, host.getBoundingClientRect().height - fluid.staticEditor.editorLeast) : 0;
    // The foot of what it shows - its buttons, or else its last control shown - beneath its top, as laid out now
    const shown = [...main.querySelectorAll(".fluid-edit-main > :not(.fluid-edit-tab-body), .fluid-edit-tab-body > *")]
        .map(element => element.getBoundingClientRect()).filter(rect => rect.height > 0);
    const foot = shown.length > 0 ? Math.max(...shown.map(rect => rect.bottom)) : main.getBoundingClientRect().top;
    main.style.minHeight = Math.ceil(foot - main.getBoundingClientRect().top + main.scrollTop - shrinkable + 2) + "px";
};

/**
 * Keep the room the controls of what edits the page need, should what they show have changed, e.g. the source edited,
 * whilst "Ask me anything" shares the panel's height - see holdMainRoom
 * @param {Object} edit - The controller
 */
fluid.staticEditor.holdRoom = function (edit) {
    const main = edit.panel && edit.panel.querySelector(".fluid-edit-main");
    if (main && edit.state.aiOpen) {
        main.style.removeProperty("min-height");
        fluid.staticEditor.holdMainRoom(main);
    }
};

// The share of the panel's height "Ask me anything" is first given
fluid.staticEditor.aiBasis = "40%";

// How long "Ask me anything" takes to slide open or closed, in ms - as its styles' transition
fluid.staticEditor.aiSlideTime = 200;

/**
 * Slide "Ask me anything" from one share of the panel's height to another, by a transition of its basis - its
 * least height is waived as it slides, so that it closes all the way
 * @param {Object} edit - The controller
 * @param {Element} ai - Its container
 * @param {String} from - Its basis to begin, e.g. "0px"
 * @param {String} to - Its basis to end, e.g. "40%"
 * @return {Promise} Resolves once it has slid
 */
fluid.staticEditor.slideAI = async function (edit, ai, from, to) {
    const slide = edit.aiSlide = (edit.aiSlide || 0) + 1;
    ai.classList.add("fluid-edit-ai-sliding");
    ai.style.flexGrow = "0";
    ai.style.flexBasis = from;
    // Laid out at its first basis, measuring it, so that the transition runs from it
    await fluid.cell.settle();
    ai.getBoundingClientRect();
    ai.style.flexBasis = to;
    await new Promise(resolve => setTimeout(resolve, fluid.staticEditor.aiSlideTime + 20));
    if (slide === edit.aiSlide) {
        ai.classList.remove("fluid-edit-ai-sliding");
    }
};

/**
 * Remember the share of the panel's height which the bar last gave "Ask me anything", for every panel
 * @param {Object} edit - The controller
 * @param {Element} main - What edits the page, above the bar
 * @param {Element} ai - The container of "Ask me anything", beneath it
 */
fluid.staticEditor.rememberAISplit = function (edit, main, ai) {
    const basis = ai.style.flexBasis;
    const known = edit.prefs.aiSplit || {};
    if (basis && basis !== "0px" && basis !== known.ai) {
        fluid.staticEditor.setPref(edit, "aiSplit", {ai: basis});
    }
};

/**
 * Make "Ask me anything" and the bar setting it off, once - loading its SFCs, and its assistant, conversing about
 * the page - see fluid-editAskAnything.vue
 * @param {Object} edit - The controller
 * @param {Element} panel - The editing panel
 * @param {Element} main - What edits the page, above the bar
 * @param {Element} ai - The container of "Ask me anything", beneath it
 * @return {Promise<Object>} Resolves `{component, bar}` once made
 */
fluid.staticEditor.makeAI = async function (edit, panel, main, ai) {
    await fluid.cell.waitFor(fluid.subscribeDocToInjections("fluid.staticEditing.askAnything", document));
    // The panel itself, which it imports, brings the machinery of conversing - fluid-ai.js and fluid-ai-arena.js
    await fluid.cell.waitFor(fluid.subscribeDocToInjections("fluid.askAnything", document));
    await fluid.cell.waitFor(fluid.subscribeDocToInjections("fluid.resizeBar", document));
    // A published site holds no key of a local service beside its pages, which is not looked for
    fluid.ai.localService.keyUrl = null;
    fluid.staticEditing.ai.assistant = fluid.staticEditing.ai.makeAssistant(edit);
    const component = fluid.initFreeComponent("fluid.staticEditing.askAnything", {container: ai});
    const bar = fluid.resizeBar({
        before: main,
        after: ai,
        axis: "vertical",
        // What edits the page keeps room for its controls, its editor shrinking first - the Commit and Discard
        // buttons are beneath it, outside what the bar shares
        minBefore: 160,
        minAfter: 160,
        view: {$component: {targetContainer: panel.querySelector(".fluid-edit-ai-bar"), elideParent: true}}
    });
    // Each drag, or nudge, of the bar is remembered as it ends, and begins with what edits the page holding the room
    // its controls need
    const barElement = panel.querySelector(".fluid-edit-ai-bar");
    ["pointerdown", "keydown"].forEach(type => barElement.addEventListener(type, () => fluid.staticEditor.holdMainRoom(main), true));
    ["pointerup", "keyup"].forEach(type => barElement.addEventListener(type, () => fluid.staticEditor.rememberAISplit(edit, main, ai)));
    await fluid.cell.settle();
    return {component, bar};
};

/**
 * Learn the headings of the page's own source as it now stands, by the site's own pipeline, so that a link to one
 * typed in the source view may be completed before it is published - a little after the source last changed
 * @param {Object} edit - The controller
 * @param {String} text - The source
 */
fluid.staticEditor.learnHeadings = function (edit, text) {
    clearTimeout(edit.headingsTimer);
    edit.headingsTimer = setTimeout(async function () {
        const renderer = edit.provenance.renderers && edit.provenance.renderers.markdown;
        if (renderer && edit.site) {
            try {
                await fluid.staticEditor.loadRenderer(edit);
                edit.site.ownHeadings = await fluid.staticEditor.ask(edit, {op: "headings", global: renderer.global, text});
            } catch (error) {
                // The headings as published, from the trace, are offered instead
            }
        }
    }, 500);
};

/**
 * Switch the panel to editing another source of the page - its own, one of its framing's, or a new post
 * @param {Object} edit - The controller
 * @param {String|null} path - The source's path, or null for none
 * @return {Promise} Resolves once shown
 */
fluid.staticEditor.switchTarget = function (edit, path) {
    edit.targetPath = path;
    fluid.staticEditor.openTab(edit, path);
    return fluid.staticEditor.activate(edit);
};

/**
 * The kind of a source opened in a tab, by which its tab is coloured
 * @param {Object} edit - The controller
 * @param {String} path - The source's path
 * @return {String} "content", the page's own, "framing", "config", the site's configuration, or "new", a new post
 */
fluid.staticEditor.tabKind = function (edit, path) {
    const framing = fluid.staticEditor.framingOf(edit, path);
    return framing ? (framing.kind === "patch" ? "config" : "framing") : fluid.staticEditor.isNewPost(edit, path) ? "new" : "content";
};

/**
 * The label of the tab of a source
 * @param {Object} edit - The controller
 * @param {String} path - The source's path
 * @return {String} Its label
 */
fluid.staticEditor.tabLabel = function (edit, path) {
    const kind = fluid.staticEditor.tabKind(edit, path);
    const framing = fluid.staticEditor.framingOf(edit, path);
    return kind === "config" ? "Site configuration" : kind === "framing" ? framing.label || path.split("/").pop() :
        kind === "new" ? "New post" : "This page";
};

/**
 * Open a tab on a source, should none be open on it - the page's own is always first
 * @param {Object} edit - The controller
 * @param {String|null} path - The source's path, or null for none
 */
fluid.staticEditor.openTab = function (edit, path) {
    const own = edit.provenance.source ? edit.provenance.source.path : null;
    edit.tabPaths = edit.tabPaths || [];
    if (own && !edit.tabPaths.includes(own)) {
        edit.tabPaths.unshift(own);
    }
    if (path && !edit.tabPaths.includes(path)) {
        edit.tabPaths.push(path);
    }
    fluid.staticEditor.renderTabs(edit);
};

/**
 * Close the tab of a source - any edit held on it is kept, and shown in the page, until committed or discarded.
 * Closing the tab shown shows the page's own source, or the last tab left
 * @param {Object} edit - The controller
 * @param {String} path - The source's path
 * @return {Promise} Resolves once the panel shows what is left
 */
fluid.staticEditor.closeTab = function (edit, path) {
    edit.tabPaths = (edit.tabPaths || []).filter(one => one !== path);
    let togo;
    if (edit.targetPath === path) {
        togo = fluid.staticEditor.switchTarget(edit, edit.tabPaths.length > 0 ? edit.tabPaths[edit.tabPaths.length - 1] : null);
    } else {
        fluid.staticEditor.renderTabs(edit);
        togo = Promise.resolve();
    }
    return togo;
};

/**
 * Close every tab but the page's own - as once their edits are committed. At a shadow URL the page's own source is
 * the post it names, whose page it renders, so that, committed, the post stays shown and edited until it is
 * published and the page goes to its own
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once the panel shows the page's own source, or nothing, on a page with none
 */
fluid.staticEditor.closeOtherTabs = function (edit) {
    const own = edit.provenance.source ? edit.provenance.source.path : edit.shadowPath || null;
    edit.tabPaths = own ? [own] : [];
    if (edit.creating && edit.targetPath === edit.creating.path && edit.creating.path !== own) {
        edit.creating = null;
    }
    return edit.targetPath === own ? Promise.resolve(fluid.staticEditor.renderTabs(edit)) : fluid.staticEditor.switchTarget(edit, own);
};

/**
 * Write the tabs of the sources opened - each coloured by its kind, the one shown selected, and spotted while its
 * source holds an edit not yet committed, or in conflict
 * @param {Object} edit - The controller
 */
fluid.staticEditor.renderTabs = function (edit) {
    const holder = edit.panel && edit.panel.querySelector(".fluid-edit-tabs");
    const paths = edit.tabPaths || [];
    const own = edit.provenance.source ? edit.provenance.source.path : null;
    if (holder) {
        holder.replaceChildren(...paths.map(path => {
            const kind = fluid.staticEditor.tabKind(edit, path);
            const claim = fluid.staticEditor.claimOf(edit, path);
            const tab = document.createElement("div");
            tab.className = "fluid-edit-tab";
            tab.setAttribute("role", "tab");
            tab.setAttribute("tabindex", "0");
            tab.setAttribute("aria-selected", String(path === edit.targetPath));
            tab.setAttribute("data-fluid-tab-kind", kind);
            tab.setAttribute("data-fluid-tab-path", path);
            tab.title = path;
            const label = tab.appendChild(document.createElement("span"));
            label.className = "fluid-edit-tab-label";
            label.textContent = fluid.staticEditor.tabLabel(edit, path);
            if (claim && (claim.state === "uncommitted" || claim.state === "conflict")) {
                const spot = tab.appendChild(document.createElement("span"));
                spot.className = "fluid-edit-tab-dirty";
                spot.setAttribute("data-fluid-claim-state", claim.state);
                spot.title = claim.state === "conflict" ? "In conflict" : "Edited in this browser - not yet committed";
            }
            if (path !== own) {
                const close = tab.appendChild(document.createElement("button"));
                close.type = "button";
                close.className = "fluid-edit-tab-close";
                close.title = "Close this tab - any edit held is kept";
                close.textContent = "×";
                close.addEventListener("click", event => {
                    event.stopPropagation();
                    fluid.staticEditor.closeTab(edit, path);
                });
            }
            const choose = () => {
                if (path !== edit.targetPath) {
                    fluid.staticEditor.switchTarget(edit, path);
                }
            };
            tab.addEventListener("click", choose);
            tab.addEventListener("keydown", event => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    choose();
                }
            });
            return tab;
        }));
    }
    edit.state.tabsHidden = paths.length === 0;
    edit.state.tabKind = edit.targetPath ? fluid.staticEditor.tabKind(edit, edit.targetPath) : "";
    const config = (edit.provenance.framing || []).find(framing => framing.kind === "patch");
    edit.state.configHidden = !edit.framingMode || !config;
    edit.state.insertDisabled = !edit.state.widgetChoice || !fluid.staticEditor.target(edit) || !!fluid.staticEditor.target(edit).framing;
};

/**
 * Begin, or end, editing the page's framing. Its elements are marked as editable, and an edit of any source of it
 * is projected into the page where that source renders - clicking a marked element, e.g. the footer, edits its
 * source, and clicking a block of the page's own content returns to it
 * @param {Object} edit - The controller
 * @param {Boolean} on - Whether to edit the framing
 */
fluid.staticEditor.setFramingMode = async function (edit, on) {
    edit.framingMode = on;
    edit.state.framing = on;
    // Ceasing to edit the framing closes the tabs of its sources - any edits held on them are kept
    if (!on) {
        edit.tabPaths = (edit.tabPaths || []).filter(path => !fluid.staticEditor.framingOf(edit, path) || path === edit.targetPath);
    }
    fluid.staticEditor.renderTabs(edit);
    fluid.staticEditor.rememberSession(edit);
    fluid.staticEditor.markSourced(edit).catch(error => console.error("Edit in Infusion: what other sources supply can't be marked", error));
    if (on) {
        await Promise.all((edit.provenance.framing || []).map(framing => fluid.staticEditor.markFraming(edit, framing)));
    } else if (fluid.staticEditor.target(edit) && fluid.staticEditor.target(edit).framing) {
        await fluid.staticEditor.switchTarget(edit, edit.provenance.source ? edit.provenance.source.path : null);
    } else {
        await Promise.all((edit.provenance.framing || []).map(framing => fluid.staticEditor.markFraming(edit, framing)));
    }
};

/**
 * Respond to a click in the page while the framing is edited - a shift-click on material marked as supplied by
 * another source goes to that source (see markSourced), and a click on a marked element of the framing not yet
 * edited switches the panel to its source, rather than following a link it holds
 * @param {Object} edit - The controller
 * @param {Event} event - The click
 */
fluid.staticEditor.onFramingClick = function (edit, event) {
    const editing = edit.framingMode && !edit.state.hidden && event.target.closest;
    const sourced = editing && event.shiftKey ? event.target.closest("[data-fluid-sourced]") : null;
    const framed = editing ? event.target.closest("[data-fluid-framing]") : null;
    if (sourced && sourced.flOrigin) {
        // Shift-click on material another source supplies goes to that source
        event.preventDefault();
        event.stopPropagation();
        fluid.staticEditor.goToOrigin(edit, sourced.flOrigin);
    } else if (framed && framed.getAttribute("data-fluid-framing") !== edit.targetPath) {
        event.preventDefault();
        event.stopPropagation();
        fluid.staticEditor.switchTarget(edit, framed.getAttribute("data-fluid-framing"));
    }
};

/**
 * Find the page of the site which material of this page is taken from - the page an element holding it links to,
 * or which the item of a list holding it links to, e.g. a post's title and summary in a list of posts - should that
 * page have a source of its own, and be another than this one
 * @param {Object} edit - The controller
 * @param {Element} element - The element holding the material
 * @return {Object|null} The page, `{path, title, source}`, as `edit.site` lists them - or null
 */
fluid.staticEditor.linkedPage = function (edit, element) {
    const item = element.closest("a[href]") || element.closest("article, li");
    const links = item ? (item.matches("a[href]") ? [item] : [...item.querySelectorAll("a[href]")]) : [];
    const pages = edit.site ? edit.site.pages : [];
    const found = links.map(link => {
        const url = new URL(link.getAttribute("href"), location.href);
        const sitePath = url.origin === location.origin ? fluid.staticEditor.sitePath(edit, url) : null;
        return sitePath ? pages.find(page => page.source && page.path === sitePath) : null;
    }).filter(page => page && page.path !== edit.provenance.page);
    // Only an item linking to one page is taken from it - a list of several, e.g. a menu, is not
    return new Set(found.map(page => page.path)).size === 1 ? found[0] : null;
};

/**
 * Find the path within the site of the page a URL of it names - the URL's path less the path of the site's root,
 * which a site published beneath a path of its host, e.g. on GitHub Pages, begins with
 * @param {Object} edit - The controller
 * @param {URL} url - The URL
 * @return {String} The page's path, e.g. "/post/x/"
 */
fluid.staticEditor.sitePath = function (edit, url) {
    const root = new URL(fluid.staticEditor.siteRoot(edit), location.href).pathname;
    const within = url.pathname.startsWith(root) ? url.pathname.substring(root.length) : url.pathname.replace(/^\//, "");
    return "/" + within.replace(/index\.html$/, "").replace(/([^/])$/, "$1/");
};

/**
 * The values a text node interpolates, each with the site holding it - the live references its template's text
 * resolved to, recorded with it by the renderer (see `flTemplateTokens` in FluidView.js), each traced upstream to the
 * site whose value it renders, e.g. `{site}.config.title` for "@{title}" of a header which takes its title from there
 * @param {Text} node - The text node, bound
 * @return {Object[]} `{value, site}` for each reference, `site` being `{shadow, segs}`, or null if it is held by none
 */
fluid.staticEditor.boundSites = function (node) {
    return (node.flTemplateTokens || []).map(token => ({value: fluid.deSignal(token), site: fluid.terminalSiteOf(token)}));
};

// How many steps - references, iterations and computations - a site is followed back through towards the configuration
fluid.staticEditor.computeDepth = 4;

/**
 * Find where in the site's configuration a site of the component tree draws its value from. The configuration is a
 * patch of the members of the root of the tree (see wend.siteModel), so a site of the root beneath one of its members
 * stands at the same path in it. A site within a computed member is drawn from what the computation reads: should
 * one of its arguments be drawn from the configuration, the site is held within that part of it, at a path which the
 * computation does not tell - e.g. an item of the site's menu, sorted and nested by beautifulWend.site.buildMenu from
 * `config.menu.main`
 * @param {Site} site - The site, `{shadow, segs}`
 * @param {Shadow} rootShadow - The shadow of the root of the site's component tree
 * @param {Set<String>} members - The members of the root which the configuration patches
 * @param {Number} [depth] - How many further computations may be followed
 * @return {Object|null} `{segs, within}` - the path in the configuration, and the path of the site beneath it which
 * the computation reorganised, empty if the path is exact - or null if the site is not drawn from the configuration
 */
fluid.staticEditor.configPath = function (site, rootShadow, members, depth = fluid.staticEditor.computeDepth) {
    let togo = null;
    if (site.shadow === rootShadow && members.has(site.segs[0]) && !fluid.staticEditor.computedPrefix(site)) {
        togo = {segs: site.segs, within: []};
    } else if (depth > 0 && (fluid.staticEditor.iteratedSite(site) || fluid.staticEditor.referredSite(site))) {
        const upstream = fluid.staticEditor.iteratedSite(site) || fluid.staticEditor.referredSite(site);
        togo = fluid.staticEditor.configPath(upstream, rootShadow, members, depth - 1);
    } else if (depth > 0) {
        const prefix = fluid.staticEditor.computedPrefix(site);
        const args = prefix ? fluid.makeArray(prefix.record.args).filter(arg => fluid.isILReference(arg)) : [];
        args.some(arg => {
            const argSite = fluid.terminalSiteOf(fluid.fetchContextReference(arg, site.shadow)) ||
                fluid.staticEditor.directSite(arg, site.shadow);
            const found = argSite ? fluid.staticEditor.configPath(argSite, rootShadow, members, depth - 1) : null;
            if (found) {
                togo = {segs: found.segs, within: [...found.within, ...site.segs.slice(prefix.length)]};
            }
            return !!togo;
        });
    }
    return togo;
};

/**
 * The site within the source of an iteration of what an iteration variable holds - for a site beneath the variable
 * named by `valueAs` of the `$for` record of the list holding the component, the site beneath the element of the
 * source for which the component was made, e.g. `{navbar}.allItems.1.name` for `{self}.item.name`
 * @param {Site} site - The site
 * @return {Site|null} The site within the source, or null should the site not be beneath an iteration variable, or
 * the source be held at no site
 */
fluid.staticEditor.iteratedSite = function (site) {
    const list = site.shadow.parentShadow;
    const forRecord = list && list.forRecord;
    const sourceSite = forRecord && forRecord.valueAs === site.segs[0] ? fluid.terminalSiteOf(list.forSource) : null;
    return sourceSite ? {shadow: sourceSite.shadow, segs: [...sourceSite.segs, site.shadow.memberName, ...site.segs.slice(1)]} : null;
};

/**
 * The site a reference written in a component's definition designates, should it designate a member of a component
 * directly rather than through further references
 * @param {String} ref - The reference, e.g. "{self}.config.menu.main"
 * @param {Shadow} shadow - The shadow of the component holding it
 * @return {Site|null} The site, or null if its context does not resolve to a component
 */
fluid.staticEditor.directSite = function (ref, shadow) {
    const parsed = fluid.parseContextReference(ref);
    const context = fluid.deSignal(fluid.resolveContext(parsed.context, shadow));
    const target = context && fluid.isComponent(context) ? context[fluid.metadataSymbol] : null;
    return target ? {shadow: target, segs: fluid.pathToSegs(parsed.path)} : null;
};

/**
 * Find the shortest path beneath which a site is computed - by a member, or a part of one, held by a record such as
 * `$compute`. A computation shared by the site's pages may be supplied to the page by its value, as computed when the
 * site was built (see `shared` in wend's pageBoot.js), and is then found by the record its layers define it by
 * @param {Site} site - The site
 * @return {Object|null} `{length, record}` - the length of the computed path, and the record computing it - or null
 */
fluid.staticEditor.computedPrefix = function (site) {
    let togo = null;
    for (let i = 1; i <= site.segs.length && !togo; ++i) {
        const segs = site.segs.slice(0, i);
        const rec = fluid.get(site.shadow.shadowMap, [...segs, fluid.metadataSymbol]);
        const record = rec && rec.signalRecord && rec.signalRecord.args !== undefined ? rec.signalRecord :
            fluid.staticEditor.definedCompute(site.shadow, segs);
        if (record) {
            togo = {length: i, record};
        }
    }
    return togo;
};

/**
 * The definition of a path of a component, as the strongest of its layers defining it writes it
 * @param {Shadow} shadow - The component's shadow
 * @param {String[]} segs - The path
 * @return {any} The definition, or undefined if none of its layers defines the path
 */
fluid.staticEditor.definedMember = function (shadow, segs) {
    const layers = shadow.that && Array.isArray(shadow.that.$layers) ? [...shadow.that.$layers].reverse() : [];
    const store = fluid.layerStore.get(true);
    let togo;
    layers.some(layerName => {
        togo = store[layerName] ? fluid.get(fluid.def(layerName), segs) : undefined;
        return togo !== undefined;
    });
    return togo;
};

/**
 * The record by which a component's layers compute a path of it, if they do
 * @param {Shadow} shadow - The component's shadow
 * @param {String[]} segs - The path
 * @return {Object|null} The record, e.g. `{func, args}` for "$compute:f({self}.a)", or null if the path is not computed
 */
fluid.staticEditor.definedCompute = function (shadow, segs) {
    const member = fluid.staticEditor.definedMember(shadow, segs);
    const expanded = typeof(member) === "string" && member.startsWith("$compute:") ? fluid.expandCompactElement(member) :
        fluid.isPlainObject(member, true) ? member : null;
    return expanded && expanded.$compute && expanded.$compute.args !== undefined ? expanded.$compute : null;
};

/**
 * The site which a site of a component is drawn from by a reference its layers define a member holding it by, e.g.
 * `{site}.config.author.name` for `author.name` of a component defining `author: "{site}.config.author"`
 * @param {Site} site - The site
 * @return {Site|null} The site referred to, or null should the site not be beneath a member defined by a reference
 */
fluid.staticEditor.referredSite = function (site) {
    let togo = null;
    for (let i = 1; i <= site.segs.length && !togo; ++i) {
        const member = fluid.staticEditor.definedMember(site.shadow, site.segs.slice(0, i));
        const referred = fluid.isILReference(member) ? fluid.staticEditor.directSite(member, site.shadow) : null;
        togo = referred ? {shadow: referred.shadow, segs: [...referred.segs, ...site.segs.slice(i)]} : null;
    }
    return togo;
};

/**
 * Find where material of the page is supplied from - the site's configuration, should a value it interpolates be
 * drawn from there, or else another page of the site which it links to
 * @param {Object} edit - The controller
 * @param {Text} node - A text node of the material, bound
 * @param {Object|null} config - The site's configuration, as edited, `{text, tree, rootShadow, members}` - its text,
 * parsed as by `fluid.staticEditor.parseJSON`, the shadow of the root of the tree it patches, and the root's
 * members it patches - or null if it has none
 * @return {Object|null} `{kind: "page", page}` or `{kind: "config", from, to}` - the range of the value in the
 * configuration - or null should it be found in neither
 */
fluid.staticEditor.originOf = function (edit, node, config) {
    let togo = null;
    // A value drawn from the configuration is its, even should it link to a page, e.g. an item of the site's menu
    if (config) {
        fluid.staticEditor.boundSites(node).some(({value, site}) => {
            const path = site ? fluid.staticEditor.configPath(site, config.rootShadow, config.members) : null;
            const at = path ? fluid.staticEditor.jsonNodeAt(config.tree, path.segs) : null;
            const found = at && path.within.length > 0 ? fluid.staticEditor.jsonFindWithin(at, path.within, value) : at;
            // Only a value written as it is rendered - a computation may read the configuration to yield another,
            // e.g. a date formatted as the configuration directs
            if (found && fluid.staticEditor.isJSONPrimitive(found) && String(found.value) === String(value)) {
                const quoted = found.type === "string" ? 1 : 0;
                togo = {kind: "config", from: found.from + quoted, to: found.to - quoted};
            }
            return !!togo;
        });
    }
    const page = togo ? null : fluid.staticEditor.linkedPage(edit, node.parentElement);
    return page ? {kind: "page", page} : togo;
};

/**
 * A value of a JSON text, parsed, with the range of the text it is written in
 * @typedef {Object} JSONNode
 * @property {String} type - "object", "array", "string", "number", "boolean" or "null"
 * @property {Number} from - The offset in the text at which it begins
 * @property {Number} to - The offset in the text at which it ends
 * @property {any} [value] - For a primitive, its value
 * @property {Object[]} [members] - For an object, `{key, node}` for each member, in order
 * @property {JSONNode[]} [items] - For an array, its elements
 */

/**
 * Parse a JSON text, keeping the range of the text in which each value is written, so that a value may be found
 * where it is written by its path - which `JSON.parse` does not tell
 * @param {String} text - The text
 * @return {JSONNode} Its value
 * @throws {SyntaxError} Should the text not be JSON
 */
fluid.staticEditor.parseJSON = function (text) {
    let pos = 0;
    const fail = expected => {
        throw new SyntaxError("Expected " + expected + " at offset " + pos + " of JSON text");
    };
    const space = () => {
        while (pos < text.length && " \t\r\n".includes(text.charAt(pos))) {
            ++pos;
        }
    };
    const sticky = (pattern) => {
        pattern.lastIndex = pos;
        return pattern.exec(text);
    };
    const string = () => {
        const from = pos;
        const match = sticky(/"(?:[^"\\\u0000-\u001f]|\\["\\/bfnrt]|\\u[0-9a-fA-F]{4})*"/y);
        if (match) {
            pos += match[0].length;
        } else {
            fail("a string");
        }
        return {type: "string", from, to: pos, value: JSON.parse(match[0])};
    };
    const value = () => {
        space();
        const from = pos;
        const char = text.charAt(pos);
        let togo;
        if (char === "{") {
            ++pos;
            const members = [];
            space();
            if (text.charAt(pos) === "}") {
                ++pos;
            } else {
                let more = true;
                while (more) {
                    space();
                    const key = string();
                    space();
                    if (text.charAt(pos) === ":") {
                        ++pos;
                    } else {
                        fail("\":\"");
                    }
                    members.push({key: key.value, node: value()});
                    space();
                    more = text.charAt(pos) === ",";
                    if (more || text.charAt(pos) === "}") {
                        ++pos;
                    } else {
                        fail("\",\" or \"}\"");
                    }
                }
            }
            togo = {type: "object", from, to: pos, members};
        } else if (char === "[") {
            ++pos;
            const items = [];
            space();
            if (text.charAt(pos) === "]") {
                ++pos;
            } else {
                let more = true;
                while (more) {
                    items.push(value());
                    space();
                    more = text.charAt(pos) === ",";
                    if (more || text.charAt(pos) === "]") {
                        ++pos;
                    } else {
                        fail("\",\" or \"]\"");
                    }
                }
            }
            togo = {type: "array", from, to: pos, items};
        } else if (char === "\"") {
            togo = string();
        } else {
            const match = sticky(/(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/y);
            if (match) {
                pos += match[0].length;
            } else {
                fail("a value");
            }
            const parsed = JSON.parse(match[0]);
            togo = {type: parsed === null ? "null" : typeof(parsed), from, to: pos, value: parsed};
        }
        return togo;
    };
    const togo = value();
    space();
    if (pos < text.length) {
        fail("the end of the text");
    }
    return togo;
};

/**
 * Determine whether a node of parsed JSON holds a primitive value
 * @param {JSONNode} node - The node
 * @return {Boolean} `true` if it is neither an object nor an array
 */
fluid.staticEditor.isJSONPrimitive = function (node) {
    return node.type !== "object" && node.type !== "array";
};

/**
 * The nodes of parsed JSON directly beneath a node, each with its key - an object's members, or an array's elements
 * by index
 * @param {JSONNode} node - The node
 * @return {Object[]} `{key, node}` for each
 */
fluid.staticEditor.jsonChildren = function (node) {
    return node.type === "object" ? node.members : node.type === "array" ? node.items.map((item, i) => ({key: String(i), node: item})) : [];
};

/**
 * Find the node of parsed JSON at a path - of an object's member written more than once, the last, as `JSON.parse`
 * takes it
 * @param {JSONNode} node - The node at which the path begins
 * @param {String[]} segs - The path
 * @return {JSONNode|null} The node, or null if there is none at the path
 */
fluid.staticEditor.jsonNodeAt = function (node, segs) {
    return segs.reduce((at, seg) => {
        const found = at ? fluid.staticEditor.jsonChildren(at).filter(child => child.key === String(seg)).pop() : null;
        return found ? found.node : null;
    }, node);
};

/**
 * Find, beneath a node of parsed JSON, the value which a computation reorganising it yielded at a path - the value
 * held, at any depth, by a member of the same name as the path ends with, should exactly one be equal to the value
 * yielded, e.g. the name of an item of the site's menu, sorted and nested from those of `config.menu.main`
 * @param {JSONNode} node - The node the computation read
 * @param {String[]} within - The path of the value within what the computation yielded
 * @param {any} value - The value it yielded there
 * @return {JSONNode|null} The node holding the value, or null if there is not exactly one
 */
fluid.staticEditor.jsonFindWithin = function (node, within, value) {
    const name = [...within].reverse().find(seg => !/^\d+$/.test(seg));
    const found = [];
    const visit = at => fluid.staticEditor.jsonChildren(at).forEach(child => {
        if (child.key === name && fluid.staticEditor.isJSONPrimitive(child.node) && child.node.value === value) {
            found.push(child.node);
        }
        visit(child.node);
    });
    if (name !== undefined) {
        visit(node);
    }
    return found.length === 1 ? found[0] : null;
};

/**
 * The text of the site's configuration, as edited - its claim's, or as read from the repository
 * @param {Object} edit - The controller
 * @return {Promise<Object|null>} `{path, text}`, or null if the site has no configuration, or it can't be read
 */
fluid.staticEditor.configText = async function (edit) {
    const config = (edit.provenance.framing || []).find(framing => framing.kind === "patch");
    let togo = null;
    if (config) {
        const claim = edit.framingClaims[config.path];
        let text = claim ? claim.text : edit.bases[config.path] ? edit.bases[config.path].text : undefined;
        if (text === undefined) {
            const read = await fluid.staticEditor.send(edit, {type: "source-read", repo: edit.provenance.repo,
                branch: edit.provenance.branch, path: config.path}).catch(() => null);
            text = read ? read.text : undefined;
        }
        togo = text === undefined ? null : {path: config.path, text};
    }
    return togo;
};

/**
 * The site's configuration, parsed, with the root of the component tree it patches - see `originOf`
 * @param {Object} edit - The controller
 * @param {Object|null} config - The configuration's `{path, text}`, as by `configText`, or null
 * @return {Object|null} `{text, tree, rootShadow, members}`, or null should there be no configuration, should it not
 * parse, e.g. as it is being edited, or should the page render no root of the layer it patches
 */
fluid.staticEditor.parsedConfig = function (edit, config) {
    const layer = edit.provenance.migration && edit.provenance.migration.root;
    const root = fluid.globalInstantiator && fluid.globalInstantiator.rootComponent;
    const component = config && layer && root ? fluid.queryILSelector(root, layer).find(one => !fluid.isUnavailable(one)) : null;
    let tree = null;
    if (component) {
        try {
            tree = fluid.staticEditor.parseJSON(config.text);
        } catch (error) {
            tree = null;
        }
    }
    return tree && tree.type === "object" ? {text: config.text, tree, rootShadow: component[fluid.metadataSymbol],
        members: new Set(tree.members.map(member => member.key))} : null;
};

// The tooltips of material supplied by another source, by the kind of its origin
fluid.staticEditor.sourcedTitles = {
    page: page => "From the page \"" + (page.title || page.path) + "\" - shift-click to edit it there",
    config: () => "From the site configuration - shift-click to edit it there"
};

/**
 * Mark, while the framing is edited, the material of the page which another source supplies through its templates -
 * outside the page's own blocks and the panel, each element holding text its template interpolates, whose value is
 * found to come from another page of the site, or from the site's configuration - with a halo, and a tooltip saying
 * where it comes from, a shift-click on it going there - see goToOrigin. Elements of the framing edited in place are
 * marked as templated already, and are given an origin as well
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once marked
 */
fluid.staticEditor.markSourced = async function (edit) {
    const on = edit.framingMode && !edit.state.hidden;
    document.querySelectorAll("[data-fluid-sourced]").forEach(element => {
        element.removeAttribute("data-fluid-sourced");
        // Its own title, if it had one, is restored - whether held by the tooltips while it is hovered, or not
        const titleAttr = element.hasAttribute("data-fl-title") ? "data-fl-title" : "title";
        if (element.flOriginTitle !== undefined && element.getAttribute(titleAttr) === element.flOriginTitle) {
            if (element.flPriorTitle === null) {
                element.removeAttribute(titleAttr);
            } else {
                element.setAttribute(titleAttr, element.flPriorTitle);
            }
        }
        delete element.flOrigin;
        delete element.flOriginTitle;
        delete element.flPriorTitle;
    });
    // A later marking supersedes one still reading what it needs
    const marking = edit.sourcedMarking = (edit.sourcedMarking || 0) + 1;
    if (on) {
        await fluid.staticEditor.learnSite(edit);
        const config = fluid.staticEditor.parsedConfig(edit, await fluid.staticEditor.configText(edit));
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = marking === edit.sourcedMarking ? walker.nextNode() : null; node; node = walker.nextNode()) {
            const element = node.parentElement;
            if (node.flBound && element && !element.flOrigin && !element.closest("[data-fluid-block], [data-fluid-edit-ui]")) {
                const origin = fluid.staticEditor.originOf(edit, node, config);
                if (origin) {
                    element.flOrigin = origin;
                    element.setAttribute("data-fluid-sourced", origin.kind);
                    // Said in its tooltip, after any title of its own, e.g. that of a templated element of the framing
                    const titleAttr = element.hasAttribute("data-fl-title") ? "data-fl-title" : "title";
                    const prior = element.getAttribute(titleAttr);
                    const said = fluid.staticEditor.sourcedTitles[origin.kind](origin.page);
                    element.flPriorTitle = prior;
                    element.flOriginTitle = prior ? prior + "\n" + said : said;
                    element.setAttribute(titleAttr, element.flOriginTitle);
                }
            }
        }
    }
};

/**
 * Go to the source supplying material of the page - another page of the site, which is opened with its source
 * shown, the editor staying open as the tab navigates; or the site's configuration, shown in its tab with the value
 * selected
 * @param {Object} edit - The controller
 * @param {Object} origin - Its origin, as by `originOf`
 * @return {Promise} Resolves once there, or once the tab begins to navigate
 */
fluid.staticEditor.goToOrigin = async function (edit, origin) {
    if (origin.kind === "page") {
        fluid.staticEditor.setPref(edit, "sourceOpen", true);
        fluid.staticEditor.rememberSession(edit);
        location.href = new URL(origin.page.path.replace(/^\//, ""), new URL(fluid.staticEditor.siteRoot(edit), location.href)).href;
    } else {
        await fluid.staticEditor.editConfig(edit);
        const view = edit.source.view;
        view.dispatch({selection: {anchor: origin.from, head: origin.to},
            effects: fluid.sourceView.CM.EditorView.scrollIntoView(origin.from, {y: "center"})});
        view.focus();
    }
};

/**
 * The URL of the root of the site, relative to this page - from the page's path within the site
 * @param {Object} edit - The controller
 * @return {String} The URL, e.g. "../../"
 */
fluid.staticEditor.siteRoot = function (edit) {
    const depth = edit.provenance.page.split("/").filter(segment => segment).length;
    return "../".repeat(depth) || "./";
};

/**
 * The section a list page lists, into which a new post is written - from the provenance, or for a page published
 * before the provenance recorded it, from the page's path
 * @param {Object} edit - The controller
 * @return {Object|null} `{contentDir, itemSelector}`, or null for a page listing no section
 */
fluid.staticEditor.section = function (edit) {
    const provenance = edit.provenance;
    return provenance.section || (!provenance.source && /^\/[^/]+\//.test(provenance.page) && document.querySelector("article.post-preview") ?
        {contentDir: "content/" + provenance.page.split("/")[1], itemSelector: "article.post-preview"} : null);
};

/**
 * Make the path of a new post from its title - the date and a slug of the title, as the site's own are named,
 * e.g. content/post/2025-03-20-ui-as-code.md, and distinct from every other source
 * @param {Object} edit - The controller
 * @param {String} title - The title
 * @return {String} The path
 */
fluid.staticEditor.newPostPath = function (edit, title) {
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, "0")).join("-");
    const slug = title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "untitled";
    const taken = new Set([...(edit.site ? edit.site.sources : []), ...Object.keys(edit.newClaims)
        .filter(path => path !== edit.targetPath)]);
    const stem = fluid.staticEditor.section(edit).contentDir + "/" + date + "-" + slug;
    let path = stem + ".md";
    for (let i = 2; taken.has(path); ++i) {
        path = stem + "-" + i + ".md";
    }
    return path;
};

/**
 * Begin writing a new post in the section the page lists, or resume one held as a claim
 * @param {Object} edit - The controller
 * @param {Claim} [claim] - The claim on a new post to resume
 * @return {Promise} Resolves once the panel shows it
 */
fluid.staticEditor.beginNewPost = async function (edit, claim) {
    await fluid.staticEditor.learnSite(edit);
    if (claim) {
        const title = fluid.staticEditor.frontMatterValue(claim.text, "title") || "";
        edit.creating = {path: claim.path};
        edit.bases[claim.path] = edit.bases[claim.path] || {text: "", sha: undefined, hash: null};
        await fluid.staticEditor.switchTarget(edit, claim.path);
        await fluid.cell.settle();
        const input = edit.panel.querySelector(".fluid-edit-new-title");
        input.value = title;
        input.focus();
    } else {
        // Held at once, untitled, so that it is listed, and has a shadow URL, from the first - its path follows its title
        const path = fluid.staticEditor.newPostPath(edit, "");
        const date = path.substring(path.lastIndexOf("/") + 1, path.lastIndexOf("/") + 11);
        const text = "---\ntitle: \"\"\ndate: " + date + "\n---\n\n";
        edit.bases[path] = {text, sha: undefined, hash: null};
        edit.targetPath = path;
        await fluid.staticEditor.onInput(edit, text);
        fluid.staticEditor.goToShadow(edit, path);
    }
};

/**
 * The URL of a page of the site, from its site-relative URL
 * @param {Object} edit - The controller
 * @param {String} relPermalink - Its site-relative URL, e.g. "/post/x/" or a shadow URL
 * @return {String} Its absolute URL
 */
fluid.staticEditor.siteURL = (edit, relPermalink) => new URL(fluid.staticEditor.siteRoot(edit) + relPermalink.substring(1), location.href).href;

/**
 * Go to the shadow URL of a post held in the browser, not yet published - a fragment of this page, the list of its
 * section, which then renders the post in place of the list - see pages.js in wend
 * @param {Object} edit - The controller
 * @param {String} path - The post's source
 */
fluid.staticEditor.goToShadow = function (edit, path) {
    const url = fluid.staticEditor.siteURL(edit, window.wendPages.shadowURL(path));
    // The page is the list already - a fragment of it is navigated to, and followed on "hashchange"
    location.assign(url);
};

/**
 * Follow the page's shadow URL, if it has one - render the post held in the browser it names, and edit it, or once
 * it is published, go to its own page. Without one, or once it is left, the list is rendered and edited as published,
 * with the posts held listed
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once followed
 */
fluid.staticEditor.followShadow = async function (edit) {
    const path = window.wendPages ? window.wendPages.shadowSource(location.hash) : null;
    const left = edit.shadowPath && edit.shadowPath !== path ? edit.shadowPath : null;
    edit.shadowPath = path;
    if (path) {
        const claim = edit.newClaims[path];
        if (claim) {
            await fluid.staticEditor.beginNewPost(edit, claim);
        } else {
            // Held no longer - published, and so to be gone to, or discarded, leaving the list
            const trace = await fluid.staticEditor.fetchTrace(edit);
            if (trace && trace.sources && trace.sources[path] !== undefined) {
                location.replace(fluid.staticEditor.siteURL(edit, window.wendPages.permalinkOf(path.replace(/^content\//, "")).relPermalink));
            } else {
                fluid.staticEditor.leaveShadow(edit);
            }
        }
    }
    if (left && left !== path) {
        // Back on the list - the post's tab is closed, any edit held on it kept
        if (edit.creating && edit.creating.path === left) {
            edit.creating = null;
        }
        await fluid.staticEditor.closeTab(edit, left);
    }
    await fluid.staticEditor.showHeldPosts(edit);
    const shown = edit.shadowPath ? edit.newClaims[edit.shadowPath] : null;
    await fluid.staticEditor.setShadowEditing(edit, shown || null);
};

/**
 * Determine whether the panel edits the post the page renders at its shadow URL - see followShadow
 * @param {Object} edit - The controller
 * @return {Boolean} `true` if it does
 */
fluid.staticEditor.editsShadow = edit => !edit.provenance.source && !!edit.shadowPath && edit.targetPath === edit.shadowPath;

/**
 * Edit in place the post the page renders at its shadow URL, as a post's own page is edited in place, or cease to -
 * once the page's provenance names the blocks of such a post, as a list of a section's posts does, since wend 1.4.3.
 * Its source is given to the components rendering its blocks, which the bridge gives it afresh as the post is
 * rendered afresh - see setHeldPosts and editShadow in the extension's bridge.js
 * @param {Object} edit - The controller
 * @param {Claim|null} claim - The claim on the post to edit, or null to cease editing one in place
 * @return {Promise} Resolves once the post's blocks are edited in place, or not
 */
fluid.staticEditor.setShadowEditing = async function (edit, claim) {
    const section = fluid.staticEditor.section(edit);
    const blocks = section && section.blocks;
    if (claim && blocks && edit.provenance.renderers) {
        if (!edit.shadowEditing) {
            await fluid.staticEditor.ask(edit, {op: "editShadow", blocks: blocks.map(block => ({selector: block.selector, layers: block.layers})),
                renderer: edit.provenance.renderers.markdown.global, widgets: edit.provenance.widgets || null});
            edit.shadowEditing = true;
        }
        await fluid.staticEditor.registerClaimLayers(edit, claim);
        await fluid.staticEditor.ask(edit, {op: "setSource", text: claim.text});
        await fluid.staticEditor.ask(edit, {op: "setBlockEditing", on: true});
    } else if (!claim && edit.shadowEditing) {
        edit.shadowEditing = false;
        edit.blockEditText = undefined;
        await fluid.staticEditor.ask(edit, {op: "setBlockEditing", on: false});
        await fluid.staticEditor.ask(edit, {op: "setSource", text: null});
    }
};

/**
 * The site-relative URL at which the source the panel edits is published, or will be - the page's own, or, for a
 * post edited at its shadow URL, the post's own page - against which the links written into it are made relative
 * @param {Object} edit - The controller
 * @return {String} The URL, e.g. "/post/2026-12-01-a-post/"
 */
fluid.staticEditor.sourcePagePath = edit => fluid.staticEditor.editsShadow(edit) && window.wendPages ?
    window.wendPages.permalinkOf(edit.shadowPath.replace(/^content\//, "")).relPermalink : edit.provenance.page;

/**
 * Leave the page's shadow URL for the list it is a fragment of, as published, without navigating
 * @param {Object} edit - The controller
 */
fluid.staticEditor.leaveShadow = function (edit) {
    edit.shadowPath = null;
    history.replaceState(history.state, "", location.pathname + location.search);
};

/**
 * List the posts held in the browser, not yet published, of the page's repository - the claims creating sources
 * of its content, rather than editing sources it has, or inherits from a base
 * @param {Object} edit - The controller
 * @return {Promise<Claim[]>} The claims
 */
fluid.staticEditor.heldPosts = async function (edit) {
    const claims = await fluid.staticEditor.send(edit, {type: "claim-list", repo: edit.provenance.repo, prefix: "content/"});
    return claims.filter(claim => !claim.baseSha && !claim.baseHash && claim.path.endsWith(".md"));
};

/**
 * Render the posts held in the browser as the site will once they are published - listed by the lists the page
 * renders, and at its shadow URL, the one it names rendered in place of the page's own - see setHeldPosts in the
 * extension's bridge.js
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once rendered
 */
fluid.staticEditor.showHeldPosts = async function (edit) {
    const pages = edit.provenance.renderers && edit.provenance.renderers.pages;
    if (pages && window.wendPages) {
        const posts = (await fluid.staticEditor.heldPosts(edit)).map(claim => ({path: claim.path, text: claim.text, state: claim.state}));
        try {
            await fluid.staticEditor.ask(edit, {op: "setHeldPosts", posts, shadow: edit.shadowPath,
                pages: {global: pages.global, yaml: new URL(pages.yaml, location.href).href}});
        } catch (error) {
            console.error("Edit in Infusion: the posts held in this browser can't be shown in the page", error);
        }
    }
};

/**
 * An entry of a content file's front matter - a key at the top level of its YAML mapping, holding a scalar
 * @typedef {Object} FrontMatterEntry
 * @property {String} key - The key
 * @property {String|null} value - The scalar's value, or null if it is not a scalar written on the key's line
 * @property {Number} from - The offset in the text at which the value as written begins
 * @property {Number} to - The offset at which it ends
 */

/**
 * Read the entries at the top level of a content file's front matter - the YAML between its opening `---` line and
 * the next, as wend splits it (see wendMarkdown.splitFrontMatter) - each with the range of its value. Only what the
 * editor itself writes and reads is understood: keys holding a scalar on their own line, plain, double-quoted, as
 * JSON writes it, or single-quoted. A key whose value is a block, e.g. a list of tags, is listed with no value. The
 * whole of YAML is parsed by the site's build, whose parser is not shipped to the browser
 * @param {String} text - The file's text
 * @return {FrontMatterEntry[]|null} The entries, or null if the file has no front matter
 */
fluid.staticEditor.frontMatter = function (text) {
    const lines = text.split("\n");
    let togo = null;
    if (lines[0].replace(/\r$/, "") === "---") {
        const close = lines.findIndex((line, i) => i > 0 && line.replace(/\r$/, "") === "---");
        togo = [];
        let at = lines[0].length + 1;
        for (let i = 1; i < close; ++i) {
            const line = lines[i].replace(/\r$/, "");
            const entry = /^([^\s#:][^:]*):(?:[ \t]+|$)/.exec(line);
            if (entry) {
                const written = line.substring(entry[0].length).replace(/[ \t]+#.*$/, "").trimEnd();
                togo.push({key: entry[1].trim(), value: fluid.staticEditor.yamlScalar(written),
                    from: at + entry[0].length, to: at + entry[0].length + written.length});
            } else if (/^\s/.test(line) && togo.length > 0 && line.trim() !== "") {
                // A line continuing the entry before, e.g. an element of its list - that entry holds no scalar
                togo[togo.length - 1].value = null;
            }
            at += lines[i].length + 1;
        }
        togo = close > 0 ? togo : null;
    }
    return togo;
};

/**
 * Read a YAML scalar written on one line - plain, double-quoted or single-quoted
 * @param {String} written - The scalar as written
 * @return {String|null} Its value, or null if it is empty or does not stand alone on the line, e.g. a block's indicator
 */
fluid.staticEditor.yamlScalar = function (written) {
    let togo = null;
    if (written.startsWith("\"")) {
        try {
            togo = JSON.parse(written);
        } catch (error) {
            togo = null;
        }
    } else if (written.startsWith("'")) {
        togo = written.length > 1 && written.endsWith("'") ? written.slice(1, -1).replace(/''/g, "'") : null;
    } else if (written !== "" && !/^[|>[{&*!-]/.test(written)) {
        togo = written;
    }
    return togo;
};

/**
 * The value of an entry at the top level of a content file's front matter
 * @param {String} text - The file's text
 * @param {String} key - The entry's key
 * @return {String|null} Its value, or null if it has no such entry holding a scalar
 */
fluid.staticEditor.frontMatterValue = function (text, key) {
    const entry = (fluid.staticEditor.frontMatter(text) || []).filter(one => one.key === key).pop();
    return entry ? entry.value : null;
};

/**
 * Write the value of an entry at the top level of a content file's front matter, as a double-quoted scalar - in
 * place of the entry's value, or as a new entry at the front matter's head should it have none
 * @param {String} text - The file's text
 * @param {String} key - The entry's key
 * @param {String} value - Its value
 * @return {String} The text, so written - unchanged should it have no front matter
 */
fluid.staticEditor.withFrontMatterValue = function (text, key, value) {
    const entries = fluid.staticEditor.frontMatter(text);
    const entry = entries ? entries.filter(one => one.key === key).pop() : null;
    let togo = text;
    if (entry) {
        togo = text.substring(0, entry.from) + JSON.stringify(value) + text.substring(entry.to);
    } else if (entries) {
        const head = text.indexOf("\n") + 1;
        togo = text.substring(0, head) + key + ": " + JSON.stringify(value) + "\n" + text.substring(head);
    }
    return togo;
};

/**
 * Retitle the new post being written - its front matter, and its path, which follows its title until it is
 * committed. A claim held at its former path is moved to the new one
 * @param {Object} edit - The controller
 * @param {String} title - The title
 * @return {Promise} Resolves once the claim is stored
 */
fluid.staticEditor.retitleNewPost = async function (edit, title) {
    const path = fluid.staticEditor.newPostPath(edit, title);
    if (path !== edit.targetPath) {
        const old = edit.newClaims[edit.targetPath];
        if (old) {
            await fluid.staticEditor.send(edit, {type: "claim-remove", id: old.id, reason: "moved"});
            delete edit.newClaims[edit.targetPath];
        }
        edit.bases[path] = edit.bases[edit.targetPath];
        delete edit.bases[edit.targetPath];
        // The post's tab, keyed by its path, follows it - else each retitling would open a further tab
        edit.tabPaths = (edit.tabPaths || []).map(one => one === edit.targetPath ? path : one);
        edit.creating.path = path;
        edit.targetPath = path;
        edit.state.path = path;
        if (edit.shadowPath) {
            // Its shadow URL follows its path, in place, since the page renders it already
            edit.shadowPath = path;
            history.replaceState(history.state, "", fluid.staticEditor.siteURL(edit, window.wendPages.shadowURL(path)));
        }
    }
    // The source as it stands once the claim is moved, with any edit of it awaiting its pause, which it holds - so
    // that the edit, held after, does not undo the title
    clearTimeout(edit.inputTimer);
    edit.pendingInput = undefined;
    const text = fluid.staticEditor.withFrontMatterValue(edit.source.getText(), "title", title);
    edit.source.setText(text);
    await fluid.staticEditor.onInput(edit, text);
};

/**
 * Show the control at the head of the list a section page renders - while the editor is open, "+" to write a new
 * post. It is the extension's own, outside the page's tree. The new posts held as claims, not yet published, are
 * listed by the page's own tree, as the site will list them - see showHeldPosts
 * @param {Object} edit - The controller
 */
fluid.staticEditor.showListHead = function (edit) {
    const section = fluid.staticEditor.section(edit);
    const first = section ? document.querySelector(section.itemSelector) : null;
    if (first) {
        let head = document.querySelector(".fluid-edit-list-head");
        if (!head) {
            head = document.createElement("div");
            head.className = "fluid-edit-list-head";
            head.setAttribute("data-fluid-edit-ui", "");
        }
        if (head.nextSibling !== first) {
            first.parentNode.insertBefore(head, first);
        }
        head.innerHTML = "";
        if (!edit.state.hidden) {
            const add = head.appendChild(document.createElement("button"));
            add.className = "fluid-edit-new-post";
            add.title = "Write a new post";
            add.textContent = "+";
            add.addEventListener("click", () => fluid.staticEditor.beginNewPost(edit));
        }
    }
};

/**
 * Encode text as base64 of its UTF-8 encoding, as a claim holds a further file's content
 * @param {Object} edit - The controller
 * @param {String} text - The text
 * @return {String} The encoding
 */
fluid.staticEditor.encode = (edit, text) => fluid.staticEditor.encodeBytes(edit, new TextEncoder().encode(text));

/**
 * Encode bytes as base64
 * @param {Object} edit - The controller
 * @param {Uint8Array} bytes - The bytes
 * @return {String} Their base64
 */
fluid.staticEditor.encodeBytes = function (edit, bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
};

/**
 * Decode base64 as bytes
 * @param {Object} edit - The controller
 * @param {String} content - The base64
 * @return {Uint8Array} The bytes
 */
fluid.staticEditor.decodeBase64 = (edit, content) => Uint8Array.from(atob(content), char => char.charCodeAt(0));

/**
 * @typedef {Object} BroughtFile
 * @property {String} path - Its path in the repository, e.g. "static/sfc/fluid-demos-counter.vue"
 * @property {String} [text] - Its text, for a layer's SFC
 * @property {String} [content] - Otherwise its bytes as base64, e.g. for an image
 * @property {String} [layer] - The layer it defines, if it is a layer's
 * @property {String} [kind] - "sfc" or "js", for a layer's
 * @property {Boolean} [pageDiffers] - `true` if the page already defines its layer otherwise
 */

/**
 * Take the files a pasted or dropped widget brings - the SFCs of its layers, and any images - to be committed with
 * the page's source as further files of its claim. One held already alike - by the site, or by the claim - is
 * passed over; one held otherwise, or a layer the page already defines otherwise, is replaced only if the user
 * agrees, since other content may use it. A layer so replaced is defined afresh in the page
 * @param {Object} edit - The controller
 * @param {BroughtFile[]} files - The files
 * @return {Promise} Resolves once they are held, ready for the next edit of the source to claim them
 */
fluid.staticEditor.addFiles = function (edit, files) {
    edit.filesPromise = (edit.filesPromise || Promise.resolve()).then(async function () {
        await fluid.staticEditor.learnSite(edit);
        const held = edit.site ? edit.site.staticFiles : {};
        const claim = edit.targetPath ? fluid.staticEditor.claimOf(edit, edit.targetPath) : null;
        const redefined = [];
        for (const file of files) {
            const content = file.content ?? fluid.staticEditor.encode(edit, file.text);
            const hash = await fluid.staticEditor.hashBytes(edit, fluid.staticEditor.decodeBase64(edit, content));
            // What the page shows of the file is the claim's, if it holds one, otherwise the site's
            const claimed = edit.pendingFiles[file.path] || (claim && claim.files ? claim.files[file.path] : undefined);
            const existing = claimed && claimed.hash !== null ? claimed.hash : claimed ? undefined : held[file.path];
            const what = file.layer ? "defines " + file.layer + ", in " + file.path + "," : "holds " + file.path;
            const brought = file.layer ? "the pasted widget does" : "the one the widget brings";
            let ask;
            let take;
            if (existing === hash) {
                ask = false;
                take = false;
            } else if (existing === undefined) {
                ask = !!file.pageDiffers;
                take = true;
            } else {
                ask = true;
                take = true;
            }
            if (ask) {
                take = window.confirm((existing === undefined ? "This page already defines " + file.layer :
                    "The site already " + what) + " otherwise than " + brought + ". Replace it with " +
                    (file.layer ? "the pasted definition" : "the widget's") + "? Other content using it will change too.");
            }
            if (take) {
                let baseSha = claimed ? claimed.baseSha : undefined;
                if (!claimed && held[file.path] !== undefined) {
                    baseSha = (await fluid.staticEditor.send(edit, {type: "source-read", repo: edit.provenance.repo, branch: edit.provenance.branch, path: file.path})).sha;
                }
                edit.pendingFiles[file.path] = {content, baseSha, hash};
                if (file.layer && file.pageDiffers) {
                    redefined.push({layer: file.layer, kind: file.kind, text: file.text});
                }
            }
        }
        if (redefined.length > 0) {
            await fluid.staticEditor.ask(edit, {op: "registerLayers", layers: redefined, override: true});
        }
    }).catch(error => fluid.staticEditor.setError(edit, error, "The pasted widget's files can't be held, since "));
    return edit.filesPromise;
};

/**
 * Take a paste into the source view of a widget held on the clipboard as PTF - its element is inserted at the
 * cursor, as a block of its own, and its layers held to be committed with the source
 * @param {Object} edit - The controller
 * @param {String} text - The pasted text
 * @return {Boolean} `true` if it was taken
 */
fluid.staticEditor.onSourcePaste = function (edit, text) {
    const target = fluid.staticEditor.target(edit);
    const taken = /MIME-Version:[ \t]*1\.0/i.test(text) && !!target && !target.framing;
    if (taken) {
        fluid.staticEditor.ask(edit, {op: "widgetFromPTF", text, source: edit.source.getText()}).then(async ({markup, files}) => {
            await fluid.staticEditor.addFiles(edit, files);
            edit.source.insertBlock(markup);
        }).catch(error => fluid.staticEditor.setError(edit, error));
    }
    return taken;
};

/**
 * Take a drop into the source view of files - a widget as a ZIP file, or an image - which are inserted at the
 * cursor, set where they were dropped, and their files held to be committed with the source
 * @param {Object} edit - The controller
 * @param {File[]} files - The files dropped
 * @return {Boolean} `true` if they were taken
 */
fluid.staticEditor.onSourceDrop = function (edit, files) {
    const target = fluid.staticEditor.target(edit);
    const taken = files.length > 0 && !!target && !target.framing;
    if (taken) {
        Promise.all(files.map(async file => ({name: file.name, type: file.type, content: fluid.staticEditor.encodeBytes(edit, new Uint8Array(await file.arrayBuffer()))})))
            .then(files => fluid.staticEditor.takeDroppedFiles(edit, files))
            .then(markdown => edit.source.insertBlock(markdown))
            .catch(error => fluid.staticEditor.setError(edit, error));
    }
    return taken;
};

/**
 * Take files dropped onto the page's blocks - see "fluid-block-edit-drop" in Infusion's fluid-blockEditor.vue - and fill
 * the slot they were dropped into with what is made of them
 * @param {Object} edit - The controller
 * @param {Object} drop - The drop
 * @param {String} drop.slot - The id of the slot the files were dropped into
 * @param {Object[]} drop.files - `{name, type, content}` for each, `content` its bytes as base64
 * @return {Promise} Resolves once the slot is filled
 */
fluid.staticEditor.onBlockDrop = function (edit, {slot, files}) {
    return fluid.staticEditor.takeDroppedFiles(edit, files).then(markdown => fluid.staticEditor.ask(edit, {op: "fillSlot", slot, markdown}), error => {
        fluid.staticEditor.setError(edit, error);
        return fluid.staticEditor.ask(edit, {op: "fillSlot", slot, markdown: ""});
    });
};

// The directory of the repository in which dropped images are written, unless the page's provenance names another
fluid.staticEditor.defaultImageDir = "static/img";

/**
 * The directory of the repository in which dropped images are written
 * @param {Object} edit - The controller
 * @return {String} The directory, e.g. "static/img"
 */
fluid.staticEditor.imageDir = (edit) => edit.provenance.images && edit.provenance.images.dir || fluid.staticEditor.defaultImageDir;

/**
 * The path from the root of the site at which a static file of the repository is published
 * @param {Object} edit - The controller
 * @param {String} path - Its path in the repository, e.g. "static/img/x.png"
 * @return {String} Its path in the site, e.g. "/img/x.png"
 */
fluid.staticEditor.sitePathOf = (edit, path) => "/" + path.replace(/^static\//, "");

// The signatures by which the kind of an image is known from its bytes, not from the name or type it is dropped with
fluid.staticEditor.imageSignatures = [
    {ext: "png", type: "image/png", test: bytes => bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47},
    {ext: "jpg", type: "image/jpeg", test: bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff},
    {ext: "gif", type: "image/gif", test: bytes => String.fromCharCode(...bytes.subarray(0, 4)) === "GIF8"},
    {ext: "webp", type: "image/webp", test: bytes => String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
        String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP"},
    {ext: "avif", type: "image/avif", test: bytes => String.fromCharCode(...bytes.subarray(4, 12)) === "ftypavif"},
    {ext: "svg", type: "image/svg+xml", test: bytes => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i
        .test(new TextDecoder().decode(bytes.subarray(0, 2048)))}
];

/**
 * Know the kind of an image from its bytes
 * @param {Object} edit - The controller
 * @param {Uint8Array} bytes - The bytes
 * @return {Object|null} `{ext, type}` - its extension and MIME type - or null if they are no image's
 */
fluid.staticEditor.sniffImage = (edit, bytes) => fluid.staticEditor.imageSignatures.find(signature => signature.test(bytes)) || null;

/**
 * Make a slug of a name, for the file of an image
 * @param {Object} edit - The controller
 * @param {String} name - The name
 * @return {String} The slug, of lower-case letters, digits and hyphens
 */
fluid.staticEditor.slugOf = (edit, name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * Name the file of a dropped image, unused by the site and by the files held to be committed - by the dropped file's
 * own name if it is a meaningful one, e.g. not a screenshot's "image.png", otherwise by the page's source, e.g.
 * "ui-as-code-1.png" for content/post/2025-03-20-ui-as-code.md
 * @param {Object} edit - The controller
 * @param {String} fileName - The name the file was dropped with
 * @param {String} ext - The extension its bytes call for
 * @return {String} The path in the repository, e.g. "static/img/ui-as-code-1.png"
 */
fluid.staticEditor.allocateImagePath = function (edit, fileName, ext) {
    const own = fluid.staticEditor.slugOf(edit, (fileName || "").replace(/\.[^.]*$/, ""));
    const meaningful = own !== "" && !/^(image|screenshot|clipboard|untitled)(-\d+)?$/.test(own);
    const sourceName = (edit.targetPath || "image").replace(/^.*\//, "").replace(/\.[^.]*$/, "").replace(/^\d{4}-\d{2}-\d{2}-/, "");
    const stem = meaningful ? own : fluid.staticEditor.slugOf(edit, sourceName) || "image";
    const assets = new Set(edit.site ? edit.site.assets : []);
    const claim = edit.targetPath ? fluid.staticEditor.claimOf(edit, edit.targetPath) : null;
    const used = path => assets.has(fluid.staticEditor.sitePathOf(edit, path)) || edit.site && edit.site.staticFiles[path] !== undefined ||
        !!edit.pendingFiles[path] || !!(claim && claim.files && claim.files[path]);
    const pathOf = suffix => fluid.staticEditor.imageDir(edit) + "/" + stem + suffix + "." + ext;
    let n = 1;
    let path = meaningful ? pathOf("") : pathOf("-1");
    while (used(path)) {
        ++n;
        path = pathOf("-" + n);
    }
    return path;
};

// The MIME types of files held which are not images, by extension, as the site will serve them
fluid.staticEditor.fileTypes = {css: "text/css", js: "text/javascript", json: "application/json", vue: "text/plain",
    txt: "text/plain", csv: "text/csv", pdf: "application/pdf", html: "text/html"};

/**
 * Show in the page the files held to be committed which the site does not yet publish - those of a claim's further
 * files, and those pending, beneath static/: images wherever the page shows them, and, by the site's service worker
 * if it publishes one, every file to whatever loads it, e.g. a stylesheet's `url()` or a widget's `fetch` - see
 * previewWorker.js of wend
 * @param {Object} edit - The controller
 * @param {Object<String, ClaimFile>} files - Further files, by path, beside those pending
 * @return {Promise<Number>} The number of images previewed
 */
fluid.staticEditor.previewImages = function (edit, files) {
    const held = Object.entries({...files, ...edit.pendingFiles}).filter(([path, file]) => path.startsWith("static/") && file && file.content)
        .map(([path, file]) => {
            const kind = fluid.staticEditor.sniffImage(edit, fluid.staticEditor.decodeBase64(edit, file.content));
            const extension = path.substring(path.lastIndexOf(".") + 1).toLowerCase();
            return {url: new URL(fluid.sourceView.relativePath(edit.provenance.page, fluid.staticEditor.sitePathOf(edit, path)), location.href).href,
                type: kind ? kind.type : fluid.staticEditor.fileTypes[extension] || "application/octet-stream", content: file.content};
        });
    const worker = edit.provenance.previewWorker ? new URL(edit.provenance.previewWorker, location.href).href : null;
    // With a worker, the files held are given even when there are none, so that it ceases to answer for any since published
    return held.length > 0 || worker ? fluid.staticEditor.ask(edit, {op: "previewImages", images: held, worker}) : Promise.resolve(0);
};

/**
 * Determine whether bytes are those of a ZIP file, by its local file header's signature
 * @param {Object} edit - The controller
 * @param {Uint8Array} bytes - The bytes
 * @return {Boolean} `true` if they begin as a ZIP file does
 */
fluid.staticEditor.isZip = (edit, bytes) => bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

/**
 * Make what is to be inserted into the page's source of files dropped into it - a widget's element for one held as
 * a ZIP file, or as a PTF document, and an image's markdown for an image - and hold the files they bring, to be
 * committed with the source
 * @param {Object} edit - The controller
 * @param {Object[]} files - `{name, type, content}` for each, `content` its bytes as base64
 * @return {Promise<String>} The markdown, a block for each file, set off by blank lines
 */
fluid.staticEditor.takeDroppedFiles = async function (edit, files) {
    await fluid.staticEditor.learnSite(edit);
    const blocks = [];
    for (const file of files) {
        const bytes = fluid.staticEditor.decodeBase64(edit, file.content);
        const image = fluid.staticEditor.sniffImage(edit, bytes);
        const zip = fluid.staticEditor.isZip(edit, bytes);
        const text = image || zip ? "" : new TextDecoder().decode(bytes);
        const source = edit.source.getText() + "\n" + blocks.join("\n");
        if (zip) {
            // Read in the page's world, by Infusion's fluid-zip.js from the site's copy of Infusion - see bridge.js
            const made = await fluid.staticEditor.ask(edit, {op: "widgetFromZip", content: file.content, source});
            const images = made.images.map(one => ({path: fluid.staticEditor.imageDir(edit) + "/" + one.name, content: one.content}));
            await fluid.staticEditor.addFiles(edit, [...made.files, ...images]);
            blocks.push(made.markup);
        } else if (image) {
            const path = fluid.staticEditor.allocateImagePath(edit, file.name, image.ext);
            await fluid.staticEditor.addFiles(edit, [{path, content: file.content}]);
            const alt = (file.name || "").replace(/\.[^.]*$/, "").replace(/[[\]]/g, "");
            blocks.push("![" + alt + "](" + fluid.sourceView.relativePath(fluid.staticEditor.sourcePagePath(edit), fluid.staticEditor.sitePathOf(edit, path)) + ")");
        } else if (/MIME-Version:[ \t]*1\.0/i.test(text)) {
            const made = await fluid.staticEditor.ask(edit, {op: "widgetFromPTF", text, source});
            await fluid.staticEditor.addFiles(edit, made.files);
            blocks.push(made.markup);
        } else {
            throw new Error(file.name + " is neither a widget, as a ZIP file or a PTF document, nor an image");
        }
    }
    await edit.filesPromise;
    await fluid.staticEditor.previewImages(edit, {});
    return blocks.join("\n\n");
};

/**
 * Record an edit of the text in the panel as the claim, uncommitted
 * @param {Object} edit - The controller
 * @param {String} text - The edited text of the source
 */
fluid.staticEditor.onInput = async function (edit, text) {
    // An edit other than one in the page, e.g. in the source view, is shown in the page once held
    if (text !== edit.blockEditText) {
        edit.blockEditText = undefined;
    }
    if (edit.provenance.source && edit.targetPath === edit.provenance.source.path) {
        fluid.staticEditor.learnHeadings(edit, text);
    }
    // Any files a pasted widget brings are held first
    await edit.filesPromise;
    const path = edit.targetPath;
    const claim = path ? fluid.staticEditor.claimOf(edit, path) : null;
    const base = claim ? {sha: claim.baseSha, hash: claim.baseHash, text: claim.baseText} : edit.bases[path];
    if (path && base) {
        const hash = await fluid.staticEditor.hashText(edit, text);
        const pending = edit.pendingFiles;
        edit.pendingFiles = {};
        const files = {...claim && claim.files, ...pending};
        await fluid.staticEditor.putClaim(edit, {
            repo: edit.provenance.repo,
            branch: edit.provenance.branch,
            path,
            // The text edited, so that a source of framing, shown live on every page, may be restored on discarding
            baseText: fluid.staticEditor.framingOf(edit, path) ? base.text : undefined,
            page: edit.provenance.page,
            baseHash: base.hash,
            baseSha: base.sha,
            text,
            hash,
            state: "uncommitted",
            message: undefined,
            files: Object.keys(files).length > 0 ? files : undefined
        });
    }
};

/**
 * Check whether any base of the site, held as a git repository, has moved on since the site was built, and if so
 * offer to rebuild the site from it - see `bases` in wend.site.json, and the site's trace
 * @param {Object} edit - The controller
 * @return {Promise<Object[]>} `{repo, branch, sha, head}` for each base which has moved on
 */
fluid.staticEditor.checkBases = async function (edit) {
    const trace = await fluid.staticEditor.fetchTrace(edit);
    const bases = trace && trace.bases || [];
    let stale = [];
    if (bases.length > 0) {
        try {
            const heads = await fluid.staticEditor.send(edit, {type: "base-heads", bases});
            stale = heads.filter(base => base.head && base.head !== base.sha);
        } catch (error) {
            stale = [];
        }
    }
    edit.staleBases = stale;
    edit.state.basesHidden = stale.length === 0;
    edit.state.basesText = stale.length === 0 ? "" : (stale.length === 1 ? "This site's base " + stale[0].repo + " has" :
        "This site's bases " + stale.map(base => base.repo).join(", ") + " have") + " changed since the site was last built.";
    edit.state.basesDisabled = false;
    return stale;
};

/**
 * Rebuild the site from the latest commits of its bases which have moved on, by committing its record of the
 * commits it builds them at, and reload the page once the site is published afresh
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once the rebuild is asked for
 */
fluid.staticEditor.rebuildBases = async function (edit) {
    const stale = edit.staleBases || [];
    edit.state.basesDisabled = true;
    try {
        const result = await fluid.staticEditor.send(edit, {type: "bases-rebuild", repo: edit.provenance.repo, branch: edit.provenance.branch,
            bases: stale.map(base => ({repo: base.repo, sha: base.head}))});
        if (result.ok) {
            edit.state.basesText = "Rebuilding the site from the latest of " + stale.map(base => base.repo).join(", ") +
                " - the page reloads once it is published.";
            fluid.staticEditor.awaitBases(edit, stale);
        } else {
            edit.state.basesDisabled = false;
            fluid.staticEditor.setError(edit, result.message);
        }
    } catch (error) {
        edit.state.basesDisabled = false;
        fluid.staticEditor.setError(edit, error);
    }
};

/**
 * Poll the published trace until it records the site built from the given commits of its bases, then reload the page
 * @param {Object} edit - The controller
 * @param {Object[]} bases - `{repo, head}` for each base rebuilt from
 */
fluid.staticEditor.awaitBases = function (edit, bases) {
    clearTimeout(edit.basesTimer);
    edit.basesTimer = setTimeout(async function () {
        const trace = await fluid.staticEditor.fetchTrace(edit);
        const built = trace && bases.every(base => (trace.bases || []).some(one => one.repo === base.repo && one.sha === base.head));
        if (built) {
            location.reload();
        } else {
            fluid.staticEditor.awaitBases(edit, bases);
        }
    }, edit.pollInterval);
};

/**
 * Check whether the user may commit to the site's repository, and if not, offer to make a variant of the site - a
 * site of their own whose base is this one, which they may edit. Signed out, nothing is offered, since signing in
 * may yet give them access
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once checked
 */
fluid.staticEditor.checkAccess = async function (edit) {
    let access = null;
    try {
        access = await fluid.staticEditor.send(edit, {type: "repo-access", repo: edit.provenance.repo});
    } catch (error) {
        access = null;
    }
    if (access && access.signedIn && !access.push && !edit.variant) {
        edit.state.variantText = "You can't commit to " + edit.provenance.repo + ", so edits made here can't be published. " +
            "Make a variant of this site - a site of your own, which follows this one's changes - and edit that instead.";
        edit.state.variantHidden = false;
    }
};

/**
 * Find the title of the site, as its pages name it to the web
 * @return {String} The title, or "" if the page doesn't give it
 */
fluid.staticEditor.siteTitle = function () {
    const meta = document.querySelector("meta[property=\"og:site_name\"]");
    return meta ? meta.getAttribute("content") || "" : "";
};

/**
 * Make a variant of the site, as the user names it in a window of the editing client's own, and watch for it to be
 * published - see fluidVariant in the extension's background.js
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once the variant is made, or not
 */
fluid.staticEditor.makeVariant = async function (edit) {
    const before = {text: edit.state.variantText, hidden: edit.state.variantHidden};
    edit.state.variantDisabled = true;
    edit.state.variantHidden = false;
    edit.state.variantText = "Name your variant in the window opened - it is made once you confirm it.";
    try {
        const result = await fluid.staticEditor.send(edit, {type: "variant-make", repo: edit.provenance.repo,
            branch: edit.provenance.branch, title: fluid.staticEditor.siteTitle()});
        if (result.ok) {
            edit.variant = result;
            edit.state.variantMakeHidden = true;
            edit.state.variantText = "Your variant, " + result.repo + ", is made, and is being built - the first build takes " +
                "a minute or two. It can be opened here once it is published.";
            fluid.staticEditor.awaitVariant(edit, result);
        } else {
            edit.state.variantDisabled = false;
            edit.state.variantText = before.text;
            edit.state.variantHidden = before.hidden;
            if (!result.declined) {
                fluid.staticEditor.setError(edit, result.message);
            }
        }
    } catch (error) {
        edit.state.variantDisabled = false;
        edit.state.variantText = before.text;
        edit.state.variantHidden = before.hidden;
        fluid.staticEditor.setError(edit, error);
    }
};

/**
 * Poll until a variant just made is published, then offer to open it
 * @param {Object} edit - The controller
 * @param {Object} variant - `{repo, url}`
 */
fluid.staticEditor.awaitVariant = function (edit, variant) {
    clearTimeout(edit.variantTimer);
    edit.variantTimer = setTimeout(async function () {
        let status = null;
        try {
            status = await fluid.staticEditor.send(edit, {type: "variant-published", repo: variant.repo});
        } catch (error) {
            status = null;
        }
        if (status && status.published) {
            edit.state.variantText = "Your variant, " + variant.repo + ", is published.";
            edit.state.variantHref = status.url;
            edit.state.variantLinkHidden = false;
        } else {
            fluid.staticEditor.awaitVariant(edit, variant);
        }
    }, edit.pollInterval);
};

/**
 * Show a line of status in the panel
 * @param {Object} edit - The controller
 * @param {String} text - The status
 */
fluid.staticEditor.setStatus = function (edit, text) {
    edit.state.status = text;
    edit.state.statusKind = "";
};

/**
 * Show an error in the panel's line of status, marked as one, so that it stands out from the panel's notes of progress
 * @param {Object} edit - The controller
 * @param {Error|String} error - The error
 * @param {String} [prefix] - Text to precede the error's message
 */
fluid.staticEditor.setError = function (edit, error, prefix) {
    edit.state.status = (prefix || "") + String(error.message || error);
    edit.state.statusKind = "error";
};

/**
 * Bring the panel's controls into line with the claim's state
 * @param {Object} edit - The controller
 */
fluid.staticEditor.updatePanel = function (edit) {
    const claim = edit.targetPath ? fluid.staticEditor.claimOf(edit, edit.targetPath) : null;
    const state = claim ? claim.state : null;
    Object.assign(edit.state, {
        claimState: state || "none",
        // Any Commit reviews every uncommitted edit of the repository, so is offered while any is held
        commitDisabled: !fluid.staticEditor.commitCandidate(edit),
        // Discard, as Commit, acts on every edit held on the site, so is offered while any is held
        discardDisabled: fluid.staticEditor.discardable(edit).length === 0,
        stateText: !edit.targetPath ? "" : state ? fluid.staticEditor.stateLabels[state] : "No edits"
    });
    if (claim && claim.message) {
        fluid.staticEditor.setStatus(edit, claim.message);
    }
    fluid.staticEditor.showHeldElsewhere(edit);
    fluid.staticEditor.showListHead(edit);
    fluid.staticEditor.openTab(edit, edit.targetPath);
    // What claims hold may have changed, and with it the site's widgets
    clearTimeout(edit.widgetsTimer);
    edit.widgetsTimer = setTimeout(() => fluid.staticEditor.refreshWidgets(edit).catch(error => console.error("Edit in Infusion: the site's widgets can't be listed", error)), 200);
};

/**
 * Dock the panel beside the page's <body>, or withdraw it - as Infusion's full-page editor docks its own, by the
 * `fl-docking-area-mode` of the root element, so that the page keeps its layout and its scrollbar beside its content.
 * The body then scrolls within its share, so the page's scroll is carried across. The bar setting the panel off is
 * bound as Infusion's fluid.resizeBar - see the extension's bridge.js
 * @param {Object} edit - The controller
 * @param {Boolean} on - Whether the panel is shown
 */
fluid.staticEditor.dock = function (edit, on) {
    const root = document.documentElement;
    const wasDocked = (root.getAttribute("fl-docking-area-mode") || "").includes("edge");
    const top = wasDocked ? document.body.scrollTop : window.scrollY;
    root.setAttribute("fl-docking-area-mode", on ? "right edge" : "minimized");
    edit.state.hidden = !on;
    fluid.staticEditor.updateBadge(edit);
    if (on) {
        document.body.scrollTop = top;
    } else {
        window.scrollTo(0, top);
    }
    // Closed, the page is left as it is shown - its blocks no longer marked as editable, nor its framing, which are
    // marked again as the panel reopens - see showTarget
    if (!on) {
        if (edit.blockEditing) {
            fluid.staticEditor.setBlockEditing(edit, false).catch(error => console.error("Edit in Infusion: the page's blocks can't cease to be edited", error));
        }
        Promise.all((edit.provenance.framing || []).map(framing => fluid.staticEditor.markFraming(edit, framing)))
            .catch(error => console.error("Edit in Infusion: the framing can't be unmarked", error));
        fluid.staticEditor.markSourced(edit).catch(error => console.error("Edit in Infusion: what other sources supply can't be unmarked", error));
        if (typeof(CSS) !== "undefined" && CSS.highlights) {
            CSS.highlights.delete("fluid-framing-cursor");
        }
    }
    if (on && !edit.resizeBarBound) {
        edit.resizeBarBound = true;
        fluid.staticEditor.ask(edit, {op: "bindResizeBar", bar: ".fluid-edit-resize-bar", panel: ".fluid-edit-panel"})
            .catch(error => fluid.staticEditor.setError(edit, error, "The panel cannot be resized, since "));
    }
    fluid.staticEditor.rememberSession(edit);
    fluid.staticEditor.showListHead(edit);
};

/**
 * The uncommitted claim a Commit asks for - that of the source the panel edits, should it hold one, or else any
 * other held on the repository, e.g. one of another page, edited in the same session
 * @param {Object} edit - The controller
 * @return {Claim|null} The claim, or null if none is uncommitted
 */
fluid.staticEditor.commitCandidate = function (edit) {
    const own = edit.targetPath ? fluid.staticEditor.claimOf(edit, edit.targetPath) : null;
    const held = [...fluid.staticEditor.allClaims(edit), ...(edit.widgetClaims || [])];
    return own && own.state === "uncommitted" ? own : held.find(claim => claim.state === "uncommitted") || null;
};

/**
 * Commit the claim on the source the panel edits, or any other uncommitted - the extension opens a window reviewing
 * every uncommitted claim of the repository, of which the user chooses those to commit together
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once committed, or not
 */
fluid.staticEditor.commit = async function (edit) {
    fluid.staticEditor.setStatus(edit, "Committing - review the edits to commit in the window the extension opens ...");
    try {
        await fluid.staticEditor.flushInput(edit);
        const candidate = fluid.staticEditor.commitCandidate(edit);
        // The claim asked for is gone if it was discarded in the window reviewing the commit
        const claim = await fluid.staticEditor.send(edit, {type: "claim-commit", id: candidate.id});
        // A claim of another page is shown there, not here
        if (claim && fluid.staticEditor.allClaims(edit).some(one => one.id === claim.id)) {
            await fluid.staticEditor.showClaimOf(edit, claim.path, claim);
        }
        // Others of this page may have been committed with it, e.g. the framing's, or discarded in the window
        for (const other of fluid.staticEditor.allClaims(edit).filter(one => !claim || one.id !== claim.id)) {
            const fresh = await fluid.staticEditor.send(edit, {type: "claim-get", repo: other.repo, path: other.path});
            await fluid.staticEditor.showClaimOf(edit, other.path, fresh || null);
        }
        if (claim && claim.state === "committed") {
            // Their edits committed, the tabs opened to make them are closed
            await fluid.staticEditor.closeOtherTabs(edit);
            fluid.staticEditor.showHistory(edit);
        }
        fluid.staticEditor.setStatus(edit, !claim ? "The edit was discarded" : claim.state === "committed" ? "Committed as " + claim.commitSha.substring(0, 7) : claim.message || "");
    } catch (error) {
        fluid.staticEditor.setError(edit, error);
    }
    await fluid.staticEditor.refreshClaims(edit);
    fluid.staticEditor.poll(edit);
};

/**
 * List afresh the claims held on the site, and with them whether anything is left to commit - e.g. once a commit has
 * been made from a page holding no claim of its own, whose claims are not otherwise read again
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once listed, or once listing has failed, which is logged
 */
fluid.staticEditor.refreshClaims = function (edit) {
    clearTimeout(edit.widgetsTimer);
    return fluid.staticEditor.refreshWidgets(edit).catch(error => console.error("Edit in Infusion: the site's claims can't be listed", error));
};

/**
 * The claims held on the site which may be discarded - those not yet committed, or in conflict - of any page
 * @param {Object} edit - The controller
 * @return {Claim[]} The claims, that of the source the panel edits first, should it hold one
 */
fluid.staticEditor.discardable = function (edit) {
    const own = edit.targetPath ? fluid.staticEditor.claimOf(edit, edit.targetPath) : null;
    const held = [...fluid.staticEditor.allClaims(edit), ...(edit.widgetClaims || [])];
    const togo = [];
    held.filter(claim => claim.state === "uncommitted" || claim.state === "conflict").forEach(claim => {
        if (!togo.some(one => one.id === claim.id)) {
            togo.push(claim);
        }
    });
    return own ? [...togo.filter(claim => claim.id === own.id), ...togo.filter(claim => claim.id !== own.id)] : togo;
};

/**
 * Where a claim's edit is made - the page it was made from, or, for a new post, its shadow URL - as a URL
 * @param {Object} edit - The controller
 * @param {Claim} claim - The claim
 * @return {String|null} The URL, or null if it is not known
 */
fluid.staticEditor.claimHref = function (edit, claim) {
    const newPost = !claim.baseSha && !claim.baseHash && claim.path.startsWith("content/") && claim.path.endsWith(".md") && window.wendPages;
    const sitePath = newPost ? window.wendPages.shadowURL(claim.path) : claim.page;
    let togo = null;
    if (sitePath) {
        const [pagePath, hash] = sitePath.split("#");
        togo = new URL(fluid.sourceView.relativePath(edit.provenance.page, pagePath), location.href).href + (hash ? "#" + hash : "");
    }
    return togo;
};

/**
 * Show in the panel where the edits held on the site are, should the source the panel edits hold none of them - so
 * that while Commit and Discard are offered, what they would act on can be found, e.g. a new post, from its section's
 * list reached without its shadow URL
 * @param {Object} edit - The controller
 */
fluid.staticEditor.showHeldElsewhere = function (edit) {
    const own = edit.targetPath ? fluid.staticEditor.claimOf(edit, edit.targetPath) : null;
    const elsewhere = own ? [] : fluid.staticEditor.discardable(edit);
    const first = elsewhere[0];
    const href = first ? fluid.staticEditor.claimHref(edit, first) : null;
    Object.assign(edit.state, {
        heldElsewhereHidden: elsewhere.length === 0,
        heldElsewhereText: elsewhere.length === 0 ? "" : "Edits held on " + elsewhere.length + " other source" +
            (elsewhere.length === 1 ? "" : "s") + ": " + elsewhere.map(claim => claim.path).join(", "),
        heldElsewhereHref: href || "",
        heldElsewhereLinkHidden: !href || href === location.href,
        heldElsewhereLinkText: first ? "Go to " + first.path : ""
    });
};

/**
 * Discard every edit held on the site - as Commit reviews every one. Those of other sources than the one the panel
 * edits are discarded only once the user confirms, as they may not be in view
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once discarded, or not
 */
fluid.staticEditor.discardAll = async function (edit) {
    await fluid.staticEditor.refreshClaims(edit);
    const claims = fluid.staticEditor.discardable(edit);
    const own = edit.targetPath ? fluid.staticEditor.claimOf(edit, edit.targetPath) : null;
    const others = claims.filter(claim => !own || claim.id !== own.id);
    const confirmed = others.length === 0 || window.confirm("Discard every edit held on the site? Edits of these will be lost:\n\n" +
        claims.map(claim => claim.path).join("\n"));
    if (confirmed) {
        try {
            if (own && claims.some(claim => claim.id === own.id)) {
                await fluid.staticEditor.discard(edit);
            }
            for (const claim of others) {
                await fluid.staticEditor.send(edit, {type: "claim-remove", id: claim.id, reason: "discarded"});
                // Shown gone, as one discarded by another page is
                if (fluid.staticEditor.allClaims(edit).some(one => one.id === claim.id)) {
                    await fluid.staticEditor.showClaimOf(edit, claim.path, null);
                }
            }
            fluid.staticEditor.setStatus(edit, claims.length === 1 ? "The edit was discarded" : claims.length + " edits were discarded");
        } catch (error) {
            fluid.staticEditor.setError(edit, error);
        }
        await fluid.staticEditor.refreshClaims(edit);
    }
};

/**
 * Discard the claim on the source the panel edits
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once discarded
 */
fluid.staticEditor.discard = async function (edit) {
    const path = edit.targetPath;
    const creating = fluid.staticEditor.target(edit) && fluid.staticEditor.target(edit).creating;
    await fluid.staticEditor.send(edit, {type: "claim-remove", id: fluid.staticEditor.claimOf(edit, path).id, reason: "discarded"});
    delete edit.bases[path];
    await fluid.staticEditor.showClaimOf(edit, path, null);
    edit.source.setText("");
    if (creating) {
        edit.creating = null;
        if (edit.shadowPath === path) {
            await fluid.staticEditor.setShadowEditing(edit, null);
            fluid.staticEditor.leaveShadow(edit);
            await fluid.staticEditor.showHeldPosts(edit);
        }
        await fluid.staticEditor.closeTab(edit, path);
        await fluid.staticEditor.switchTarget(edit, null);
    } else {
        await fluid.staticEditor.activate(edit);
    }
    await fluid.staticEditor.refreshClaims(edit);
};

/**
 * Respond to the "Also edit framing" control
 * @param {Object} edit - The controller
 * @param {Event} event - Its change
 */
fluid.staticEditor.framingChanged = function (edit, event) {
    fluid.staticEditor.setFramingMode(edit, event.target.checked);
};

/**
 * Respond to the "Site configuration" control, editing the site's configuration in its tab - opened, should it not
 * be open, and given the focus
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once its tab is shown
 */
fluid.staticEditor.editConfig = async function (edit) {
    const path = edit.provenance.framing.find(framing => framing.kind === "patch").path;
    if (path !== edit.targetPath) {
        await fluid.staticEditor.switchTarget(edit, path);
    }
    // Its tab is given the focus, whether opened now or already open
    const tab = edit.panel.querySelector(`.fluid-edit-tab[data-fluid-tab-path="${CSS.escape(path)}"]`);
    if (tab) {
        tab.focus();
    }
};

/**
 * Respond to typing of the title of a new post, retitling it a little after the typing stops
 * @param {Object} edit - The controller
 * @param {Event} event - The input
 */
fluid.staticEditor.titleInput = function (edit, event) {
    clearTimeout(edit.titleTimer);
    edit.titleTimer = setTimeout(() => Promise.resolve(fluid.staticEditor.retitleNewPost(edit, event.target.value))
        .catch(error => fluid.staticEditor.setError(edit, error, "The title could not be held: ")), 300);
};

/**
 * Respond to an edit of the source in the source view, claiming it a little after the editing stops - see
 * fluid.sourceView
 * @param {Object} edit - The controller
 * @param {Event} event - The view's change, whose `detail` holds its `text`
 */
fluid.staticEditor.sourceChanged = function (edit, event) {
    clearTimeout(edit.inputTimer);
    edit.pendingInput = event.detail.text;
    // An edit which can't be held is reported, never dropped in silence - e.g. should the extension's relay fail
    edit.inputTimer = setTimeout(() => fluid.staticEditor.flushInput(edit).catch(error =>
        fluid.staticEditor.setError(edit, error, "Your edit could not be held: ")), 300);
};

/**
 * Record at once any edit of the source view still awaiting its pause - see `sourceChanged` - e.g. before
 * committing, so that what was typed or dropped a moment before is committed with the rest
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once it is recorded, or at once if none awaits
 */
fluid.staticEditor.flushInput = function (edit) {
    clearTimeout(edit.inputTimer);
    const text = edit.pendingInput;
    edit.pendingInput = undefined;
    return text === undefined ? Promise.resolve() : fluid.staticEditor.onInput(edit, text);
};

/**
 * Respond to the source view's cursor moving - while the page's own source is edited, the block holding its line is
 * marked in the page (see fluid-blockEditor.vue), and while a source of its framing is, the text of the framing
 * rendered from where it stands - see `showFramingPosition`
 * @param {Object} edit - The controller
 * @param {Event} event - The move, whose `detail` holds its `line` and `pos`
 */
fluid.staticEditor.sourceCursor = function (edit, event) {
    const target = fluid.staticEditor.target(edit);
    if (target && target.framing) {
        // The framing's text, rather than the page's blocks, shows where the cursor stands
        fluid.staticEditor.showFramingPosition(edit, event.detail.pos);
    } else if (event.detail.line !== edit.cursorLine) {
        edit.cursorLine = event.detail.line;
        document.dispatchEvent(new CustomEvent("fluid-source-cursor", {detail: JSON.stringify({line: event.detail.line})}));
    }
};

/**
 * Respond to a paste into the source view - one taken is marked by preventing the event's default
 * @param {Object} edit - The controller
 * @param {Event} event - The paste, whose `detail` holds its `text`
 */
fluid.staticEditor.sourcePaste = function (edit, event) {
    if (fluid.staticEditor.onSourcePaste(edit, event.detail.text)) {
        event.preventDefault();
    }
};

/**
 * Respond to a drop of files into the source view - one taken is marked by preventing the event's default
 * @param {Object} edit - The controller
 * @param {Event} event - The drop, whose `detail` holds its `files`
 */
fluid.staticEditor.sourceDrop = function (edit, event) {
    if (fluid.staticEditor.onSourceDrop(edit, event.detail.files)) {
        event.preventDefault();
    }
};

/**
 * Supply the source view with what is known of the site, for completing links, and of the component rendering the
 * source it edits, for completing the references of its template - see fluid.sourceView
 * @param {Object} edit - The controller
 * @param {Event} event - The request, whose `detail` receives the `site`
 */
fluid.staticEditor.sourceSite = function (edit, event) {
    event.detail.site = edit.site || null;
    event.detail.templateScope = fluid.staticEditor.templateScope(edit);
};

/**
 * Respond to the source's fold being toggled by the user - their folding is remembered for every panel
 * @param {Object} edit - The controller
 * @param {Event} event - The toggle of the <details>
 */
fluid.staticEditor.sourceToggled = function (edit, event) {
    const open = event.target.open;
    if (open !== edit.state.sourceOpen) {
        edit.state.sourceOpen = open;
        fluid.staticEditor.setPref(edit, "sourceOpen", open);
    }
    // The view was made folded, at no size - it measures itself again once shown
    if (open) {
        edit.source.view.requestMeasure();
    }
    fluid.staticEditor.holdRoom(edit);
};

/**
 * Keep the panel and its bar in the page - a page booting its own tree as it loads, e.g. for a live island, claims
 * the markup of its root element, and removes what it did not render, as it may when the editor reopens at once on
 * navigating. They are put back, unless the bridge has itself withdrawn them while it boots the page's tree
 * @param {Object} edit - The controller
 */
fluid.staticEditor.keepAttached = function (edit) {
    const root = document.documentElement;
    edit.attachObserver = new MutationObserver(() => {
        if (!edit.panel.isConnected && !root.hasAttribute("data-fluid-edit-booting")) {
            root.appendChild(edit.resizeBar);
            root.appendChild(edit.panel);
        }
    });
    edit.attachObserver.observe(root, {childList: true});
};

/**
 * Fetch the claim held on a source, dropping it if the page itself was built from its text - it has been published
 * since the claim was last seen
 * @param {Object} edit - The controller
 * @param {String} path - The source's path
 * @param {String} hash - The hash of the source this page was built from
 * @return {Promise<Claim|null>} The claim, or null
 */
fluid.staticEditor.current = async function (edit, path, hash) {
    const claim = await fluid.staticEditor.send(edit, {type: "claim-get", repo: edit.provenance.repo, path});
    let togo = claim || null;
    if (claim && claim.hash === hash) {
        await fluid.staticEditor.send(edit, {type: "claim-remove", id: claim.id, reason: "published"});
        togo = null;
    }
    return togo;
};

/**
 * Decide whether a page is served from a local copy of its site - from this machine, or a file - rather than from
 * where the site is published. Edits made on such a copy are committed to the repository, but its trace is of the
 * local build, which never records them, so they would be shown as waiting to be published for ever
 * @param {Location|URL} where - The page's location
 * @return {Boolean} `true` if the page is a local copy
 */
fluid.staticEditor.isLocalCopy = function (where) {
    const host = where.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return where.protocol === "file:" || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
        /^127\./.test(host) || host === "::1" || host === "0.0.0.0";
};

/**
 * Find the URL at which a local copy's page is published, from GitHub's record of the repository's Pages site
 * @param {Object} edit - The controller
 * @return {Promise<String|null>} The URL of the published page, or null if it can't be found
 */
fluid.staticEditor.publishedUrl = async function (edit) {
    let togo = null;
    try {
        const response = await fetch("https://api.github.com/repos/" + edit.provenance.repo + "/pages",
            {headers: {"Accept": "application/vnd.github+json"}, credentials: "omit"});
        if (response.ok) {
            const pages = await response.json();
            if (pages.html_url) {
                togo = new URL((edit.provenance.page || "/").replace(/^\//, ""), pages.html_url.replace(/\/?$/, "/")).href;
            }
        }
    } catch (error) {
        togo = null;
    }
    return togo;
};

/**
 * Show, in place of the panel's editing interface, that the page is a local copy, and where it may be edited instead
 * @param {Object} edit - The controller
 */
fluid.staticEditor.showLocalCopy = function (edit) {
    edit.state.mode = "local";
    edit.state.localCopyText = "You're viewing a local copy of " + edit.provenance.repo + ". Edits made here are committed, " +
        "but this copy is never rebuilt with them - open the published page to edit it in place there.";
    fluid.staticEditor.publishedUrl(edit).then(url => {
        if (url) {
            edit.state.localCopyHref = url;
            edit.state.localCopyLinkHidden = false;
        }
    });
};

/**
 * Start on the page: show any claim held on its sources, and listen for activation. A local copy of the site is
 * not edited - only told of, with where it is published
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once started
 */
fluid.staticEditor.start = async function (edit) {
    if (edit.localCopyCheck && fluid.staticEditor.isLocalCopy(location)) {
        edit.localCopy = true;
        edit.listeners = {
            [fluid.staticEditor.activateEvent]: () => fluid.staticEditor.dock(edit, true)
        };
        Object.entries(edit.listeners).forEach(([type, listener]) => document.addEventListener(type, listener));
        fluid.staticEditor.showLocalCopy(edit);
        if (fluid.staticEditor.recallSession()) {
            fluid.staticEditor.dock(edit, true);
        }
    } else {
        await fluid.staticEditor.startEditing(edit);
    }
};

/**
 * Start editing on a page of the published site: show any claim held on its sources, and listen for activation
 * @param {Object} edit - The controller
 * @return {Promise} Resolves once started
 */
fluid.staticEditor.startEditing = async function (edit) {
    edit.listeners = {
        // Text typed into the framing edited in place - see fluid.staticEditor.framingInPlace
        "input": event => fluid.staticEditor.onFramingInput(edit, event),
        // The selection moved within the framing edited in place moves the source view's cursor with it
        "selectionchange": () => fluid.staticEditor.onFramingSelection(edit),
        "fluid-block-edit-source": event => fluid.staticEditor.onBlockEdit(edit, JSON.parse(event.detail).text),
        // The layers of a widget pasted into a block - see fluid-blockEditor.vue
        "fluid-block-edit-files": event => fluid.staticEditor.addFiles(edit, JSON.parse(event.detail).files),
        // Files dropped onto a block - see fluid-blockEditor.vue
        "fluid-block-edit-drop": event => fluid.staticEditor.onBlockDrop(edit, JSON.parse(event.detail)),
        // The block in hand in the page - its lines are shown in the source view, which returns to the page's own
        // source if it shows another, e.g. the footer's
        "fluid-block-edit-focus": event => {
            // The page's own source, or the post it renders at its shadow URL
            const path = edit.provenance.source ? edit.provenance.source.path : edit.shadowEditing ? edit.shadowPath : null;
            if (path) {
                const range = JSON.parse(event.detail);
                if (edit.targetPath === path) {
                    edit.source.showBlock(range);
                } else {
                    fluid.staticEditor.switchTarget(edit, path).then(() => edit.source.showBlock(range));
                }
            }
        },
        [fluid.staticEditor.activateEvent]: () => edit.started.then(() => fluid.staticEditor.activate(edit)),
        [fluid.staticEditor.claimRemovedEvent]: event => edit.started.then(() => fluid.staticEditor.claimRemoved(edit, JSON.parse(event.detail)))
    };
    Object.entries(edit.listeners).forEach(([type, listener]) => document.addEventListener(type, listener));
    // The logo, published beside the editor's own SFCs
    edit.state.logoSrc = fluid.module.resolvePath("%fluid-components/staticEditing/images/edit-in-infusion-48.png");
    // The titles of the panel's controls, and of the marks it makes in the page, are shown as tooltips placed by
    // Popper - once loaded, from the site's copy of Infusion - see the foot of this file
    fluid.staticEditor.tooltipsLoaded.then(() => {
        if (fluid.titleTooltips && fluid.titleTooltips.bind && !edit.unbound) {
            edit.titleTooltips = fluid.titleTooltips.bind(document, fluid.staticEditor.tooltipScope, {className: "fluid-edit-tooltip", global: window});
            // Kept, as the panel is, while the page's tree boots - see bridge.js
            edit.titleTooltips.tooltip.node.setAttribute("data-fluid-edit-ui", "");
        }
    });
    edit.onFramingClick = event => fluid.staticEditor.onFramingClick(edit, event);
    document.addEventListener("click", edit.onFramingClick, true);
    edit.blocks = (edit.provenance.blocks || []).flatMap(block => [...document.querySelectorAll(block.selector)]);
    // A page with no source of its own, e.g. a list, edits nothing until something is chosen - its framing, or a new post
    edit.targetPath = edit.provenance.source ? edit.provenance.source.path : null;
    if (edit.provenance.source) {
        await fluid.staticEditor.showClaim(edit, await fluid.staticEditor.current(edit, edit.provenance.source.path, edit.provenance.source.hash));
    }
    // A claim on a source of the framing, made on any page, is shown on every page rendering it
    for (const framing of edit.provenance.framing || []) {
        const claim = await fluid.staticEditor.current(edit, framing.path, framing.hash);
        if (claim) {
            await fluid.staticEditor.showFraming(edit, framing, claim);
        }
    }
    // The new posts of a list page's section, held as claims, not yet published
    const section = fluid.staticEditor.section(edit);
    if (section) {
        const claims = await fluid.staticEditor.send(edit, {type: "claim-list", repo: edit.provenance.repo, prefix: section.contentDir + "/"});
        claims.filter(claim => !claim.baseSha && !claim.baseHash).forEach(claim => {
            edit.newClaims[claim.path] = claim;
        });
        fluid.staticEditor.showListHead(edit);
    }
    // The posts held in the browser are listed, and a shadow URL followed, as the page loads and as its fragment changes
    edit.onHashChange = () => edit.started.then(() => fluid.staticEditor.followShadow(edit));
    window.addEventListener("hashchange", edit.onHashChange);
    await fluid.staticEditor.followShadow(edit);
    fluid.staticEditor.updateBadge(edit);
    fluid.staticEditor.poll(edit);
    // The editor stays open as the user navigates the site in the tab
    const session = fluid.staticEditor.recallSession();
    if (session) {
        await fluid.staticEditor.activate(edit);
        if (session.framing) {
            await fluid.staticEditor.setFramingMode(edit, true);
        }
    }
};

/**
 * Make the controller of a page's editing panel - bound by fluid.staticEditor once its panel is rendered. The page
 * has been made live already - its component tree booted over it, and its blocks' components adapted for editing
 * @param {Object} state - The panel's reactive state, rendered by its template
 * @param {Object} source - The panel's source view - see fluid.sourceView
 * @param {Element} panel - The panel's rendered container
 * @param {Object} provenance - The page's provenance record
 * @param {Object} config - The editing client's configuration - `prefs`, the user's preferences,
 * `pollInterval`, how often the published trace is polled, in ms, and `localCopyCheck`, whether a page served from
 * this machine is told of as a local copy rather than edited - `true` unless `false` is given, e.g. by a client under
 * test, whose site is served locally
 * @return {Object} The controller
 */
fluid.staticEditor.bind = function (state, source, panel, provenance, config) {
    const edit = {
        state, source, panel, provenance,
        blocks: [],
        claim: null,
        // The claims held on the sources of the page's framing, by path - see `framing` in the provenance record
        framingClaims: {},
        // The path of the source the panel edits - the page's own, or one of its framing's
        targetPath: null,
        // For each source opened in the panel without a claim, what it was read as from the repository, by path
        bases: {},
        // The claims held on new posts, not yet in the repository, of the section a list page lists, by path
        newClaims: {},
        // The files a pasted widget brings, held until the next edit of the source claims them - see addFiles
        pendingFiles: {},
        filesPromise: null,
        // The new post being written, `{path}`, if any
        creating: null,
        framingMode: false,
        blockEditing: false,
        // The user's preferences for the panel - see setPref
        prefs: {sourceOpen: false, ...config.prefs},
        pollTimer: null,
        requestCount: 0,
        pollInterval: config.pollInterval || 15000,
        localCopyCheck: config.localCopyCheck !== false
    };
    state.framingRowHidden = !(provenance.framing || []).length;
    edit.onSourceToggle = event => fluid.staticEditor.sourceToggled(edit, event);
    panel.querySelector(".fluid-edit-source").addEventListener("toggle", edit.onSourceToggle);
    // Docked outside the <body>, after it, beside a bar setting it off - see fluid.staticEditor.dock
    edit.resizeBar = document.createElement("div");
    edit.resizeBar.className = "fluid-edit-resize-bar";
    edit.resizeBar.setAttribute("data-fluid-edit-ui", "");
    document.documentElement.insertBefore(edit.resizeBar, panel);
    fluid.staticEditor.keepAttached(edit);
    edit.started = fluid.staticEditor.start(edit).catch(error => console.error("The page's editing could not start:", error));
    return edit;
};

/**
 * Unbind the controller of an editing panel - its listeners, poll and bar
 * @param {Object} edit - The controller
 */
fluid.staticEditor.unbind = function (edit) {
    edit.unbound = true;
    clearTimeout(edit.pollTimer);
    if (edit.titleTooltips) {
        fluid.titleTooltips.unbind(edit.titleTooltips);
    }
    clearTimeout(edit.widgetsTimer);
    clearTimeout(edit.variantTimer);
    Object.entries(edit.listeners || {}).forEach(([type, listener]) => document.removeEventListener(type, listener));
    document.removeEventListener("click", edit.onFramingClick, true);
    window.removeEventListener("hashchange", edit.onHashChange);
    edit.attachObserver.disconnect();
    edit.resizeBar.remove();
};

// Where the titles of the panel's controls and of its marks in the page are shown as tooltips
fluid.staticEditor.tooltipScope = "[data-fluid-edit-ui], [data-fluid-framing-editable], .fluid-edit-list-head";
// The tooltips, and Popper placing them - see fluid-tooltip.vue, imported above
fluid.staticEditor.tooltipsLoaded = fluid.cell.waitFor(fluid.subscribeDocToInjections("fluid.titleTooltips", document));
</script>

<template>
    <!-- The editing client's own, which it keeps out of the page while the page's component tree is first booted -->
    <div class="fluid-edit-panel" data-fluid-edit-ui="" hidden="@{state.hidden}" data-fluid-edit-ready="@{state.ready}"
         data-fluid-edit-mode="@{state.mode}" data-fluid-claim-state="@{state.claimState}">
        <header><img class="fluid-edit-logo" src="@{state.logoSrc}" width="24" height="24" alt=""><strong>Edit in Infusion</strong>
            <button class="fluid-edit-icon-button fluid-edit-variant-button" disabled="@{state.variantDisabled}" aria-label="Make a variant of this site"
                    title="Make a variant of this site - a site of your own, which follows this one's changes while holding yours"
                    @onclick="{self}.makeVariant()"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M6 3v12M18 9a9 9 0 0 1-9 9M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"></path></svg></button>
            <button class="fluid-edit-close" title="Close the editor" aria-label="Close the editor" @onclick="{self}.close()">×</button></header>
        <!-- In place of everything below, on a local copy of the site - see fluid.staticEditor.showLocalCopy -->
        <div class="fluid-edit-local-copy"><span>@{state.localCopyText}</span>
            <a class="fluid-edit-local-copy-open" hidden="@{state.localCopyLinkHidden}" href="@{state.localCopyHref}">Edit the published page</a></div>
        <!-- What edits the page, scrolling within the share of the panel's height which "Ask me anything" leaves it, so
             that a long source never pushes that panel out of view -->
        <div class="fluid-edit-main">
            <!-- Beneath the header, so that it is in view however long the source shown below it -->
            <div class="fluid-edit-status" data-fluid-status-kind="@{state.statusKind}" role="status">@{state.status}</div>
            <div class="fluid-edit-bases" hidden="@{state.basesHidden}"><span>@{state.basesText}</span>
                <button class="fluid-edit-rebuild" disabled="@{state.basesDisabled}" @onclick="{self}.rebuildBases()">Rebuild from it</button></div>
            <div class="fluid-edit-variant" hidden="@{state.variantHidden}"><span class="fluid-edit-variant-text">@{state.variantText}</span>
                <a class="fluid-edit-variant-open" hidden="@{state.variantLinkHidden}" href="@{state.variantHref}" target="_blank" rel="noopener">Open your variant</a>
                <button class="fluid-edit-variant-make" hidden="@{state.variantMakeHidden}" disabled="@{state.variantDisabled}"
                        @onclick="{self}.makeVariant()">Make a variant</button></div>
            <div class="fluid-edit-framing-row" hidden="@{state.framingRowHidden}">
                <label><input type="checkbox" class="fluid-edit-framing" checked="@{state.framing}"
                              @onchange="{self}.framingChanged({0})"> Also edit framing</label>
                <button class="fluid-edit-icon-button fluid-edit-config" hidden="@{state.configHidden}" aria-label="Site configuration"
                        title="Site configuration - edit the site's configuration, wend.json, in a tab of its own"
                        @onclick="{self}.editConfig()"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10.5 2a2.5 2.5 0 0 1 2.5 2.5V5h4a1 1 0 0 1 1 1v4h.5a2.5 2.5 0 0 1 0 5H18v4a1 1 0 0 1-1 1h-4v-.5a2.5 2.5 0 0 0-5 0v.5H4a1 1 0 0 1-1-1v-4h.5a2.5 2.5 0 0 0 0-5H3V6a1 1 0 0 1 1-1h4v-.5A2.5 2.5 0 0 1 10.5 2z"></path></svg></button>
                <!-- The site's widgets, whether published or held in this browser - see fluid.staticEditor.refreshWidgets -->
                <span class="fluid-edit-widgets" hidden="@{state.widgetsHidden}" @onfluidlayerchoose="{self}.widgetChosen({0})"
                      @onfluidlayerdelete="{self}.widgetDelete({0})"><span @id="layerPicker"></span><button
                      class="fluid-edit-icon-button fluid-edit-widget-insert" disabled="@{state.insertDisabled}" aria-label="Insert"
                      title="Insert the chosen widget at the source's cursor" @onclick="{self}.insertWidget()"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M12 3v11M7 9.5l5 5 5-5M5 20h14"></path></svg></button><button
                      class="fluid-edit-icon-button fluid-edit-cleanup" disabled="@{state.cleanupDisabled}" aria-label="Clean up unused layers"
                      title="@{state.cleanupTitle}"
                      @onclick="{self}.cleanUpLayers()"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"></path></svg></button></span>
            </div>
            <div class="fluid-edit-tab-body" data-fluid-tab-kind="@{state.tabKind}">
                <div class="fluid-edit-updated" hidden="@{state.updatedHidden}"><a class="fluid-edit-path fl-monospace" href="@{state.pathHref}"
                    target="_blank" rel="noopener" title="Show this source on GitHub">@{state.path}</a> - last updated by <a class="fluid-edit-updated-by"
                    href="@{state.updatedByHref}" target="_blank" rel="noopener">@{state.updatedBy}</a> at <a class="fluid-edit-updated-at"
                    href="@{state.updatedHref}" title="@{state.updatedTitle}" target="_blank" rel="noopener">@{state.updatedDate}</a></div>
                <div class="fluid-edit-new" hidden="@{state.newHidden}">
                    <label>Title <input type="text" class="fluid-edit-new-title" placeholder="The title of the new post"
                                        @oninput="{self}.titleInput({0})"></label>
                </div>
                <div class="fluid-edit-state">@{state.stateText}</div>
                <!-- The source view announces what happens in it as events, which bubble to here - see fluid.sourceView.bind. Its
                     fold's "toggle", which does not bubble, is listened for by the controller - see fluid.staticEditor.bind -->
                <details class="fluid-edit-source" hidden="@{state.sourceHidden}" open="@{state.sourceOpen}"
                         @onfluidsourcechange="{self}.sourceChanged({0})"
                         @onfluidsourcecursor="{self}.sourceCursor({0})" @onfluidsourcepaste="{self}.sourcePaste({0})"
                         @onfluidsourcedrop="{self}.sourceDrop({0})" @onfluidsourcesite="{self}.sourceSite({0})">
                    <!-- The fold control of the source, as in the filter panels of imerss-bioinfo - a chevron turned down when unfolded -->
                    <summary><svg class="fluid-edit-chev" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"
                              stroke-linejoin="round"></path></svg> Edit as source</summary>
                    <!-- A tab for each source opened - the page's own, each of its framing, the site's configuration, a new
                         post - as the tabs of the layers of tldraw's Inspector, joined to the top of the editor, and spotted
                         while it holds an edit not yet committed. Written by the controller - see fluid.staticEditor.renderTabs -->
                    <div class="fluid-edit-tabs" role="tablist" hidden="@{state.tabsHidden}"></div>
                    <div class="fluid-edit-source-host" @id="sourceView"></div>
                </details>
            </div>
        </div>
        <!-- Beneath what edits the page, never scrolled with it - directly above the bar of "Ask me anything", or the
             panel's foot whilst it is closed. Shown on every page, since Commit reviews every edit held on the site,
             whether or not the page has a source of its own, and Discard discards every one - those of other pages once
             the user confirms. Above them, while the source edited holds no edit, where those held are -->
        <div class="fluid-edit-held-elsewhere" hidden="@{state.heldElsewhereHidden}">
            <span>@{state.heldElsewhereText}</span>
            <a href="@{state.heldElsewhereHref}" hidden="@{state.heldElsewhereLinkHidden}">@{state.heldElsewhereLinkText}</a>
        </div>
        <div class="fluid-edit-buttons">
            <button class="fluid-edit-commit" disabled="@{state.commitDisabled}" @onclick="{self}.commit()"
                    title="Review and commit the edits held on the site">Commit</button>
            <button class="fluid-edit-discard" disabled="@{state.discardDisabled}" @onclick="{self}.discard()"
                    title="Discard every edit held on the site">Discard all edits</button>
        </div>
        <!-- The "Ask me anything" panel, popped out from the sparkles at the panel's foot, set off from what is above it
             by a bar sharing the panel's height between them - made once, and thereafter only shown and hidden, keeping
             its conversation and the share the bar last gave it - see fluid.staticEditor.toggleAI -->
        <div class="fluid-edit-ai-bar" hidden="@{state.aiHidden}"></div>
        <div class="fluid-edit-ai" hidden="@{state.aiHidden}"></div>
        <footer class="fluid-edit-foot">
            <button class="fluid-edit-ai-toggle" title="Ask me anything - converse with an AI about this page and its widgets"
                    aria-expanded="@{state.aiOpen}" @onclick="{self}.toggleAI()"><svg width="16" height="16"
                    viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9zM5 15l.7 1.8 1.8.7-1.8.7L5 20l-.7-1.8-1.8-.7 1.8-.7z"></path></svg>
                <span>Ask me anything</span></button>
        </footer>
    </div>
</template>

<style>
/* The states of claims shown on a page's blocks, its framing and its list, and the editing panel. Every selector is
   keyed off a fluid-edit class or a data-fluid-claim-state attribute which only the page's editing writes, so that
   nothing here touches a page which is not being edited. */

:root {
    /* The monospaced face of paths, sources and code, wherever the editor shows them - its source view's too (see
       fluid-sourceView.vue), and Infusion's other views of code, which fall back to the same face without it. The
       extension's own pages declare it alike - see css/common.css of the extension */
    --fl-monospace: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
    --fluid-edit-uncommitted: #c77800;
    --fluid-edit-committed: #2b6cb0;
    --fluid-edit-conflict: #c53030;
    --fluid-edit-published: #2f855a;
}

[data-fluid-claim-state] {
    outline-offset: 6px;
    transition: outline-color 0.3s;
}

[data-fluid-claim-state="uncommitted"] {
    outline: 3px dashed var(--fluid-edit-uncommitted);
}

[data-fluid-claim-state="committed"] {
    outline: 3px solid var(--fluid-edit-committed);
    animation: fluid-edit-pulse 2s ease-in-out infinite;
}

[data-fluid-claim-state="conflict"] {
    outline: 3px solid var(--fluid-edit-conflict);
}

[data-fluid-claim-state="published"] {
    outline: 3px solid var(--fluid-edit-published);
}

@keyframes fluid-edit-pulse {
    50% { outline-color: color-mix(in srgb, var(--fluid-edit-committed) 35%, transparent); }
}

/* The row labelling the page's blocks with their claim's state - the label, and beside it, of the same height, the
   buttons committing and discarding the edit, as the panel's do */
.fluid-edit-label-row {
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    gap: 6px;
    margin-bottom: 10px;
    font: 600 12px/1.6 system-ui, sans-serif;
}

.fluid-edit-label {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 3px;
    color: #fff;
}

.fluid-edit-label-button {
    margin: 0;
    padding: 0 10px;
    border: 1px solid #a0aec0;
    border-radius: 3px;
    background: #fff;
    color: #1a202c;
    font: inherit;
    cursor: pointer;
}

.fluid-edit-label-button:hover {
    background: #edf2f7;
}

.fluid-edit-label-button[hidden] {
    display: none;
}

/* The changes an edit makes to the site's widgets, tagged at the end of its label - see renderLayerChanges */
.fluid-edit-label-layers {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-left: 8px;
    vertical-align: top;
}

.fluid-edit-label-layer {
    padding: 0 6px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.25);
    font-weight: 500;
}

.fluid-edit-label-uncommitted { background: var(--fluid-edit-uncommitted); }
.fluid-edit-label-committed { background: var(--fluid-edit-committed); }
.fluid-edit-label-conflict { background: var(--fluid-edit-conflict); }
.fluid-edit-label-published { background: var(--fluid-edit-published); }

/* The panel is docked beside the page's <body>, outside it - as Infusion's full-page editor docks its own, see
   edit/css/FluidEdit.css - so that the page's layout is disturbed as little as possible, and its
   scrollbar is drawn beside its own content. Whilst the panel is shown, the root element lays out the body, the resize
   bar setting off the panel (Infusion's fluid.resizeBar, see fluid.staticEditor.dock) and the panel side
   by side; the body scrolls within its share. A fixed element of the page is laid out within the body, which contains
   its paint */
html[fl-docking-area-mode~="edge"] {
    display: flex;
    height: 100vh;
    overflow: hidden;
}

html[fl-docking-area-mode~="edge"] > body {
    flex: 1 1 auto;
    min-width: 0;
    height: 100vh;
    box-sizing: border-box;
    overflow-y: auto;
    contain: paint;
}

html[fl-docking-area-mode~="minimized"] > .fluid-edit-panel,
html[fl-docking-area-mode~="minimized"] > .fluid-edit-resize-bar,
html:not([fl-docking-area-mode]) > .fluid-edit-panel,
html:not([fl-docking-area-mode]) > .fluid-edit-resize-bar,
html[fl-docking-area-mode~="minimized"] > .fl-resize-bar {
    display: none;
}

/* Until it is bound as a fluid.resizeBar, a ridge setting the panel off */
.fluid-edit-resize-bar {
    flex: 0 0 4px;
    background: rgba(128, 128, 128, 0.35);
}

.fluid-edit-panel {
    flex: 0 0 min(40vw, 640px);
    min-width: 0;
    height: 100vh;
    /* Its height is fixed, and shared between what edits the page, which scrolls, and "Ask me anything" */
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 8px;
    box-sizing: border-box;
    padding: 12px;
    background: #fbfbfa;
    color: #1a1a1a;
    border-left: 4px solid #888;
    font: 14px/1.4 system-ui, sans-serif;
}

.fluid-edit-panel[hidden] {
    display: none;
}

/* Shown once, settled - see fluid.staticEditor.activate */
.fluid-edit-panel:not([hidden]) {
    animation: fluid-edit-panel-in 0.15s ease-out;
}

@keyframes fluid-edit-panel-in {
    from { opacity: 0; }
}

/* The page's own styles, e.g. Bootstrap's, would otherwise reach the panel's controls */
.fluid-edit-panel label {
    display: flex;
    gap: 6px;
    align-items: center;
    margin: 0;
    font-weight: normal;
}

.fluid-edit-panel [hidden] {
    display: none !important;
}

/* "Also edit framing" with the site's configuration beside it, then, after a small fixed gap, the site's widgets */
.fluid-edit-framing-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 6px;
    align-items: center;
}

.fluid-edit-widgets {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: 18px;
}

.fluid-edit-widgets[hidden] {
    display: none;
}

.fluid-edit-new input {
    flex: 1;
    font: inherit;
    padding: 4px 6px;
}

.fluid-edit-panel[data-fluid-claim-state="uncommitted"] { border-left-color: var(--fluid-edit-uncommitted); }
.fluid-edit-panel[data-fluid-claim-state="committed"] { border-left-color: var(--fluid-edit-committed); }
.fluid-edit-panel[data-fluid-claim-state="conflict"] { border-left-color: var(--fluid-edit-conflict); }

.fluid-edit-panel header {
    display: flex;
    gap: 8px;
    align-items: center;
}

.fluid-edit-panel header strong {
    flex: 1;
    font-size: 16px;
}

.fluid-edit-logo {
    flex: none;
    display: block;
}

.fluid-edit-logo:not([src]), .fluid-edit-logo[src=""] {
    visibility: hidden;
}

.fluid-edit-panel .fluid-edit-close {
    flex: none;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 3px;
    background: none;
    color: #555;
    font: 18px/1 system-ui, sans-serif;
    cursor: pointer;
}

.fluid-edit-panel .fluid-edit-close:hover {
    background: #e2e8f0;
    color: #1a202c;
}

/* Paths, names and code shown in the panel */
.fl-monospace {
    font-family: var(--fl-monospace);
}


.fluid-edit-updated {
    font-size: 12px;
    opacity: 0.85;
}

/* The source's own <textarea>, shown should the source view be unavailable - not Ask Anything's, which holds free text */
.fluid-edit-source textarea {
    flex: 1;
    width: 100%;
    box-sizing: border-box;
    resize: none;
    font: 13px/1.5 var(--fl-monospace);
    padding: 8px;
}

.fluid-edit-panel button {
    font: inherit;
    padding: 4px 12px;
}

.fluid-edit-state {
    font-weight: 600;
}

.fluid-edit-status {
    min-height: 1.4em;
    font-size: 12px;
    color: #555;
    overflow-wrap: anywhere;
}

/* A notice that a base of the site has moved on, offering to rebuild it */
.fluid-edit-bases {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    padding: 6px 10px;
    border-left: 4px solid #2b6cb0;
    border-radius: 3px;
    background: #ebf4ff;
    font-size: 13px;
}

.fluid-edit-bases[hidden] {
    display: none;
}

/* A notice offering to make a variant of the site, which shows how its making goes, in the colours of the bases' */
.fluid-edit-variant {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    padding: 6px 10px;
    border-left: 4px solid #2b6cb0;
    border-radius: 3px;
    background: #ebf4ff;
    font-size: 13px;
}

.fluid-edit-variant[hidden], .fluid-edit-variant [hidden] {
    display: none;
}

.fluid-edit-variant-open {
    font-weight: 600;
}

/* On a local copy of the site, which is not edited, the panel shows only its header, without the offer of a variant,
   and a notice of where the site is published, in the colours of the variant's - see fluid.staticEditor.showLocalCopy */
.fluid-edit-panel[data-fluid-edit-mode="local"] > :not(header, .fluid-edit-local-copy),
.fluid-edit-panel[data-fluid-edit-mode="local"] .fluid-edit-variant-button,
.fluid-edit-panel:not([data-fluid-edit-mode="local"]) > .fluid-edit-local-copy,
.fluid-edit-local-copy [hidden] {
    display: none;
}

.fluid-edit-local-copy {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    padding: 6px 10px;
    border-left: 4px solid #2b6cb0;
    border-radius: 3px;
    background: #ebf4ff;
    font-size: 13px;
}

.fluid-edit-local-copy-open {
    font-weight: 600;
}

/* An error, in the colour the extension's popup shows its own in, set apart from the notes of progress */
.fluid-edit-status[data-fluid-status-kind="error"] {
    padding: 6px 10px;
    border-left: 4px solid #b7410e;
    border-radius: 3px;
    background: #fdf0ea;
    color: #b7410e;
    font-size: 13px;
    font-weight: 600;
}

/* The framing of a page - e.g. its footer, rendered by an SFC shared by every page - marked by attributes alone, since
   the page's live tree renders it, and a label inserted amongst its nodes would be removed as it renders afresh */
/* Its label is placed against it - an element the page positions statically is positioned relatively for it, but one the
   page positions itself, e.g. a navbar fixed at the top, is left as it is, lest its layout be lost - see
   fluid.staticEditor.anchorFraming */
[data-fluid-framing][data-fluid-framing-anchor] {
    position: relative;
}

[data-fluid-framing]::before {
    content: attr(data-fluid-claim-label);
    position: absolute;
    top: -22px;
    left: 0;
    z-index: 1;
    padding: 2px 8px;
    border-radius: 3px;
    font: 600 12px/1.6 system-ui, sans-serif;
    color: #fff;
    background: var(--fluid-edit-uncommitted);
}

[data-fluid-framing][data-fluid-claim-state="committed"]::before { background: var(--fluid-edit-committed); }
[data-fluid-framing][data-fluid-claim-state="conflict"]::before { background: var(--fluid-edit-conflict); }
[data-fluid-framing][data-fluid-claim-state="published"]::before { background: var(--fluid-edit-published); }
[data-fluid-framing][data-fluid-claim-state="editable"] { outline: 2px dotted #888; }
[data-fluid-framing][data-fluid-claim-state="editable"]::before { background: #666; }
[data-fluid-framing][data-fluid-claim-state="editable"] { cursor: pointer; }
[data-fluid-framing][data-fluid-claim-state="editing"] { outline: 2px solid var(--fluid-edit-committed); }
[data-fluid-framing][data-fluid-claim-state="editing"]::before { background: var(--fluid-edit-committed); }

/* The head of a list of posts - "+" to write a new one */
.fluid-edit-list-head {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 16px 0;
    font: 14px/1.4 system-ui, sans-serif;
}

.fluid-edit-list-head:empty {
    display: none;
}

.fluid-edit-new-post {
    align-self: flex-start;
    width: 36px;
    height: 36px;
    border: 2px dashed #888;
    border-radius: 50%;
    background: transparent;
    font: 600 22px/1 system-ui, sans-serif;
    color: #555;
    cursor: pointer;
}

.fluid-edit-new-post:hover {
    border-color: var(--fluid-edit-committed);
    color: var(--fluid-edit-committed);
}

/* A post held in the browser, not yet published, as the site lists it - marked by attributes alone, as the framing is -
   see setHeldPosts in the extension's bridge.js */
[data-fluid-held] {
    position: relative;
    outline: 2px dashed var(--fluid-edit-uncommitted);
    outline-offset: 6px;
}

[data-fluid-held]::before {
    content: attr(data-fluid-claim-label);
    position: absolute;
    top: -26px;
    right: 0;
    z-index: 1;
    padding: 2px 8px;
    border-radius: 3px;
    font: 600 12px/1.6 system-ui, sans-serif;
    color: #fff;
    background: var(--fluid-edit-uncommitted);
}

[data-fluid-held][data-fluid-claim-state="committed"] { outline-color: var(--fluid-edit-committed); }
[data-fluid-held][data-fluid-claim-state="committed"]::before { background: var(--fluid-edit-committed); }
[data-fluid-held][data-fluid-claim-state="conflict"] { outline-color: var(--fluid-edit-conflict); }
[data-fluid-held][data-fluid-claim-state="conflict"]::before { background: var(--fluid-edit-conflict); }

/* The markdown source, folded away while the page's blocks are edited in place - the panel is then a narrow card, leaving
   the page to be edited; unfolded, it fills the panel beside the page */
/* Unfolded, the source takes the height the panel's other controls leave it, above the Commit and Discard buttons, which
   are outside what scrolls - its editor grows and shrinks with the panel, showing a scrollbar of its own. Each part of
   it shrinks no further than what it holds at its least - the editor's least height, its tabs and its fold - so that
   only the editor gives up room; in a window too short even for that, what edits the page scrolls, the buttons still
   in view beneath it */
.fluid-edit-source[open] {
    flex: 1 1 auto;
    min-height: auto;
    display: flex;
    flex-direction: column;
}

.fluid-edit-source[open]::details-content {
    flex: 1 1 0;
    min-height: auto;
    display: flex;
    flex-direction: column;
}

.fluid-edit-source > summary {
    margin-bottom: 6px;
}

.fluid-edit-source-host {
    flex: 1 1 0;
    min-height: 36px;
    display: flex;
    flex-direction: column;
}

/* Outside what edits the page, never shrunk nor scrolled away - the editor shrinks to leave room for them */
.fluid-edit-buttons {
    flex: none;
    display: flex;
    gap: 8px;
}

.fluid-edit-buttons button {
    cursor: pointer;
}

/* Where the edits held on the site are, while the source edited holds none */
.fluid-edit-held-elsewhere {
    flex: none;
    font-size: 0.9em;
    color: #555;
    margin-bottom: 6px;
    overflow-wrap: anywhere;
}

.fluid-edit-held-elsewhere[hidden] {
    display: none;
}

.fluid-edit-held-elsewhere a {
    display: block;
}

.fluid-edit-held-elsewhere a[hidden] {
    display: none;
}

/* Plainly unavailable whilst there is nothing to commit or discard */
.fluid-edit-buttons button:disabled {
    opacity: 0.4;
    cursor: not-allowed;
}

.fluid-edit-source[hidden] {
    display: none;
}

/* The fold control, as in the filter panels of imerss-bioinfo - a chevron, turned down while unfolded */
.fluid-edit-source summary {
    display: flex;
    gap: 6px;
    align-items: center;
    cursor: pointer;
    color: #444;
    list-style: none;
    user-select: none;
}

.fluid-edit-source summary::-webkit-details-marker {
    display: none;
}

.fluid-edit-chev {
    flex: none;
    color: #777;
    transition: transform 0.16s ease;
}

.fluid-edit-source[open] > summary > .fluid-edit-chev {
    transform: rotate(90deg);
}

.fluid-edit-source textarea {
    min-height: 80px;
}

/* Framing edited in place - its literal text may be typed into, and what its template interpolates is set off as
   templated, read-only, its tooltip suggesting Ask Anything instead - see fluid.staticEditor.framingInPlace */
[data-fluid-framing-editable]:focus-within {
    outline-style: solid;
}

[data-fluid-framing-editable] [data-fluid-templated] {
    outline: 1.5px dashed #2b6cb0;
    outline-offset: 1px;
    border-radius: 2px;
    background: rgba(66, 153, 225, 0.18);
    cursor: help;
}

/* Material of the page another source supplies through its templates - another page, or the site's configuration -
   shift-clicked to go there - see fluid.staticEditor.markSourced */
[data-fluid-sourced] {
    outline: 1.5px dashed #2b6cb0;
    outline-offset: 1px;
    border-radius: 2px;
    background-color: rgba(66, 153, 225, 0.12);
}

/* The text of the framing rendered from where the source view's cursor stands - see
   fluid.staticEditor.showFramingPosition */
::highlight(fluid-framing-cursor) {
    background-color: rgba(43, 108, 176, 0.28);
}

/* What edits the page scrolls within its share of the panel, whose own height is fixed */
.fluid-edit-main {
    flex: 1 1 0;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

/* The tabs of the sources opened, as the tabs of the layers of tldraw's Inspector (fluid-demos-inspector.vue) - square,
   each tinted by its kind, the one shown underlined - joined to the top of the editor beneath them */
.fluid-edit-panel {
    --fluid-tab-content: #dbe8fb;
    --fluid-tab-framing: #d9f2e6;
    --fluid-tab-config: #ebe1fb;
    --fluid-tab-new: #fbecd3;
}

.fluid-edit-tabs {
    display: flex;
    flex: 0 0 auto;
    overflow-x: auto;
}

.fluid-edit-tab {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 16em;
    height: 28px;
    box-sizing: border-box;
    padding: 4px 6px 3px;
    background: var(--fluid-tab-content);
    color: #222;
    font-size: 13px;
    white-space: nowrap;
    cursor: pointer;
}

.fluid-edit-tab[data-fluid-tab-kind="framing"] { background: var(--fluid-tab-framing); }
.fluid-edit-tab[data-fluid-tab-kind="config"] { background: var(--fluid-tab-config); }
.fluid-edit-tab[data-fluid-tab-kind="new"] { background: var(--fluid-tab-new); }

.fluid-edit-tab[aria-selected="true"] {
    border-bottom: #747a80 solid 3px;
}

.fluid-edit-tab:focus-visible {
    outline: 2px solid #2b6cb0;
    outline-offset: -2px;
}

.fluid-edit-tab-label {
    overflow: hidden;
    text-overflow: ellipsis;
}

/* The mark of a tab holding an edit not yet committed - a small spot in the colour of its text, softened. Its claim's
   state, which it bears too, draws no outline about it, as it does about a page's blocks */
.fluid-edit-tab-dirty, .fluid-edit-tab-dirty[data-fluid-claim-state] {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
    opacity: 0.7;
    outline: none;
    animation: none;
}

.fluid-edit-panel .fluid-edit-tab-close {
    padding: 0 2px;
    border: 0;
    background: none;
    color: inherit;
    font: 14px/1 system-ui, sans-serif;
    opacity: 0.55;
    cursor: pointer;
}

.fluid-edit-tab-close:hover {
    opacity: 1;
}

/* The tabs, once shown, are joined to the top of the editor */
.fluid-edit-tabs:not([hidden]) + .fluid-edit-source-host .fluid-edit-source-view {
    border-top-left-radius: 0;
}

.fluid-edit-tab-body {
    flex: 1 1 auto;
    min-height: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

/* Icons standing for the panel's lesser controls, each named by its tooltip */
.fluid-edit-panel .fluid-edit-icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 3px 5px;
    border: 1px solid #cbd5e0;
    border-radius: 3px;
    background: #fff;
    color: #2d3748;
    cursor: pointer;
}

.fluid-edit-icon-button:hover:not(:disabled) {
    background: #edf2f7;
}

.fluid-edit-icon-button:disabled {
    color: #a0aec0;
    cursor: default;
}

/* The foot of the panel, from which the sparkles pop out "Ask me anything" */
.fluid-edit-foot {
    flex: none;
    display: flex;
    margin: 0 -12px -12px;
    padding: 4px 8px;
    border-top: 1px solid #e2e8f0;
}

.fluid-edit-panel .fluid-edit-ai-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 8px;
    border: 0;
    border-radius: 4px;
    background: none;
    color: #6b46c1;
    font-size: 13px;
    cursor: pointer;
}

.fluid-edit-ai-toggle:hover {
    background: #f3eefe;
}

.fluid-edit-ai-toggle[aria-expanded="true"] {
    color: #fff;
    background: #6b46c1;
}

.fluid-edit-ai-bar {
    flex: none;
    height: 6px;
    margin: 0 -12px;
    background: #e2e8f0;
    cursor: row-resize;
}

/* Slid open from the sparkles beneath it, and closed into them, by its basis - see fluid.staticEditor.toggleAI */
/* It gives up room too, to its least height, should what edits the page need more than its share leaves it */
.fluid-edit-ai {
    flex: 0 1 40%;
    min-height: 160px;
    overflow: hidden;
}

.fluid-edit-ai.fluid-edit-ai-sliding {
    min-height: 0;
    transition: flex-basis 0.2s ease;
}

.fluid-edit-ai-bar[hidden], .fluid-edit-ai[hidden] {
    display: none;
}

/* Whilst the source is folded away, as whilst the page's blocks are edited in place, the panel is a narrow column */
.fluid-edit-panel:has(.fluid-edit-source:not([open])) {
    flex-basis: 320px;
}
</style>
