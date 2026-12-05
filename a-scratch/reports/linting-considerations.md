# Linting considerations - a definition which binds to nothing outside it

Status: tabled, 2026-12-04. Recorded meanwhile as a rule in AGENTS.md ("Layer definitions") and in the system prompt
of the AI arena (`fluid.ai.arena` in src/components/askAnything/fluid-ai-arena.js). Arose from obstacle 6 of the
self-templating social.wiki page - see [social-wiki-template-embedding.md](../social.wiki/social-wiki-template-embedding.md) and
[nested-writes-to-plain-material.md](nested-writes-to-plain-material.md).

## 1. The rule

A conformant `fluid.def(name, definition)` can be carried to another environment with the assurance that it has bound
to nothing in an outer scope - a broader condition than JSON serialisability, and the one entailed by the capability
model, in which every outer reference is by a global name, and so resolves in the environment receiving it:
- **disallowed, outside any function's body:** call expressions, e.g. `swPage.readMaterials()`, or a spread of one,
  `...sw.graffiti.referents({…})`; and `new` expressions;
- **allowed:** literals of every kind; template literals whose `${…}` obey the same rules; function expressions;
- **every identifier**, within function bodies too, resolves either to a binding declared within the definition - a
  parameter, or a local of one of its functions - or to none at all, and so is global. One resolving to a variable
  declared outside the definition - a `const` of the file, a local of an enclosing function, a closure - is the
  violation. Calls within function bodies are fine, since they run later, in whatever environment the definition is in.

The first violation met: `materials: swPage.readMaterials()`, in the self-templating page, which called out at the
moment of definition and made the page's state part of the definition. Its second: `...sw.graffiti.referents({…})`,
a userland helper splicing generated members into the definition.

## 2. What we have to determine the scope of a name

Linting is hosted in two places, very differently equipped:
- **ESLint has scope analysis already.** It runs `eslint-scope` over every file it lints (installed in node_modules). A
  rule can ask `context.sourceCode.getScope(node)` of any node; each scope lists its `references`, each resolved to the
  variable it binds to, or left unresolved as an implicit global (the scope's `through`). The rule: find each
  `fluid.def(name, body)`; within `body`, outside function bodies, report call and `new` expressions; for every
  identifier reference within `body`, check that it resolves to a variable declared within `body`, or to none. Some
  60-80 lines, as a rule of `packages/eslint-plugin-fluid-lint`, beside those relaying fluid-lint's diagnostics, and
  run by `npm run lint` over Infusion, the demos, and the scripts of SFCs through the plugin's processor.
  One subtlety: classic scripts share their global declarations - `const sw` at the top of sw-graffiti.js is, in a
  browser, a global reached by name - but ESLint sees a file's top-level `const` as declared in its own scope. So a
  reference to a top-level `const` of the same file is flagged, and one to a name declared in another file passes as
  global - which is right for "transmittable".
- **fluid-lint proper has none.** It parses with lezer, so as to run in the browser, within the CodeMirror source view.
  Lezer gives a syntax tree, with `VariableDefinition` and `VariableName` nodes, but no scopes. A scope walker would
  have to be written - declarations by `var`, `let`, `const`, functions, parameters, destructuring, `catch` and
  classes, with hoisting. For this rule it could be conservative: gather every binding declared within the definition,
  and accept any other name only if it is declared nowhere else in the file. A few hundred lines to do well.

Proposed, when taken up: the ESLint rule first - cheap, exact, and broad in its reach; the lezer form for the live
editor once the rule's semantics have settled.
