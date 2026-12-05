"use strict";

// The smoke test of phases 0-2 of a-scratch/social.wiki/workplan.md - opens profile.html in the captive Chromium which
// puppeteer supplies, served by harness-server.js, as the local Graffiti actor "owner", and checks that:
//  - the kernel transcludes the page into a sandboxed frame, and Infusion is loaded there once,
//  - the page renders for a signed-in visitor, and "Unnamed" while the owner has no profile,
//  - a profile posted through the page's own Graffiti instance, with a picture posted as media, is rendered at once,
//    its bio rendered as markdown,
//  - a profile replacing it, as MyPage's replaceOwnedObjects does, is rendered at once, and the old one deleted,
//  - a profile posted through another instance, as by another tab or person, is rendered once a poll finds it,
//  - the owner's top friends are rendered with their own profiles, and their mixtapes with their audio,
//  - the guestbook may be signed, and a note deleted by its author, through the page's own controls,
//  - Trust may be given and withdrawn through the page's own button.
// Usage: node a-scratch/social.wiki/poc/node/smoke-test.js [--headful] [--console] [--screenshot=file.png]
//     [--screenshot-editing=file.png]
// Writes nothing: GraffitiLocal's store lies in the captive browser's temporary profile.

const path = require("path"),
    minimist = require("minimist");

const harness = require("../../../../packages/social-wiki/test/harness-server.js");

const repoRoot = path.resolve(__dirname, "../../../..");
process.env.PUPPETEER_CACHE_DIR = process.env.PUPPETEER_CACHE_DIR ?? require(path.join(repoRoot, ".puppeteerrc.cjs")).cacheDirectory;
const puppeteer = require("puppeteer");

const smoke = {
    owner: "did:local:b3duZXI",
    // The local actors whose handles are "friend" and "visitor"
    friend: "did:local:ZnJpZW5k",
    // A 1x1 red PNG
    pngBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
    failures: 0
};

/**
 * Record the outcome of a check
 * @param {Boolean} ok - Whether the check passed
 * @param {String} message - What was checked
 * @param {Any} [actual] - What was found, reported on failure
 */
smoke.check = function (ok, message, actual) {
    if (ok) {
        console.log(`ok - ${message}`);
    } else {
        smoke.failures++;
        console.log(`not ok - ${message}${actual === undefined ? "" : ": found " + JSON.stringify(actual)}`);
    }
};

/**
 * Poll a function until it returns a truthy value or time runs out
 * @param {Function} func - The function, which may be async
 * @param {Number} timeout - The time allowed, in ms
 * @return {Promise<Any>} Its last value
 */
smoke.waitFor = async function (func, timeout) {
    const deadline = Date.now() + timeout;
    let value = await func();
    while (!value && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 100));
        value = await func();
    }
    return value;
};

/**
 * Find the frame running the profile page - the one in which the harness's adapter has made a Graffiti instance
 * @param {puppeteer.Page} page - The page
 * @return {Promise<puppeteer.Frame|null>} The frame, or null
 */
smoke.findContentFrame = async function (page) {
    let togo = null;
    for (const frame of page.frames()) {
        const isContent = await frame.evaluate(() => !!window.sw?.graffiti?.instances?.length).catch(() => false);
        if (isContent) {
            togo = frame;
        }
    }
    return togo;
};

/**
 * Read the rendered profile view in the content frame
 * @param {puppeteer.Frame} frame - The content frame
 * @return {Promise<Object>} The text of its name, bio and session, and the src of its picture
 */
smoke.readView = function (frame) {
    return frame.evaluate(() => ({
        name: document.querySelector(".masthead h1")?.textContent,
        bioHtml: document.querySelector(".bio")?.innerHTML.trim(),
        signedIn: !!document.querySelector(".guestbook-form"),
        picture: document.querySelector(".avatar img")?.getAttribute("src") || null,
        friends: [...document.querySelectorAll(".connection-person strong")].map(node => node.textContent),
        friendPictures: [...document.querySelectorAll(".connection-photo img")].map(node => (node.getAttribute("src") || "").substring(0, 15)),
        mixtapes: [...document.querySelectorAll(".mixtape h3")].map(node => node.textContent),
        audio: [...document.querySelectorAll(".mixtape audio")].map(node => (node.getAttribute("src") || "").substring(0, 15)),
        entries: [...document.querySelectorAll(".entry p")].map(node => node.textContent),
        deleteButtons: document.querySelectorAll(".entry button").length,
        trust: document.querySelector(".trust-button")?.textContent,
        errors: [...document.querySelectorAll(".error")].map(node => node.textContent)
    }));
};

