
"use strict";

// The build's trace, and the provenance records of its pages - what the static site publishes about what made it, so that
// an editing client, e.g. the "Edit in Infusion" browser extension, may verify what it is looking at, and recognise
// when its own edits have been published.
//
// The trace written here is a coarse verifying trace, in the sense of Mokhov et al.'s "Build
// Systems a la Carte" (section 4.2.2): for each output document, the keys of the inputs from which it was built, whose
// hashes are held once each, in `sources`. A regular page depends on its own content file; a list page, on every
// content file. Every page also depends on `template`, a single hash of all the site's templates, scripts and
// configuration, together with the version of Infusion - the pessimistic self-tracking of the paper's section 6.5.

const fs = require("fs"),
    path = require("path"),
    crypto = require("crypto");
const siteModel = require("./siteModel.js"),
    wendSite = require("./site.js");

const wend = {trace: {}};

// The type of the inert script element holding a page's provenance record
wend.trace.provenanceType = "application/fluid-provenance+json";
// The file name of the trace, at the root of the published site
wend.trace.traceFile = "fluid-trace.json";
// The key in the trace of the input standing for all of the site's templates
wend.trace.templateKey = "#template";
// The directory of the published site holding its markdown pipeline, for the editing client - see markdown.js
wend.trace.rendererDir = "js/fluid-markdown";

// The scripts of the markdown pipeline as the browser loads them, in order - the browser builds of the packages
// siteModel.js requires, and markdown.js itself
wend.trace.rendererScripts = [
    {packageName: "markdown-it", file: "dist/markdown-it.min.js"},
    {packageName: "markdown-it-attrs", file: "markdown-it-attrs.browser.js"},
    {packageName: "markdown-it-footnote", file: "dist/markdown-it-footnote.min.js"},
    {packageName: "markdown-it-deflist", file: "dist/markdown-it-deflist.min.js"},
    // The theme's, found amongst the site's static files - see site.js
    {staticFile: "js/highlight.min.js", name: "highlight"},
    // The theme's KaTeX, if it has one, with which maths is typeset - see `maths` in markdown.js. Its stylesheet and fonts
    // are published beside it, for the editing client to show maths on a page which held none as it was built
    {staticFile: "js/katex.min.js", name: "katex", optional: true, stylesheet: "css/katex.min.css", fonts: "css/fonts", fontPrefix: "KaTeX_"},
    {local: "markdown.js"},
    // The records of pages as the build makes them, by which the client lists and renders a post held in the browser
    {local: "pages.js"}
];

// The browser build of the YAML parser the build reads front matter with, published beneath the pipeline's directory as
// one ES module, bundled by scripts/bundleYaml.mjs into wend's lib - the client imports it to read the front matter of a
// post held in the browser as the build will - see pages.js
wend.trace.yamlDir = "yaml";

/**
 * Name the directory beneath the pipeline's in which the YAML parser is published, by the version of yaml wend
 * depends on - suffixed, so that a site which published yaml's unbundled tree under its version replaces it
 * @return {Object} `{name, dir}` - the directory's name, and that of the bundle, holding its index.js
 */
wend.trace.yamlBuild = function () {
    const version = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")).dependencies.yaml;
    return {name: wend.trace.yamlDir + "-" + version + "-bundled", dir: path.join(__dirname, "..", "lib", "yaml-" + version)};
};

/**
 * Find the directory of an installed package, as node resolves it from the site - by resolving its entry point and
 * walking up to the package.json bearing its name, since not every package exports its package.json
 * @param {String} packageName - The name of the package
 * @param {String} siteDir - The directory holding the site
 * @return {String} The absolute path of the package's directory
 */
wend.trace.packageDir = function (packageName, siteDir) {
    let dir = path.dirname(require.resolve(packageName, {paths: [siteDir]}));
    let found = null;
    while (found === null) {
        const manifest = path.join(dir, "package.json");
        if (fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, "utf8")).name === packageName) {
            found = dir;
        } else if (path.dirname(dir) === dir) {
            throw new Error("Can't find the directory of package " + packageName);
        } else {
            dir = path.dirname(dir);
        }
    }
    return found;
};

/**
 * List the files directly within a directory of the site's static files - those of the site's complement when it is
 * built from one, or else those of the last of its static directories holding the directory, as `wendSite.staticFile`
 * finds a file
 * @param {String} dir - The directory, relative to the static files, e.g. "css/fonts"
 * @return {Object[]} Each file, `{name, file}` - its name, and its absolute path
 */
wend.trace.staticFilesIn = function (dir) {
    let togo;
    if (wendSite.files) {
        togo = wendSite.list("static/" + dir).filter(name => !name.includes("/"))
            .map(name => ({name, file: wendSite.resolve("static/" + dir + "/" + name)}));
    } else {
        const found = wendSite.staticFile(dir);
        togo = found ? fs.readdirSync(found, {withFileTypes: true}).filter(entry => entry.isFile())
            .map(entry => ({name: entry.name, file: path.join(found, entry.name)})) : [];
    }
    return togo;
};

/**
 * Copy the markdown pipeline into the published site, so that the editing client renders with the build's own code
 * @param {String} siteDir - The directory holding the site
 * @param {String} outDir - The publish directory
 * @return {String[]} The paths of the scripts copied, relative to `outDir` with "/" separators, in loading order
 */
wend.trace.publishRenderer = function (siteDir, outDir) {
    const targetDir = path.join(outDir, wend.trace.rendererDir);
    fs.mkdirSync(targetDir, {recursive: true});
    // A script which the site may lack, e.g. KaTeX, is published only if it has it
    const scripts = wend.trace.rendererScripts.filter(script => !script.optional || wendSite.staticFile(script.staticFile));
    // The further files published beside the scripts, e.g. KaTeX's stylesheet, and its fonts
    const extras = new Set();
    const fontNames = new Set();
    const published = scripts.map(script => {
        let source, name;
        if (script.staticFile) {
            source = wendSite.staticFile(script.staticFile);
            // Named by its content, as the site's own file holds no version
            const digest = siteModel.hashText(fs.readFileSync(source, "utf8")).substring("sha256-".length, "sha256-".length + 12);
            name = script.name + "-" + digest + ".js";
        } else if (script.local) {
            source = path.join(__dirname, script.local);
            // Named by wend's version, as the packages are by theirs, below - so a change to the file must come with a
            // fresh version of wend, or a browser may hold the former file under the same name
            const version = JSON.parse(fs.readFileSync(path.join(__dirname, "../package.json"), "utf8")).version;
            name = "wend-" + script.local.replace(/\.js$/, "-" + version + ".js");
        } else {
            const dir = wend.trace.packageDir(script.packageName, siteDir);
            const version = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version;
            source = path.join(dir, script.file);
            // The version is in the name, so that a page and the pipeline it names never disagree through caching
            name = script.packageName + "-" + version + ".js";
        }
        fs.copyFileSync(source, path.join(targetDir, name));
        const stylesheet = script.stylesheet ? wendSite.staticFile(script.stylesheet) : null;
        if (stylesheet) {
            // Named as the script is, so that the client finds it beside it - see bridge.js in the extension
            const sheetName = name.replace(/\.js$/, ".css");
            fs.copyFileSync(stylesheet, path.join(targetDir, sheetName));
            extras.add(sheetName);
            const fonts = wend.trace.staticFilesIn(script.fonts).filter(({name}) => name.startsWith(script.fontPrefix));
            if (fonts.length > 0) {
                fs.mkdirSync(path.join(targetDir, "fonts"), {recursive: true});
                fonts.forEach(({name: font, file}) => {
                    fs.copyFileSync(file, path.join(targetDir, "fonts", font));
                    fontNames.add(font);
                });
                extras.add("fonts");
            }
        }
        return wend.trace.rendererDir + "/" + name;
    });
    // The YAML parser, as its version names it
    const yamlBuild = wend.trace.yamlBuild();
    if (!fs.existsSync(path.join(targetDir, yamlBuild.name))) {
        fs.cpSync(yamlBuild.dir, path.join(targetDir, yamlBuild.name), {recursive: true});
    }
    extras.add(yamlBuild.name);
    // Versions published by earlier builds are removed, as no page now refers to them
    const names = new Set([...published.map(script => path.basename(script)), ...extras]);
    fs.readdirSync(targetDir).filter(name => !names.has(name)).forEach(name => fs.rmSync(path.join(targetDir, name), {recursive: true}));
    if (fs.existsSync(path.join(targetDir, "fonts"))) {
        fs.readdirSync(path.join(targetDir, "fonts")).filter(font => !fontNames.has(font)).forEach(font => fs.rmSync(path.join(targetDir, "fonts", font)));
    }
    return published;
};

