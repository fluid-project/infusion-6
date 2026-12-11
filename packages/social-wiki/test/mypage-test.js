"use strict";

// The test of the self-templating page, pages/mypage.html - see ../README.md, and a-scratch/social.wiki/workplan.md §14
// and social-wiki-template-embedding.md. Opens the page as the local Graffiti actor "owner", in its standard
// representation, importing its SFCs, and checks that its layout is built from the materials it carries; then hydrated
// for Graffiti, as ../js/hydrateForGraffiti.js would write it, each SFC inlined - and checks that it is edited live in
// place, and that it rebuilds its own text.
// Usage: node packages/social-wiki/test/mypage-test.js [--headful] [--console] [--screenshot=file.png]
// Writes nothing: the page hydrated is served from memory, and GraffitiLocal's store lies in the captive browser's
// temporary profile.

const fs = require("fs"),
    path = require("path"),
    minimist = require("minimist");

const harness = require("./harness-server.js");
const smoke = require("./support.js");
const {inlineSFCs} = require("../js/inlineSFCs.js");
const hydrate = require("../js/hydrateForGraffiti.js");
const {publishPage} = require("../js/publishPage.js");

const puppeteer = require("puppeteer");

const mypage = {};

/**
 * Answer the page as social.wiki's Edit lens previewing it does, by sw-infusion-live-state - whereupon a page shown to its
 * owner, signed in, is edited live
 * @param {puppeteer.Frame} frame - The page's frame
 * @param {Boolean} [unpublished] - Whether the lens says it holds edits of the page not yet published
 * @return {Promise<Boolean>} Resolves `true` once the page is edited live, or `false` if it is not within a while
 */
mypage.answerAsLens = async function (frame, unpublished = false) {
    await frame.evaluate(unpublished => window.dispatchEvent(new CustomEvent("sw-infusion-live-state", {detail: {unpublished}})), unpublished);
    return smoke.waitFor(async () => (await mypage.readLayout(frame)).editing, 10000);
};

/**
 * Read the state of the layout in the page's frame
 * @param {puppeteer.Frame} frame - The frame
 * @return {Promise<Object>} What is rendered where
 */
mypage.readLayout = frame => frame.evaluate(() => {
    const widgetsIn = selector => [...document.querySelectorAll(selector + " [fluid-layers^=\"sw.widget.\"]")]
        .filter(element => !element.parentElement.closest("[fluid-layers^=\"sw.widget.\"]"))
        .map(element => element.getAttribute("fluid-layers"));
    return {
        header: document.querySelector(".masthead")?.textContent.trim().replace(/\s+/g, " "),
        left: widgetsIn(".sw-left"),
        right: widgetsIn(".sw-right"),
        name: document.querySelector(".profile-name")?.textContent.trim(),
        editing: !!document.querySelector(".editing-toolbar"),
        palette: [...document.querySelectorAll(".palette-entry")].map(entry => entry.textContent.trim()),
        splitBar: !!document.querySelector(".sw-columns > .fl-resize-bar"),
        materials: Object.fromEntries(["header", "left", "right"].map(name => [name, window.swPage.readMaterial(name)])),
        split: window.swPage.readSplit(),
        source: document.querySelector(".sw-edit-panel .fluid-edit-source-mirror")?.value ?? null,
        sourceTab: document.querySelector(".source-tab[aria-pressed=\"true\"]")?.dataset.material ?? null,
        docked: (document.documentElement.getAttribute("fl-docking-area-mode") || "").includes("edge"),
        panelOutsideBody: document.querySelector(".sw-edit-panel")?.parentElement === document.documentElement
    };
});

// The page's standard representation, and the path at which it is served hydrated, from memory
mypage.pagePath = "packages/social-wiki/pages/mypage.html";

mypage.run = async function (options) {
    const server = await harness.start(0);
    const baseUrl = `http://127.0.0.1:${server.address().port}/`;
    const browser = await puppeteer.launch({headless: !options.headful});
    const errors = [];
    try {
        const page = await browser.newPage();
        page.on("pageerror", error => errors.push(error.message + "\n    " + (error.stack || "").split("\n").slice(1, 7).join("\n    ")));
        page.on("response", response => {
            if (response.status() >= 400) {
                errors.push(`${response.status()} for ${response.url()}`);
            }
        });
        page.on("console", message => {
            if (message.type() === "error") {
                errors.push(message.text());
            }
            if (options.console) {
                console.log(`    console.${message.type()}: ${message.text()}`);
            }
        });
        await page.evaluateOnNewDocument(() => {
            if (window.top === window) {
                localStorage.setItem("graffiti-handles", "owner");
            }
        });
        // The standard representation, importing its SFCs
        await page.goto(new URL(mypage.pagePath, baseUrl).href);
        const standard = await smoke.waitFor(() => smoke.findContentFrame(page), 15000);
        smoke.check(!!standard, "The page, importing its SFCs, runs in a frame transcluded by the kernel");
        if (standard) {
            await mypage.runLayout(page, standard);
        }
        // Hydrated for Graffiti - each SFC, and each script marked to be, inlined
        const pageFile = path.join(harness.infusionRoot, mypage.pagePath);
        const hydrated = await inlineSFCs(fs.readFileSync(pageFile, "utf8"),
            written => fs.promises.readFile(hydrate.resolve(written, path.dirname(pageFile)), "utf8"));
        smoke.check(!/<fluid-import\b[^>]*%social-wiki/.test(hydrated) && (hydrated.match(/<fluid-sfc layer=/g) || []).length === 21 &&
            !/<script[^>]*data-sw-inline/.test(hydrated), "Hydrated for Graffiti, the page holds every SFC, and its own scripts, inline");
        const {frame} = await mypage.openText(browser, baseUrl, "/" + mypage.pagePath.replace(".html", "-hydrated.html"), hydrated, errors);
        smoke.check(!!frame, "Hydrated, it runs in a frame transcluded by the kernel");
        if (frame) {
            await mypage.runLayout(page, frame);
            await mypage.runTrust(frame);
            await mypage.runRebuild(browser, baseUrl, frame, errors);
            await mypage.runEditing(browser, baseUrl, frame, errors);
            await mypage.runSource(frame);
            await mypage.runSFC(frame);
            await mypage.runCard(browser, baseUrl, frame, errors);
            await mypage.runTurnoverBinding(frame, errors);
            await mypage.runTrailingSpace(frame);
            await mypage.runDropPlacement(frame);
            await mypage.runStyles(frame);
            await mypage.runWidgetGestures(frame);
        }
        await mypage.runPublished(browser, baseUrl, errors);
        await mypage.runAdopt(browser, baseUrl, errors, hydrated);
        await mypage.runSignIn(browser, baseUrl, errors, hydrated);
        if (options.screenshot) {
            await page.screenshot({path: options.screenshot, fullPage: true});
            console.log(`# screenshot written to ${options.screenshot}`);
        }
    } finally {
        await browser.close();
        server.close();
    }
    errors.forEach(message => console.log(`# error in page: ${message}`));
    console.log(`# ${smoke.failures === 0 ? "All checks passed" : smoke.failures + " checks failed"}`);
    process.exitCode = smoke.failures === 0 ? 0 : 1;
};

mypage.runLayout = async function (page, frame) {
    const built = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.left.length === 3 && layout.right.length === 3 ? layout : null;
    }, 15000);
    smoke.check(!!built, "The columns are built from the markdown the document carries, their widgets rendered",
        await mypage.readLayout(frame));
};

/**
 * Open a document's text as a page, served by the harness from memory, as the owner - and return its content frame. The
 * kernel, which the text names by the URL every page names it by, is named instead by the harness's test kernel, so that
 * nothing is fetched from social.wiki
 * @param {puppeteer.Browser} browser - The browser
 * @param {String} baseUrl - The harness's URL
 * @param {String} pathname - The path at which to serve it
 * @param {String} text - The document's text
 * @param {String[]} errors - Collects errors in the page
 * @param {Function} [prepare] - Prepares the page before it is opened, e.g. intercepting its requests
 * @param {String} [handle] - The handle of the local actor signed in, "owner" by default
 * @return {Promise<Object>} The page and its content frame
 */
mypage.openText = async function (browser, baseUrl, pathname, text, errors, prepare, handle = "owner") {
    harness.serveText(pathname, text.replace("src=\"https://social.wiki/init.js\"", "src=\"/socialwiki/init-test.js\""));
    const page = await browser.newPage();
    if (prepare) {
        await prepare(page);
    }
    page.on("pageerror", error => errors.push("(rebuilt) " + error.message + "\n    " + (error.stack || "").split("\n").slice(1, 4).join("\n    ")));
    page.on("response", response => {
        if (response.status() >= 400) {
            errors.push(`(rebuilt) ${response.status()} for ${response.url()}`);
        }
    });
    await page.evaluateOnNewDocument(signedIn => {
        if (window.top === window) {
            localStorage.setItem("graffiti-handles", signedIn);
        }
    }, handle);
    await page.goto(new URL(pathname, baseUrl).href);
    const frame = await smoke.waitFor(() => smoke.findContentFrame(page), 15000);
    return {page, frame};
};