/**
 * The checks of phase 2 - friends, mixtapes, the guestbook and Trust
 * @param {puppeteer.Page} page - The page
 * @param {puppeteer.Frame} frame - The content frame
 */
smoke.runPhase2 = async function (page, frame) {
    // The owner names a friend, who has a profile of their own, and posts a mixtape
    await frame.evaluate(async (owner, friend, pngBase64) => {
        const graffiti = window.sw.graffiti.instances[0];
        const bytes = Uint8Array.from(atob(pngBase64), c => c.charCodeAt(0));
        const friendPicture = await graffiti.postMedia({data: new Blob([bytes], {type: "image/png"})}, {actor: friend});
        await graffiti.post({
            value: {name: "Charles", "profile picture": friendPicture, bio: "", describes: friend, time: Date.now()},
            channels: [friend]
        }, {actor: friend});
        await graffiti.post({value: {"top connections": [friend], time: Date.now()}, channels: [owner]}, {actor: owner});
        const audio = await graffiti.postMedia({data: new Blob([new Uint8Array([1, 2, 3])], {type: "audio/mpeg"})}, {actor: owner});
        await graffiti.post({
            value: {title: "Analytical Engine Mix", audio, "mixtape account": owner, "mixed on": "2026-12-01", time: Date.now()},
            channels: ["mixtapes:" + owner]
        }, {actor: owner});
    }, smoke.owner, smoke.friend, smoke.pngBase64);
    const befriended = await smoke.waitFor(async () => (await smoke.readView(frame)).friends[0] === "Charles", 5000);
    smoke.check(befriended, "A top friend is rendered by their own profile's name", (await smoke.readView(frame)).friends);
    const friendPictured = await smoke.waitFor(async () => (await smoke.readView(frame)).friendPictures[0] === "data:image/png;", 5000);
    smoke.check(friendPictured, "A top friend's picture is rendered", (await smoke.readView(frame)).friendPictures);
    const mixed = await smoke.waitFor(async () => (await smoke.readView(frame)).mixtapes[0] === "Analytical Engine Mix", 5000);
    smoke.check(mixed, "A mixtape is rendered", (await smoke.readView(frame)).mixtapes);
    const audible = await smoke.waitFor(async () => (await smoke.readView(frame)).audio[0] === "data:audio/mpeg", 5000);
    smoke.check(audible, "A mixtape's audio is fetched from Graffiti's media", (await smoke.readView(frame)).audio);

    // Sign the guestbook through the page's own form, as its owner, then delete the note
    await frame.type(".guestbook-form input", "What a lovely engine");
    await frame.click(".guestbook-form button[type=submit]");
    const signed = await smoke.waitFor(async () => (await smoke.readView(frame)).entries[0] === "What a lovely engine", 5000);
    const afterSign = await smoke.readView(frame);
    smoke.check(signed, "A note signed through the guestbook's form is rendered", afterSign);
    smoke.check(afterSign.deleteButtons === 1, "Its author is offered to delete it", afterSign.deleteButtons);
    const cleared = await frame.evaluate(() => document.querySelector(".guestbook-form input").value);
    smoke.check(cleared === "", "The form is cleared once the note is posted", cleared);
    await frame.click(".entry button");
    const deleted = await smoke.waitFor(async () => (await smoke.readView(frame)).entries.length === 0, 5000);
    smoke.check(deleted, "A note deleted by its author is no longer rendered", (await smoke.readView(frame)).entries);

    // Give Trust, then withdraw it
    const untrusted = await smoke.waitFor(async () => (await smoke.readView(frame)).trust === "🤝 Trust", 5000);
    smoke.check(untrusted, "Trust is offered", (await smoke.readView(frame)).trust);
    await frame.click(".trust-button");
    const trusted = await smoke.waitFor(async () => (await smoke.readView(frame)).trust === "✓ Trusted", 5000);
    smoke.check(trusted, "Trust given through the button is rendered", await smoke.readView(frame));
    // Committed after a moment's idleness
    const readTrust = () => frame.evaluate(async owner => {
        const found = [];
        for await (const entry of window.sw.graffiti.instances[0].discover([owner], {}, {actor: owner})) {
            if (entry.object?.value?.activity === "Trust") {
                found.push(entry.object.value.account);
            }
        }
        return found;
    }, smoke.owner);
    const trustPosted = await smoke.waitFor(async () => (await readTrust()).length === 1, 5000);
    const trustObjects = await readTrust();
    smoke.check(trustPosted && trustObjects[0] === smoke.owner, "Trust is posted into the visitor's own channel, once idle", trustObjects);
    await frame.click(".trust-button");
    const withdrawn = await smoke.waitFor(async () => (await smoke.readView(frame)).trust === "🤝 Trust", 5000);
    smoke.check(withdrawn, "Trust withdrawn through the button is rendered", (await smoke.readView(frame)).trust);
};

