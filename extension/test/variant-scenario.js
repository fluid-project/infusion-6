"use strict";

// A variant of a site, made from the panel by a user who can't commit to the site: a new site of the user's own,
// generated from the template repository, whose base is the site - holding only the files particular to it, and
// inheriting all else. Its publishing is turned on from its workflow's deployments, and once its workflow has built it,
// the panel offers to open it, its pages showing the site's content beneath the variant's own title.
// Run with: node extension/test/variant-scenario.js

const harness = require("./harness.js");

const parent = "fluid-project/wend-test-site";
const variantRepo = "reviewer/wend-test-site-variant";

/**
 * Read the provenance record of a page
 * @param {Object} page - The page
 * @return {Promise<Object>} The record
 */
const provenanceOf = page => page.$eval("script[type=\"application/fluid-provenance+json\"]", node => JSON.parse(node.textContent));

harness.scenario("A variant of a site is made from the panel, and published", async function ({mock, browser, worker, expect}) {
    // 1. A user who may commit to the site is offered a variant only from the panel's header
    const own = await harness.openPage(browser, mock, "post/second/");
    await harness.activate(worker, own);
    // eslint-disable-next-line no-undef
    const access = await worker.evaluate(repo => fluidGitHub.access(repo), parent);
    expect(access.signedIn && access.login === "reviewer" && access.push, "The user may commit to the site: " + JSON.stringify(access));
    await new Promise(resolve => setTimeout(resolve, 1000));
    expect(await own.$eval(".fluid-edit-variant", node => node.hidden), "No variant is urged on a user who may commit to the site");
    expect(!!await own.$(".fluid-edit-variant-button"), "The panel's header offers to make a variant");
    await own.close();

    // 2. A user who can't is told so, and offered a variant
    mock.canPush = false;
    const post = await harness.openPage(browser, mock, "post/hello/");
    await harness.activate(worker, post);
    await post.waitForSelector(".fluid-edit-variant:not([hidden])", {timeout: 15000});
    const offer = await post.$eval(".fluid-edit-variant-text", node => node.textContent);
    expect(offer.includes("can't commit to " + parent) && offer.includes("variant"), "The panel says the user can't commit, and offers a variant: " + offer);
    const siteTitle = await post.$eval("meta[property=\"og:site_name\"]", node => node.getAttribute("content"));

    // 3. The user names it in the extension's window, and it is made
    await post.click(".fluid-edit-variant-make");
    await post.waitForFunction(() => document.querySelector(".fluid-edit-variant-text").textContent.includes("being built") || document.querySelector(".fluid-edit-status").textContent !== "", {timeout: 60000});
    const shown = browser.variantWindows[0];
    expect(shown && shown.offered.parent === parent && shown.offered.owner === "reviewer/" && shown.offered.name === "wend-test-site-variant",
        "The window offers a variant of the site in the user's account, suggesting a name: " + JSON.stringify(shown && shown.offered));
    expect(shown && shown.offered.title === siteTitle + " - a variant" && shown.offered.note === "This name is free." && !shown.offered.makeDisabled,
        "It suggests a title from the site's, and finds the name free: " + JSON.stringify(shown && shown.offered));
    expect(shown && shown.closed, "The window closes once the user confirms");
    const made = await post.$eval(".fluid-edit-variant-text", node => node.textContent);
    expect(made.includes(variantRepo) && made.includes("being built"), "The panel says the variant is made, and is being built: " + made);

    const variant = mock.variants[variantRepo];
    expect(!!variant, "The variant's repository is generated from the template in the user's account");
    expect(variant && variant.pages && variant.pages.build_type === "workflow", "Its publishing is from its workflow's deployments: " +
        JSON.stringify(variant && variant.pages));
    const commit = variant && variant.commits[0];
    expect(variant && variant.commits.length === 1 && commit.paths.slice().sort().join(",") === "wend.bases.lock.json,wend.json,wend.site.json,wend/editing.json",
        "One commit writes the files particular to the variant: " + JSON.stringify(commit && commit.paths));
    expect(commit && commit.message === "Make this site a variant of " + parent, "Named as making it a variant: " + (commit && commit.message));
    const read = file => JSON.parse(require("fs").readFileSync(require("path").join(variant.dir, file), "utf8"));
    const descriptor = read("wend.site.json");
    expect(JSON.stringify(descriptor.bases) === JSON.stringify([{repo: parent, branch: "main"}]) && descriptor.editing === "wend/editing.json",
        "Its descriptor names the site as its base, and its own editing: " + JSON.stringify(descriptor));
    const editing = read("wend/editing.json");
    expect(editing.repo === variantRepo && editing.branch === "main" && editing.framing.length > 0,
        "Its edits are committed to its own repository, with the site's framing: " + JSON.stringify(editing));
    expect(read("wend.bases.lock.json")[parent].sha === mock.head, "It is first built at the head of the site's branch");
    const config = read("wend.json").config;
    expect(config.title === siteTitle + " - a variant" && config.baseURL + "/" === variant.pages.html_url,
        "Its configuration gives its title, and where it is published: " + JSON.stringify(config));

    // 4. Its workflow builds it, and the panel offers to open it once published
    await mock.idle();
    // The mock's runs, as the site's, build the repository as it stands when they begin, so that the run of the commit
    // generated from the template finds the variant's own files already, and builds - its workflow, on GitHub, finds
    // the template's placeholder, which names no editing, and builds nothing
    const placeholder = require("fs").readFileSync(require("path").join(harness.templateDir, "wend.site.json"), "utf8");
    expect(!/"editing"/.test(placeholder), "The template's placeholder names no editing, so that its workflow skips the generated commit");
    const last = variant.runs[variant.runs.length - 1];
    expect(variant.runs.length === 2 && variant.runs.every(run => run.conclusion === "success") && last.built,
        "A run for each of the variant's commits succeeds, and builds it: " + JSON.stringify(variant.runs.map(run =>
            ({...run, error: (run.error || "").substring(0, 600)}))));
    await post.waitForSelector(".fluid-edit-variant-open:not([hidden])", {timeout: 30000});
    const href = await post.$eval(".fluid-edit-variant-open", node => node.href);
    expect(href === variant.pages.html_url, "The panel links to the published variant: " + href);

    // 5. The variant shows the site's content, inherited, beneath its own title
    const page = await harness.openPage(browser, mock, "variants/" + variantRepo + "/post/hello/");
    const provenance = await provenanceOf(page);
    expect(provenance.repo === variantRepo, "The variant's pages are edited in its own repository: " + provenance.repo);
    expect(provenance.source && provenance.source.inherited && provenance.source.inherited.repo === parent,
        "A post of the site is inherited from it: " + JSON.stringify(provenance.source));
    const title = await page.$eval("meta[property=\"og:site_name\"]", node => node.getAttribute("content"));
    expect(title === siteTitle + " - a variant", "The variant bears its own title: " + title);
    expect(post.errors.length === 0 && page.errors.length === 0, "No errors on the pages: " + JSON.stringify([...post.errors, ...page.errors]));
});
