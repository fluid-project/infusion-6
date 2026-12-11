"use strict";

// Releases whatever of this repository is out of date:
//  - Each package whose release has no tag on origin is packed with `npm pack`, and its tarball attached to a GitHub
//    release of it, from which the sites depending on it install it by URL - see releaseAssets.js, and
//    scripts/useRelease.js, which points a site at the releases. The packages are Infusion itself, the root package,
//    and then each workspace named in the root's package.json, in the order listed there - so that wend precedes
//    wend-theme-beautiful, which depends on it. Private packages are skipped.
//  - With --npm, held in reserve for special cases, each package whose version is not yet in the npm registry is
//    published there instead, as releases were made before, its GitHub release then carrying no tarball.
//  - The extension "Edit in Infusion", if the version of its manifest.json has no tag on origin, is zipped - see
//    scripts/zipExtension.js.
// Each is then tagged at HEAD - Infusion by its bare version, e.g. "6.6.0", as its releases always have been, a
// workspace by name and version, e.g. "@fluid-project/wend@1.0.0", as lerna names them, and the extension as
// "edit-in-infusion@<version>" - the tag pushed to origin, and a GitHub release made of it. A workspace declaring
// `cdnTagged`, served by a CDN by path from this repository, e.g. social-wiki, is also tagged without its scope, e.g.
// "social-wiki-0.3.0", a tag pushed with no release of its own - see releaseAssets.cdnTagOf. The extension's release
// carries the zip as its asset edit-in-infusion.zip, and is marked the repository's latest, the others not - so that
// https://github.com/fluid-project/infusion-6/releases/latest/download/edit-in-infusion.zip is always the latest
// extension, and .../releases/download/edit-in-infusion@<version>/edit-in-infusion.zip a given one. Since a tag must
// name the commit that was released, the working tree must be clean unless tagging is skipped. A tag which exists
// already is reused if it names HEAD, so that both releases may be made of one commit - e.g. npm run release, then
// npm run npm-release - the second attaching its tarball to the GitHub release the first made, or making it should it
// be missing. A tag naming any other commit stops the release - pass --no-tag with --npm to publish to npm alone. A release's tarball is
// never replaced once attached, since the lockfiles of sites record its integrity - a fix is a fresh version.
//
// Run with: npm run release [-- options], or npm run npm-release [-- options] for --npm, where the options are
//    --dry-run     pack the tarballs alone, into dist/release - nothing is tagged, pushed, published or released; with
//                  --npm, passed to npm publish, which then uploads nothing (npm run npm-release:dry-run)
//    --no-github   tag locally alone, pushing nothing and making no GitHub release - the commands to push and release
//                  are printed
//    --npm         publish to the npm registry, rather than attaching tarballs to the GitHub releases
//    --no-tag      with --npm, publish to npm alone, without tagging, e.g. to retry a publish already tagged; the
//                  extension is then left alone
// and any others are passed to each npm publish, e.g. --otp=123456. The GitHub release is made by the gh command, as
// the account it is signed in to.
//
// First, fluid.version in src/framework/core/js/FluidCore.js is made to name the root package's version. If it didn't,
// the file is rewritten and the release stops, since what is tagged must be committed - commit it and run again.

const fs = require("fs");
const path = require("path");
const {execFileSync} = require("child_process");
const {zipExtension, readManifest} = require("./zipExtension.js");
const releaseAssets = require("./releaseAssets.js");

const root = path.resolve(__dirname, "..");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const toNpm = args.includes("--npm");
const tagging = !dryRun && !(toNpm && args.includes("--no-tag"));
const github = tagging && !args.includes("--no-github");
const ownOptions = ["--no-tag", "--no-github", "--npm"];
const publishArgs = args.filter(arg => !ownOptions.includes(arg));

/**
 * Run a command in the repository's root, returning its output
 * @param {String} command - The command
 * @param {String[]} commandArgs - Its arguments
 * @return {String} Its standard output, trimmed
 */
const run = function (command, commandArgs) {
    return execFileSync(command, commandArgs, {cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}).trim();
};

