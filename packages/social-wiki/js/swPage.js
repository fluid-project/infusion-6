"use strict";
// social.wiki's MyPage as a self-document - see Infusion's FluidSelfDocument.js, which notes what the page parsed and
// rebuilds its text from its materials. This file adds what is particular to a MyPage held by social.wiki:
//  - the traces social.wiki's kernel leaves in the frame, which are not the page's own, and its own script, which the
//    page names by the kernel's URL;
//  - the page's materials: the markdown of its header and columns (sw-header, sw-left, sw-right), the styles its owner
//    gave elements of the page (sw-styles), and the CSS rule holding the split between its columns (sw-split).
// Loaded as one of the page's further scripts, by FluidBoot.js's data-fluid-scripts, before the page has finished
// parsing, so that the kernel's traces are known before what was parsed is noted.
window.swPage = (function (selfDocument) {
    // The page's own members are its own, beside those of the self-document, which it shares
    const swPage = Object.create(selfDocument);

    // The kernel's own URL, by which every page names it, and which it serialises a page with - see init.ts
    swPage.kernelUrl = "https://social.wiki/init.js";

    /**
     * Determine whether an element is a trace the kernel left in the frame, rather than one of the page's own - the
     * import map it appends, of blob: URLs (browser-imports.ts), or an icon it promotes (document-metadata). Its own
     * script, which it replaces in each frame with its runtime inline, is the page's - written back by the URL naming it
     * - see swPage.writeKernel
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

    /**
     * Write the kernel's script, held in the frame as its runtime inline, as the page names it
     * @param {Object} noted - The node, and the attributes it was parsed with - see fluidSelfDocument.writeNode
     * @param {Node} noted.node - The node
     * @param {Array<String[]>} noted.attributes - Its attributes as parsed, each `[name, value]`, or null
     * @return {String|undefined} Its markup, or undefined if the node is not the kernel's script
     */
    swPage.writeKernel = function ({node, attributes}) {
        let togo;
        if (node.nodeType === 1 && node.tagName === "SCRIPT" && attributes.some(([name]) => name === "data-sw-kernel")) {
            const rest = attributes.filter(([name]) => name !== "src" && name !== "data-sw-kernel");
            togo = selfDocument.openTag("script", [["src", swPage.kernelUrl], ...rest, ["data-sw-kernel", ""]]) + "<" + "/script>";
        }
        return togo;
    };

    selfDocument.traceFilters.push(swPage.isKernelTrace);
    selfDocument.nodeWriters.push(swPage.writeKernel);

    // The markdown materials, by name, and the elements holding them
    swPage.markdownMaterials = ["header", "left", "right"];
    swPage.materialElement = name => document.getElementById("sw-" + name);

    swPage.readMaterial = name => selfDocument.readText(swPage.materialElement(name));

    swPage.writeMaterial = (name, text) => selfDocument.writeText(swPage.materialElement(name), text);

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
            selfDocument.noteAdded(element);
        }
        return element;
    };

    swPage.readStyles = () => selfDocument.readText(document.getElementById("sw-styles"));

    // Empty styles are held as an empty element, rather than one holding two blank lines
    swPage.writeStyles = text => {
        if (text.trim() === "") {
            const element = document.getElementById("sw-styles");
            if (element && element.textContent !== "") {
                element.textContent = "";
            }
        } else {
            selfDocument.writeText(swPage.stylesElement(), text);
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

    swPage.readSplit = () => {
        const match = /flex-basis:\s*([^;]+);/.exec(document.getElementById("sw-split")?.textContent || "");
        return match ? match[1].trim() : null;
    };
    return swPage;
})(window.fluidSelfDocument);