/**
 * The checks of phase 3 - the owner edits their profile in place, its name, and its picture by dropping an image, each
 * edit shown at once, and committed after a moment's idleness
 * @param {puppeteer.Page} page - The page
 * @param {puppeteer.Frame} frame - The content frame
 */
smoke.runPhase3 = async function (page, frame) {
    const editState = () => frame.evaluate(() => ({
        editButton: !!document.querySelector(".edit-profile"),
        nameInput: document.querySelector(".profile-name-input")?.value ?? null,
        picture: (document.querySelector(".avatar img")?.getAttribute("src") || "").substring(0, 15),
        name: document.querySelector(".masthead h1")?.textContent,
        trustDisabled: document.querySelector(".trust-button")?.disabled,
        errors: [...document.querySelectorAll(".error")].map(node => node.textContent)
    }));
    const readProfiles = () => frame.evaluate(async owner => {
        const found = [];
        for await (const entry of window.sw.graffiti.instances[0].discover([owner], {}, {actor: owner})) {
            if (entry.object?.value?.describes === owner) {
                found.push({name: entry.object.value.name, picture: entry.object.value["profile picture"]});
            }
        }
        return found;
    }, smoke.owner);
    const offered = await smoke.waitFor(async () => (await editState()).editButton, 5000);
    smoke.check(offered, "The owner is offered to edit their profile", await editState());
    smoke.check((await editState()).trustDisabled === false, "Trust is enabled once the visitor's trust is known", await editState());

    await frame.click(".edit-profile");
    // As a user would, waiting to see the name before editing it
    const editing = await smoke.waitFor(async () => (await editState()).nameInput === "Ada from elsewhere", 3000);
    const started = await editState();
    smoke.check(editing, "Editing, the name is offered in place, as it stands", started);
    smoke.check(!started.editButton, "Whilst editing, Edit is not offered", started);

    // Replaced in one input, as by selecting the name and typing over it
    await frame.evaluate(() => {
        const input = document.querySelector(".profile-name-input");
        input.value = "Ada, Countess of Lovelace";
        input.dispatchEvent(new Event("input", {bubbles: true}));
    });
    const shownAtOnce = await smoke.waitFor(async () => (await editState()).name === "Ada, Countess of Lovelace", 500);
    smoke.check(shownAtOnce, "The name typed is shown at once, before it is committed", await editState());

    // Drop an image onto the picture
    await frame.evaluate(pngBase64 => {
        const bytes = Uint8Array.from(atob(pngBase64), c => c.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], "portrait.png", {type: "image/png"}));
        const avatar = document.querySelector(".avatar");
        avatar.dispatchEvent(new DragEvent("dragover", {bubbles: true, cancelable: true, dataTransfer: transfer}));
        avatar.dispatchEvent(new DragEvent("drop", {bubbles: true, cancelable: true, dataTransfer: transfer}));
    }, smoke.pngBase64);
    const previewed = await smoke.waitFor(async () => (await editState()).picture === "data:image/png;", 2000);
    smoke.check(previewed, "A dropped image is shown at once in place of the picture", await editState());

    const committed = await smoke.waitFor(async () => {
        const stored = await readProfiles();
        return stored.length === 1 && stored[0].name === "Ada, Countess of Lovelace" && stored[0].picture.startsWith("graffiti:");
    }, 6000);
    smoke.check(committed, "Once idle, Graffiti holds the one new profile, its picture posted as media", await readProfiles());
    const settled = await editState();
    smoke.check(settled.name === "Ada, Countess of Lovelace" && settled.picture === "data:image/png;" && settled.errors.length === 0,
        "Once committed, the profile shows as written, its picture fetched from Graffiti's media", settled);

    await frame.click(".done-profile");
    const done = await smoke.waitFor(async () => (await editState()).editButton, 3000);
    smoke.check(done && (await editState()).nameInput === null, "Done ends editing, and Edit is offered again", await editState());
};

