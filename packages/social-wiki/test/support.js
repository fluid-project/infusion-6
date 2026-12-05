"use strict";

// Support for the tests of social-wiki's pages, driven in the captive Chromium which puppeteer supplies, served by
// harness-server.js - checks reported in the manner of TAP, and finding the frame in which the kernel runs a page.
// Writes nothing.

const path = require("path");

const infusionRoot = path.resolve(__dirname, "../../..");
// Puppeteer is that installed with Infusion, which keeps its captive browser within the checkout
process.env.PUPPETEER_CACHE_DIR = process.env.PUPPETEER_CACHE_DIR ?? require(path.join(infusionRoot, ".puppeteerrc.cjs")).cacheDirectory;

const support = {
    // The local actor whose handle is "owner", as GraffitiLocal names actors
    owner: "did:local:b3duZXI",
    failures: 0
};

/**
 * Record the outcome of a check
 * @param {Boolean} ok - Whether the check passed
 * @param {String} message - What was checked
 * @param {Any} [actual] - What was found, reported on failure
 */
support.check = function (ok, message, actual) {
    if (ok) {
        console.log(`ok - ${message}`);
    } else {
        support.failures++;
        console.log(`not ok - ${message}${actual === undefined ? "" : ": found " + JSON.stringify(actual)}`);
    }
};

/**
 * Poll a function until it returns a truthy value or time runs out
 * @param {Function} func - The function, which may be async
 * @param {Number} timeout - The time allowed, in ms
 * @return {Promise<Any>} Its last value
 */
support.waitFor = async function (func, timeout) {
    const deadline = Date.now() + timeout;
    let value = await func();
    while (!value && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 100));
        value = await func();
    }
    return value;
};

/**
 * Find the frame running the page - the one in which its Graffiti adapter has made a Graffiti instance
 * @param {Object} page - The puppeteer page
 * @return {Promise<Object|null>} The frame, or null
 */
support.findContentFrame = async function (page) {
    let togo = null;
    for (const frame of page.frames()) {
        const isContent = await frame.evaluate(() => !!window.sw?.graffiti?.instances?.length).catch(() => false);
        if (isContent) {
            togo = frame;
        }
    }
    return togo;
};

module.exports = support;
