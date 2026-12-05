# Optimistic concurrency for Graffiti - edits honoured at once, in userland

Status: implemented in the proof of concept, 2026-12-04 - see §6. Follows phase 3 of the social.wiki proof of concept - see
[../social.wiki/workplan.md](../social.wiki/workplan.md). See also [graffiti-vue-edits.md](graffiti-vue-edits.md), on how
the original Vue page wrote its edits.

## 1. Goal

An edit to state held in Graffiti should appear to be honoured at once, in the manner of wend's claims, rather than
behind "Saving…" flags. The policy should live in one place - the bridge between the page's component tree and the
remote world - so that a page declares *what* it holds in Graffiti, and writes it as it would write any member, with a
minimum of boilerplate. All of this is to be done in userland, without a new Integration Language directive.

## 2. What Graffiti offers

**Latency.** A write made by a social.wiki site travels:
- from the site's frame, through the kernel's relay at each frame boundary (`postMessage`);
- to the data guard's iframe, `guard.graffiti.garden`;
- possibly to a confirmation for the user;
- to the actor's storage server, one HTTPS round trip.

In the steady state this is a network round trip. The proof of concept runs against `GraffitiLocal`, where it takes
milliseconds, and production latency has not been measured here.

The page's own writes reach its discoveries as soon as the call returns, since `GraffitiSynchronize` dispatches each
post and delete to the discoveries whose channels and schema admit it. The changes of others, or of the same person in
another tab, arrive only with the next poll - every five seconds in the proof of concept's adapter.

**Prompts.** The guard confirms each operation with the user, unless they have granted "Allow For All Similar Data"
for an earlier one. That permission covers operations on data with the same property names and value types, until it
is revoked, or the site changes - so every newly published version of a site prompts afresh (UIST paper, §4.3.2).
Until the user grants it, every write prompts. A policy committing each small edit as its own write would prompt
constantly; one coalescing edits would prompt less.

**Receipts.** `post` resolves with the object as stored, with its permanent `url` - the receipt, and its identity
thereafter. `delete` resolves with the object deleted, and `postMedia` with the media's URL. Failures are thrown:
forbidden, not found, or refused by the user.

**No conditional writes.** Objects are immutable. "Editing" one means posting a new object and deleting the old one,
and readers take the newest by `time` (`replaceOwned`). There is no compare-and-swap, as wend's commits make against a
file's git SHA. Only an object's actor may write it, so the only conflicts possible are between one person's tabs or
devices.

**No batching.** Each `post`, `delete` and `postMedia` is a separate call, separately relayed and separately guarded.
Replacing a profile with a new picture is at least three - `postMedia`, `post`, `delete` - with no atomicity.
`replaceOwned` posts before deleting, so that a failure leaves an old version as well, rather than nothing. The
profile page's state is spread across several objects, often in different channels - profile, top connections,
mixtapes, guestbook entries, trust - which cannot be combined. The only batching possible is coalescing repeated edits
to one referent into one write.

## 3. Policy: last write wins, nothing stored

Since a write settles as soon as its call returns, and conflicts can arise only between one person's own tabs:
- **No persistence of edits.** Nothing is held across a reload. An edit is in flight only for the duration of a call.
- **Last write wins.** Conflicts are ignored, as Graffiti's own model of the newest object already resolves them.
- **No conflict state.** Unlike wend's claims, which survive in IndexedDB until the site publishes them, and which may
  meet a conflict when committed.

What remains of wend's claims is the overlay: from the moment of a write until its call returns, the written value is
shown in place of the remote one.

## 4. Design

### 4.1 Each referent held at one place in the tree

A component declares each referent held in Graffiti under one root member, `graffiti`, so that what is remote is
obvious at a glance. Each referent combines:
- **a query** - the declarative record of phase 1a, `{channels, schema, where, select}`;
- **a write policy** - how a write to it reaches Graffiti: `"replace"`, for an owned singleton such as a profile, by
  `replaceOwned`; `"add"`, for a member of a collection, such as a guestbook entry, by `post`; `"remove"`, by `delete`;
  or `"toggle"`, for presence or absence, such as Trust, by `post` or `delete`.