/**
 * List the files whose content is the task description of the build - the templates, scripts and configuration of
 * the site - other than content files, which are inputs of their own
 * @param {String} siteDir - The directory holding the site
 * @return {String[]} Their paths relative to `siteDir` with "/" separators, sorted
 */
wend.trace.templateFiles = function (siteDir) {
    // The SFCs and scripts of every module - wend's, its theme's and the site's - and the site's forks of them
    const moduleFiles = [...Object.values(wendSite.modules), wendSite.overrides].filter(dir => fs.existsSync(dir))
        .flatMap(dir => siteModel.listFiles(dir).filter(file => /\.(vue|js|html|json)$/.test(file) && !file.startsWith("static" + path.sep))
            .map(file => wendSite.rel(path.join(dir, file))));
    // The SFCs of widgets, which content may hold, are templates too - see widgetDir
    const widgetFiles = wend.trace.widgetFiles(siteDir).map(widget => "static/" + wend.trace.widgetDir + "/" + widget.file);
    return [...new Set([...moduleFiles, ...widgetFiles, wendSite.rel(wendSite.editing), "wend.json", "wend.site.json"])].sort();
};

/**
 * Compute the single hash of all the site's templates, together with the version of Infusion which renders them
 * @param {String} siteDir - The directory holding the site
 * @param {String} infusionVersion - The version of Infusion
 * @return {String} The hash, as by `siteModel.hashText`
 */
wend.trace.templateHash = function (siteDir, infusionVersion) {
    // A file may be inherited from one of the site's bases - see wendSite.merge
    const resolve = file => wendSite.files && wendSite.resolve(file) || path.join(siteDir, file);
    const parts = wend.trace.templateFiles(siteDir).filter(file => fs.existsSync(resolve(file)))
        .map(file => file + "\n" + siteModel.hashText(fs.readFileSync(resolve(file), "utf8")));
    // The commit of each base held as a git repository stands for all of its files, its configuration amongst them
    const bases = wendSite.gitBases().map(base => "base " + base.repo + "@" + base.sha);
    return siteModel.hashText(["infusion-6@" + infusionVersion, ...bases, ...parts].join("\n"));
};

// The script, relative to the site's infusion directory, booting a page's whole component tree in the browser
wend.trace.pageBootFile = "js/pageBoot.js";

// The file of the published site holding the traces formed from the cell graph by `formTraces` - kept apart from
// `traceFile`, which an editing client polls, and which is kept small
wend.trace.buildTraceFile = "fluid-build-trace.json";

/**
 * Render a value as JSON for hashing, with the members of objects in a fixed order, so that equal values hash alike
 * @param {any} value - The value
 * @return {String} Its JSON, or, if it can't be rendered, a marker unique to this call, so that the input is never
 * found unchanged
 */
wend.trace.stableJSON = function (value) {
    let togo;
    try {
        togo = JSON.stringify(value, (key, member) => member && typeof(member) === "object" && !Array.isArray(member) ?
            Object.fromEntries(Object.keys(member).sort().map(name => [name, member[name]])) : member);
    } catch (error) {
        // A value which can't be rendered can't be compared, so is taken to differ from every other - never to be up to date
        togo = "unrenderable " + Math.random();
    }
    return togo === undefined ? "undefined" : togo;
};

/**
 * Express the key of a trace input in terms which are the same from one build to the next whatever pages are added -
 * a page or alias is named by its permalink rather than its position, e.g. "model site.pages[/post/x/].title". The key
 * of an input read at a path of the site's root component is composed afresh from that path, as `fluid.traceInputKey`
 * composes it, with the element of the collection named so; any other is kept as it is
 * @param {TraceInput} input - The input, bearing its `key`, as `fluid.traceInputKey` forms it
 * @param {Object} model - The site's model, as loaded by siteModel.load
 * @param {Object} fluid - Infusion, as the build loads it
 * @return {String} The key, so expressed
 */
wend.trace.siteKey = function (input, model, fluid) {
    const segs = input.segs || [];
    const collection = segs.length > 1 && (segs[0] === "pages" || segs[0] === "aliases") ? model[segs[0]] : null;
    const atRoot = input.component !== undefined && input.layerName === undefined && input.argumentOf === undefined &&
        fluid.stableComponentPath(input.component) === "site";
    let togo = input.key;
    if (atRoot && collection && /^\d+$/.test(segs[1])) {
        const element = collection[+segs[1]];
        const name = element?.relPermalink ?? element?.permalink ?? segs[1];
        togo = input.kind + " " + ["site", segs[0] + "[" + name + "]", ...segs.slice(2)].join(".") + (input.shape ? " (keys)" : "");
    }
    return togo;
};

/**
 * Hash the value of a trace input. A layer or template defined by a Single File Component is hashed by the SFC's text,
 * which holds its script and template whole - so that a change to any of it, including the functions its layer calls,
 * is a change to the input. A layer of Infusion's own is hashed by Infusion's version
 * @param {Object} fluid - Infusion
 * @param {TraceInput} input - The input
 * @param {String} infusionVersion - The version of Infusion
 * @return {String} The hash
 */
wend.trace.inputHash = function (fluid, input, infusionVersion) {
    let togo;
    if (input.kind === "layer" || input.kind === "template") {
        const text = fluid.sfcStore[input.layerName]?.textSignal?._value;
        togo = typeof(text) === "string" ? siteModel.hashText(text) : "infusion-6@" + infusionVersion;
    } else {
        togo = siteModel.hashText(wend.trace.stableJSON(input.value));
    }
    return togo;
};

/**
 * Form the trace of every output document of a build from the cell graph - see `fluid.traceOutputDocuments` - in the
 * terms of the site: each input keyed as by `siteKey`, and hashed as by `inputHash`, and the content files whose pages
 * the document read
 * @param {Object} fluid - Infusion
 * @param {UpdateRecorder} recorder - The recorder active whilst the documents were rendered
 * @param {Object} model - The site's model, as loaded by siteModel.load
 * @param {String} infusionVersion - The version of Infusion
 * @param {Object} [buildMaterial] - What the build writes into each page once it is rendered, e.g. the locations of the
 * published material its provenance record names - recorded as the input "build provenance"
 * @return {Object<String, Object>} For each document's location, its `inputs`, a map of key to hash, `sources`, the
 * paths of the content files it read, and `pageModel`, the slice of the model it alone needs - see `pageModel`
 */
