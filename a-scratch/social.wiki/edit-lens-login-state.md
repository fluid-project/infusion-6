# Login state in social.wiki's Edit lens - why a page is signed out there

Status: diagnosis, and a page-side remedy, 2026-12-10. Found while editing a MyPage live whose draft had lost its
guestbook widget, the only control which offered to sign in. See [workplan.md](workplan.md) and
[live-testing-plan.md](live-testing-plan.md).

## 1. Summary

A page shown in social.wiki's View lens stays signed in from one visit to the next. The same page shown in the Edit
lens's preview is signed out every time the lens is entered. This is not a lost session but social.wiki's permission
model at work: a Graffiti session is granted to a *permission scope*. View derives a page's scope from a hash of its
HTML, so it is stable while the page's code is. Edit gives its preview a fresh random scope each time the lens loads,
so no session has ever been granted to it.

A login is granted to the scope which asks for it. A control in the Edit lens's own chrome would therefore sign in the
lens, not the page in its preview. The page has to ask for itself. The Infusion MyPage now offers to sign in, from a
bar of its own, whenever no one is signed in on it, whatever widgets it holds.

## 2. How a session reaches a page

The kernel, `init.js`, runs each document in a sandboxed frame, nested as the lenses nest them:

```
top window (kernel)  →  lens frame (View or Edit)  →  page frame
```

- **Scope.** Each frame's scope is a path of identities, one per frame boundary, from the `id` of the `<sw-transclude>`
  element hosting it (`kernel/src/bridges/source.ts`, `sourceFromElement`). A host without an `id` is given a random
  one. `permission-scope="inherit"` makes a child share its parent's scope, which the kernel gives only the top-level
  lens host (`kernel/src/init.ts`). The frame learns its scope as `window.guard.id`
  (`kernel/src/bridges/graffiti/identity.ts`).
- **Relaying.** Each frame boundary serves Graffiti to the child over RPC (`@graffiti-garden/wrapper-iframe-rpc`,
  `serveGraffiti`). On connecting, a child is replayed the logins its host has seen, and later `login` and `logout`
  events are forwarded.
- **Filtering.** `withGuardSource` (`@graffiti-garden/wrapper-data-guard`, `source.js`) filters each login by the
  session's `guardSites`, the scopes the guard - `guard.graffiti.garden` - has granted it. A frame whose scope is not
  among them is not shown the session, and a request to sign in carries the requesting frame's scope, so that the
  guard grants it to that scope.

So a page is signed in only if the guard has granted the session to the page's own scope.

## 3. View and Edit, compared

| | View lens | Edit lens |
|---|---|---|
| Preview host's `id` | SHA-256 of the document's HTML (`lenses/src/view/main.ts`) | `crypto.randomUUID()`, once per lens load (`lenses/src/edit/main.ts`, `previewTranscludeId`) |
| Scope across visits | Stable while the published version is | New on every load of the lens |
| Signed in on return | Yes, once granted | No - never granted |
| Rationale given | "Changing the content resets its Graffiti permission scope; changing only the query does not" | None stated - a draft is code which has not been granted anything |

View's comment states the principle: a grant is tied to particular code. A draft is unpublished code, which may differ
from anything granted before, and Edit treats it accordingly. Even a hash of the draft would change as it is edited,
and the Infusion MyPage changes its own text as it is edited live.

## 4. Consequences for the Infusion MyPage

- Entering Edit, e.g. by "Edit Page" in Theia's mypage shell, which edits the site named by the owner's DID, or by
  social.wiki's own Edit, shows the page signed out.
- Signing in was offered only by the guestbook widget's "Log in to say hi", and by Trust, which asks to sign in when
  pressed signed out. A draft without either, as one may be after its layout is edited, had no ready way to sign in.
- Signed out, the owner cannot edit live - "Edit live" is offered to the owner alone - nor write the profile, trust or
  the guestbook.
- The Edit lens's own Publish signs in the *lens* if need be (`ensurePublishSession`). That publishes the site, but
  does not sign in the page in the preview.

## 5. The remedy - the page asks for itself

In `packages/social-wiki/sfc/sw-profilePage.vue`:

- `signedOut`, computed from `session` by `sw.profilePage.isNull`, is true once it is known that no one is signed in.
  The session is pending until Graffiti reports, and an `@if` over a pending value shows nothing, so the offer never
  flashes up before the session is known.
- A bar at the top of the page, `.sign-in-toolbar` - "You're not signed in on this page", with a **Log in** button
  invoking the page's existing `login`, `sw.profilePage.login`, on its own Graffiti connection. Its request therefore
  carries the page's scope.

It is shown in any lens, to the owner and visitors alike, whatever widgets the page holds.

`packages/social-wiki/test/mypage-test.js`, step `runSignIn`, opens the page without its guestbook: signed out, it offers
to sign in; signed in, it does not. The harness's Graffiti is GraffitiLocal, which signs in from local storage rather
than through the guard, so pressing the button is left to the real social.wiki.

## 6. Options in social.wiki itself

None of these is made here - each is a question for social.wiki's design, and its maintainer.

- **A stable scope for the preview**, e.g. derived from the site's name and the lens. The page would stay signed in
  across visits to Edit, at the cost of the principle that a grant is tied to particular code - an unpublished draft
  would act with whatever its site was granted.
- **Sign in the preview from the lens's chrome.** A Log in control in the Edit lens which asks the guard on behalf of the
  preview's scope - the relay already scopes requests coming from the preview, but the lens's own `graffiti.login()`
  carries only the lens's scope. It would need the lens to issue a login with the preview's source path.
- **Say so.** The preview might be marked as signed out, with its scope's meaning, so that a missing sign-in is not
  taken for a bug - as it was here.

## 7. Diagnosing

- In the page's frame, `window.guard.id` is its scope - a JSON path. Under Edit, its last member changes each time the
  lens is loaded. Under View, it is the hash of the version shown.
- `sw.profilePage.diagnose()`, in the page's frame, reports what the page knows of its lens and its owner.
- A session filtered out by `withGuardSource` produces no event in the page at all; a sign-in requested and refused
  arrives as a `login` event with an error.
