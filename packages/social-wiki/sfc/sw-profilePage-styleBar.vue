<script>
"use strict";

// A floating bar, as pell's is over rich text, for giving an element of the page which is not rich text - e.g. a card,
// a heading of a widget, the masthead, a column - its font and its text and background colours, whilst its owner edits
// the page live. An element clicked on is chosen, outlined, and the bar shown above it; ↑ widens the choice to the
// element holding it. What is chosen is written as a rule of the page's styles, the material <style id="sw-styles">,
// by a selector anchored on the region of the layout holding the element, and the widget, by its id - see
// sw.styleBar.selectorOf - so that the page rebuilt holds it, and it applies as soon as it is written
fluid.def("sw.profilePage.styleBar", {
    $layers: "fluid.component",
    bar: {
        $bindable: {
            bind: "sw.styleBar.bind({profilePage}.view.renderedContainer, {profilePage}.editing, {profilePage}.setStyles)",
            unbind: "sw.styleBar.unbind({boundValue})"
        }
    }
});

fluid.registerNamespace("sw.styleBar");

// The fonts offered, as the font-family written for each - the first, inheriting, writes none
sw.styleBar.fonts = [
    {label: "Font", family: ""},
    {label: "Sans-serif", family: "system-ui, sans-serif"},
    {label: "Serif", family: "Georgia, \"Times New Roman\", serif"},
    {label: "Monospace", family: "ui-monospace, \"Cascadia Mono\", Menlo, monospace"},
    {label: "Rounded", family: "\"Trebuchet MS\", \"Verdana\", sans-serif"},
    {label: "Handwriting", family: "\"Comic Sans MS\", \"Segoe Print\", cursive"},
    {label: "Display", family: "Impact, \"Arial Black\", fantasy"}
];

// The regions of the layout, by which an element's selector is anchored - the first holding it
sw.styleBar.regions = [".masthead", ".sw-left", ".sw-right", ".shell"];

// What is not chosen by a click - rich text, which the block editor's own toolbar formats, controls, and the editing UI
sw.styleBar.excluded = "[data-fluid-block=\"editable\"], [contenteditable], input, textarea, select, button, a, label, " +
    ".page-toolbar, .fl-resize-bar, .cm-editor, .fluid-block-toolbar, .sw-style-bar";

/**
 * Bind the bar to the page whilst it is edited - listening for clicks on its elements
 * @param {Element} container - The page's rendered container
 * @param {Boolean} editing - Whether the page is edited
 * @param {Function} setStyles - Writes the page's styles, given their text
 * @return {Object|null} The bar's controller, or null whilst the page is not edited
 */
sw.styleBar.bind = function (container, editing, setStyles) {
    let togo = null;
    if (editing === true && container && !fluid.isUnavailable(container)) {
        const bar = sw.styleBar.make();
        const controller = {container, bar, setStyles, target: null};
        controller.onClick = event => sw.styleBar.clicked(controller, event);
        controller.onKey = event => {
            if (event.key === "Escape" && controller.target) {
                sw.styleBar.choose(controller, null);
            }
        };
        container.addEventListener("click", controller.onClick);
        document.addEventListener("keydown", controller.onKey);
        bar.addEventListener("input", event => sw.styleBar.changed(controller, event));
        bar.addEventListener("change", event => sw.styleBar.changed(controller, event));
        bar.addEventListener("click", event => sw.styleBar.command(controller, event));
        togo = controller;
    }
    return togo;
};

sw.styleBar.unbind = function (controller) {
    if (controller) {
        controller.container.removeEventListener("click", controller.onClick);
        document.removeEventListener("keydown", controller.onKey);
        sw.styleBar.choose(controller, null);
        controller.bar.remove();
    }
};

/**
 * Make the bar's element, hidden, in the page's body
 * @return {Element} The bar
 */