/**
 * The checks of the bio's pipeline - a line break, and an image held as Graffiti media, rendered by an island
 * @param {puppeteer.Page} page - The page
 * @param {puppeteer.Frame} frame - The content frame
 * @return {Promise<String>} The URL of the image posted into the bio
 */
smoke.runBioImages = async function (page, frame) {
    const mediaUrl = await frame.evaluate(async (owner, pngBase64) => {
        const graffiti = window.sw.graffiti.instances[0];
        const session = {actor: owner};
        const bytes = Uint8Array.from(atob(pngBase64), c => c.charCodeAt(0));
        const url = await graffiti.postMedia({data: new Blob([bytes], {type: "image/png"})}, session);
        const previous = [];
        for await (const entry of graffiti.discover([owner], {}, session)) {
            if (entry.object?.value?.describes === owner) {
                previous.push(entry.object);
            }
        }
        await window.sw.graffiti.replaceOwned(graffiti, previous,
            {...previous[0].value, bio: "Mathematician\nMy portrait: ![Portrait](" + url + ")"}, [owner], session);
        return url;
    }, smoke.owner, smoke.pngBase64);
    const bioState = () => frame.evaluate(() => {
        const img = document.querySelector(".bio img");
        return {
            html: document.querySelector(".bio")?.innerHTML.replace(/\s+/g, " ").substring(0, 300),
            breaks: document.querySelectorAll(".bio br").length,
            source: img?.getAttribute("data-fluid-src") || null,
            src: (img?.getAttribute("src") || "").substring(0, 15),
            alt: img?.getAttribute("alt") || null
        };
    });
    const shown = await smoke.waitFor(async () => (await bioState()).src === "data:image/png;", 5000);
    const state = await bioState();
    smoke.check(shown, "An image in the bio held as Graffiti media is fetched and shown", state);
    smoke.check(state.source === mediaUrl && state.alt === "Portrait", "The image bears its Graffiti URL and its alternative text", {state, mediaUrl});
    smoke.check(state.breaks === 1, "A newline within the bio's paragraph is a line break, as the original renders it", state);
    console.log(`# a Graffiti media URL, as GraffitiLocal makes it: ${mediaUrl}`);
    return mediaUrl;
};

/**
 * The checks of phase 4 - the bio edited in place by Infusion's block editor, and as source beside it, in the bio's own
 * convention, each newline a line break, its image held as Graffiti media kept as it is
 * @param {puppeteer.Page} page - The page
 * @param {puppeteer.Frame} frame - The content frame
 * @param {String} mediaUrl - The URL of the image within the bio
 */
