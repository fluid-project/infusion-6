"use strict";
// THE PAGE'S OWN BUILD - this page is its own model, in the manner of Webstrates: it carries the raw materials it is
// built from, and rebuilds its own text from them, never serialising what it renders - see
// a-scratch/social.wiki/social-wiki-template-embedding.md §4. The materials are elements whose text the browser keeps
// as written, and which nothing renders into: the text of each <script> and <style>, among them the markdown of
// the page's header and columns (sw-header, sw-left, sw-right) and the CSS rule holding the split between the
// columns (sw-split); and the content of each <fluid-sfc>'s <template>, which is inert. Every other element is
// written as it was parsed, its attributes as they were when the document was parsed, and its content not at
// all - e.g. the element the page renders into.
// Listening on the document from the first script, so as to note what was parsed before Infusion renders anything
window.swPage = (function () {
    const swPage = {};
    // Nothing in this script may spell out the opening of a comment, or a closing script tag, which would end it in
    // the HTML parser - they are written in two parts
    // Elements written with no closing tag
    const voids = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
    // Note what was parsed - the nodes of the head and body, and the attributes of every element among them
    swPage.noteParsed = function () {
        const note = node => ({node, attributes: node.nodeType === 1 ? [...node.attributes].map(attr => [attr.name, attr.value]) : null});
        // What Infusion's bootstrap wrote, as it was parsed, is its own, and is written again as the page rebuilt boots
        const meaningful = node => (node.nodeType === 1 && !swPage.isKernelTrace(node) && !node.hasAttribute("data-fluid-boot-written")) ||
            node.nodeType === 8;
        swPage.parsed = {
            html: note(document.documentElement),
            head: [...document.head.childNodes].filter(meaningful).map(note),
            body: [...document.body.childNodes].filter(meaningful).map(note)
        };
    };
    document.addEventListener("DOMContentLoaded", swPage.noteParsed, {once: true});

    // The kernel's own URL, by which every page names it, and which it serialises a page with - see init.ts
    swPage.kernelUrl = "https://social.wiki/init.js";

    /**
     * Determine whether an element is a trace the kernel left in the frame, rather than one of the page's own - the
     * import map it appends, of blob: URLs (browser-imports.ts), or an icon it promotes (document-metadata). Its
     * own script, which it replaces in each frame with its runtime inline, is the page's - written back by the URL
     * naming it - see writeNode
     * @param {Element} element - The element
     * @return {Boolean} `true` if it is the kernel's trace
     */
    swPage.isKernelTrace = function (element) {
        let togo = element.hasAttribute("data-sw-promoted-icon");
        if (element.tagName === "SCRIPT" && element.type === "importmap") {
            try {
                const imports = Object.values(JSON.parse(element.textContent).imports || {});
                togo = imports.length > 0 && imports.every(url => url.startsWith("blob:"));
            } catch (error) {
                togo = false;
            }
        }
        return togo;
    };

    swPage.escapeAttribute = value => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

    swPage.openTag = (tag, attributes) => "<" + tag + attributes.map(([name, value]) => " " + name + "=\"" + swPage.escapeAttribute(value) + "\"").join("") + ">";

    /**
     * Write a node as it was parsed, with the current text of any material it is
     * @param {Object} noted - The node, and the attributes it was parsed with
     * @param {Node} noted.node - The node
     * @param {Array<String[]>} noted.attributes - Its attributes as parsed, each `[name, value]`, or null
     * @return {String} Its markup
     */
    swPage.writeNode = function ({node, attributes}) {
        let togo;
        if (node.nodeType === 8) {
            togo = "<" + "!--" + node.data + "--" + ">";
        } else {
            const tag = node.tagName.toLowerCase();
            const open = swPage.openTag(tag, attributes);
            if (tag === "script" && attributes.some(([name]) => name === "data-sw-kernel")) {
                // The kernel's script, held in the frame as its runtime inline, is written as the page names it
                const rest = attributes.filter(([name]) => name !== "src" && name !== "data-sw-kernel");
                togo = swPage.openTag(tag, [["src", swPage.kernelUrl], ...rest, ["data-sw-kernel", ""]]) + "<" + "/script>";
            } else if (voids.has(tag)) {
                togo = open;
            } else if (tag === "script" || tag === "style" || tag === "title") {
                togo = open + node.textContent + "</" + tag + ">";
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
    swPage.rebuild = function () {
        const parsed = swPage.parsed;
        const join = list => list.map(noted => "    " + swPage.writeNode(noted)).join("\n");
        return "<!DOCTYPE html>\n" + swPage.openTag("html", parsed.html.attributes) + "\n<head>\n" + join(parsed.head) +
            "\n</head>\n<body>\n" + join(parsed.body) + "\n</body>\n</html>\n";
    };

    // The markdown materials, by name, and the elements holding them
    swPage.markdownMaterials = ["header", "left", "right"];
    swPage.materialElement = name => document.getElementById("sw-" + name);

    // Markdown is held as the text of a <script>, whose own closing tag it must not hold - escaped, as the text is
    // written, and unescaped as it is read. Its first and last lines, which set it off from the tags, are not its own
    swPage.readMaterial = name => {
        const element = swPage.materialElement(name);
        return element ? element.textContent.replace(/^\n/, "").replace(/\n[ \t]*$/, "").replace(/<\\\/script/gi, "<" + "/script") : "";
    };

    swPage.writeMaterial = (name, text) => {
        const element = swPage.materialElement(name);
        const written = "\n" + text.replace(/<\/script/gi, "<\\/script") + "\n    ";
        if (element && element.textContent !== written) {
            element.textContent = written;
        }
    };

    swPage.readMaterials = () => ({...Object.fromEntries(swPage.markdownMaterials.map(name => [name, swPage.readMaterial(name)])),
        styles: swPage.readStyles()});

    // Nothing is written until the page has read its materials - see sw.profilePage.loadMaterials
    swPage.writeMaterials = materials => {
        if (materials.loaded) {
            swPage.markdownMaterials.forEach(name => swPage.writeMaterial(name, materials[name] || ""));
            swPage.writeStyles(materials.styles || "");
        }
    };

    // The styles its owner gave elements of the page, e.g. a widget's font and colours - CSS, the text of the material
    // <style id="sw-styles">, applying as it is written. A page made before it had one gains one, at the end of its head
    swPage.stylesElement = () => {
        let element = document.getElementById("sw-styles");
        if (!element) {
            element = document.createElement("style");
            element.id = "sw-styles";
            document.head.appendChild(element);
            swPage.noteAdded(element);
        }
        return element;
    };

    // Its first and last lines, which set it off from the tags, are not its own
    swPage.readStyles = () => (document.getElementById("sw-styles")?.textContent || "").replace(/^\n/, "").replace(/\n[ \t]*$/, "");

    swPage.writeStyles = text => {
        const written = text.trim() === "" ? "" : "\n" + text.replace(/<\/style/gi, "<\\/style") + "\n    ";
        const element = written === "" ? document.getElementById("sw-styles") : swPage.stylesElement();
        if (element && element.textContent !== written) {
            element.textContent = written;
        }
    };

    /**
     * Note an element added to the head after the page was parsed, e.g. a material it gained, so that the page rebuilt
     * holds it - its attributes as they now stand
     * @param {Element} element - The element, already in the head
     */
    swPage.noteAdded = function (element) {
        if (swPage.parsed && !swPage.parsed.head.some(noted => noted.node === element)) {
            swPage.parsed.head.push({node: element, attributes: [...element.attributes].map(attr => [attr.name, attr.value])});
        }
    };

    // The split between the columns - the basis of the left column, as the rule holding it gives it
    // Only the basis is written, keeping anything else the rule's element holds, e.g. a rule written beside it
    swPage.writeSplit = basis => {
        const element = document.getElementById("sw-split");
        const pattern = /(\.sw-columns > \.sw-left \{\s*flex-basis:\s*)[^;]+;/;
        element.textContent = pattern.test(element.textContent) ? element.textContent.replace(pattern, "$1" + basis + ";") :
            "\n        .sw-columns > .sw-left { flex-basis: " + basis + "; }\n    " + element.textContent;
    };

    // The page's SFCs - each <fluid-sfc>, by the layer it defines. Its text is the content of its <template>, which
    // is inert, read and written as markup - see fluid.acquireInlineSFCs
    swPage.sfcElement = layerName => [...document.querySelectorAll("fluid-sfc")].find(element => element.getAttribute("layer") === layerName);
    swPage.sfcLayers = () => [...document.querySelectorAll("fluid-sfc")].map(element => element.getAttribute("layer"));
    swPage.sfcTemplate = layerName => [...swPage.sfcElement(layerName)?.children || []].find(child => child.tagName === "TEMPLATE");
    swPage.readSFC = layerName => swPage.sfcTemplate(layerName)?.innerHTML ?? "";
    swPage.writeSFC = (layerName, text) => {
        const template = swPage.sfcTemplate(layerName);
        if (template && template.innerHTML !== text) {
            template.innerHTML = text;
        }
    };

    // The layer an imported SFC defines - named by its element, or else derived from its file's name, as Infusion
    // derives it (fluid.pathToLayerName)
    swPage.importLayer = element => element.getAttribute("layer") ||
        (/([^/]+)\.[^/.]+$/.exec(element.getAttribute("src") || "") || ["", ""])[1].replace(/-/g, ".");

    /**
     * Add an SFC to the page, as a <fluid-sfc>, held in the page rebuilt - e.g. one defining a layer of a widget an AI
     * made, or one the page imported, which becomes the page's own as it is edited. One the page imported takes the
     * place of its <fluid-import>, which the page rebuilt no longer holds. Any other is placed after the page's last
     * <fluid-sfc>, or else at the end of its head
     * @param {String} layerName - The layer it defines
     * @param {String} text - Its text
     */
    swPage.addSFC = (layerName, text) => {
        if (swPage.sfcElement(layerName)) {
            swPage.writeSFC(layerName, text);
        } else {
            const element = document.createElement("fluid-sfc");
            element.setAttribute("layer", layerName);
            const template = document.createElement("template");
            template.innerHTML = text;
            element.appendChild(template);
            // The import as it was parsed, matched by what it names - the document may since hold another element for it.
            // An element the parser does not allow in a head, e.g. <fluid-import>, ends it, so that it may be in the body
            const named = one => one.node.nodeType === 1 && one.node.tagName === "FLUID-IMPORT" &&
                swPage.importLayer({getAttribute: name => (one.attributes.find(([attr]) => attr === name) || [])[1] || null}) === layerName;
            const list = [swPage.parsed.head, swPage.parsed.body].find(one => one.some(named)) || null;
            const importAt = list ? list.findIndex(named) : -1;
            const last = [...document.querySelectorAll("fluid-sfc")].pop();
            const anchor = list && list[importAt].node.isConnected ? list[importAt].node : last;
            (anchor ? anchor.parentNode : document.head).insertBefore(element, anchor ? anchor.nextSibling : null);
            const noted = {node: element, attributes: [["layer", layerName]]};
            if (list) {
                // The import is left in the document, where Infusion acquired it, but not in the page rebuilt
                list.splice(importAt, 1, noted);
            } else {
                const lists = [swPage.parsed.head, swPage.parsed.body];
                const holding = last ? lists.find(one => one.some(noted => noted.node === last)) : null;
                if (holding) {
                    holding.splice(holding.findIndex(one => one.node === last) + 1, 0, noted);
                } else {
                    swPage.parsed.head.push(noted);
                }
            }
        }
    };

    swPage.readSplit = () => {
        const match = /flex-basis:\s*([^;]+);/.exec(document.getElementById("sw-split")?.textContent || "");
        return match ? match[1].trim() : null;
    };
    return swPage;
})();
