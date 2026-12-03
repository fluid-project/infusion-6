"use strict";

// Scenario: editing from a list of posts, against a mock GitHub hosting the test site (packages/wend-test-site) - see mock-github.js:
//  1. On /post/, the user activates the extension - nothing is chosen to edit, so no source is shown, and the list
//     offers "+" at its head. The framing is not edited by default (a footer would once have been)
//  2. They choose "+" - the new post is held at once, and the list goes to its shadow URL, rendering the post's page. They
//     title it - its path, and shadow URL, follow the title - and write it, seen in its page as it is written
//  3. The list lists it as it lists the others, marked uncommitted, linking to its shadow URL, which renders it, reloaded too
//  4. They commit - the mock's Action rebuilds the site, the shadow URL gives way to the post's own page, and the list
//     lists the published post
//  5. They choose a post in the list - the editor stays open on the post they navigate to
//  6. Their folding of "Edit as source" is remembered, by every panel
// Run with: node extension/test/list-scenario.js

const fs = require("fs"),
    path = require("path");
const harness = require("./harness.js");

const listPath = "post/";
// Holding a colon and quotes, which its front matter must write, and read back, as YAML
const title = "A post: written \"in place\"";

harness.scenario("Writing a new post from the list, and browsing with the editor open", async function ({mock, browser, worker, expect}) {
    await worker.evaluate(() => chrome.storage.local.set({pollInterval: 1000}));

    // 1. Activate on the list
    const list = await harness.openPage(browser, mock, listPath);
    await harness.activate(worker, list);
    const opened = await list.evaluate(() => ({
        path: document.querySelector(".fluid-edit-path").textContent,
        sourceHidden: document.querySelector(".fluid-edit-source").hidden,
        framing: document.querySelector(".fluid-edit-framing").checked,
        plus: !!document.querySelector(".fluid-edit-list-head .fluid-edit-new-post"),
        headBeforeFirst: document.querySelector(".fluid-edit-list-head")?.nextElementSibling?.matches("article.post-preview")
    }));
    expect(opened.path === "/post/" && opened.sourceHidden && !opened.framing, "The list's panel edits nothing until something is chosen: " +
        JSON.stringify(opened));
    expect(opened.plus && opened.headBeforeFirst, "The list offers + at its head");
    expect(await list.$("footer[data-fluid-claim-state]") === null, "The footer is not chosen for editing");
    const buttons = () => list.evaluate(() => {
        const commit = document.querySelector(".fluid-edit-commit"), discard = document.querySelector(".fluid-edit-discard");
        return {shown: commit.getBoundingClientRect().height > 0, commit: commit.disabled, discard: discard.disabled};
    });
    const idle = await buttons();
    expect(idle.shown && idle.commit && idle.discard, "The list's panel shows Commit and Discard, disabled while nothing is held: " + JSON.stringify(idle));

    // 2. Write a new post - "+" holds it at once, and goes to its shadow URL, a fragment of the list naming its source,
    // over which the list renders the post's own page as the site will publish it
    await list.click(".fluid-edit-new-post");
    await list.waitForFunction(() => /^#fluid-shadow=content\/post\/\d{4}-\d{2}-\d{2}-untitled\.md$/.test(location.hash), {timeout: 15000});
    await list.waitForSelector(".fluid-edit-new:not([hidden])", {timeout: 15000});
    // The post's page is rendered once the YAML parser it reads front matter with is imported, a little after its panel
    // shows it
    const rendered = await list.waitForFunction(() => document.querySelectorAll("article.post-preview").length === 0 &&
        !!document.querySelector("[data-fluid-block=\"markdown\"]"), {timeout: 15000}).then(() => true, () => false);
    expect(rendered, "At its shadow URL, the list renders the new post's page in place of its own");
    await list.type(".fluid-edit-new-title", title);
    const slugged = /^content\/post\/\d{4}-\d{2}-\d{2}-a-post-written-in-place\.md$/;
    await list.waitForFunction(re => new RegExp(re).test(document.querySelector(".fluid-edit-path").textContent), {timeout: 15000}, slugged.source);
    await list.waitForFunction(title => document.title.startsWith(title) && location.hash.endsWith("-a-post-written-in-place.md"),
        {timeout: 15000}, title);
    expect(true, "Titled, the post's page bears its title, and its shadow URL follows its path");
    await harness.editSource(list, text => text + "Its first paragraph.\n");
    await list.waitForFunction(() => document.querySelector(".fluid-edit-panel").getAttribute("data-fluid-claim-state") === "uncommitted", {timeout: 15000});
    await list.waitForFunction(() => document.querySelector("[data-fluid-block=\"markdown\"]").textContent.includes("Its first paragraph."), {timeout: 15000});
    expect(true, "Its content is rendered in its page as it is written");
    // The paragraph's edit is stored a little after it is typed
    let claims = [];
    for (let i = 0; i < 50 && !(claims.length === 1 && claims[0].text.includes("Its first paragraph.")); ++i) {
        await new Promise(resolve => setTimeout(resolve, 200));
        claims = await harness.claims(worker);
    }
    expect(claims.length === 1 && slugged.test(claims[0].path) && !claims[0].baseSha && claims[0].text.includes("title: " + JSON.stringify(title)) &&
        claims[0].text.includes("Its first paragraph."), "One claim, on the new post's path, titled: " + JSON.stringify(claims.map(claim => claim.path)));
    expect(await list.evaluate(() => document.querySelectorAll(".fluid-edit-tab").length === 1), "The new post has a single tab");

    // 3. The list lists the new post as it lists the others, linking to its shadow URL - which, reloaded, renders it still
    await list.goto(mock.url + listPath, {waitUntil: "load"});
    await list.waitForSelector("article.post-preview[data-fluid-held]", {timeout: 30000});
    const listed = await list.evaluate(() => {
        const articles = [...document.querySelectorAll("article.post-preview")];
        const held = document.querySelector("article.post-preview[data-fluid-held]");
        return {first: articles[0] === held, text: held.textContent, href: held.querySelector("a").getAttribute("href"),
            state: held.getAttribute("data-fluid-claim-state")};
    });
    expect(listed.first && listed.text.includes(title) && listed.text.includes("Its first paragraph.") && listed.state === "uncommitted" &&
        /#fluid-shadow=content\/post\//.test(listed.href), "The list heads its posts with the new one, marked uncommitted: " + JSON.stringify(listed));
    expect(await list.$(".fluid-edit-pending") === null, "No placeholder stands for it");
    await list.waitForSelector(".fluid-edit-panel[data-fluid-edit-ready]:not([hidden])", {timeout: 30000});
    expect(true, "The editor stays open on the list");
    await list.click("article.post-preview[data-fluid-held] a");
    await list.waitForFunction(title => document.querySelector(".fluid-edit-new-title").value === title && document.title.startsWith(title) &&
        document.querySelectorAll("article.post-preview").length === 0, {timeout: 15000}, title);
    expect(true, "Following its link renders its page, and resumes editing it");
    await list.reload({waitUntil: "load"});
    await list.waitForFunction(title => document.querySelector(".fluid-edit-new-title")?.value === title && document.title.startsWith(title),
        {timeout: 30000}, title);
    expect(true, "Its shadow URL, reloaded, renders it again");

    // 4. Commit - once published, its shadow URL gives way to its own page
    await list.click(".fluid-edit-commit");
    await list.waitForFunction(() => document.querySelector(".fluid-edit-panel").getAttribute("data-fluid-claim-state") === "committed", {timeout: 15000});
    expect(mock.commits.length === 1 && slugged.test(mock.commits[0].path), "One commit, creating the new post");
    // Committed, the post stays shown and edited at its shadow URL until it is published - rather than the panel being
    // left editing nothing, as the list's own, which it has none of
    await new Promise(resolve => setTimeout(resolve, 500));
    const afterCommit = await list.evaluate(() => ({state: document.querySelector(".fluid-edit-panel").getAttribute("data-fluid-claim-state"),
        shadow: location.hash, tabs: document.querySelectorAll(".fluid-edit-tab").length}));
    expect(afterCommit.state === "committed" && /^#fluid-shadow=/.test(afterCommit.shadow) && afterCommit.tabs === 1,
        "Committed, the post's panel still shows it committed, at its shadow URL: " + JSON.stringify(afterCommit));
    await mock.idle();
    expect(mock.runs.length === 1 && mock.runs[0].conclusion === "success", "The Action rebuilt the site: " +
        JSON.stringify(mock.runs.map(run => [run.conclusion, run.error && run.error.substring(0, 300)])));
    expect(fs.readFileSync(path.join(mock.pagesDir, listPath, "index.html"), "utf8").includes(title), "The list is published with the new post");
    await list.waitForFunction(() => !location.hash && /\/post\/\d{4}-\d{2}-\d{2}-a-post-written-in-place\/$/.test(location.pathname), {timeout: 30000});
    expect(true, "Once published, its shadow URL redirects to its own page");
    expect((await harness.claims(worker)).length === 0, "The claim is dropped once published");
    await list.goto(mock.url + listPath, {waitUntil: "load"});
    await list.waitForFunction(title => [...document.querySelectorAll("article.post-preview")].some(node => node.textContent.includes(title)) &&
        !document.querySelector("[data-fluid-held]"), {timeout: 30000}, title);
    expect(true, "The list lists the published post");

    // 5. Browse to a post with the editor open
    await list.waitForSelector(".fluid-edit-panel[data-fluid-edit-ready]:not([hidden])", {timeout: 30000});
    const href = await list.$eval("article.post-preview:nth-of-type(2) a", node => node.getAttribute("href"));
    await Promise.all([list.waitForNavigation({waitUntil: "load"}), list.click("article.post-preview:nth-of-type(2) a")]);
    await list.waitForSelector(".fluid-edit-panel[data-fluid-edit-ready]:not([hidden])", {timeout: 30000});
    const onPost = await list.evaluate(() => ({
        path: document.querySelector(".fluid-edit-path").textContent,
        source: JSON.parse(document.querySelector("#fluid-provenance").textContent).source.path
    }));
    expect(onPost.path === onPost.source, "Navigating to " + href + " keeps the editor open, on the post's source: " + JSON.stringify(onPost));
    await list.waitForSelector("[data-fluid-block=\"editable\"]", {timeout: 30000});
    expect(await list.$eval(".fluid-edit-source", node => !node.open), "The post's blocks are edited in place, the source folded away");

    // 6. Unfold the source - remembered by the panel on the next page
    await list.click(".fluid-edit-source summary");
    await list.waitForFunction(() => document.querySelector(".fluid-edit-source").open);
    // Saved through the panel's relay to the extension, so a little after the source unfolds
    let prefs = {};
    for (let tries = 0; tries < 50 && !(prefs.fluidEditPrefs && prefs.fluidEditPrefs.sourceOpen); tries++) {
        await new Promise(resolve => setTimeout(resolve, 100));
        prefs = await worker.evaluate(() => chrome.storage.local.get("fluidEditPrefs"));
    }
    expect(prefs.fluidEditPrefs && prefs.fluidEditPrefs.sourceOpen === true, "Unfolding is saved in the extension's storage: " + JSON.stringify(prefs));
    await list.reload({waitUntil: "load"});
    await list.waitForSelector(".fluid-edit-panel[data-fluid-edit-ready]:not([hidden])", {timeout: 30000});
    await list.waitForSelector("[data-fluid-block=\"editable\"]", {timeout: 30000});
    expect(await list.$eval(".fluid-edit-source", node => node.open), "The next panel opens with the source unfolded");

    // 7. An edit held on the post is committed from the list, which has no source of its own
    await harness.editSource(list, text => text + "\nAn edit committed from the list.\n");
    await harness.waitForState(list, "uncommitted");
    await list.goto(mock.url + listPath, {waitUntil: "load"});
    await list.waitForSelector(".fluid-edit-panel[data-fluid-edit-ready]:not([hidden])", {timeout: 30000});
    await list.waitForFunction(() => !document.querySelector(".fluid-edit-commit").disabled, {timeout: 15000});
    const held = await buttons();
    expect(held.shown && !held.commit && !held.discard, "On the list, Commit and Discard are offered for the post's edit: " + JSON.stringify(held));
    const elsewhere = await list.$eval(".fluid-edit-held-elsewhere", node => ({hidden: node.hidden, text: node.textContent,
        href: node.querySelector("a").hidden ? null : node.querySelector("a").href}));
    expect(!elsewhere.hidden && /content\/[^ ]*\.md/.test(elsewhere.text) && elsewhere.href !== null && new URL(elsewhere.href).pathname !== new URL(list.url()).pathname,
        "The list's panel says where the edit is held, and links to its page: " + JSON.stringify(elsewhere));
    await list.click(".fluid-edit-commit");
    await list.waitForFunction(() => document.querySelector(".fluid-edit-commit").disabled, {timeout: 30000});
    expect(mock.commits.length === 2, "Committed from the list, and nothing is left to commit: " + mock.commits.length + " commits");
    await list.click(".fluid-edit-close");
    expect(await list.evaluate(() => sessionStorage.getItem("fluid-edit-open") === null), "Closing the editor forgets it for the tab");
    expect(list.errors.length === 0, "No errors in the page: " + list.errors.join("; "));
});