smoke.runPhase4 = async function (page, frame, mediaUrl) {
    const bioState = () => frame.evaluate(() => ({
        source: document.querySelector(".bio-source-pane .fluid-edit-source-mirror")?.value ?? null,
        editable: [...document.querySelectorAll(".bio [data-fluid-block=editable]")].map(node => node.getAttribute("contenteditable")),
        text: document.querySelector(".bio p")?.textContent ?? null,
        breaks: document.querySelectorAll(".bio br").length,
        image: document.querySelector(".bio img")?.getAttribute("data-fluid-src") || null,
        html: document.querySelector(".bio")?.innerHTML.replace(/\s+/g, " ").replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/g, "data:…").substring(0, 900)
    }));
    const readBio = () => frame.evaluate(async owner => {
        let bio = null;
        for await (const entry of window.sw.graffiti.instances[0].discover([owner], {}, {actor: owner})) {
            if (entry.object?.value?.describes === owner) {
                bio = entry.object.value.bio;
            }
        }
        return bio;
    }, smoke.owner);
    const original = "Mathematician\nMy portrait: ![Portrait](" + mediaUrl + ")";

    await frame.click(".edit-profile");
    const shown = await smoke.waitFor(async () => (await bioState()).source === original, 5000);
    const started = await bioState();
    smoke.check(shown, "Editing, the bio's markdown is shown as source beside it", started);
    smoke.check(started.editable.length === 1 && started.editable[0] === "true", "The bio's paragraph, holding a line break and an image, is edited in place", started);

    // An edit to the source is rendered at once, and committed once idle
    const fromSource = "Mathematician and writer\nMy portrait: ![Portrait](" + mediaUrl + ")";
    await frame.evaluate(text => {
        const mirror = document.querySelector(".bio-source-pane .fluid-edit-source-mirror");
        mirror.value = text;
        mirror.dispatchEvent(new Event("input", {bubbles: true}));
    }, fromSource);
    const rendered = await smoke.waitFor(async () => (await bioState()).text?.startsWith("Mathematician and writer"), 1000);
    smoke.check(rendered, "An edit to the source is rendered at once", await bioState());
    const sourceCommitted = await smoke.waitFor(async () => await readBio() === fromSource, 5000);
    smoke.check(sourceCommitted, "Once idle, the edit to the source is committed to Graffiti", await readBio());

    // An edit in place is written back as markdown, in the bio's convention, and shown as source
    await frame.evaluate(() => {
        const paragraph = document.querySelector(".bio [data-fluid-block=editable]");
        paragraph.focus();
        paragraph.dispatchEvent(new FocusEvent("focusin", {bubbles: true}));
        const text = [...paragraph.childNodes].find(node => node.nodeType === 3);
        text.nodeValue = text.nodeValue.replace("Mathematician and writer", "Mathematician, writer");
        paragraph.dispatchEvent(new InputEvent("input", {bubbles: true}));
    });
    const inPlace = "Mathematician, writer\nMy portrait: ![Portrait](" + mediaUrl + ")";
    const written = await smoke.waitFor(async () => (await bioState()).source === inPlace, 3000);
    const afterInPlace = await bioState();
    smoke.check(written, "An edit in place is written back as markdown, a line break as a newline, the image's URL kept", afterInPlace);
    smoke.check(afterInPlace.breaks === 1 && afterInPlace.image === mediaUrl, "The bio still renders its line break and its image", afterInPlace);
    if (smoke.options["screenshot-editing"]) {
        await page.screenshot({path: smoke.options["screenshot-editing"], fullPage: true});
        console.log(`# screenshot whilst editing written to ${smoke.options["screenshot-editing"]}`);
    }
    const placeCommitted = await smoke.waitFor(async () => await readBio() === inPlace, 5000);
    smoke.check(placeCommitted, "Once idle, the edit in place is committed to Graffiti", await readBio());

    // An image dropped into the bio is posted as Graffiti media, and written where it was dropped
    await frame.evaluate(pngBase64 => {
        const bytes = Uint8Array.from(atob(pngBase64), c => c.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], "engine.png", {type: "image/png"}));
        // At the start of the paragraph - not onto its image, an island, which a drop would take the place of
        const paragraph = document.querySelector(".bio [data-fluid-block=editable]");
        const rect = paragraph.getBoundingClientRect();
        const at = {bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + 1, clientY: rect.top + 2};
        paragraph.dispatchEvent(new DragEvent("dragover", at));
        paragraph.dispatchEvent(new DragEvent("drop", at));
    }, smoke.pngBase64);
    const dropped = await smoke.waitFor(async () => /!\[engine\]\(graffiti:[^)]+\)/.test((await bioState()).source || ""), 5000);
    smoke.check(dropped, "An image dropped into the bio is posted as media, and written into its source where it was dropped", await bioState());
    smoke.check(((await bioState()).source || "").includes("![Portrait](" + mediaUrl + ")"), "The bio's existing image is kept", await bioState());
    const dropCommitted = await smoke.waitFor(async () => /!\[engine\]\(graffiti:/.test(await readBio() || ""), 5000);
    smoke.check(dropCommitted, "Once idle, the bio holding the image dropped is committed to Graffiti", await readBio());

    // An image dropped into the source view is posted as Graffiti media, and inserted into the source as a block
    await frame.evaluate(pngBase64 => {
        const bytes = Uint8Array.from(atob(pngBase64), c => c.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], "lace.png", {type: "image/png"}));
        // At the start of the source's first line
        const line = document.querySelector(".bio-source-pane .cm-line");
        const rect = line.getBoundingClientRect();
        const at = {bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + 1, clientY: rect.top + 2};
        line.dispatchEvent(new DragEvent("dragover", at));
        line.dispatchEvent(new DragEvent("drop", at));
    }, smoke.pngBase64);
    const inserted = await smoke.waitFor(async () => /(^|\n\n)!\[lace\]\(graffiti:[^)]+\)(\n|$)/.test((await bioState()).source || ""), 5000);
    const afterSourceDrop = await bioState();
    smoke.check(inserted, "An image dropped into the source view is posted as media, and inserted into the source as a block", afterSourceDrop);
    const sourceDropShown = await smoke.waitFor(async () => (await frame.evaluate(() =>
        [...document.querySelectorAll(".bio img")].some(img => img.getAttribute("alt") === "lace" && /^graffiti:/.test(img.getAttribute("data-fluid-src"))))), 3000);
    smoke.check(sourceDropShown, "The image inserted into the source is rendered in the bio", await bioState());
    smoke.check([/!\[Portrait\]\(graffiti:[^)]+\)/, /!\[engine\]\(graffiti:[^)]+\)/].every(image => image.test(afterSourceDrop.source || "")),
        "The bio's other images are kept whole", afterSourceDrop);
    const sourceDropCommitted = await smoke.waitFor(async () => /!\[lace\]\(graffiti:/.test(await readBio() || ""), 5000);
    smoke.check(sourceDropCommitted, "Once idle, the bio holding the image dropped into the source is committed to Graffiti", await readBio());

    // An image dropped onto an image in the bio takes its place, an outline over it shown whilst it is dragged there
    const outline = await frame.evaluate(pngBase64 => {
        const bytes = Uint8Array.from(atob(pngBase64), c => c.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], "swan.png", {type: "image/png"}));
        const portrait = [...document.querySelectorAll(".bio img")].find(img => img.getAttribute("alt") === "Portrait");
        const rect = portrait.getBoundingClientRect();
        const at = {bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2};
        portrait.dispatchEvent(new DragEvent("dragover", at));
        const caret = document.querySelector(".fluid-block-drop-caret");
        const shown = caret && {kind: caret.getAttribute("data-fluid-drop-kind"), width: caret.style.width, height: caret.style.height,
            expected: {width: rect.width + "px", height: rect.height + "px"}};
        portrait.dispatchEvent(new DragEvent("drop", at));
        return shown;
    }, smoke.pngBase64);
    smoke.check(outline?.kind === "island" && outline.width === outline.expected.width && outline.height === outline.expected.height,
        "Dragged over an image, the outline of the image it would take the place of is shown", outline);
    const replaced = await smoke.waitFor(async () => /My portrait: !\[swan\]\(graffiti:[^)]+\)/.test((await bioState()).source || ""), 5000);
    const afterReplace = await bioState();
    smoke.check(replaced && !afterReplace.source.includes("![Portrait]("), "An image dropped onto an image takes its place, the text around it kept", afterReplace);
    smoke.check([/!\[engine\]\(graffiti:[^)]+\)/, /!\[lace\]\(graffiti:[^)]+\)/].every(image => image.test(afterReplace.source || "")),
        "The bio's other images are kept", afterReplace);
    const replaceCommitted = await smoke.waitFor(async () => /My portrait: !\[swan\]\(graffiti:/.test(await readBio() || ""), 5000);
    smoke.check(replaceCommitted, "Once idle, the bio with its image replaced is committed to Graffiti", await readBio());

    // A split at the caret just before the image ending a paragraph keeps that image, in the part after the caret - a
    // part holding an image and no text holds something of the source still
    const split = await frame.evaluate(() => {
        const swan = [...document.querySelectorAll(".bio img")].find(img => img.getAttribute("alt") === "swan");
        const paragraph = swan.closest("[data-fluid-block=editable]");
        const record = fluid.blockEditor.records.get(paragraph.parentElement);
        const range = document.createRange();
        range.setStartBefore(swan);
        range.collapse(true);
        const slot = fluid.blockEditor.slotAt(record, paragraph, range);
        return {head: slot.head, tail: slot.tail};
    });
    smoke.check(/^!\[swan\]\(graffiti:[^)]+\)$/.test(split.tail) && split.head.endsWith("My portrait:"),
        "A split at the caret before the image ending a paragraph keeps the image, after the caret", split);

    await frame.click(".done-profile");
    const done = await smoke.waitFor(async () => (await bioState()).source === null && (await bioState()).editable.length === 0, 3000);
    smoke.check(done, "Done ends editing - the source view is gone, and the bio is no longer edited in place", await bioState());
};

