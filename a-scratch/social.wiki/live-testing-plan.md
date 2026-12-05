# Live testing of the Infusion MyPage on a local social.wiki (design, 2026-12-05)

Follows workplan §15 (phase 6) and §16. The local instance at `http://localhost:5173/` is `vite preview` of
`../socialwiki/dist`, the checkout's built lenses only. No `npm run dev` watchers are running, so a change to a lens takes
effect only after a rebuild. Its kernel is `init.js`, not `init-test.js`. So **every write it makes goes to live Graffiti**
through the data guard, and a site name is a name in social.wiki's one global namespace (`site:<name>` channels).

## 1. Two pages, not one: a dev stub and a seed

They solve different problems and shouldn't be merged.

| | Dev stub (§2) | Seed page (§3) |
|---|---|---|
| Purpose | fast iteration on the SFCs and scripts | the real profile page of `amb26`, which onboarding copies |
| Loads Infusion, SFCs, scripts from | `http://localhost:8091/` (this checkout), by absolute URL | a CDN, inlined (`mypage-hydrated.html` form) |
| Published to Graffiti? | Never needs to be: run as an Edit-lens draft | Yes, once, under a chosen site name |
| Works for anyone else? | No, only on this machine | Yes |

## 2. Fast iteration: the dev stub

### 2.1 Serving the checkout

Run a static server over this checkout on a fixed port, e.g. 8091, that sends `Access-Control-Allow-Origin: *`. A
social.wiki document runs in a sandboxed `srcdoc` frame with an opaque origin, so its fetches carry `Origin: null`
(workplan §5.2). `<script src>` doesn't need CORS, but Infusion's `fluid.fetch` of SFCs does. `test/harness-server.js`
already serves the checkout. Give it a `--cors` flag and a fixed port, or add `test/dev-server.js` beside it. It stays
read-only.

Both origins are http on localhost, so there's no mixed content. Chrome's Private Network Access rules don't apply,
since the frame is already within localhost.

### 2.2 The stub's form

The stub is a third output of the hydration, beside the standard and hydrated pages. `hydrateForGraffiti.js --dev
http://localhost:8091 --owner did:plc:...` writes `pages/mypage-dev.html`:
- it **keeps** each `<fluid-import>` rather than inlining it, and rewrites `%infusion-6/` and `%social-wiki/` to absolute
  URLs on the dev server. Each reload of the preview fetches the SFCs fresh from disk;
- it rewrites the root-relative `<script src="/src/...">` and markdown-it to absolute URLs on the dev server, and the
  kernel to `https://social.wiki/init.js` (the lens injects its own kernel in the frame anyway, so this only matters at
  top level);
- it replaces the harness's fixed owner, `did:local:b3duZXI`, with the given DID, as the Vue page bakes in `const owner`.
  The owner isn't resolved from a handle at runtime: the Vue pages don't, and the converted page (§4) mustn't differ from
  them in this;
- it adds a dev-only `<meta name="sw-dev-server" content="http://localhost:8091">`, so that §2.3 knows where to listen.

The stub is only a few KB, because everything bulky stays on the dev server.

### 2.3 Running it without publishing

Open `http://localhost:5173/#/e?/amb26-dev&path=code` (Edit lens → "Edit in the browser" for a site name not yet
used), and paste the stub. The preview runs the page against **live** Graffiti as the signed-in user, guard included,
and nothing is published. The draft lives in the route, so a browser reload brings it back. Edits to the `.vue` and `.js`
files on disk show after pressing the lens's Refresh. The stub only needs re-pasting when its head changes.

### 2.4 Optional: SFC edits applied live, without Refresh

Once §2.3 works, the dev server can add an endpoint, `GET /__sw-watch`, an EventSource (Server-Sent Events) stream. It
watches `packages/social-wiki/sfc` and `src/**/sfc`, and sends `{layer, url}` on each change. A dev-only script in the
stub, present only with the meta tag, listens to it, fetches the file and calls `fluid.loadSFCText(layer, text)`. The
layer is redefined in place, and the page keeps its state: an edit in progress, its overlays, its discoveries. This is
the live reloading of workplan §14.3 driven from disk rather than from the source pane, so it tests the same machinery.

This touches nothing in socialwiki. Nothing is published, and nothing needs a CDN.

## 3. The seed page: `amb26`'s profile

1. Find amb26's DID. In the browser console of the local instance, signed in, run
   `await graffiti.handleToActor("amb26.graffiti.actor")`, or read it from the session. This makes no write.
2. Run `hydrateForGraffiti.js --cdn --owner <DID>` to write `pages/mypage-seed.html`. It inlines everything, as now,
   and loads Infusion's own files and markdown-it from jsdelivr at a pinned version. This needs the current Infusion
   (inline SFCs, `fluidSuppressBoot`, the `$compute` `isFree` option) published to npm first: the next release, 6.7.23.
   Until then, the seed can only run as a dev stub.
3. Publish it through the Edit lens: "Edit in the browser", paste, then Publish. Use a test name first, e.g.
   `amb26-infusion`, rather than `amb26`, in case `amb26` is taken or protected. Publishing makes a guarded post to live
   Graffiti, so the user presses Publish.
