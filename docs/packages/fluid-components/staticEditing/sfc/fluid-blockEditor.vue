<!-- What the block editor relies on, published beside it: the serialiser of a block's DOM back to markdown, the reader
     of widgets dropped as ZIP files, and fluid.withEditing, which it is broadcast beside -->
<script src="../js/fluid-markdownSerializer.js"></script>
<script src="../js/fluid-zip.js"></script>
<fluid-import src="fluid-withEditing.vue"></fluid-import>

<script>
"use strict";

// The block editor - a mixin layer making a block of rendered markdown editable in place, for people who never want to
// see a "#". Broadcast by the extension's editing root, beside fluid.withEditing, onto each component rendering a block
// of content, e.g. wend.content - see bridge.js. A successor of Infusion's pell-edit demo, without execCommand.
//
// The source is segmented by the site's own pipeline into its top-level blocks, each with the lines it was parsed
// from (wendMarkdown.segment). Each block whose rendering the serialiser reproduces (fluid-markdownSerializer.js,
// `roundTrips`) is made contenteditable in place; any other - an island, a table, a fence, raw HTML, a paragraph with a
// footnote - is marked as edited through the source view alone. A moment after the user stops typing in a block
// (fluid.blockEditor.liveDelay), and when they leave it or format it from the toolbar, its DOM is serialised back to
// markdown and spliced into the source in place of its lines alone, so that every other block's source is kept as
// written - see fluid.blockEditor.commitLive. The source is then announced, as the event
// "fluid-block-edit-source", dispatched from the container and bubbling to the document, to the extension, which holds it as the claim and renders it as for any
// edit of the source - so that what is shown is always the site's own rendering of the markdown.
// The serialiser, the global fluid.markdownSerializer, is loaded by this SFC's own <script src> above.
//
// Widgets - components written into content as an island element bearing `fluid-layers`, `fluid-id` and
// `fluid-potentia` (fluid.potentiaAttribute, and the codec fluid.ptf.islandMarkup in Infusion) - may be inserted from
// the toolbar, and copied, cut and pasted as PTF - a paste lands at the caret, splitting a paragraph or heading it falls
// within. The state a widget comes to hold, e.g. a counter's count, is written back into its element's potentia when
// the user leaves it. The layers a pasted widget brings are announced, as the event "fluid-block-edit-files"
// {files: [{path, text, layer, pageDiffers}]}, so that the extension commits them with the source, as SFCs of the
// site's static/sfc - see `widgets` in the page's provenance record - asking first before replacing any it holds otherwise.
// A file dropped onto the blocks - a widget as a ZIP file, or an image - is announced as the event "fluid-block-edit-drop"
// {slot, files: [{name, type, content}]}, `content` its base64: the extension reads it (fluid-zip.js, which this SFC loads), holds its
// files, and fills the slot, where it was dropped, with what it makes of it - see fluid.blockEditor.fillSlotById.

fluid.def("fluid.blockEditor", {
    // Whether the block is edited in place - switched by the extension's bridge
    blockEditing: false,
    // The top-level blocks of the source, each with its lines in the whole file
    blocks: "$compute:fluid.blockEditor.segment({self}.editSource, {self}.renderer)",
    // The source and renderer are supplied with the blocks made from them, since the binding is applied a frame later,
    // when the component may be turning over and its members unavailable to read
    bindBlocks: "$effect:fluid.blockEditor.bind({self}, {self}.view.container, {self}.editedHtml, {self}.blocks, {self}.blockEditing, {self}.editSource, {self}.renderer)",
    view: {
        $component: {
            // Whilst its blocks are edited in place, a block which is equivalent to its source's rendering is kept as it
            // stands as the source is rendered afresh - e.g. one just committed as it is typed in, keeping its caret, and
            // anything typed which the markdown cannot hold, e.g. a space ending it. See fluid.isKeptAsItStands
            canonizer: "$compute:fluid.blockEditor.canonizer({$parent}.blockEditing)"
        }
    }
});

/**
 * The canonizer by which a block is judged equivalent to its source's rendering, whilst blocks are edited in place - the
 * same by which a block is judged editable, see fluid.blockEditor.apply
 * @param {Boolean} on - Whether the blocks are edited in place
 * @return {String|null} The canonizer's global name, or null
 */
fluid.blockEditor.canonizer = on => on ? fluid.blockEditor.canonizerName : null;

// The global name of the canonizer of a block - see fluid.markdownSerializer.canonical
fluid.blockEditor.canonizerName = "fluid.markdownSerializer.canonical";

/**
 * Announce an edit of a container, as an event dispatched from the container, bubbling - so that a host listening on
 * the document, as the extension does, hears every container's, and one listening on a container, e.g. a page holding
 * several, hears its own alone. Its detail is JSON, as the extension's bridge reads it across worlds. A container no
 * longer in the document announces on the document itself
 * @param {Object} record - The container's record
 * @param {String} type - The event's type, e.g. "fluid-block-edit-source"
 * @param {Object} detail - What is announced
 */
fluid.blockEditor.announce = function (record, type, detail) {
    const target = record.container && record.container.isConnected ? record.container : document;
    target.dispatchEvent(new CustomEvent(type, {detail: JSON.stringify(detail), bubbles: true}));
};

// What is held of each container being edited, keyed by the container - its component, its blocks, the elements
// rendering them, the source, and where to restore focus once the source is next rendered
fluid.blockEditor.records = new WeakMap();

// The widgets which may be inserted - `{layer}` for each, from the page's provenance, as the bridge holds it - joined by
// those whose layers are pasted
fluid.blockEditor.widgets = (window.fluidEditBridge?.widgets?.layers || []).map(widget => ({layer: widget.layer}));
// Where the SFCs of a pasted widget's layers are written in the repository
fluid.blockEditor.widgetDir = window.fluidEditBridge?.widgets?.dir || "static/sfc";

/**
 * Segment the source of the block into its top-level blocks, by the site's own pipeline
 * @param {String|null} source - The whole text of the source, front matter and all, or null if none is held yet
 * @param {String} rendererName - The name of the global holding the site's markdown pipeline
 * @return {Object[]} The blocks, as by wendMarkdown.segment, with `startLine` and `endLine` of the whole text, or
 * an empty array if there is no source
 */
fluid.blockEditor.segment = function (source, rendererName) {
    let togo = [];
    if (source !== null && source !== undefined) {
        const pipeline = window[rendererName];
        const md = fluid.blockEditor.renderer(rendererName);
        const body = pipeline.splitFrontMatter(source).body;
        const offset = source.substring(0, source.length - body.length).split("\n").length - 1;
        togo = pipeline.segment(md, body).map(block => ({...block,
            startLine: block.startLine === null ? null : block.startLine + offset,
            endLine: block.endLine === null ? null : block.endLine + offset}));
    }
    return togo;
};

/**
 * The convention of the markdown which the site's pipeline reads, as the serialiser is to write it - see
 * SerializerOptions in fluid-markdownSerializer.js. A pipeline which reads each newline within a paragraph as a line
 * break, as markdown-it's option `breaks` does, declares `breaks: true`, e.g. the pipeline of a social.wiki profile's
 * bio. Wend's pipeline declares nothing, and is read by CommonMark's convention
 * @param {String} rendererName - The name of the global holding the site's markdown pipeline
 * @return {SerializerOptions} The options of the serialiser
 */
fluid.blockEditor.serializerOptions = function (rendererName) {
    return {breaks: window[rendererName]?.breaks === true};
};

/**
 * Find the site's markdown renderer, made once - shared with fluid.withEditing
 * @param {String} rendererName - The name of the global holding the pipeline
 * @return {Object} The renderer
 */
fluid.blockEditor.renderer = function (rendererName) {
    const pipeline = window[rendererName];
    fluid.withEditing.renderers[rendererName] = fluid.withEditing.renderers[rendererName] || pipeline.make(pipeline.browserLibs(window));
    return fluid.withEditing.renderers[rendererName];
};

/**
 * Determine whether a node is of no account in matching blocks to the DOM - whitespace between them, or a comment
 * @param {Node} node - The node
 * @return {Boolean} `true` if it is to be passed over
 */
fluid.blockEditor.isInsignificant = node => node.nodeType === 8 || node.nodeType === 3 && node.nodeValue.trim() === "";

/**
 * Bind editing to the elements rendering the blocks, once the block has rendered - or remove it
 * @param {Object} that - The component
 * @param {Element} container - The element the component renders into
 * @param {String} html - The HTML it renders, so that binding follows each rendering
 * @param {Object[]} blocks - The blocks of its source
 * @param {Boolean} on - Whether the block is edited in place
 * @param {String} source - The source the blocks were made from
 * @param {String} rendererName - The name of the global holding the site's markdown pipeline
 */
fluid.blockEditor.bind = function (that, container, html, blocks, on, source, rendererName) {
    if (container && !fluid.isUnavailable(container)) {
        // After the rendering of `html` has been patched into the container
        requestAnimationFrame(() => fluid.blockEditor.apply(that, container, blocks, on, source, rendererName));
    }
};

/**
 * Mark each element rendering a block with how it may be edited, and restore any focus awaiting the rendering
 * @param {Object} that - The component
 * @param {Element} container - The element the component renders into
 * @param {Object[]} blocks - The blocks of its source
 * @param {Boolean} on - Whether the block is edited in place
 * @param {String} source - The source the blocks were made from
 * @param {String} rendererName - The name of the global holding the site's markdown pipeline
 */
fluid.blockEditor.apply = function (that, container, blocks, on, source, rendererName) {
    const record = fluid.blockEditor.records.get(container) || fluid.blockEditor.listen(container);
    record.that = that;
    // As the blocks were made - not read from the component, which may be turning over as the frame runs, its members
    // unavailable, so that reading one would throw and leave the blocks just rendered unmarked, and not editable
    record.source = source;
    record.renderer = rendererName;
    // The convention of the markdown, as the site's pipeline declares it - see fluid.blockEditor.serializerOptions
    record.serializerOptions = fluid.blockEditor.serializerOptions(rendererName);
    record.elements = [];
    // Those marked before - which lose their marks, other than being editable, which those still editable keep, since
    // an element made not editable loses the focus, e.g. a block the user has just gone into as the block they left
    // is rendered afresh
    const marked = [...container.querySelectorAll("[data-fluid-block]")];
    marked.forEach(element => {
        ["data-fluid-block", "data-fluid-block-index", "data-fluid-block-current"].forEach(name => element.removeAttribute(name));
    });
    container.classList.toggle("fluid-block-editing", !!on);
    if (!on && fluid.blockEditor.grip.record && fluid.blockEditor.grip.record.container === container) {
        fluid.blockEditor.grip.hide();
    }
    if (!on) {
        container.classList.remove("fluid-block-empty");
    }
    if (on) {
        const pipeline = window[rendererName];
        const md = fluid.blockEditor.renderer(rendererName);
        const render = markdown => pipeline.renderBody(md, markdown);
        const nodes = [...container.childNodes].filter(node => !fluid.blockEditor.isInsignificant(node));
        let cursor = 0;
        blocks.forEach((block, index) => {
            const holder = document.createElement("template");
            holder.innerHTML = block.html;
            const count = [...holder.content.childNodes].filter(node => !fluid.blockEditor.isInsignificant(node)).length;
            const own = nodes.slice(cursor, cursor + count);
            cursor += count;
            const element = own.length === 1 && own[0].nodeType === 1 ? own[0] : null;
            if (element) {
                // What the page shows of a block is the rendering of its source, and nothing else - see sweepUnrendered
                fluid.blockEditor.sweepUnrendered(element, block);
                const editable = block.startLine !== null && fluid.markdownSerializer.roundTrips(element, render, record.serializerOptions);
                element.setAttribute("data-fluid-block", editable ? "editable" : block.kind === "island" ? "island" : "source");
                element.setAttribute("data-fluid-block-index", String(index));
                if (editable) {
                    element.setAttribute("contenteditable", "true");
                }
                record.elements[index] = element;
            }
        });
        record.blocks = blocks;
        // A body with nothing in it, e.g. a post just begun, offers a place to click into or drop onto
        container.classList.toggle("fluid-block-empty", fluid.blockEditor.isEmpty(record));
        // The widget selected stays so, on its element as rendered afresh
        const selectedId = record.selectedIsland ? record.selectedIsland.getAttribute("fluid-id") : null;
        fluid.blockEditor.selectIsland(record, selectedId ?
            container.querySelector(`[fluid-layers][fluid-id="${CSS.escape(selectedId)}"]`) : null);
        fluid.blockEditor.restoreFocus(record);
        if (fluid.blockEditor.cursorLine !== undefined) {
            const index = blocks.findIndex(block => block.startLine !== null && fluid.blockEditor.cursorLine >= block.startLine &&
                fluid.blockEditor.cursorLine < block.endLine);
            if (record.elements[index]) {
                record.elements[index].setAttribute("data-fluid-block-current", "");
            }
        }
    } else {
        fluid.blockEditor.selectIsland(record, null);
        fluid.blockEditor.toolbar.hide();
    }
    // Those marked before which are no longer editable blocks, or all of them, when blocks are not edited in place
    marked.filter(element => element.getAttribute("data-fluid-block") !== "editable").forEach(element => element.removeAttribute("contenteditable"));
};

