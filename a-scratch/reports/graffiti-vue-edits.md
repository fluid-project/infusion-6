# How the Vue profile page wrote its edits to Graffiti

Status: survey, 2026-12-04, of the social.wiki profile page as dumped in
[../social.wiki/social-wiki-page.html](../social.wiki/social-wiki-page.html). Background to
[optimistic-concurrency-for-graffiti.md](optimistic-concurrency-for-graffiti.md).

## 1. Two patterns of writing

| State | How the Vue page writes it |
|---|---|
| Profile (name, picture, bio) | An edit form. Nothing is written until "Save profile" (`saveProfile`). Cancel discards the draft |
| Top friends | An edit list - add, reorder, remove. Nothing is written until "Save friends" (`saveConnections`). Cancel discards |
| Mixtapes | "Add mixtape" uploads and posts on submit. Delete removes at once |
| Guestbook | "Sign guestbook" posts on submit. Delete removes at once |
| Trust | Each click writes at once - a post, or a delete |

- **Discrete actions** - a click or a submit - write at once: Trust, signing the guestbook, adding or deleting.
- **Editing a structured value** is a draft held locally until an explicit Save, with Cancel: the profile and the top
  friends.

Nothing is written on a pause in typing.

## 2. Controls disabled while a write is in flight

Each control which writes is disabled for the duration of its write, and its handler ignores input meanwhile:
- Trust: `:disabled="session === undefined || (session && (trustLoading || trustBusy))"`, its label "Saving…" while
  `trustBusy`, and its handler returning at once if `trustBusy`;
- "Sign guestbook", while `posting`;
- "Add mixtape" and Delete, while `mixtapePosting` or a deletion is in progress;
- within the edit forms, "Save profile" and Cancel while `profileSaving`, and the friends editor's controls while
  `savingConnections`.

So the Save forms are not a different discipline from Trust: they are the case where the write is batched behind a final
button, which is then disabled for its duration as Trust is for its own. Trust is also disabled while the visitor's trust
is first loading (`trustLoading`), since until then a click could not tell trusting from untrusting.

## 3. Lost edits

Drafts are held in memory alone, in Vue refs: the profile's name, bio and picture being edited, and the friends list
(`draftConnections`). The page has no `beforeunload` or `pagehide` handler, nor any warning of unsaved changes. Nor could
it hold a draft anywhere durable, since a social.wiki site's sandboxed frame has no `localStorage`, `sessionStorage` or
IndexedDB. A reload, a navigation away, or simply not pressing Save loses the draft silently - as does a reload while a
Save is in flight, before its write has reached the server.

## 4. What follows for an Infusion page with an overlay

The design of [optimistic-concurrency-for-graffiti.md](optimistic-concurrency-for-graffiti.md) shows each write at once
in an overlay, and commits it after a moment's idleness:
- **No control need be disabled while a write is in flight.** A second click on Trust updates the overlay again, and two
  clicks within the idle delay cancel, writing nothing. This is simpler and more usable than refusing input.
- **Controls are still disabled while the data they act on is first pending**, as Trust is while `trustLoading` - until
  the remote value is known, a click cannot be interpreted.
- **Drafts are lost on a reload, as before**: an edit whose commit has not returned is lost, as a Vue draft was.
- **Committing on idleness changes the editing of structured values.** Where Vue held the profile and the friends as
  drafts until Save, an Infusion page committing on idleness writes them as they are edited. This may mean several
  writes, and, until the user allows similar writes, several prompts. Cancel can no longer simply discard, since what
  was committed must be written back, and half-finished edits are visible to others on their next poll.

  This is the policy adopted. An alternative remains open, should it prove awkward: an editing session might hold its
  writes in the overlay, its commits suspended until the session ends - "Done" committing once, Cancel clearing the
  overlay - which would keep Vue's draft semantics where it had them, without ever showing "Saving…".
