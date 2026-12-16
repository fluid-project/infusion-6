/* eslint-env node */

"use strict";

// Lint the text of one SFC, read from stdin, with fluid-lint resolved from the project, writing its diagnostics to
// stdout as JSON - run by the plugin's FluidLintAnnotator as: node fluid-lint-runner.mjs <projectDir> <module>

import {createRequire} from "node:module";
import path from "node:path";
import {pathToFileURL} from "node:url";

/**
 * Read the whole of stdin
 * @return {Promise<String>} Its text
 */
const readStdin = async function () {
    const chunks = [];
    for await (const chunk of process.stdin) {
        chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString("utf8");
};

/**
 * Lint stdin's text as an SFC, and write the diagnostics
 * @param {String} projectDir - The directory from which the module is resolved, holding the project's fluid-ide.json
 * @param {String} moduleName - The module of fluid-lint, e.g. "@fluid-project/fluid-lint"
 */
const run = async function (projectDir, moduleName) {
    const require = createRequire(path.join(projectDir, "package.json"));
    const fluidLint = await import(pathToFileURL(require.resolve(moduleName)).href);
    const diagnostics = fluidLint.lint(await readStdin(), "vue");
    process.stdout.write(JSON.stringify(diagnostics.map(({from, to, severity, message}) => ({from, to, severity, message}))));
};

run(process.argv[2], process.argv[3]).catch(error => {
    process.stderr.write(String(error && error.stack || error));
    process.exitCode = 1;
});
