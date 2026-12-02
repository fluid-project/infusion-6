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

const fs = require("fs"),
    path = require("path"),
    vm = require("vm"),
    nodeFetch = require("./node-fetch-wrapper.js");

const moduleBaseDir = path.resolve(__dirname, "../../../");


/**
 * Joins two path segments using a forward slash.
 *
 * Ensures that there is exactly one slash between segments.
 *
 * @param {String} a - The first path segment.
 * @param {String} b - The second path segment.
 * @return {String} The combined path.
 */
function buildPath(a, b) {
    return a.replace(/\/+$/, "") + "/" + b.replace(/^\/+/, "");
}

// Report of experiments performed with node.js globals done on 1/9/14 - what we might like to write at this point is
// fluid: {global: GLOBAL}; - this "nearly" works but unfortunately the process of transporting the "pan-global" object
// across the sandbox initialization boundary ends up shredding it. We end up with a situation where in this file,
// fluid.global.fluid === fluid - but from within Fluid.js, fluid.global.fluid === undefined. node.js docs on sandboxing
// do report that the results can be fragile and version unstable. However, we need to continue with sandboxing because of
// the delicate expectations, for example, on visible globals caused by QUnit's sniffing code.
// Experiment performed with node.js 0.8.6 on Windows.
// We achieve a lot of what we might want via "global.fluid = fluid" below. However, other top-level names constructed
// via fluid.registerNamespace will not be exported up to the pan-global.

/**
 * The timers scheduled by code running in the context which are still to fire, each with the stack of its scheduling.
 * A timer left pending, e.g. one polling for a library which only a browser loads, would otherwise hold node open for
 * ever once a build has finished - see fluid.pendingHostTimers and fluid.clearHostTimers
 * @type {Map<Object, {kind: String, scheduled: Error}>}
 */
const hostTimers = new Map();

/**
 * Wrap one of node's functions scheduling a timer so that the timer is recorded until it fires or is cleared
 * @param {Function} schedule - setTimeout or setInterval
 * @param {String} kind - "timeout" or "interval"
 * @return {Function} The wrapped function
 */
const trackTimer = function (schedule, kind) {
    return function (callback, ...rest) {
        const scheduled = new Error("Timer scheduled");
        let handle = null;
        const wrapped = typeof callback === "function" && kind === "timeout" ? function (...args) {
            hostTimers.delete(handle);
            return callback.apply(this, args);
        } : callback;
        handle = schedule(wrapped, ...rest);
        hostTimers.set(handle, {kind, scheduled});
        return handle;
    };
};

/**
 * Wrap one of node's functions clearing a timer so that the timer is no longer recorded
 * @param {Function} clear - clearTimeout or clearInterval
 * @return {Function} The wrapped function
 */
const untrackTimer = function (clear) {
    return function (handle) {
        hostTimers.delete(handle);
        return clear(handle);
    };
};

const context = vm.createContext({
    console: console,
    setTimeout: trackTimer(setTimeout, "timeout"),
    clearTimeout: untrackTimer(clearTimeout),
    setInterval: trackTimer(setInterval, "interval"),
    clearInterval: untrackTimer(clearInterval),
    queueMicrotask: queueMicrotask,
    __dirname: __dirname,
    path: path,
    process: process, // Enable straightforward ContextAwareness check
    require: require,
    URL: URL,
    // Inline placeholder material is fetched through a Blob URL - see fluid.resolveUrl
    Blob: Blob,
    atob: atob,
    // As in a browser, a relative URL is resolved against the document - here the document most recently booted, see
    // fluid.loadAndBootDocument in server-support.js
    fetch: (url, options) => nodeFetch(context.fluid.resolveServerFetchUrl(url), options),
    // Node runs no script in a document's markup, nor any payload for the browser alone - see fluid.hostRunsMarkupScripts
    fluidHost: {runsMarkupScripts: false, evaluatesClientScripts: false}
});

context.window = context;

/* Load a standard, non-require-aware Fluid framework file into the Fluid context, given a filename
 * relative to this directory (src/module) **/
const loadInContext = function (fullPath) {
    const data = fs.readFileSync(fullPath);
    vm.runInContext(data, context, fullPath);
};

const loadImportsFromPackage = function (path) {
    const modulePath = buildPath(moduleBaseDir, path);
    const pkgPath = modulePath + "package.json";
    const pkg = require(pkgPath);
    const imports = pkg.infusion.imports;
    const ourImports = imports.server || imports;
    ourImports.forEach(include => {
        const fullPath = buildPath(modulePath, include);
        loadInContext(fullPath);
    });
};

loadImportsFromPackage("/");

const fluid = context.fluid;
fluid.V8Context = context;

fluid.loadInContext = loadInContext;
fluid.loadImportsFromPackage = loadImportsFromPackage;

fluid.testingSupportLoaded = false;

/**
 * Set up testing environment with QUnit in node.
 */
fluid.loadTestingSupport = function () {
    // Guard against multiple inclusion of QUnit - FLUID-6188
    if (!fluid.testingSupportLoaded) {
        loadImportsFromPackage("tests/");
        fluid.testingSupportLoaded = true;
    }
};


fluid.module.register("infusion-6", moduleBaseDir);

// Export the fluid object into the pan-module node.js global object
global.fluid = fluid;

require("./server-support.js");

/**
 * The site in its scheduling of a timer - the first frame of its stack which is not the framework's own, or else the
 * first frame
 * @param {Error} scheduled - The error captured as the timer was scheduled
 * @return {String} The site, e.g. "energy.renderChartJs (.../static/sfc/energy-chartChartJs.vue:9:9)", or "" if unknown
 */
const timerSite = function (scheduled) {
    const frames = (scheduled.stack || "").split("\n").slice(1).map(line => line.trim().replace(/^at /, ""))
        .filter(frame => !frame.includes(__filename));
    const frameworkDir = path.join(moduleBaseDir, "src", "framework");
    return frames.find(frame => !frame.includes(frameworkDir) && !frame.includes("node:")) || frames[0] || "";
};

/**
 * The timers scheduled by code running in the context which have neither fired nor been cleared
 * @return {Object[]} `{kind, site}` for each, `kind` "timeout" or "interval", `site` where it was scheduled
 */
fluid.pendingHostTimers = function () {
    return [...hostTimers.values()].map(({kind, scheduled}) => ({kind, site: timerSite(scheduled)}));
};

/**
 * Clear every timer scheduled by code running in the context which has neither fired nor been cleared, e.g. once a
 * build has written its pages, so that none holds node open - a timer which reschedules itself, as one polling for a
 * library only a browser loads does, otherwise never lets node exit
 * @return {Object[]} The timers cleared, as by fluid.pendingHostTimers
 */
fluid.clearHostTimers = function () {
    const togo = fluid.pendingHostTimers();
    [...hostTimers.entries()].forEach(([handle, {kind}]) => {
        if (kind === "interval") {
            clearInterval(handle);
        } else {
            clearTimeout(handle);
        }
    });
    hostTimers.clear();
    return togo;
};

module.exports = fluid;
