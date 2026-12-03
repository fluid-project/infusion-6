# Conflicts in a site's committed build, and where its output should live

Context: each time a wend site - ponder, or the sandbox `edit-in-infusion-review` - is updated to new releases of
Infusion and wend, pulling from its origin conflicts in its built output, chiefly `docs/fluid-trace.json`, and the
conflict has to be resolved by hand. The question was whether the trace depends on the versions of the packages, and,
more broadly, how the workflow could be made robust for people who manage a site with standard git tools - e.g. RStudio
- knowing nothing of wend.

## Mechanism

The version is a single line of the trace, `"infusion": "6.7.16"`. The conflict doesn't come from it, but from the
built site having two writers on one branch:

1. Locally, a person updates the packages, runs `wend-build`, and commits `docs/` along with `package.json` - e.g.
   ponder's `fa29145`, whose trace records `"commit": null`, as a local build does.
2. Meanwhile the "Build site" workflow (`.github/workflows/build-site.yml`) has built origin's state after some other
   push, run `git add docs`, and committed `Build site for <sha>` - e.g. ponder's `ca0e7ac`.

A new release changes the infusion line, the template's hash, the hashes of the theme's SFCs and the `output` hash of
every page, so the two traces differ on almost every line, as do the pages and scripts beneath `docs/`, and git can't
merge them. It isn't only the trace: the HTML, `index.model.json`, `js/digests.json` and versioned scripts such as
`js/fluid-markdown/wend-markdown-1.4.3.js` conflict or are added on both sides as well - the trace is only where the
conflict is most visible. Nor is it only releases: a content edit conflicts too, if both sides have built since they
diverged.

Whichever side of such a conflict is kept, it's stale once the other side's sources are merged, and the workflow
rebuilds after the push regardless. The resolution is therefore pure ceremony.

## Local mitigations tried, and why they fall short

A `bump` script was added to the `package.json` of each site, ending as:

```json
"bump": "git add -A && git checkout --no-overlay HEAD -- docs && npm run build && git commit"
```

- `git add -A` stages everything, then `git checkout --no-overlay HEAD -- docs` makes `docs/` match HEAD exactly,
  in both the index and the working tree. A plain checkout leaves files absent from HEAD, which a build always writes
  since some of its scripts are named by version. `git restore --source=HEAD --staged --worktree docs` is the same.
- The build is rerun after the checkout, so that the site may be browsed locally, but its output stays unstaged. It
  precedes the commit so that npm's appending of arguments reaches `git commit`, e.g. `npm run bump -- -m "..."`, and
  so that a failing build commits nothing.
- The local build then leaves `docs/` dirty, so a later `git pull` of the workflow's build commit stops with "Your
  local changes would be overwritten" until `docs/` is discarded again.
- Incidentally, npm exports its own `editor` configuration, defaulting to `vi`, as `EDITOR` to every script it runs,
  so `git commit` there opens vim where a Debian user's git would otherwise fall back to `editor`, i.e. nano. Setting
  `core.editor` overrides it.

Each step works, but each is a special case of what were standard actions - commit, fetch, merge - and none is
available to a person, or tool, unaware of it.

## What git leaves room for

Git does allow merge policy per path, but deliberately not in a form a repository carries with it:

- `.gitattributes` is committed and cloned, and may name a merge driver for a path, e.g. `docs/** merge=ours`. But a
  custom driver must be defined in git configuration, `merge.ours.driver true`, which is never cloned: a repository
  must not be able to make git run commands on a machine by being cloned. Hooks are withheld from clones for the same
  reason.
- The built-in drivers, which need no configuration, don't help. `text` is the ordinary merge; `binary`, and `-merge`,
  still report a conflict, without markers; `union` keeps the lines of both sides, which corrupts JSON and HTML.
- Merges made by GitHub itself, e.g. by a pull request's merge button, use no custom driver at all.

A repository can't, therefore, carry its own merge policy, and a fresh clone or RStudio would behave only on a machine
configured by hand.

One partial remedy needs no policy: git doesn't count an identical change on both sides as a conflict. If the build were
deterministic - today a local trace records `"commit": null` where the workflow's records its commit - a local build and
the workflow's build of the same sources would merge cleanly. But it doesn't meet the common case, where the two sides
were built from different sources - a release on one side, someone's edit on the other - and some rebuild after the
merge is unavoidable. Nor is it needed once local builds never reach git, as below: the trace's `commit`
(`process.env.GITHUB_SHA` in `buildSite.js`) is provenance, read by nothing, and differs between any two builds of
the workflow's own.

## Keeping reactive builds without committing to the source branch

Simply not committing the build, and deploying the site with the actions `upload-pages-artifact` and `deploy-pages`,
would leave nothing to conflict, but each build would start from nothing, discarding the value of wend's reactive
builds, by which only the part of the site invalidated is rebuilt.

But the reactive build needs only that the builder can see its previous output - not that the output lives on the
branch everyone merges. The build need only happen in one place, and that place can keep its own output:

