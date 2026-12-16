# Infusion Single File Components for JetBrains IDEs - draft

A plugin for WebStorm, and the other JetBrains IDEs bundling JavaScript support, which reads the `.vue` files of a
project that opts in as Infusion's Single File Components rather than Vue's, and lints them with
[fluid-lint](../../packages/fluid-lint/README.md).

## Opting in

Place a `fluid-ide.json` at the root of the project, or of any directory within it - it governs the `.vue` files
beneath it, the nearest one winning:

```json
{
    "sfc": true,
    "lint": {"node": "node", "module": "@fluid-project/fluid-lint"}
}
```

- `sfc` - read the `.vue` files beneath as Infusion's SFCs.
- `lint` - optional. `module` is resolved from the directory holding `fluid-ide.json`, as node resolves it; `node` is
  the node run. Both default as shown. `"lint": false` reads the SFCs without linting them.

## How

- **`FluidSfcFileTypeOverrider`** (`com.intellij.fileTypeOverrider`) gives a claimed `.vue` file the type
  `Fluid SFC` in place of Vue's, so that neither the Vue plugin's parser nor its inspections see it. A `.vue` file of
  any other project remains Vue's.
- **`FluidSfcLanguage`** is a dialect of HTML, parsed by HTML's parser, so that its `<script>` is JavaScript and its
  `<style>` CSS, with all the IDE's support of them, and its `<template>` HTML.
- **`FluidLintAnnotator`** (`com.intellij.externalAnnotator`) runs `src/main/resources/fluid-lint-runner.mjs` under
  node over the editor's text, and shows fluid-lint's diagnostics.

## Building

`./gradlew buildPlugin` (a Gradle wrapper is yet to be added - `gradle wrapper` makes one), then install
`build/distributions/fluid-sfc-*.zip` by Settings → Plugins → Install Plugin from Disk. `./gradlew runIde` runs a
sandboxed WebStorm with the plugin.

## Not yet done

- Never built or run: the platform's APIs used, `FileTypeOverrider` above all, which lies in an `impl` package, are
  to be checked against the version built for.
- A change to `fluid-ide.json` is seen as files' types are next asked, but files already open are not reparsed - a
  listener on it should ask the platform to re-detect the types of the files beneath it.
- Infusion's interpolations `@{...}` and attributes such as `@onclick` are read by HTML as text and attributes - they
  may draw HTML's own inspections, e.g. of unknown attributes, which a suppressor for the language could quiet.
- One node process is started for each lint - a long-lived one, fed each text in turn, would be faster.
- ESLint, configured for the project, could be run alongside, or in place of, fluid-lint alone.