wend.trace.formTraces = function (fluid, recorder, model, infusionVersion, buildMaterial) {
    // What the build writes into each page after rendering it - its provenance record and the scripts booting it - which is
    // outside the cell graph, and so an input of every page of its own
    const buildMaterialHash = siteModel.hashText(wend.trace.stableJSON(buildMaterial ?? null));
    const traces = fluid.traceOutputDocuments(recorder, fluid.outputDocuments.get());
    const pagesByPermalink = new Map(model.pages.map(page => [page.permalink, page]));
    return Object.fromEntries(traces.map(trace => {
        const inputs = {};
        const sources = new Set();
        trace.inputs.forEach(input => {
            inputs[wend.trace.siteKey(input, model, fluid)] = wend.trace.inputHash(fluid, input, infusionVersion);
            const page = input.kind === "model" && input.segs[0] === "pages" && input.segs.length > 1 ? model.pages[+input.segs[1]] : null;
            if (page && page.sourcePath) {
                sources.add(page.sourcePath);
            }
        });
        inputs["build provenance"] = buildMaterialHash;
        const sortedInputs = Object.fromEntries(Object.keys(inputs).sort().map(key => [key, inputs[key]]));
        const ownPage = pagesByPermalink.get(trace.location);
        // The slice of the model the page alone needs, which is not written into the build's trace itself - see pageModel
        const pageModel = ownPage ? wend.trace.pageModel(trace, ownPage, model) : null;
        return [trace.location, {effects: trace.effects, sources: [...sources].sort(), inputs: sortedInputs, pageModel}];
    }));
};

/**
 * Name the file beside a page's own holding the slice of the model from which the page alone can be rendered - see
 * `pageModel` - e.g. "index.model.json" beside "index.html"
 * @param {String} outputPath - The path of the page's file, e.g. "/post/x/index.html"
 * @return {String} The path of its model's file, e.g. "/post/x/index.model.json"
 */
wend.trace.pageModelPath = outputPath => outputPath.replace(/\.html$/, ".model.json");

/**
 * Find the layers which apply any of a set of layers by linkage - e.g. a feature such as
 * beautifulWend.feature.selfHosted, whose $linkage applies beautifulWend.document.selfHosted to the document. Such a
 * layer contributes nothing which the trace records as rendering the page, but unless it is loaded before the page is
 * booted, the page's first rendering lacks the layers it links, and its markup is rewritten once it arrives - e.g. the
 * href of every stylesheet, flashing the page unstyled.
 * @param {Set<String>} rendered - The names of the layers which rendered the page
 * @return {String[]} The names of the layers holding a $linkage record whose output layers include any of them
 */
wend.trace.linkingLayers = function (rendered) {
    const outputsOf = record => [].concat(record).flatMap(linkage => [].concat(linkage.outputLayers || []));
    return Object.keys(fluid.layerStore.get()).filter(layerName => {
        const layer = fluid.def(layerName);
        return !!layer && Object.values(layer).some(value => fluid.isPlainObject(value, true) && value.$linkage
            && outputsOf(value.$linkage).some(output => rendered.has(output)));
    });
};

/**
 * List the layers borne by the components of an output document's tree, as it stands once rendered - each of its
 * document component and of every component beneath it
 * @param {Document} [dokkument] - The output document
 * @return {String[]} The names of the layers, or none should the document have no component registered against it
 */
wend.trace.documentLayers = function (dokkument) {
    const shadow = dokkument && fluid.viewContainerRegistry.get(dokkument.documentElement);
    const layers = new Set();
    const collect = componentShadow => fluid.makeArray(fluid.deSignal(componentShadow.that?.$layers)).forEach(layerName => layers.add(layerName));
    if (shadow?.that) {
        collect(shadow);
        fluid.visitComponentChildren(shadow, collect, {visited: {}});
    }
    return [...layers];
};

/**
 * Form the slice of the site's model from which a single page can be rendered on its own, e.g. by a client booting the
 * page's whole component tree over the page as published: the site's configuration, the page's own record, and the
 * value which the page read of each computation shared with other pages, e.g. the summary of every page used to find
 * related posts - which, supplied in place of the computation, spare the client the records of all the other pages,
 * and render exactly what the build did, e.g. its year - together with the record of each page it read, e.g. those
 * it lists, supplied as the site's `pagesByPermalink`
 * @param {DocumentTrace} trace - The page's trace, as formed by `fluid.traceOutputDocuments`
 * @param {Object} page - The page's record
 * @param {Object} model - The site's model, as loaded by siteModel.load
 * @return {Object} The slice - `patch`, the site's configuration, `pages`, holding just the page, `shared`, the values of the shared computations
 * of the site, by member name, including the pages it read, as `pagesByPermalink`, and `layers`, those which rendered it
 */
wend.trace.pageModel = function (trace, page, model) {
    const shared = {};
    trace.inputs.filter(input => input.kind === "computed" && input.segs.length === 1).forEach(input => {
        shared[input.segs[0]] = input.value;
    });
    // Every other page whose record it read, e.g. those it lists, is supplied through the index by which pages are
    // looked up, rather than amongst the pages - which would make the client boot a document for each of them
    const read = new Set(trace.inputs.filter(input => input.kind === "model" && input.segs[0] === "pages" && input.segs.length > 1)
        .map(input => model.pages[+input.segs[1]]).filter(other => other && other !== page));
    if (read.size > 0) {
        shared.pagesByPermalink = Object.fromEntries([page, ...read].map(other => [other.relPermalink, other]));
    }
    // The layers which rendered the page, so that a client can load their files before booting its tree - whose first
    // rendering is then its last, claiming the page's markup rather than replacing it once a layer arrives. Those the
    // trace reaches, and those borne by every component of the page's tree as it stands - the trace's walk upstream from
    // the page's effects doesn't reach the layers of every component, e.g. those of a post preview's tags
    const rendered = new Set([...trace.inputs.filter(input => input.kind === "layer" || input.kind === "template")
        .map(input => input.layerName), ...wend.trace.documentLayers(trace.dokkument)]);
    const layers = [...new Set([...rendered, ...wend.trace.linkingLayers(rendered)])].sort();
    // The site's configuration is the whole of its patch, wend.json - see siteModel.readPatch
    return {patch: model.patch, pages: [page], shared, layers};
};

/**
 * Compare the traces of a build with those of the previous one, as a verifying build system would to decide which
 * documents to render - a document whose inputs all hash as before is up to date
 * @param {Object<String, Object>} previous - The traces of the previous build, as returned by `formTraces`, or `{}`
 * @param {Object<String, Object>} current - The traces of this build
 * @return {Object} `{unchanged, changed, added}` - the locations of the documents in each case, and for each changed
 * document, in `differences`, the keys of the inputs which differ
 */
wend.trace.compareTraces = function (previous, current) {
    const togo = {unchanged: [], changed: [], added: [], differences: {}};
    Object.entries(current).forEach(([location, trace]) => {
        const before = previous[location];
        if (!before) {
            togo.added.push(location);
        } else {
            const keys = new Set([...Object.keys(before.inputs), ...Object.keys(trace.inputs)]);
            const differing = [...keys].filter(key => before.inputs[key] !== trace.inputs[key]);
            if (differing.length === 0) {
                togo.unchanged.push(location);
            } else {
                togo.changed.push(location);
                togo.differences[location] = differing;
            }
        }
    });
    return togo;
};

