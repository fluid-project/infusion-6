# Initial social.wiki compatibility - two open issues

Status: open, 2026-12-04. Arising from phases 4 and 5 of the social.wiki proof of concept - see
[../social.wiki/workplan.md](../social.wiki/workplan.md) (§5.6, §5.9). See also
[placeholders-and-graffiti-media.md](placeholders-and-graffiti-media.md).

The proof of concept has so far run only on social.wiki's test kernel, `init-test.js`, which backs `window.Graffiti`
with GraffitiLocal, held in the browser. A page viewed through the running socialwiki checkout's View lens, e.g.
`http://localhost:5173/#/v?/mypage?/kawcco.graffiti.actor`, is loaded by the real kernel, `init.js`, and reads genuine
Graffiti, through the data guard. Two issues of compatibility stand between the two.

## 1. Graffiti media within the bio is broken in the Vue page - a non-item

**Closed** (2026-12-04): a page is self-contained, and no Vue page renders an Infusion page. No patch is needed; the
notes below are kept for the conditional cases listed under "Whether it matters".

**What happens.** The Infusion page lets an image be dropped into the bio, posted as Graffiti media and written into the
bio's markdown as `![Portrait](graffiti:did!local!…:…)`. The Vue page shows such an image as broken.

**Why.** The Vue page does not template the bio element by element. It renders the bio's markdown with markdown-it, and
inserts the HTML as it stands with `v-html`. The image becomes `<img src="graffiti:…">`, and a browser cannot load a
`graffiti:` URL. The Vue page resolves media only where its own template expects it - the avatar, through
`<graffiti-get-media>`, a component of the shared `@graffiti-garden/wrapper-vue`, which calls `getMedia` and offers the
media's data URL to its slot. A component in HTML inserted by `v-html` is never compiled, so the bio cannot use it as
it stands. Since the Vue page offers no way to put media
into a bio, no bio it has written holds any, and it has never needed to.

