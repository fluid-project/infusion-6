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

"use strict";

// A SELF-DOCUMENT - a page which is its own model, in the manner of Webstrates: it carries the raw materials it is built
// from, and rebuilds its own text from them, never serialising what it renders - see
// a-scratch/social.wiki/social-wiki-template-embedding.md §4. The materials are elements whose text the browser keeps
// as written, and which nothing renders into: the text of each <script> and <style>, e.g. markdown held by a
// <script type="text/markdown">; and the content of each <fluid-sfc>'s <template>, which is inert. Every other element
// is written as it was parsed, its attributes as they were when the document was parsed, and its content not at all -
// e.g. the element the page renders into.
// A page asks for this by marking the script booting Infusion with data-fluid-self-document - see FluidBoot.js, which
// loads this file before any of Infusion's own, so that it notes what was parsed before Infusion renders anything. It is
// published as the global `fluidSelfDocument`. A host may register traces it leaves in the document, which are not the
// page's own, by `traceFilters`, and nodes it writes in its own way, by `nodeWriters` - e.g. social.wiki's kernel, see
// packages/social-wiki/js/swPage.js
// Nothing in this file spells out the opening of a comment, or a closing script tag, so that it may be inlined into a
// page without ending its script in the HTML parser - they are written in two parts
window.fluidSelfDocument = window.fluidSelfDocument || (function () {
    const selfDocument = {
        // What was parsed - `{html, head, body}`, each node noted with the attributes it was parsed with
        parsed: null,
        // Functions determining whether an element is a trace a host left in the document, rather than one of the page's
        // own, so that it is not noted
        traceFilters: [],
        // Functions writing a node in a host's own way, each returning its markup, or undefined to leave it to the next
        nodeWriters: []
    };

    // Elements written with no closing tag
    selfDocument.voids = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

    /**
     * Note a node, with the attributes it now has
     * @param {Node} node - The node
     * @return {Object} `{node, attributes}`, its attributes each `[name, value]`, or null for a node which is not an element
     */
    selfDocument.note = node => ({node, attributes: node.nodeType === 1 ? [...node.attributes].map(attr => [attr.name, attr.value]) : null});

    /**
     * Determine whether an element is a trace left in the document rather than one of the page's own - one written by
     * Infusion's bootstrap, which is written again as the page rebuilt boots, or one a host's filter claims
     * @param {Element} element - The element
     * @return {Boolean} `true` if it is a trace
     */
    selfDocument.isTrace = element => element.hasAttribute("data-fluid-boot-written") ||
        selfDocument.traceFilters.some(filter => filter(element));

    // Note what was parsed - the nodes of the head and body, and the attributes of every element among them
    selfDocument.noteParsed = function () {
        const meaningful = node => (node.nodeType === 1 && !selfDocument.isTrace(node)) || node.nodeType === 8;
        selfDocument.parsed = {
            html: selfDocument.note(document.documentElement),
            head: [...document.head.childNodes].filter(meaningful).map(selfDocument.note),
            body: [...document.body.childNodes].filter(meaningful).map(selfDocument.note)
        };
    };
    document.addEventListener("DOMContentLoaded", selfDocument.noteParsed, {once: true});

    selfDocument.escapeAttribute = value => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

    selfDocument.openTag = (tag, attributes) => "<" + tag + attributes.map(([name, value]) => " " + name + "=\"" +
        selfDocument.escapeAttribute(value) + "\"").join("") + ">";

    /**
     * Write a node as it was parsed, with the current text of any material it is
     * @param {Object} noted - The node, and the attributes it was parsed with
     * @param {Node} noted.node - The node
     * @param {Array<String[]>} noted.attributes - Its attributes as parsed, each `[name, value]`, or null
     * @return {String} Its markup
     */
    selfDocument.writeNode = function (noted) {
        const {node, attributes} = noted;
        const hosted = selfDocument.nodeWriters.map(writer => writer(noted)).find(markup => markup !== undefined);
        let togo;
        if (hosted !== undefined) {
            togo = hosted;
        } else if (node.nodeType === 8) {
            togo = "<" + "!--" + node.data + "--" + ">";
        } else {
            const tag = node.tagName.toLowerCase();
            const open = selfDocument.openTag(tag, attributes);
            if (selfDocument.voids.has(tag)) {
                togo = open;
            } else if (tag === "script" || tag === "style" || tag === "title") {
                togo = open + node.textContent + "<" + "/" + tag + ">";
            } else if (tag === "fluid-sfc") {
                const template = [...node.children].find(child => child.tagName === "TEMPLATE");
                togo = open + (template ? "<template>" + template.innerHTML + "</template>" : "") + "</" + tag + ">";
            } else {
                togo = open + "</" + tag + ">";
            }
        }
        return togo;
    };

    /**
     * Rebuild the page's text from what was parsed, with the current text of its materials
     * @return {String} The document's text
     */
    selfDocument.rebuild = function () {
        const parsed = selfDocument.parsed;
        const join = list => list.map(noted => "    " + selfDocument.writeNode(noted)).join("\n");
        return "<!DOCTYPE html>\n" + selfDocument.openTag("html", parsed.html.attributes) + "\n<head>\n" + join(parsed.head) +
            "\n</head>\n<body>\n" + join(parsed.body) + "\n</body>\n</html>\n";
    };

    /**
     * Note an element added to the head after the page was parsed, e.g. a material it gained, so that the page rebuilt
     * holds it - its attributes as they now stand
     * @param {Element} element - The element, already in the head
     */
    selfDocument.noteAdded = function (element) {
        if (selfDocument.parsed && !selfDocument.parsed.head.some(noted => noted.node === element)) {
            selfDocument.parsed.head.push(selfDocument.note(element));
        }
    };

    /**
     * Read the text held by a material element, e.g. markdown held by a <script>, whose own closing tag it cannot
     * hold - escaped as it is written, and unescaped as it is read. Its first and last lines, which set it off from the
     * tags, are not its own
     * @param {Element|null} element - The element
     * @return {String} Its text, or "" if there is no element
     */
    selfDocument.readText = function (element) {
        let togo = "";
        if (element) {
            const tag = element.tagName.toLowerCase();
            togo = element.textContent.replace(/^\n/, "").replace(/\n[ \t]*$/, "").replace(new RegExp("<\\\\/" + tag, "gi"), "<" + "/" + tag);
        }
        return togo;
    };

    /**
     * Write the text held by a material element, set off from its tags by a line of its own each side, and with any
     * closing tag of its own kind escaped
     * @param {Element|null} element - The element
     * @param {String} text - Its text
     */
    selfDocument.writeText = function (element, text) {
        if (element) {
            const tag = element.tagName.toLowerCase();
            const written = "\n" + text.replace(new RegExp("<" + "/" + tag, "gi"), "<\\/" + tag) + "\n    ";
            if (element.textContent !== written) {
                element.textContent = written;
            }
        }
    };

    // The page's SFCs - each <fluid-sfc>, by the layer it defines. Its text is the content of its <template>, which is
    // inert, read and written as markup - see fluid.acquireInlineSFCs
    selfDocument.sfcElement = layerName => [...document.querySelectorAll("fluid-sfc")].find(element => element.getAttribute("layer") === layerName);
    selfDocument.sfcLayers = () => [...document.querySelectorAll("fluid-sfc")].map(element => element.getAttribute("layer"));
    selfDocument.sfcTemplate = layerName => [...selfDocument.sfcElement(layerName)?.children || []].find(child => child.tagName === "TEMPLATE");
    selfDocument.readSFC = layerName => selfDocument.sfcTemplate(layerName)?.innerHTML ?? "";
    selfDocument.writeSFC = (layerName, text) => {
        const template = selfDocument.sfcTemplate(layerName);
        if (template && template.innerHTML !== text) {
            template.innerHTML = text;
        }
    };

    // The layer an imported SFC defines - named by its element, or else derived from its file's name, as Infusion derives
    // it (fluid.pathToLayerName) - each "--" becoming "-" and each other "-" becoming ".". Repeated here since this file
    // runs without Infusion
    selfDocument.importLayer = element => element.getAttribute("layer") ||
        (/([^/]+)\.[^/.]+$/.exec(element.getAttribute("src") || "") || ["", ""])[1].replace(/--?/g, match => match === "--" ? "-" : ".");

    /**
     * Add an SFC to the page, as a <fluid-sfc>, held in the page rebuilt - e.g. one defining a layer of a widget an AI
     * made, or one the page imported, which becomes the page's own as it is edited. One the page imported takes the place
     * of its <fluid-import>, which the page rebuilt no longer holds. Any other is placed after the page's last
     * <fluid-sfc>, or else at the end of its head
     * @param {String} layerName - The layer it defines
     * @param {String} text - Its text
     */
    selfDocument.addSFC = (layerName, text) => {
        if (selfDocument.sfcElement(layerName)) {
            selfDocument.writeSFC(layerName, text);
        } else {
            const parsed = selfDocument.parsed;
            const element = document.createElement("fluid-sfc");
            element.setAttribute("layer", layerName);
            const template = document.createElement("template");
            template.innerHTML = text;
            element.appendChild(template);
            // The import as it was parsed, matched by what it names - the document may since hold another element for it.
            // An element the parser does not allow in a head, e.g. <fluid-import>, ends it, so that it may be in the body
            const named = one => one.node.nodeType === 1 && one.node.tagName === "FLUID-IMPORT" &&
                selfDocument.importLayer({getAttribute: name => (one.attributes.find(([attr]) => attr === name) || [])[1] || null}) === layerName;
            const list = [parsed.head, parsed.body].find(one => one.some(named)) || null;
            const importAt = list ? list.findIndex(named) : -1;
            const last = [...document.querySelectorAll("fluid-sfc")].pop();
            const anchor = list && list[importAt].node.isConnected ? list[importAt].node : last;
            (anchor ? anchor.parentNode : document.head).insertBefore(element, anchor ? anchor.nextSibling : null);
            const noted = {node: element, attributes: [["layer", layerName]]};
            if (list) {
                // The import is left in the document, where Infusion acquired it, but not in the page rebuilt
                list.splice(importAt, 1, noted);
            } else {
                const holding = last ? [parsed.head, parsed.body].find(one => one.some(each => each.node === last)) : null;
                if (holding) {
                    holding.splice(holding.findIndex(one => one.node === last) + 1, 0, noted);
                } else {
                    parsed.head.push(noted);
                }
            }
        }
    };

    return selfDocument;
})();