// The page rebuilds its own text from its materials - and the text rebuilt, booted, rebuilds itself unchanged, so that
// nothing accumulates from one version to the next
mypage.runRebuild = async function (browser, baseUrl, frame, errors) {
    const first = await frame.evaluate(() => window.swPage.rebuild());
    smoke.check(first.includes("<script type=\"text/markdown\" id=\"sw-left\">") && first.includes("sw.widget.about") &&
        first.includes("<div fluid-layers=\"sw.profilePage\"></div>") && !first.includes("type=\"importmap\""),
    "The page rebuilds its text from its materials, without what it rendered or the kernel's traces", first.length);
    const {page, frame: second} = await mypage.openText(browser, baseUrl, "/packages/social-wiki/pages/mypage-rebuilt.html", first, errors);
    smoke.check(!!second, "The text rebuilt boots as a page");
    if (second) {
        const built = await smoke.waitFor(async () => (await mypage.readLayout(second)).left.length === 3, 15000);
        smoke.check(built, "The text rebuilt renders the same layout", await mypage.readLayout(second));
        const again = await second.evaluate(() => window.swPage.rebuild());
        const firstDiffering = [...again].findIndex((c, i) => c !== first[i]);
        smoke.check(again === first, "The text rebuilt, booted, rebuilds itself unchanged - a fixed point",
            again === first ? undefined : {at: firstDiffering, first: first.substring(firstDiffering - 200, firstDiffering + 200),
                again: again.substring(firstDiffering - 200, firstDiffering + 200)});
    }
    await page.close();
};

// The layout edited in place by its owner: a widget dragged from the palette into a column, the split set by the bar,
// each written into the materials - and the page rebuilt, booted, holding them
mypage.runEditing = async function (browser, baseUrl, frame, errors) {
    // Shown to its owner, signed in, with no Edit lens behind it - e.g. in social.wiki's View lens - the page is not edited,
    // since nothing would keep its edits, nor does it offer to be
    await smoke.waitFor(() => frame.evaluate(() => window.sw.profilePage.diagnose().isOwner === true), 10000);
    const viewed = await mypage.readLayout(frame);
    smoke.check(!viewed.editing && !(await frame.$(".edit-page")), "With no Edit lens behind it, the page is not edited live", viewed);
    const answered = await mypage.answerAsLens(frame);
    const banner = await frame.$eval(".editing-toolbar .live-note", note => note.textContent.trim()).catch(() => null);
    smoke.check(answered && banner === "This Infusion page can be live edited now",
        "Once an Edit lens answers it, the page is edited live by its owner, saying so beside Edit source", banner);
    const editing = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.editing && layout.palette.length === 8 && layout.splitBar ? layout : null;
    }, 5000);
    smoke.check(!!editing, "Editing shows the palette of widgets and the bar between the columns", await mypage.readLayout(frame));

    // Drag Trust from the palette and drop it below the right column's widgets
    await frame.evaluate(() => {
        const entry = document.querySelector(".palette-entry[data-layer=\"sw.widget.trust\"]");
        const transfer = new DataTransfer();
        entry.dispatchEvent(new DragEvent("dragstart", {bubbles: true, cancelable: true, dataTransfer: transfer}));
        const column = document.querySelector(".sw-right");
        const rect = column.getBoundingClientRect();
        const at = {bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + rect.width / 2, clientY: rect.bottom - 2};
        column.dispatchEvent(new DragEvent("dragover", at));
        column.dispatchEvent(new DragEvent("drop", at));
    });
    const dropped = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.right.length === 4 ? layout : null;
    }, 5000);
    const afterDrop = await mypage.readLayout(frame);
    smoke.check(!!dropped && afterDrop.right[3] === "sw.widget.trust", "A widget dragged from the palette into a column renders there", afterDrop.right);
    // Its id is unique within its column, whose component holds it - the left column holds a trust-1 of its own
    smoke.check(/\n\n<div fluid-layers="sw.widget.trust" fluid-id="trust-1"><\/div>$/.test(afterDrop.materials.right),
        "It is written into the column's markdown, as a block of its own", afterDrop.materials.right);
    const inDocument = await frame.evaluate(() => document.getElementById("sw-right").textContent);
    smoke.check(inDocument.includes("sw.widget.trust"), "The column's material in the document holds it", inDocument);

    // Drag the bar between the columns to the right
    const bar = await frame.$(".sw-columns > .fl-resize-bar");
    const box = await bar.boundingBox();
    const page = frame.page();
    await page.mouse.move(box.x + box.width / 2, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + 20, {steps: 5});
    await page.mouse.up();
    const split = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.split && layout.split !== "16rem" ? layout.split : null;
    }, 3000);
    smoke.check(/^\d+(\.\d+)?%$/.test(split || ""), "The split set by the bar is written into the CSS rule holding it", split);

    // Publish - the page rebuilt from its materials as now edited, handed to the Edit lens previewing it, whose own
    // Publish dialog it opens. The note offering it is shown once the lens says it holds unpublished edits
    await frame.evaluate(() => {
        window.swPage.published = null;
        window.swEmitted = [];
        const emit = window.emit;
        window.emit = (name, payload) => {
            window.swEmitted.push(name);
            return emit(name, payload);
        };
    });
    await mypage.answerAsLens(frame, true);
    const note = await smoke.waitFor(() => frame.$(".unpublished-toolbar .publish-page"), 3000);
    smoke.check(!!note, "A note that the page has unpublished edits, with Publish, is shown once the lens says so");
    await frame.click(".publish-page");
    const text = await smoke.waitFor(() => frame.evaluate(() => window.swPage.published), 3000);
    smoke.check(!!text && /id="sw-right">[^<]*(<div[^<]*<\/div>\s*){3}<div fluid-layers="sw.widget.trust"/.test(text) && text.includes("flex-basis: " + split + ";"),
        "Publishing rebuilds the page as edited");
    const emitted = await frame.evaluate(() => window.swEmitted);
    smoke.check(emitted.join() === "sw-infusion-live-source,sw-infusion-live-publish",
        "The page is handed to the lens, whose own Publish dialog it opens", emitted);
    await frame.evaluate(() => window.dispatchEvent(new CustomEvent("sw-infusion-live-state", {detail: {unpublished: false}})));
    const gone = await smoke.waitFor(async () => !(await frame.$(".unpublished-toolbar")), 3000);
    smoke.check(gone, "The note goes once the lens says its edits are published");
    const {page: rebuiltPage, frame: second} = await mypage.openText(browser, baseUrl, "/packages/social-wiki/pages/mypage-edited.html", text || "", errors);
    const reloaded = second && await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(second);
        return layout.right.length === 4 ? layout : null;
    }, 15000);
    smoke.check(!!reloaded && reloaded.right[3] === "sw.widget.trust" && reloaded.split === split,
        "The page rebuilt boots as edited - its widget and its split", reloaded);
    const leftWidth = second && await second.evaluate(() => document.querySelector(".sw-left").getBoundingClientRect().width);
    const firstLeftWidth = await frame.evaluate(() => document.querySelector(".sw-left").getBoundingClientRect().width);
    smoke.check(Math.abs(leftWidth - firstLeftWidth) < 2, "The split applies by its CSS rule alone", {leftWidth, firstLeftWidth});
    await rebuiltPage.close();
};

/**
 * Write text into the layout's source view, as typing would
 * @param {puppeteer.Frame} frame - The frame
 * @param {String} text - The text
 * @return {Promise} Resolves once written
 */
/**
 * Write the text of one of the page's markdown materials into the page's whole text
 * @param {String} pageText - The page's whole text
 * @param {String} name - The material, e.g. "right"
 * @param {String} text - Its new text
 * @return {String} The page's whole text, holding it
 */
mypage.withMaterial = (pageText, name, text) => pageText.replace(new RegExp(`(<script type="text/markdown" id="sw-${name}">\\n)[\\s\\S]*?(\\n[ \\t]*</script>)`),
    (match, open, close) => open + text + close);

mypage.typeSource = (frame, text) => frame.evaluate(value => {
    const mirror = document.querySelector(".sw-edit-panel .fluid-edit-source-mirror");
    mirror.value = value;
    mirror.dispatchEvent(new Event("input", {bubbles: true}));
}, text);

