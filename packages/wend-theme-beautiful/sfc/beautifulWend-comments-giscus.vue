<script>
"use strict";

// Comments via giscus. Selected by the site parameter `commentsLayer` so that another provider (Disqus, staticman) is a
// matter of configuration. The discussions it shows are those of the site's `params.giscus`, as giscus.app gives them
// for a repository, e.g. {"repo": "owner/name", "repoId": "R_...", "category": "Announcements", "categoryId": "DIC_..."}
// Rather than giscus's own loader, a <script> which names the discussion from the browser's location once as it loads,
// the discussion is named from the record of the page this component renders, and written into its template. The script
// static/js/beautifulWend-giscus.js, which the feature beautifulWend.feature.giscus adds to every page, shows it - as
// the page loads, and as this component renders it afresh in a page which boots Infusion. See that script for how
// giscus's own naming went wrong at a shadow URL
fluid.def("beautifulWend.comments.giscus", {
    repo: "{site}.config.params.giscus.repo",
    repoId: "{site}.config.params.giscus.repoId",
    category: "{site}.config.params.giscus.category",
    categoryId: "{site}.config.params.giscus.categoryId",
    // The term naming the page's discussion, or null for a post held in the browser which is not yet published
    term: "$compute:beautifulWend.comments.giscus.term({document}.page)",
    widget: "$compute:beautifulWend.comments.giscus.widget({self}.repo, {self}.repoId, {self}.category, {self}.categoryId, {self}.term, {site}.lang)",
    // The widget's settings as JSON, written into the template, or "" if no discussion is shown
    settings: "$compute:beautifulWend.comments.giscus.settings({self}.widget)",
    mountFrame: "$effect:beautifulWend.comments.giscus.mount({self}.view.renderedContainer, {self}.settings)"
});

fluid.registerNamespace("beautifulWend.comments.giscus");

/**
 * The term naming a page's discussion - as client.js names it with the mapping "pathname", the path of the page's
 * published URL without its leading "/" or any file extension, so that a page keeps the discussion it has always had
 * @param {PageRecord} page - The record of the page rendered - see pages.js in wend
 * @return {String|null} The term, or `null` if the page is a post held in the browser, which has no discussion yet
 */
beautifulWend.comments.giscus.term = function (page) {
    let togo = null;
    if (page && page.permalink && !page.held) {
        const pathname = new URL(page.permalink).pathname;
        togo = pathname.length < 2 ? "index" : pathname.substring(1).replace(/\.\w+$/, "");
    }
    return togo;
};

/**
 * The parameters of the giscus widget showing a page's discussion, those client.js sends for this site's settings,
 * apart from the origin and session, which only the browser knows - see beautifulWendGiscus.widgetUrl
 * @param {String} repo - The repository holding the discussions, "owner/name"
 * @param {String} repoId - Its id, as giscus.app gives it
 * @param {String} category - The discussions' category
 * @param {String} categoryId - Its id, as giscus.app gives it
 * @param {String|null} term - The term naming the discussion - see `term`
 * @param {String} lang - The site's language
 * @return {Object|null} The widget's `{lang, params}`, or `null` if no discussion is shown
 */
beautifulWend.comments.giscus.widget = function (repo, repoId, category, categoryId, term, lang) {
    let togo = null;
    if (term && repo && repoId && categoryId) {
        togo = {
            lang: lang || "",
            params: {
                theme: "light",
                reactionsEnabled: "0",
                emitMetadata: "0",
                inputPosition: "bottom",
                repo,
                repoId,
                category: category || "",
                categoryId,
                strict: "0",
                term
            }
        };
    }
    return togo;
};

/**
 * The widget's settings as JSON, as written into the template
 * @param {Object|null} widget - The widget's `{lang, params}`, or `null` if no discussion is shown - see `widget`
 * @return {String} The settings, or "" if no discussion is shown
 */
beautifulWend.comments.giscus.settings = function (widget) {
    return widget ? JSON.stringify(widget) : "";
};

/**
 * Show the discussion named in the component's container, or none - see beautifulWendGiscus.mount. Nothing is done in
 * a host which does not run the browser's scripts, e.g. a static build, which has no script to show it
 * @param {Element} container - The component's container, its `.giscus` element
 * @param {String} settings - The widget's settings as JSON, or "" - see `settings`
 */
beautifulWend.comments.giscus.mount = function (container, settings) {
    const giscus = fluid.global.beautifulWendGiscus;
    if (giscus && fluid.hostEvaluatesClientScripts()) {
        giscus.mount(container, settings);
    }
};
</script>

<template>
    <div class="giscus" data-giscus="@{settings}"></div>
</template>
