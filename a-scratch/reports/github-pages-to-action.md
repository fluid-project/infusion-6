# Moving a wend site's Pages source from a branch to GitHub Actions

Context: item 3 of [`committed-build-output-conflicts.md`](committed-build-output-conflicts.md). The built site moves
off the source branch: the workflow keeps its output on `gh-pages`, for its reactive builds, and deploys it with
`upload-pages-artifact` and `deploy-pages`. GitHub Pages must then publish the workflow's deployment, rather than serve a
folder of a branch. This covers switching the existing sites, and making new sites this way.

Before the change, as read from the Pages API:

| Site | Source | Domain |
|---|---|---|
| ponder | `main` `/docs`, `build_type: legacy` | custom, `ponder.org.uk`, also in `docs/CNAME` |
| edit-in-infusion-review (the sandbox) | `main` `/docs`, `build_type: legacy` | `amb26.github.io/edit-in-infusion-review/` |

Status: done for both sites. The owner switched both sources to "GitHub Actions" ahead of the new workflow, accepting a
spell in which the sites didn't update. Each site's first run of the new workflow then succeeded: ponder's, seeded from
its committed `docs/`, in 45s; edit-in-infusion-review's, with `docs/` already removed from `main`, building its 14
pages from nothing, in 31s. Both sites now ignore `docs/`. What remains for new sites is
`pages-workflow-probe/probe-pages-workflow.sh`, below.

## Existing sites

The change is one setting per repository, made by its owner, in Settings → Pages → Build and deployment → Source,
choosing "GitHub Actions", or by `gh api -X PUT repos/<owner>/<repo>/pages -f build_type=workflow`. Doing so makes an
environment, `github-pages`, to which only `main` may deploy, as suits these sites.

The order, for a switch made without interruption:

1. Push the new workflow while `docs/` is still on `main`. Its first run seeds `gh-pages` from `docs/`, builds, and
   pushes to `gh-pages`. Its deploy should fail or do nothing while Pages still serves the branch - which isn't
   verified, so watch that run. The site serves `main` `/docs` meanwhile.
2. Switch the source to "GitHub Actions".
3. Run the workflow again, or push any change, so that it deploys.
4. Check the live site: its pages are the new build; `fluid-trace.json` fetched with a `?t=` parameter is fresh, as the
   extension relies on; an edit committed from the extension is recognised as published.
5. Only then commit the removal of `docs/` from `main` and its addition to `.gitignore`. Until then, switching the
   source back is a rollback.

Having switched first, as here, steps 1 and 3 merge: the first run of the new workflow seeds, builds and deploys.

What else changes with the source:
- **Custom domain.** A deployment's `CNAME` file isn't read. The domain is held only by the Pages settings, where
  `ponder.org.uk` is already, so it should carry over. Check it after the switch, and that HTTPS is still enforced.
- **No Jekyll.** Neither site has a `.nojekyll`, so Pages has been passing `docs/` through Jekyll, which drops files and
  directories whose names begin with `_` or `.`. A deployment is served as it is, so any such file would begin to be
  served - probably harmless, but look for any in `docs/`.
- **Speed and caching.** A deployment is usually quicker than a branch build, and the cache in front of the site is the
  same. The extension's check for publication already bypasses it.

## New sites, made by the extension

In `extension/edit-in-infusion/js/github.js`, the creation of a site, after generating its repository from the template
as [`site-inheritance.md`](site-inheritance.md) section 5 describes, would enable Pages with

```
POST /repos/{owner}/{repo}/pages
{"build_type": "workflow"}
```

in place of `{"source": {"branch": "main", "path": "/docs"}}`. Since it names no branch, it may be made at once, before
the site's first build has made `gh-pages`. The template's workflow declares the permissions deploying needs, `pages:
write` and `id-token: write`, in its own file, so the step of `site-inheritance.md` section 5 setting the workflow's
token to write remains only for its pushes to `gh-pages`.

Unverified:
- that a token with only `public_repo` may make this call with `build_type: "workflow"`;
- that the first deployment then succeeds with no other setting.

`pages-workflow-probe/probe-pages-workflow.sh` settles these, modelled on the earlier
`site-inheritance-scope-probe/probe-template-scopes.sh`. Its template holds only `pages-workflow-probe/probe.yml`: the
permissions and GitHub-facing steps of wend's workflow, without wend. It creates repositories on GitHub, so is run by
hand, as before.

## Results of the probe

Run by hand on 2026-12-03, with a classic token holding only `public_repo`, generating `amb26/wend-pages-site-test`
from a template `amb26/wend-pages-template-test` holding only `pages-workflow-probe/probe.yml`. Every step passed:

| Step | Result |
|---|---|
| 1 | Generation from the template: 201, accepted scopes `public_repo, repo`, as in `site-inheritance.md` section 6 |
| 2 | `main` existed after 3s |
| 3 | Enabling Pages with `{"build_type": "workflow"}`: 201, before any `gh-pages` existed. Pages then reported `build_type: workflow`, at `https://amb26.github.io/wend-pages-site-test/` |
| 4 | The repository's default workflow permissions: `read`, left so |
| 5 | Committing `wend.site.json`: 201 |
| 6 | Two runs, both successful: the generated commit's, which did nothing, since its `wend.site.json` named no editing, and the commit's, which built and deployed |
| 7 | `gh-pages` existed, pushed by the workflow |
| 8 | The page was served, "Deployed from 77b1d0e" |

So:
- The extension can make a new site publish from the workflow's deployments with the token it already holds, by one
  call, as soon as the repository exists.
- The permissions the workflow declares in its own file are enough, both to push `gh-pages` and to deploy, though the
  repository's default is `read`. The call setting the workflow's token to write, which section 5 of
  `site-inheritance.md` included, isn't needed, and the scope it would ask is no longer a question.
- The check of `wend.site.json` for `editing` keeps the generated commit's run from building or deploying.

The responses, headers and bodies, are archived in `pages-workflow-probe/pages-probe-results/`. They hold no token: the only
matches for "Authorization" are GitHub's `Vary` headers.
