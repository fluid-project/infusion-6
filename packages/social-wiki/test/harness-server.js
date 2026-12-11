"use strict";

// The server of the tests of social-wiki's pages - serves, from one origin:
//  - the root of this checkout of Infusion 6 at /, so that the harness page and Infusion's own files are reached, and
//  - the built distribution of the socialwiki checkout beside it, at /socialwiki/, so that the page loads social.wiki's
//    kernel, init-test.js, whose Graffiti is GraffitiLocal, held in the browser - no guard, no network.
// Every response allows any origin, since a social.wiki document runs in a sandboxed frame whose origin is opaque - its
// fetches, e.g. of an SFC or a module map by Infusion, are sent with `Origin: null`.
// A test may also serve a document's text from memory - see harness.serveText.
// Usage: node packages/social-wiki/test/harness-server.js [port] - serves until killed. Writes nothing.

const fs = require("fs"),
    http = require("http"),
    path = require("path");

const harness = {};

harness.infusionRoot = path.resolve(__dirname, "../../..");
harness.socialwikiDist = path.resolve(harness.infusionRoot, "../socialwiki/dist");

// Documents served from memory rather than from a file, by path - e.g. a page's text as it rebuilds itself, which a test
// opens - see harness.serveText
// The harness, as a host on this machine, names no checkouts in place of the modules a page loads - see
// fluidBoot.hostOverridesUrl. A test may serve a file of its own in place of this one
harness.texts = new Map([["/moduleOverrides.json5", "[]"]]);

/**
 * Serve a document's text from memory, at a path
 * @param {String} pathname - The path, e.g. "/packages/social-wiki/pages/mypage-rebuilt.html"
 * @param {String} text - The document's text
 */
harness.serveText = function (pathname, text) {
    harness.texts.set(pathname, text);
};

harness.mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".vue": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".map": "application/json; charset=utf-8"
};

/**
 * Find the file a request names, beneath the root which serves its path
 * @param {String} pathname - The decoded path of the request
 * @return {String|null} The file's path, or null if it lies outside the root serving it
 */
harness.resolve = function (pathname) {
    const prefix = "/socialwiki/";
    const [root, rest] = pathname.startsWith(prefix) ? [harness.socialwikiDist, pathname.substring(prefix.length)] :
        [harness.infusionRoot, pathname];
    const requested = path.join(root, rest);
    const filePath = requested.endsWith(path.sep) ? path.join(requested, "index.html") : requested;
    return filePath.startsWith(root) ? filePath : null;
};

/**
 * Start the server
 * @param {Number} port - The port to listen on, or 0 for any free port
 * @return {Promise<http.Server>} The server, once it is listening
 */
harness.start = function (port) {
    const server = http.createServer((req, res) => {
        let filePath = null, pathname = null;
        try {
            pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
            filePath = harness.resolve(pathname);
        } catch (error) {
            filePath = null;
        }
        const headers = {"Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache"};
        if (harness.texts.has(pathname)) {
            res.writeHead(200, {...headers, "Content-Type": harness.mimeTypes[".html"]});
            res.end(req.method === "HEAD" ? undefined : harness.texts.get(pathname));
        } else if (filePath) {
            // Follows the symbolic links which socialwiki's `build.mts --link` makes of its dist
            fs.readFile(filePath, (err, data) => {
                if (err) {
                    res.writeHead(404, headers);
                    res.end();
                } else {
                    const type = harness.mimeTypes[path.extname(filePath)] || "application/octet-stream";
                    res.writeHead(200, {...headers, "Content-Type": type});
                    res.end(req.method === "HEAD" ? undefined : data);
                }
            });
        } else {
            res.writeHead(403, headers);
            res.end();
        }
    });
    return new Promise(resolve => server.listen(port, "127.0.0.1", () => resolve(server)));
};

module.exports = harness;

if (require.main === module) {
    const port = +(process.argv[2] || 5180);
    harness.start(port).then(server => console.log(`Serving Infusion and social.wiki at http://127.0.0.1:${server.address().port}/`));
}