/**
 * Hold a block's element to the invariant that what it shows is the rendering of its source alone. Infusion's
 * rendering leaves in place any node it did not make, as it must for those which others add, e.g. a widget loader -
 * but within a block, a node the editor or the browser made, e.g. the element wrapping text made a link, or one typed
 * into before the source was committed, would otherwise survive the rendering of the edit beside the rendering's own
 * nodes for it, as a ghost, and be read back into the source, duplicating it on every edit. Once the source is
 * rendered, each such node is removed. Should the element then differ from the rendering of its block nonetheless, it
 * is reported, since the source would no longer be what is shown
 * @param {Element} element - The block's element, as rendered
 * @param {Object} block - Its block, with the `html` its source renders to
 */
fluid.blockEditor.sweepUnrendered = function (element, block) {
    // A block which is itself a widget's element is the widget's own to render, whatever it holds - e.g. an editor or a
    // map it mounted, which Infusion's rendering did not make
    if (element.flOwned && !element.hasAttribute("fluid-layers")) {
        const strays = [];
        const walk = node => [...node.childNodes].forEach(child => {
            // A widget's element renders itself, as its own component's
            if (!child.flOwned) {
                strays.push(child);
            } else if (!(child.nodeType === 1 && child.hasAttribute("fluid-layers"))) {
                walk(child);
            }
        });
        walk(element);
        strays.forEach(node => node.remove());
        if (strays.length > 0 && block.kind !== "island") {
            const holder = document.createElement("template");
            holder.innerHTML = block.html;
            const rendered = holder.content.firstElementChild;
            // Compared as trees, canonically - attributes in any order, and the editor's own marks disregarded
            if (rendered && fluid.markdownSerializer.canonicalChildren(rendered) !== fluid.markdownSerializer.canonicalChildren(element)) {
                console.warn("Edit in Infusion: a block differs from the rendering of its source", element, block.html);
            }
        }
    }
};

/**
 * Determine whether an event arose within a container's own blocks, rather than within a block editor nested in it
 * @param {Element} container - The container
 * @param {Event} event - The event
 * @return {Boolean} `true` if the nearest container enclosing its target is this one
 */
fluid.blockEditor.ownsEvent = function (container, event) {
    const target = event.target;
    const element = target && (target.nodeType === 1 ? target : target.parentElement);
    const nearest = element && element.closest("[data-fluid-block-container]");
    return !nearest || nearest === container;
};

/**
 * Listen, once, for the user's editing within a container - by delegation, so that elements rendered afresh are
 * edited alike
 * @param {Element} container - The container
 * @return {Object} The container's record
 */
fluid.blockEditor.listen = function (container) {
    const record = {container, elements: [], blocks: [], before: null, focus: null, selectedIsland: null};
    fluid.blockEditor.records.set(container, record);
    container.setAttribute("data-fluid-block-container", "");
    // A container acts only on events from within its own blocks - not those from a block editor nested within it, e.g.
    // a bio edited in place within a widget of a column which is itself edited, which acts on its own
    const on = (type, listener) => container.addEventListener(type, event => {
        if (fluid.blockEditor.ownsEvent(container, event)) {
            listener(event);
        }
    });
    const editableOf = target => {
        const element = target && target.nodeType === 1 ? target.closest("[data-fluid-block=\"editable\"]") : target && target.parentElement && target.parentElement.closest("[data-fluid-block=\"editable\"]");
        return element && container.contains(element) ? element : null;
    };
    on("focusin", event => {
        const element = editableOf(event.target);
        if (element) {
            fluid.blockEditor.takeInHand(record, element);
        }
    });
    // A block which is not edited in place, e.g. one of markup, or a widget, takes no focus - a click on it shows its
    // lines in the source as focusing an editable block does
    // A link within a block edited in place is not followed, but taken in hand to be edited - see fluid.blockEditor.editLink
    on("click", event => {
        const target = event.target && (event.target.nodeType === 1 ? event.target : event.target.parentElement);
        const element = target ? target.closest("[data-fluid-block]") : null;
        const link = target ? target.closest("a[href]") : null;
        const linkBlock = link && container.classList.contains("fluid-block-editing") ? editableOf(link) : null;
        if (linkBlock) {
            event.preventDefault();
            fluid.blockEditor.editLink(record, linkBlock, link);
        } else if (event.target === container && container.classList.contains("fluid-block-editing") && fluid.blockEditor.isEmpty(record)) {
            fluid.blockEditor.beginParagraph(record);
        } else if (element && element !== container && container.contains(element) && element.getAttribute("data-fluid-block") !== "editable") {
            fluid.blockEditor.announceFocus(record, element);
        }
    });
    const islandOf = target => {
        const element = target && (target.nodeType === 1 ? target : target.parentElement)?.closest("[fluid-layers][fluid-id]");
        return element && container.contains(element) ? element : null;
    };
    // Leaving a widget writes the state it now holds back into its element in the source - whether focus was within the
    // widget itself or within a block editor nested in it, e.g. one editing the body of a card, since what the widget
    // holds, nested editors' text among it, is this container's to save
    container.addEventListener("focusout", event => {
        const island = islandOf(event.target);
        if (island && !island.contains(event.relatedTarget)) {
            fluid.blockEditor.saveIsland(record, island);
        }
    });
    // A widget pressed on is selected, and shown so, until something else is pressed on or Escape is pressed - see
    // fluid.blockEditor.selectIsland
    on("pointerdown", event => {
        fluid.blockEditor.selectIsland(record, container.classList.contains("fluid-block-editing") ? islandOf(event.target) : null);
    });
    on("focusin", event => {
        const island = islandOf(event.target);
        if (island) {
            fluid.blockEditor.selectIsland(record, island);
        }
    });
    // A widget copied is put on the clipboard as PTF, and as its element - one cut is then removed from the source. A
    // flash over it confirms what was taken
    const copyOrCut = event => {
        const selection = document.getSelection();
        const range = selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
        const selected = record.selectedIsland && record.selectedIsland.isConnected ? record.selectedIsland : null;
        const island = selected || islandOf(selection.anchorNode) || islandOf(document.activeElement) ||
            (range ? [...container.querySelectorAll("[fluid-layers][fluid-id]")].find(one => range.intersectsNode(one)) : null);
        if (island) {
            const copied = fluid.blockEditor.copyIsland(record, island);
            if (copied) {
                event.preventDefault();
                event.clipboardData.setData("text/plain", copied.ptf);
                event.clipboardData.setData("text/html", copied.markup);
                fluid.blockEditor.flash(island, event.type === "cut" ? "Cut" : "Copied");
                if (event.type === "cut") {
                    fluid.blockEditor.selectIsland(record, null);
                    fluid.blockEditor.removeIsland(record, island);
                }
            }
        }
    };
    on("copy", copyOrCut);
    on("cut", copyOrCut);
    // A file dropped - a widget as a ZIP file, or an image - is handed to the extension, to fill the slot where it fell
    on("dragover", event => {
        // A drag which something within the blocks has already claimed, e.g. a widget's own drop target such as a
        // profile's picture, is left to it, as is its drop - see below
        const claimed = event.defaultPrevented;
        // Text may be dropped onto a widget, e.g. another widget dragged as PTF - only its drop can tell whether it is one
        const textOntoIsland = !!event.dataTransfer && [...event.dataTransfer.types].includes("text/plain") && !!islandOf(event.target);
        if (claimed) {
            fluid.blockEditor.hideDropCaret();
        } else if (fluid.blockEditor.carriesFiles(event.dataTransfer) || fluid.blockEditor.carriesPTF(event.dataTransfer) || textOntoIsland) {
            event.preventDefault();
            // A widget dragged by its grip within this page is moved - see the drop, below
            const movable = ["move", "copyMove", "linkMove", "all"].includes(event.dataTransfer.effectAllowed);
            event.dataTransfer.dropEffect = fluid.blockEditor.grip.dragging && movable ? "move" : "copy";
            fluid.blockEditor.showDropCaret(fluid.blockEditor.dropTarget(record, event, islandOf(event.target), editableOf,
                fluid.blockEditor.carriesFiles(event.dataTransfer)));
        } else {
            fluid.blockEditor.hideDropCaret();
        }
    });
    on("dragleave", event => {
        if (!container.contains(event.relatedTarget)) {
            fluid.blockEditor.hideDropCaret();
        }
    });
    // A widget dropped onto another takes its place - see fluid.blockEditor.islandSlot
    on("drop", event => {
        fluid.blockEditor.hideDropCaret();
        const files = fluid.blockEditor.carriesFiles(event.dataTransfer) ? [...event.dataTransfer.files] : [];
        // A widget dragged out of another page, e.g. a tldraw arena, as PTF under a type of its own, may fall anywhere
        const ptf = files.length === 0 && fluid.blockEditor.carriesPTF(event.dataTransfer) ? event.dataTransfer.getData(fluid.blockEditor.ptfDragType) : "";
        const text = ptf || (files.length === 0 && event.dataTransfer ? event.dataTransfer.getData("text/plain") : "");
        const island = islandOf(event.target);
        // Not a drop which something within the blocks has already taken, e.g. an image dropped onto a widget's own drop
        // target, such as a profile's picture, which would otherwise be placed in the source too
        if (event.defaultPrevented) {
            // Taken
        } else if (files.length > 0 || (ptf && fluid.ptf.isPTF(ptf)) || (island && text && fluid.ptf.isPTF(text))) {
            event.preventDefault();
            event.stopPropagation();
            const target = fluid.blockEditor.dropTarget(record, event, island, editableOf, files.length > 0);
            const slot = target ? fluid.blockEditor.dropSlot(record, target) : null;
            // The grip's drag, should this drop be the end of it - one whose end was never heard is not taken for it
            const dragging = fluid.blockEditor.grip.dragging && fluid.blockEditor.grip.dragging.ptf === text ? fluid.blockEditor.grip.dragging : null;
            if (slot && files.length > 0) {
                fluid.blockEditor.dropFiles(record, slot, files);
            } else if (slot && dragging) {
                // A widget dragged by its grip within this page is moved there, rather than copied - or, dropped onto another
                // widget, changes places with it. Dropped onto itself, it stays
                if (target.kind === "island" && target.island === dragging.island) {
                    // Stays
                } else if (target.kind === "island" && !target.image) {
                    fluid.blockEditor.swapWidgets(dragging, {record, island: target.island});
                } else {
                    fluid.blockEditor.moveWidget(record, slot, text, dragging);
                }
            } else if (slot) {
                fluid.blockEditor.pasteWidget(record, slot, text);
            }
        }
    });
    // What is typed is committed a moment after the typing stops - see fluid.blockEditor.commitLive
    on("input", event => {
        const element = editableOf(event.target);
        if (element && !event.isComposing) {
            fluid.blockEditor.scheduleLive(record, element);
        }
    });
    on("focusout", event => {
        const element = editableOf(event.target);
        // Focus moving into the toolbar keeps the block in hand
        if (element && !fluid.blockEditor.toolbar.holds(event.relatedTarget)) {
            clearTimeout(record.liveTimer);
            // A block already committed, e.g. by Enter, loses focus as its source renders - it is not committed again
            if (record.before !== null && element.isConnected && element.innerHTML !== record.before) {
                fluid.blockEditor.commit(record, element);
            }
            fluid.blockEditor.toolbar.hide();
        }
    });
    on("beforeinput", event => {
        const element = editableOf(event.target);
        if (element) {
            fluid.blockEditor.beforeInput(record, element, event);
        }
    });
    on("keydown", event => {
        const element = editableOf(event.target);
        const command = {b: "strong", i: "em", e: "code"}[event.key.toLowerCase()];
        if (element && (event.ctrlKey || event.metaKey) && command) {
            event.preventDefault();
            fluid.blockEditor.toggleInline(record, element, command);
        } else if (element && event.key === "Escape") {
            element.blur();
        } else if (event.key === "Escape") {
            fluid.blockEditor.selectIsland(record, null);
        }
    });
    // A widget selected is deleted by Delete or Backspace, as text is - unless a field of the widget's own is being
    // typed into. Bound on the document, since a widget pressed on needn't take the focus
    document.addEventListener("keydown", event => {
        const island = record.selectedIsland;
        if (island && island.isConnected && (event.key === "Delete" || event.key === "Backspace") &&
            !event.ctrlKey && !event.metaKey && !event.altKey && !fluid.blockEditor.isTypingInto(document.activeElement)) {
            event.preventDefault();
            fluid.blockEditor.selectIsland(record, null);
            fluid.blockEditor.removeIsland(record, island);
        }
    });
    // A widget selected, pressed on rather than typed into, is copied, cut and pasted onto as in tldraw's arena - bound on
    // the document, since then no element of the container holds the focus, so that these events go to the document's
    // body. One from within the container is answered by its own listeners
    const selectedAlone = event => {
        const island = record.selectedIsland;
        // Nor whilst text is selected, which is copied as text
        return island && island.isConnected && !container.contains(event.target) && !fluid.blockEditor.isTypingInto(document.activeElement) &&
            document.getSelection().isCollapsed ? island : null;
    };
    document.addEventListener("copy", event => {
        if (selectedAlone(event)) {
            copyOrCut(event);
        }
    });
    document.addEventListener("cut", event => {
        if (selectedAlone(event)) {
            copyOrCut(event);
        }
    });
    // A widget pasted onto one selected takes its place, as one dropped onto it does - see fluid.blockEditor.islandSlot
    document.addEventListener("paste", event => {
        const island = record.selectedIsland && record.selectedIsland.isConnected && !editableOf(event.target) &&
            !fluid.blockEditor.isTypingInto(document.activeElement) ? record.selectedIsland : null;
        const text = island && event.clipboardData ? event.clipboardData.getData("text/plain") : "";
        if (island && text && fluid.ptf.isPTF(text)) {
            event.preventDefault();
            event.stopPropagation();
            const holder = island.closest("[data-fluid-block-index]");
            const after = fluid.blockEditor.slotAt(record, holder && container.contains(holder) ? holder : fluid.peek(record.elements.filter(one => one)));
            fluid.blockEditor.selectIsland(record, null);
            fluid.blockEditor.pasteWidget(record, fluid.blockEditor.islandSlot(record, island, after), text);
        }
    });
    // Each widget offers a grip, whilst the container is edited, by which it is dragged out as PTF - onto another page, or
    // elsewhere in this one - as each in tldraw's arena does. Shown over the widget the pointer is over
    on("pointerover", event => {
        const island = container.classList.contains("fluid-block-editing") ? islandOf(event.target) : null;
        if (island) {
            fluid.blockEditor.grip.show(record, island);
        } else if (event.target === container || !event.target.closest || !event.target.closest("[fluid-layers][fluid-id]")) {
            fluid.blockEditor.grip.hide();
        }
    });
    // Leaving the blocks, other than onto the grip itself, or the focus leaving them, dismisses it
    container.addEventListener("pointerleave", event => {
        if (!fluid.blockEditor.grip.holds(event.relatedTarget)) {
            fluid.blockEditor.grip.hide();
        }
    });
    container.addEventListener("focusout", event => {
        if (!container.contains(event.relatedTarget) && !fluid.blockEditor.grip.holds(event.relatedTarget)) {
            fluid.blockEditor.grip.hide();
        }
    });
    return record;
};

