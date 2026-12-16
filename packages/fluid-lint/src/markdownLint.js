// Linting of Markdown - for now, of the length of its lines alone, as markdownlint's line-length rule was configured
// for Fluid's projects by markdownlint-config-fluid: a line may be at most 120 characters, but for those of a code block
// or a table. As markdownlint's, the rule is not strict - a line is let pass whose excess holds no whitespace, e.g. one
// ending with a long URL, since it could be broken no better. Markdown is parsed by @lezer/markdown, with GitHub's
// extensions, to find the code blocks and tables. A front matter block, in YAML, is skipped.

import {parser as markdownParser, GFM} from "@lezer/markdown";

/**
 * @typedef {Object} Diagnostic
 * @property {Number} from - The position at which the problem starts
 * @property {Number} to - The position at which it ends
 * @property {String} severity - "error", "warning" or "info"
 * @property {String} message - A description of the problem
 * @property {Number} line - The number of the line, counted from 1
 * @property {Number} lineStart - The position at which the line starts
 */

export const gfmParser = markdownParser.configure(GFM);

// The nodes whose lines may run past the limit
export const exemptNodes = new Set(["FencedCode", "CodeBlock", "Table"]);

export const defaultMaxLength = 120;

/**
 * The extent of a front matter block opening a document - a line of "---", up to and including the next such line
 * @param {String} text - The document
 * @return {Number} The position at which the front matter ends, or 0 for a document with none
 */
export const frontMatterEnd = function (text) {
    const match = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
    return match ? match[0].length : 0;
};

/**
 * Lint a Markdown document for lines longer than allowed
 * @param {String} text - The document
 * @param {Object} [options] - Options
 * @param {Number} [options.maxLength] - The longest line allowed, by default 120
 * @return {Diagnostic[]} The diagnostics, in order of position
 */
export const lintMarkdown = function (text, options = {}) {
    const maxLength = options.maxLength ?? defaultMaxLength;
    const exempt = [];
    gfmParser.parse(text).iterate({
        enter: node => {
            if (exemptNodes.has(node.name)) {
                exempt.push([node.from, node.to]);
                return false;
            } else {
                return undefined;
            }
        }
    });
    const bodyStart = frontMatterEnd(text);
    const diagnostics = [];
    let from = 0;
    text.split("\n").forEach((rawLine, index) => {
        const line = rawLine.replace(/\r$/, "");
        // A node may begin within its line, e.g. an indented code block after its indentation
        const isExempt = from < bodyStart || exempt.some(([start, end]) => start <= from + line.length && end > from);
        if (!isExempt && line.length > maxLength && /\s/.test(line.slice(maxLength))) {
            diagnostics.push({
                from: from + maxLength,
                to: from + line.length,
                severity: "error",
                message: "Line length " + line.length + " exceeds " + maxLength,
                line: index + 1,
                lineStart: from
            });
        }
        from += rawLine.length + 1;
    });
    return diagnostics;
};
