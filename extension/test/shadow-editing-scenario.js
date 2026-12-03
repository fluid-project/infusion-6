"use strict";

// Scenario: a post being written at its shadow URL, edited in place and in its source view - see pages.js in wend.
// Against a mock GitHub hosting the test site - see mock-github.js:
//  1. "+" on the list holds a new post and goes to its shadow URL, where the post is titled
//  2. Its empty body offers a place to click into, where a paragraph begun is typed into, and to drop a widget onto
//  3. A paragraph written in its source view is rendered in its page, and edited in place there - what is typed into
//     it is written into the source
//  4. A widget dropped as a ZIP file into its source view is written into its source, though the list page it is a
//     fragment of has no blocks of its own, and so had not loaded the block editor which makes the widget, and is
//     rendered in the post's page at once
//  5. A widget dropped as a ZIP file onto its paragraph in the page is written into its source there, and rendered,
//     and an image dropped onto it is written as markdown relative to the post's own page, rather than to the list
//  6. Reloaded, its shadow URL renders it, edited in place still
// Run with: node extension/test/shadow-editing-scenario.js

const harness = require("./harness.js");

const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==";

/**
 * An SFC defining a widget showing its caption
 * @param {String} layer - The widget's layer
 * @param {String} className - The class of the element showing its caption
 * @return {String} The SFC
 */
const widgetSFC = (layer, className) => `<script>
"use strict";

fluid.def("${layer}", {
    $layers: "fluid.templateViewComponent",
    caption: "Dropped"
});
</script>
<template>
    <p class="${className}">@{caption}</p>
</template>
`;

/**
 * A widget held as a ZIP file
 * @param {String} layer - The widget's layer
 * @param {String} className - The class of the element showing its caption
 * @param {String} caption - Its caption, held in its potentia
 * @return {String} The ZIP file, as base64
 */
const widgetZip = (layer, className, caption) => harness.makeZip({
    ["layers/" + layer + ".vue"]: Buffer.from(widgetSFC(layer, className)),
    "components/potentia.json": Buffer.from(JSON.stringify({$layers: [layer], caption}))
}).toString("base64");

const sourceOf = page => page.$eval(".fluid-edit-panel textarea", node => node.value);

/**
 * Drop a file onto an element of a page
 * @param {Object} page - The page
 * @param {String} selector - The element's selector
 * @param {String} name - The file's name
 * @param {String} type - Its MIME type
 * @param {String} content - Its bytes, as base64
 * @return {Promise} Resolves once dropped
 */
const dropAt = (page, selector, name, type, content) => page.evaluate((selector, name, type, content) => {
    const element = document.querySelector(selector);
    element.scrollIntoView({block: "center"});
    const bytes = Uint8Array.from(atob(content), char => char.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], name, {type}));
    const bounds = element.getBoundingClientRect();
    const init = {dataTransfer: transfer, bubbles: true, cancelable: true, clientX: bounds.right - 2, clientY: bounds.bottom - 4};
    element.dispatchEvent(new DragEvent("dragover", init));
    element.dispatchEvent(new DragEvent("drop", init));
}, selector, name, type, content);

