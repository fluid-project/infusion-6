"use strict";

// A markdown pipeline for markdown held in Graffiti, e.g. the bio of a social.wiki profile - phase 4 of
// a-scratch/social.wiki/workplan.md. It offers the interface of a site's pipeline as Infusion's static editing reads it
// from a global - see wend's js/markdown.js: `make`, `browserLibs`, `splitFrontMatter`, `segment`, `renderBody` and
// `renderSource` - configured by options rather than fixed, so that it reads markdown by the convention its authors
// wrote it in:
//     window.swBioMarkdown = sw.markdownPipeline({
//         markdown: {html: false, linkify: true, breaks: true},
//         islandImages: [{test: url => url.startsWith("graffiti:"), layers: "sw.profilePage.mediaImage"}]
//     });

// Within a function, since `sw` is declared by sw-graffiti.js, and classic scripts share their global declarations
(function () {
    const sw = window.sw = window.sw || {};

    /**
     * @typedef {Object} IslandImageRule
     * @property {Function} test - Accepts the URL of an image, and returns `true` if it is to be rendered as an island
     * @property {String} layers - The layers of the island's component, which resolves the URL, e.g. fetching Graffiti media
     */

    /**
     * @typedef {Object} MarkdownPipelineOptions
     * @property {Object} [markdown] - markdown-it's options, e.g. `{html: false, linkify: true, breaks: true}`
     * @property {IslandImageRule[]} [islandImages] - Rules for images whose URLs a browser cannot load
     */

    /**
     * Escape text for an attribute's value
     * @param {String} text - The text
     * @return {String} The escaped text
     */
    sw.escapeAttr = text => String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

    /**
     * A markdown-it plugin rendering each image whose URL a rule accepts as an island: an element bearing `fluid-layers`,
     * holding the URL as `data-fluid-src` rather than `src` - a browser cannot load e.g. a Graffiti media URL - for the
     * island's component to resolve. The block editor writes the image back with the URL it bears - see
     * fluid.markdownSerializer.sourceAttribute. Any other image is rendered as markdown-it renders it
     * @param {IslandImageRule[]} rules - The rules
     * @return {Function} The plugin
     */
    sw.islandImages = rules => md => {
        const image = md.renderer.rules.image;
        md.renderer.rules.image = function (tokens, index, options, env, self) {
            const token = tokens[index];
            const src = token.attrGet("src") || "";
            const rule = rules.find(candidate => candidate.test(src));
            let togo;
            if (rule) {
                const alt = self.renderInlineAsText(token.children || [], options, env);
                const title = token.attrGet("title");
                togo = `<img fluid-layers="${sw.escapeAttr(rule.layers)}" data-fluid-src="${sw.escapeAttr(src)}" alt="${sw.escapeAttr(alt)}"`
                    + (title ? ` title="${sw.escapeAttr(title)}"` : "") + ">";
            } else {
                togo = image(tokens, index, options, env, self);
            }
            return togo;
        };
    };

    /**
     * Make a markdown pipeline configured by options - see the head of this file
     * @param {MarkdownPipelineOptions} options - The pipeline's options
     * @return {Object} The pipeline
     */
    sw.markdownPipeline = function (options) {
        const markdownOptions = options.markdown || {};
        const pipeline = {
            options,
            // Read by the block editor, so that it writes markdown by the same convention - see
            // fluid.blockEditor.serializerOptions
            breaks: markdownOptions.breaks === true,
            /**
             * Make the renderer
             * @param {Object} libs - The libraries, as `browserLibs` finds them
             * @return {Object} The markdown-it instance
             */
            make: libs => libs.markdownIt(markdownOptions).use(sw.islandImages(options.islandImages || [])),
            browserLibs: scope => ({markdownIt: scope.markdownit}),
            // Markdown held in Graffiti has no front matter
            splitFrontMatter: text => ({frontMatter: null, body: text}),
            renderBody: (md, body) => md.render(body),
            renderSource: (md, text) => md.render(text),
            /**
             * Segment markdown into its top-level blocks, each with the lines of its source and its rendering - as wend's
             * `segment`, without its shortcodes and footnotes. A block of raw markup holding a widget's element, which a
             * pipeline rendering HTML passes through, is an island
             * @param {Object} md - The renderer, as made by `make`
             * @param {String} body - The markdown
             * @return {Object[]} The blocks, in order
             */
            segment: (md, body) => {
                const env = {};
                const tokens = md.parse(body, env);
                const blocks = [];
                let start = 0;
                let depth = 0;
                tokens.forEach((token, i) => {
                    depth += token.nesting;
                    if (depth === 0) {
                        const first = tokens[start];
                        blocks.push({
                            // A block of raw markup holding a widget's element is an island, as wend's pipeline
                            // marks it, which the block editor edits as a widget rather than as text
                            kind: first.type === "html_block" && /fluid-layers=/.test(first.content) ? "island" : first.type.replace(/_open$/, ""),
                            tag: first.tag || undefined,
                            startLine: first.map ? first.map[0] : null,
                            endLine: first.map ? first.map[1] : null,
                            html: md.renderer.render(tokens.slice(start, i + 1), md.options, env)
                        });
                        start = i + 1;
                    }
                });
                return blocks;
            }
        };
        pipeline.renderer = pipeline.make(pipeline.browserLibs(window));
        /**
         * Render markdown - for a page which renders it itself, e.g. as the original renders the bio
         * @param {String} markdown - The markdown
         * @return {String} The HTML
         */
        pipeline.render = markdown => pipeline.renderer.render(markdown);
        return pipeline;
    };
})();