// The grip by which a widget is dragged out as PTF - one for the page, made on first use, shown over the widget the
// pointer is over in a container which is edited
fluid.blockEditor.grip = {
    element: null,
    record: null,
    island: null,
    // The widget being dragged from the grip, `{record, island, ptf}`, whilst the drag is under way - a drop within this
    // page moves it, rather than copying it
    dragging: null
};

/**
 * Make the grip
 * @return {Element} The grip's element
 */
fluid.blockEditor.grip.make = function () {
    const grip = document.createElement("div");
    grip.className = "fluid-block-grip";
    grip.setAttribute("draggable", "true");
    grip.setAttribute("data-fluid-edit-ui", "");
    grip.setAttribute("aria-hidden", "true");
    grip.title = "Drag this widget onto another page, or elsewhere in this one";
    grip.hidden = true;
    // Leaving the grip, other than back onto its widget, dismisses it
    grip.addEventListener("pointerleave", event => {
        const island = fluid.blockEditor.grip.island;
        if (!(island && event.relatedTarget instanceof Node && island.contains(event.relatedTarget))) {
            fluid.blockEditor.grip.hide();
        }
    });
    // A click on the grip, rather than a drag from it, selects its widget, as a click on the widget itself would
    grip.addEventListener("click", event => {
        const {record, island} = fluid.blockEditor.grip;
        if (record && island && island.isConnected) {
            event.preventDefault();
            fluid.blockEditor.selectIsland(record, island);
        }
    });
    grip.addEventListener("dragend", () => {
        fluid.blockEditor.grip.dragging = null;
        fluid.blockEditor.grip.hide();
    });
    grip.addEventListener("dragstart", event => {
        const {record, island} = fluid.blockEditor.grip;
        const copied = record && island && island.isConnected ? fluid.blockEditor.copyIsland(record, island) : null;
        if (copied) {
            event.dataTransfer.setData(fluid.blockEditor.ptfDragType, copied.ptf);
            event.dataTransfer.setData("text/plain", copied.ptf);
            // Moved within this page, copied onto another
            event.dataTransfer.effectAllowed = "copyMove";
            fluid.blockEditor.grip.dragging = {record, island, ptf: copied.ptf};
            // What is dragged is pictured as the whole of the widget, from the point at which the grip was pressed
            const rect = island.getBoundingClientRect();
            event.dataTransfer.setDragImage(island, event.clientX - rect.left, event.clientY - rect.top);
        } else {
            event.preventDefault();
        }
    });
    document.body.appendChild(grip);
    return grip;
};

/**
 * Show the grip at the upper left of a widget
 * @param {Object} record - The record of the container holding it
 * @param {Element} island - The widget's element
 */
fluid.blockEditor.grip.show = function (record, island) {
    const grip = fluid.blockEditor.grip;
    grip.element = grip.element && grip.element.isConnected ? grip.element : grip.make();
    grip.record = record;
    grip.island = island;
    grip.element.hidden = false;
    const bounds = island.getBoundingClientRect();
    const origin = fluid.blockEditor.placementOrigin(grip.element);
    grip.element.style.top = (bounds.top - origin.top + origin.scrollTop) + "px";
    grip.element.style.left = (bounds.left - origin.left + origin.scrollLeft) + "px";
};

/**
 * Determine whether a node is the grip, or within it
 * @param {Node|null} node - The node
 * @return {Boolean} `true` if it is
 */
fluid.blockEditor.grip.holds = node => !!(node && fluid.blockEditor.grip.element && fluid.blockEditor.grip.element.contains(node));

// Scrolling, which leaves the grip where its widget was, or the window losing the focus, dismisses it
window.addEventListener("scroll", () => fluid.blockEditor.grip.hide(), true);
window.addEventListener("blur", () => fluid.blockEditor.grip.hide());

/**
 * Hide the grip, unless a drag from it is under way
 */
fluid.blockEditor.grip.hide = function () {
    const grip = fluid.blockEditor.grip;
    if (grip.element && !grip.element.matches(":active")) {
        grip.element.hidden = true;
        grip.record = null;
        grip.island = null;
    }
};

/**
 * Announce the block in hand, as the event "fluid-block-edit-focus" {startLine, endLine} on the document, so that the
 * extension's source view may show its lines
 * @param {Object} record - The container's record
 * @param {Element} element - The block's element
 */
fluid.blockEditor.announceFocus = function (record, element) {
    const block = record.blocks[+element.dataset.fluidBlockIndex];
    if (block && block.startLine !== null) {
        fluid.blockEditor.announce(record, "fluid-block-edit-focus", {startLine: block.startLine, endLine: block.endLine});
    }
};

/**
 * Mark the block whose source holds a line - that of the cursor in the extension's source view - as the one in hand
 * @param {Number} line - The line, counting from 0, of the whole source
 */
fluid.blockEditor.markLine = function (line) {
    // Remembered, so that it is marked again once the source next renders - see `apply`
    fluid.blockEditor.cursorLine = line;
    document.querySelectorAll("[data-fluid-block-current]").forEach(element => element.removeAttribute("data-fluid-block-current"));
    document.querySelectorAll(".fluid-block-editing").forEach(container => {
        const record = fluid.blockEditor.records.get(container);
        const index = record ? record.blocks.findIndex(block => block.startLine !== null && line >= block.startLine && line < block.endLine) : -1;
        const element = index >= 0 ? record.elements[index] : null;
        if (element) {
            element.setAttribute("data-fluid-block-current", "");
            const bounds = element.getBoundingClientRect();
            if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
                element.scrollIntoView({block: "center", behavior: "smooth"});
            }
        }
    });
};

document.addEventListener("fluid-source-cursor", event => fluid.blockEditor.markLine(JSON.parse(event.detail).line));

/**
 * Handle an input the user is about to make in a block - those which would make markup the source can't hold are
 * made otherwise: a new paragraph splits the block in the source, a paste inserts plain text
 * @param {Object} record - The container's record
 * @param {Element} element - The block's element
 * @param {InputEvent} event - The event
 */
fluid.blockEditor.beforeInput = function (record, element, event) {
    const tag = element.tagName.toLowerCase();
    const selection = document.getSelection();
    if (event.inputType === "insertText" && event.data && element.textContent === "\u00a0" && element.firstChild) {
        // A paragraph begun empty holds a placeholder, "&nbsp;" in its source - what is first typed replaces it, so
        // that the paragraph shows just what its source, without the placeholder, renders to, and is left as it is
        // when that is committed, keeping the caret
        event.preventDefault();
        element.firstChild.nodeValue = event.data;
        selection.collapse(element.firstChild, event.data.length);
        // Inserted by hand, which fires no input
        fluid.blockEditor.scheduleLive(record, element);
    } else if (event.inputType === "insertParagraph" && (tag === "p" || /^h[1-6]$/.test(tag))) {
        event.preventDefault();
        const range = selection.getRangeAt(0);
        range.deleteContents();
        const tail = document.createRange();
        tail.setStart(range.startContainer, range.startOffset);
        tail.setEnd(element, element.childNodes.length);
        const next = document.createElement("p");
        next.appendChild(tail.extractContents());
        const serializer = fluid.markdownSerializer;
        const markdown = serializer.block(element, record.serializerOptions) + "\n\n" + (serializer.inline(next, record.serializerOptions).trim() || "&nbsp;");
        fluid.blockEditor.splice(record, +element.dataset.fluidBlockIndex, +element.dataset.fluidBlockIndex, markdown,
            {index: +element.dataset.fluidBlockIndex + 1, atEnd: false});
    } else if (event.inputType === "deleteContentBackward" && fluid.blockEditor.atStart(element, selection)) {
        const index = +element.dataset.fluidBlockIndex;
        const previous = record.elements[index - 1];
        const previousTag = previous && previous.getAttribute("data-fluid-block") === "editable" ? previous.tagName.toLowerCase() : null;
        if (previousTag === "p" || /^h[1-6]$/.test(previousTag || "")) {
            event.preventDefault();
            const serializer = fluid.markdownSerializer;
            const options = record.serializerOptions;
            const markdown = serializer.block(previous, options) + (tag === "p" || /^h[1-6]$/.test(tag) ? serializer.inline(element, options).trim() : "\n\n" + serializer.block(element, options));
            fluid.blockEditor.splice(record, index - 1, index, markdown, {index: index - 1, atEnd: true});
        }
    } else if (event.inputType === "insertFromPaste" || event.inputType === "insertFromDrop") {
        const text = event.dataTransfer && event.dataTransfer.getData("text/plain");
        if (text && fluid.ptf.isPTF(text)) {
            // A widget, pasted at the caret
            event.preventDefault();
            fluid.blockEditor.pasteWidget(record, fluid.blockEditor.slotAt(record, element, selection.rangeCount > 0 ? selection.getRangeAt(0) : null), text);
        } else if (text) {
            event.preventDefault();
            const range = selection.getRangeAt(0);
            range.deleteContents();
            range.insertNode(document.createTextNode(text.replace(/\s*\n\s*/g, " ")));
            range.collapse(false);
            // Inserted by hand, which fires no input
            fluid.blockEditor.scheduleLive(record, element);
        }
    }
};

/**
 * Determine whether the selection is a caret at the very start of a block
 * @param {Element} element - The block's element
 * @param {Selection} selection - The selection
 * @return {Boolean} `true` if it is
 */
fluid.blockEditor.atStart = function (element, selection) {
    let togo = false;
    if (selection.rangeCount > 0 && selection.isCollapsed) {
        const before = document.createRange();
        before.selectNodeContents(element);
        before.setEnd(selection.getRangeAt(0).startContainer, selection.getRangeAt(0).startOffset);
        togo = before.toString() === "";
    }
    return togo;
};

/**
 * Commit an edited block - serialise it, and splice it into the source in place of its own lines
 * @param {Object} record - The container's record
 * @param {Element} element - The block's element
 * @param {Object} [focus] - Where to restore focus once the source has rendered, `{index, atEnd}`
 */
fluid.blockEditor.commit = function (record, element, focus) {
    const index = +element.dataset.fluidBlockIndex;
    fluid.blockEditor.splice(record, index, index, fluid.markdownSerializer.block(element, record.serializerOptions), focus);
};

// How long, in ms, after the user stops typing in a block, what they typed is committed to the source
fluid.blockEditor.liveDelay = 300;

