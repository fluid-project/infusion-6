"use strict";

// Shows a page's giscus discussion in a frame, doing the work of giscus's own loader, client.js - but naming the
// discussion as the page's template rendered it, in the `data-giscus` attribute of a `.giscus` element, rather than
// from the browser's location as client.js does. client.js, with its mapping "pathname", names the discussion by
// location.pathname, and with "strict" off giscus matches it loosely amongst discussion titles - so that a post rendered
// at its shadow URL on a section's list page, e.g. /post/#fluid-shadow=..., was named "post" and shown the discussion of
// some other post whose title contains it.
// Added to every page by the feature beautifulWend.feature.giscus. It shows the discussions of the page's `.giscus`
// elements as the page loads, and a page which boots Infusion shows them again as beautifulWend.comments.giscus renders
// them afresh, e.g. at a shadow URL, by its effect calling `mount` - see beautifulWend-comments-giscus.vue

(function () {
    const giscus = window.beautifulWendGiscus = window.beautifulWendGiscus || {};

    // The origin serving giscus's widget
    giscus.origin = "https://giscus.app";

    // The key under which client.js keeps the reader's session, kept the same so that one signed in stays so
    giscus.sessionKey = "giscus-session";

    // The listener for the messages of the frame each container shows, removed as the frame is replaced
    giscus.listeners = giscus.listeners || new WeakMap();

    /**
     * The URL of the page as giscus is told it, from which it posts its messages and to which it returns a reader who
     * signs in - the location, without its hash or any `giscus` parameter. As client.js does, a `giscus` parameter,
     * the session of a reader returning from signing in, is stored and removed from the location
     * @return {Object} `{origin, session}` - the page's URL, and the reader's session, or ""
     */
    giscus.takeSession = function () {
        const url = new URL(window.location.href);
        const given = url.searchParams.get("giscus") || "";
        url.searchParams.delete("giscus");
        url.hash = "";
        let session = "";
        if (given) {
            session = given;
            window.localStorage.setItem(giscus.sessionKey, JSON.stringify(given));
            const location = new URL(window.location.href);
            location.searchParams.delete("giscus");
            window.history.replaceState(window.history.state, document.title, location.toString());
        } else {
            const stored = window.localStorage.getItem(giscus.sessionKey);
            if (stored) {
                try {
                    session = JSON.parse(stored);
                } catch (e) {
                    window.localStorage.removeItem(giscus.sessionKey);
                }
            }
        }
        return {origin: url.toString(), session};
    };

    /**
     * The URL of the giscus widget
     * @param {Object} widget - The widget's `{lang, params}`, as beautifulWend.comments.giscus.widget makes it
     * @param {String} origin - The page's URL - see `takeSession`
     * @param {String} session - The reader's session, or "" to show the discussion signed out
     * @return {String} The widget's URL
     */
    giscus.widgetUrl = function (widget, origin, session) {
        const params = {origin, ...(session ? {session} : {}), ...widget.params, backLink: origin};
        const lang = widget.lang ? "/" + widget.lang : "";
        return giscus.origin + lang + "/widget?" + new URLSearchParams(params);
    };

    /**
     * Show a discussion in a giscus frame within a container, as client.js does, replacing any other frame shown there.
     * A frame still showing the same discussion is left as it is. One which is gone is made again, e.g. as a page which
     * boots Infusion renders the container afresh, which removes what its template does not render. The frame follows the messages giscus posts: its height, and a reader
     * signing out or whose session has lapsed, who is shown the discussion again signed out
     * @param {Element} container - The container, a `.giscus` element
     * @param {String} settings - The widget's `{lang, params}` as JSON, or "" if no discussion is shown
     */
    giscus.mount = function (container, settings) {
        const shown = container.giscusFrame;
        if (container.giscusSettings !== settings || (shown ? shown.parentNode !== container : !!settings)) {
            const previous = giscus.listeners.get(container);
            if (previous) {
                window.removeEventListener("message", previous);
                giscus.listeners.delete(container);
            }
            container.replaceChildren();
            container.giscusSettings = settings;
            container.giscusFrame = null;
            if (settings) {
                const widget = JSON.parse(settings);
                const {origin, session} = giscus.takeSession();
                const frame = document.createElement("iframe");
                frame.className = "giscus-frame giscus-frame--loading";
                frame.title = "Comments";
                frame.setAttribute("scrolling", "no");
                frame.setAttribute("allow", "clipboard-write");
                frame.style.opacity = "0";
                frame.addEventListener("load", () => {
                    frame.style.removeProperty("opacity");
                    frame.classList.remove("giscus-frame--loading");
                });
                frame.src = giscus.widgetUrl(widget, origin, session);
                if (!document.getElementById("giscus-css")) {
                    const link = document.createElement("link");
                    link.id = "giscus-css";
                    link.rel = "stylesheet";
                    link.href = giscus.origin + "/default.css";
                    document.head.prepend(link);
                }
                const listener = event => {
                    const message = event.origin === giscus.origin && event.source === frame.contentWindow && event.data && event.data.giscus;
                    if (message) {
                        if (message.resizeHeight) {
                            frame.style.height = message.resizeHeight + "px";
                        }
                        const lapsed = typeof(message.error) === "string" && /Bad credentials|Invalid state value|State has expired/.test(message.error);
                        if (message.signOut || lapsed) {
                            window.localStorage.removeItem(giscus.sessionKey);
                            frame.src = giscus.widgetUrl(widget, origin, "");
                        }
                    }
                };
                window.addEventListener("message", listener);
                giscus.listeners.set(container, listener);
                container.appendChild(frame);
                container.giscusFrame = frame;
            }
        }
    };

    /**
     * Show the discussions of the page's `.giscus` elements, as its template rendered them
     */
    giscus.mountAll = function () {
        document.querySelectorAll(".giscus[data-giscus]").forEach(container => giscus.mount(container, container.getAttribute("data-giscus")));
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", giscus.mountAll);
    } else {
        giscus.mountAll();
    }
})();