sw.styleBar.make = function () {
    const bar = document.createElement("div");
    bar.className = "sw-style-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Style the chosen element");
    bar.hidden = true;
    const fonts = sw.styleBar.fonts.map(font => `<option value="${font.family.replace(/"/g, "&quot;")}">${font.label}</option>`).join("");
    bar.innerHTML = `<button type="button" class="sw-style-up" data-command="up" title="Choose the element holding this one">↑</button>` +
        `<span class="sw-style-target"></span>` +
        `<select class="sw-style-font" aria-label="Font">${fonts}</select>` +
        `<label title="Text colour">A<input type="color" class="sw-style-color" aria-label="Text colour"></label>` +
        `<label title="Background colour" class="sw-style-bg-label">▧<input type="color" class="sw-style-background" aria-label="Background colour"></label>` +
        `<button type="button" class="sw-style-clear" data-command="clear" title="Clear the styles given this element">Clear</button>`;
    // The choice within the page is kept while the bar is used
    bar.addEventListener("mousedown", event => {
        if (event.target.tagName === "BUTTON") {
            event.preventDefault();
        }
    });
    document.body.appendChild(bar);
    return bar;
};

/**
 * Respond to a click on the page - choosing the element clicked, unless it is rich text, a control or the editing UI,
 * which clears the choice
 * @param {Object} controller - The bar's controller
 * @param {MouseEvent} event - The click
 */
sw.styleBar.clicked = function (controller, event) {
    const element = event.target && event.target.nodeType === 1 ? event.target : event.target?.parentElement;
    // Nor anything within rich text edited by a block editor nested in a widget, e.g. a card's body - whether or not it is
    // marked editable at the moment it is clicked
    const excluded = !element || element.closest(sw.styleBar.excluded) ||
        element.closest("[data-fluid-block-container] [data-fluid-block-container]");
    sw.styleBar.choose(controller, excluded ? null : element);
};

/**
 * Choose an element to style, showing the bar over it with its styles, or choose none, hiding the bar
 * @param {Object} controller - The bar's controller
 * @param {Element|null} element - The element, or null
 */
sw.styleBar.choose = function (controller, element) {
    if (controller.target) {
        controller.target.removeAttribute("data-sw-style-chosen");
    }
    const selector = element ? sw.styleBar.selectorOf(controller.container, element) : null;
    controller.target = selector ? element : null;
    controller.selector = selector;
    const bar = controller.bar;
    if (selector) {
        element.setAttribute("data-sw-style-chosen", "");
        const rule = sw.styleBar.parse(window.swPage.readStyles()).find(one => one.selector === selector);
        const declared = rule ? rule.declarations : {};
        const computed = getComputedStyle(element);
        bar.querySelector(".sw-style-target").textContent = sw.styleBar.labelOf(element);
        bar.querySelector(".sw-style-target").title = selector;
        bar.querySelector(".sw-style-font").value = declared["font-family"] || "";
        bar.querySelector(".sw-style-color").value = sw.styleBar.toHex(declared.color || computed.color);
        bar.querySelector(".sw-style-background").value = sw.styleBar.toHex(declared["background-color"] || computed.backgroundColor, "#ffffff");
        bar.querySelector(".sw-style-up").disabled = !element.parentElement || !controller.container.contains(element.parentElement) ||
            element === controller.container;
        bar.hidden = false;
        sw.styleBar.place(bar, element);
    } else {
        bar.hidden = true;
    }
};

/**
 * Place the bar above an element, against the origin which the bar is positioned from
 * @param {Element} bar - The bar
 * @param {Element} element - The element
 */
sw.styleBar.place = function (bar, element) {
    const bounds = element.getBoundingClientRect();
    const origin = fluid.blockEditor.placementOrigin(bar);
    bar.style.top = Math.max(0, bounds.top - origin.top + origin.scrollTop - bar.offsetHeight - 6) + "px";
    bar.style.left = Math.max(0, bounds.left - origin.left + origin.scrollLeft) + "px";
};

/**
 * Respond to a control of the bar being changed - writing the chosen element's rule
 * @param {Object} controller - The bar's controller
 * @param {Event} event - The input or change
 */