### 4.2 Expressed with the existing Integration Language

A referent needs nothing beyond what the Integration Language already offers:
- **The overlay** - a `$reactiveRoot`, `graffiti.$overlay`, holding the value written to each referent while its write is
  in flight.
- **The remote value** - a `$compute` over the query, as `sw.graffiti.query` already makes it.
- **The value shown** - a `$lens` whose `source` is the overlay, at the referent's path: its `forward` arc shows the
  overlaid value if there is one, and the remote value otherwise. Its `backward` arc writes the value written into the
  overlay. A write to the referent, `that.graffiti.profile.value.name = "Ada"`, or a template's binding
  `value="@{graffiti.profile.value.name}"`, is thereby taken up at once.
- **The commit** - an `$effect` over the overlay, which, after a moment's idleness, commits each referent whose overlay
  differs from its remote value, by its write policy, in a queue per referent, as deferred `$method` invocations are
  queued. Media held within a write, e.g. a dropped picture as a Blob, is posted first, and its URL substituted. Once
  the call returns, the referent's overlay is cleared, and the remote value, now updated by `GraffitiSynchronize`, shows
  through.

A failure leaves the overlay in place, marked with the error, for the page to show, retry or discard.

### 4.3 Minimal boilerplate, in userland

Layers are data, so the members of a referent can be made by a function. A userland helper in the adapter,
`sw.graffiti.referents({...})`, returns the members of the `graffiti` root for each referent declared:

```js
fluid.def("sw.profilePage", {
    $layers: "fluid.component",
    graffiti: sw.graffiti.referents({
        profile: {query: {channels: ["{profilePage}.owner"], schema: "{profilePage}.profileSchema",
            where: {…}, select: "newest"}, write: "replace"},
        trust: {query: {…}, write: "toggle"},
        guestbook: {query: {…}, write: "add"}
    }),
    …
});
```

The page then needs none of its present machinery:
- no busy flags (`saving`, `trustBusy`, `posting`);
- no error members;
- no `saveProfile`, `toggleTrust` or `signGuestbook` functions.

A toggle writes `graffiti.trust.present = !graffiti.trust.present`. Signing the guestbook writes a new entry into
`graffiti.guestbook`. Each referent exposes the state of its write, `graffiti.profile.$write`, with its `pending` and
`error`, for any page wishing to show them. Controls disabled while what they act on is pending (phase 3) remain as
they are.

The helper expands records the Integration Language already resolves - references, `$compute`, `$lens` and `$effect`
in their usual expanded forms - so that the members it makes are ordinary members, readable and explicable as any other.

### 4.4 If a primitive must be generalised

Should a userland helper prove insufficient - e.g. should the lens and effect not compose as described - the fallback is
not a Graffiti-specific directive, but a general `$storage` primitive: a member held in some remote store, whose
handlers are named by fully qualified function records in the traditional expanded style:

```js
profile: {
    $storage: {
        read: {func: "sw.graffiti.query", args: ["{self}.graffiti", {channels: …}, "{self}.session"]},
        write: {func: "sw.graffiti.replace", args: ["{self}.graffiti", "{0}", "{self}.session"]}
    }
}
```

The primitive would own the overlay, the queue and the commit, and the store would be named by nothing but its
handlers.

## 5. Decisions

- **Commit on idleness**: a second after the last write to a referent, with a timer per referent, so that typing into
  one does not hold back the commit of another, e.g. a click on Trust.
- **Clear the overlay on the receipt**: a referent's overlay is cleared once the call writing it returns, and not before,
  so that nothing flickers back in the window between `replaceOwned`'s post and its delete.
- **An edit in flight at a reload is lost** - as it would be in any design over Graffiti.
- **Partial writes**: the first write to a referent seeds its overlay with its remote value, and later writes change
  only their path. The commit writes the whole merged value, so that e.g. a name and a picture edited together are one
  write.
- **Collections** (`"add"`): the overlay holds the entries not yet posted, shown as the newest, each cleared by its own
  receipt.
