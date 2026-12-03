# Gap analysis: Infusion 4 dataSource against Infusion 6 composite effects

Written 2026-12-03, from an assessment of whether imerss-bioinfo's node scripts (`assignBNames.js` and the
`src/iNaturalist` sources) could move from Infusion 4 to Infusion 6. The wider write-up, including the recommendation
for that repository, is `imerss-bioinfo/notes/taxonomy-dumps-and-name-service.md`.

## The Infusion 4 architecture

`fluid.dataSource.get` fires the `onRead` transform pseudoevent with `fluid.promise.fireTransformEvent`.
- Each listener receives `(previousValue, options)`, where `options.directModel` is the query, and its resolved result
  becomes the next listener's `previousValue`.
- A rejection ends the chain.
- Listeners are ordered by namespace and priority. A grade can insert a stage relative to the distinguished `impl`
  stage (`before:impl`, `after:impl`), or replace it by registering under the same namespace.
- Encoding is one more stage. `onWrite` and `onWriteResponse` work the same way for `set`.

The way imerss-bioinfo uses this is fairly light:
- The cascade proper (in-memory cache → SQLite → live API → upgrade and write back) is one imperative async function,
  `hortis.cachedApiSource.read`, registered as `onRead.impl`, which calls three subcomponents' `get` in turn.
- The only genuine multi-stage chain is a rate limiter, with `onRead.rateLimitBefore` / `onRead.rateLimitAfter` around
  the HTTP `impl`. Hundreds of `get` calls are outstanding at once, and the limiter queues them.
- Everything else is composed by component injection and `distributeOptions`.

## Infusion 6 today

`infusion-6/src` has no `fluid.dataSource`, no `fireTransformEvent` and no Kettle.

The replacement for namespaced transform chains is the **composite `$effect`** (`fluid.expandCompositeEffectRecord`,
`FluidIL.js` around line 2333). It is an array of listener records, each with a `namespace` and a `priority`
(`before:`/`after:`/`first`/`last`/numeric).
- `{$payload}` passes each record's result, resolved if it is a promise, to the next record.
- A record returning `undefined` passes its input on, and an unavailable value stops the chain.
- Records merge across layers by namespace, so a stronger layer can displace `impl` or insert a stage before it.

That covers the ordering and overriding which the `onRead.impl` architecture provides.

## The gap

The two have different invocation models.

| | Infusion 4 dataSource | Infusion 6 composite `$effect` |
|---|---|---|
| Triggered by | a call, `get(directModel, options)` | a change in the signals of its arguments |
| Instances of the chain | one per call, any number concurrently | one cell per component member |
| A newer run | runs alongside the others | supersedes the older, which dispatches no further records (the `generation` counter) |
| Per-call argument | `directModel`, available to every stage | none |
| Result | a promise returned to the caller | the cell's value, pending whilst the chain runs |

A dataSource can't be modelled as it stands:
- **As a component per query:** this would put every request through the reactive graph, with component creation and
  destruction per call, for no benefit.
- **As a cell argument:** this would discard all but the latest query, because runs supersede one another.

The concurrent queue which the rate limiter exists to manage can't be expressed either way.

## What would close it: a composite `$method`

This would be the same record syntax and layer merging as the composite effect, but invoked as a method. A call
`that.read(query)` would:
- run the chain afresh for that call, independently of any other call in flight;
- make the call's arguments available to every record, e.g. as `{0}`, `{1}` as for `$method` with `args`;
- thread `{$payload}` through the records as now;
- return a promise for the final payload, rejecting if any record rejects;
- never supersede another run, and never become a dependency of a `$compute` or `$effect` which calls it, as for a
  plain `$method`.

Most of the machinery looks reusable:
- `fluid.collectEffectRecords` and the namespace merging, for layers which displace or insert records;
- `fluid.checkEffectNamespaces`, `fluid.parsePriority` and `fluid.sortByPriority`;
- `fluid.makeFuncDispatcher` and `fluid.resolveFuncReference`.