/**
 * Commit what is typed in a block a moment after the typing stops - see fluid.blockEditor.commitLive
 * @param {Object} record - The container's record
 * @param {Element} element - The block's element
 */
fluid.blockEditor.scheduleLive = function (record, element) {
    clearTimeout(record.liveTimer);
    record.liveTimer = setTimeout(() => fluid.blockEditor.commitLive(record, element), fluid.blockEditor.liveDelay);
};

/**
 * Commit a block being typed in, keeping it in hand - its source is rendered into the block at once, rather than once
 * the extension has held it, so that nothing typed meanwhile is overwritten - and the caret is put back where it was
 * @param {Object} record - The container's record
 * @param {Element} element - The block's element
 */
fluid.blockEditor.commitLive = function (record, element) {
    if (element.isConnected && record.before !== null && element.innerHTML !== record.before) {
        const index = +element.dataset.fluidBlockIndex;
        const offset = fluid.blockEditor.caretOffset(element);
        fluid.blockEditor.splice(record, index, index, fluid.markdownSerializer.block(element, record.serializerOptions),
            offset === null ? null : {index, offset, text: element.textContent});
        record.before = element.innerHTML;
        fluid.setForComponent(record.that, ["editSource"], record.source);
    }
};

/**
 * Find how far into a block's text the caret lies
 * @param {Element} element - The block's element
 * @return {Number|null} The number of characters of its text before the caret, or null if the caret is not within it
 */
fluid.blockEditor.caretOffset = function (element) {
    const selection = document.getSelection();
    let togo = null;
    if (selection.rangeCount > 0 && element.contains(selection.focusNode)) {
        const before = document.createRange();
        before.selectNodeContents(element);
        before.setEnd(selection.focusNode, selection.focusOffset);
        togo = before.toString().length;
    }
    return togo;
};

/**
 * Put the caret a number of characters into a block's text - at its end if its text is shorter
 * @param {Element} element - The block's element
 * @param {Number} offset - The number of characters of its text before the caret
 */
fluid.blockEditor.placeCaret = function (element, offset) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let remaining = offset;
    let node = walker.nextNode();
    let placed = false;
    while (node && !placed) {
        if (remaining <= node.nodeValue.length) {
            range.setStart(node, remaining);
            placed = true;
        } else {
            remaining -= node.nodeValue.length;
            node = walker.nextNode();
        }
    }
    if (!placed) {
        range.selectNodeContents(element);
        range.collapse(false);
    }
    range.collapse(true);
    document.getSelection().removeAllRanges();
    document.getSelection().addRange(range);
};

/**
 * Replace the lines of a run of blocks in the source with markdown, and announce the source
 * @param {Object} record - The container's record
 * @param {Number} first - The index of the first block replaced
 * @param {Number} last - The index of the last block replaced
 * @param {String} markdown - The markdown replacing them
 * @param {Object} [focus] - Where to restore focus once the source has rendered, `{index, atEnd}`
 */