- **Toggles** (`"toggle"`): the overlay holds the presence intended, and the commit posts or deletes what reaches it.
  Two clicks within the idle delay cancel, and write nothing.
- **Media**: a Blob held in the overlay is shown as a data URL, and posted first in the commit, its URL substituted.
- **Failure**: the overlay is kept, marked with its error, for the page to show. The next write to the referent retries
  its commit.
- **Prompts**: until the user has allowed similar writes, the guard's confirmation arrives a moment after an edit rather
  than on an explicit Save. This follows from committing on idleness, and is accepted.

## 6. Implementation

`sw.graffiti.referents(spec)`, in `packages/social-wiki/js/sw-graffiti.js` (formerly `a-scratch/social.wiki/poc/sw-graffiti.js`), returns the members of §4.2, to be spread
into a component's layer. The profile page declares:

```js
...sw.graffiti.referents({
    profile: {query: "profileQuery", write: "replace"},
    trust: {query: "trustQuery", write: "toggle", value: "trustValue"},
    guestbook: {query: "guestbookQuery", write: "collection"}
})
```

The component holds its Graffiti connection as `connection` - formerly `graffiti`, now the root of its referents - and
its session as `session`. With this, the page lost its busy flags and their labels (`saving`, `trustBusy`, `posting`),
its error members, and `saveProfile`, its Save and Cancel buttons. Editing the profile ends with Done. Each policy:
- **replace** - the profile. The lens shows the profile's value. A picture dropped is written as the File itself,
  shown at once as a data URL, and posted as media when the profile is committed. A value written back unchanged is
  not posted.
- **toggle** - Trust. The lens shows presence, as a Boolean. A click writes `graffiti.trust = !trusted`.
- **collection** - the guestbook. The lens shows the entries added and not yet seen remotely, then the remote entries
  not removed. `sw.graffiti.addTo` and `sw.graffiti.removeFrom` write it - the lens itself refuses a write.

The smoke test checks that each edit is shown at once and committed once idle:
- a name typed shows in the masthead at once, and a picture dropped at once;
- Graffiti comes to hold the one new profile, its picture posted as media;
- Trust is posted once idle;
- a note signed and deleted shows at once.

### What it exposed

- **Values read from a component are proxies, and must not be written back as they are.** The overlay, received by the
  commit's effect, and the overlay entry, received by the lens's arcs, arrive as Infusion's proxies onto their sites.
  Written back, e.g. the remainder of a settled entry, an element of the overlay held a proxy onto its own site, and
  every later read recursed without end. Everything the helper writes is first copied as plain data
  (`sw.graffiti.copyEntry`, which unwraps proxies at each level and keeps Blobs).
- **A frozen unavailable value could not be proxied** (Infusion, `fluid.unavailableProxy`). A cell not yet computed
  holds `fluid.cell.initialUnavailable`, which is frozen. A proxy onto it answered `variety` with a further proxy, which
  the language forbids for a read-only, non-configurable property. Fixed - such a property is reported as it is
  (`fluid.isFrozenProperty`).
- **`fluid.peekMember` returned the cells within a member** (Infusion). A member holding a record of references, e.g.
  `trustValue: {activity: "Trust", account: "{self}.owner"}`, was read with the cells resolving its references. Fixed -
  every signal within it is resolved (`fluid.resolveSignalsDeep`).
- **A template's two-way binding does not write through a lens.** A live-state binding, `value="@{…}"`, does not write
  back to a site holding a computed value, and a lens is taken for one. The name is therefore written by a handler,
  `@oninput="{self}.rename({0})"`. A lens is writable, and the binding could write through it - not yet done.
- **The current value written is an argument, not a read.** A method writing the profile takes it as an argument, so
  that one invoked as the page turns over is deferred until the profile is known (`$method`'s rule). A read of it with
  `fluid.peekMember` would find it momentarily unavailable, and write a profile with nothing in it.

Tests in Infusion: "A proxy onto a frozen unavailable value reports its own properties as they are", and
"fluid.peekMember resolves the references within a member", in `FluidILTests.js`.
