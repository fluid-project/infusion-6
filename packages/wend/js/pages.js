"use strict";

// The records of the site's pages, as the build makes them from content files - shared by the build and the editing
// client, so that a post written in the browser, not yet in the repository, is listed and rendered as the build will
// list and render it once published - see siteModel.js, and "shadow URLs" below.
//
// Under node, siteModel.js requires it. In the browser the build publishes it beside the markdown pipeline beneath
// js/fluid-markdown/ - see trace.js - and, loaded after markdown.js, it defines the global `wendPages`. It holds no state
// of its own.
//
// Shadow URLs: a post held in the browser has no page of its own until the site is rebuilt. It is reached instead at a
// shadow URL - the page listing its section, with a fragment naming its source, e.g.
// /post/#fluid-shadow=content/post/2026-11-30-a-new-post.md - over which the editing client renders the post's own
// record, from the post as held, in place of the list's. Once published, the client redirects from it to the post's own
// URL. A shadow URL is the `relPermalink` of the record of a held post, so that the lists the site renders link to it.

(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.wendPages = factory();
    }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {

    const wendPages = {};

    // The key of the fragment of a shadow URL naming the source of the post held
    wendPages.shadowKey = "fluid-shadow";

    /**
     * Escape text for HTML
     * @param {String} text - The text
     * @return {String} The text, with "&", "<" and ">" escaped
     */
    wendPages.escapeHTML = function (text) {
        return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    };

    /**
     * Strip markup from HTML - its text, as parsed, less that of any script or style element, with a space wherever an
     * element begins or ends, so that the words of adjacent blocks are not run together
     * @param {String} html - Some HTML
     * @param {Document} dokkument - A document in which to parse it - linkedom's under node, the page's in the browser
     * @return {String} Its text, with runs of whitespace collapsed - text, not markup, its character references decoded by
     * parsing, so that wherever it is written, e.g. into an attribute, it is escaped once, as the browser escapes it
     */
    wendPages.plainText = function (html, dokkument) {
        // A <template>'s content is parsed inert, loading no image it names
        const holder = dokkument.createElement("template");
        holder.innerHTML = html;
        const parts = [];
        const visit = node => {
            if (node.nodeType === 3) {
                parts.push(node.nodeValue);
            } else if (node.nodeType === 1 && node.classList.contains("katex")) {
                // Maths typeset by KaTeX holds its formula twice, as MathML and as HTML drawing it - its text is the TeX it
                // was written in, which the MathML carries
                const tex = node.querySelector("annotation[encoding=\"application/x-tex\"]");
                parts.push(" " + (tex ? tex.textContent : "") + " ");
            } else if (node.nodeType === 1 && !["script", "style"].includes(node.tagName.toLowerCase())) {
                parts.push(" ");
                [...node.childNodes].forEach(visit);
                parts.push(" ");
            }
        };
        [...(holder.content || holder).childNodes].forEach(visit);
        return parts.join("").replace(/\s+/g, " ").trim();
    };

    /**
     * Compute the summary of rendered content - Hugo's manual `<!--more-->` divider, or else its first 70 words
     * @param {String} html - The rendered HTML content
     * @param {Document} dokkument - A document in which to parse it
     * @return {Object} `summary` HTML, `summaryText` plain text, and `truncated`
     */
    wendPages.summarise = function (html, dokkument) {
        const divider = html.indexOf("<!--more-->");
        let togo;
        if (divider === -1) {
            // Hugo's summary - its first 70 words, extended to the end of the sentence holding the last of them
            const words = wendPages.plainText(html, dokkument).split(/\s+/).filter(word => word);
            const sentenceEnd = words.findIndex((word, i) => i >= 69 && /[.!?]["'’”)]*$/.test(word));
            const count = sentenceEnd === -1 ? words.length : sentenceEnd + 1;
            const summaryText = words.slice(0, count).join(" ");
            // The summary is HTML, so the text, whose entities plainText decoded, is escaped again
            togo = {summary: wendPages.escapeHTML(summaryText), summaryText, truncated: words.length > count};
        } else {
            const summary = html.substring(0, divider);
            togo = {summary, summaryText: wendPages.plainText(summary, dokkument), truncated: true};
        }
        return togo;
    };

    /**
     * Find where a content file is published - Hugo's path sanitisation, in which spaces become hyphens, and characters
     * other than letters, digits and -._~ are dropped
     * @param {String} relPath - The path of the markdown file relative to the content directory, e.g. "post/x.md"
     * @return {Object} `{section, relPermalink}` - the top-level directory holding it, or "", and its site-relative URL
     */
    wendPages.permalinkOf = function (relPath) {
        const segments = relPath.replace(/\.md$/, "").split("/")
            .map(segment => segment.replace(/\s+/g, "-").replace(/[^\p{L}\p{N}\-._~]/gu, ""));
        return {section: segments.length > 1 ? segments[0] : "", relPermalink: "/" + segments.join("/") + "/"};
    };

    /**
     * Read one regular content page from its text
     * @param {Object} options - What it is read with
     * @param {String} options.relPath - The path of the markdown file relative to the content directory, with "/" separators
     * @param {String} options.text - The file's text
     * @param {String} options.baseURL - The site's base URL
     * @param {Object} options.markdown - The site's markdown pipeline, as made by wendMarkdown.make
     * @param {Object} options.wendMarkdown - The pipeline's module, markdown.js
     * @param {Function} options.parseYaml - Parses YAML, as the `yaml` package's `parse`
     * @param {Document} options.dokkument - A document in which to parse HTML
     * @return {PageRecord} The page record - see siteModel.js
     */
    wendPages.readPage = function ({relPath, text, baseURL, markdown, wendMarkdown, parseYaml, dokkument}) {
        const {frontMatter, body} = wendMarkdown.splitFrontMatter(text);
        const params = frontMatter === null ? {} : parseYaml(frontMatter) ?? {};
        const {section, relPermalink} = wendPages.permalinkOf(relPath);
        const content = wendMarkdown.renderBody(markdown, body);
        return {
            kind: "page",
            type: params.type ?? (section || "page"),
            section,
            title: params.title ?? "",
            date: params.date ? new Date(params.date).toISOString() : undefined,
            lastmod: params.lastmod ? new Date(params.lastmod).toISOString() : undefined,
            relPermalink,
            permalink: baseURL + relPermalink,
            outputPath: relPermalink + "index.html",
            params,
            sourcePath: "content/" + relPath,
            content,
            ...wendPages.summarise(content, dokkument)
        };
    };

    /**
     * Order pages as the site lists them - newest first
     * @param {PageRecord} a - A page
     * @param {PageRecord} b - Another
     * @return {Number} Their order
     */
    wendPages.byDateDesc = (a, b) => (b.date ?? "").localeCompare(a.date ?? "");

    /**
     * Determine whether a list page lists a regular page - the home page those of the site's main sections, and a
     * section's list those of its section - as siteModel.load lists them
     * @param {PageRecord} list - The list page's record
     * @param {PageRecord} page - The regular page's record
     * @param {Object} config - The site's configuration
     * @return {Boolean} `true` if the list lists it
     */
    wendPages.lists = function (list, page, config) {
        return list.kind === "home" ? (config.mainSections ?? ["post"]).includes(page.type) :
            list.kind === "section" ? list.title === page.section : false;
    };

    /**
     * Make the shadow URL of a post held in the browser, not yet published - the first page of the list of its section,
     * with a fragment naming its source
     * @param {String} sourcePath - Its source, e.g. "content/post/2026-11-30-a-new-post.md"
     * @return {String} Its shadow URL, site-relative, e.g. "/post/#fluid-shadow=content/post/2026-11-30-a-new-post.md"
     */
    wendPages.shadowURL = function (sourcePath) {
        const {section} = wendPages.permalinkOf(sourcePath.replace(/^content\//, ""));
        return "/" + (section ? section + "/" : "") + "#" + wendPages.shadowKey + "=" + encodeURIComponent(sourcePath).replace(/%2F/g, "/");
    };

    /**
     * Read a post held in the browser, not yet published - as `readPage` reads it, but reached at its shadow URL. One
     * not yet given a title, as a new post begins, is titled `untitledTitle`, so that the lists listing it show a link
     * to it, rather than an empty one, which can't be seen
     * @param {Object} options - What it is read with, as for `readPage`, `relPath` relative to the content directory
     * @return {PageRecord} The page record, whose `relPermalink` is its shadow URL
     */
    wendPages.readHeld = function (options) {
        const page = wendPages.readPage(options);
        const shadow = wendPages.shadowURL(page.sourcePath);
        const title = String(page.title).trim() === "" ? wendPages.untitledTitle : page.title;
        return {...page, title, relPermalink: shadow, permalink: options.baseURL + shadow, held: true};
    };

    // The title shown of a post held in the browser which has none yet
    wendPages.untitledTitle = "Untitled post";

    /**
     * Read the source a shadow URL's fragment names
     * @param {String} hash - The fragment, as `location.hash`, e.g. "#fluid-shadow=content/post/x.md"
     * @return {String|null} The source, or null if the fragment names none
     */
    wendPages.shadowSource = function (hash) {
        const match = new RegExp("^#" + wendPages.shadowKey + "=(.+)$").exec(hash || "");
        return match ? decodeURIComponent(match[1]) : null;
    };

    /**
     * Fold the posts held in the browser into the slice of the site's model from which a page was booted - see
     * pageBoot.js - as the build would once they are published: each is listed by the lists listing its section, in
     * order of date, and, with a shadow, the page renders the record of the post it names in place of its own
     * @param {Object} slice - The page's slice, `{patch, pages, shared}`
     * @param {PageRecord[]} held - The records of the posts held, each with `relPermalink` its shadow URL
     * @param {String|null} shadow - The source of the post the page's shadow URL names, or null
     * @return {Object} `{pages, pagesByPermalink}` - the records the page renders, and those it looks pages up in
     */
    wendPages.foldHeld = function (slice, held, shadow) {
        const config = slice.patch.config;
        const published = slice.shared.pagesByPermalink || Object.fromEntries(slice.pages.map(page => [page.relPermalink, page]));
        const pagesByPermalink = {...published, ...Object.fromEntries(held.map(page => [page.relPermalink, page]))};
        const shown = shadow ? held.find(page => page.sourcePath === shadow) : null;
        let pages;
        if (shown) {
            // Its neighbours in its section, of those the page holds the records of, as siteModel.load links them
            const siblings = Object.values(pagesByPermalink).filter(page => page.kind === "page" && page.section === shown.section)
                .sort(wendPages.byDateDesc);
            const at = siblings.indexOf(shown);
            const link = other => other && {title: other.title, relPermalink: other.relPermalink};
            pages = [{...shown, prevInSection: link(siblings[at + 1]), nextInSection: link(siblings[at - 1])}];
        } else {
            pages = slice.pages.map(page => {
                const paginator = page.paginator;
                let togo = page;
                // Only the first page of a list is folded into - a post written now is the newest, which heads its list
                if (paginator && paginator.pageNumber === 1) {
                    const listed = held.filter(post => wendPages.lists(page, post, config));
                    if (listed.length > 0) {
                        const size = paginator.pages.length < (config.pagerSize ?? 10) ? Infinity : paginator.pages.length;
                        const merged = [...paginator.pages.map(permalink => pagesByPermalink[permalink]).filter(one => one), ...listed]
                            .sort(wendPages.byDateDesc).slice(0, size).map(one => one.relPermalink);
                        togo = {...page, paginator: {...paginator, pages: merged,
                            allPages: [...listed.map(post => post.relPermalink), ...paginator.allPages || []]}};
                    }
                }
                return togo;
            });
        }
        return {pages, pagesByPermalink};
    };

    return wendPages;
});