The Infusion page renders such an image as an island (`sw.markdownPipeline`'s `islandImages` rule), whose component
fetches the media itself, and the block editor writes it back with its Graffiti URL (`data-fluid-src`).

**Whether it matters.** A page is self-contained, so no Vue page ever renders an Infusion page. The two meet only in
the data: the bio is a field of the owner's profile object, which any document may read. A media image in the bio is
seen broken only where a Vue page renders *that owner's* bio. In the two copies of `mypage` examined (§3), a page
renders only its own owner's bio - friends and commenters are shown by name and picture alone - and nothing in
social.wiki's kernel or lenses reads profiles. So the breakage arises only:
- if the owner goes back to a Vue version of their page, e.g. through the History lens, or keeps another site of their
  own which renders their profile;
- if the owner edits the profile in a Vue version: its Vditor editor would carry the markdown through, but a save
  writes whatever it holds;
- if some other document renders others' bios. Profiles are posted to `site:Social.Wiki` as well as the owner's
  channel, which suggests they are meant to be read beyond the owner's page, though no reader has been seen.

So no patch is needed for the port to work. The rule is an implicit contract only towards these cases. Should any arise,
the options are:
- teach the Vue page the same rule - a patch to that one page alone, which is a social.wiki document like any other,
  not to social.wiki's kernel or lenses. Some 20-30 lines: a markdown-it image rule rendering a `graffiti:` image with
  its URL in a data attribute rather than `src`, and, after each render of the bio (`nextTick`), a pass over those
  images calling `getMedia` and setting each `src` to the data URL, cached per URL. Or else render the bio's tokens
  through a Vue component, so that `<graffiti-get-media>` can be used for its images - more work, no more general;
- a shared rule, e.g. a markdown-it plugin or a `<graffiti-markdown>` component in `wrapper-vue`, would serve every
  Graffiti app which renders markdown - a proposal to Graffiti's maintainers, not ours to make;
- keep the bio's images out of its text, in a field of the profile object which older versions ignore, e.g.
  `bioMedia`, referred to from the markdown by a name the Vue page renders as plain text;
- accept the breakage, as the cost of a newer version's richer bio.

The Graffiti URL is the one stable test: the API specifies only that media URLs begin with a scheme naming their
implementation, and `graffiti:` is common to all. A URL made by the decentralised implementation, as the real kernel's
pages use, has not yet been seen here, and should be checked to pass the same test.

## 2. The kernel's changes to the live DOM

**What happens.** The social.wiki kernel modifies a site's live document in its frame:
- its autosize bridge sets `overflow` overrides marked `!important`, and restores them with a `MutationObserver` if the
  page changes them;
- iframe-resizer appends a `<div>` to the page.

Nothing in the proof of concept has changed or needed to change this.

**Why it does not matter yet.** Editing a page's data, as phases 1-4 do, never serialises the DOM: what is written is
Graffiti objects, and the bio's markdown is serialised block by block from elements of the block editor's own
container.

**The issue.** Phase 5 - editing the page's own HTML source beside the live page, and publishing it as a version - may
read the page back from its live DOM. If it does, the kernel's traces must be stripped first, as wend strips
`data-fluid-hydrated` before writing a page back, or they would be published as part of the page, and accumulate with
each version. Options:
- never serialise the live DOM: hold the page's source as text, edited as text, and only rendered into the frame - which
  the design of phase 5, a source cell mirrored across the frame boundary, suggests anyway;
- or serialise it with a filter knowing the kernel's marks, which must then be kept in step with the kernel.

**Decided** (2026-12-04): the first. Phase 5 never serialises the live DOM. The page's source is held as text, edited
as text and rendered into the frame, so the kernel's changes to the live document never reach what is published, and
nothing depends on the kernel's internals.

## 3. How far `mypage` copies vary

Two copies have been examined: Theia Henderson's (`../social.wiki/social-wiki-page.html`), and another, "Ana's Page"
(owner `did:plc:fmzppxs3t35j5hu3cok3s6tk`), pasted in conversation on 2026-12-04. Each is the site `mypage` of its
owner, which every copy's friends' links assume (`friendPageHref`). Each holds its owner's DID as a constant.

**Common to both, verbatim or nearly:** the script's skeleton - `objectSchema`, the schemas of profile, guestbook, Trust
and top connections, `newest`, `replaceOwnedObjects`, the profile editor with Vditor and its fallback textarea,
`saveProfile` posting to `[owner, "site:Social.Wiki"]`, the friends editor, the guestbook, Trust, and the bio rendered
by markdown-it with `{html: false, linkify: true, breaks: true}` into `v-html`. Both copies descend from one ancestor.

**Where they differ:**
- presentation throughout - stylesheet, masthead, labels and their wording, decoration (Theia's fairy-dust cursor;
  Ana's marquees, sparkles, cursor trail and their switch);
- features: Theia's has mixtapes, Ana's has none, but a "now playing" box whose tracks are written into the HTML;
- static content written into the HTML rather than held in Graffiti - Ana's status, location, mood and masthead title,
  "Ana's Page", where Theia's shows the profile's name;
- small divergences of behaviour: Ana's shows each commenter's picture and name (a further discovery of their
  profiles), lets a friend be added by a bare username (appending `.graffiti.actor`), discovers profiles of friends
  being added before they are saved, and announces the page's title to the kernel (`sw-page-title`); Theia's schema
  helper takes optional fields, which mixtapes need.

**What follows:**
- The data contract - the shapes of the objects all copies read and write - is the stable, shared part; a port is
  compatible with every copy insofar as it keeps to it. Each copy's extra kinds of object, e.g. mixtapes, are read only
  by copies which have adopted them.
- Each page is two kinds of content: data in Graffiti, edited by the owner through the page (phases 1-4), and content in
  the HTML itself, e.g. Ana's status and playlist, edited only by editing the page (phase 5). The latter is a large part
  of what makes a copy its owner's, and so phase 5 matters more than the Theia page alone suggested.
- A fix to rendering, e.g. of media in the bio (§1), must be made in each copy, by its owner. With copies diverging in
  their markup, the fix can't be a patch applied mechanically; it would be a few lines each owner, or their AI editor,
  adds by hand.