fluid.blockEditor.splice = function (record, first, last, markdown, focus) {
    const lines = record.source.split("\n");
    // An index past the last block is the end of the source, before any blank line it ends with
    const atEnd = lines.length > 0 && fluid.peek(lines) === "" ? lines.length - 1 : lines.length;
    const start = first < record.blocks.length ? record.blocks[first].startLine : atEnd;
    const end = last < record.blocks.length ? record.blocks[last].endLine : atEnd;
    // A block's lines end at its last - the blank line after it, if any, is kept. A paragraph whose source was wrapped
    // over several lines is wrapped again at the same width, so that the source keeps its shape - unless each newline
    // within a paragraph is a line break, whereupon its lines are its author's, and a newline written to wrap it would
    // break it where they never did
    const original = lines.slice(start, end);
    const width = Math.max(...original.map(line => line.length));
    const rewrap = original.length > 1 && record.blocks[first]?.kind === "paragraph" && !record.serializerOptions?.breaks;
    // A block of markup, e.g. a widget's element, is never wrapped
    const replaced = (rewrap ? markdown.split("\n\n").map(paragraph => /^[#><-]|^\d+\./.test(paragraph) ? paragraph :
        fluid.markdownSerializer.wrapParagraph(paragraph, width)).join("\n\n") : markdown).split("\n");
    lines.splice(start, end - start, ...replaced);
    fluid.blockEditor.setSource(record, lines.join("\n"), focus);
};

/**
 * Set a container's source, and announce it, as "fluid-block-edit-source" - unless the record holds its source back,
 * as `holdSource`, whilst several edits make up one, e.g. a widget moved within it
 * @param {Object} record - The container's record
 * @param {String} text - Its new source
 * @param {Object} [focus] - Where to restore focus once the source has rendered, `{index, atEnd}`
 */
fluid.blockEditor.setSource = function (record, text, focus) {
    clearTimeout(record.liveTimer);
    record.source = text;
    // The blocks are those of the source as now set, at once - a further splice before it is rendered, e.g. the
    // commit of a block left after its live commit, must replace the lines its block now holds, not those it held
    record.blocks = fluid.blockEditor.segment(text, record.renderer);
    record.before = null;
    record.focus = focus || null;
    if (!record.holdSource) {
        fluid.blockEditor.announce(record, "fluid-block-edit-source", {text});
    }
};

/**
 * Whether a container shows no blocks at all, e.g. the body of a post just begun
 * @param {Object} record - The container's record
 * @return {Boolean} `true` if none of its blocks has an element
 */
fluid.blockEditor.isEmpty = function (record) {
    return !record.elements.some(element => element);
};

/**
 * The slot at the end of a container's source, after its last block, e.g. the only one of an empty body
 * @param {Object} record - The container's record
 * @return {BlockSlot} The slot
 */
fluid.blockEditor.endSlot = function (record) {
    return {index: record.blocks.length, head: "", tail: ""};
};

/**
 * Begin a paragraph at the end of a container's source, focused once rendered - as Enter writes an empty paragraph
 * @param {Object} record - The container's record
 */
fluid.blockEditor.beginParagraph = function (record) {
    const index = record.blocks.length;
    fluid.blockEditor.splice(record, index, index, "&nbsp;", {index, atEnd: false});
};

/**
 * Take a block in hand, as it gains the focus - noting its markup, against which to tell whether it is changed when it
 * loses the focus, showing the toolbar over it, and announcing it
 * @param {Object} record - The container's record
 * @param {Element} element - The block's element
 */
fluid.blockEditor.takeInHand = function (record, element) {
    record.before = element.innerHTML;
    fluid.blockEditor.toolbar.show(record, element);
    fluid.blockEditor.announceFocus(record, element);
};

/**
 * Restore the focus a commit asked for, once its source has rendered - to the start or end of a block, or, for one
 * committed as it was typed in, to where its caret was
 * @param {Object} record - The container's record
 */
fluid.blockEditor.restoreFocus = function (record) {
    const focus = record.focus;
    const element = focus && record.elements[focus.index];
    if (element && element.getAttribute("data-fluid-block") === "editable" && record.source === fluid.peekMember(record.that, "editSource")) {
        record.focus = null;
        if (focus.offset === undefined) {
            if (document.activeElement === element) {
                // Focused already, kept so as it rendered afresh, so that no "focusin" takes it in hand as it now is
                fluid.blockEditor.takeInHand(record, element);
            } else {
                element.focus();
            }
            const range = document.createRange();
            range.selectNodeContents(element);
            range.collapse(!focus.atEnd);
            document.getSelection().removeAllRanges();
            document.getSelection().addRange(range);
        } else if (element.textContent === focus.text) {
            // Unless more has been typed since, in which case the caret is where the typing left it
            if (document.activeElement !== element) {
                element.focus();
            }
            fluid.blockEditor.placeCaret(element, focus.offset);
            record.before = element.innerHTML;
        }
    }
};

/**
 * Toggle an inline element around the selection within a block - unwrapping the one holding it, or wrapping it in a
 * new one - and commit the block
 * @param {Object} record - The container's record
 * @param {Element} element - The block's element
 * @param {String} tag - The inline element's tag, e.g. "strong"
 * @param {Object} [attrs] - Its attributes, e.g. the `href` of a link
 */
fluid.blockEditor.toggleInline = function (record, element, tag, attrs = {}) {
    const selection = document.getSelection();
    if (selection.rangeCount > 0 && element.contains(selection.anchorNode)) {
        const range = selection.getRangeAt(0);
        const anchor = range.commonAncestorContainer;
        const existing = (anchor.nodeType === 1 ? anchor : anchor.parentElement).closest(tag);
        if (existing && element.contains(existing)) {
            existing.replaceWith(...existing.childNodes);
        } else if (!range.collapsed) {
            const wrapper = document.createElement(tag);
            Object.entries(attrs).forEach(([name, value]) => wrapper.setAttribute(name, value));
            wrapper.appendChild(range.extractContents());
            range.insertNode(wrapper);
        }
        element.normalize();
        fluid.blockEditor.commit(record, element, {index: +element.dataset.fluidBlockIndex, atEnd: true});
    }
};

/**
 * Change the kind of a block - e.g. a paragraph into a heading, a quotation or a list - and commit it
 * @param {Object} record - The container's record
 * @param {Element} element - The block's element
 * @param {String} kind - The new kind: "p", "h2"..."h4", "blockquote", "ul" or "ol"
 */
fluid.blockEditor.setKind = function (record, element, kind) {
    const tag = element.tagName.toLowerCase();
    // The inline content of the block, whatever its kind - the items of a list are joined as lines of one paragraph
    const inlineHolder = document.createElement("p");
    if (tag === "ul" || tag === "ol" || tag === "blockquote") {
        [...element.children].forEach((child, i) => {
            if (i > 0) {
                inlineHolder.appendChild(document.createElement("br"));
            }
            [...child.childNodes].forEach(node => inlineHolder.appendChild(node.cloneNode(true)));
        });
    } else {
        [...element.childNodes].filter(node => !fluid.markdownSerializer.isGenerated(node)).forEach(node => inlineHolder.appendChild(node.cloneNode(true)));
    }
    let replacement;
    if (kind === "ul" || kind === "ol" || kind === "blockquote") {
        replacement = document.createElement(kind);
        const item = replacement.appendChild(document.createElement(kind === "blockquote" ? "p" : "li"));
        [...inlineHolder.childNodes].forEach(node => item.appendChild(node));
    } else {
        replacement = document.createElement(kind);
        [...inlineHolder.childNodes].forEach(node => replacement.appendChild(node));
    }
    replacement.dataset.fluidBlockIndex = element.dataset.fluidBlockIndex;
    const index = +element.dataset.fluidBlockIndex;
    fluid.blockEditor.splice(record, index, index, fluid.markdownSerializer.block(replacement, record.serializerOptions), {index, atEnd: true});
};

/**
 * Find the component of a widget held in a block, by its element's `fluid-id`
 * @param {Object} record - The container's record
 * @param {Element} island - The widget's element
 * @return {fluid.component|null} Its component, or null if it has none
 */
fluid.blockEditor.islandComponent = function (record, island) {
    const id = island.getAttribute("fluid-id");
    // A child of the block's component, or of its view, whichever renders the markup holding it
    const shadow = record.that[fluid.metadataSymbol].childComponents[id] || record.that.view?.[fluid.metadataSymbol]?.childComponents[id];
    return shadow ? fluid.proxyMat(shadow.computer, shadow, []) : null;
};

/**
 * Find the block of the source holding a widget's element, by its `fluid-id`
 * @param {Object} record - The container's record
 * @param {Element} island - The widget's element
 * @return {Number} The block's index, or -1 if none holds it
 */
fluid.blockEditor.islandBlock = function (record, island) {
    const lines = record.source.split("\n");
    const marker = `fluid-id="${island.getAttribute("fluid-id")}"`;
    return record.blocks.findIndex(block => block.startLine !== null && lines.slice(block.startLine, block.endLine).some(line => line.includes(marker)));
};

/**
 * Write the state a widget now holds back into its element in the source, if it has changed
 * @param {Object} record - The container's record
 * @param {Element} island - The widget's element
 */
fluid.blockEditor.saveIsland = function (record, island) {
    const that = fluid.blockEditor.islandComponent(record, island);
    const index = fluid.blockEditor.islandBlock(record, island);
    if (that && index >= 0) {
        const attrs = fluid.elementAttrs(island);
        const potentia = fluid.ptf.islandPotentia(that, attrs);
        if (JSON.stringify(potentia) !== JSON.stringify(fluid.parsePotentiaText(attrs[fluid.potentiaAttribute]))) {
            const markup = fluid.ptf.islandMarkup({layers: attrs["fluid-layers"].split(/\s+/).filter(layer => layer),
                id: attrs["fluid-id"], potentia, tag: island.tagName.toLowerCase()});
            fluid.blockEditor.splice(record, index, index, markup);
        }
    }
};

/**
 * Determine whether an element takes typed text, so that Delete and Backspace are its own rather than deleting a widget
 * @param {Element|null} element - The element, e.g. the document's active element
 * @return {Boolean} `true` if it takes typed text
 */
fluid.blockEditor.isTypingInto = function (element) {
    return !!element && (["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName) || element.isContentEditable === true);
};

// The attribute marking the widget selected, e.g. to be copied - never written into the source, since a widget is
// written from its layers, id and potentia alone. It is marked afresh on the widget's element as the blocks render
// afresh, and removed once they cease to be edited - see fluid.blockEditor.apply
fluid.blockEditor.selectedAttribute = "data-fluid-block-selected";

/**
 * Select a widget of a container, e.g. once pressed on, marking it as selected - or select none
 * @param {Object} record - The container's record
 * @param {Element|null} island - The widget's element, or null to select none
 */
fluid.blockEditor.selectIsland = function (record, island) {
    if (record.selectedIsland && record.selectedIsland !== island) {
        record.selectedIsland.removeAttribute(fluid.blockEditor.selectedAttribute);
    }
    record.selectedIsland = island;
    if (island) {
        island.setAttribute(fluid.blockEditor.selectedAttribute, "");
        // One widget is selected in the page, whichever of its containers holds it - so that Delete, or a copy, acts on
        // the widget last pressed on, and never also on one left selected in another container, e.g. another column
        const previous = fluid.blockEditor.selectedRecord;
        if (previous && previous !== record && previous.selectedIsland) {
            previous.selectedIsland.removeAttribute(fluid.blockEditor.selectedAttribute);
            previous.selectedIsland = null;
        }
        fluid.blockEditor.selectedRecord = record;
    } else if (fluid.blockEditor.selectedRecord === record) {
        fluid.blockEditor.selectedRecord = null;
    }
};

// The record of the container holding the widget selected in the page, if any - see fluid.blockEditor.selectIsland
fluid.blockEditor.selectedRecord = null;

/**
 * Flash a short message over an element, e.g. "Copied" over a widget copied to the clipboard, fading after a moment -
 * in place of any flash still showing
 * @param {Element} element - The element
 * @param {String} message - The message
 * @return {Element} The flash's element, which removes itself once faded
 */
fluid.blockEditor.flash = function (element, message) {
    // Any flash still showing, e.g. from a copy a moment ago, gives way to this one
    document.querySelectorAll(".fluid-block-flash").forEach(previous => previous.remove());
    const bounds = element.getBoundingClientRect();
    const flash = document.createElement("div");
    flash.className = "fluid-block-flash";
    // The extension's own - see bridge.js
    flash.setAttribute("data-fluid-edit-ui", "");
    flash.setAttribute("role", "status");
    flash.textContent = message;
    flash.style.left = (window.scrollX + bounds.left + bounds.width / 2) + "px";
    flash.style.top = (window.scrollY + bounds.top + Math.min(bounds.height / 2, 60)) + "px";
    document.body.appendChild(flash);
    setTimeout(() => flash.classList.add("fluid-block-flash-fading"), 900);
    setTimeout(() => flash.remove(), 1400);
    return flash;
};

/**
 * Make what is put on the clipboard when a widget is copied
 * @param {Object} record - The container's record
 * @param {Element} island - The widget's element
 * @return {Object|null} `{ptf, markup}` - its PTF document, and its element as written in the source - or null if it
 * has no component
 */
fluid.blockEditor.copyIsland = function (record, island) {
    const that = fluid.blockEditor.islandComponent(record, island);
    let togo = null;
    if (that) {
        const attrs = fluid.elementAttrs(island);
        togo = {
            ptf: fluid.ptf.encodeForTransport(fluid.ptf.islandToParts(that, attrs)),
            markup: fluid.ptf.islandMarkup({layers: attrs["fluid-layers"].split(/\s+/).filter(layer => layer),
                potentia: fluid.ptf.islandPotentia(that, attrs)})
        };
    }
    return togo;
};

/**
 * Allocate a `fluid-id` for a widget, unused in the source - from the last segment of its layer, e.g. "counter-1"
 * @param {String} source - The source
 * @param {String} layer - The widget's layer
 * @return {String} The id
 */
fluid.blockEditor.allocateId = function (source, layer) {
    const stem = layer.split(".").pop().replace(/[^\w-]/g, "") || "widget";
    let n = 1;
    while (source.includes(`fluid-id="${stem}-${n}"`)) {
        ++n;
    }
    return stem + "-" + n;
};

/**
 * @typedef {Object} BlockSlot
 * @property {Number} index - The index of the block replaced by the slot's filling
 * @property {String} head - The markdown preceding the filling in place of the block, or "" for none
 * @property {String} tail - The markdown following it, or "" for none
 */

/**
 * Find the slot at which to insert a block - after the block, or, if a range within an editable paragraph or heading
 * is given, at the range, splitting the block there. A block not drawn from the source, e.g. one its template makes,
 * is passed over for the nearest before it which is
 * @param {Object} record - The container's record
 * @param {Element} element - The block's element
 * @param {Range|null} [range] - The range at which to insert, e.g. the caret, or where a file was dropped
 * @return {BlockSlot} The slot
 */
fluid.blockEditor.slotAt = function (record, element, range) {
    let index = +element.dataset.fluidBlockIndex;
    while (index > 0 && record.blocks[index].startLine === null) {
        --index;
    }
    const own = record.elements[index] === element ? element : null;
    const tag = own ? own.tagName.toLowerCase() : "";
    const splits = own && own.getAttribute("data-fluid-block") === "editable" && (tag === "p" || /^h[1-6]$/.test(tag)) &&
        range && own.contains(range.startContainer) && own.contains(range.endContainer);
    let togo;
    if (splits) {
        const serializer = fluid.markdownSerializer;
        const before = document.createRange();
        before.selectNodeContents(own);
        before.setEnd(range.startContainer, range.startOffset);
        const after = document.createRange();
        after.selectNodeContents(own);
        after.setStart(range.endContainer, range.endOffset);
        const hasHead = fluid.blockEditor.holdsContent(before);
        // The head keeps the block's kind, as does the whole block when the slot is at its start - otherwise the tail is
        // a paragraph, as a new paragraph splitting it is
        const headHolder = own.cloneNode(false);
        headHolder.appendChild(before.cloneContents());
        const tailHolder = hasHead ? document.createElement("p") : own.cloneNode(false);
        tailHolder.appendChild(after.cloneContents());
        togo = {
            index,
            head: hasHead ? serializer.block(headHolder, record.serializerOptions) : "",
            tail: fluid.blockEditor.holdsContent(after) ? serializer.block(tailHolder, record.serializerOptions) : ""
        };
    } else {
        const block = record.elements[index];
        togo = {
            index,
            head: block && block.getAttribute("data-fluid-block") === "editable" ? fluid.markdownSerializer.block(block, record.serializerOptions) :
                record.source.split("\n").slice(record.blocks[index].startLine, record.blocks[index].endLine).join("\n"),
            tail: ""
        };
    }
    return togo;
};

/**
 * Determine whether a point lies within a rectangle
 * @param {DOMRect} rect - The rectangle
 * @param {Number} x - The point's x, in the viewport
 * @param {Number} y - The point's y, in the viewport
 * @return {Boolean} `true` if it does
 */
fluid.blockEditor.within = (rect, x, y) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

// The share of a widget's height, at its top and at its bottom, over which something dragged lands before or after it,
// rather than taking its place - so that in a column of widgets, which is all widgets, there is room to drop between them
fluid.blockEditor.islandEdge = 0.25;

/**
 * Find the gap between blocks nearest a point's height - after the last block above the point's middle, or before the
 * first block should the point be above its middle. Blocks not drawn from the source are passed over
 * @param {Object} record - The container's record
 * @param {Number} y - The point's y, in the viewport
 * @return {Object|null} `{element, before}` - the block, and whether the gap is before it rather than after it - or null
 * if there are no blocks
 */
fluid.blockEditor.gapAt = function (record, y) {
    const candidates = record.elements.filter((element, index) => element && element.isConnected && record.blocks[index] &&
        record.blocks[index].startLine !== null);
    const below = candidates.findIndex(element => {
        const rect = element.getBoundingClientRect();
        return y < rect.top + rect.height / 2;
    });
    return below === 0 ? {element: candidates[0], before: true} :
        below > 0 ? {element: candidates[below - 1], before: false} :
            candidates.length > 0 ? {element: fluid.peek(candidates), before: false} : null;
};

/**
 * Find where something dragged over the blocks would land if dropped - by the drop, and the caret showing it
 * @param {Object} record - The container's record
 * @param {DragEvent} event - The drag
 * @param {Element|null} island - The widget under the drag, or null
 * @param {Function} editableOf - Finds the editable block holding a node
 * @param {Boolean} files - Whether what is dragged is files, of which an image takes the place of an image dropped onto
 * @return {Object|null} The target, with `kind` and `rect`, its place in the viewport - "island" for a widget (or an
 * image) displaced, as `island`; "text" for a caret, `range`, within a paragraph or heading, `element`, which the drop
 * splits; "block" for the gap after a block, `element`, or before it should `before` be set; "empty" for a container
 * holding no blocks - or null
 */
fluid.blockEditor.dropTarget = function (record, event, island, editableOf, files) {
    const x = event.clientX, y = event.clientY;
    const image = !island && files ? fluid.blockEditor.imageOf(record.container, event.target) : null;
    const islandIndex = island ? fluid.blockEditor.islandBlock(record, island) : -1;
    // The block holding the widget - itself, for one standing alone, as each in a column of widgets does
    const islandElement = islandIndex >= 0 ? record.elements[islandIndex] || island : island;
    const islandRect = islandElement ? islandElement.getBoundingClientRect() : null;
    const edge = islandRect ? Math.min(islandRect.height * fluid.blockEditor.islandEdge, 48) : 0;
    const range = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    const editable = range && editableOf(range.startContainer);
    const tag = editable ? editable.tagName.toLowerCase() : "";
    // The caret is taken only from a paragraph or heading under the drag - not one caretRangeFromPoint snaps to from a gap
    const splits = !!editable && (tag === "p" || /^h[1-6]$/.test(tag)) && editable.contains(range.startContainer) &&
        fluid.blockEditor.within(editable.getBoundingClientRect(), x, y);
    const caretRect = splits ? [...range.getClientRects()].find(rect => rect.height > 0) || range.getBoundingClientRect() : null;
    let togo = null;
    if (image) {
        togo = {kind: "island", island: image, image: true, rect: image.getBoundingClientRect()};
    } else if (islandRect && y >= islandRect.top + edge && y <= islandRect.bottom - edge) {
        togo = {kind: "island", island, rect: islandRect};
    } else if (islandRect) {
        togo = {kind: "block", element: islandElement, before: y < islandRect.top + edge, rect: islandRect};
    } else if (caretRect && caretRect.height > 0) {
        togo = {kind: "text", element: editable, range, rect: caretRect};
    } else {
        const gap = fluid.blockEditor.gapAt(record, y);
        togo = gap ? {kind: "block", element: gap.element, before: gap.before, rect: gap.element.getBoundingClientRect()} :
            fluid.blockEditor.isEmpty(record) ? {kind: "empty", rect: record.container.getBoundingClientRect()} : null;
    }
    return togo;
};

/**
 * The slot which something dropped at a target fills - see fluid.blockEditor.dropTarget
 * @param {Object} record - The container's record
 * @param {Object} target - The target
 * @return {BlockSlot|null} The slot, or null if there is none, e.g. for an empty container which is not being edited
 */
fluid.blockEditor.dropSlot = function (record, target) {
    let togo = null;
    if (target.kind === "empty") {
        togo = record.container.classList.contains("fluid-block-editing") ? fluid.blockEditor.endSlot(record) : null;
    } else if (target.kind === "text") {
        togo = fluid.blockEditor.slotAt(record, target.element, target.range);
    } else if (target.kind === "block") {
        const after = fluid.blockEditor.slotAt(record, target.element);
        // Before a block is its slot filled ahead of it - the block itself following, as the slot's tail
        togo = target.before ? {index: after.index, head: "", tail: after.head} : after;
    } else {
        const holder = target.island.closest("[data-fluid-block-index]");
        const after = fluid.blockEditor.slotAt(record, holder && record.container.contains(holder) ? holder :
            fluid.peek(record.elements.filter(one => one)));
        togo = target.image ? fluid.blockEditor.imageSlot(record, target.island, after) :
            fluid.blockEditor.islandSlot(record, target.island, after);
    }
    return togo;
};

/**
 * The origin against which an element placed absolutely is positioned - its offset parent, which scrolls, e.g. the
 * page's body whilst a panel is docked beside it, or else the document
 * @param {Element} element - The element, already in the document
 * @return {Object} `{top, left, scrollTop, scrollLeft}` - the origin's place in the viewport, and its scroll
 */
fluid.blockEditor.placementOrigin = function (element) {
    const parent = element.offsetParent || document.documentElement;
    const style = getComputedStyle(parent);
    return parent === document.body && style.position === "static" && style.contain === "none" ?
        {top: -window.scrollY, left: -window.scrollX, scrollTop: 0, scrollLeft: 0} :
        {top: parent.getBoundingClientRect().top, left: parent.getBoundingClientRect().left, scrollTop: parent.scrollTop, scrollLeft: parent.scrollLeft};
};

/**
 * Show where something dragged would land if dropped - a caret sliding through the text, a bar beneath the block it
 * would follow, or an outline of the widget it would take the place of - see fluid.blockEditor.dropTarget
 * @param {Object|null} place - The place, or null to show none
 */
fluid.blockEditor.showDropCaret = function (place) {
    let caret = document.querySelector(".fluid-block-drop-caret");
    if (place) {
        if (!caret) {
            caret = document.createElement("div");
            caret.className = "fluid-block-drop-caret";
            // The extension's own - see bridge.js
            caret.setAttribute("data-fluid-edit-ui", "");
            caret.setAttribute("aria-hidden", "true");
            document.body.appendChild(caret);
        }
        const rect = place.rect;
        const kind = place.kind === "empty" ? "block" : place.kind;
        caret.setAttribute("data-fluid-drop-kind", kind);
        // Whilst it shows, the outline of a widget selected is hidden, so that the caret is not lost in it
        document.documentElement.classList.add("fluid-block-dropping");
        const origin = fluid.blockEditor.placementOrigin(caret);
        const left = rect.left - origin.left + origin.scrollLeft, top = rect.top - origin.top + origin.scrollTop;
        // A bar in the gap above or below the block - at the midpoint of the gap between it and its neighbour, so that
        // the gap shows one place, whether the drag is over the bottom of the block above it or the top of the one below
        const barTop = place.kind === "empty" ? top : fluid.blockEditor.gapLine(place.element, place.before, rect) - origin.top + origin.scrollTop - 1;
        Object.assign(caret.style, kind === "text" ? {left: left + "px", top: top + "px", width: "", height: rect.height + "px"} :
            kind === "block" ? {left: left + "px", top: barTop + "px", width: rect.width + "px", height: ""} :
                {left: left + "px", top: top + "px", width: rect.width + "px", height: rect.height + "px"});
    } else if (caret) {
        caret.remove();
        document.documentElement.classList.remove("fluid-block-dropping");
    }
};

/**
 * Cease showing where something dragged would land
 */
/**
 * The line, in the viewport, at the midpoint of the gap above or below a block - between it and the neighbouring block,
 * should there be one, or else just beyond its edge
 * @param {Element|undefined} element - The block's element
 * @param {Boolean} before - `true` for the gap above it, else that below it
 * @param {DOMRect} rect - The block's place in the viewport
 * @return {Number} The line's offset from the top of the viewport
 */
fluid.blockEditor.gapLine = function (element, before, rect) {
    const isBlock = one => one && !one.hasAttribute("data-fluid-edit-ui") && one.getClientRects().length > 0;
    let neighbour = element ? (before ? element.previousElementSibling : element.nextElementSibling) : null;
    while (neighbour && !isBlock(neighbour)) {
        neighbour = before ? neighbour.previousElementSibling : neighbour.nextElementSibling;
    }
    const near = neighbour ? neighbour.getBoundingClientRect() : null;
    let togo;
    if (before) {
        togo = near && near.bottom <= rect.top ? (near.bottom + rect.top) / 2 : rect.top - 3;
    } else {
        togo = near && near.top >= rect.bottom ? (rect.bottom + near.top) / 2 : rect.bottom + 3;
    }
    return togo;
};

fluid.blockEditor.hideDropCaret = () => {
    fluid.blockEditor.showDropCaret(null);
};

// A drag ended anywhere, e.g. abandoned with Escape, leaves no caret behind
document.addEventListener("dragend", fluid.blockEditor.hideDropCaret);
document.addEventListener("drop", fluid.blockEditor.hideDropCaret);

/**
 * Determine whether markdown is a widget's element alone, as fluid.ptf.islandMarkup writes it
 * @param {String} markdown - The markdown
 * @return {Boolean} `true` if it is
 */
fluid.blockEditor.isIsland = markdown => /^\s*<[a-zA-Z][\w-]*\s[^>]*\bfluid-layers\s*=/.test(markdown) && !/\n\s*\n/.test(markdown.trim());

/**
 * Determine whether a range of a block holds anything of the source - text, or an image or widget holding none, e.g. the
 * tail of a paragraph ending in an image, which a split at the caret before it must keep
 * @param {Range} range - The range
 * @return {Boolean} `true` if it holds anything
 */
fluid.blockEditor.holdsContent = range => range.toString().trim() !== "" || !!range.cloneContents().querySelector("img, [fluid-layers]");

/**
 * Find the image under a drag or drop within a block edited in place - any image, whether written in the source as
 * markdown, or rendered as an island, e.g. one whose URL a browser cannot load (see fluid.markdownSerializer.sourceAttribute).
 * An image dropped onto it takes its place, as a widget dropped onto a widget does
 * @param {Element} container - The container of the blocks
 * @param {Node|null} target - The node under the drag
 * @return {Element|null} The image's element, or null
 */
fluid.blockEditor.imageOf = function (container, target) {
    const element = target && (target.nodeType === 1 ? target : target.parentElement);
    const image = element && element.tagName?.toLowerCase() === "img" ? element : null;
    const block = image && image.closest("[data-fluid-block=\"editable\"]");
    return block && container.contains(block) ? image : null;
};

/**
 * Find the slot taking the place of an image within a block edited in place, for an image dropped onto it - the block,
 * and the image's position among the block's images. The slot is filled so only by an image: anything else, e.g. a
 * widget, fills `after` instead - see fluid.blockEditor.fillSlotWith
 * @param {Object} record - The container's record
 * @param {Element} image - The image's element
 * @param {BlockSlot} after - The slot to fill with anything other than an image
 * @return {BlockSlot} The slot, bearing `replacesImage` and `after`
 */
fluid.blockEditor.imageSlot = function (record, image, after) {
    const block = image.closest("[data-fluid-block-index]");
    return {index: +block.dataset.fluidBlockIndex, head: "", tail: "", replacesImage: [...block.querySelectorAll("img")].indexOf(image), after};
};

/**
 * Determine whether markdown is an image alone, e.g. `![Portrait](graffiti:…)`
 * @param {String} markdown - The markdown
 * @return {Boolean} `true` if it is
 */
fluid.blockEditor.isImage = markdown => /^\s*!\[[^\]]*\]\([^)\s]+(\s+"[^"]*")?\)\s*$/.test(markdown);

/**
 * Fill a slot taking the place of an image with another - the block holding it is written again, the image replaced
 * @param {Object} record - The container's record
 * @param {BlockSlot} slot - The slot, as made by fluid.blockEditor.imageSlot
 * @param {String} markdown - The image replacing it
 */
fluid.blockEditor.replaceImage = function (record, slot, markdown) {
    const element = record.elements[slot.index];
    const holder = element.cloneNode(true);
    const image = holder.querySelectorAll("img")[slot.replacesImage];
    // A marker the serialiser writes as it stands, replaced by the image's markdown once written
    const marker = "FLUIDREPLACEDIMAGE" + Date.now();
    image.replaceWith(document.createTextNode(marker));
    const written = fluid.markdownSerializer.block(holder, record.serializerOptions).replace(marker, markdown.trim());
    fluid.blockEditor.splice(record, slot.index, slot.index, written, {index: slot.index, atEnd: true});
};

/**
 * Find the slot taking the place of a widget, for another dropped onto it - its line of the source, or the whole block
 * holding it if its element opens the block, so that an element written over several lines is replaced whole. The slot
 * is filled so only by a widget: anything else, e.g. an image, fills `after` instead - see fluid.blockEditor.fillSlotWith
 * @param {Object} record - The container's record
 * @param {Element} island - The widget's element
 * @param {BlockSlot} after - The slot to fill with anything other than a widget
 * @return {BlockSlot} The slot, bearing `displaces` and `after` - or `after` itself if the source holds no such widget
 */
fluid.blockEditor.islandSlot = function (record, island, after) {
    const index = fluid.blockEditor.islandBlock(record, island);
    let togo = after;
    if (index >= 0) {
        const block = record.blocks[index];
        const lines = record.source.split("\n").slice(block.startLine, block.endLine);
        const marker = `fluid-id="${island.getAttribute("fluid-id")}"`;
        const at = lines.findIndex(line => line.includes(marker));
        togo = at === 0 ? {index, head: "", tail: "", displaces: true, after} : {
            index,
            head: lines.slice(0, at).join("\n").trim(),
            tail: lines.slice(at + 1).join("\n").trim(),
            displaces: true,
            after
        };
    }
    return togo;
};

/**
 * Fill a slot with what was made of something dropped or pasted into it - a slot displacing a widget is filled so only
 * by a widget, anything else filling the slot after it - see fluid.blockEditor.islandSlot
 * @param {Object} record - The container's record
 * @param {BlockSlot} slot - The slot
 * @param {String} markdown - What to fill it with
 */
fluid.blockEditor.fillSlotWith = function (record, slot, markdown) {
    if (slot.replacesImage !== undefined) {
        if (fluid.blockEditor.isImage(markdown) && record.elements[slot.index]) {
            fluid.blockEditor.replaceImage(record, slot, markdown);
        } else {
            fluid.blockEditor.fillSlot(record, slot.after, markdown);
        }
    } else {
        fluid.blockEditor.fillSlot(record, slot.displaces && !fluid.blockEditor.isIsland(markdown) ? slot.after : slot, markdown);
    }
};

/**
 * Fill a slot with a block, splicing it into the source as a block of its own
 * @param {Object} record - The container's record
 * @param {BlockSlot} slot - The slot
 * @param {String} markdown - The block, e.g. a widget's element
 */
fluid.blockEditor.fillSlot = function (record, slot, markdown) {
    fluid.blockEditor.splice(record, slot.index, slot.index, [slot.head, markdown, slot.tail].filter(text => text !== "").join("\n\n"));
};

/**
 * Insert a widget after a block, as its own block in the source
 * @param {Object} record - The container's record
 * @param {Element} element - The block after which it is inserted
 * @param {String[]} layers - The widget's layers
 */
fluid.blockEditor.insertWidget = function (record, element, layers) {
    const markup = fluid.ptf.islandMarkup({layers, id: fluid.blockEditor.allocateId(record.source, layers[0])});
    fluid.blockEditor.fillSlot(record, fluid.blockEditor.slotAt(record, element), markup);
};

/**
 * Remove a widget's element from the source, e.g. once it is cut - with the block holding it, if it holds nothing else
 * @param {Object} record - The container's record
 * @param {Element} island - The widget's element
 */
fluid.blockEditor.removeIsland = function (record, island) {
    const index = fluid.blockEditor.islandBlock(record, island);
    if (index >= 0) {
        const block = record.blocks[index];
        const marker = `fluid-id="${island.getAttribute("fluid-id")}"`;
        const lines = record.source.split("\n").slice(block.startLine, block.endLine).filter(line => !line.includes(marker));
        const rest = lines.join("\n").trim();
        if (rest === "") {
            // The whole block goes, with the blank line following it
            const all = record.source.split("\n");
            const end = block.endLine < all.length && all[block.endLine].trim() === "" ? block.endLine + 1 : block.endLine;
            all.splice(block.startLine, end - block.startLine);
            fluid.blockEditor.setSource(record, all.join("\n"));
        } else {
            fluid.blockEditor.splice(record, index, index, lines.join("\n"));
        }
    }
};

/**
 * Name the file of the repository in which a layer of a pasted widget is written
 * @param {PTFPart} part - The layer's part
 * @return {String} The path, e.g. "static/sfc/fluid-demos-counter.vue"
 */
fluid.blockEditor.layerFile = part => fluid.blockEditor.widgetDir + "/" + part.filename.replace(/\./g, "-") +
    (part.contentType === fluid.layerMimeTypes.sfc ? ".vue" : ".js");

/**
 * Describe the files of the layers a pasted widget brings, for the extension to hold - noting of each whether the page
 * already defines its layer otherwise, so that the extension asks before replacing it. To be called before they are
 * registered
 * @param {PTFPart[]} layerParts - The widget's layer parts
 * @return {Object[]} `{path, text, layer, kind, pageDiffers}` for each
 */
fluid.blockEditor.layerFiles = function (layerParts) {
    return layerParts.map(part => {
        const existing = fluid.readLayer(part.filename).get();
        const defined = !fluid.isUnavailable(existing) && !fluid.isUnavailable(fluid.deSignal(existing.raw));
        return {
            path: fluid.blockEditor.layerFile(part),
            text: part.body,
            layer: part.filename,
            kind: part.contentType === fluid.layerMimeTypes.sfc ? "sfc" : "js",
            pageDiffers: defined && fluid.ptf.layerToPart(part.filename).body !== part.body
        };
    });
};

/**
 * Remove from a widget's potentia where a host such as a tldraw arena placed it - the position and size of its shape,
 * written at its view (see fluid.tldraw.writeShapeConfig) - which mean nothing in a page, together with any records
 * thereby left empty
 * @param {Object} potentia - The widget's potentia, as by `fluid.ptf.islandFromParts`, which is modified
 * @return {Object} The potentia
 */
fluid.blockEditor.stripPlacement = function (potentia) {
    const view = potentia.view && potentia.view.$component;
    if (fluid.isPlainObject(view, true)) {
        delete view.shape;
        delete view.shapeId;
        if (Object.keys(view).length === 0) {
            delete potentia.view.$component;
        }
        if (Object.keys(potentia.view).length === 0) {
            delete potentia.view;
        }
    }
    return potentia;
};

/**
 * List the widgets' elements of a source, as markdown parses it - each island block's element, with the lines it is
 * written on, so that a widget may be found in the source by its id rather than by searching its text, which may
 * appear elsewhere, e.g. in a code block or in prose quoting it
 * @param {String} source - The source
 * @param {String} rendererName - The global name of the markdown pipeline rendering it, e.g. "wendMarkdown"
 * @return {Object[]} `{id, layers, startLine, endLine}` for each, the lines counting from 0, the last exclusive
 */
fluid.blockEditor.islandsOf = function (source, rendererName) {
    return fluid.blockEditor.segment(source, rendererName).filter(block => block.kind === "island" && block.startLine !== null).map(block => {
        const holder = document.createElement("template");
        holder.innerHTML = block.html;
        const island = holder.content.querySelector("[fluid-layers]");
        return island ? {id: island.getAttribute("fluid-id"), layers: island.getAttribute("fluid-layers").split(/\s+/).filter(layer => layer),
            startLine: block.startLine, endLine: block.endLine} : null;
    }).filter(island => island);
};

/**
 * Make a pasted widget ready to insert - its layers registered, unless the page defines them already, in which case
 * the extension asks whether to replace them, and its element written
 * @param {PTFPart[]} documentParts - The parts of its PTF document, perhaps wrapping it - see `fluid.ptf.componentParts`
 * @param {String} source - The source into which it is to be inserted, so that its `fluid-id` is unused there
 * @param {String} [id] - The `fluid-id` to give it, e.g. that of a widget it replaces - by default one unused in the source
 * @return {Object} `{markup, files, id}` - its element, the files of its layers, as by `layerFiles`, and its id
 */
fluid.blockEditor.widgetFromParts = function (documentParts, source, id) {
    // A widget copied out of a tldraw arena arrives wrapped as the one component of its document
    const parts = fluid.ptf.componentParts(documentParts);
    const island = fluid.ptf.islandFromParts(parts);
    fluid.blockEditor.stripPlacement(island.potentia);
    const files = fluid.blockEditor.layerFiles(island.layerParts);
    fluid.ptf.registerLayerParts(parts);
    if (!fluid.blockEditor.widgets.some(widget => widget.layer === island.layers[0])) {
        fluid.blockEditor.widgets.push({layer: island.layers[0]});
    }
    const islandId = id || fluid.blockEditor.allocateId(source, island.layers[0]);
    return {
        markup: fluid.ptf.islandMarkup({layers: island.layers, potentia: island.potentia, id: islandId}),
        files,
        id: islandId
    };
};

/**
 * Paste a widget, held on the clipboard as PTF, into a slot. Its layers are registered at once, so that it renders
 * before it is committed, and announced to the extension, which writes them to the site with the source
 * @param {Object} record - The container's record
 * @param {BlockSlot} slot - Where it is pasted
 * @param {String} text - The PTF document
 */
fluid.blockEditor.pasteWidget = function (record, slot, text) {
    const parts = fluid.ptf.decode(text);
    if (fluid.isUnavailable(parts)) {
        console.error("Edit in Infusion: the clipboard holds no PTF document which can be read", parts);
    } else {
        const {markup, files} = fluid.blockEditor.widgetFromParts(parts, record.source);
        fluid.blockEditor.announce(record, "fluid-block-edit-files", {files});
        fluid.blockEditor.fillSlotWith(record, slot, markup);
    }
};

/**
 * Move a widget, dragged by its grip, to a slot in a container of this page - its own, or another. It is placed in the
 * slot, keeping its `fluid-id` where that is unused there, and then removed from where it was. Within one container,
 * it is placed under a fresh id, so that the element it leaves is still found by its own, and given its own back once
 * that is removed - the source announced once, as one edit
 * @param {Object} record - The record of the container dropped into
 * @param {BlockSlot} slot - Where it is dropped
 * @param {String} text - The PTF document dragged
 * @param {Object} from - Where it was dragged from, `{record, island}`, as `fluid.blockEditor.grip.dragging`
 */
fluid.blockEditor.moveWidget = function (record, slot, text, from) {
    const parts = fluid.ptf.decode(text);
    if (fluid.isUnavailable(parts)) {
        console.error("Edit in Infusion: the widget dragged holds no PTF document which can be read", parts);
    } else {
        const same = from.record === record;
        const oldId = from.island.getAttribute("fluid-id");
        const keepsId = !same && !record.source.includes(`fluid-id="${oldId}"`);
        const {markup, files, id} = fluid.blockEditor.widgetFromParts(parts, record.source, keepsId ? oldId : undefined);
        fluid.blockEditor.announce(record, "fluid-block-edit-files", {files});
        record.holdSource = same;
        fluid.blockEditor.fillSlotWith(record, slot, markup);
        fluid.blockEditor.removeIsland(from.record, from.island);
        if (same) {
            record.holdSource = false;
            const restored = record.source.includes(`fluid-id="${oldId}"`) ? record.source :
                record.source.replace(`fluid-id="${id}"`, `fluid-id="${oldId}"`);
            fluid.blockEditor.setSource(record, restored);
        }
    }
};

/**
 * Swap two widgets of this page, each standing in the place of the other - in one container, or in two. Each is first
 * written back into the source with the state it now holds. A widget whose `fluid-id` is held by another in the
 * container it moves to is given a fresh one there
 * @param {Object} one - The first, `{record, island}`
 * @param {Object} other - The second, `{record, island}`
 */
fluid.blockEditor.swapWidgets = function (one, other) {
    const records = one.record === other.record ? [one.record] : [one.record, other.record];
    records.forEach(record => {
        record.holdSource = true;
    });
    fluid.blockEditor.saveIsland(one.record, one.island);
    fluid.blockEditor.saveIsland(other.record, other.island);
    const markerOf = island => `fluid-id="${island.getAttribute("fluid-id")}"`;
    const linesOf = record => record.source.split("\n");
    const oneLines = linesOf(one.record), otherLines = one.record === other.record ? oneLines : linesOf(other.record);
    const oneAt = oneLines.findIndex(line => line.includes(markerOf(one.island)));
    const otherAt = otherLines.findIndex(line => line.includes(markerOf(other.island)));
    records.forEach(record => {
        record.holdSource = false;
    });
    if (oneAt >= 0 && otherAt >= 0) {
        const oneLine = oneLines[oneAt], otherLine = otherLines[otherAt];
        // A line moving into another container keeps its id unless another widget there holds it
        const placed = (line, island, lines, at) => {
            const rest = lines.filter((unused, index) => index !== at).join("\n");
            const id = island.getAttribute("fluid-id");
            let togo = line;
            if (rest.includes(`fluid-id="${id}"`)) {
                const layer = island.getAttribute("fluid-layers").split(/\s+/).filter(layer => layer)[0];
                togo = line.replace(`fluid-id="${id}"`, `fluid-id="${fluid.blockEditor.allocateId(rest, layer)}"`);
            }
            return togo;
        };
        if (one.record === other.record) {
            oneLines[oneAt] = otherLine;
            oneLines[otherAt] = oneLine;
            fluid.blockEditor.setSource(one.record, oneLines.join("\n"));
        } else {
            oneLines[oneAt] = placed(otherLine, other.island, oneLines, oneAt);
            otherLines[otherAt] = placed(oneLine, one.island, otherLines, otherAt);
            fluid.blockEditor.setSource(one.record, oneLines.join("\n"));
            fluid.blockEditor.setSource(other.record, otherLines.join("\n"));
        }
    } else {
        // Neither moves, but what was written back of each is announced
        records.forEach(record => fluid.blockEditor.setSource(record, record.source));
    }
};

/**
 * Determine whether a drag carries files
 * @param {DataTransfer|null} transfer - The drag's data
 * @return {Boolean} `true` if it does
 */
fluid.blockEditor.carriesFiles = transfer => !!transfer && [...transfer.types].includes("Files");

// The type under which a widget dragged out of another page is carried as PTF - see demo/tldraw/js/tldraw-dragout.js
fluid.blockEditor.ptfDragType = "application/x-ptf";

/**
 * Determine whether a drag carries a widget as PTF, under its own type - only its type is known until it is dropped
 * @param {DataTransfer|null} transfer - The drag's data
 * @return {Boolean} `true` if it does
 */
fluid.blockEditor.carriesPTF = transfer => !!transfer && [...transfer.types].includes(fluid.blockEditor.ptfDragType);

// The slots awaiting what the extension makes of files dropped into them, by id
fluid.blockEditor.slots = new Map();
fluid.blockEditor.slotCount = 0;

/**
 * Encode bytes as base64
 * @param {ArrayBuffer} buffer - The bytes
 * @return {String} Their base64
 */
fluid.blockEditor.toBase64 = function (buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
};

/**
 * Hand files dropped into a slot to the extension, as the event "fluid-block-edit-drop", to fill it
 * @param {Object} record - The container's record
 * @param {BlockSlot} slot - Where they were dropped
 * @param {File[]} files - The files
 * @return {Promise} Resolves once announced
 */
fluid.blockEditor.dropFiles = async function (record, slot, files) {
    const id = String(++fluid.blockEditor.slotCount);
    fluid.blockEditor.slots.set(id, {record, slot, source: record.source});
    const read = await Promise.all(files.map(async file => ({name: file.name, type: file.type,
        content: fluid.blockEditor.toBase64(await file.arrayBuffer())})));
    fluid.blockEditor.announce(record, "fluid-block-edit-drop", {slot: id, files: read});
};

/**
 * Fill the slot into which files were dropped with what the extension made of them - unless the source has changed
 * meanwhile, when it is filled after the block it was in
 * @param {String} id - The slot's id, as announced with the files
 * @param {String} markdown - What to fill it with, e.g. a widget's element, or an image
 * @return {Boolean} `true` if the slot was filled
 */
fluid.blockEditor.fillSlotById = function (id, markdown) {
    const held = fluid.blockEditor.slots.get(id);
    fluid.blockEditor.slots.delete(id);
    if (held && markdown) {
        const {record, slot} = held;
        const element = record.elements[slot.index];
        fluid.blockEditor.fillSlotWith(record, record.source === held.source || !element ? slot : fluid.blockEditor.slotAt(record, element), markdown);
    }
    return !!held;
};

// The floating toolbar, shown over the block in hand - one for the page, made on first use. While its link row is open,
// it holds the selection it acts on, and the link whose address it edits, if the selection lies in one
fluid.blockEditor.toolbar = {
    element: null,
    record: null,
    block: null,
    savedRange: null,
    link: null
};

/**
 * Find the link within a block holding a node, if any
 * @param {Element} block - The block's element
 * @param {Node|null} node - The node, e.g. the anchor of the selection
 * @return {Element|null} The link's element, or null
 */
fluid.blockEditor.linkAt = function (block, node) {
    const element = node && (node.nodeType === 1 ? node : node.parentElement);
    const link = element ? element.closest("a[href]") : null;
    return link && block.contains(link) ? link : null;
};

/**
 * Open the toolbar's link row, to act on a selection - showing the address of the link it lies in, if any, selected,
 * ready to be edited and applied
 * @param {Range|null} range - The selection the row acts on
 * @param {Element|null} link - The link whose address is edited, or null to make one
 */
fluid.blockEditor.toolbar.openLink = function (range, link) {
    const toolbar = fluid.blockEditor.toolbar;
    const linkRow = toolbar.element.querySelector(".fluid-block-link");
    const input = linkRow.querySelector("input");
    toolbar.savedRange = range;
    toolbar.link = link;
    fluid.blockEditor.toolbar.markLinkTarget(range);
    input.value = link ? link.getAttribute("href") : "";
    linkRow.hidden = false;
    input.focus();
    input.select();
};

// The name of the highlight marking the text the link row acts on - see fluid.blockEditor.toolbar.markLinkTarget
fluid.blockEditor.toolbar.linkTargetHighlight = "fluid-block-link-target";

/**
 * Mark the text the toolbar's link row acts on, whilst it is open - since the focus is then in the row's address, the
 * document's own selection no longer shows it. Marked by the CSS Custom Highlight API, where the browser offers it,
 * which writes nothing into the block
 * @param {Range|null} range - The text, or null to unmark it
 */
fluid.blockEditor.toolbar.markLinkTarget = function (range) {
    const highlights = typeof(CSS) !== "undefined" && CSS.highlights && typeof(Highlight) !== "undefined" ? CSS.highlights : null;
    if (highlights) {
        if (range && !range.collapsed) {
            highlights.set(fluid.blockEditor.toolbar.linkTargetHighlight, new Highlight(range));
        } else {
            highlights.delete(fluid.blockEditor.toolbar.linkTargetHighlight);
        }
    }
};

/**
 * Take in hand a link within a block edited in place, rather than following it - its text selected, and the toolbar's
 * link row opened, holding its address, ready to be edited and applied
 * @param {Object} record - The container's record
 * @param {Element} block - The block's element
 * @param {Element} link - The link's element
 */
fluid.blockEditor.editLink = function (record, block, link) {
    const toolbar = fluid.blockEditor.toolbar;
    if (toolbar.block !== block || !toolbar.element || toolbar.element.hidden) {
        fluid.blockEditor.takeInHand(record, block);
    }
    const range = document.createRange();
    range.selectNodeContents(link);
    document.getSelection().removeAllRanges();
    document.getSelection().addRange(range);
    toolbar.openLink(range.cloneRange(), link);
};

/**
 * Apply the address typed into the toolbar's link row - to the link the selection lay in, whose address it changes, or
 * which it removes should the address be empty, or else by making the selection a link
 * @param {Object} record - The container's record
 * @param {Element} block - The block's element
 * @param {String} href - The address typed
 */
fluid.blockEditor.applyLink = function (record, block, href) {
    const toolbar = fluid.blockEditor.toolbar;
    const link = toolbar.link && toolbar.link.isConnected && block.contains(toolbar.link) ? toolbar.link : null;
    const range = toolbar.savedRange;
    toolbar.link = null;
    toolbar.savedRange = null;
    toolbar.markLinkTarget(null);
    if (link) {
        if (href) {
            link.setAttribute("href", href);
        } else {
            link.replaceWith(...link.childNodes);
            block.normalize();
        }
        fluid.blockEditor.commit(record, block, {index: +block.dataset.fluidBlockIndex, atEnd: true});
    } else if (range && href) {
        document.getSelection().removeAllRanges();
        document.getSelection().addRange(range);
        fluid.blockEditor.toggleInline(record, block, "a", {href});
    }
};

/**
 * Make the toolbar
 * @return {Element} The toolbar's element
 */
fluid.blockEditor.toolbar.make = function () {
    const bar = document.createElement("div");
    bar.className = "fluid-block-toolbar";
    // The extension's own - see bridge.js
    bar.setAttribute("data-fluid-edit-ui", "");
    bar.setAttribute("role", "toolbar");
    bar.innerHTML = `
        <select class="fluid-block-kind" title="Kind of block" aria-label="Kind of block">
            <option value="p">Text</option><option value="h2">Heading</option><option value="h3">Subheading</option>
            <option value="h4">Minor heading</option><option value="blockquote">Quotation</option>
            <option value="ul">Bulleted list</option><option value="ol">Numbered list</option>
        </select>
        <button data-command="strong" title="Bold (Ctrl+B)" aria-label="Bold"><b>B</b></button>
        <button data-command="em" title="Italic (Ctrl+I)" aria-label="Italic"><i>I</i></button>
        <button data-command="code" title="Code (Ctrl+E)" aria-label="Code"><code>&lt;/&gt;</code></button>
        <button data-command="link" title="Link" aria-label="Link"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg></button>
        <span class="fluid-block-link" hidden><input type="url" placeholder="https://..." aria-label="Link address"><button data-command="link-apply">Apply</button></span>
        <span class="fluid-block-widgets"><select class="fluid-block-widget" title="Widget to insert" aria-label="Widget to insert"></select><button data-command="widget-insert" title="Insert the widget after this block" aria-label="Insert widget">+</button></span>`;
    // The selection within the block is kept while the toolbar is used
    bar.addEventListener("mousedown", event => {
        if (!event.target.closest("select, input")) {
            event.preventDefault();
        }
    });
    bar.addEventListener("click", event => {
        const button = event.target.closest("button");
        const {record, block} = fluid.blockEditor.toolbar;
        if (button && record && block) {
            const command = button.dataset.command;
            const linkRow = bar.querySelector(".fluid-block-link");
            if (command === "link") {
                if (linkRow.hidden) {
                    const selection = document.getSelection();
                    const range = selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
                    fluid.blockEditor.toolbar.openLink(range, fluid.blockEditor.linkAt(block, selection.anchorNode));
                } else {
                    linkRow.hidden = true;
                    fluid.blockEditor.toolbar.markLinkTarget(null);
                }
            } else if (command === "widget-insert") {
                const layer = bar.querySelector(".fluid-block-widget").value;
                if (layer) {
                    fluid.blockEditor.insertWidget(record, block, [layer]);
                }
            } else if (command === "link-apply") {
                linkRow.hidden = true;
                fluid.blockEditor.applyLink(record, block, linkRow.querySelector("input").value.trim());
            } else {
                fluid.blockEditor.toggleInline(record, block, command);
            }
        }
    });
    // Enter in the link's address applies it, as Apply does
    bar.querySelector(".fluid-block-link input").addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            bar.querySelector("[data-command=\"link-apply\"]").click();
        }
    });
    bar.querySelector(".fluid-block-kind").addEventListener("change", event => {
        const {record, block} = fluid.blockEditor.toolbar;
        if (record && block) {
            fluid.blockEditor.setKind(record, block, event.target.value);
        }
    });
    document.body.appendChild(bar);
    return bar;
};

