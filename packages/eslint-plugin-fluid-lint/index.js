"use strict";

// eslint-plugin-fluid-lint - reports the diagnostics of fluid-lint, packages/fluid-lint, through ESLint. fluid-lint
// parses with lezer rather than espree, and reads each String configuring a layer by the grammar of configuration's
// runes, checking references, compact records, templates and the directives of layer records as Infusion reads them.
//
// - The rules `fluid-lint/errors` and `fluid-lint/warnings` report fluid-lint's diagnostics of each severity in
//   JavaScript, so that each may be configured, or disabled by a comment, as any other rule
// - The processor `fluid-lint/vue` lints a Single File Component whole, since ESLint does not parse one of itself.
//   Its diagnostics are reported under the same rule names, at the severity fluid-lint gives them. The JavaScript of
//   each <script> at its top level is also given to ESLint, as a block named "<n>.js", so that the rules applied to
//   JavaScript files apply to it, and their messages and fixes are reported at its place in the SFC. fluid-lint's own
//   rules are not applied to the blocks, since its linting of the SFC whole covers them. The root of the name of each
//   layer a block defines, e.g. "wend" of fluid.def("wend.shortcode.figure", ...), is declared to ESLint as a global,
//   since Infusion makes it one
//
// fluid-lint is an ES module, loaded by require, as node supports from version 22.12. A fix which fluid-lint proposes
// is offered as a suggestion rather than applied by --fix, since it is a guess at what was meant.

const {lint, scriptBlocks} = require("@fluid-project/fluid-lint");

const ruleNames = {error: "errors", warning: "warnings"};

// The diagnostics of each SourceCode, cached so that both rules lint it once
const cache = new WeakMap();

/**
 * The diagnostics of fluid-lint for a SourceCode
 * @param {SourceCode} sourceCode - The SourceCode of the file being linted
 * @return {Diagnostic[]} Its diagnostics
 */
const diagnosticsOf = function (sourceCode) {
    let togo = cache.get(sourceCode);
    if (!togo) {
        togo = lint(sourceCode.text, "js");
        cache.set(sourceCode, togo);
    }
    return togo;
};

/**
 * Make a rule reporting fluid-lint's diagnostics of one severity
 * @param {String} severity - "error" or "warning"
 * @return {Object} The rule
 */
const makeRule = function (severity) {
    return {
        meta: {
            type: severity === "error" ? "problem" : "suggestion",
            docs: {
                description: `Report fluid-lint's ${severity}s in the configuration of Infusion layers`
            },
            hasSuggestions: true,
            schema: []
        },
        create: function (context) {
            const sourceCode = context.sourceCode || context.getSourceCode();
            return {
                "Program:exit": function () {
                    diagnosticsOf(sourceCode).filter(diagnostic => diagnostic.severity === severity).forEach(diagnostic => {
                        const report = {
                            loc: {
                                start: sourceCode.getLocFromIndex(diagnostic.from),
                                end: sourceCode.getLocFromIndex(Math.max(diagnostic.to, diagnostic.from))
                            },
                            message: diagnostic.message
                        };
                        if (diagnostic.fix) {
                            report.suggest = [{
                                desc: diagnostic.fix.label,
                                fix: fixer => diagnostic.fix.changes.map(change => fixer.replaceTextRange([change.from, change.to], change.insert))
                            }];
                        }
                        context.report(report);
                    });
                }
            };
        }
    };
};

/**
 * Merge the changes of a fix into one, replacing the whole range they span, as a suggestion of a processor's message
 * must be
 * @param {String} text - The text which the fix changes
 * @param {Fix} fix - The fix
 * @return {Object} The change, as {range, text}
 */
const mergeChanges = function (text, fix) {
    const changes = [...fix.changes].sort((a, b) => a.from - b.from);
    const from = changes[0].from, to = Math.max(...changes.map(change => change.to));
    let merged = "", pos = from;
    changes.forEach(change => {
        merged += text.slice(pos, change.from) + change.insert;
        pos = Math.max(pos, change.to);
    });
    return {range: [from, to], text: merged + text.slice(pos, to)};
};

/**
 * Convert a position within a text to a line and column, as ESLint reports them - lines from 1 and columns from 1
 * @param {Number[]} lineStarts - The position of the start of each line of the text
 * @param {Number} pos - The position
 * @return {Object} The location, as {line, column}
 */
const locOf = function (lineStarts, pos) {
    let line = 0;
    while (line + 1 < lineStarts.length && lineStarts[line + 1] <= pos) {
        ++line;
    }
    return {line: line + 1, column: pos - lineStarts[line] + 1};
};

/**
 * Declare to ESLint, in a comment, the globals which a block of JavaScript makes by defining layers - the root of the
 * name of each, which Infusion creates as a global as the layer is defined, other than `fluid`, a global already
 * @param {String} text - The block's text
 * @return {String} The comment, or "" if the block defines none
 */