// The layout's markdown edited as source: the view following the block in hand, a widget moved, and free markdown
// added between widgets, and then edited in place
mypage.runSource = async function (frame) {
    if (!(await mypage.readLayout(frame)).editing) {
        await mypage.answerAsLens(frame);
    }
    const closed = await mypage.readLayout(frame);
    smoke.check(!closed.docked && await frame.$eval(".sw-edit-panel", panel => getComputedStyle(panel).display === "none"),
        "Editing does not show the source until it is disclosed", closed);
    await frame.click(".edit-source");
    const docked = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.docked ? layout : null;
    }, 3000);
    const shownBeside = await frame.evaluate(() => {
        const panel = document.querySelector(".sw-edit-panel"), bar = document.querySelector(".sw-edit-resize-bar");
        return getComputedStyle(panel).display !== "none" && getComputedStyle(bar).display !== "none" &&
            panel.getBoundingClientRect().left >= document.body.getBoundingClientRect().right;
    });
    smoke.check(!!docked && docked.panelOutsideBody && shownBeside,
        "Edit source docks the panel beside the page's body, outside it, set off by a resize bar", docked);
    const whole = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        const rebuilt = await frame.evaluate(() => window.swPage.rebuild());
        return layout.sourceTab === "page" && layout.source === rebuilt ? layout : null;
    }, 5000);
    smoke.check(!!whole, "The source shows first the page's whole text, as it would be published", await mypage.readLayout(frame));
    // An edit of the whole text within a material is applied in place, the text shown as the page rebuilds itself
    const pageText = whole.source.replace("building a web held in common", "building a web held in common, live");
    await mypage.typeSource(frame, pageText);
    const applied = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return /held in common, live/.test(layout.header || "") && layout.materials.header.includes("held in common, live") ? layout : null;
    }, 5000);
    const noteHidden = await frame.$eval(".sw-edit-note", note => note.hidden);
    smoke.check(!!applied && noteHidden, "An edit of the page's text within its header is applied in place", await mypage.readLayout(frame));
    // One elsewhere, e.g. its title, is kept as typed, and noted as taking effect once published or reloaded
    const titled = pageText.replace("<title>MyPage</title>", "<title>My own page</title>");
    await mypage.typeSource(frame, titled);
    const held = await smoke.waitFor(async () => {
        const hidden = await frame.$eval(".sw-edit-note", note => note.hidden);
        return !hidden && (await mypage.readLayout(frame)).source === titled;
    }, 3000);
    smoke.check(held, "An edit of its title is kept as typed, and noted as taking effect once published or reloaded", await mypage.readLayout(frame));
    await mypage.typeSource(frame, pageText);
    await smoke.waitFor(() => frame.$eval(".sw-edit-note", note => note.hidden), 3000);
    // A rule added to the page's styles, or beside its split, is applied at once - one in the page's styles over its SFCs'
    // own, whereas one beside the split, which precedes them, gives way to theirs
    const backgroundOf = () => frame.evaluate(() => [getComputedStyle(document.body).backgroundColor,
        getComputedStyle(document.querySelector(".masthead")).outlineColor]);
    const besideSplit = pageText.replace(/(<style id="sw-split">\n)/, "$1        .masthead { outline: 3px solid rgb(1, 2, 3); }\n");
    await mypage.typeSource(frame, besideSplit);
    const splitRule = await smoke.waitFor(async () => (await backgroundOf())[1] === "rgb(1, 2, 3)", 3000);
    smoke.check(splitRule && await frame.$eval(".sw-edit-note", note => note.hidden),
        "A rule added beside the split, as an AI added one, is applied at once", await backgroundOf());
    const styled = besideSplit.replace(/<style id="sw-styles">\s*<\/style>/, "<style id=\"sw-styles\">\nbody { background-color: rgb(144, 238, 144); }\n    </style>");
    await mypage.typeSource(frame, styled);
    const stylesRule = await smoke.waitFor(async () => (await backgroundOf())[0] === "rgb(144, 238, 144)", 3000);
    smoke.check(stylesRule, "A rule added to the page's styles is applied at once, over its SFCs' own", await backgroundOf());
    await mypage.typeSource(frame, pageText);
    await smoke.waitFor(async () => (await backgroundOf())[0] !== "rgb(144, 238, 144)", 3000);

    const tabs = await frame.$$eval(".source-tab", buttons => buttons.map(button => button.dataset.material));
    smoke.check(tabs[0] === "page" && tabs.slice(1).every(tab => tab.startsWith("sfc:")),
        "The source offers the page's whole text, and its SFCs, as tabs - not its constituents", tabs);
    const right = await mypage.readLayout(frame);
    // Note the elements of the right column's widgets, to see whether they survive the column being written again
    const widgetLayers = ["sw.widget.friends", "sw.widget.mixtapes", "sw.widget.guestbook", "sw.widget.trust"];
    await frame.evaluate(layers => {
        const root = fluid.globalInstantiator.rootComponent;
        window.swWidgetsBefore = Object.fromEntries(layers.map(layer => [layer, fluid.queryILSelector(root, layer)]));
    }, widgetLayers);
    // Move the Trust widget to the top of the right column, and add free markdown after it - in the page's whole text
    const blocks = right.materials.right.split("\n\n");
    const moved = [blocks[blocks.length - 1], "Hello **world**", ...blocks.slice(0, -1)].join("\n\n");
    await mypage.typeSource(frame, mypage.withMaterial(right.source, "right", moved));
    const reordered = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.right[0] === "sw.widget.trust" && layout.materials.right === moved ? layout : null;
    }, 5000);
    smoke.check(!!reordered, "A widget moved in the source moves in its column", (await mypage.readLayout(frame)).right);
    const paragraph = await smoke.waitFor(() => frame.evaluate(() => {
        const p = [...document.querySelectorAll(".sw-right > p")].find(one => one.textContent === "Hello world");
        return p ? {editable: p.getAttribute("data-fluid-block"), bold: p.querySelector("strong")?.textContent} : null;
    }), 5000);
    smoke.check(paragraph?.editable === "editable" && paragraph.bold === "world",
        "Free markdown between widgets renders, editable in place", paragraph);
    // How many of each widget's components are those which were there before the column was written again
    const survived = await frame.evaluate(layers => {
        const root = fluid.globalInstantiator.rootComponent;
        return Object.fromEntries(layers.map(layer => [layer, fluid.queryILSelector(root, layer)
            .filter(component => window.swWidgetsBefore[layer].includes(component)).length]));
    }, widgetLayers);
    // Every widget survives - its component is a member of its column's, named by its fluid-id, which a move keeps - so
    // that nothing held by a widget, e.g. an edit in progress in the bio, is lost as its column is written again. Its
    // element, though, may not: the view patches the column's elements in place, by position
    smoke.check(survived["sw.widget.friends"] === 1 && survived["sw.widget.mixtapes"] === 1 && survived["sw.widget.guestbook"] === 1 &&
        survived["sw.widget.trust"] === 2, "Every widget's component survives its column being written again, the one moved among them", survived);

    // Edit it in place
    await frame.evaluate(() => {
        const p = [...document.querySelectorAll(".sw-right > p")].find(one => one.textContent === "Hello world");
        p.focus();
        const text = p.firstChild;
        const range = document.createRange();
        range.setStart(text, 5);
        range.collapse(true);
        document.getSelection().removeAllRanges();
        document.getSelection().addRange(range);
        text.nodeValue = "Hello there ";
        p.dispatchEvent(new InputEvent("input", {bubbles: true, inputType: "insertText", data: "there"}));
    });
    const typed = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.materials.right.includes("Hello there **world**") && layout.source.includes("Hello there **world**") ? layout : null;
    }, 5000);
    smoke.check(!!typed && typed.sourceTab === "page",
        "Text typed in place is written into the column's markdown, and shown in the page's text", (await mypage.readLayout(frame)).materials.right);
    const inDocument = await frame.evaluate(() => document.getElementById("sw-right").textContent);
    smoke.check(inDocument.includes("Hello there **world**"), "The column's material in the document holds it", inDocument);
};

// An edit to the page's SFC, in the source view, applied in place once the editing has rested - the page not reloaded,
// its state kept - and written into the document, so that the page rebuilt holds it
mypage.runSFC = async function (frame) {
    if (!(await mypage.readLayout(frame)).editing) {
        await mypage.answerAsLens(frame);
    }
    const tab = await smoke.waitFor(() => frame.$(".source-tab[data-material=\"sfc:sw.widget.friends\"]"), 3000);
    smoke.check(!!tab, "The source view offers each of the page's SFCs");
    await frame.click(".source-tab[data-material=\"page\"]");
    // A double click on a widget opens its SFC
    await frame.$eval(".friends-card .section-heading", heading => heading.dispatchEvent(new MouseEvent("dblclick", {bubbles: true})));
    const sfcText = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.sourceTab === "sfc:sw.widget.friends" && layout.source?.includes("fluid.def(\"sw.widget.friends\"") ? layout.source : null;
    }, 3000);
    smoke.check(!!sfcText, "A double click on a widget opens its SFC in the source");
    const before = await mypage.readLayout(frame);
    await frame.evaluate(() => {
        window.swNotReloaded = true;
    });
    await mypage.typeSource(frame, sfcText.replace("<h2 class=\"section-heading\">Top Friends</h2>", "<h2 class=\"section-heading\">My Top Friends</h2>"));
    const applied = await smoke.waitFor(() => frame.evaluate(() =>
        [...document.querySelectorAll(".friends-card h2")].some(h2 => h2.textContent.trim() === "My Top Friends")), 8000);
    smoke.check(applied, "An edit to a widget's template in the SFC is applied in place");
    const after = await mypage.readLayout(frame);
    const kept = await frame.evaluate(() => window.swNotReloaded === true);
    smoke.check(kept && after.editing && after.materials.right === before.materials.right && after.split === before.split,
        "The page is not reloaded, and keeps its state - still edited, its layout as it was", {kept, editing: after.editing});
    const rebuilt = await frame.evaluate(() => window.swPage.rebuild());
    smoke.check(rebuilt.includes("<h2 class=\"section-heading\">My Top Friends</h2>") && !rebuilt.includes("<h2 class=\"section-heading\">Top Friends</h2>"),
        "The page rebuilt holds the SFC as edited");
};

// A card of the owner's own, dragged from the palette into a column - its title and body, free markdown, edited in place,
// written into its element's potentia in the column's markdown, and so held by the page rebuilt
mypage.runCard = async function (browser, baseUrl, frame, errors) {
    if (!(await mypage.readLayout(frame)).editing) {
        await mypage.answerAsLens(frame);
    }
    await smoke.waitFor(() => frame.$(".palette-entry[data-layer=\"sw.widget.card\"]"), 3000);
    await frame.evaluate(() => {
        const entry = document.querySelector(".palette-entry[data-layer=\"sw.widget.card\"]");
        const transfer = new DataTransfer();
        entry.dispatchEvent(new DragEvent("dragstart", {bubbles: true, cancelable: true, dataTransfer: transfer}));
        const column = document.querySelector(".sw-left");
        const rect = column.getBoundingClientRect();
        const at = {bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + rect.width / 2, clientY: rect.bottom - 2};
        column.dispatchEvent(new DragEvent("dragover", at));
        column.dispatchEvent(new DragEvent("drop", at));
    });
    const card = await smoke.waitFor(() => frame.evaluate(() => {
        const section = document.querySelector(".sw-left .user-card");
        const paragraph = section?.querySelector(".card-body p");
        // Once its block editor has marked its body, on a later frame
        return section && paragraph?.getAttribute("data-fluid-block") ? {title: section.querySelector(".card-title-input")?.value,
            body: paragraph.textContent, editable: paragraph.getAttribute("data-fluid-block")} : null;
    }), 5000);
    smoke.check(card?.title === "A card" && card.body === "Write here" && card.editable === "editable",
        "A card dragged from the palette renders in its column, its title and body editable in place", card);

    // Edit its title, and its body in place, and leave it
    await frame.evaluate(() => {
        const input = document.querySelector(".sw-left .user-card .card-title-input");
        input.value = "Now playing";
        input.dispatchEvent(new Event("input", {bubbles: true}));
        const paragraph = document.querySelector(".sw-left .user-card .card-body p");
        paragraph.focus();
        paragraph.firstChild.nodeValue = "Floral & Fading on repeat";
        paragraph.dispatchEvent(new InputEvent("input", {bubbles: true, inputType: "insertText", data: "x"}));
    });
    await new Promise(resolve => setTimeout(resolve, 1500));
    await frame.evaluate(() => {
        document.querySelector(".sw-left .user-card .card-body p").blur();
        document.querySelector(".edit-source")?.focus();
    });
    const saved = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return /sw\.widget\.card[^>]*fluid-potentia='[^']*Now playing[^']*Floral &amp; Fading on repeat|sw\.widget\.card[^>]*fluid-potentia='[^']*Floral[^']*Now playing/.test(layout.materials.left) ?
            layout : null;
    }, 5000);
    smoke.check(!!saved, "Its title and body, edited in place, are written into its element in the column's markdown",
        (await mypage.readLayout(frame)).materials.left);

    // The page rebuilt holds the card
    const text = await frame.evaluate(() => window.swPage.rebuild());
    const {page, frame: second} = await mypage.openText(browser, baseUrl, "/packages/social-wiki/pages/mypage-card.html", text, errors);
    const shown = second && await smoke.waitFor(() => second.evaluate(() => {
        const section = document.querySelector(".sw-left .user-card");
        return section ? {title: section.querySelector("h2")?.textContent.trim(), body: section.querySelector(".card-body")?.textContent.trim()} : null;
    }), 15000);
    smoke.check(shown?.title === "Now playing" && shown.body === "Floral & Fading on repeat",
        "The page rebuilt shows the card as edited", shown);
    await page.close();
};