/**
 * Show the toolbar over a block
 * @param {Object} record - The container's record
 * @param {Element} block - The block's element
 */
fluid.blockEditor.toolbar.show = function (record, block) {
    const toolbar = fluid.blockEditor.toolbar;
    toolbar.element = toolbar.element && toolbar.element.isConnected ? toolbar.element : toolbar.make();
    toolbar.record = record;
    toolbar.block = block;
    const tag = block.tagName.toLowerCase();
    toolbar.element.querySelector(".fluid-block-kind").value = ["h5", "h6"].includes(tag) ? "h4" : tag === "h1" ? "h2" : tag;
    // The widgets offered - the site's, and any pasted since
    const widgetSelect = toolbar.element.querySelector(".fluid-block-widget");
    const offered = fluid.blockEditor.widgets.map(widget => widget.layer);
    if ([...widgetSelect.options].map(option => option.value).join(" ") !== offered.join(" ")) {
        widgetSelect.innerHTML = "";
        offered.forEach(layer => {
            const option = widgetSelect.appendChild(document.createElement("option"));
            option.value = layer;
            option.textContent = layer.split(".").pop();
        });
    }
    toolbar.element.querySelector(".fluid-block-widgets").hidden = offered.length === 0;
    toolbar.element.hidden = false;
    // Placed relative to the toolbar's offset parent, which scrolls - e.g. the page's body, whilst a panel is docked
    // beside it - or else to the document
    const bounds = block.getBoundingClientRect();
    const origin = fluid.blockEditor.placementOrigin(toolbar.element);
    toolbar.element.style.top = Math.max(0, bounds.top - origin.top + origin.scrollTop - 44) + "px";
    toolbar.element.style.left = Math.max(0, bounds.left - origin.left + origin.scrollLeft) + "px";
};

