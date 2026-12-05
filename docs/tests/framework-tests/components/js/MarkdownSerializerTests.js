/* global QUnit */

"use strict";

fluid.registerNamespace("fluid.tests.markdownSerializer");

QUnit.module("fluid.markdownSerializer Tests");

/**
 * Make an element from markup, in the test's document
 * @param {String} markup - The markup of one element
 * @return {Element} The element
 */
fluid.tests.markdownSerializer.element = function (markup) {
    const holder = document.createElement("div");
    holder.innerHTML = markup;
    return holder.firstElementChild;
};

/**
 * Render markdown as the site's pipeline renders a paragraph - enough to check the round trip of a paragraph holding
 * no markup, without a markdown renderer, which Infusion does not depend upon
 * @param {String} markdown - The markdown of one paragraph
 * @return {String} Its rendering
 */
fluid.tests.markdownSerializer.renderParagraph = markdown => markdown === "" ? "" : "<p>" + markdown + "</p>";

QUnit.test("An empty paragraph made by Enter keeps its non-breaking space, and may be edited in place", function (assert) {
    // The block editor writes the paragraph Enter makes at the end of a block as "&nbsp;" - see fluid.blockEditor.beforeInput.
    // It used to serialise to nothing, since \s matches a non-breaking space, and so failed to round trip, which left
    // it marked as edited through the source alone, and unable to be typed into
    const empty = fluid.tests.markdownSerializer.element("<p>&nbsp;</p>");
    assert.equal(fluid.markdownSerializer.block(empty), "&nbsp;", "An empty paragraph serialises to its non-breaking space");
    assert.ok(fluid.markdownSerializer.roundTrips(empty, fluid.tests.markdownSerializer.renderParagraph),
        "An empty paragraph round trips, and so is edited in place");
    const heading = fluid.tests.markdownSerializer.element("<h2>&nbsp;</h2>");
    assert.equal(fluid.markdownSerializer.block(heading), "## &nbsp;", "An empty heading serialises to its non-breaking space");
});

QUnit.test("Non-breaking spaces within text are ordinary spaces", function (assert) {
    // As the browser inserts them for spaces typed in a run, or at the end of a line - e.g. once text is typed into
    // the empty paragraph above
    const typed = fluid.tests.markdownSerializer.element("<p>Some  text </p>");
    assert.equal(fluid.markdownSerializer.block(typed), "Some text", "Non-breaking spaces within and after text are collapsed");
    const filled = fluid.tests.markdownSerializer.element("<p>Typed </p>");
    assert.equal(fluid.markdownSerializer.block(filled), "Typed", "Text typed into an empty paragraph loses its non-breaking space");
    const plain = fluid.tests.markdownSerializer.element("<p>   </p>");
    assert.equal(fluid.markdownSerializer.block(plain), "", "A paragraph of ordinary whitespace alone serialises to nothing");
});

// Markdown read with each newline within a paragraph a line break, as markdown-it reads it with its option `breaks` -
// e.g. a social.wiki profile's bio, written so by every version of the page which edits it

QUnit.test("A line break is written as a newline where each newline is a line break", function (assert) {
    const element = fluid.tests.markdownSerializer.element("<p>Hello<br>\nworld<br>\nagain</p>");
    assert.equal(fluid.markdownSerializer.block(element, {breaks: true}), "Hello\nworld\nagain",
        "Each line break is written as a newline, beginning its line with nothing but what follows it");
    assert.equal(fluid.markdownSerializer.block(element).split("\n")[0], "Hello\\",
        "By default, a line break is written as a CommonMark hard break");
    const md = window.markdownit({html: false, linkify: true, breaks: true});
    const render = markdown => md.render(markdown);
    assert.ok(fluid.markdownSerializer.roundTrips(element, render, {breaks: true}),
        "A paragraph of several lines may be edited in place, its serialisation rendering as it was rendered");
    const list = fluid.tests.markdownSerializer.element("<ul>\n<li>One<br>\nmore</li>\n<li>Two</li>\n</ul>");
    assert.equal(fluid.markdownSerializer.block(list, {breaks: true}), "- One\n  more\n- Two",
        "A line break within a list item is written as a newline, indented within its item");
});

// An image whose URL a browser cannot load, e.g. a Graffiti media URL, rendered by a pipeline as an island bearing the URL
// as data-fluid-src, which writes what it resolves the URL to as its src

QUnit.test("An image an island resolves is written back with the URL its source gives it", function (assert) {
    const url = "graffiti:did!local!b3duZXI:8UHoy-9VQtu4pyyr3F7qb7Tv0hcjlK_5MN2IGBPjQHU";
    // As the island leaves it, once it has resolved the URL
    const element = fluid.tests.markdownSerializer.element(`<p>My portrait: <img fluid-layers="my.mediaImage" data-fluid-src="${url}" alt="Portrait" src="data:image/png;base64,AAAA"></p>`);
    assert.equal(fluid.markdownSerializer.block(element), "My portrait: ![Portrait](" + url + ")", "The image is written with the URL it bears");
    // A pipeline rendering such an image as the island
    const md = window.markdownit({html: false});
    md.renderer.rules.image = (tokens, index) => `<img fluid-layers="my.mediaImage" data-fluid-src="${tokens[index].attrGet("src")}" alt="${tokens[index].content}">`;
    assert.ok(fluid.markdownSerializer.roundTrips(element, markdown => md.render(markdown)),
        "The block round-trips, the src which the island wrote disregarded");
});