/**
 * Read the package.json of a directory of this repository
 * @param {String} dir - The directory, relative to the root
 * @return {Object} The parsed package.json
 */
const readPackage = function (dir) {
    return JSON.parse(fs.readFileSync(path.join(root, dir, "package.json"), "utf8"));
};

/**
 * Determine whether a version of a package is already in the registry
 * @param {String} name - The package's name
 * @param {String} version - Its version
 * @return {Boolean} `true` if that version is published
 */
const isPublished = function (name, version) {
    let togo;
    try {
        togo = run(npm, ["view", name + "@" + version, "version"]) !== "";
    } catch (error) {
        if (String(error.stderr).includes("E404")) {
            togo = false;
        } else {
            throw new Error("Can't query the registry for " + name + "@" + version + ": " + error.stderr);
        }
    }
    return togo;
};

/**
 * Determine whether a git tag exists locally
 * @param {String} tag - The tag
 * @return {Boolean} `true` if it does
 */
const tagExists = function (tag) {
    return run("git", ["tag", "--list", tag]) !== "";
};

/**
 * Determine whether a git tag exists on origin
 * @param {String} tag - The tag
 * @return {Boolean} `true` if it does
 */
const remoteTagExists = function (tag) {
    return run("git", ["ls-remote", "--tags", "origin", "refs/tags/" + tag]) !== "";
};

/**
 * The commit a tag names, locally or else on origin
 * @param {String} tag - The tag
 * @return {String|null} The commit's SHA, or null if the tag exists in neither
 */
const tagCommit = function (tag) {
    let togo = null;
    if (tagExists(tag)) {
        togo = run("git", ["rev-parse", "refs/tags/" + tag + "^{commit}"]);
    } else {
        // An annotated tag is listed with its peeled commit, as refs/tags/<tag>^{}, after the tag object itself
        const lines = run("git", ["ls-remote", "--tags", "origin", "refs/tags/" + tag, "refs/tags/" + tag + "^{}"])
            .split("\n").filter(line => line !== "").map(line => line.split(/\s+/));
        const peeled = lines.find(([, ref]) => ref.endsWith("^{}"));
        togo = peeled ? peeled[0] : lines.length > 0 ? lines[0][0] : null;
    }
    return togo;
};

/**
 * The names of the assets attached to a GitHub release
 * @param {String} tag - The release's tag
 * @return {String[]|null} Their names, or null if there is no release of the tag
 */
const releaseAssetNames = function (tag) {
    let togo;
    try {
        togo = run("gh", ["release", "view", tag, "--json", "assets", "-q", ".assets[].name"]).split("\n").filter(name => name !== "");
    } catch (error) {
        togo = null;
    }
    return togo;
};

/**
 * Tag HEAD for a release, and, unless --no-github, push the tag and make a GitHub release of it. A tag which exists
 * already, naming HEAD, is reused - pushed should origin lack it - and its release, should it exist, given whichever of
 * the assets it lacks
 * @param {Object} release - The release: `{tag, title, notes, latest, assets}`, `assets` the paths of files to attach
 * @return {Boolean} `true` once done
 */
const tagAndRelease = function (release) {
    if (tagExists(release.tag)) {
        console.log("Reusing the tag " + release.tag + ", which names HEAD");
    } else if (tagCommit(release.tag) !== null) {
        run("git", ["fetch", "origin", "refs/tags/" + release.tag + ":refs/tags/" + release.tag]);
        console.log("Reusing the tag " + release.tag + " from origin, which names HEAD");
    } else {
        run("git", ["tag", "-a", release.tag, "-m", release.title]);
        console.log("Tagged " + release.tag);
    }
    if (github) {
        if (!remoteTagExists(release.tag)) {
            run("git", ["push", "origin", "refs/tags/" + release.tag]);
        }
        const existing = releaseAssetNames(release.tag);
        if (existing === null) {
            run("gh", ["release", "create", release.tag, "--verify-tag", "--title", release.title, "--notes", release.notes,
                "--latest=" + release.latest, ...release.assets]);
            console.log("Made the GitHub release " + release.tag);
        } else {
            // An asset already attached is never replaced - see the head of this file
            const missing = release.assets.filter(asset => !existing.includes(path.basename(asset)));
            if (missing.length > 0) {
                run("gh", ["release", "upload", release.tag, ...missing]);
                console.log("Attached " + missing.map(asset => path.basename(asset)).join(", ") + " to the GitHub release " + release.tag);
            } else {
                console.log("The GitHub release " + release.tag + " exists already");
            }
        }
    }
    return true;
};