/**
 * List the headings of rendered content which bear ids
 * @param {String} html - The content's HTML
 * @return {Object[]} The headings, in order, each `{id, text, level}`, the text without markup or entities
 */
wend.trace.headingsOf = function (html) {
    return [...html.matchAll(/<h([1-6])\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g)].map(([, level, id, inner]) => ({
        id, level: +level, text: siteModel.plainText(inner).trim()
    }));
};

/**
 * List the static files of the site's complement - its own, and its bases' - and not those of its modules, e.g. the theme
 * @return {String[]} Their paths beneath static/, with "/" separators, sorted
 */
wend.trace.siteStaticFiles = function () {
    const complement = wendSite.complement();
    return wendSite.list("static").filter(file => complement["static/" + file].site);
};

/**
 * List the site's own static files which content may link to - its images and documents, its bases' included, not the theme's
 * @return {String[]} Their paths from the root of the site, e.g. "/img/pond.jpg", sorted
 */
wend.trace.assetPaths = function () {
    return wend.trace.siteStaticFiles().filter(file => /\.(png|jpe?g|gif|svg|webp|pdf)$/i.test(file)).map(file => "/" + file);
};

/**
 * Hash each of the site's static files, so that an editing client may tell when a file it committed - an image, or
 * an SFC of a widget - is published, as it tells by `sources` for content files. They are those of the site's
 * complement, its bases' included, and not its modules'
 * @return {Object<String, String>} The hash of each file beneath static/, as `siteModel.hashText` hashes text, keyed by
 * its path in the repository, e.g. "static/img/pond.jpg"
 */
wend.trace.staticHashes = function () {
    return Object.fromEntries(wend.trace.siteStaticFiles().map(file => ["static/" + file,
        "sha256-" + crypto.createHash("sha256").update(fs.readFileSync(wendSite.resolve("static/" + file))).digest("hex")]));
};

/**
 * Make the trace of a build
 * @param {Object} options - The build's particulars
 * @param {Object} options.model - The site's model, as loaded by siteModel.load
 * @param {Object<String, String>} options.sources - The hash of each content file, as by `siteModel.hashSources`
 * @param {String} options.template - The hash of the site's templates, as by `templateHash`
 * @param {String} options.infusionVersion - The version of Infusion
 * @param {String} [options.commit] - The commit built, if known
 * @param {String} options.outDir - The publish directory, holding the documents written
 * @param {Object<String, Object>} [options.formed] - The traces formed from the cell graph, as by `formTraces`
 * @param {String[]} [options.assets] - The paths, from the root of the site, of its own static files which may be
 * linked to, as by `assetPaths`
 * @param {Object<String, String>} [options.staticFiles] - The hash of each static file, as by `staticHashes`
 * @return {Object} The trace, ready to be written as JSON
 */
wend.trace.make = function ({model, sources, template, infusionVersion, commit, outDir, formed, assets, staticFiles}) {
    const allSources = Object.keys(sources).sort();
    const pages = Object.fromEntries(model.pages.map(page => {
        const file = path.join(outDir, page.outputPath);
        const output = fs.existsSync(file) ? siteModel.hashText(fs.readFileSync(file, "utf8")) : null;
        // The content files whose pages the document read, as its trace formed from the cell graph records them -
        // otherwise the coarse approximation: its own content file, or every content file for a list
        const traced = formed && formed[page.permalink];
        const inputs = traced ? traced.sources : page.sourcePath ? [page.sourcePath] : allSources;
        return [page.relPermalink, {
            // What an editing client offers in completing a link to the page - see Infusion's fluid-sourceView.vue
            title: page.title,
            // The layers of the widgets the page holds, as its document renders them, by which an editing client tells
            // which of the site's widgets are unused - see `widgets` below, and fluid.staticEditor.unusedLayers
            layers: output ? wend.trace.layersOf(fs.readFileSync(file, "utf8")) : [],
            kind: page.kind,
            // Its own source, if it has one, so that an editing client may go to it from material of it another page
            // shows, e.g. the title and summary of a post listed - see fluid.staticEditor.originOf
            source: page.sourcePath || null,
            // The headings of its content, by the ids the pipeline gave them, for completing links to them
            headings: wend.trace.headingsOf(page.content || ""),
            outputPath: page.outputPath,
            output,
            inputs: [wend.trace.templateKey, ...inputs]
        }];
    }));
    return {
        version: 1,
        commit: commit || null,
        infusion: infusionVersion,
        template,
        sources,
        pages,
        // The site's own static files which may be linked to, e.g. images, by their paths from the root of the site
        assets: assets || [],
        staticFiles: staticFiles || {},
        // The SFCs of the site's widgets, by their layers, each with the layers of the other widgets it names, which it
        // may make or build on, so that one which is used keeps them in use
        widgets: wend.trace.widgetUses(fluid),
        // The site's bases held as git repositories, each with the commit it is built at - by which an editing client
        // tells when a base has moved on since, and offers to rebuild the site from it - see fetchBases.js
        bases: wendSite.gitBases()
    };
};

// The file of the published site, beneath `js/`, recording the hash of the content of each directory which
// `publishModule` writes, by its name - so that what changes in a build is visible there, rather than in the directories'
// names, which would rename every file of a module, and change every page, whenever any file of it changed
wend.trace.digestsFile = "digests.json";

/**
 * Copy a set of files into a directory of the published site of a fixed name, recording the hash of their content in
 * `digestsFile`. Only files whose content has changed are written, and files no longer in the set are removed, so that a
 * build changes no more of the published site than its sources changed. A directory of the same prefix named by a
 * hash, as earlier builds of wend wrote them, is removed
 * @param {String} sourceDir - The directory holding the files
 * @param {String[]} files - Their paths relative to `sourceDir`, with "/" separators
 * @param {String} outDir - The publish directory
 * @param {String} prefix - The name of the directory to be made beneath `js/`
 * @param {Function} [resolve] - Finds the file to be copied for each path - by default, the one at that path in
 * `sourceDir`
 * @return {String} The path of the directory made, relative to `outDir`, ending in "/"
 */
wend.trace.publishModule = function (sourceDir, files, outDir, prefix, resolve = file => path.join(sourceDir, file)) {
    const texts = files.map(file => fs.readFileSync(resolve(file)));
    const digest = siteModel.hashText(files.map((file, i) => file + "\n" + siteModel.hashText(texts[i].toString("utf8"))).join("\n"))
        .substring("sha256-".length, "sha256-".length + 12);
    const dir = "js/" + prefix + "/";
    const jsDir = path.join(outDir, "js");
    const targetDir = path.join(outDir, dir);
    if (fs.existsSync(jsDir)) {
        fs.readdirSync(jsDir).filter(name => name.startsWith(prefix + "-") && /^[0-9a-f]{12}$/.test(name.substring(prefix.length + 1)))
            .forEach(name => fs.rmSync(path.join(jsDir, name), {recursive: true}));
    }
    // Files of an earlier build no longer in the set, and any directory they leave empty, are removed
    const wanted = new Set(files.map(file => file.split("/").join(path.sep)));
    if (fs.existsSync(targetDir)) {
        siteModel.listFiles(targetDir).filter(file => !wanted.has(file)).forEach(file => fs.rmSync(path.join(targetDir, file)));
        const removeEmpty = function (subDir) {
            fs.readdirSync(subDir, {withFileTypes: true}).filter(entry => entry.isDirectory())
                .forEach(entry => removeEmpty(path.join(subDir, entry.name)));
            if (subDir !== targetDir && fs.readdirSync(subDir).length === 0) {
                fs.rmdirSync(subDir);
            }
        };
        removeEmpty(targetDir);
    }
    files.forEach((file, i) => {
        const target = path.join(targetDir, file);
        if (!fs.existsSync(target) || !fs.readFileSync(target).equals(texts[i])) {
            fs.mkdirSync(path.dirname(target), {recursive: true});
            fs.writeFileSync(target, texts[i]);
        }
    });
    const digestsPath = path.join(jsDir, wend.trace.digestsFile);
    const digests = fs.existsSync(digestsPath) ? JSON.parse(fs.readFileSync(digestsPath, "utf8")) : {};
    digests[prefix] = digest;
    // Kept in order of name, and without the entries of directories no longer published, so that it changes only as they do
    const kept = Object.keys(digests).filter(name => fs.existsSync(path.join(jsDir, name))).sort();
    fs.writeFileSync(digestsPath, JSON.stringify(Object.fromEntries(kept.map(name => [name, digests[name]])), null, 4) + "\n");
    return dir;
};

