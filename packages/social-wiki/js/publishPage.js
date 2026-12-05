/* global module */
"use strict";

// The published form of a page - its modules, Infusion's (%infusion-6) and its own (%social-wiki), named at a CDN, so
// that it holds the references to them its standard representation does, e.g. <fluid-import src="%social-wiki/sfc/...">,
// rather than paths of this checkout. A host on the developer's own machine may still override the modules with
// checkouts it serves, so that the page published is previewed with every edit made to them - see swDevHost.js.
// - the script booting Infusion, FluidBoot.js, is named at the CDN's root of this repository, from which it loads
//   Infusion's files, and the page's further scripts named by data-fluid-scripts;
// - the page's own module, <fluid-module id="social-wiki">, is declared at the CDN's copy of this package;
// - markdown-it, the script marked data-sw-markdown-it, is named at the CDN's copy of its npm package;
// - the kernel, the script marked data-sw-kernel, becomes social.wiki's own;
// - the script marked data-sw-harness, which serves only the page's test harness, is removed;
// - the page's owner, the JSON string held by <script id="sw-owner">, is replaced by the one given.
// The page's own scripts marked data-sw-inline are then inlined by inlineSFCs.js, and its SFCs too, if asked for.
// A pure transformation of text, run in node by hydrateForGraffiti.js --publish.

(function (factory) {
    const exported = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = exported;
    } else {
        const sw = globalThis.sw = globalThis.sw || {};
        Object.assign(sw, exported);
    }
})(function () {

    const swPublish = {
        kernel: "https://social.wiki/init.js",
        bootPath: "src/framework/core/js/FluidBoot.js",
        packagePath: "packages/social-wiki/"
    };

    /**
     * Replace the one match of a pattern in a text, failing if there is none
     * @param {String} text - The text
     * @param {RegExp} pattern - The pattern, not global
     * @param {String|Function} replacement - As for String.prototype.replace
     * @param {String} what - What the pattern finds, for the error
     * @return {String} The text with the match replaced
     */
    swPublish.replaceOne = function (text, pattern, replacement, what) {
        if (pattern.test(text)) {
            return text.replace(pattern, replacement);
        } else {
            throw new Error(`Could not find ${what} in the page`);
        }
    };

    /**
     * Replace the `src` of the one element whose opening tag bears an attribute
     * @param {String} text - The page's text
     * @param {String} tag - The element's tag, e.g. "script"
     * @param {String} marker - The attribute, e.g. "data-sw-kernel"
     * @param {String} src - The new src
     * @return {String} The page's text
     */
    swPublish.replaceSrc = (text, tag, marker, src) => swPublish.replaceOne(text,
        new RegExp(`<${tag}\\b[^>]*\\b${marker}\\b[^>]*>`), openTag => openTag.replace(/\bsrc="[^"]*"/, `src="${src}"`), `the <${tag}> bearing ${marker}`);

    /**
     * Write the published form of a page - see the head of this file
     * @param {String} text - The page's text, in its standard representation
     * @param {Object} options - Options
     * @param {String} options.cdn - The URL of the root of this repository at a CDN, ending in "/", e.g.
     * `https://cdn.jsdelivr.net/gh/fluid-project/infusion-6@6.8.0/`
     * @param {String} options.markdownIt - The URL of markdown-it's browser build, e.g.
     * `https://cdn.jsdelivr.net/npm/markdown-it@14.3.3/dist/markdown-it.min.js`
     * @param {String} options.owner - The DID of the page's owner, e.g. `did:plc:...`
     * @return {String} The page's text in its published form, before its scripts are inlined
     */
    swPublish.publishPage = function (text, options) {
        let togo = swPublish.replaceSrc(text, "script", "data-sw-kernel", swPublish.kernel);
        togo = swPublish.replaceOne(togo, /<script\b[^>]*\bsrc="[^"]*FluidBoot\.js"[^>]*>/,
            openTag => openTag.replace(/\bsrc="[^"]*"/, `src="${options.cdn}${swPublish.bootPath}"`), "the script booting Infusion");
        togo = swPublish.replaceOne(togo, /<fluid-module\b[^>]*\bid="social-wiki"[^>]*>/,
            openTag => openTag.replace(/\bsrc="[^"]*"/, `src="${options.cdn}${swPublish.packagePath}"`), "the page's own module");
        togo = swPublish.replaceSrc(togo, "script", "data-sw-markdown-it", options.markdownIt);
        togo = swPublish.replaceOne(togo, /\n[ \t]*<script\b[^>]*\bdata-sw-harness\b[^>]*>[\s\S]*?<\/script>/, "", "the harness's script");
        togo = swPublish.replaceOne(togo, /(<script\b[^>]*\bid="sw-owner"[^>]*>)[\s\S]*?(<\/script>)/,
            (match, before, after) => before + JSON.stringify(options.owner) + after, "the page's owner");
        return togo;
    };

    return swPublish;
});