/**
 * Hide the toolbar
 */
fluid.blockEditor.toolbar.hide = function () {
    const toolbar = fluid.blockEditor.toolbar;
    if (toolbar.element && !toolbar.element.contains(document.activeElement)) {
        toolbar.element.hidden = true;
        toolbar.block = null;
        toolbar.markLinkTarget(null);
    }
};

/**
 * Determine whether an element is within the toolbar
 * @param {Element|null} element - The element
 * @return {Boolean} `true` if it is
 */
fluid.blockEditor.toolbar.holds = element => !!(element && fluid.blockEditor.toolbar.element && fluid.blockEditor.toolbar.element.contains(element));
</script>

<style>
/* The text the toolbar's link row acts on, whilst its address is edited - see fluid.blockEditor.toolbar.markLinkTarget */
::highlight(fluid-block-link-target) {
    background-color: Highlight;
    color: HighlightText;
}

.fluid-block-editing [data-fluid-block="editable"] {
    border-radius: 3px;
    transition: background-color 0.15s, box-shadow 0.15s;
    cursor: text;
}

.fluid-block-editing [data-fluid-block="editable"]:hover {
    background-color: rgba(43, 108, 176, 0.05);
}

.fluid-block-editing [data-fluid-block="editable"]:focus {
    outline: none;
    background-color: rgba(43, 108, 176, 0.06);
    box-shadow: -4px 0 0 #2b6cb0;
}