// The directory of the published site holding the one copy of Infusion which its pages use - both the files which
// content refers to, e.g. the reactivity post's live demos, and those an editing client boots when it migrates a page
wend.trace.infusionDir = "js/infusion-6/";

// The directory of the published site holding the one copy of Infusion's components which its pages use - the package
// @fluid-project/fluid-components, released apart from Infusion - declared to a page as the module `fluid-components`
wend.trace.componentsDir = "js/fluid-components/";

/**
 * List the files of a module published with the site to which the site refers - its content, as `/<published
 * directory><path within the module>`, and its SFCs, as that or as `%<module id>/<path within the module>`
 * @param {String} publishedDir - The directory of the published site holding the module, e.g. "js/infusion-6/"
 * @param {String} moduleId - The module's id, e.g. "infusion-6"
 * @return {String[]} The paths within the module, sorted
 */
wend.trace.moduleReferences = function (publishedDir, moduleId) {
    const escaped = publishedDir.replace(/[/.-]/g, "\\$&");
    const pattern = new RegExp("(?:/" + escaped + "|%" + moduleId + "/)([^\"'\\s)<>?#]+)", "g");
    const found = new Set();
    const scan = (dir, suffix) => siteModel.listFiles(dir).filter(file => file.endsWith(suffix)).forEach(file => {
        const text = fs.readFileSync(path.join(dir, file), "utf8");
        [...text.matchAll(pattern)].forEach(match => found.add(match[1]));
    });
    // The site's complement of content, its bases' included
    wendSite.list("content").filter(file => file.endsWith(".md")).forEach(file => {
        [...fs.readFileSync(wendSite.resolve("content/" + file), "utf8").matchAll(pattern)].forEach(match => found.add(match[1]));
    });
    // The host document, e.g. importing Infusion's own components, such as the live examples of content
    [...fs.readFileSync(wendSite.host, "utf8").matchAll(pattern)].forEach(match => found.add(match[1]));
    [...Object.values(wendSite.modules), wendSite.overrides].filter(dir => fs.existsSync(dir)).forEach(dir => scan(dir, ".vue"));
    return [...found].sort();
};

/**
 * List the files of Infusion to which the site refers - see moduleReferences
 * @return {String[]} The paths within Infusion, sorted
 */
wend.trace.infusionReferences = () => wend.trace.moduleReferences(wend.trace.infusionDir, "infusion-6");

/**
 * List the files of Infusion's components to which the site refers, e.g. a live example imported by its host document
 * - see moduleReferences
 * @return {String[]} The paths within the components, sorted
 */
wend.trace.componentReferences = () => wend.trace.moduleReferences(wend.trace.componentsDir, "fluid-components");

// The file of Infusion's components naming the entry points of editing a page in place - for each layer an editing
// client, e.g. the "Edit in Infusion" extension, demands, the file defining it, by its path within the components. Each
// entry declares whatever else it relies on, by its <script src>, <style src> and <fluid-import>, so that nothing else
// need be named - see dependencyClosure. JSON5, so that it may explain itself - read by Infusion's fluid.parseJson5Subset
wend.trace.editorEntriesFile = "editorEntries.json5";

/**
 * Read the entry points of editing a page in place, from Infusion's components - see editorEntriesFile
 * @param {String} componentsDir - The directory of Infusion's components, @fluid-project/fluid-components
 * @return {Object<String, String>} For each layer an editing client demands, the path within the components of the file
 * defining it
 */
wend.trace.editorEntries = componentsDir => fluid.parseJson5Subset(fs.readFileSync(path.join(componentsDir, wend.trace.editorEntriesFile), "utf8"));

// The blocks of a Single File Component by which it declares the files it relies on - its scripts and styles, by `src`,
// and the SFCs it imports - see fluid.sfcToInjRecs and fluid.sfcImportMap in Infusion
wend.trace.declarationPattern = /<(?:script|style|fluid-import)\b[^>]*?\bsrc="([^"]+)"/g;

/**
 * Find every file of a family of modules on which some files rely, following what each declares it relies on - the
 * blocks of an SFC by which it declares its scripts, styles and imports, relative to it or as `%<module id>/...`, and
 * any reference `%<module id>/...` written within an SFC or a script, e.g. an image a component shows. A reference which
 * names no file of the modules, e.g. one built at run time, is passed over. A script within a module's `lib/` directory,
 * a third party's, is not read
 * @param {Object[]} seeds - The files relied on, `{module, file}` each, `file` its path within the module
 * @param {Object<String, String>} moduleDirs - The directory of each module followed, by its id, e.g.
 * `{"infusion-6": ..., "fluid-components": ...}`
 * @return {Object<String, String[]>} For each module, the paths within it of the files relied on, sorted
 */