const globalsComment = function (text) {
    const roots = new Set([...text.matchAll(/\bfluid\.def\(\s*["']([A-Za-z_$][\w$]*)[.]/g)].map(match => match[1]));
    roots.delete("fluid");
    return roots.size > 0 ? "/* global " + [...roots].join(", ") + " */" : "";
};

/**
 * Shift a fix, or the fix of a suggestion, made within a block of an SFC, to where the block lies in the SFC
 * @param {Object} fix - The fix, as {range, text}
 * @param {Object} block - The block, as {from, prefix} - the position in the SFC at which it begins, and the text
 * prefixed to it as it is linted
 * @return {Object} The fix, as made within the SFC
 */
const shiftFix = (fix, block) => ({range: fix.range.map(pos => pos - block.prefix.length + block.from), text: fix.text});

/**
 * Convert a message of ESLint's linting of a block of an SFC into one of the SFC - its location, and those of its fix
 * and suggestions
 * @param {Object} message - The message, of the block
 * @param {Object} block - The block, as {from, loc, prefix} - the position in the SFC at which it begins, its location,
 * and the text prefixed to its first line as it is linted
 * @return {Object} The message, of the SFC
 */
const shiftMessage = function (message, block) {
    const lineOf = line => line === undefined ? undefined : line + block.loc.line - 1;
    const columnOf = (line, column) => line === 1 && column !== undefined ? Math.max(1, column - block.prefix.length) + block.loc.column - 1 : column;
    const togo = {...message, line: lineOf(message.line), column: columnOf(message.line, message.column),
        endLine: lineOf(message.endLine), endColumn: columnOf(message.endLine, message.endColumn)};
    if (message.fix) {
        togo.fix = shiftFix(message.fix, block);
    }
    if (message.suggestions) {
        togo.suggestions = message.suggestions.map(suggestion => ({...suggestion, fix: shiftFix(suggestion.fix, block)}));
    }
    return togo;
};

// The messages of fluid-lint for each SFC, and its blocks of JavaScript, held from preprocess to postprocess
const pending = new Map();

const vueProcessor = {
    meta: {
        name: "fluid-lint/vue"
    },
    /**
     * Lint an SFC whole, holding its messages for postprocess, and return its JavaScript for ESLint to lint
     * @param {String} text - The SFC
     * @param {String} filename - Its file name
     * @return {Object[]} The blocks to be linted by ESLint - the text of each <script> at its top level, as {text, filename}
     */
    preprocess: function (text, filename) {
        const lineStarts = [0];
        for (let i = 0; i < text.length; ++i) {
            if (text[i] === "\n") {
                lineStarts.push(i + 1);
            }
        }
        const messages = lint(text, "vue").map(diagnostic => {
            const start = locOf(lineStarts, diagnostic.from), end = locOf(lineStarts, Math.max(diagnostic.to, diagnostic.from));
            const message = {
                ruleId: "fluid-lint/" + (ruleNames[diagnostic.severity] || "warnings"),
                severity: diagnostic.severity === "error" ? 2 : 1,
                message: diagnostic.message,
                line: start.line,
                column: start.column,
                endLine: end.line,
                endColumn: end.column
            };
            if (diagnostic.fix) {
                message.suggestions = [{
                    desc: diagnostic.fix.label,
                    fix: mergeChanges(text, diagnostic.fix)
                }];
            }
            return message;
        });
        const blocks = scriptBlocks(text).map(block => ({...block, loc: locOf(lineStarts, block.from), prefix: globalsComment(block.text)}));
        pending.set(filename, {messages, blocks});
        return blocks.map((block, i) => ({text: block.prefix + block.text, filename: i + ".js"}));
    },
    /**
     * Return the messages of an SFC - those held from fluid-lint's linting of it, and those of ESLint's linting of each
     * of its blocks of JavaScript, at their places in the SFC
     * @param {Object[][]} messageLists - The messages of ESLint's linting of each block
     * @param {String} filename - The file name of the SFC
     * @return {Object[]} Its messages, in order of position
     */
    postprocess: function (messageLists, filename) {
        const held = pending.get(filename) || {messages: [], blocks: []};
        pending.delete(filename);
        // A message within the comment declaring a block's globals, e.g. that one is unused, is of nothing in the SFC
        const ofSFC = (message, block) => !(message.line === 1 && message.column <= block.prefix.length);
        const fromBlocks = messageLists.flatMap((list, i) => list.filter(message => ofSFC(message, held.blocks[i]))
            .map(message => shiftMessage(message, held.blocks[i])));
        return [...held.messages, ...fromBlocks].sort((a, b) => a.line - b.line || a.column - b.column);
    },
    // ESLint's fixes of a block, e.g. of its layout, are applied to the SFC - fluid-lint's own are offered only as
    // suggestions
    supportsAutofix: true
};

const plugin = {
    meta: {
        name: "@fluid-project/eslint-plugin-fluid-lint",
        version: "1.0.0"
    },
    rules: {
        errors: makeRule("error"),
        warnings: makeRule("warning")
    },
    processors: {
        vue: vueProcessor
    }
};

// The flat configuration for ESLint 9 and later: both rules, at the severities fluid-lint gives its diagnostics, and the
// processor for Single File Components
plugin.configs = {
    recommended: [{
        name: "fluid-lint/recommended",
        plugins: {"fluid-lint": plugin},
        rules: {
            "fluid-lint/errors": "error",
            "fluid-lint/warnings": "warn"
        }
    }, {
        name: "fluid-lint/vue",
        files: ["**/*.vue"],
        processor: "fluid-lint/vue"
    }, {
        // The JavaScript of an SFC, linted by fluid-lint with the SFC whole - see the processor
        name: "fluid-lint/vue-blocks",
        files: ["**/*.vue/**"],
        rules: {
            "fluid-lint/errors": "off",
            "fluid-lint/warnings": "off"
        }
    }]
};

module.exports = plugin;