// The blocks of a body rendered just as its component turns over are still marked, and editable. The block editor marks
// them a frame after they render, when the component may be turning over and its members unavailable, so that reading
// them throws - which once left the body rendered afresh with none of its blocks marked, and the widget not editable,
// until the page was reloaded. The binding is driven here as the rendering drives it, with a component whose source
// and renderer cannot be read, as a component turning over's cannot
mypage.runTurnoverBinding = async function (frame, errors) {
    const outcome = await frame.evaluate(() => new Promise(resolve => {
        const container = document.querySelector(".sw-left .user-card .card-body");
        const record = container && fluid.blockEditor.records.get(container);
        if (!record) {
            resolve({error: "no card body being edited"});
        } else {
            const that = record.that;
            const turningOver = new Proxy(that, {
                get: (target, key) => {
                    if (key === "editSource" || key === "renderer") {
                        throw new Error("Cannot read member " + key + " of a component turning over");
                    } else {
                        return target[key];
                    }
                }
            });
            // As the body is rendered afresh, its blocks unmarked
            const paragraphs = [...container.querySelectorAll("p")];
            paragraphs.forEach(p => ["data-fluid-block", "data-fluid-block-index", "contenteditable"].forEach(name => p.removeAttribute(name)));
            let error = null;
            const onError = event => {
                error = event.message;
            };
            window.addEventListener("error", onError);
            fluid.blockEditor.bind(turningOver, container, container.innerHTML, record.blocks, true, record.source, record.renderer);
            requestAnimationFrame(() => requestAnimationFrame(() => {
                window.removeEventListener("error", onError);
                record.that = that;
                resolve({error, marks: paragraphs.map(p => p.getAttribute("data-fluid-block")),
                    editable: paragraphs.map(p => p.getAttribute("contenteditable"))});
            }));
        }
    }));
    smoke.check(!outcome.error && outcome.marks.length > 0 && outcome.marks.every(mark => mark === "editable") &&
        outcome.editable.every(value => value === "true"),
    "Blocks rendered as their component turns over are marked editable, reading nothing from the component", outcome);
    const unavailable = errors.filter(message => /Cannot read member (editSource|renderer)/.test(message));
    smoke.check(unavailable.length === 0, "No block editor reads its component's source whilst it is unavailable", unavailable);
};

// A pause in typing just after a space keeps the space, and the caret. What is typed is committed a moment after the
// typing stops, and the block rendered afresh from its markdown - which drops a space ending a block, so that the text
// rendered once differed from that typed, the caret was not put back, and fell to the block's start
mypage.runTrailingSpace = async function (frame) {
    const selector = ".sw-left .user-card .card-body p";
    await frame.evaluate(selector => {
        const paragraph = document.querySelector(selector);
        paragraph.focus();
        const range = document.createRange();
        range.selectNodeContents(paragraph);
        range.collapse(false);
        document.getSelection().removeAllRanges();
        document.getSelection().addRange(range);
    }, selector);
    const keyboard = frame.page().keyboard;
    await keyboard.type(" and then ");
    // Longer than fluid.blockEditor.liveDelay, and the rendering which follows a commit
    await new Promise(resolve => setTimeout(resolve, 1000));
    await keyboard.type("more");
    await new Promise(resolve => setTimeout(resolve, 1000));
    const typed = await frame.evaluate(selector => {
        const paragraph = document.querySelector(selector);
        const selection = document.getSelection();
        const before = document.createRange();
        before.selectNodeContents(paragraph);
        before.setEnd(selection.focusNode, selection.focusOffset);
        return {text: paragraph.textContent.replace(/\u00a0/g, " "), caret: before.toString().length, length: paragraph.textContent.length};
    }, selector);
    smoke.check(typed.text.endsWith(" and then more") && typed.caret === typed.length,
        "A pause in typing after a space keeps the space, and the caret where the typing left it", typed);
    await frame.evaluate(selector => document.querySelector(selector).blur(), selector);
};

// Signing in is offered by the page itself whenever no one is signed in, whatever widgets it holds - not by the
// guestbook's button alone, since social.wiki's editor asks each page it shows to sign in afresh, and a page may hold no
// guestbook. Whilst someone is signed in, it is not offered
mypage.runSignIn = async function (browser, baseUrl, errors, hydrated) {
    const withoutGuestbook = hydrated.replace("<div fluid-layers=\"sw.widget.guestbook\" fluid-id=\"guestbook-1\"></div>", "");
    const {page, frame} = await mypage.openText(browser, baseUrl, "/packages/social-wiki/pages/mypage-signed-out.html", withoutGuestbook,
        errors, null, "");
    const offered = frame && await smoke.waitFor(() => frame.evaluate(() => {
        const button = document.querySelector(".sign-in-toolbar .sign-in");
        return button ? {text: button.textContent.trim(), guestbook: !!document.querySelector(".login-button")} : null;
    }), 15000);
    smoke.check(offered?.text === "Log in" && !offered.guestbook,
        "Signed out, a page with no guestbook offers to sign in", offered);
    await page.close();
    const signedIn = await mypage.openText(browser, baseUrl, "/packages/social-wiki/pages/mypage-signed-in.html", withoutGuestbook, errors);
    const shown = signedIn.frame && await smoke.waitFor(() => signedIn.frame.evaluate(() =>
        window.sw.profilePage.diagnose().isOwner === true ? {offered: !!document.querySelector(".sign-in-toolbar")} : null), 15000);
    smoke.check(shown && !shown.offered, "Signed in, it does not offer to sign in", shown);
    await signedIn.page.close();
};

// Where a widget dragged into a column lands - before a widget dragged over its top edge, after one dragged over its
// bottom edge, in place of one dragged over its middle, and in the gap nearest one dragged between widgets
mypage.runDropPlacement = async function (frame) {
    if (!(await mypage.readLayout(frame)).editing) {
        await mypage.answerAsLens(frame);
    }
    await smoke.waitFor(() => frame.$(".palette-entry[data-layer=\"sw.widget.message\"]"), 3000);
    // Drag the Message widget over a point of a widget of the right column, as a fraction of its height, reading the caret
    // shown, and drop it there if asked
    const dragOver = (index, fraction, drop) => frame.evaluate((index, fraction, drop) => {
        const entry = document.querySelector(".palette-entry[data-layer=\"sw.widget.message\"]");
        const transfer = new DataTransfer();
        entry.dispatchEvent(new DragEvent("dragstart", {bubbles: true, cancelable: true, dataTransfer: transfer}));
        const widget = [...document.querySelectorAll(".sw-right [fluid-layers^=\"sw.widget.\"]")]
            .filter(element => !element.parentElement.closest("[fluid-layers^=\"sw.widget.\"]"))[index];
        const rect = widget.getBoundingClientRect();
        const at = {bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height * fraction};
        // Dispatched at what is under the point, as a browser would
        const target = document.elementFromPoint(at.clientX, at.clientY) || widget;
        target.dispatchEvent(new DragEvent("dragover", at));
        const caret = document.querySelector(".fluid-block-drop-caret");
        const caretRect = caret?.getBoundingClientRect();
        const shown = caret ? {kind: caret.getAttribute("data-fluid-drop-kind"), above: caretRect.top < rect.top + rect.height / 2} : null;
        if (drop) {
            target.dispatchEvent(new DragEvent("drop", at));
        } else {
            target.dispatchEvent(new DragEvent("dragleave", {bubbles: true, relatedTarget: null}));
            document.dispatchEvent(new DragEvent("dragend"));
        }
        return shown;
    }, index, fraction, drop);
    const before = (await mypage.readLayout(frame)).right;
    const middle = await dragOver(1, 0.5, false);
    smoke.check(middle?.kind === "island", "A widget dragged over the middle of another is shown taking its place", middle);
    const bottom = await dragOver(1, 0.95, false);
    smoke.check(bottom?.kind === "block" && !bottom.above, "Dragged over its bottom edge, it is shown landing after it", bottom);
    // Below the column's last widget, in the room the column keeps beneath it whilst edited
    const below = await frame.evaluate(() => {
        const entry = document.querySelector(".palette-entry[data-layer=\"sw.widget.message\"]");
        const transfer = new DataTransfer();
        entry.dispatchEvent(new DragEvent("dragstart", {bubbles: true, cancelable: true, dataTransfer: transfer}));
        const column = document.querySelector(".sw-right");
        const widgets = [...column.querySelectorAll("[fluid-layers^=\"sw.widget.\"]")].filter(element => !element.parentElement.closest("[fluid-layers^=\"sw.widget.\"]"));
        widgets[widgets.length - 1].scrollIntoView({block: "center"});
        const last = widgets[widgets.length - 1].getBoundingClientRect();
        const x = last.left + last.width / 2, y = last.bottom + 40;
        const target = document.elementFromPoint(x, y);
        const at = {bubbles: true, cancelable: true, dataTransfer: transfer, clientX: x, clientY: y};
        const dragover = new DragEvent("dragover", at);
        target.dispatchEvent(dragover);
        const caret = document.querySelector(".fluid-block-drop-caret");
        const shown = {inColumn: column.contains(target), accepted: dragover.defaultPrevented, kind: caret?.getAttribute("data-fluid-drop-kind"),
            afterLast: caret ? caret.getBoundingClientRect().top >= last.bottom - 1 : false};
        document.dispatchEvent(new DragEvent("dragend"));
        return shown;
    });
    smoke.check(below.inColumn && below.accepted && below.kind === "block" && below.afterLast,
        "Dragged below a column's last widget, it is shown landing after it", below);
    const top = await dragOver(1, 0.05, true);
    smoke.check(top?.kind === "block" && top.above, "Dragged over its top edge, it is shown landing before it", top);
    const dropped = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.right.length === before.length + 1 ? layout.right : null;
    }, 5000);
    smoke.check(dropped && dropped[1] === "sw.widget.message" && dropped[2] === before[1],
        "Dropped over its top edge, it lands before it", {before, after: dropped});
};