harness.scenario("Editing a post written at its shadow URL, in place and in its source", async function ({mock, browser, worker, expect}) {
    // 1. Write a new post
    const list = await harness.openPage(browser, mock, "post/");
    await harness.activate(worker, list);
    await list.click(".fluid-edit-new-post");
    await list.waitForFunction(() => /^#fluid-shadow=/.test(location.hash), {timeout: 15000});
    await list.waitForSelector(".fluid-edit-new:not([hidden])", {timeout: 15000});
    // Until it is given one, the post is shown with a title standing for it, rather than an empty one, which can't be seen
    const untitled = await list.waitForFunction(() => [...document.querySelectorAll("h1, h2, h3, a")]
        .some(node => !node.closest("[data-fluid-edit-ui], .fluid-edit-panel") && node.textContent.trim().startsWith("Untitled post")), {timeout: 15000})
        .then(() => true, () => false);
    const headings = await list.$$eval("h1, h2, a.post-preview, .post-preview h2", nodes => nodes.map(node => node.textContent.trim()).filter(text => text));
    expect(untitled, "A new post not yet titled is shown as \"Untitled post\": " + JSON.stringify(headings));
    await list.type(".fluid-edit-new-title", "Editing here");
    await list.waitForFunction(() => location.hash.endsWith("-editing-here.md"), {timeout: 15000});
    expect(true, "A new post is written at its shadow URL");

    // 2. Its empty body is a place to click into and type, and to drop a widget onto
    const body = "[data-fluid-block=\"markdown\"]";
    const empty = await list.waitForSelector(body + ".fluid-block-editing.fluid-block-empty", {timeout: 15000}).then(() => true, () => false);
    expect(empty, "The new post's empty body offers a place to write in");
    await list.click(body);
    const begun = await list.waitForFunction(selector => document.activeElement?.matches(selector), {timeout: 15000},
        body + " p[data-fluid-block=\"editable\"]").then(() => true, () => false);
    expect(begun, "A click on it begins a paragraph, focused");
    // Typed in two bursts, the first committed live in the pause between them - after which the caret must be where
    // the typing left it, so that the second burst follows the first
    await list.keyboard.type("Begun");
    await list.evaluate(selector => {
        window.fluidTestBegunText = document.activeElement.matches(selector) ? document.activeElement.firstChild : null;
    }, body + " p[data-fluid-block=\"editable\"]");
    await list.waitForFunction(() => /^Begun$/m.test(document.querySelector(".fluid-edit-panel textarea").value), {timeout: 15000})
        .catch(() => null);
    await new Promise(resolve => setTimeout(resolve, 500));
    const untouched = await list.evaluate(() => {
        const node = window.fluidTestBegunText, selection = document.getSelection();
        return JSON.stringify({kept: !!node && node.isConnected && node.parentNode === document.activeElement,
            value: node && node.nodeValue, caret: selection.focusNode === node ? selection.focusOffset : null});
    });
    expect(untouched === JSON.stringify({kept: true, value: "Begun", caret: 5}),
        "The paragraph's text, committed as typed, is left as it is by the rendering of its source, the caret after it: " + untouched);
    await list.keyboard.type(" here.");
    const begunTyped = await list.waitForFunction(() => /^Begun here\.$/m.test(document.querySelector(".fluid-edit-panel textarea").value),
        {timeout: 15000}).then(() => true, () => false);
    expect(begunTyped, "What is typed into it is written into the post's source, as a paragraph: " + JSON.stringify(await sourceOf(list)));
    // Leave the paragraph, so that no commit of it is pending, and empty the body again
    await list.evaluate(() => document.activeElement.blur());
    await list.waitForFunction(() => !document.querySelector("[data-fluid-block=\"markdown\"]").contains(document.activeElement), {timeout: 15000});
    await harness.editSource(list, text => text.replace(/^Begun here\.\n?/m, ""));
    const emptied = await list.waitForFunction(selector => !document.querySelector(".fluid-edit-panel textarea").value.includes("Begun here.") &&
        document.querySelector(selector)?.classList.contains("fluid-block-empty"), {timeout: 15000}, body).then(() => true, () => false);
    expect(emptied, "Its body, emptied again in the source, is empty in place: " + JSON.stringify(await sourceOf(list)));
    await dropAt(list, body, "first.zip", "application/zip", widgetZip("fluid.tests.first", "first", "Into the empty body"));
    const firstRendered = await list.waitForFunction(() => document.querySelector(".fluid-edit-panel textarea").value.includes("fluid.tests.first") &&
        document.querySelector(".first")?.textContent === "Into the empty body", {timeout: 15000}).then(() => true, () => false);
    expect(firstRendered, "A widget dropped onto the empty body is written into its source, and rendered" + (firstRendered ? "" :
        " - the panel reads: " + await list.$eval(".fluid-edit-status", node => node.textContent)));

    // 3. A paragraph written in its source view is edited in place
    await harness.editSource(list, text => text + "\nA paragraph written first in the source view.\n");
    const editable = "[data-fluid-block=\"markdown\"] p[data-fluid-block=\"editable\"]";
    const inPlace = await list.waitForSelector(editable, {timeout: 15000}).then(() => true, () => false);
    expect(inPlace, "The post's paragraph, rendered at its shadow URL, is editable in place");
    await list.evaluate(selector => {
        const element = document.querySelector(selector);
        element.focus();
        const range = document.createRange();
        range.selectNodeContents(element);
        range.collapse(false);
        document.getSelection().removeAllRanges();
        document.getSelection().addRange(range);
    }, editable);
    await list.keyboard.type(" Typed in place.");
    const typed = await list.waitForFunction(() => document.querySelector(".fluid-edit-panel textarea").value
        .includes("A paragraph written first in the source view. Typed in place."), {timeout: 15000}).then(() => true, () => false);
    expect(typed, "What is typed into it is written into the post's source: " + JSON.stringify(await sourceOf(list)));
    const claimed = await list.waitForFunction(() => document.querySelector(".fluid-edit-panel").getAttribute("data-fluid-claim-state") === "uncommitted",
        {timeout: 15000}).then(() => true, () => false);
    expect(claimed, "and held in its claim");

    // 4. Drop a widget as a ZIP file into its source view
    await list.evaluate(() => {
        document.querySelector(".fluid-edit-source").open = true;
    });
    await list.waitForSelector(".fluid-edit-source-view .cm-content", {visible: true, timeout: 15000});
    // Onto the paragraph's line, beneath the front matter - CodeMirror renders only the lines near its viewport
    await list.evaluate(() => {
        const line = [...document.querySelectorAll(".fluid-edit-source-view .cm-line")].find(one => one.textContent.includes("Typed in place."));
        line.setAttribute("data-test-paragraph-line", "");
    });
    await dropAt(list, ".fluid-edit-source-view [data-test-paragraph-line]", "dropped.zip", "application/zip", widgetZip("fluid.tests.dropped", "dropped", "From the source view"));
    const written = await list.waitForFunction(() => document.querySelector(".fluid-edit-panel textarea").value.includes("fluid.tests.dropped"),
        {timeout: 15000}).then(() => true, () => false);
    expect(written, "A widget dropped into its source view is written into its source" + (written ? "" :
        " - the panel reads: " + await list.$eval(".fluid-edit-status", node => node.textContent)));
    const rendered = await list.waitForFunction(() => document.querySelector(".dropped")?.textContent === "From the source view",
        {timeout: 15000}).then(() => true, () => false);
    expect(rendered, "and rendered in its page at once, with its potentia");

    // 5. Drop a widget as a ZIP file, and an image, onto its paragraph in the page
    await dropAt(list, editable, "placed.zip", "application/zip", widgetZip("fluid.tests.placed", "placed", "From the page"));
    const placed = await list.waitForFunction(() => document.querySelector(".fluid-edit-panel textarea").value.includes("fluid.tests.placed"),
        {timeout: 15000}).then(() => true, () => false);
    expect(placed, "A widget dropped onto its paragraph in the page is written into its source" + (placed ? "" :
        " - the panel reads: " + await list.$eval(".fluid-edit-status", node => node.textContent)));
    const placedRendered = await list.waitForFunction(() => document.querySelector(".placed")?.textContent === "From the page",
        {timeout: 15000}).then(() => true, () => false);
    expect(placedRendered, "and rendered in its page");
    await dropAt(list, editable, "picture.png", "image/png", pixel);
    const imaged = await list.waitForFunction(() => /!\[picture\]\([^)]*\)/.test(document.querySelector(".fluid-edit-panel textarea").value),
        {timeout: 15000}).then(() => true, () => false);
    const imageLine = (await sourceOf(list)).split("\n").find(line => line.includes("![picture]"));
    expect(imaged && /^!\[picture\]\(\.\.\/\.\.\/img\/[^)]+\.png\)$/.test(imageLine),
        "An image dropped onto it is written as markdown relative to the post's own page: " + imageLine);

    // 6. Reload its shadow URL
    await list.reload({waitUntil: "load"});
    const reloaded = await list.waitForSelector(editable, {timeout: 30000}).then(() => true, () => false);
    expect(reloaded && await list.$(".placed") !== null, "Reloaded, its shadow URL renders it, edited in place still");
    expect(list.errors.length === 0, "No errors in the page: " + list.errors.join("; "));
});
