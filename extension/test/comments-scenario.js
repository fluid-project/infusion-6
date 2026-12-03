"use strict";

// Scenario: giscus comments, as beautifulWend.comments.giscus shows them - see beautifulWend-comments-giscus.vue.
// Against a mock GitHub hosting the test site with its comments switched on - see mock-github.js:
//  1. The static build of a post names its discussion, and links the script which shows it, rather than giscus's loader
//  2. In the browser, a post which does not boot Infusion shows the frame of its own discussion, named by the path of
//     its published URL, and shows it still when the editor boots Infusion over the page
//  3. A new post, held at its shadow URL on the section's list page, shows no discussion, rather than one which giscus
//     matches loosely to the list's path, "post"
// giscus.app itself is never reached, since the harness aborts every request outside the mock
// Run with: node extension/test/comments-scenario.js

const fs = require("fs");
const path = require("path");
const harness = require("./harness.js");

const giscus = {repo: "owner/discussions", repoId: "R_test", category: "Announcements", categoryId: "DIC_test"};

/**
 * Switch on the site's comments, shown by giscus
 * @param {String} repoDir - The site's scratch repository
 */
const enableComments = function (repoDir) {
    const file = path.join(repoDir, "wend.json");
    const site = JSON.parse(fs.readFileSync(file, "utf8"));
    site.config.params = {...site.config.params, comments: true, commentsLayer: "beautifulWend.comments.giscus", giscus};
    fs.writeFileSync(file, JSON.stringify(site, null, 4) + "\n");
};

/**
 * The URLs of the giscus frames in a page
 * @param {Object} page - The page
 * @return {Promise<String[]>} Their URLs
 */
const framesOf = page => page.$$eval("iframe.giscus-frame", frames => frames.map(frame => frame.src));

harness.scenario("giscus comments name the discussion of the post rendered", async function ({mock, browser, worker, expect}) {
    const built = await (await fetch(mock.url + "post/hello/")).text();
    expect(/data-giscus="[^"]*wend-test-site\/post\/hello\//.test(built) && /src="[^"]*js\/beautifulWend-giscus\.js"/.test(built) &&
        !/giscus\.app\/client\.js/.test(built), "The static build of a post names its discussion, and links the script which shows it");

    const post = await harness.openPage(browser, mock, "post/hello/");
    const booted = await post.evaluate(() => !!window.fluid);
    const shown = await post.waitForSelector("iframe.giscus-frame", {timeout: 15000}).then(() => true, () => false);
    const frames = shown ? await framesOf(post) : [];
    const params = frames.length === 1 ? new URL(frames[0]).searchParams : new URLSearchParams();
    expect(frames.length === 1 && params.get("term") === "wend-test-site/post/hello/" && params.get("repoId") === giscus.repoId,
        "A post " + (booted ? "(booted!) " : "") + "shows the frame of its own discussion, named by the path of its published URL: " + JSON.stringify(frames));
    await harness.activate(worker, post);
    const again = await post.waitForFunction(() => document.querySelectorAll("iframe.giscus-frame").length === 1, {timeout: 15000}).then(() => true, () => false);
    const bootedFrames = await framesOf(post);
    expect(again && new URL(bootedFrames[0]).searchParams.get("term") === "wend-test-site/post/hello/",
        "and shows it still when the editor boots Infusion over the page: " + JSON.stringify(bootedFrames));
    await post.close();

    const list = await harness.openPage(browser, mock, "post/");
    await harness.activate(worker, list);
    await list.click(".fluid-edit-new-post");
    await list.waitForFunction(() => /^#fluid-shadow=/.test(location.hash), {timeout: 15000});
    await list.waitForSelector("[data-fluid-block=\"markdown\"]", {timeout: 15000});
    const held = await framesOf(list);
    expect(held.length === 0, "A new post at its shadow URL shows no discussion: " + JSON.stringify(held));
    expect(list.errors.length === 0, "No errors in the page: " + list.errors.join("; "));
}, {prepareRepo: enableComments});