// The grip of a widget: clicked, it selects the widget; dragged within the page, it moves the widget rather than copying
// it - within its column, and into the other
mypage.runGripMove = async function (frame) {
    const layoutNow = () => mypage.readLayout(frame);
    const clicked = await frame.evaluate(() => {
        const widget = document.querySelector(".sw-right [fluid-layers=\"sw.widget.mixtapes\"]");
        widget.dispatchEvent(new PointerEvent("pointerover", {bubbles: true}));
        document.querySelector(".fluid-block-grip").dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true}));
        return {selected: widget.hasAttribute("data-fluid-block-selected"),
            count: document.querySelectorAll("[data-fluid-block-selected]").length};
    });
    smoke.check(clicked.selected && clicked.count === 1, "Clicking a widget's grip selects the widget", clicked);
    // Drag a widget by its grip from one column, and drop it over the bottom edge of the last widget of a column
    // - or over the middle of the widget at `onto`, should it be given
    const gripDrag = (fromSelector, toColumn, onto) => frame.evaluate((fromSelector, toColumn, onto) => {
        const topLevel = column => [...document.querySelectorAll(column + " [fluid-layers^=\"sw.widget.\"]")]
            .filter(element => !element.parentElement.closest("[fluid-layers^=\"sw.widget.\"]"));
        const widget = document.querySelector(fromSelector);
        const id = widget.getAttribute("fluid-id");
        widget.dispatchEvent(new PointerEvent("pointerover", {bubbles: true}));
        const grip = document.querySelector(".fluid-block-grip");
        const dataTransfer = new DataTransfer();
        grip.dispatchEvent(new DragEvent("dragstart", {bubbles: true, cancelable: true, dataTransfer}));
        const last = onto === undefined ? topLevel(toColumn).pop() : topLevel(toColumn)[onto];
        last.scrollIntoView({block: "center"});
        const rect = last.getBoundingClientRect();
        const at = {bubbles: true, cancelable: true, dataTransfer, clientX: rect.left + rect.width / 2,
            clientY: onto === undefined ? rect.bottom - 3 : rect.top + rect.height / 2};
        const target = document.elementFromPoint(at.clientX, at.clientY) || last;
        const over = new DragEvent("dragover", at);
        target.dispatchEvent(over);
        const effect = dataTransfer.dropEffect;
        target.dispatchEvent(new DragEvent("drop", at));
        grip.dispatchEvent(new DragEvent("dragend", {bubbles: true}));
        return {id, effect};
    }, fromSelector, toColumn, onto);
    const before = await layoutNow();
    const within = await gripDrag(".sw-right [fluid-layers=\"sw.widget.friends\"]", ".sw-right");
    const movedWithin = await smoke.waitFor(async () => {
        const layout = await layoutNow();
        return layout.right[layout.right.length - 1] === "sw.widget.friends" ? layout : null;
    }, 5000);
    const countOf = (layers, layer) => layers.filter(one => one === layer).length;
    // A drag made by script carries no drop effect, so that the move is checked by its outcome alone
    smoke.check(!!movedWithin && movedWithin.right.length === before.right.length &&
        countOf(movedWithin.right, "sw.widget.friends") === countOf(before.right, "sw.widget.friends") &&
        movedWithin.materials.right.includes(`fluid-id="${within.id}"`),
    "A widget dragged by its grip within its column is moved there, keeping its id - not copied", {within, before: before.right, after: movedWithin?.right});
    const across = await gripDrag(`.sw-left [fluid-layers="${before.left[before.left.length - 1]}"]`, ".sw-right");
    const movedAcross = await smoke.waitFor(async () => {
        const layout = await layoutNow();
        return layout.right.length === before.right.length + 1 ? layout : null;
    }, 5000);
    smoke.check(!!movedAcross && movedAcross.left.length === before.left.length - 1 && !movedAcross.materials.left.includes(`fluid-id="${across.id}"`),
        "A widget dragged by its grip into the other column is moved there, and removed from its own", {across, before, after: movedAcross});
    // Dropped onto another widget, the two change places
    const beforeSwap = await layoutNow();
    const [first, second] = beforeSwap.right;
    await gripDrag(`.sw-right [fluid-layers="${first}"]`, ".sw-right", 1);
    const swapped = await smoke.waitFor(async () => {
        const layout = await layoutNow();
        return layout.right[0] === second && layout.right[1] === first ? layout : null;
    }, 5000);
    smoke.check(first !== second && !!swapped && swapped.right.length === beforeSwap.right.length,
        "A widget dragged by its grip onto another changes places with it", {before: beforeSwap.right, after: (await layoutNow()).right});
};

