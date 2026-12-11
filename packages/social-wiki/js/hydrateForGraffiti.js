"use strict";

// Write the forms in which a page is published to social.wiki, which holds a site's version as one document - a manual
// step for now, to move eventually into a lens. Reads the page and the files it inlines, and writes the one output file.
// Usage: node packages/social-wiki/js/hydrateForGraffiti.js <page.html> [-o <output.html>]
//   writes <page>-hydrated.html beside the page: everything it imports inlined - each SFC as a <fluid-sfc>, and any
//   script marked data-sw-inline - see inlineSFCs.js. Paths are resolved as Infusion resolves them: %infusion-6/... in
//   this checkout of Infusion, %social-wiki/... in this package, %fluid-components/... in Infusion's components beside it,
//   and any other relative to the page.
// Or: node packages/social-wiki/js/hydrateForGraffiti.js <page.html> --publish --owner <did> [--cdn <root>] [--inline]
//       [-o <output.html>]
//   writes <page>-published.html: its modules named at a CDN - by default jsDelivr's copy of this repository at the
//   version of its package.json - its kernel social.wiki's, and its owner <did> - see publishPage.js. Any script marked
//   data-sw-inline is inlined, but its SFCs only with --inline, so that it otherwise refers to them by module,
//   e.g. %social-wiki/sfc/sw-profilePage.vue. A host on the developer's own machine may override those modules with
//   checkouts it serves - see fluidBoot.hostOverridesUrl.

const fs = require("fs"),
    path = require("path"),
    minimist = require("minimist");

const {inlineSFCs} = require("./inlineSFCs.js");
const {publishPage} = require("./publishPage.js");

const hydrate = {
    modules: {
        "infusion-6": path.resolve(__dirname, "../../.."),
        "social-wiki": path.resolve(__dirname, ".."),
        "fluid-components": path.resolve(__dirname, "../../fluid-components")
    }
};

/**
 * Resolve a path as written in a page to a file
 * @param {String} written - The path, e.g. `%social-wiki/sfc/sw-widget-card.vue` or `../js/swPage.js`
 * @param {String} pageDir - The directory holding the page
 * @return {String} The file's path
 */
hydrate.resolve = function (written, pageDir) {
    const match = written.match(/^%((?:@[^/]+\/)?[^/]+)\/(.*)$/);
    let togo;
    if (match) {
        const base = hydrate.modules[match[1]];
        if (!base) {
            throw new Error(`No module ${match[1]} is known, resolving ${written}`);
        }
        togo = path.join(base, match[2]);
    } else {
        togo = path.resolve(pageDir, written);
    }
    return togo;
};

/**
 * The name of the hydrated version of a page - `mypage.html` as `mypage-hydrated.html`
 * @param {String} page - The page's path
 * @return {String} The hydrated version's path
 */
hydrate.hydratedPath = page => page.replace(/(\.[^./]+)$/, "-hydrated$1");

/**
 * Hydrate a page for Graffiti, writing the result
 * @param {String} page - The page's path
 * @param {String} [output] - Where to write it, by default beside the page - see hydrate.hydratedPath
 * @return {Promise<String>} The path written
 */
hydrate.run = async function (page, output) {
    const pageDir = path.dirname(path.resolve(page));
    const text = fs.readFileSync(page, "utf8");
    const hydrated = await inlineSFCs(text, written => fs.promises.readFile(hydrate.resolve(written, pageDir), "utf8"));
    const out = output || hydrate.hydratedPath(page);
    fs.writeFileSync(out, hydrated);
    return out;
};

// The CDN's root of this repository by default - jsDelivr's copy of its tag naming the version of its package.json
hydrate.defaultCdn = () => "https://cdn.jsdelivr.net/gh/fluid-project/infusion-6@" +
    require(path.join(hydrate.modules["infusion-6"], "package.json")).version + "/";

// The CDN's copy of this package by default - jsDelivr's copy of this repository at the tag social-wiki-<version>, which
// releases this package at versions of its own - see scripts/releaseAssets.js cdnTagOf
hydrate.defaultPackageCdn = () => "https://cdn.jsdelivr.net/gh/fluid-project/infusion-6@social-wiki-" +
    require(path.join(hydrate.modules["social-wiki"], "package.json")).version + "/packages/social-wiki/";

// The CDN's copy of Infusion's components by default - jsDelivr's copy of this repository at the tag
// fluid-components-<version>, as for this package's own
hydrate.defaultComponentsCdn = () => "https://cdn.jsdelivr.net/gh/fluid-project/infusion-6@fluid-components-" +
    require(path.join(hydrate.modules["fluid-components"], "package.json")).version + "/packages/fluid-components/";

// markdown-it's browser build, at the CDN's copy of the version installed here
hydrate.markdownIt = () => "https://cdn.jsdelivr.net/npm/markdown-it@" +
    require(path.join(hydrate.modules["infusion-6"], "node_modules/markdown-it/package.json")).version + "/dist/markdown-it.min.js";

/**
 * Write the published form of a page - see publishPage.js
 * @param {String} page - The page's path
 * @param {Object} options - Options
 * @param {String} options.owner - The DID of the page's owner
 * @param {String} [options.cdn] - The CDN's root of this repository, by default hydrate.defaultCdn
 * @param {String} [options.packageCdn] - The CDN's copy of this package, by default hydrate.defaultPackageCdn
 * @param {String} [options.componentsCdn] - The CDN's copy of Infusion's components, by default hydrate.defaultComponentsCdn
 * @param {Boolean} [options.inline] - Whether its SFCs are inlined too
 * @param {String} [output] - Where to write it, by default `<page>-published.html` beside the page
 * @return {Promise<String>} The path written
 */
hydrate.runPublish = async function (page, options, output) {
    const pageDir = path.dirname(path.resolve(page));
    const cdn = (options.cdn || hydrate.defaultCdn()).replace(/\/?$/, "/");
    const packageCdn = (options.packageCdn || hydrate.defaultPackageCdn()).replace(/\/?$/, "/");
    const componentsCdn = (options.componentsCdn || hydrate.defaultComponentsCdn()).replace(/\/?$/, "/");
    const published = publishPage(fs.readFileSync(page, "utf8"), {cdn, packageCdn, componentsCdn, owner: options.owner, markdownIt: hydrate.markdownIt()});
    const text = await inlineSFCs(published, written => fs.promises.readFile(hydrate.resolve(written, pageDir), "utf8"), {sfcs: !!options.inline});
    const out = output || page.replace(/(\.[^./]+)$/, "-published$1");
    fs.writeFileSync(out, text);
    return out;
};

module.exports = hydrate;

if (require.main === module) {
    const args = minimist(process.argv.slice(2), {string: ["o", "owner", "cdn", "package-cdn", "components-cdn"], boolean: ["publish", "inline"]});
    if (!args._[0] || (args.publish && !args.owner)) {
        console.error("Usage: node hydrateForGraffiti.js <page.html> [--publish --owner <did> [--cdn <root>] [--package-cdn <root>] [--components-cdn <root>] [--inline]] [-o <output.html>]");
        process.exitCode = 1;
    } else if (args.publish) {
        hydrate.runPublish(args._[0], {owner: args.owner, cdn: args.cdn, packageCdn: args["package-cdn"], componentsCdn: args["components-cdn"], inline: args.inline}, args.o).then(out => console.log(`Wrote ${out}`));
    } else {
        hydrate.run(args._[0], args.o).then(out => console.log(`Wrote ${out}`));
    }
}