sw.styleBar.changed = function (controller, event) {
    const property = event.target.classList.contains("sw-style-font") ? "font-family" :
        event.target.classList.contains("sw-style-color") ? "color" :
            event.target.classList.contains("sw-style-background") ? "background-color" : null;
    if (property && controller.selector) {
        sw.styleBar.write(controller, {[property]: event.target.value});
    }
};

/**
 * Respond to a button of the bar - widening the choice, or clearing the chosen element's rule
 * @param {Object} controller - The bar's controller
 * @param {MouseEvent} event - The click
 */
sw.styleBar.command = function (controller, event) {
    const command = event.target.closest("[data-command]")?.dataset.command;
    if (command === "up" && controller.target) {
        let parent = controller.target.parentElement;
        // An element which has no selector of its own, e.g. the wrapper of a widget's view, is passed over
        while (parent && controller.container.contains(parent) && !sw.styleBar.selectorOf(controller.container, parent)) {
            parent = parent.parentElement;
        }
        if (parent && controller.container.contains(parent)) {
            sw.styleBar.choose(controller, parent);
        }
    } else if (command === "clear" && controller.selector) {
        sw.styleBar.write(controller, null);
        sw.styleBar.choose(controller, controller.target);
    }
};

/**
 * Write the declarations of the chosen element's rule into the page's styles - merged with those it already has, a
 * declaration given an empty value removed - or remove its rule
 * @param {Object} controller - The bar's controller
 * @param {Object<String, String>|null} declarations - The declarations, or null to remove the rule
 */
sw.styleBar.write = function (controller, declarations) {
    const text = window.swPage.readStyles();
    const rules = sw.styleBar.parse(text);
    const existing = rules.find(one => one.selector === controller.selector);
    const merged = declarations ? Object.fromEntries(Object.entries({...existing?.declarations, ...declarations}).filter(([, value]) => value !== "")) : {};
    const written = Object.keys(merged).length > 0 ? sw.styleBar.ruleText(controller.selector, merged) : "";
    let togo;
    if (existing) {
        togo = text.substring(0, existing.start) + written + text.substring(existing.end);
    } else {
        togo = text + (text.trim() === "" ? "" : "\n") + written;
    }
    controller.setStyles(togo.split("\n").filter(line => line.trim() !== "").join("\n"));
};

/**
 * Read the flat rules of a stylesheet, with where each lies in its text - any other, e.g. an at-rule, is left alone
 * @param {String} text - The stylesheet's text
 * @return {Object[]} `{selector, declarations, start, end}` for each
 */
sw.styleBar.parse = function (text) {
    return [...text.matchAll(/(^|\n)([^{}@\n][^{}]*?)\s*\{([^{}]*)\}/g)].map(match => ({
        selector: match[2].trim(),
        declarations: Object.fromEntries(match[3].split(";").map(one => one.split(":")).filter(pair => pair.length >= 2)
            .map(([name, ...value]) => [name.trim(), value.join(":").trim()])),
        start: match.index + match[1].length,
        end: match.index + match[0].length
    }));
};

sw.styleBar.ruleText = (selector, declarations) => selector + " { " +
    Object.entries(declarations).map(([name, value]) => name + ": " + value + ";").join(" ") + " }";

/**
 * The selector by which an element is styled - anchored on the region of the layout holding it, then on the widget
 * holding it, by its id, which is unique within its region, then each element down to it, by its tag and first class,
 * and its place among those alike where it has siblings like it
 * @param {Element} container - The page's rendered container
 * @param {Element} element - The element
 * @return {String|null} The selector, or null for an element outside the regions of the layout
 */