smoke.run = async function (options) {
    smoke.options = options;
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
        // Sign in as "owner" - GraffitiLocal restores each handle it finds in the host's localStorage
        await page.evaluateOnNewDocument(() => {
            if (window.top === window) {
                localStorage.setItem("graffiti-handles", "owner");
            }
        });
        await page.goto(new URL("a-scratch/social.wiki/poc/profile.html", baseUrl).href);

        const frame = await smoke.waitFor(() => smoke.findContentFrame(page), 15000);
        smoke.check(!!frame, "The page runs in a frame transcluded by the kernel");
        if (frame) {
            const topChildren = await page.evaluate(() => [...document.body.children].map(child => child.localName));
            smoke.check(topChildren.length === 1 && topChildren[0] === "sw-transclude",
                "The top-level document holds only the root transclusion", topChildren);
            const loads = await frame.evaluate(() => ({
                scripts: document.querySelectorAll("script[src$=\"FluidCore.js\"]").length,
                resources: performance.getEntriesByType("resource").filter(entry => entry.name.endsWith("FluidCore.js")).length
            }));
            smoke.check(loads.scripts === 1 && loads.resources === 1, "Infusion is loaded once in the frame", loads);

            const signedIn = await smoke.waitFor(async () => (await smoke.readView(frame)).signedIn, 15000);
            smoke.check(signedIn, "The page renders for a signed-in visitor, offering the guestbook", await smoke.readView(frame));
            const empty = await smoke.waitFor(async () => (await smoke.readView(frame)).name === "Unnamed", 15000);
            smoke.check(empty, "With no profile, the name is rendered as Unnamed", await smoke.readView(frame));

            // Post a picture and a profile through the page's own instance
            await frame.evaluate(async (owner, pngBase64) => {
                const graffiti = window.sw.graffiti.instances[0];
                const session = {actor: owner};
                const bytes = Uint8Array.from(atob(pngBase64), c => c.charCodeAt(0));
                const picture = await graffiti.postMedia({data: new Blob([bytes], {type: "image/png"})}, session);
                await graffiti.post({
                    value: {name: "Ada", "profile picture": picture, bio: "Hello\nworld", describes: owner, time: Date.now()},
                    channels: [owner]
                }, session);
            }, smoke.owner, smoke.pngBase64);
            const posted = await smoke.waitFor(async () => (await smoke.readView(frame)).name === "Ada", 2000);
            const afterPost = await smoke.readView(frame);
            smoke.check(posted, "A profile posted through the page's instance is rendered at once", afterPost);
            smoke.check(afterPost.bioHtml === "<p>Hello<br>\nworld</p>", "Its bio is rendered as markdown, a line break kept",
                afterPost.bioHtml);
            const pictured = await smoke.waitFor(async () => (await smoke.readView(frame)).picture?.startsWith("data:image/png"), 5000);
            smoke.check(pictured, "Its picture is fetched from Graffiti's media and rendered", (await smoke.readView(frame)).picture);

            // Replace it, as MyPage saves a profile
            const replaced = await frame.evaluate(async owner => {
                const graffiti = window.sw.graffiti.instances[0];
                const session = {actor: owner};
                const previous = [];
                for await (const entry of graffiti.discover([owner], {}, session)) {
                    if (entry.object?.value?.describes === owner) {
                        previous.push(entry.object);
                    }
                }
                const incomplete = await window.sw.graffiti.replaceOwned(graffiti, previous,
                    {...previous[0].value, name: "Ada Lovelace"}, [owner], session);
                const remaining = [];
                for await (const entry of graffiti.discover([owner], {}, session)) {
                    if (entry.object?.value?.describes === owner) {
                        remaining.push(entry.object.value.name);
                    }
                }
                return {incomplete, remaining};
            }, smoke.owner);
            smoke.check(!replaced.incomplete && replaced.remaining.length === 1 && replaced.remaining[0] === "Ada Lovelace",
                "replaceOwned leaves the new profile alone in Graffiti", replaced);
            const renamed = await smoke.waitFor(async () => (await smoke.readView(frame)).name === "Ada Lovelace", 2000);
            smoke.check(renamed, "The replacing profile is rendered at once", await smoke.readView(frame));

            // Post through another instance, whose writes the page's instance hears of only by polling
            await frame.evaluate(async owner => {
                const other = new window.Graffiti();
                await other.post({
                    value: {name: "Ada from elsewhere", "profile picture": "", bio: "", describes: owner, time: Date.now() + 1000},
                    channels: [owner]
                }, {actor: owner});
            }, smoke.owner);
            const polled = await smoke.waitFor(async () => (await smoke.readView(frame)).name === "Ada from elsewhere", 12000);
            smoke.check(polled, "A profile posted elsewhere is rendered once a poll finds it", await smoke.readView(frame));

            await smoke.runPhase2(page, frame);
            await smoke.runPhase3(page, frame);
            const mediaUrl = await smoke.runBioImages(page, frame);
            await smoke.runPhase4(page, frame, mediaUrl);

            if (options.screenshot) {
                await page.screenshot({path: options.screenshot, fullPage: true});
                console.log(`# screenshot written to ${options.screenshot}`);
            }

            // After every write and turnover above, the connection, bound once, is the one made at first, and each
            // query has one discovery running - those of the cells which turnover abandoned were returned
            const resources = await frame.evaluate(() => ({connections: window.sw.graffiti.instances.length, discoveries: window.sw.graffiti.liveDiscoveries}));
            smoke.check(resources.connections === 1, "One Graffiti connection is made, and survives turnover", resources);
            smoke.check(resources.discoveries <= 6, "No more discoveries run than the page has queries", resources);

            const undefinedLayers = await frame.evaluate(() => window.fluid.undefinedLayers().map(record => record.message));
            smoke.check(undefinedLayers.length === 0, "No layer is left undefined", undefinedLayers);
        }
    } finally {
        await browser.close();
        server.close();
    }
    errors.forEach(message => console.log(`# error in page: ${message}`));
    console.log(`# ${smoke.failures === 0 ? "All checks passed" : smoke.failures + " checks failed"}`);
    process.exitCode = smoke.failures === 0 ? 0 : 1;
};

if (require.main === module) {
    smoke.run(minimist(process.argv.slice(2), {boolean: ["headful", "console"], string: ["screenshot", "screenshot-editing"]}));
}

module.exports = smoke;
