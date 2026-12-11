"use strict";

// Brings the projects which depend on this repository's released packages up to the versions of this checkout - for
// each, in turn:
//  1. Fetches, and fast-forwards its branch to its upstream
//  2. Points its package.json at the released tarballs of Infusion, its components, wend and wend-theme-beautiful - see useRelease.js,
//     which first checks that each is released
//  3. Runs `npm install`, recording the tarballs in its lockfile
//  4. Commits package.json and package-lock.json alone - any other change in its working tree is left as it is - and
//     pushes
// A project whose package.json or package-lock.json already holds changes of its own is refused, since they would be
// committed with the update. A project already up to date is left alone. The first failure stops the run.
//
// Run with: node scripts/updatePeers.js [--dry-run] [project directory ...]
// By default the projects are the siblings of this checkout named in `defaultPeers`. With --dry-run, each is updated
// and installed, but neither committed nor pushed.

const fs = require("fs");
const path = require("path");
const {execFileSync} = require("child_process");
const releaseAssets = require("./releaseAssets.js");

const npm = process.platform === "win32" ? "npm.cmd" : "npm";

// The projects depending on the released packages, beside this checkout
const defaultPeers = ["ponder", "edit-in-infusion-review", "wend-site-template"];

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const named = args.filter(arg => !arg.startsWith("--"));
const peers = named.length > 0 ? named.map(dir => path.resolve(dir)) : defaultPeers.map(name => path.resolve(releaseAssets.root, "..", name));

// The files an update writes, and commits
const packageFiles = ["package.json", "package-lock.json"];

/**
 * Run a command in a directory, its output shown as it runs
 * @param {String} dir - The directory
 * @param {String} command - The command
 * @param {String[]} commandArgs - Its arguments
 */
const run = function (dir, command, commandArgs) {
    console.log("  $ " + command + " " + commandArgs.join(" "));
    execFileSync(command, commandArgs, {cwd: dir, stdio: "inherit"});
};

/**
 * Run a command in a directory, returning its output
 * @param {String} dir - The directory
 * @param {String} command - The command
 * @param {String[]} commandArgs - Its arguments
 * @return {String} Its output, trimmed
 */
const read = (dir, command, commandArgs) => execFileSync(command, commandArgs, {cwd: dir, encoding: "utf8"}).trim();

/**
 * Describe the versions a commit updates to - each of this repository's packages whose URL the update changed
 * @param {Object} before - The project's package.json before the update
 * @param {Object} after - The project's package.json after it
 * @return {String} The commit's message, e.g. "Update to Infusion 6.7.22 and wend 1.4.8"
 */
const commitMessage = function (before, after) {
    const labels = {"infusion-6": "Infusion", "@fluid-project/wend": "wend", "@fluid-project/wend-theme-beautiful": "wend-theme-beautiful",
        "@fluid-project/fluid-components": "fluid-components"};
    const updated = releaseAssets.packageDirs().map(releaseAssets.describe).filter(release =>
        ["dependencies", "devDependencies"].some(field => after[field] && after[field][release.name] !== undefined &&
            (before[field] || {})[release.name] !== after[field][release.name]))
        .map(release => (labels[release.name] || release.name) + " " + release.version);
    const list = updated.length > 1 ? updated.slice(0, -1).join(", ") + " and " + updated[updated.length - 1] : updated.join("");
    return "Update to " + list;
};

/**
 * Update one project, as described at the head of this file
 * @param {String} dir - The project's directory
 */
const updatePeer = function (dir) {
    console.log("\n== " + dir);
    if (!fs.existsSync(path.join(dir, "package.json"))) {
        throw new Error(dir + " holds no package.json");
    }
    const dirty = read(dir, "git", ["status", "--porcelain", "--", ...packageFiles]);
    if (dirty !== "") {
        throw new Error(dir + " already holds changes to " + packageFiles.join(" or ") + ", which would be committed with the update:\n" + dirty);
    }
    run(dir, "git", ["fetch"]);
    run(dir, "git", ["pull", "--ff-only"]);
    const packagePath = path.join(dir, "package.json");
    const before = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    run(dir, process.execPath, [path.join(__dirname, "useRelease.js"), dir]);
    const after = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    if (JSON.stringify(before) === JSON.stringify(after)) {
        console.log("  Up to date - nothing to commit");
    } else {
        run(dir, npm, ["install"]);
        const message = commitMessage(before, after);
        if (dryRun) {
            console.log("  Dry run - would commit and push: " + message);
        } else {
            run(dir, "git", ["commit", "-m", message, "--", ...packageFiles]);
            run(dir, "git", ["push"]);
        }
    }
};

const releases = releaseAssets.packageDirs().map(releaseAssets.describe);
console.log("Updating to " + releases.map(release => release.name + " " + release.version).join(", ") + (dryRun ? " (dry run)" : ""));
try {
    peers.forEach(updatePeer);
} catch (error) {
    console.error("\n" + (error.message || error));
    process.exitCode = 1;
}
