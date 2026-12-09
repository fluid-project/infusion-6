// Bundles the browser build of yaml, the version wend depends on, into one ES module, lib/yaml-<version>/index.js - which
// a site's build publishes for a client to parse front matter in the browser, e.g. the "Edit in Infusion" extension
// rendering a post held in the browser (see wend.trace.yamlBuild). yaml's own browser build is a tree of some 70 modules,
// which a browser fetches a level of imports at a time. Run with `npm run bundle-yaml` in this package, from a checkout
// of Infusion, whose root node_modules holds esbuild, and commit what it writes whenever wend's yaml is updated.

import fs from "fs";
import path from "path";
import {createRequire} from "module";
import {fileURLToPath} from "url";
import esbuild from "esbuild";

const dir = path.dirname(fileURLToPath(import.meta.url));
const wendDir = path.join(dir, "..");
const version = JSON.parse(fs.readFileSync(path.join(wendDir, "package.json"), "utf8")).dependencies.yaml;
const require = createRequire(path.join(wendDir, "package.json"));
const yamlDir = path.dirname(require.resolve("yaml/package.json"));
const installed = JSON.parse(fs.readFileSync(path.join(yamlDir, "package.json"), "utf8")).version;
if (installed !== version) {
    console.error(`wend depends on yaml ${version}, but ${installed} is installed - run npm install first`);
    process.exit(1);
}
const outDir = path.join(wendDir, "lib", "yaml-" + version);
// Bundles of other versions are removed, as wend no longer publishes them
fs.mkdirSync(path.join(wendDir, "lib"), {recursive: true});
fs.readdirSync(path.join(wendDir, "lib")).filter(name => /^yaml-/.test(name) && name !== "yaml-" + version)
    .forEach(name => fs.rmSync(path.join(wendDir, "lib", name), {recursive: true}));

esbuild.build({
    entryPoints: [path.join(yamlDir, "browser", "dist", "index.js")],
    bundle: true,
    format: "esm",
    minify: true,
    legalComments: "inline",
    target: "es2020",
    outfile: path.join(outDir, "index.js")
}).then(() => console.log(`Wrote lib/yaml-${version}/index.js`), error => {
    console.error(error);
    process.exitCode = 1;
});
