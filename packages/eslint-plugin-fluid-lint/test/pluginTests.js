"use strict";

// Tests of eslint-plugin-fluid-lint - run with: npm test, in this package. Texts are linted through ESLint's own API,
// with the plugin's recommended configuration, checking that fluid-lint's diagnostics reach ESLint under the right
// rule, severity and location, in JavaScript and in SFCs, and with their fixes offered as suggestions.

const {ESLint} = require("eslint");
const plugin = require("../index.js");

let passed = 0;
const failures = [];

/**
 * Assert a condition
 * @param {Boolean} condition - The condition
 * @param {String} message - What it asserts
 */
const expect = function (condition, message) {
    if (condition) {
        ++passed;
    } else {
        failures.push(message);
    }
    console.log((condition ? "ok - " : "not ok - ") + message);
};

const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [{files: ["**/*.js"], languageOptions: {ecmaVersion: 2022, sourceType: "script"}}, ...plugin.configs.recommended]
});

// As above, with rules of ESLint's own applied to JavaScript - as a project's configuration applies them - and with
// their fixes applied
const ruleConfig = [{
    files: ["**/*.js"],
    languageOptions: {ecmaVersion: 2022, sourceType: "script", globals: {fluid: "readonly"}},
    rules: {"semi": "error", "no-undef": "error", "no-unused-vars": "error"}
}, ...plugin.configs.recommended];
const ruleLinter = new ESLint({overrideConfigFile: true, overrideConfig: ruleConfig});
const fixingLinter = new ESLint({overrideConfigFile: true, overrideConfig: ruleConfig, fix: true});

/**
 * Lint a text through ESLint
 * @param {String} text - The text
 * @param {String} filePath - The name of its file, whose extension selects how it is linted
 * @param {ESLint} [linter] - The linter - by default, one applying fluid-lint's rules alone
 * @return {Promise<Object[]>} ESLint's messages
 */
const messagesOf = async function (text, filePath, linter = eslint) {
    const [result] = await linter.lintText(text, {filePath});
    return result.messages;
};

const run = async function () {
    const clean = await messagesOf(`fluid.def("my.a", {$layers: "fluid.viewComponent", v: "{self}.w"});\n`, "clean.js");
    expect(clean.length === 0, "A well-formed layer lints clean");

    const broken = await messagesOf(`fluid.def("my.a", {\n    v: "{self.w"\n});\n`, "broken.js");
    expect(broken.length === 1, "An unclosed reference is reported once");
    expect(broken[0] && broken[0].ruleId === "fluid-lint/errors" && broken[0].severity === 2, "as an error of fluid-lint/errors");
    expect(broken[0] && broken[0].line === 2, "on its line");
    expect(broken[0] && broken[0].suggestions && broken[0].suggestions.length === 1, "with its fix offered as a suggestion");
    expect(broken[0] && broken[0].fix === undefined, "and not applied by --fix");

    const warned = await messagesOf(`fluid.def("my.a", {v: "$compute:my.f(\\"x\\")"});\n`, "warned.js");
    expect(warned.length === 1 && warned[0].ruleId === "fluid-lint/warnings" && warned[0].severity === 1,
        "A quoted compact argument is reported as a warning of fluid-lint/warnings");

    const disabled = await messagesOf(`// eslint-disable-next-line fluid-lint/errors\nfluid.def("my.a", {v: "{self.w"});\n`, "disabled.js");
    expect(disabled.length === 0, "A diagnostic of JavaScript may be disabled by a comment");

    const notConfig = await messagesOf(`const v = "{self.w";\n`, "plain.js");
    expect(notConfig.length === 0, "A String outside a layer record is not read as configuration");

    const sfc = `<script>\nfluid.def("my.b", {\n    $layers: "fluid.templateViewComponent",\n    v: "{self.w"\n});\n</script>\n` +
        `<template>\n    <p>@{title</p>\n</template>\n`;
    const sfcMessages = await messagesOf(sfc, "widget.vue");
    expect(sfcMessages.length === 2, "An SFC's script and template are linted");
    expect(sfcMessages.every(message => message.ruleId === "fluid-lint/errors"), "under fluid-lint/errors");
    expect(sfcMessages[0] && sfcMessages[0].line === 4, "at the line of the SFC, within its script");
    expect(sfcMessages[1] && sfcMessages[1].line === 8, "and within its template");

    const sfcClean = await messagesOf(`<script>\nfluid.def("my.b", {$layers: "fluid.templateViewComponent"});\n</script>\n<template><p>@{title}</p></template>\n`, "clean.vue");
    expect(sfcClean.length === 0, "A well-formed SFC lints clean");

    // The JavaScript of an SFC, linted by the rules applied to JavaScript files
    const sfcSyntax = await messagesOf(`<template><p></p></template>\n<script>\nfluid.def("my.b", {\n    a: 1,,\n});\n</script>\n`, "syntax.vue");
    expect(sfcSyntax.length === 1 && sfcSyntax[0].fatal && sfcSyntax[0].line === 4,
        "A syntax error in an SFC's script is reported, at its line of the SFC: " + JSON.stringify(sfcSyntax));

    const sfcRules = [`<template>\n    <p>@{title}</p>\n</template>\n<script>\nfluid.def("my.b", {\n    $layers: "fluid.templateViewComponent"\n});\n`,
        `my.b.f = function () {\n    return undeclared\n};\n</script>\n<script>\nconst unused = 1;\n</script>\n`].join("");
    const ruled = await messagesOf(sfcRules, "ruled.vue", ruleLinter);
    const byRule = Object.fromEntries(ruled.map(message => [message.ruleId, message]));
    expect(byRule.semi && byRule.semi.line === 9 && byRule.semi.column === 22,
        "A rule of JavaScript is applied to an SFC's script, at its line and column of the SFC: " + JSON.stringify(byRule.semi));
    expect(byRule["no-undef"] && byRule["no-undef"].line === 9 && /undeclared/.test(byRule["no-undef"].message),
        "An undeclared name in an SFC's script is reported");
    expect(byRule["no-unused-vars"] && byRule["no-unused-vars"].line === 13, "as is one of its second script, at its line of the SFC");
    expect(!ruled.some(message => message.ruleId === "no-undef" && /'my'/.test(message.message)),
        "The root of a layer an SFC defines is a global, as Infusion makes it");
    expect(ruled.length === 3, "and its declaration is not itself reported: " + JSON.stringify(ruled.map(message => message.ruleId)));

    const [fixed] = await fixingLinter.lintText(sfcRules, {filePath: "fixed.vue"});
    expect(fixed.output && fixed.output.includes("    return undeclared;\n") && fixed.output.split("\n").length === sfcRules.split("\n").length,
        "ESLint's fix of an SFC's script is applied at its place in the SFC");

    const inTemplate = await messagesOf(`<template>\n    <script>not JavaScript at all</script>\n</template>\n`, "markup.vue", ruleLinter);
    expect(inTemplate.length === 0, "A <script> within an SFC's template is markup, not linted as JavaScript");

    console.log(`# ${passed} passed, ${failures.length} failed`);
    if (failures.length > 0) {
        process.exitCode = 1;
    }
};

run();