.fluid-block-editing [data-fluid-block-current] {
    box-shadow: -4px 0 0 #c77800;
    background-color: rgba(199, 120, 0, 0.06);
}

.fluid-block-editing [data-fluid-block="source"],
.fluid-block-editing [data-fluid-block="island"] {
    box-shadow: -4px 0 0 #bbb;
}

.fluid-block-editing.fluid-block-empty {
    min-height: 4em;
    border: 1px dashed #bbb;
    border-radius: 3px;
    cursor: text;
}

.fluid-block-editing.fluid-block-empty::before {
    content: "Write here, or drop a widget or an image";
    display: block;
    padding: 1em;
    color: #888;
    pointer-events: none;
}

.fluid-block-editing [data-fluid-block-selected] {
    outline: 2px solid #2b6cb0;
    outline-offset: 3px;
    border-radius: 2px;
}

/* Hidden whilst something dragged shows where it would land - see fluid.blockEditor.showDropCaret */
.fluid-block-dropping .fluid-block-editing [data-fluid-block-selected] {
    outline: none;
}

/* Text edited in place shows the text cursor - throughout, should anything enclosing it set a cursor of its own */
.fluid-block-editing [contenteditable="true"],
.fluid-block-editing [contenteditable="true"] :not(a, button, input, select, textarea, [contenteditable="false"]) {
    cursor: text;
}

.fluid-block-flash {
    position: absolute;
    z-index: 2147482001;
    transform: translate(-50%, -50%);
    padding: 6px 14px;
    border-radius: 999px;
    background: #1f2933;
    color: #f5f7fa;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
    font: 600 13px/1 system-ui, sans-serif;
    pointer-events: none;
    opacity: 1;
    transition: opacity 0.5s ease;
}

.fluid-block-flash.fluid-block-flash-fading {
    opacity: 0;
}

/* Where something dragged would land - see fluid.blockEditor.showDropCaret. It slides as the drag moves */
/* The grip by which a widget is dragged out as PTF - see fluid.blockEditor.grip, as tldraw's DragGrip */
.fluid-block-grip {
    position: absolute;
    z-index: 2147482002;
    padding: 0 3px;
    border-bottom-right-radius: 4px;
    background: rgba(255, 255, 255, 0.85);
    color: #2b6cb0;
    font: 12px/1.3 sans-serif;
    letter-spacing: -2px;
    cursor: grab;
}

.fluid-block-grip[hidden] {
    display: none;
}

.fluid-block-grip::before {
    content: "\2807\2807";
}

.fluid-block-drop-caret {
    position: absolute;
    z-index: 2147482001;
    pointer-events: none;
    box-sizing: border-box;
    transition: left 0.08s ease-out, top 0.08s ease-out, width 0.08s ease-out, height 0.08s ease-out;
}

.fluid-block-drop-caret[data-fluid-drop-kind="text"] {
    width: 2px;
    margin-left: -1px;
    background: #2b6cb0;
}

.fluid-block-drop-caret[data-fluid-drop-kind="block"] {
    height: 3px;
    border-radius: 2px;
    background: #2b6cb0;
}

.fluid-block-drop-caret[data-fluid-drop-kind="island"] {
    outline: 2px dashed #2b6cb0;
    outline-offset: 3px;
    border-radius: 2px;
    background: rgba(43, 108, 176, 0.08);
}

.fluid-block-toolbar {
    position: absolute;
    z-index: 2147482000;
    display: flex;
    gap: 2px;
    align-items: center;
    padding: 4px;
    border-radius: 8px;
    background: #1f2933;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
    font: 13px/1 system-ui, sans-serif;
}

.fluid-block-toolbar[hidden],
.fluid-block-toolbar [hidden] {
    display: none;
}

.fluid-block-widgets {
    display: flex;
    gap: 2px;
    margin-left: 6px;
    padding-left: 6px;
    border-left: 1px solid #3e4c59;
}

.fluid-block-toolbar button,
.fluid-block-toolbar select,
.fluid-block-toolbar input {
    min-width: 30px;
    height: 30px;
    padding: 0 8px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: #f5f7fa;
    font: inherit;
    cursor: pointer;
}

.fluid-block-toolbar select {
    background: #323f4b;
}

.fluid-block-toolbar option {
    color: #1f2933;
    background: #fff;
}

.fluid-block-toolbar input {
    width: 220px;
    background: #f5f7fa;
    color: #1f2933;
    cursor: text;
}

.fluid-block-toolbar button:hover,
.fluid-block-toolbar button:focus-visible {
    background: #3e4c59;
}

.fluid-block-toolbar code {
    font-size: 12px;
}
</style>