- **The output on a branch of its own (recommended).** The workflow checks out `gh-pages` into `docs/`, builds
  reactively against the trace it finds there, commits and pushes to `gh-pages`, and deploys that same `docs/` with
  `upload-pages-artifact` and `deploy-pages`. The workflow is its sole writer, so it never conflicts; only what was
  invalidated is rebuilt; the output keeps its history of commits. Nobody else need ever check that branch out, and
  every action on the source branch is standard git. The branch is created by the first build.

  Pages publishes the deployment - its source set to "GitHub Actions", `build_type: "workflow"` - rather than
  serving the branch itself. A source naming a branch can only be set once the branch exists, which a new site's
  doesn't when it's made, as below. The workflow needs `pages: write` and `id-token: write` besides
  `contents: write`, declared in the workflow file itself, so that no setting on GitHub is needed for them.
- **The output in the workflow's cache.** `actions/cache` restores the last `docs/` before each build. It's simpler,
  but a cache may be evicted, falling back to a full build, and keeps no history.

Either way, `docs/` is added to `.gitignore`, so that a local `npm run build` is a private preview git never sees, and
the `bump` script can be dropped: updating the packages is a change to `package.json` and `package-lock.json`, committed
and pushed from any tool.

## Consequences for the editor

The extension and the page's editing should be unaffected. `fluid.staticEditing.fetchTrace` in
`src/components/staticEditing/js/fluid-staticEditing.js` reads the trace from the live site, relative to the page,
with a timestamp parameter defeating any cache, to recognise an edit as published - it never reads `docs/` from the
repository. This should hold wherever the site is served from, so long as the trace is served fresh.

## New sites made from the template

[`site-inheritance.md`](site-inheritance.md) designs "Make a variant", once called "Make my own copy of this site": the extension generates a repository from a public
template, `fluid-project/wend-site-template` - not yet made; a throwaway `amb26/wend-template-test` served the probe in
its section 6 - and commits the files particular to the new site, among them `wend.site.json` naming the site copied
as its base. The template carries the workflow, `packages/wend/workflows/build-site.yml`, which the sandbox also uses.

Section 7 of that report has the extension enable Pages from `main` `/docs`, as test 8 of the probe did, and names as
"an alternative for the future", untested, enabling it with `{"build_type": "workflow"}`, the workflow deploying what it
uploads. That alternative is what this report needs: it is the only source which can be set before the site's first
build, and is set by the same single call, `POST /repos/{owner}/{repo}/pages`, which already succeeded with the
extension's `public_repo` scope - though with `build_type: "workflow"` this is still to be verified.

Changing the template workflow, then, makes every site generated from it start without committed output, and its
generated `.gitignore` should name `docs/`.

## The lock file stays on the source branch

`wend.bases.lock.json` remains the one file the workflow commits to the source branch, when its scheduled run finds a
base has moved on. Holding the workflow's pins on `gh-pages` instead was considered and rejected:

- The lock file is an input of the build, not an output. It's what each build is pinned to, and the extension's
  `fluidGitHub.rebuildFromBases` commits it to the source branch deliberately, to rebuild from a base's newer commits.
- Pins held in two places would need a rule for which wins. A build set off by an ordinary push, reading the source
  branch's older lock file, would move the bases back from where a scheduled run had moved them on.
- It doesn't bring back the problem of this report. Nobody edits the lock file by hand, so the workflow's commit of it
  only ever puts the source branch one commit ahead, which an ordinary pull takes in. It never conflicts. And the
  commit is rare: only for a site with bases, and only when one has moved on.

## Status

- Done: the template workflow, `packages/wend/workflows/build-site.yml`, keeps its output on `gh-pages` and deploys it.
  Ponder and edit-in-infusion-review use it, their Pages sources are "GitHub Actions", and `docs/` is ignored. Their
  first runs succeeded, and a build with ponder's new versions went live in 45s, against 64-70s before - see
  [`github-pages-to-action.md`](github-pages-to-action.md).
- Settled: the lock file stays on the source branch, as above.
- Not needed: a deterministic trace. Local builds no longer reach git, and the trace's `commit` is read by nothing.

## Still to be done

New sites are made by the extension as variants of the site viewed - see section 8 of
[`site-inheritance.md`](site-inheritance.md). What it needed:

1. Done: `pages-workflow-probe/probe-pages-workflow.sh` showed that a `public_repo` token may enable Pages with
   `{"build_type": "workflow"}`, and that the first run deploys with the repository's workflow permissions left at
   `read` - see the results in [`github-pages-to-action.md`](github-pages-to-action.md).
2. Done: `fluid-project/wend-site-template` holds the template workflow, the packages a variant is built with, a
   placeholder `wend.site.json` naming no editing, and a `.gitignore` naming `docs/` and `.wend/`, and is ticked
   "Template repository". Its own run of the workflow skipped the build, as a variant's first run does.
