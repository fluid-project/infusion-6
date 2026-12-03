"use strict";

// The window in which the user names a variant of a site and confirms making it - see fluidVariant in background.js. It
// is the extension's own page, which no script of the page asking can reach, so that a variant is made in the user's
// account only as they choose. Its name is checked as it is typed, against the repositories the user has already.

(function () {
    const request = new URLSearchParams(location.search).get("request");
    const nameInput = document.getElementById("name");
    const nameNote = document.getElementById("name-note");
    const make = document.getElementById("make");
    // The name last checked, so that a reply to an earlier check is ignored
    let checking = null;

    /**
     * Show whether a name is free, and offer to make the variant only if it is
     * @param {String} kind - "error" for a name which can't be used, or "" for one which can
     * @param {String} text - What to say of it
     */
    const showName = function (kind, text) {
        nameNote.dataset.kind = kind;
        nameNote.textContent = text;
        make.disabled = kind !== "";
    };

    /**
     * Check the name typed, once the user pauses
     * @return {Promise} Resolves once checked
     */
    const checkName = async function () {
        const name = nameInput.value.trim();
        checking = name;
        make.disabled = true;
        const reply = await chrome.runtime.sendMessage({type: "variant-name", request, name}).catch(() => null);
        if (checking === name) {
            const result = reply && reply.ok ? reply.result : null;
            if (!result) {
                showName("error", "Can't check the name - the request may have lapsed.");
            } else if (!result.valid) {
                showName("error", "A repository's name may hold only letters, digits, \".\", \"-\" and \"_\".");
            } else if (!result.free) {
                showName("error", "You have a repository of this name already.");
            } else {
                showName("", "This name is free.");
            }
        }
    };

    let timer = null;
    nameInput.addEventListener("input", () => {
        make.disabled = true;
        nameNote.textContent = "";
        clearTimeout(timer);
        timer = setTimeout(checkName, 300);
    });

    /**
     * Fix the window once nothing more can be decided in it, leaving Cancel, as Close, to dismiss it
     * @param {String} message - Why, shown as the window's status
     */
    const lapse = function (message) {
        nameInput.disabled = true;
        document.getElementById("title").disabled = true;
        make.disabled = true;
        const decline = document.getElementById("decline");
        decline.disabled = false;
        decline.textContent = "Close";
        document.getElementById("status").textContent = message;
    };

    /**
     * Act on the user's decision - the service worker closes the window once it has it
     * @param {Boolean} confirmed - Whether the user confirmed making the variant
     * @return {Promise} Resolves once the decision is sent
     */
    const decide = async function (confirmed) {
        const reply = await chrome.runtime.sendMessage({type: "variant-decide", request, confirmed,
            name: nameInput.value.trim(), title: document.getElementById("title").value}).catch(() => null);
        if (confirmed && (!reply || !reply.ok || !reply.result)) {
            lapse("This request has lapsed, so no variant was made - ask again from the page.");
        } else if (!confirmed) {
            window.close();
        }
    };

    make.addEventListener("click", () => decide(true));
    document.getElementById("decline").addEventListener("click", () => decide(false));

    chrome.runtime.sendMessage({type: "variant-review", request}).then(reply => {
        const offer = reply && reply.ok ? reply.result : null;
        if (offer) {
            document.getElementById("parent").textContent = offer.parent;
            document.getElementById("owner").textContent = offer.login + "/";
            nameInput.value = offer.name;
            document.getElementById("title").value = offer.title;
            checkName();
            // The service worker is kept running while the user decides
            const heartbeat = setInterval(() => chrome.runtime.sendMessage({type: "variant-alive", request}).then(alive => {
                if (!alive || !alive.ok || !alive.result) {
                    clearInterval(heartbeat);
                    lapse("This request has lapsed - ask again from the page.");
                }
            }, () => null), 20000);
        } else {
            lapse("This request has already been decided, or has lapsed.");
        }
    });
})();
