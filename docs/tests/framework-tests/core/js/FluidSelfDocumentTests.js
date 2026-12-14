/*
Copyright The Infusion copyright holders
See the AUTHORS.md file at the top-level directory of this distribution and at
https://github.com/fluid-project/infusion/raw/main/AUTHORS.md.

Licensed under the Educational Community License (ECL), Version 2.0 or the New
BSD license. You may not use this file except in compliance with one these
Licenses.

You may obtain a copy of the ECL 2.0 License and BSD License at
https://github.com/fluid-project/infusion/raw/main/Infusion-LICENSE.txt
*/

/* global QUnit */

"use strict";

QUnit.module("Fluid Self Document Tests");

// What was parsed is noted as the document is loaded - noted afresh here, should a test have registered a host's filter
const selfDocument = window.fluidSelfDocument;

QUnit.test("The page rebuilds its own text from what was parsed", function (assert) {
    selfDocument.noteParsed();
    const rendered = document.querySelector(".rendered");
    rendered.setAttribute("data-state", "rendered");
    const text = selfDocument.rebuild();
    assert.ok(text.startsWith("<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n"), "The document is written whole");
    assert.ok(text.includes("<title>FluidSelfDocument.js Tests</title>"), "A title is written with its text");
    assert.ok(text.includes("<script type=\"text/markdown\" id=\"material\"># A heading"), "A material is written with its text");
    assert.ok(text.includes("<fluid-sfc layer=\"fluid.tests.inline\"><template><p>Inline</p></template></fluid-sfc>"),
        "An SFC held inline is written with the content of its template");
    assert.ok(text.includes("<div class=\"rendered\" data-state=\"as-parsed\"></div>"),
        "Any other element is written as it was parsed, its attributes as they then were, and its content not at all");
    assert.ok(text.includes("<" + "!-- First of the page's scripts"), "A comment is written");
    assert.notOk(/<script data-fluid-boot-written/.test(text), "What Infusion's bootstrap wrote is not the page's own");
    rendered.setAttribute("data-state", "as-parsed");
});

QUnit.test("A host's traces are left out, and its nodes written in its own way", function (assert) {
    const filter = element => element.hasAttribute("data-test-trace");
    const writer = ({node}) => node.nodeType === 1 && node.id === "styles" ? "<style id=\"styles\">written by the host</style>" : undefined;
    selfDocument.traceFilters.push(filter);
    selfDocument.nodeWriters.push(writer);
    selfDocument.noteParsed();
    const text = selfDocument.rebuild();
    assert.notOk(text.includes("data-test-trace"), "The host's trace is not noted");
    assert.ok(text.includes("<style id=\"styles\">written by the host</style>"), "The host writes its node");
    selfDocument.traceFilters.splice(selfDocument.traceFilters.indexOf(filter), 1);
    selfDocument.nodeWriters.splice(selfDocument.nodeWriters.indexOf(writer), 1);
    selfDocument.noteParsed();
});

QUnit.test("A material's text is read and written, its closing tag escaped", function (assert) {
    selfDocument.noteParsed();
    const element = document.getElementById("material");
    const before = element.textContent;
    selfDocument.writeText(element, "Some <" + "/script> held");
    assert.equal(element.textContent, "\nSome <\\/script> held\n    ", "Written set off from its tags, its closing tag escaped");
    assert.equal(selfDocument.readText(element), "Some <" + "/script> held", "Read back as written");
    assert.ok(selfDocument.rebuild().includes("Some <\\/script> held"), "The page rebuilt holds the material as now written");
    element.textContent = before;
});

QUnit.test("An SFC added takes the place of its import in the page rebuilt", function (assert) {
    selfDocument.noteParsed();
    selfDocument.addSFC("fluid.tests.imported", "<p>Now the page's own</p>");
    const text = selfDocument.rebuild();
    assert.equal(selfDocument.readSFC("fluid.tests.imported"), "<p>Now the page's own</p>", "The SFC's text is read");
    assert.ok(text.includes("<fluid-sfc layer=\"fluid.tests.imported\"><template><p>Now the page's own</p></template></fluid-sfc>"),
        "The page rebuilt holds it inline");
    assert.notOk(text.includes("fluid-tests-imported.vue"), "... and not its import");
    selfDocument.addSFC("fluid.tests.added", "<p>Added</p>");
    assert.ok(selfDocument.rebuild().includes("<fluid-sfc layer=\"fluid.tests.added\">"), "An SFC with no import is added too");
    assert.deepEqual(selfDocument.sfcLayers(), ["fluid.tests.inline", "fluid.tests.imported", "fluid.tests.added"],
        "The page's SFCs are listed by layer");
});
