# "Make a variant": implementation

Context: the "Edit in Infusion" extension's panel now makes a *variant* of the site being viewed. A variant is a new
site of the user's own whose base is the site viewed. It inherits all of the site's content, layout and configuration,
and follows its changes, while holding only what the user changes. The design is in
[`site-inheritance.md`](site-inheritance.md), section 8. The variant is published as described in
[`github-pages-to-action.md`](github-pages-to-action.md).

A new scenario makes a variant end to end against the mock GitHub, and every test passes. Nothing has yet been tried
against real GitHub.

## What the user sees

- **A button in the panel's header** on any page: "Make a variant of this site".
- **A notice below it** on a site the user is signed in to but can't commit to: "You can't commit to owner/site, so
  edits made here can't be published. Make a variant of this site…", with a **Make a variant** button. If the user
  isn't signed in, the notice doesn't appear, since signing in might give them access.
- **A window of the extension's own**, `variant.html`, where the user confirms. It explains what a variant is, and
  suggests a free name (`<site>-variant`) in their account and a title (the site's own, followed by " - a variant").
  It checks the name as they type. Pages on the site can't reach this window, so no page script can create a
  repository in someone's account without them seeing it; commits are confirmed the same way.
- **Then the panel says the variant is being built**, checks until it's published, and links to it with "Open your
  variant".

## What the extension does

Using only the `public_repo` scope:

1. Reads the parent's `wend.site.json`, its editing configuration and the latest commit on its branch.
2. Creates `<login>/<name>` from `fluid-project/wend-site-template` and waits for it to be ready.
3. Turns on Pages with `build_type: "workflow"`.
4. Makes one commit that replaces the template's placeholder with:
   - `wend.site.json`, naming the parent as the base;
   - `wend/editing.json`, the parent's, pointed at the new repo;
   - `wend.json`, with the title and `baseURL`;
   - `wend.bases.lock.json`, pinning the parent at its latest commit.

The lock file matters: without it, the workflow's scheduled run treats the site as having no bases and never moves the
variant on to the parent's latest commits.

## Tests

- **`extension/test/variant-scenario.js`:** 23 of 23 pass. It's added to `test:extension`. It checks:
  - a user who can commit isn't shown the notice;
  - a user who can't is shown it, and the window's suggested name and title;
  - the four committed files and their contents;
  - Pages set to `workflow`;
  - the variant is built and the panel links to it;
  - the variant's copy of `post/hello/` comes from the parent and carries the variant's own title.
- **To support it,** the mock GitHub now:
  - creates repositories from a stand-in template, `extension/test/fixtures/wend-site-template`;
  - serves their Git Data API, contents and Pages;
  - runs their builds with the parent as the base.
- **Other checks:** lint is clean on all 268 files; `npm test` passes 2663 of 2663; the other 15 extension scenarios
  pass unchanged.

**One limit of the mock:** a mock build uses the repository as it is when the build starts, not the commit that
triggered it. So the scenario can't show the template's first commit being skipped. It checks that the stand-in's
placeholder names no editing instead, and the real template's run did skip on GitHub.

## Renaming

"Soft fork" and "my own copy" are replaced by "variant" in `packages/wend/README.md`, the reports and the inherit
scenario's comment. The extension's README has a new Variants section and lists `variant.html`.
`site-inheritance.md` has a new section 8 describing the feature as built.

## Not done yet

Variants in an organisation rather than the user's own account, and private variants.

## To do

- The template's `README.md` and `package.json` description in `~/Source/gits/wend-site-template` were also edited to
  say "variant"; those need committing and pushing.
- The extension changes ship in the next release: Infusion for the panel, plus a new extension version.
- The first real test is to make a variant of the sandbox from an account that can't commit to it.