// An element which is not rich text styled from the bar shown over it, and the panel closed
mypage.runStyles = async function (frame) {
    if (!(await mypage.readLayout(frame)).editing) {
        await mypage.answerAsLens(frame);
    }
    const heading = ".sw-right [fluid-id=\"friends-1\"] h2";
    await smoke.waitFor(() => frame.$(heading), 3000);
    await frame.click(heading);
    const bar = await smoke.waitFor(() => frame.evaluate(() => {
        const element = document.querySelector(".sw-style-bar");
        return element && !element.hidden ? element.querySelector(".sw-style-target").title : null;
    }), 3000);
    smoke.check(bar === ".sw-right [fluid-id=\"friends-1\"] > section.card > h2.section-heading" ||
        /^\.sw-right \[fluid-id="friends-1"\] > .*h2/.test(bar || ""), "A heading of a widget clicked on is chosen, the style bar shown over it", bar);
    const styled = await frame.evaluate(heading => {
        const set = (selector, value) => {
            const input = document.querySelector(".sw-style-bar " + selector);
            input.value = value;
            input.dispatchEvent(new Event("input", {bubbles: true}));
        };
        set(".sw-style-color", "#ff0000");
        set(".sw-style-font", document.querySelector(".sw-style-bar .sw-style-font").options[2].value);
        return {colour: getComputedStyle(document.querySelector(heading)).color, font: getComputedStyle(document.querySelector(heading)).fontFamily,
            styles: window.swPage.readStyles(), rebuilt: window.swPage.rebuild()};
    }, heading);
    smoke.check(styled.colour === "rgb(255, 0, 0)" && /Georgia/.test(styled.font), "Its colour and font, chosen from the bar, apply at once", styled);
    smoke.check(/friends-1[^\n]*\{ color: #ff0000; font-family: Georgia/.test(styled.styles) && styled.rebuilt.includes("<style id=\"sw-styles\">") &&
        styled.rebuilt.includes("color: #ff0000"), "They are written as a rule of the page's styles, which the page rebuilt holds", styled.styles);
    await frame.evaluate(() => document.querySelector(".sw-style-bar [data-command=\"clear\"]").click());
    const cleared = await frame.evaluate(heading => ({styles: window.swPage.readStyles(), colour: getComputedStyle(document.querySelector(heading)).color}), heading);
    smoke.check(!cleared.styles.includes("friends-1") && cleared.colour !== "rgb(255, 0, 0)", "Clear removes them", cleared);

    if (!(await mypage.readLayout(frame)).docked) {
        await frame.click(".edit-source");
    }
    // "Ask me anything", popped out from the sparkles at the panel's foot - loaded from Infusion's own as it is first opened,
    // its assistant conversing about the page. Nothing is sent to a model
    await frame.click(".sw-edit-ai-toggle");
    const asked = await smoke.waitFor(() => frame.evaluate(() => {
        const ai = document.querySelector(".sw-edit-panel .sw-edit-ai");
        return ai && !ai.hidden && ai.querySelector("textarea.ask-anything-direction") && ai.getBoundingClientRect().height > 100 &&
            window.sw.profilePage.ai.assistant ? {height: ai.getBoundingClientRect().height} : null;
    }), 15000);
    smoke.check(!!asked, "The sparkles open Ask me anything in the panel, beneath the source", asked);
    const workspace = await frame.evaluate(() => {
        const page = fluid.queryILSelector(fluid.globalInstantiator.rootComponent, "sw.profilePage");
        const edit = window.sw.profilePage.ai.editOf(Array.isArray(page) ? page[0] : page);
        return {path: edit.targetPath, blocks: edit.blocks.length, source: !!edit.source && typeof edit.source.getText === "function"};
    }).catch(error => ({error: error.message}));
    smoke.check(workspace.blocks === 3 && /\.(md|css|vue)$/.test(workspace.path) && workspace.source,
        "Its assistant sees the page's source view, the path of what it shows, and the blocks holding its widgets", workspace);
    // Once a password is entered, the focus moves to the request - the token is derived locally, and nothing is sent
    const needsPassword = await frame.evaluate(() => {
        const form = document.querySelector(".sw-edit-ai .ask-anything-login");
        return !!form && !form.classList.contains("ask-anything-hidden");
    });
    if (needsPassword) {
        await frame.type(".sw-edit-ai .ask-anything-password", "not-a-real-password");
        await frame.click(".sw-edit-ai .ask-anything-login button[type=submit]");
        const focused = await smoke.waitFor(() => frame.evaluate(() => document.activeElement?.classList.contains("ask-anything-direction")), 5000);
        smoke.check(focused, "Once a password is entered, the focus moves to the request", await frame.evaluate(() => document.activeElement?.className));
    }
    await frame.click(".sw-edit-ai-toggle");
    const hidden = await frame.evaluate(() => document.querySelector(".sw-edit-panel .sw-edit-ai").hidden);
    smoke.check(hidden, "The sparkles close it again", hidden);
    // The source view's key bindings beyond CodeMirror's own - Ctrl-K kills to the end of the line, Ctrl-Backspace deletes
    // it - in the bio's source view, whose text is restored after
    const bioView = () => frame.evaluate(() => {
        const view = fluid.codemirror6.EditorView.findFromDOM(document.querySelector(".bio-source-pane .cm-editor"));
        return view ? view.state.doc.toString() : null;
    });
    await smoke.waitFor(() => frame.$(".bio-source-pane .cm-editor"), 5000);
    const bioBefore = await bioView();
    smoke.check(bioBefore !== null, "The bio's source view is shown whilst the page is edited, in its widget in a column");
    await frame.evaluate(() => {
        const view = fluid.codemirror6.EditorView.findFromDOM(document.querySelector(".bio-source-pane .cm-editor"));
        view.focus();
        view.dispatch({changes: {from: 0, to: view.state.doc.length, insert: "one two three\nsecond line\nthird line"}, selection: {anchor: 4}});
    });
    const page = frame.page();
    await page.keyboard.down("Control");
    await page.keyboard.press("k");
    await page.keyboard.up("Control");
    const killed = await smoke.waitFor(async () => await bioView() === "one \nsecond line\nthird line", 3000);
    smoke.check(killed, "Ctrl-K in a source view kills to the end of the line", await bioView());
    await page.keyboard.down("Control");
    await page.keyboard.press("Backspace");
    await page.keyboard.up("Control");
    const deleted = await smoke.waitFor(async () => await bioView() === "second line\nthird line", 3000);
    smoke.check(deleted, "Ctrl-Backspace deletes the whole line", await bioView());
    await frame.evaluate(text => {
        const view = fluid.codemirror6.EditorView.findFromDOM(document.querySelector(".bio-source-pane .cm-editor"));
        view.dispatch({changes: {from: 0, to: view.state.doc.length, insert: text}});
    }, bioBefore || "");
    await frame.click(".sw-edit-close");
    const undocked = await smoke.waitFor(async () => !(await mypage.readLayout(frame)).docked, 3000);
    smoke.check(undocked, "Closing the panel withdraws it", await mypage.readLayout(frame));
};

// The owner's name edited in the masthead; a widget copied and pasted onto another, and dragged out by its grip
mypage.runWidgetGestures = async function (frame) {
    if (!(await mypage.readLayout(frame)).editing) {
        await mypage.answerAsLens(frame);
    }
    smoke.check(!(await frame.$(".adopt-page")), "The page's owner is not offered to adopt it");
    const input = await smoke.waitFor(() => frame.$(".masthead .page-name-input"), 3000);
    smoke.check(!!input, "Whilst the page is edited, the name in its masthead is edited in place");
    await frame.evaluate(() => {
        const field = document.querySelector(".masthead .page-name-input");
        field.value = "Ada Lovelace";
        field.dispatchEvent(new Event("input", {bubbles: true}));
    });
    const named = await smoke.waitFor(() => frame.evaluate(() => document.querySelector(".profile-name-input")?.value === "Ada Lovelace"), 3000);
    smoke.check(named, "It writes the profile's name, as the name in About me does");
    // The profile is committed as its owner leaves the field, not after a pause in their typing - each commit of it is a
    // post, and a deletion of its predecessors, which the data guard confirms
    const remoteName = () => frame.evaluate(() => {
        const found = fluid.queryILSelector(fluid.globalInstantiator.rootComponent, "sw.profilePage");
        const remote = fluid.peekMember(Array.isArray(found) ? found[0] : found, "graffitiRemote.profile");
        return fluid.isUnavailable(remote) ? null : remote?.selected?.value?.name ?? null;
    });
    await new Promise(resolve => setTimeout(resolve, 2500));
    const pausedName = await remoteName();
    smoke.check(pausedName !== "Ada Lovelace", "An edit of the name is not committed whilst its field is still being edited", pausedName);
    await frame.evaluate(() => {
        const field = document.querySelector(".masthead .page-name-input");
        field.focus();
        field.blur();
    });
    const committedName = await smoke.waitFor(async () => await remoteName() === "Ada Lovelace", 5000);
    smoke.check(committedName, "Leaving the field commits it", await remoteName());
    // A profile read back may carry fields the data guard stamped on it, which are not carried into the one replacing it
    const filtered = await frame.evaluate(() => window.sw.graffiti.schemaFields({name: "x", "via site": {id: "y"}, time: 1, bio: ""},
        window.sw.profilePage.profileSchema("did:local:b3duZXI")));
    smoke.check(JSON.stringify(filtered) === JSON.stringify({name: "x", time: 1, bio: ""}),
        "Only the fields the profile's schema names are written - none the data guard stamped", filtered);

    // The page addressed for an account, as the shared site MyPage is, e.g. mypage?/alice.graffiti.actor, shows that
    // account's, rather than the owner written in it - and the written one once more without an address
    const addressed = await frame.evaluate(async () => {
        const found = fluid.queryILSelector(fluid.globalInstantiator.rootComponent, "sw.profilePage");
        const page = Array.isArray(found) ? found[0] : found;
        const written = fluid.peekMember(page, "owner");
        window.address = "did:local:someone-else";
        window.dispatchEvent(new Event("addresschange"));
        await new Promise(resolve => setTimeout(resolve, 300));
        const named = fluid.peekMember(page, "owner");
        const linkShown = document.querySelector(".my-page-link")?.getAttribute("href") || null;
        window.address = undefined;
        window.dispatchEvent(new Event("addresschange"));
        await new Promise(resolve => setTimeout(resolve, 100));
        const link = document.querySelector(".my-page-link")?.getAttribute("href") || null;
        return {written, named, after: fluid.peekMember(page, "owner"), link, linkShown, signedIn: fluid.peekMember(page, "sessionActor")};
    });
    smoke.check(addressed.named === "did:local:someone-else" && addressed.after === addressed.written,
        "The page's address names whose page it is, as the shared MyPage's does, or else the owner written in it", addressed);
    smoke.check(!addressed.signedIn || (/^#\/v\?\/mypage\?\//.test(addressed.linkShown || "") && !addressed.link),
        "Viewing another's page, a signed-in visitor is offered a link to their own", addressed);

    // The layers of a widget dropped in from outside, e.g. from a tldraw arena, as the block editor announces them, are
    // added to the page as SFCs of its own - but not one of its own widgets', which it imports
    const dropped = await frame.evaluate(async () => {
        const aboutBefore = window.swPage.sfcElement("sw.widget.about")?.outerHTML || null;
        const sfc = "<script>\nfluid.def(\"sw.test.dropped\", {$layers: \"fluid.component\"});\n</" + "script>";
        document.querySelector(".sw-right").dispatchEvent(new CustomEvent("fluid-block-edit-files", {bubbles: true, detail: JSON.stringify({files: [
            {layer: "sw.test.dropped", kind: "sfc", text: sfc, pageDiffers: false},
            {layer: "sw.widget.about", kind: "sfc", text: "<script></" + "script>", pageDiffers: false}
        ]})}));
        await new Promise(resolve => setTimeout(resolve, 200));
        const text = window.swPage.rebuild();
        return {added: !!window.swPage.sfcElement("sw.test.dropped"), inText: text.includes("<fluid-sfc layer=\"sw.test.dropped\""),
            aboutUnchanged: (window.swPage.sfcElement("sw.widget.about")?.outerHTML || null) === aboutBefore};
    });
    smoke.check(dropped.added && dropped.inText && dropped.aboutUnchanged,
        "A widget dropped in from outside brings its layers into the page as SFCs, but not those of the page's own widgets", dropped);

    // A widget dragged in from a tldraw arena, as PTF, its layer generated there - which is published with the page
    const arenaPTF = require("fs").readFileSync(require("path").join(__dirname, "fixtures/colourBox.ptf"), "utf8");
    const arenaDrop = await frame.evaluate(async ptf => {
        const sent = [];
        const emit = window.emit;
        window.emit = (name, payload) => {
            sent.push({name, html: payload?.html});
            return emit(name, payload);
        };
        const column = document.querySelector(".sw-right");
        const last = [...column.querySelectorAll("[fluid-layers][fluid-id]")].pop();
        const rect = last.getBoundingClientRect();
        const transfer = new DataTransfer();
        transfer.setData("application/x-ptf", ptf);
        const at = {bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + 10, clientY: rect.bottom + 20};
        column.dispatchEvent(new DragEvent("dragover", at));
        column.dispatchEvent(new DragEvent("drop", at));
        await new Promise(resolve => setTimeout(resolve, 2500));
        window.emit = emit;
        const lastSent = sent.filter(one => one.name === "sw-infusion-live-source").pop()?.html || "";
        return {rendered: !!document.querySelector(".colourbox"), inline: !!window.swPage.sfcElement("fluid.demos.colourBox"),
            island: lastSent.includes("fluid-layers=\"fluid.demos.colourBox\""), sfcSent: lastSent.includes("<fluid-sfc layer=\"fluid.demos.colourBox\"")};
    }, arenaPTF);
    smoke.check(arenaDrop.rendered && arenaDrop.inline && arenaDrop.island && arenaDrop.sfcSent,
        "A widget dragged in from a tldraw arena renders, and its layer is sent to the lens with the page", arenaDrop);

    // An edit to the page's own text, e.g. its header, is sent, rebuilt, to the lens previewing it - which takes it as its
    // draft, so that it is kept on refreshing the preview
    const sent = await frame.evaluate(async () => {
        window.swSent = [];
        const emit = window.emit;
        window.emit = (name, payload) => {
            window.swSent.push({name, html: payload?.html});
            return emit(name, payload);
        };
        const found = fluid.queryILSelector(fluid.globalInstantiator.rootComponent, "sw.profilePage");
        const page = Array.isArray(found) ? found[0] : found;
        const header = fluid.peekMember(page, "materials").header;
        window.sw.profilePage.setMaterial(page, "header", header.replace("building a web held in common", "building a web held in common, here"));
        await new Promise(resolve => setTimeout(resolve, 1500));
        return window.swSent.filter(one => one.name === "sw-infusion-live-source").map(one => one.html.includes("held in common, here"));
    });
    smoke.check(sent.length === 1 && sent[0], "An edit to the page's own text is sent, rebuilt, to the lens previewing it", sent);

    // An image dropped onto the picture of About me, a widget in a column, is taken by the widget alone - not also placed
    // in the column's markdown
    const leftBefore = (await mypage.readLayout(frame)).materials.left;
    await frame.evaluate(pngBase64 => {
        const bytes = Uint8Array.from(atob(pngBase64), char => char.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], "picture.png", {type: "image/png"}));
        const avatar = document.querySelector(".sw-left .avatar");
        const rect = avatar.getBoundingClientRect();
        const at = {bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2};
        avatar.dispatchEvent(new DragEvent("dragover", at));
        avatar.dispatchEvent(new DragEvent("drop", at));
    }, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==");
    const pictured = await smoke.waitFor(() => frame.evaluate(() => document.querySelector(".sw-left .avatar img")?.src.startsWith("data:image/png")), 5000);
    await new Promise(resolve => setTimeout(resolve, 1500));
    const leftAfter = (await mypage.readLayout(frame)).materials.left;
    smoke.check(pictured && leftAfter === leftBefore, "An image dropped onto the picture of About me becomes the picture, and is not also placed in its column",
        {pictured, leftAfter});

    // Copy the Top friends widget, selected, and paste it onto the Guestbook, selected
    const rightLayers = () => mypage.readLayout(frame).then(layout => layout.right);
    const before = await rightLayers();
    const copied = await frame.evaluate(() => {
        const friends = document.querySelector(".sw-right [fluid-layers=\"sw.widget.friends\"]");
        friends.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        document.activeElement?.blur();
        const clipboardData = new DataTransfer();
        document.body.dispatchEvent(new ClipboardEvent("copy", {bubbles: true, cancelable: true, clipboardData}));
        return clipboardData.getData("text/plain");
    });
    smoke.check(/^MIME-Version|Content-Type: multipart/.test(copied) && copied.includes("sw.widget.friends"),
        "Ctrl-C on a selected widget copies it as PTF", copied.substring(0, 80));
    await frame.evaluate(text => {
        const guestbook = document.querySelector(".sw-right [fluid-layers=\"sw.widget.guestbook\"]");
        guestbook.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        const clipboardData = new DataTransfer();
        clipboardData.setData("text/plain", text);
        document.body.dispatchEvent(new ClipboardEvent("paste", {bubbles: true, cancelable: true, clipboardData}));
    }, copied);
    const pasted = await smoke.waitFor(async () => {
        const after = await rightLayers();
        return !after.includes("sw.widget.guestbook") && after.filter(layer => layer === "sw.widget.friends").length === 2 ? after : null;
    }, 5000);
    smoke.check(!!pasted, "Ctrl-V onto a selected widget puts the widget copied in its place", {before, after: await rightLayers()});

    // Delete removes only the widget last pressed on, though one was pressed on before in another column, and in the
    // header - and Ctrl-Z, outside any field, restores it
    const layoutNow = () => mypage.readLayout(frame);
    const beforeDelete = await layoutNow();
    await frame.evaluate(() => {
        document.querySelector(".masthead [fluid-layers=\"sw.widget.name\"]").dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        document.querySelector(".sw-left [fluid-layers=\"sw.widget.about\"] .section-heading").dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        document.querySelector(".sw-right [fluid-layers=\"sw.widget.mixtapes\"] .section-heading").dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        document.activeElement?.blur();
    });
    const selectedCount = await frame.evaluate(() => document.querySelectorAll("[data-fluid-block-selected]").length);
    smoke.check(selectedCount === 1, "One widget is selected in the page, the one last pressed on", selectedCount);
    await frame.page().keyboard.press("Delete");
    const deleted = await smoke.waitFor(async () => {
        const layout = await layoutNow();
        return !layout.right.includes("sw.widget.mixtapes") ? layout : null;
    }, 3000);
    smoke.check(!!deleted && deleted.left.includes("sw.widget.about") && deleted.materials.header === beforeDelete.materials.header,
        "Delete removes only it - not those pressed on before in another column, or in the header", deleted);
    const canUndo = await frame.$eval(".history-undo", button => !button.disabled);
    await frame.page().keyboard.down("Control");
    await frame.page().keyboard.press("z");
    await frame.page().keyboard.up("Control");
    const restored = await smoke.waitFor(async () => {
        const layout = await layoutNow();
        return JSON.stringify(layout.right) === JSON.stringify(beforeDelete.right) ? layout : null;
    }, 3000);
    smoke.check(canUndo && !!restored, "Ctrl-Z restores it, in its place in its column", {canUndo, before: beforeDelete.right, right: (await layoutNow()).right});
    await frame.page().keyboard.down("Control");
    await frame.page().keyboard.press("y");
    await frame.page().keyboard.up("Control");
    const redone = await smoke.waitFor(async () => !(await layoutNow()).right.includes("sw.widget.mixtapes"), 3000);
    smoke.check(redone, "Ctrl-Y deletes it again", (await layoutNow()).right);
    await frame.evaluate(() => document.querySelector(".history-undo").click());
    const undoneAgain = await smoke.waitFor(async () => (await layoutNow()).right.includes("sw.widget.mixtapes"), 3000);
    smoke.check(undoneAgain, "The toolbar's Undo restores it too", (await layoutNow()).right);

    // The grip shown over a widget drags it out as PTF
    const dragged = await frame.evaluate(() => {
        const widget = document.querySelector(".sw-right [fluid-layers=\"sw.widget.mixtapes\"]");
        widget.dispatchEvent(new PointerEvent("pointerover", {bubbles: true}));
        const grip = document.querySelector(".fluid-block-grip");
        const shown = grip && !grip.hidden ? {grip: grip.getBoundingClientRect(), widget: widget.getBoundingClientRect()} : null;
        const dataTransfer = new DataTransfer();
        grip?.dispatchEvent(new DragEvent("dragstart", {bubbles: true, cancelable: true, dataTransfer}));
        return {shown: !!shown && Math.abs(shown.grip.top - shown.widget.top) < 2 && Math.abs(shown.grip.left - shown.widget.left) < 2,
            ptf: dataTransfer.getData("application/x-ptf")};
    });
    smoke.check(dragged.shown && dragged.ptf.includes("sw.widget.mixtapes"),
        "A grip shown at a widget's upper left drags it out as PTF", {shown: dragged.shown, ptf: dragged.ptf.substring(0, 60)});
    const dismissed = await frame.evaluate(() => {
        const widget = document.querySelector(".sw-right [fluid-layers=\"sw.widget.mixtapes\"]");
        widget.dispatchEvent(new PointerEvent("pointerover", {bubbles: true}));
        const grip = document.querySelector(".fluid-block-grip");
        const shownFirst = !grip.hidden;
        document.querySelector(".sw-right").dispatchEvent(new PointerEvent("pointerleave", {relatedTarget: document.body}));
        const leftColumn = grip.hidden;
        widget.dispatchEvent(new PointerEvent("pointerover", {bubbles: true}));
        window.dispatchEvent(new Event("scroll"));
        return {shownFirst, leftColumn, scrolled: grip.hidden};
    });
    smoke.check(dismissed.shownFirst && dismissed.leftColumn && dismissed.scrolled,
        "The grip is dismissed as the pointer leaves the column, and as the page scrolls", dismissed);
    await mypage.runGripMove(frame);
    // The palette has a row of its own, and the toolbar's commands one beneath it, however wide the page
    await frame.page().setViewport({width: 1800, height: 900});
    const rows = await frame.evaluate(() => {
        const palette = document.querySelector(".palette-row").getBoundingClientRect();
        const undo = document.querySelector(".history-undo").getBoundingClientRect();
        return {paletteBottom: palette.bottom, undoTop: undo.top};
    });
    await frame.page().setViewport({width: 800, height: 600});
    smoke.check(rows.undoTop >= rows.paletteBottom, "Undo, Redo and the other commands are on a row beneath the palette, however wide the page", rows);
};

// A visitor, signed in, is offered to adopt the page rather than to edit it - a copy of it, with them as its owner, handed
// to the Edit lens as the draft of a new site
mypage.runAdopt = async function (browser, baseUrl, errors, hydrated) {
    const {page, frame} = await mypage.openText(browser, baseUrl, "/packages/social-wiki/pages/mypage-visitor.html", hydrated, errors, null, "visitor");
    const offered = frame && await smoke.waitFor(() => frame.$(".adopt-page"), 10000);
    // Even with an Edit lens behind it, the page is not edited live by one who is not its owner
    const editedByVisitor = frame && await mypage.answerAsLens(frame);
    smoke.check(!!offered && !editedByVisitor, "A visitor signed in is offered to adopt the page, and not to edit it");
    await frame.evaluate(() => {
        window.navigate = to => {
            window.swNavigatedTo = to;
        };
    });
    await frame.click(".adopt-page");
    const handed = await smoke.waitFor(() => frame.evaluate(() => {
        const to = window.swNavigatedTo;
        const match = to && /^#\/e(\?.*)$/.exec(to);
        const {params, address} = match ? window.route.parseQuery(match[1]) : {};
        const draft = params?.get("draft") || "";
        return to ? {address: address ?? null, path: params?.get("path"), draftIsAdopted: draft === window.swPage.adopted,
            owner: (/<script type="application\/json" id="sw-owner">([^<]*)<\/script>/.exec(draft) || [])[1]} : null;
    }), 3000);
    smoke.check(handed && handed.draftIsAdopted && handed.owner === "\"did:local:dmlzaXRvcg\"" && !handed.address && handed.path === "code",
        "Adopting it hands the Edit lens a copy of it owned by the visitor, as the draft of a site they will name", handed);
    await page.close();
};

// The page published, its modules named at a CDN - the CDN answered from this checkout, so that nothing is fetched from
// the network - and previewed with the host's overrides of its modules, as a host on the developer's machine names them
mypage.runPublished = async function (browser, baseUrl, errors) {
    const cdn = "https://cdn.jsdelivr.net/gh/fluid-project/infusion-6@0.0.0-test/";
    const packageCdn = "https://cdn.jsdelivr.net/gh/fluid-project/infusion-6@social-wiki-0.0.0-test/packages/social-wiki/";
    const componentsCdn = "https://cdn.jsdelivr.net/gh/fluid-project/infusion-6@fluid-components-0.0.0-test/packages/fluid-components/";
    const markdownIt = "https://cdn.jsdelivr.net/npm/markdown-it@0.0.0-test/dist/markdown-it.min.js";
    const pageFile = path.join(harness.infusionRoot, mypage.pagePath);
    const standard = fs.readFileSync(pageFile, "utf8");
    const published = await inlineSFCs(publishPage(standard, {cdn, packageCdn, componentsCdn, markdownIt, owner: "did:local:b3duZXI"}),
        written => fs.promises.readFile(hydrate.resolve(written, path.dirname(pageFile)), "utf8"), {sfcs: false});
    const byModule = !/(src|href)="\/(src|packages|node_modules|socialwiki)\//.test(published) && !/<script[^>]*(data-sw-harness|data-sw-inline)/.test(published) &&
        published.includes("<fluid-import src=\"%social-wiki/sfc/sw-profilePage.vue\">") && published.includes(cdn + "src/framework/core/js/FluidBoot.js") &&
        published.includes(`<fluid-module id="social-wiki" src="${packageCdn}"`) &&
        published.includes(`<fluid-module id="fluid-components" src="${componentsCdn}"`) &&
        published.includes("<script type=\"application/json\" id=\"sw-owner\">\"did:local:b3duZXI\"</script>");
    smoke.check(byModule, "Published, the page names its modules at a CDN, and its SFCs by module");
    // The host, on this machine, overrides both modules with this checkout
    harness.serveText("/moduleOverrides.json5", JSON.stringify([
        {moduleName: "infusion-6", baseDir: baseUrl},
        {moduleName: "social-wiki", baseDir: baseUrl + "packages/social-wiki/"},
        {moduleName: "fluid-components", baseDir: baseUrl + "packages/fluid-components/"}
    ]));
    const fromCdn = [];
    const prepare = async page => {
        // At the top level, where social.wiki never runs a page, the harness's kernel only copies it into a frame
        await page.evaluateOnNewDocument(() => {
            if (window.top === window) {
                window.fluidSuppressBoot = true;
            }
        });
        await page.setRequestInterception(true);
        page.on("request", request => {
            const url = request.url();
            const local = url.startsWith(cdn) ? path.join(harness.infusionRoot, url.substring(cdn.length)) :
                url.startsWith(packageCdn) ? path.join(harness.infusionRoot, "packages/social-wiki", url.substring(packageCdn.length)) :
                    url.startsWith(componentsCdn) ? path.join(harness.infusionRoot, "packages/fluid-components", url.substring(componentsCdn.length)) :
                        url === markdownIt ? path.join(harness.infusionRoot, "node_modules/markdown-it/dist/markdown-it.min.js") : null;
            if (local) {
                fromCdn.push(url);
                request.respond({status: 200, contentType: "text/javascript; charset=utf-8", headers: {"Access-Control-Allow-Origin": "*"},
                    body: fs.readFileSync(local, "utf8")});
            } else {
                request.continue();
            }
        });
    };
    const {page, frame} = await mypage.openText(browser, baseUrl, "/packages/social-wiki/pages/mypage-published.html", published, errors, prepare);
    const built = frame && await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.left.length === 3 && layout.right.length === 3 ? layout : null;
    }, 15000);
    const modules = frame && await frame.evaluate(() => Object.fromEntries(Object.entries(fluid.module.modules).map(([name, record]) => [name, record.url])));
    smoke.check(!!built, "Published, it boots and builds its layout", built);
    const checkout = baseUrl.replace(/\/$/, "");
    const overridden = modules && modules["infusion-6"] === checkout && modules["social-wiki"] === checkout + "/packages/social-wiki" &&
        modules["fluid-components"] === checkout + "/packages/fluid-components";
    smoke.check(overridden, "Its modules are overridden by the host's checkouts", modules);
    smoke.check(fromCdn.every(url => url === cdn + "src/framework/core/js/FluidBoot.js" || url === markdownIt),
        "Of its modules, only the bootstrap at the CDN is fetched, which hands over to the checkout's", fromCdn);
    // An SFC it imports, opened by a double click on its widget, and edited, becomes the page's own
    await mypage.answerAsLens(frame);
    await smoke.waitFor(() => frame.$(".friends-card .section-heading"), 5000);
    await frame.$eval(".friends-card .section-heading", heading => heading.dispatchEvent(new MouseEvent("dblclick", {bubbles: true})));
    const opened = await smoke.waitFor(async () => {
        const layout = await mypage.readLayout(frame);
        return layout.sourceTab === "sfc:sw.widget.friends" && layout.docked && layout.source?.includes("fluid.def(\"sw.widget.friends\"") ? layout.source : null;
    }, 5000);
    smoke.check(!!opened, "A double click on a widget whose SFC is imported opens it, fetched from its module");
    await mypage.typeSource(frame, (opened || "").replace(">Top Friends</h2>", ">Friends of mine</h2>"));
    const owned = await smoke.waitFor(() => frame.evaluate(() =>
        [...document.querySelectorAll(".friends-card h2")].some(h2 => h2.textContent.trim() === "Friends of mine") ? window.swPage.rebuild() : null), 8000);
    const ownCopy = !!owned && owned.includes("<fluid-sfc layer=\"sw.widget.friends\">") && owned.includes(">Friends of mine</h2>") &&
        !owned.includes("<fluid-import src=\"%social-wiki/sfc/sw-widget-friends.vue\">") && owned.includes("<fluid-import src=\"%social-wiki/sfc/sw-widget-guestbook.vue\">");
    smoke.check(ownCopy, "Edited, it is applied in place, and held inline in place of its import, the others still imported",
        owned ? {sfc: owned.includes("<fluid-sfc layer=\"sw.widget.friends\">"), edited: owned.includes(">Friends of mine</h2>"),
            importGone: !owned.includes("<fluid-import src=\"%social-wiki/sfc/sw-widget-friends.vue\">"),
            othersKept: owned.includes("<fluid-import src=\"%social-wiki/sfc/sw-widget-guestbook.vue\">")} : "not applied");
    const footer = await frame.$eval(".sw-edit-modules", element => element.textContent);
    smoke.check(/infusion-6 .*\(overridden here\)/.test(footer), "The panel says where the page's modules are bound", footer);
    harness.serveText("/moduleOverrides.json5", "[]");
    await page.close();
};

// The page's referents in Graffiti, written out literally - Trust given through its widget is shown at once, and committed
mypage.runTrust = async function (frame) {
    await smoke.waitFor(() => frame.evaluate(() => {
        const button = document.querySelector(".sw-left .trust-button");
        return button && !button.disabled;
    }), 10000);
    await frame.click(".sw-left .trust-button");
    const shown = await smoke.waitFor(() => frame.evaluate(() => document.querySelector(".sw-left .trust-button")?.getAttribute("aria-pressed") === "true"), 3000);
    smoke.check(shown, "Trust given through its widget is shown at once");
    const committed = await smoke.waitFor(() => frame.evaluate(async owner => {
        const graffiti = window.sw.graffiti.instances[0];
        let found = false;
        for await (const entry of graffiti.discover([owner], {}, {actor: owner})) {
            found = found || entry.object?.value?.activity === "Trust";
        }
        return found;
    }, smoke.owner), 5000);
    smoke.check(committed, "It is committed to Graffiti once idle");
};

if (require.main === module) {
    mypage.run(minimist(process.argv.slice(2), {boolean: ["headful", "console"], string: ["screenshot"]}));
}

module.exports = mypage;
