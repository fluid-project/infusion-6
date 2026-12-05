"use strict";
// A host on the developer's own machine may override the modules this page loads - Infusion, and its own - with
// checkouts it serves, so that a page published with its modules named at a CDN is previewed with every edit made to
// them, unpublished. A document of social.wiki runs in a sandboxed frame, with no URL of its own, but the kernel tells
// it, before its scripts run, the origin of the window hosting it, as the first member of the path of its guard
// (window.guard.id - see the kernel's bridges/graffiti/identity.ts). Where that origin is on this machine - localhost,
// 127.0.0.1 or [::1], on any port - the page names the host's moduleOverrides.json5, which FluidBoot.js honours, as it
// honours one above a page in development elsewhere. Hosted anywhere else, e.g. at https://social.wiki, nothing is
// looked for, and no request is made - the page names no file, by null
(function () {
    let origin = null;
    try {
        origin = window.guard ? JSON.parse(window.guard.id)[0] : null;
    } catch (error) {
        origin = null;
    }
    const local = typeof(origin) === "string" && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
    window.fluidModuleOverridesUrl = local ? origin + "/moduleOverrides.json5" : null;
})();
