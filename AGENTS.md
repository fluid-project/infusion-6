## Code style

 - Plain JavaScript with JSDocs
 - All strings double-quoted
 - No one-line if or else blocks - e.g. always use
```
   if (condition) {
   ...
   } else {
   ...
   }
```
  - Do not return early from functions, use long if instead.
  - If possible, first branch of if statement condition should not be negated.
  - JSDocs using @return, with capitalised built-ins, e.g. String, Number, Any, with [] for array syntax
  - Do not use Void return type
  - Begin all node.js files with `"use strict";`. ESLint 10 reports `/* eslint-env */` comments as errors - a file's
    environment, e.g. node's globals, is given by its pattern in `eslint.config.js`, so list a new node file there

## Layer definitions
 - The definition passed to `fluid.def()` must bind to nothing in an outer scope, so that it could be carried to another
   environment and mean the same there. Outside function bodies it holds only literals, references and function
   expressions - no call expressions, e.g. `materials: readMaterials()`, and no `new`. Every name it uses, within its
   functions too, is a global name, e.g. `fluid.tests.todos`, never a variable declared outside the definition. State
   gathered from the environment is acquired after creation, e.g. by a `$compute` or `$bindable`
 - The material of a layer's definition is frozen once defined (`fluid.freezeLayerMaterial`), and is mat-forming: read
   through a proxy, including as the argument of a computation, effect or method, a write within it, e.g.
   `that.list.push(item)`, is applied to the component as an immutable update of the member, never to the definition.
   Never mutate material reached by an escape hatch - `fluid.unwrapProxy`, or `fluid.def(name)` read back. A test
   logging what effects see keeps its log outside the component - see
   a-scratch/reports/nested-writes-to-plain-material.md and a-scratch/reports/linting-considerations.md

## Testing instructions
 - Run npm test in node to run virtually all view tests
 - A couple of view-specific tests (e.g. verifying that CSS rules have applied) require running in a real browser - run
npm run test:browser-qunit to run the same test pages in headless Chromium, or pass it particular pages, e.g.
tests/framework-tests/core/html/FluidViewTests.html
 - Run npm run test:browser to run the demo scripts listed in infusion.tests.browser of package.json
 - Run, e.g. node tests/test-core/qunit/js/fqunit-cli.js tests/framework-tests/core/html/FluidILTests.html to run a
   single test file

## Debugging the cell graph
When something updates, re-renders or turns over unexpectedly, ask the graph why before instrumenting it:
 - `fluid.cell.explain(cell)` returns the names of the cells along the whole chain of cause of the cell's last change,
   e.g. `["flatMergedComputer for path story-6.lostPlants", "potentia for path story-6.lostPlants (set: first write to
   cards of component at path story-6.lostPlants, ...)", "during $effect at path load of ...", ...]`. It follows each
   cell's `_dirtyFrom` back to the cell whose change began the reaction, reports why that cell was `set` (its
   `_setCause` - the `cause` and source markers supplied to `cell.set`), and continues from the update during which it
   was set (`_setDuring`), so that the chain reaches past each write to what provoked it. With no argument it explains
   the update in progress, so it may be called from within a `$compute` or `$effect`
 - `fluid.cell.findCause(cell)` returns the same chain as cells, stopping at the first write;
   `fluid.cell.findAllCauses()` gathers the causes of each source of the reaction in progress
 - `fluid.cell.pendingEffects()` lists the effects holding the graph unsettled - `hydrate.js` reports each with what it
   awaits
 - Pass `{cause: "..."}` to `cell.set` to record why a write was made, for diagnostics alone - unlike a `source`, it
   takes no part in propagation
 - Cells are named on construction, by convention `<role> for path <component path>` - e.g. `potentia for path ...`,
   `flatMergedComputer for path ...`, `computeInstance for path ...`, `$sitedRef for site ...`, `Layer store signal for
   layer ...`, `$effect at path <member> of component at path ...`. To profile, or to find when events happen, wrap
   `fluid.cell.update` in the page and filter on `cell.name`, masking instance numbers (`/\d+/g`) to aggregate
 - With logging on (`fluid.setLogging(true)`), the first write to a member of a component which is not yet live is
   logged with its writer, since it remerges the whole component and turns over everything beneath it - see
   `fluid.pathToLive`

## Code workflow
 - Agents do not commit code, all updates reviewed by humans
 - Don't issue commands changing git state
 - Don't change state in GitHub (issues, comments, pull requests, labels, releases, etc.) or in any other stateful
   system outside this machine (other hosted services, APIs, databases, package registries, deployments, messaging)
   without an explicit instruction to do so. An ambiguous request is not an instruction - ask first

## Bumping versions
 - Infusion is the framework alone. Its components and in-browser editor are released apart, as
   `@fluid-project/fluid-components` in packages/fluid-components, and social.wiki's pages as
   `@fluid-project/social-wiki` - a change to one of them bumps that package alone, unless it needs a change to the
   framework, when Infusion is bumped too and the package's `peerDependencies` raised to name that release
 - When bumping Infusion's version, update it in all of these together: `version` in package.json, the two entries for
   infusion-6 itself at the head of package-lock.json, and the version held in source, `fluid.version` in
   src/framework/core/js/FluidCore.js, e.g. `fluid.version = "Infusion 6.7.10";`
 - The versions of the packages beneath packages/, e.g. wend, wend-theme-beautiful, fluid-components and social-wiki,
   are each bumped in its own package.json and in its entry in the root package-lock.json, and the extension's in
   extension/edit-in-infusion/manifest.json

## Commit messages
 - Name each issue resolved by its FLUID ID in the title, e.g. FLUID-7003, and close it with a closing keyword placed
   immediately before its GitHub reference, e.g. Resolves #3 or Resolves fluid-project/infusion-6#3. The FLUID ID is
   7000 plus the GitHub issue number
 - GitHub closes an issue only when a keyword - close, closes, closed, fix, fixes, fixed, resolve, resolves or
   resolved - directly precedes its reference. A bare reference, e.g. FLUID-7003 (fluid-project/infusion-6#3), only
   links the commit to the issue, as does one separated from its keyword, e.g. Resolves FLUID-7003
   (fluid-project/infusion-6#3)
 - Each issue needs a keyword of its own - write "Resolves #36, resolves #37", since "Resolves #36, #37" closes
   only #36. An issue is closed once the commit reaches the default branch

## Issue references
 - Issues are titled with a prefix FLUID-7xxx, where xxx is the GitHub issue number, e.g. FLUID-7026: Improve error
   feedback cycle to AI
 - In code, refer to an issue by its bare ID, e.g. FLUID-7026
 - In Markdown, link the ID to the issue, e.g. [FLUID-7026](https://github.com/fluid-project/infusion-6/issues/26)
 - In other text, follow the ID with the issue URL, e.g. FLUID-7026
   (https://github.com/fluid-project/infusion-6/issues/26)