wend.trace.dependencyClosure = function (seeds, moduleDirs) {
    const ids = Object.keys(moduleDirs);
    const referencePattern = new RegExp("%(" + ids.map(id => id.replace(/[.-]/g, "\\$&")).join("|") + ")/([^\"'\\s)<>?#`]+)", "g");
    const found = Object.fromEntries(ids.map(id => [id, new Set()]));
    const pending = [];
    const add = (module, file) => {
        const normal = path.posix.normalize(file);
        if (found[module] && !normal.startsWith("../") && !found[module].has(normal) && fs.existsSync(path.join(moduleDirs[module], normal)) &&
            fs.statSync(path.join(moduleDirs[module], normal)).isFile()) {
            found[module].add(normal);
            pending.push({module, file: normal});
        }
    };
    seeds.forEach(({module, file}) => add(module, file));
    while (pending.length > 0) {
        const {module, file} = pending.pop();
        const readable = file.endsWith(".vue") || file.endsWith(".js") && !/(^|\/)lib\//.test(file);
        if (readable) {
            const text = fs.readFileSync(path.join(moduleDirs[module], file), "utf8");
            if (file.endsWith(".vue")) {
                [...text.matchAll(wend.trace.declarationPattern)].map(match => match[1]).filter(ref => !ref.startsWith("%") && !/^[a-z]+:|^\/|@\{/.test(ref))
                    .forEach(ref => add(module, path.posix.join(path.posix.dirname(file), ref)));
            }
            [...text.matchAll(referencePattern)].forEach(match => add(match[1], match[2]));
        }
    }
    return Object.fromEntries(ids.map(id => [id, [...found[id]].sort()]));
};

/**
 * Publish the site's one copy of a module of Infusion's, e.g. Infusion itself at `js/infusion-6/` - the files a page
 * loads to boot Infusion, and every file of Infusion to which content refers - each at its path within the module which
 * built the site, so that a page always runs what it was built with. Files published by an earlier build which are not
 * named are removed
 * @param {String} outDir - The publish directory
 * @param {String} sourceDir - The directory of the module which built the site
 * @param {String[]} files - The paths within the module of the files to be published
 * @param {String} [publishedDir] - The directory of the published site to hold them, by default `infusionDir`
 * @return {String} The path of the directory, relative to `outDir`, ending in "/"
 */
wend.trace.publishInfusion = function (outDir, sourceDir, files, publishedDir = wend.trace.infusionDir) {
    const targetDir = path.join(outDir, publishedDir);
    const missing = files.filter(file => !fs.existsSync(path.join(sourceDir, file)));
    if (missing.length > 0) {
        throw new Error("Content refers to files absent from " + sourceDir + ": " + missing.join(", "));
    }
    if (fs.existsSync(targetDir)) {
        const keep = new Set(files.map(file => path.join(targetDir, file)));
        siteModel.listFiles(targetDir).map(file => path.join(targetDir, file)).filter(file => !keep.has(file))
            .forEach(file => fs.rmSync(file));
    }
    files.forEach(file => {
        const target = path.join(targetDir, file);
        fs.mkdirSync(path.dirname(target), {recursive: true});
        fs.copyFileSync(path.join(sourceDir, file), target);
    });
    return publishedDir;
};

// The directory, beneath the site's static files, of the SFCs of widgets which content may hold - e.g. one inserted
// from the block editor's toolbar, or pasted as PTF. Published at sfc/ beside the site's other static files, and
// imported by every page, under the module `wendWidgets`. Each defines the layer its file is named for, e.g.
// fluid-demos-counter.vue defines fluid.demos.counter
wend.trace.widgetDir = "sfc";

// The directory, beneath the site's static files, of its images - one dropped into a page being edited is written
// there, published at img/ beside the site's other static files
wend.trace.imageDir = "img";

/**
 * Name the layer an SFC defines, by the convention that its file is named for it
 * @param {String} file - The file's path, e.g. "fluid-demos-counter.vue"
 * @return {String} The layer, e.g. "fluid.demos.counter"
 */
wend.trace.layerOfFile = file => fluid.fileStemToLayerName(path.basename(file).replace(/\.(vue|js)$/, ""));

/**
 * List the layers of the widgets which markup holds, as the values of their elements' `fluid-layers` attributes, each
 * naming its layers separated by spaces
 * @param {String} html - The markup
 * @return {String[]} The layers, sorted, each once
 */
wend.trace.layersOf = function (html) {
    const found = new Set();
    // The markup is parsed, so that an attribute is read only of an element - not of text quoting markup, e.g. in a code block
    const visit = node => {
        const layers = node.attrs && node.attrs["fluid-layers"];
        if (typeof(layers) === "string") {
            layers.split(/\s+/).filter(layer => layer).forEach(layer => found.add(layer));
        }
        (node.children || []).forEach(visit);
    };
    visit(fluid.parseHTMLToTree(html, {fragment: true, skipWhitespace: true}));
    return [...found].sort();
};

/**
 * Record, for each of the site's widgets, its SFC's path, the layers of the site's other widgets which it names, and
 * whether it may be inserted into content as a widget of its own
 * @param {Object} fluid - Infusion, which has loaded the site's widgets
 * @return {Object<String, Object>} `{path, inherited, uses, topLevel}` for each widget's layer - `path` in the
 * repository, `inherited` if a base of the site holds it rather than the site, `uses` the layers it names, and
 * `topLevel` if its layer reaches fluid.topLevelWidget, so that an editing client offers it for insertion, rather than
 * a layer from which such widgets are made, e.g. one of their data or their rendering
 */
wend.trace.widgetUses = function (fluid) {
    const widgets = wend.trace.widgetFiles();
    const layers = widgets.map(widget => widget.layer);
    return Object.fromEntries(widgets.map(widget => {
        const text = fs.readFileSync(wendSite.resolve("static/" + wend.trace.widgetDir + "/" + widget.file), "utf8");
        const file = "static/" + wend.trace.widgetDir + "/" + widget.file;
        return [widget.layer, {
            path: file,
            // A widget a base of the site holds is not the site's own to delete
            inherited: !!wendSite.inheritedFrom(file),
            uses: layers.filter(layer => layer !== widget.layer && text.includes("\"" + layer + "\"")),
            topLevel: fluid.ptf.layerAncestors(widget.layer).has("fluid.topLevelWidget")
        }];
    }));
};

/**
 * List the SFCs of widgets the site holds in static/sfc - its own, and its bases'
 * @return {Object[]} `{file, layer}` for each, `file` relative to static/sfc
 */
wend.trace.widgetFiles = function () {
    // The site's complement, its bases' widgets included
    return wendSite.list("static/" + wend.trace.widgetDir).filter(file => file.endsWith(".vue"))
        .map(file => ({file, layer: wend.trace.layerOfFile(file)}));
};

/**
 * Publish what an editing client needs to migrate a page's blocks in place into live components - Infusion's own
 * browser files, as its FluidBoot.js would load them, published with the files content refers to by `publishInfusion`,
 * and the Single File Components of each of the site's modules - see plan item 13, and site.js
 * @param {String} siteDir - The directory holding the site
 * @param {String} outDir - The publish directory
 * @param {String} infusionDir - The directory of the Infusion which built the site
 * @param {Object} bootRecord - Infusion's record of how a page boots it, `fluid.bootRecord` - its `bootPath`, the path
 * of FluidBoot.js, and `files`, the files FluidBoot.js loads, in order, all relative to `infusionDir`
 * @param {String} componentsDir - The directory of Infusion's components, @fluid-project/fluid-components, which built
 * the site
 * @return {Object} The record of the published material, relative to the root of the site - `framework`, the root of
 * Infusion and its files; `modules`, the root and files of each module's SFCs, by module id, Infusion's components
 * among them as `fluid-components`; `siteImports`, the SFCs the
 * host document imports, `{module, file}` each; `widgetImports`, the SFCs of widgets in static/sfc; `pageBoot`,
 * the script booting a page's tree; and `editorLayers`, the entry points of editing a page in place, as an import map
 */
wend.trace.publishMigration = function (siteDir, outDir, infusionDir, bootRecord, componentsDir) {
    // Each module's SFCs, and the files beside them to which they refer, e.g. a shortcode's widget library - with the
    // site's forks in place of the module's own files, so that a page imports what the site renders with
    const modules = Object.fromEntries(Object.entries(wendSite.modules).map(([id, dir]) => {
        const files = ["sfc", "adapt"].filter(sub => fs.existsSync(path.join(dir, sub)))
            .flatMap(sub => siteModel.listFiles(path.join(dir, sub)).map(file => [sub, ...file.split(path.sep)].join("/")))
            .filter(file => /\.(vue|js|css)$/.test(file)).concat(id === "wend" ? [wend.trace.pageBootFile] : []).sort();
        const root = wend.trace.publishModule(dir, files, outDir, "wend-" + id, file => wendSite.effectiveFile(id, file));
        return [id, {root, files}];
    }));
    // Infusion's components, and the files of Infusion itself which they or the site rely on - the entry points of
    // editing, which an editing client demands, and whatever content and the site's SFCs refer to, with all that each
    // declares it relies on. The components are declared to a page as a module, so that an editing client finds them as
    // `fluid-components` among the page's modules
    const editorEntries = wend.trace.editorEntries(componentsDir);
    const closure = wend.trace.dependencyClosure([
        ...Object.values(editorEntries).map(file => ({module: "fluid-components", file})),
        ...wend.trace.componentReferences().map(file => ({module: "fluid-components", file})),
        ...wend.trace.infusionReferences().map(file => ({module: "infusion-6", file}))
    ], {"infusion-6": infusionDir, "fluid-components": componentsDir});
    const componentFiles = closure["fluid-components"];
    modules["fluid-components"] = {root: wend.trace.publishInfusion(outDir, componentsDir, componentFiles, wend.trace.componentsDir), files: componentFiles};
    const infusionFiles = bootRecord.files;
    // The SFCs the site's host document imports - all those a page's whole component tree may use - by module
    const siteImports = [...fs.readFileSync(wendSite.host, "utf8").matchAll(/<fluid-import src="%([\w-]+)\/([^"]+)"/g)]
        .map(match => ({module: match[1], file: match[2]}));
    return {
        siteImports,
        modules,
        // The SFCs of widgets in static/sfc, which are published with the site's static files - see widgetDir
        widgetImports: wend.trace.widgetFiles(siteDir).map(widget => widget.file),
        // The same copy as content refers to, and pages booting Infusion load, so that a page which has booted it, e.g.
        // for a live island, is recognised as running this Infusion - see bridge.js in the "Edit in Infusion" extension
        framework: {root: wend.trace.publishInfusion(outDir, infusionDir,
            [...new Set([bootRecord.bootPath, ...infusionFiles, ...closure["infusion-6"]])].sort()),
        files: infusionFiles, bootPath: bootRecord.bootPath},
        // The script booting a page's whole component tree, published with wend's SFCs - see pageBoot.js
        pageBoot: modules.wend.root + wend.trace.pageBootFile,
        // The entry points of editing a page in place, as an import map, by `%fluid-components/...` - see editorEntriesFile
        editorLayers: Object.fromEntries(Object.entries(editorEntries).map(([layer, file]) => [layer, "%fluid-components/" + file]))
    };
};

/**
 * Resolve the sources of the framing of every page which the site's editing configuration names. One is either a file
 * of the site's own, named by its `path`, e.g. wend.json, or a file of one of its modules, named by `module` and `file`,
 * e.g. the theme's footer - which the site edits by forking it: its path is that of the site's fork (see
 * `wendSite.overridePath`), whose first edit creates it from the module's file, and which thereafter stands in its place
 * @param {Object} editing - The site's editing configuration, e.g. wend/editing.json
 * @return {Object[]} `{path, kind, layer, label, module, file, forked, effective}` for each - `effective` the absolute
 * path of the file in effect, the fork if it exists
 */
wend.trace.framingSources = function (editing) {
    return (editing.framing || []).map(framing => {
        const forkable = !!framing.module;
        const filePath = forkable ? wendSite.overridePath(framing.module, framing.file) : framing.path;
        return {...framing, path: filePath, kind: framing.kind || "sfc",
            forked: forkable ? fs.existsSync(path.join(wendSite.siteDir, filePath)) : true,
            effective: forkable ? wendSite.effectiveFile(framing.module, framing.file) : path.join(wendSite.siteDir, framing.path)};
    });
};

/**
 * Hash the sources of the framing, keyed by their paths - a forkable one not yet forked by the hash of the module's
 * file, which an edit forks from - see `framingSources`
 * @param {Object} editing - The site's editing configuration
 * @return {Object<String, String>} The hashes, by path
 */
wend.trace.framingHashes = function (editing) {
    return Object.fromEntries(wend.trace.framingSources(editing).filter(framing => fs.existsSync(framing.effective))
        .map(framing => [framing.path, siteModel.hashText(fs.readFileSync(framing.effective, "utf8"))]));
};

// The service worker by which an editing client shows the files of edits held in the browser as if published, at the
// root of the site - see previewWorker.js
wend.trace.previewWorkerFile = "wend-preview-sw.js";

/**
 * Publish the service worker by which an editing client shows held files as if published, at the root of the site,
 * which is the widest scope it may have - written only if changed
 * @param {String} outDir - The publish directory
 */
wend.trace.publishPreviewWorker = function (outDir) {
    const target = path.join(outDir, wend.trace.previewWorkerFile);
    const text = fs.readFileSync(path.join(__dirname, "previewWorker.js"), "utf8");
    if (!fs.existsSync(target) || fs.readFileSync(target, "utf8") !== text) {
        fs.writeFileSync(target, text);
    }
};

/**
 * Describe where a source inherited from one of the site's bases may be read, for an editing client to base its edit on
 * @param {String} sourcePath - The source's path in the site's repository
 * @return {Object} `{inherited: {repo, sha, path}}` for a source inherited from a base held as a git repository, or else
 * nothing
 */
wend.trace.inheritedSource = function (sourcePath) {
    const from = wendSite.inheritedFrom(sourcePath);
    return from && from.repo ? {inherited: {repo: from.repo, sha: from.sha, path: from.path}} : {};
};

/**
 * Make the provenance record of a page - what an editing client needs to find the source of the page and of its
 * blocks, and the trace by which to tell when an edit of them has been published
 * @param {Object} page - The page's record, as made by siteModel
 * @param {Object} editing - The site's editing configuration, e.g. wend/editing.json - its `repo` and `branch`
 * @param {Object<String, String>} sources - The hash of each content file, and of each source of framing
 * @param {String[]} rendererScripts - The scripts of the markdown pipeline, relative to the root of the site, as
 * returned by `publishRenderer`
 * @param {Object} migration - The material for migrating the page in place, as returned by `publishMigration`
 * @return {Object} The provenance record. Every page has one, naming how its whole component tree is booted over it; one
 * with a source of its own to edit also names the source and the blocks rendered from it
 */
wend.trace.provenanceRecord = function (page, editing, sources, rendererScripts, migration) {
    // The trace is at the root of the site - its URL relative to the page's own directory
    const depth = page.outputPath.split("/").filter(segment => segment).length - 1;
    const toRoot = depth === 0 ? "./" : "../".repeat(depth);
    const togo = {
        version: 1,
        repo: editing.repo,
        branch: editing.branch,
        trace: toRoot + wend.trace.traceFile,
        // The service worker by which a client shows files held in the browser as if published - see previewWorker.js
        previewWorker: toRoot + wend.trace.previewWorkerFile,
        page: page.relPermalink,
        // How a client boots the page's whole component tree over it - from the slice of the model it alone needs,
        // beside it, with the SFCs of the whole site
        model: path.basename(wend.trace.pageModelPath(page.outputPath)),
        migration: {
            framework: {root: toRoot + migration.framework.root, files: migration.framework.files},
            modules: {...Object.fromEntries(Object.entries(migration.modules).map(([id, module]) => [id, toRoot + module.root])),
                wendWidgets: toRoot + wend.trace.widgetDir + "/"},
            siteImports: [...migration.siteImports.map(({module, file}) => "%" + module + "/" + file), ...migration.widgetImports.map(file => "%wendWidgets/" + file)],
            pageBoot: toRoot + migration.pageBoot,
            // The layer of the root of the page's tree - see `root` in wend.site.json
            root: wendSite.root,
            // The entry points of editing the page in place - for each layer an editing client demands, the file defining
            // it, as `%fluid-components/...`. Each declares whatever else it relies on - see dependencyClosure
            editorLayers: migration.editorLayers
        },
        // The sources of the framing of every page - e.g. its footer, rendered by an SFC - which a client may edit from
        // any page, an edit of one showing on every page holding it. Each is of a `kind`: "sfc", naming the layer its
        // SFC defines, by which the client applies an edit to the page's live tree, or "patch", the site's
        // configuration, wend.json, whose members the client sets on the root of the tree
        // A source forked from a module's file, not yet forked, names where its text is published - its `origin` - from
        // which a client reads the text it forks
        framing: wend.trace.framingSources(editing).filter(framing => sources[framing.path]).map(framing => ({
            path: framing.path, kind: framing.kind, layer: framing.layer, label: framing.label, hash: sources[framing.path],
            ...framing.forked ? {} : {origin: toRoot + migration.modules[framing.module].root + framing.file}
        }))
    };
    // How the client renders a source as the build does: load these scripts, in order, into the page, and call
    // wendMarkdown.renderSource(wendMarkdown.make(wendMarkdown.browserLibs(window)), text). Every page names them, since
    // every page may list, or render at its shadow URL, a post held in the browser, whose record the client makes as
    // the build would, with wendPages and the YAML parser whose ES module entry point is `yaml` - see pages.js
    togo.renderers = {
        markdown: {scripts: rendererScripts.map(script => toRoot + script), global: "wendMarkdown"},
        pages: {global: "wendPages", yaml: toRoot + wend.trace.rendererDir + "/" + wend.trace.yamlBuild().name + "/index.js"}
    };
    // The blocks of a page rendered from a source of its own, as it is rendered - by a component bearing wend.content,
    // over which a client may boot one - so that they may be edited in place
    const blocksOf = sourcePath => [{selector: "[data-fluid-block=\"markdown\"]", kind: "markdown", ...sourcePath ? {key: sourcePath + "#body"} : {},
        layers: ["wend.content"]}];
    // What may be put into the blocks of a page's source, and where it is written: the widgets which may be inserted -
    // the layers of static/sfc reaching fluid.topLevelWidget - and where the SFCs of further ones, e.g. pasted as PTF,
    // are written, and where images dropped into them are written, e.g. those a widget dropped as a ZIP file brings
    const insertable = {
        widgets: {
            dir: "static/" + wend.trace.widgetDir,
            layers: (migration.widgets || []).map(widget => ({layer: widget.layer, src: toRoot + wend.trace.widgetDir + "/" + widget.file}))
        },
        images: {
            dir: "static/" + wend.trace.imageDir
        }
    };
    // A list of a section's posts names the directory of their sources, into which a client writes a new post, the
    // elements listing them, at whose head it offers to, and the blocks of a post as it renders one, held in the browser,
    // at its shadow URL, so that the post may be edited in place there - see pages.js
    if (page.kind === "section") {
        // Its further pages, e.g. /post/page/2/, list the same section
        togo.section = {contentDir: "content/" + page.relPermalink.split("/")[1], itemSelector: "article.post-preview", blocks: blocksOf(null)};
        Object.assign(togo, insertable);
    }
    // A page with a source of its own has blocks which can be edited
    if (page.sourcePath) {
        Object.assign(togo, {
            source: {path: page.sourcePath, hash: sources[page.sourcePath],
                // A source inherited from a base held as a git repository names the commit it is read from - its first
                // commit to the site's own repository makes the site's own copy of it
                ...wend.trace.inheritedSource(page.sourcePath)},
            // Each block names the layers of the component which renders it, so that a client may boot one over it
            blocks: blocksOf(page.sourcePath)
        }, insertable);
    }
    return togo;
};

/**
 * Determine whether a page holds an island which must run in the browser, e.g. a shortcode whose widget is booted by
 * its component, so that the page must boot Infusion - see `insertBoot`
 * @param {Object} page - The page's record, as made by siteModel
 * @param {String[]} bootLayers - The layers of such islands, from the site's editing configuration
 * @return {Boolean} `true` if the page's content holds an island bearing one of them
 */
wend.trace.needsBoot = function (page, bootLayers) {
    return bootLayers.some(layer => (page.content || "").includes(`fluid-layers="${layer}"`));
};

/**
 * Make a page boot Infusion in the browser, from the copy the site publishes, and boot its whole component tree over
 * it from its slice of the model, with pageBoot.js - so that its islands, e.g. a shortcode whose widget is booted by
 * its component, are live, as children of the components rendering its blocks. Appended to the body, since
 * a <fluid-module> or <fluid-import> in the head would close it as a browser parses the page:
 * the module of the site's SFCs, the imports of all of them, FluidBoot.js, which declares Infusion's module at the
 * directory holding it and loads Infusion's files as the page is parsed, and pageBoot.js
 * @param {Document} dokkument - The rendered document
 * @param {Object} page - The page's record, as made by siteModel
 * @param {Object} migration - The published material, as returned by `publishMigration`
 */
wend.trace.insertBoot = function (dokkument, page, migration) {
    const depth = page.outputPath.split("/").filter(segment => segment).length - 1;
    const toRoot = depth === 0 ? "./" : "../".repeat(depth);
    const append = (tag, attrs) => {
        const element = dokkument.createElement(tag);
        Object.entries(attrs).forEach(([name, value]) => element.setAttribute(name, value));
        dokkument.body.appendChild(element);
    };
    // The page's own component tree renders the whole of it, so Infusion boots none of its elements alone
    dokkument.documentElement.setAttribute("fluid-page-boot", "");
    Object.entries(migration.modules).forEach(([id, module]) => append("fluid-module", {id, src: toRoot + module.root}));
    migration.siteImports.forEach(({module, file}) => append("fluid-import", {src: "%" + module + "/" + file}));
    if (migration.widgetImports.length > 0) {
        append("fluid-module", {id: "wendWidgets", src: toRoot + wend.trace.widgetDir + "/"});
        migration.widgetImports.forEach(file => append("fluid-import", {src: "%wendWidgets/" + file}));
    }
    append("script", {src: toRoot + migration.framework.root + migration.framework.bootPath, "fluid-hydrated": "%infusion-6"});
    append("script", {src: toRoot + migration.pageBoot, "fluid-hydrated": "%wend", "data-fluid-boot-page": ""});
};

/**
 * Write a page's provenance record into its document's head, as an inert script element
 * @param {Document} dokkument - The rendered document
 * @param {Object} record - The provenance record, as made by `provenanceRecord`
 */
wend.trace.insertProvenance = function (dokkument, record) {
    const script = dokkument.createElement("script");
    script.setAttribute("type", wend.trace.provenanceType);
    script.setAttribute("id", "fluid-provenance");
    // Material of the build rather than of the page's templates, as is the script booting Infusion - so that the
    // page's component tree, booted over the page, leaves it alone - see fluid.classifyScriptNode
    script.setAttribute("fluid-hydrated", "provenance");
    // Escape "<" so that no content of the record can close the script element. Written one member to a line, and on
    // lines of its own, so that a change to the record, e.g. on a release of wend, is a change of the lines it touches
    // rather than of the whole of the page's head, which is otherwise one line. Only the script's text holds the line
    // breaks, which its readers parse as JSON, so that the head gains no whitespace of its own
    script.textContent = "\n" + JSON.stringify(record, null, 1).replace(/</g, "\\u003c") + "\n";
    dokkument.head.appendChild(script);
};

module.exports = wend.trace;