sw.styleBar.selectorOf = function (container, element) {
    const region = sw.styleBar.regions.map(one => element.closest(one)).find(one => one && container.contains(one));
    let togo = null;
    if (region) {
        const regionSelector = sw.styleBar.regions.find(one => region.matches(one));
        const island = element.closest("[fluid-layers][fluid-id]");
        const anchor = island && region.contains(island) ? island : region;
        const steps = [];
        for (let node = element; node && node !== anchor; node = node.parentElement) {
            steps.unshift(sw.styleBar.stepOf(node));
        }
        const anchorSelector = anchor === region ? regionSelector : regionSelector + " [fluid-id=\"" + island.getAttribute("fluid-id") + "\"]";
        togo = [anchorSelector, ...steps].join(" > ");
    }
    return togo;
};

/**
 * One step of a selector - an element's tag and first class, and its place among its siblings like it, should it
 * have any
 * @param {Element} node - The element
 * @return {String} The step, e.g. "h2.section-heading" or "p:nth-of-type(2)"
 */
sw.styleBar.stepOf = function (node) {
    const tag = node.tagName.toLowerCase();
    const cls = [...node.classList].find(one => /^[a-zA-Z][\w-]*$/.test(one));
    const base = tag + (cls ? "." + cls : "");
    const alike = node.parentElement ? [...node.parentElement.children].filter(one => one.tagName === node.tagName &&
        (!cls || one.classList.contains(cls))) : [node];
    const ofType = node.parentElement ? [...node.parentElement.children].filter(one => one.tagName === node.tagName) : [node];
    return alike.length > 1 ? base + ":nth-of-type(" + (ofType.indexOf(node) + 1) + ")" : base;
};

/**
 * Name an element briefly, for the bar
 * @param {Element} element - The element
 * @return {String} Its name, e.g. "Trust widget", "h2 in About me", "Right column"
 */
sw.styleBar.labelOf = function (element) {
    const regionNames = {masthead: "Header", "sw-left": "Left column", "sw-right": "Right column", shell: "Page"};
    const region = Object.keys(regionNames).find(one => element.classList.contains(one));
    const island = element.closest("[fluid-layers][fluid-id]");
    const widgetName = island ? island.getAttribute("fluid-layers").split(/\s+/)[0].split(".").pop() : "";
    return region ? regionNames[region] : island === element ? widgetName + " widget" :
        element.tagName.toLowerCase() + (island ? " in " + widgetName : "");
};

/**
 * Write a CSS colour as the hex an <input type="color"> holds - a transparent one as the fallback
 * @param {String} colour - The colour, e.g. "rgb(1, 2, 3)", "rgba(0, 0, 0, 0)" or "#abcdef"
 * @param {String} [fallback] - The hex for a colour which is transparent or not understood
 * @return {String} The hex, e.g. "#010203"
 */
sw.styleBar.toHex = function (colour, fallback = "#000000") {
    const match = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(colour || "");
    return /^#[0-9a-f]{6}$/i.test(colour || "") ? colour : match && (match[4] === undefined || +match[4] > 0) ?
        "#" + [match[1], match[2], match[3]].map(one => (+one).toString(16).padStart(2, "0")).join("") : fallback;
};
</script>

<style>
.sw-style-bar {
    position: absolute;
    z-index: 2147481999;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 3px 6px;
    border: 1px solid #a0aec0;
    border-radius: 4px;
    background: #fff;
    color: #1a202c;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
    font: 12px/1.4 system-ui, sans-serif;
}

.sw-style-bar[hidden] {
    display: none;
}

.sw-style-bar button,
.sw-style-bar select {
    font: inherit;
    color: inherit;
    background: #fff;
    border: 1px solid #cbd5e0;
    border-radius: 3px;
    padding: 1px 6px;
}

.sw-style-bar label {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-weight: 700;
    cursor: pointer;
}

.sw-style-bar input[type="color"] {
    width: 22px;
    height: 20px;
    padding: 0;
    border: 1px solid #cbd5e0;
    background: none;
}

.sw-style-target {
    max-width: 12rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #4a5568;
}

[data-sw-style-chosen] {
    outline: 2px dashed #2b6cb0 !important;
    outline-offset: 2px;
}
</style>