4. Check it as workplan §15 lists. The profile, guestbook and Trust shown are those of the Vue copy, if amb26 has one,
   since both read the same objects.

The seed also serves as the **template** of the conversion (§4): it is a page whose owner is a single constant.

## 4. "Edit live" in the Edit lens (a local, signposted change to socialwiki)

### 4.1 The choice

`PathChoices` gains a path, `"live"`, shown only in edit mode, below "Edit in the browser". Which variant shows depends
on the site's current document (`baselineHtml`):

| Page | Title | Subtitle | On select |
|---|---|---|---|
| Infusion, self-editable | Edit live | This is an Infusion page which can be self-edited live | §4.3 |
| A Vue "mypage" (convertible) | Edit live | Convert to an Infusion page which can be self-edited live | §4.2, then §4.3 |
| anything else | not shown | | |

The lens detects these by markers, not by guessing:
- **Self-editable:** the page declares `<meta name="sw-live-edit" content="infusion">`. Testing for `<fluid-sfc>` alone
  is too weak, because an Infusion page needn't support the protocol of §4.3.
- **Convertible:** the page holds `const owner = "did:...";` and the default page's `<title>MyPage</title>` and `profileSchema`.
  The default page has these, so a page copied from it at onboarding has them too. A tighter marker would be better, and
  is worth asking upstream to add to the default page.

### 4.2 Conversion

Conversion isn't a transpilation of Vue. It means taking the Infusion template and substituting the owner:
- the owner is taken from the Vue page's `const owner`;
- the template is the latest version of a template *site*, e.g. `infusion-mypage`: the seed (§3) with its owner as a
  placeholder. Fetch it as the lens already fetches a site's versions (`getSiteVersions`). Keeping the template as a
  social.wiki site means it is versioned and governed like any other site, needs no CDN, and fits the paper's model.
  For development, a lens parameter `template=<url>` can name the dev stub instead;
- the result becomes the draft (`editorHtml`), so the lens's diff and Publish apply as usual. The site isn't converted
  until the user publishes.

What doesn't survive conversion: anything the owner wrote into their Vue page's HTML rather than into Graffiti, e.g.
Ana's status and playlist (../reports/initial-social-wiki-compatibility.md §3). Their Graffiti data (profile, friends,
guestbook, Trust, mixtapes) carries over in full, since it is never part of the page. The subtitle should warn about the
first: "...live. Content written into the page itself is not carried over."

### 4.3 Entering live editing

A small protocol over the existing `sw-` events, since the preview is an `<sw-transclude>`:
- the lens collapses its left panel (`workflow-body`) to a narrow rail, with a control to restore it, and gives the
  preview the full width;
- lens → page, once the preview has booted: `sw-live-edit {enter: true}`. The page enters its own "Edit live" mode,
  as if its button had been pressed. Only the owner can edit the data, but anyone can edit the layout and the SFCs
  (workplan §5.7). The page's own button stays, for a page viewed outside the lens;
- page → lens, on the page's Publish: `sw-live-source {html}`. The lens sets this as its draft and opens its
  PublishDialog. Currently the page navigates to the Edit lens with a `draft` route parameter. Within the lens, the event
  replaces that and avoids a reload. Outside the lens, the navigation stays;
- the preview's `srcdoc` must **not** be replaced while live editing, or the page reloads and loses its state. So on the
  `live` path, the lens doesn't write `previewHtml` from `editorHtml` (auto-refresh is off, and its checkbox is hidden).

This is workplan §14.5 (a) cut down. The source still lives in the page (model (b)), and the lens only hosts and
publishes. Sending source updates into the page from the lens's CodeMirror can come later.

### 4.4 Building it

The changes are in `lenses/src/edit/PathChoices` (the type and the two buttons), `edit/main.ts` (the `live` path,
detection, conversion, the two events) and `edit/template.html` (the collapsed rail). After each change, the lenses must
be rebuilt (`npm run build --workspace @socialwiki/lenses`, then `tsx build.mts`, both to be read before they're run)
before `vite preview` serves them. Alternatively, run `npm run dev`, whose watchers rebuild. Either way it writes only
within the socialwiki checkout.

## 5. Order

1. Add the dev server and the `--dev` hydration (§2.1-2.2). Run the stub as an Edit-lens draft against live Graffiti
   (§2.3). This is where UI design iteration starts.
2. Add the in-page side of §4.3 (`sw-live-edit`, `sw-live-source`, the meta). This is testable in the harness with
   a fake parent.
3. Add the lens side of §4 to the socialwiki checkout.
4. Release Infusion, then publish the seed (§3) and the template site.
5. Add §2.4 (live SFC reload from disk) if the Refresh cycle feels slow.

## 6. Decisions for the user

- the site names: `amb26-dev` for drafts, `amb26-infusion` (then `amb26`?) for the seed, `infusion-mypage` for the
  template;
- whether the lens change (§4) is to be offered upstream, or stays a local edit as the `browser-imports.mts` one is;
- the dev server's port.