/**
 * Tag HEAD with a package's CDN tag, should it declare one - see releaseAssets.cdnTagOf - and, unless --no-github,
 * push it. It carries no GitHub release of its own, which its package's tag carries. A tag which exists already,
 * naming HEAD, is reused
 * @param {Object} pkg - The package's package.json
 * @return {String|null} The tag, or null if the package declares none
 */
const tagForCdn = function (pkg) {
    const tag = releaseAssets.cdnTagOf(pkg);
    if (tag !== null) {
        if (tagExists(tag)) {
            console.log("Reusing the tag " + tag + ", which names HEAD");
        } else if (tagCommit(tag) !== null) {
            run("git", ["fetch", "origin", "refs/tags/" + tag + ":refs/tags/" + tag]);
            console.log("Reusing the tag " + tag + " from origin, which names HEAD");
        } else {
            run("git", ["tag", "-a", tag, "-m", pkg.name + " " + pkg.version + ", as a CDN serves it by path"]);
            console.log("Tagged " + tag);
        }
        if (github && !remoteTagExists(tag)) {
            run("git", ["push", "origin", "refs/tags/" + tag]);
        }
    }
    return tag;
};

const rootPackage = readPackage(".");

// fluid.version, in FluidCore.js, names the version of Infusion, so that it can be inspected programmatically
const fluidCorePath = path.join(root, "src/framework/core/js/FluidCore.js");
const fluidVersionPattern = /fluid\.version = "Infusion [^"]*";/;

/**
 * Make FluidCore.js's `fluid.version` name the root package's version
 * @return {Boolean} `true` if FluidCore.js was rewritten, `false` if it already named that version
 */
const syncFluidVersion = function () {
    const text = fs.readFileSync(fluidCorePath, "utf8");
    const wanted = "fluid.version = \"Infusion " + rootPackage.version + "\";";
    if (!fluidVersionPattern.test(text)) {
        throw new Error("Can't find the line fluid.version = \"Infusion ...\"; in " + fluidCorePath);
    }
    const synced = text.replace(fluidVersionPattern, wanted);
    const changed = synced !== text;
    if (changed) {
        fs.writeFileSync(fluidCorePath, synced);
    }
    return changed;
};

if (syncFluidVersion()) {
    const message = "Updated fluid.version in src/framework/core/js/FluidCore.js to \"Infusion " + rootPackage.version +
        "\" - commit it, and run the release again";
    if (dryRun) {
        console.log(message);
    } else {
        throw new Error(message);
    }
}
/**
 * Determine whether a package's tarball is attached to its GitHub release - which a release made by --npm lacks
 * @param {String} dir - The package's directory, relative to the root
 * @param {Object} pkg - Its package.json
 * @return {Boolean} `true` if it is
 */
const tarballReleased = function (dir, pkg) {
    const tag = releaseAssets.tagOf(dir, pkg);
    const names = remoteTagExists(tag) ? releaseAssetNames(tag) : null;
    return names !== null && names.includes(releaseAssets.tarballName(pkg));
};

// A package is out of date if its version is not in the registry, with --npm, and otherwise if its GitHub release does
// not carry its tarball
const outdated = releaseAssets.packageDirs().map(dir => ({dir, pkg: readPackage(dir)}))
    .filter(({dir, pkg}) => {
        const released = toNpm ? isPublished(pkg.name, pkg.version) : tarballReleased(dir, pkg);
        console.log((released ? "up to date: " : "to release: ") + pkg.name + "@" + pkg.version + " (" + dir + ")");
        return !released;
    });