The difference is in `runChain`. It would close over a per-call payload and arguments, not the cell's argument values,
and it would drop the generation check.

Questions for the design:
- **Short-circuiting** - see the next section.
- **Reverse chains.** `fireTransformEvent`'s `reverse` option ran the write-response chain backwards through the same
  stages, for encoding. Is that still needed, or is a separate composite method for write enough?
- **Stages holding state.** The rate limiter's before and after stages share a queue. In Infusion 6 this would be a
  `$transient` member of the component holding the method, which seems adequate.

## Short-circuiting: imperative against declarative

Infusion 4's combinator structure did short-circuit on cached reads, but only *inside* one stage.
`hortis.cachedApiSource.read` is a single `onRead.impl` listener. It calls its injected in-memory, SQLite and API
sources' `get` in turn, and returns as soon as one of them answers. The transform chain itself never skipped a stage:
- the cascade's order, its cache policy (staleness against `refreshInDays`) and its write-back are all in the body of
  that one function;
- the injected sources are components, and an integrator can replace one, e.g. swap the SQLite source for another
  store. But they can't add a level to the cascade, reorder it, or put a stage between two levels, without rewriting
  `read`.

This is the reason that, in imerss-bioinfo, the namespaced chain carries almost nothing.

A composite `$method` could express the cascade itself as records, if a record could end the chain with a value. Below
are both approaches as they might look, written in the syntax of the composite `$effect`. `$method` taking an array,
`{0}` as the per-call query, and the marker `fluid.settled` are all hypothetical.

### A: imperative, as now

The cascade is still one `impl` record, with the sources as subcomponents. This is a direct port of
`hortis.cachedApiSource`:

```javascript
fluid.def("hortis.cachedApiSource", {
    memory: {$component: {$layers: "fluid.inMemorySource"}},
    db: {$component: {$layers: "hortis.sqliteSource"}},
    api: {$component: {$layers: "hortis.iNatTaxonById"}},
    refreshInDays: 365,
    read: {
        $method: [{
            namespace: "impl",
            func: "hortis.cachedApiSource.read",
            args: ["{self}", "{0}"]
        }]
    }
});

hortis.cachedApiSource.read = async function (that, query) {
    const inMemory = await that.memory.read(query);
    let togo;
    if (inMemory !== undefined) {
        togo = inMemory;
    } else {
        const cached = await that.db.read(query);
        if (cached && !hortis.isStale(cached, that.refreshInDays)) {
            await that.memory.write(query, cached);
            togo = cached;
        } else {
            const live = await that.api.read(query);
            togo = await hortis.upgradeLiveDocument(query, live);
            await that.db.write(query, togo);
            await that.memory.write(query, togo);
        }
    }
    return togo;
};
```

This needs nothing new beyond a composite `$method`. It gives what Infusion 4 gave: an integrator can put a stage
before or after `impl`, such as a rate limiter around the whole read, or displace `impl`. But the cascade stays opaque.

### B: declarative, with a marked return

Each level of the cascade is a record. A record ends the chain by returning `fluid.settled(value)`: the method resolves
to `value`, and the records after it don't run.

```javascript
fluid.def("hortis.cachedApiSource", {
    memory: {$component: {$layers: "fluid.inMemorySource"}},
    db: {$component: {$layers: "hortis.sqliteSource"}},
    api: {$component: {$layers: "hortis.iNatTaxonById"}},
    refreshInDays: 365,
    read: {
        $method: [{
            namespace: "memory",
            func: "hortis.cache.readThrough",
            args: ["{self}.memory", "{0}"]
        }, {
            namespace: "db",
            priority: "after:memory",
            func: "hortis.cache.readFresh",
            args: ["{self}.db", "{0}", "{self}.refreshInDays"]
        }, {
            namespace: "impl",
            priority: "after:db",
            func: "{self}.api.read",
            args: ["{0}"]
        }, {
            namespace: "upgrade",
            priority: "after:impl",
            func: "hortis.upgradeLiveDocument",
            args: ["{0}", "{$payload}"]
        }]
    }
});

// A cache level: settles the chain on a hit, otherwise passes on (returns undefined) to the next level
hortis.cache.readThrough = async function (store, query) {
    const hit = await store.read(query);
    return hit === undefined ? undefined : fluid.settled(hit);
};

hortis.cache.readFresh = async function (store, query, refreshInDays) {
    const hit = await store.read(query);
    return hit && !hortis.isStale(hit, refreshInDays) ? fluid.settled(hit) : undefined;
};
```

