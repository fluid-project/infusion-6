/* global module */
"use strict";

// Hydration for Graffiti - inline everything a page imports, so that the page is one document, as social.wiki holds a
// site's version in Graffiti: a document with no companion files, and no URL of its own against which to resolve them.
// Each <fluid-import> of a Single File Component is replaced by a <fluid-sfc> holding the SFC's text within a
// <template> - the form in which Infusion acquires an SFC held inline (fluid.acquireInlineSFCs) - and each <script>
// marked `data-sw-inline` by a <script> holding its text. Everything else is left as it stands, character for character.
// A pure transformation of text, run in node by hydrateForGraffiti.js, and in the browser as `sw.inlineSFCs`, given a
// function which fetches the text of a file by its path as written - so that it may eventually be run by a lens.

(function (factory) {
    const exported = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = exported;
    } else {
        const sw = globalThis.sw = globalThis.sw || {};
        Object.assign(sw, exported);
    }
})(function () {

    const swInline = {};

    // The name of the layer an SFC defines, from the name of its file, as Infusion derives it - fluid.pathToLayerName
    swInline.pathToLayerName = path => {
        const match = path.match(/([^/]+)\.[^/.]+$/);
        return match ? match[1].replace(/--?/g, match => match === "--" ? "-" : ".") : "";
    };

    /**
     * Read the attributes of an opening tag
     * @param {String} tag - The tag, e.g. `<fluid-import src="..." layer="...">`
     * @return {Object<String, String>} Its attributes, by name
     */
    swInline.attributes = tag => Object.fromEntries([...tag.matchAll(/([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)]
        .slice(1).map(match => [match[1], match[2] ?? match[3] ?? match[4] ?? ""]));

    swInline.escapeAttribute = value => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

    /**
     * Inline the imports of a page - see the head of this file
     * @param {String} text - The page's text
     * @param {Function} fetchText - Accepts a path as written in the page, e.g. `%social-wiki/sfc/sw-widget-card.vue` or
     * `../js/swPage.js`, and returns a promise for the text of the file it names
     * @param {Object} [options] - Options
     * @param {Boolean} [options.sfcs] - Whether SFCs are inlined, as well as scripts - true by default
     * @return {Promise<String>} The page's text, its imports inlined
     */
    swInline.inlineSFCs = async function (text, fetchText, options) {
        const sfcs = !options || options.sfcs !== false;
        const pattern = sfcs ? /<fluid-import\b[^>]*>\s*<\/fluid-import>|<script\b[^>]*\bdata-sw-inline\b[^>]*>\s*<\/script>/g :
            /<script\b[^>]*\bdata-sw-inline\b[^>]*>\s*<\/script>/g;
        const matches = [...text.matchAll(pattern)];
        const replacements = await Promise.all(matches.map(async match => {
            const openTag = match[0].substring(0, match[0].indexOf(">") + 1);
            const attrs = swInline.attributes(openTag);
            const content = await fetchText(attrs.src);
            let togo;
            if (match[0].startsWith("<fluid-import")) {
                const layer = attrs.layer || swInline.pathToLayerName(attrs.src);
                togo = `<fluid-sfc layer="${swInline.escapeAttribute(layer)}"><template>\n${content.trimEnd()}\n</template></fluid-sfc>`;
            } else {
                // A script's text may not hold a closing script tag, which would end it in the HTML parser
                const rest = Object.entries(attrs).filter(([name]) => name !== "src" && name !== "data-sw-inline")
                    .map(([name, value]) => ` ${name}="${swInline.escapeAttribute(value)}"`).join("");
                togo = `<script${rest}>\n${content.trimEnd().replace(/<\/script/gi, "<\\/script")}\n</script>`;
            }
            return togo;
        }));
        let togo = "";
        let last = 0;
        matches.forEach((match, i) => {
            togo += text.substring(last, match.index) + replacements[i];
            last = match.index + match[0].length;
        });
        return togo + text.substring(last);
    };

    return swInline;
});