const extensionVersion = readManifest().version;
const extensionTag = "edit-in-infusion@" + extensionVersion;
// Released only when tagging, since its release is its tag - a dry run says whether it would be
const extensionUntagged = !(toNpm && args.includes("--no-tag")) && !remoteTagExists(extensionTag);
const extensionOutdated = tagging && extensionUntagged;
if (!(toNpm && args.includes("--no-tag"))) {
    console.log((extensionUntagged ? "to release: " : "up to date: ") + "extension " + extensionTag);
}

const tagOf = releaseAssets.tagOf;

if (outdated.length === 0 && !extensionOutdated) {
    console.log("Nothing to release");
} else {
    if (tagging) {
        const dirty = run("git", ["status", "--porcelain"]);
        if (dirty !== "") {
            throw new Error("The working tree has changes not committed, so a tag of HEAD would not name what is released - " +
                "commit them, or pass --no-tag:\n" + dirty);
        }
        const tags = [...outdated.flatMap(({dir, pkg}) => [tagOf(dir, pkg), releaseAssets.cdnTagOf(pkg)].filter(tag => tag !== null)),
            ...(extensionOutdated ? [extensionTag] : [])];
        // A tag existing already is reused if it names HEAD - as when the other kind of release was made of it
        const head = run("git", ["rev-parse", "HEAD"]);
        const clashing = tags.filter(tag => {
            const commit = tagCommit(tag);
            return commit !== null && commit !== head;
        });
        if (clashing.length > 0) {
            throw new Error("Tags already exist for " + clashing.join(", ") + ", naming another commit than HEAD - " +
                "bump the versions, or pass --no-tag");
        }
    }
    const tagged = [];
    outdated.forEach(({dir, pkg}) => {
        const tag = tagOf(dir, pkg);
        if (toNpm) {
            console.log("Publishing " + pkg.name + "@" + pkg.version + " to npm");
            const commandArgs = dir === "." ? ["publish", ...publishArgs] : ["publish", "-w", dir, ...publishArgs];
            execFileSync(npm, commandArgs, {cwd: root, stdio: "inherit"});
            if (tagging) {
                tagAndRelease({tag, title: pkg.name + " " + pkg.version, latest: false, assets: [],
                    notes: "Published to npm as https://www.npmjs.com/package/" + pkg.name + "/v/" + pkg.version});
                tagged.push(tag);
                tagged.push(...[tagForCdn(pkg)].filter(cdnTag => cdnTag !== null));
            }
        } else {
            const tarball = releaseAssets.pack(dir);
            console.log("Packed " + pkg.name + "@" + pkg.version + " as " + path.relative(root, tarball));
            if (tagging) {
                const url = releaseAssets.urlOf(tag, path.basename(tarball));
                tagAndRelease({tag, title: pkg.name + " " + pkg.version, latest: false, assets: [tarball],
                    notes: "Install by URL, as a dependency in package.json:\n\n    \"" + pkg.name + "\": \"" + url + "\"\n\n" +
                        "or point a site at this release and its fellows with Infusion's scripts/useRelease.js"});
                tagged.push(tag);
                tagged.push(...[tagForCdn(pkg)].filter(cdnTag => cdnTag !== null));
                if (!github) {
                    console.log("To release it: gh release create " + tag + " --verify-tag --latest=false " + path.relative(root, tarball));
                }
            }
        }
    });
    if (extensionOutdated) {
        const zips = zipExtension();
        tagAndRelease({tag: extensionTag, title: "Edit in Infusion " + extensionVersion, latest: true, assets: [zips.release],
            notes: "The Chrome extension Edit in Infusion. To install it unpacked, unzip edit-in-infusion.zip into a " +
                "directory of its own, open chrome://extensions, turn on Developer mode, click Load unpacked and choose " +
                "the directory."});
        tagged.push(extensionTag);
        console.log("For the Chrome Web Store: " + path.relative(root, zips.versioned));
    }
    if (tagged.length > 0 && !github) {
        console.log("To push the tags: git push origin " + tagged.join(" "));
    }
}