The structure is now open to layers:

```javascript
// Rate limit only the live fetch, not cache hits - before:impl now means "only on a miss"
fluid.def("hortis.withINatRateLimit", {
    read: {
        $method: [{
            namespace: "rateLimit",
            priority: "before:impl",
            func: "{iNatAPILimiter}.requestStart"
        }]
    }
});

// Add a level to the cascade: the taxonomy dumps answer before the API is consulted
fluid.def("hortis.withDumpResolver", {
    dumps: {$component: {$layers: "hortis.dumpResolver"}},
    read: {
        $method: [{
            namespace: "dumps",
            priority: "before:impl",
            func: "hortis.cache.readThrough",
            args: ["{self}.dumps", "{0}"]
        }]
    }
});
```

`hortis.withDumpResolver` is the change that `notes/taxonomy-dumps-and-name-service.md` proposes for imerss-bioinfo.
Under A it means editing `read`. Under B it is one more layer.

### Write-back, which B must still solve

A settled chain skips the write-back. In A that is easy to see, since each branch of `read` writes to the levels above
the one that answered. In B there are two candidate solutions:

1. **A finally phase.** Records marked e.g. `phase: "settled"` run after the chain ends, however it ended. Each
   receives the final payload and the namespace of the record that settled it, e.g. as `{$settledBy}`. A write-back
   record then writes to every level before that one:

   ```javascript
   {
       namespace: "writeBack",
       phase: "settled",
       func: "hortis.cache.writeBack",
       args: ["{self}", "{0}", "{$payload}", "{$settledBy}"]
   }
   ```

2. **The write as part of the level.** Each cache level is itself a small composite: `readThrough` on the way down,
   and a matching write in reverse order once the value is found. This is closer to `fireTransformEvent`'s `reverse`
   option, and would reuse it.

Option 1 is simpler, and keeps the write policy in one visible record. Option 2 keeps each level self-contained, so
adding a level brings its own write-back.

### Weighing the two

- **B makes the cascade's structure part of the configuration.** It can be inspected, and extended by layers through
  the same namespace and priority mechanism which the composite `$effect` already has. This is the
  same gain the composite `$effect` makes over imperative effect code. The marker is one small addition:
  `fluid.settled` alongside the existing "undefined passes on" and "unavailable stops".
- **A costs nothing new beyond the composite `$method` itself.** It is easier to follow in a debugger. With a single
  integrator who controls the whole cascade, as in imerss-bioinfo today, it loses nothing.
- **B is the stronger case for adding composite `$method` to Infusion 6 at all.** If the cascade stays imperative, a
  composite `$method` adds little over plain function wrappers. This is why the plain-JavaScript recommendation below
  stands for now.

## The recommendation made for imerss-bioinfo

For the name-resolution pipeline, and the shared taxon service planned for galfgo-nix, the recommendation was **plain
JavaScript**:
- The composition used reduces to function wrappers (`withRateLimit`, `withRetry`, `cached`, `httpSource`), each
  taking and returning an object with `get(query)`.
- Node now provides `fetch` and `node:sqlite`.

Infusion 6 is better kept for the visualisations, where its reactive model fits. A composite `$method` would be worth
adding to Infusion 6 for any future need for open, layer-extensible request pipelines, but nothing in imerss-bioinfo
waits on it.
