"use strict";

// Lints this repository's Markdown with fluid-lint's markdownLint.js - for now, for lines longer than 120 characters,
// but for those of code blocks and tables. Each problem is printed as file:line:column, and the run fails if there are
// any. Scratch material, beneath a-scratch/, and copies built or vendored are left out.
//
// Run with: node scripts/lintMarkdown.js - or as the last step of npm run lint

const fs = require("fs");
const path = require("path");
const glob = require("glob");

const root = path.resolve(__dirname, "..");

const ignore = ["**/node_modules/**", "a-scratch/**", "dist/**", "docs/**", "src/lib/**", "**/build/**"];

/**
 * Lint each Markdown file of the repository, printing its problems
 * @return {Promise<Number>} The number of problems found
 */
const lintAll = async function () {
    const {lintMarkdown} = await import("../packages/fluid-lint/src/markdownLint.js");
    const files = glob.sync("**/*.md", {cwd: root, ignore, nodir: true, dot: true}).sort();
    let count = 0;
    files.forEach(file => {
        const diagnostics = lintMarkdown(fs.readFileSync(path.join(root, file), "utf8"));
        diagnostics.forEach(diagnostic => {
            console.log(file + ":" + diagnostic.line + ":" + (diagnostic.from - diagnostic.lineStart + 1) + " " +
                diagnostic.message);
        });
        count += diagnostics.length;
    });
    console.log(files.length + " Markdown files linted, " + count + " problem" + (count === 1 ? "" : "s"));
    return count;
};

lintAll().then(count => {
    process.exitCode = count ? 1 : 0;
}, error => {
    console.error(error);
    process.exitCode = 1;
});
