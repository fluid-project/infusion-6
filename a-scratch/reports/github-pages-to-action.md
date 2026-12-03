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

Status: the owner has switched both sources to "GitHub Actions", ahead of the new workflow, accepting a spell in which
the sites don't update - the old workflow commits `docs/` but deploys nothing.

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

The probe `site-inheritance-scope-probe/probe-template-scopes.sh` settles these, with its step 8's body changed and a
template whose workflow deploys. It creates repositories on GitHub, so is run by hand, as before.
