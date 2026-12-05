"use strict";

// Graffiti as Infusion cells - phase 1 of a-scratch/social.wiki/workplan.md. UNTESTED DRAFT.
//
// The functions here adapt the Graffiti API, as social.wiki's kernel exposes it in a document as `window.Graffiti`,
// to Infusion's reactive model. Each stream is an async generator, which a `$compute` consumes directly - its cell is
// pending until the first value is yielded, and takes each later value as it is yielded - see "Asynchronous
// computations" in fluid-signals. E.g.
//
//     fluid.def("sw.profilePage", {
//         $layers: "fluid.component",
//         owner: "did:plc:...",
//         graffiti: {$bindable: {bind: "sw.graffiti.connect()", onceOnly: true}},
//         session: "$compute:sw.graffiti.session({self}.graffiti)",
//         profiles: "$compute:sw.graffiti.discover({self}.graffiti, [{self}.owner], {self}.profileSchema, {self}.session)"
//     });
//
// The instance is wrapped in GraffitiSynchronize, as wrapper-vue's GraffitiPlugin wraps it, so that every post and
// delete made through it reaches at once each discovery whose channels and schema admit it - see sw.graffiti.discover.
// GraffitiSynchronize reaches the document through the kernel's import map only by a local edit of socialwiki's
// browser-imports.mts - see the workplan.

const sw = window.sw = window.sw || {};

sw.graffiti = {};

// How often, in milliseconds, a discovery asks Graffiti for others' changes
sw.graffiti.pollInterval = 5000;

// Every instance made by sw.graffiti.makeConnection, in order, so that a test may write through the page's own instance, whose writes reach its discoveries at once
sw.graffiti.instances = [];

// Every query begun, as a plain record, in order - for diagnosis and tests
sw.graffiti.queries = [];

// The number of discoveries running - for diagnosing any which outlive the cells consuming them
sw.graffiti.liveDiscoveries = 0;

// Media, as promises of data URLs, keyed by Graffiti media URL
sw.graffiti.mediaCache = new Map();

// Media whose data URL is known, keyed by URL, and by Blob for media not yet posted - returned as it stands, rather
// than as a promise, so that a computation of it is never pending, and what shows it never blanks - see sw.graffiti.media
sw.graffiti.mediaKnown = new Map();
sw.graffiti.blobKnown = new WeakMap();

// Handles, as promises, keyed by actor
sw.graffiti.handleCache = new Map();

// The state of each Graffiti instance's session, keyed by instance - `{session, listeners}`, where `session` is
// undefined until Graffiti has initialised, and `listeners` receive each session as it changes
sw.graffiti.sessionStates = new WeakMap();

/**
 * Bind a Graffiti connection, as the `bind` of a `$bindable` with `onceOnly`:
 *     graffiti: {$bindable: {bind: "sw.graffiti.connect()", onceOnly: true}}
 * The connection is state in the world - it listens for session events from the moment it is made, which may fire before
 * anything asks for the session - and so is bound rather than computed: a `$compute` would be run afresh whenever its
 * component turned over, making a connection which never heard the session events its predecessor heard, whereas a
 * bindable lives as long as its record, across turnover
 * @return {Cell<Object>} A cell, pending until the connection is made, and then holding an instance of
 * GraffitiSynchronize, whose operations are relayed to the data guard - a bindable's readers see through it
 */
sw.graffiti.connect = function () {
    const connection = fluid.cell(fluid.unavailable({message: "Connecting to Graffiti"}, "pending"), {name: "Graffiti connection"});
    sw.graffiti.makeConnection().then(graffiti => {
        connection.set(graffiti);
        fluid.cell.stabilize();
    }, error => connection.set(fluid.unavailable({message: "Could not connect to Graffiti", error}, "error")));
    return connection;
};

/**
 * Make a Graffiti connection - see sw.graffiti.connect, by which a component binds one
 * @return {Promise<Object>} An instance of GraffitiSynchronize, whose operations are relayed to the data guard
 */
sw.graffiti.makeConnection = async function () {
    // A dynamic import from a classic script is resolved by the document's import map
    const {GraffitiSynchronize} = await import("@graffiti-garden/wrapper-synchronize");
    const graffiti = new GraffitiSynchronize(new window.Graffiti());
    const state = {
        session: undefined,
        listeners: new Set()
    };
    const update = session => {
        state.session = session;
        state.listeners.forEach(listener => listener(session));
    };
    const events = graffiti.sessionEvents;
    // As wrapper-vue's GraffitiPlugin - a session restored arrives as a login, before or after "initialized"
    events.addEventListener("initialized", event => {
        if (event.detail?.error) {
            fluid.log("Graffiti session failed to initialize: ", event.detail.error);
        }
        if (!state.session) {
            update(null);
        }
    });
    events.addEventListener("login", event => {
        if (event.detail.error) {
            fluid.log("Graffiti login failed: ", event.detail.error);
        } else {
            update(event.detail.session);
        }
    });
    events.addEventListener("logout", event => {
        if (event.detail.error) {
            fluid.log("Graffiti logout failed: ", event.detail.error);
        } else {
            update(null);
        }
    });
    sw.graffiti.sessionStates.set(graffiti, state);
    sw.graffiti.instances.push(graffiti);
    return graffiti;
};

/**
 * @typedef {Object} LatestStream
 * @property {Function} push - Deliver a value to the stream, superseding any not yet taken
 * @property {Function} next - As for an async iterator
 * @property {Function} return - As for an async iterator - ends the stream at once, and runs its `onReturn`
 */

/**
 * Make an async iterator delivering the latest of the values pushed into it - a consumer which takes values more
 * slowly than they are pushed takes only the latest. It is written as an iterator rather than an async generator, so
 * that `return()` takes effect at once: a generator awaiting a change, as these streams spend most of their time
 * doing, cannot be returned until it next yields, and an Infusion cell which abandons it - e.g. as its component turns
 * over or is destroyed, see fluid.cell.releaseIterable - would leave it running
 * @param {Function} onReturn - Called once, when the stream is returned, to release whatever feeds it
 * @return {LatestStream} The stream
 */
sw.graffiti.latestStream = function (onReturn) {
    let latest;
    let hasLatest = false;
    let waiting = null;
    let returned = false;
    return {
        [Symbol.asyncIterator]() {
            return this;
        },
        push(value) {
            if (!returned) {
                if (waiting) {
                    const resolve = waiting;
                    waiting = null;
                    resolve({done: false, value});
                } else {
                    latest = value;
                    hasLatest = true;
                }
            }
        },
        next() {
            let togo;
            if (returned) {
                togo = Promise.resolve({done: true, value: undefined});
            } else if (hasLatest) {
                const value = latest;
                hasLatest = false;
                latest = undefined;
                togo = Promise.resolve({done: false, value});
            } else {
                togo = new Promise(resolve => waiting = resolve);
            }
            return togo;
        },
        return() {
            if (!returned) {
                returned = true;
                if (waiting) {
                    waiting({done: true, value: undefined});
                    waiting = null;
                }
                onReturn();
            }
            return Promise.resolve({done: true, value: undefined});
        }
    };
};

/**
 * The session of the signed-in actor, as a stream - pending until Graffiti has initialised, then the session, or null
 * if no one is signed in, and each later session as people sign in and out
 * @param {Object} graffiti - The Graffiti instance, as bound by sw.graffiti.connect
 * @return {LatestStream} The stream of sessions
 */
sw.graffiti.session = function (graffiti) {
    const state = sw.graffiti.sessionStates.get(fluid.unwrapProxy(graffiti));
    const listener = session => stream.push(session);
    const stream = sw.graffiti.latestStream(() => state.listeners.delete(listener));
    state.listeners.add(listener);
    if (state.session !== undefined) {
        stream.push(state.session);
    }
    return stream;
};

/**
 * A plain copy of a value which is to cross the kernel's bridge to Graffiti, by postMessage, whose structured clone
 * fails on a proxy - e.g. a session or an object read from a component, which may be one of Infusion's proxies
 * @param {Any} value - The value, which must be JSON-serialisable
 * @return {Any} A plain copy of it, or the value itself if it is null or undefined
 */
sw.graffiti.plain = function (value) {
    return value === null || value === undefined ? value : JSON.parse(JSON.stringify(value));
};

/**
 * Drain a Graffiti object stream, whose entries reach the discovery through GraffitiSynchronize
 * @param {AsyncGenerator} stream - A stream from `discover` or `continueDiscover`
 * @return {Promise<String>} The cursor from which to continue the stream
 */
sw.graffiti.drain = async function (stream) {
    let result = await stream.next();
    while (!result.done) {
        if (result.value.error) {
            fluid.log("Error in Graffiti stream: ", result.value.error);
        }
        result = await stream.next();
    }
    return result.value.cursor;
};

/**
 * Poll Graffiti for the objects in some channels, and then for changes to them, until stopped. Everything found reaches
 * the discoveries listening through GraffitiSynchronize - as wrapper-vue's useGraffitiDiscover polls
 * @param {Object} graffiti - The GraffitiSynchronize instance
 * @param {String[]} channels - The channels to discover in
 * @param {Object} schema - The JSON schema the objects must satisfy
 * @param {Object|null} session - The session to discover as
 * @param {Object} control - `{stopped: Boolean, firstPoll: Promise}`, of which `firstPoll` is set here
 */
sw.graffiti.poll = function (graffiti, channels, schema, session, control) {
    control.firstPoll = sw.graffiti.drain(graffiti.discover(channels, schema, session));
    control.firstPoll.then(async firstCursor => {
        let cursor = firstCursor;
        while (!control.stopped) {
            await new Promise(resolve => setTimeout(resolve, sw.graffiti.pollInterval));
            if (!control.stopped) {
                try {
                    cursor = await sw.graffiti.drain(graffiti.continueDiscover(cursor, session));
                } catch (error) {
                    // E.g. an expired cursor - start again from the beginning
                    fluid.log("Error continuing Graffiti discovery, rediscovering: ", error);
                    cursor = await sw.graffiti.drain(graffiti.discover(channels, schema, session));
                }
            }
        }
    }, error => fluid.log("Error in Graffiti discovery: ", error));
};

/**
 * The objects in some channels which satisfy a schema, as a stream - pending until the first poll completes, then an
 * array of the objects, delivered afresh whenever it changes, e.g. as the user posts or deletes one, or a poll finds
 * someone else has. Returning the stream stops its polling and its subscription to GraffitiSynchronize at once
 * @param {Object} graffiti - The GraffitiSynchronize instance, as bound by sw.graffiti.connect
 * @param {String[]} channels - The channels to discover in
 * @param {Object} schema - The JSON schema the objects must satisfy
 * @param {Object|null} session - The session to discover as, which admits objects whose `allowed` names its actor,
 * or null to discover only public objects
 * @return {LatestStream} The stream of arrays of objects
 */
sw.graffiti.discover = function (graffiti, channels, schema, session) {
    graffiti = fluid.unwrapProxy(graffiti);
    const objects = new Map();
    const updates = graffiti.synchronizeDiscover(channels, schema, session);
    const control = {stopped: false};
    let ready = false;
    sw.graffiti.liveDiscoveries++;
    const stream = sw.graffiti.latestStream(() => {
        sw.graffiti.liveDiscoveries--;
        control.stopped = true;
        // Not awaited - GraffitiSynchronize's generator ends only once it next takes an update
        updates.return().catch(error => fluid.log("Error ending Graffiti synchronization: ", error));
    });
    const deliver = () => stream.push([...objects.values()]);
    // Fold the updates in as they come - the stream delivers only the latest array to a slower consumer
    (async () => {
        for await (const update of updates) {
            if (update.tombstone) {
                objects.delete(update.object.url);
            } else {
                objects.set(update.object.url, update.object);
            }
            if (ready) {
                deliver();
            }
        }
    })().catch(error => fluid.log("Error in Graffiti synchronization: ", error));
    sw.graffiti.poll(graffiti, channels, schema, session, control);
    control.firstPoll.then(async () => {
        // Let the updates of the first poll be folded in, as GraffitiSynchronize dispatches them
        await new Promise(resolve => setTimeout(resolve, 0));
        ready = true;
        deliver();
    }, () => {});
    return stream;
};

/**
 * Post an object
 * @param {Object} graffiti - The Graffiti instance
 * @param {Object} partial - The object to post, `{value, channels, allowed?}`
 * @param {Object} session - The session of the actor posting
 * @return {Promise<Object>} The object as posted, with its URL and actor
 */
sw.graffiti.post = function (graffiti, partial, session) {
    graffiti = fluid.unwrapProxy(graffiti);
    return graffiti.post(sw.graffiti.plain(partial), sw.graffiti.plain(session));
};

/**
 * Delete an object
 * @param {Object} graffiti - The Graffiti instance
 * @param {Object} object - The object to delete, as discovered
 * @param {Object} session - The session of the actor who posted it
 * @return {Promise<Object>} The object deleted
 */
sw.graffiti.delete = function (graffiti, object, session) {
    graffiti = fluid.unwrapProxy(graffiti);
    return graffiti.delete(sw.graffiti.plain(object), sw.graffiti.plain(session));
};

/**
 * Post media, e.g. an image dropped onto the page
 * @param {Object} graffiti - The Graffiti instance
 * @param {Blob} data - The media
 * @param {Object} session - The session of the actor posting
 * @return {Promise<String>} The media's Graffiti URL
 */
sw.graffiti.postMedia = function (graffiti, data, session) {
    graffiti = fluid.unwrapProxy(graffiti);
    return graffiti.postMedia({data}, sw.graffiti.plain(session)).then(url => {
        // Media is immutable at its URL, so what was posted is what will be fetched there
        const known = sw.graffiti.blobKnown.get(data);
        if (typeof(known) === "string") {
            sw.graffiti.mediaKnown.set(url, known);
        }
        return url;
    });
};

/**
 * Replace the objects an actor holds for some purpose, e.g. their profile, by a new one - posting the new first, so
 * that the old are kept if posting fails, then deleting the old - as `replaceOwnedObjects` of social.wiki's MyPage
 * @param {Object} graffiti - The Graffiti instance
 * @param {Object[]} previous - The objects replaced
 * @param {Object} value - The value of the new object, to which a `time` later than all of theirs is given
 * @param {String[]} channels - The channels of the new object
 * @param {Object} session - The session of the actor
 * @return {Promise<Boolean>} `true` if some object could not be deleted
 */
sw.graffiti.replaceOwned = async function (graffiti, previous, value, channels, session) {
    return (await sw.graffiti.replaceOwnedPosting(graffiti, previous, value, channels, session)).incomplete;
};

/**
 * As sw.graffiti.replaceOwned, returning also the object posted - the receipt of the write
 * @param {Object} graffiti - The Graffiti instance
 * @param {Object[]} previous - The objects replaced
 * @param {Object} value - The value of the new object, to which a `time` later than all of theirs is given
 * @param {String[]} channels - The channels of the new object
 * @param {Object} session - The session of the actor
 * @return {Promise<Object>} `{posted, incomplete}` - the object posted, and `true` if some object could not be deleted
 */
sw.graffiti.replaceOwnedPosting = async function (graffiti, previous, value, channels, session) {
    graffiti = fluid.unwrapProxy(graffiti);
    const plainPrevious = sw.graffiti.plain(previous);
    const time = Math.max(Date.now(), ...plainPrevious.map(item => item.value.time + 1));
    const posted = await sw.graffiti.post(graffiti, {value: {...value, time}, channels}, session);
    const results = await Promise.allSettled(plainPrevious.map(item => sw.graffiti.delete(graffiti, item, session)));
    return {posted, incomplete: results.some(result => result.status === "rejected")};
};

/**
 * Read a Blob as a data URL
 * @param {Blob} blob - The Blob to read
 * @return {String|Promise<String>} Its data URL, as it stands once known
 */
sw.graffiti.dataUrl = function (blob) {
    let togo = sw.graffiti.blobKnown.get(blob);
    if (!togo) {
        togo = new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
        sw.graffiti.blobKnown.set(blob, togo);
        togo.then(dataUrl => sw.graffiti.blobKnown.set(blob, dataUrl), () => sw.graffiti.blobKnown.delete(blob));
    }
    return togo;
};

/**
 * Media posted to Graffiti, as a data URL which an <img> or <audio> may show - standing in for wrapper-vue's
 * <graffiti-get-media>. Media is immutable at its URL, so each is fetched once
 * @param {Object} graffiti - The Graffiti instance
 * @param {String} url - The media's Graffiti URL
 * @param {Object} accept - The media types accepted, e.g. `{types: ["image/*"]}`
 * @return {String|Promise<String>} Its data URL, as it stands once known
 */
sw.graffiti.media = function (graffiti, url, accept) {
    graffiti = fluid.unwrapProxy(graffiti);
    let togo = sw.graffiti.mediaKnown.get(url) || sw.graffiti.mediaCache.get(url);
    if (!togo) {
        togo = graffiti.getMedia(url, accept).then(media => sw.graffiti.dataUrl(media.data)).then(dataUrl => {
            sw.graffiti.mediaKnown.set(url, dataUrl);
            return dataUrl;
        });
        // Forget a failure, so that it may be tried again
        togo.catch(() => sw.graffiti.mediaCache.delete(url));
        sw.graffiti.mediaCache.set(url, togo);
    }
    return togo;
};

/**
 * The handle of an actor, e.g. "someone.graffiti.actor", fetched once
 * @param {Object} graffiti - The Graffiti instance
 * @param {String} actor - The actor's DID
 * @return {Promise<String>} The actor's handle
 */
sw.graffiti.handle = function (graffiti, actor) {
    graffiti = fluid.unwrapProxy(graffiti);
    let togo = sw.graffiti.handleCache.get(actor);
    if (!togo) {
        togo = graffiti.actorToHandle(actor);
        togo.catch(() => sw.graffiti.handleCache.delete(actor));
        sw.graffiti.handleCache.set(actor, togo);
    }
    return togo;
};

/**
 * The newest of some objects, by the `time` of their values - as `newest` of MyPage
 * @param {Object[]} items - The objects
 * @return {Object|null} The newest, or null if there are none
 */
sw.graffiti.newest = function (items) {
    return items.reduce((latest, item) => !latest || item.value.time > latest.value.time ? item : latest, null);
};

// Declarative queries - phase 1a of the workplan, see its §8. A query is a plain record naming a referent in Graffiti,
// e.g. the owner's profile:
//     profileQuery: {
//         channels: ["{self}.owner"],
//         schema: "{self}.profileSchema",
//         where: {
//             own: {path: "actor", equals: "{self}.owner"},
//             describesOwner: {path: "value.describes", equals: "{self}.owner"}
//         },
//         select: "newest"
//     },
//     profileResult: "$compute:sw.graffiti.query({self}.graffiti, {self}.profileQuery, {self}.session)",
//     profile: "{self}.profileResult.selected"
// Being a plain record, a query can be held in the component tree as configuration, written into markup, and sent
// across a frame boundary. Members:
//  - channels {String[]} - The channels to discover in. A query with none selects nothing
//  - schema {Object} - The JSON schema the objects must satisfy
//  - where {Object<String, Object>} - Further conditions, each `{path, equals}` or `{path, in}`, `path` being
//    dot-separated within the object, e.g. "value.guestbook account". They are named, rather than listed, since
//    Infusion resolves references within the objects of a member but not within an array of objects, and so that a
//    layer may add, replace or remove (by `null`) one of them, as layers merge objects key by key
//  - sort {String} - The path by which matches are ordered, newest or greatest first. Default "value.time"
//  - order {String} - "desc", the default, or "asc"
//  - limit {Number} - The most matches to select, if any
//  - select {String} - "newest" for the first match or null, or "all", the default, for every match

/**
 * @typedef {Object} QueryResult
 * @property {Object} query - The query, as a plain record
 * @property {Object[]} objects - The objects matching it, in its order, before any limit - those a write replaces
 * @property {Object|Object[]|null} selected - What it selects - the first match or null for "newest", or the matches,
 * limited, for "all"
 */

/**
 * Read the value at a dot-separated path within an object
 * @param {Object} object - The object
 * @param {String} path - The path, e.g. "value.describes"
 * @return {Any} The value, or undefined if the path runs off the object
 */
sw.graffiti.getPath = function (object, path) {
    return path.split(".").reduce((value, segment) => value === null || value === undefined ? undefined : value[segment], object);
};

/**
 * Determine whether an object meets the conditions of a query
 * @param {Object} object - The object
 * @param {Object<String, Object|null>} where - The conditions, each `{path, equals}` or `{path, in}`, keyed by name -
 * any null, as one removed by a layer, is ignored
 * @return {Boolean} `true` if it meets them all
 */
sw.graffiti.matches = function (object, where) {
    return Object.values(where).filter(condition => condition !== null).every(condition => {
        const value = sw.graffiti.getPath(object, condition.path);
        return "in" in condition ? condition.in.includes(value) : value === condition.equals;
    });
};

/**
 * Select from some objects what a query selects
 * @param {Object} query - The query, as a plain record
 * @param {Object[]} objects - The objects discovered in its channels which satisfy its schema
 * @return {QueryResult} The result
 */
sw.graffiti.select = function (query, objects) {
    const sort = query.sort || "value.time";
    const sign = query.order === "asc" ? 1 : -1;
    const matches = objects.filter(object => sw.graffiti.matches(object, query.where || {}))
        .sort((a, b) => sign * (sw.graffiti.getPath(a, sort) - sw.graffiti.getPath(b, sort)));
    const limited = query.limit === undefined ? matches : matches.slice(0, query.limit);
    return {
        query,
        objects: matches,
        selected: query.select === "newest" ? matches[0] || null : limited
    };
};

/**
 * What a query selects, as a stream - pending until the first poll of its channels completes, then its result, yielded
 * afresh whenever the objects in its channels change
 * @param {Object} graffiti - The GraffitiSynchronize instance, as bound by sw.graffiti.connect
 * @param {Object} query - The query, which may be held in a component, and so be one of Infusion's proxies
 * @param {Object|null} session - The session to discover as
 * @return {AsyncIterator<QueryResult>} The stream of results - returning it returns the discovery beneath it
 */
sw.graffiti.query = function (graffiti, query, session) {
    graffiti = fluid.unwrapProxy(graffiti);
    const plain = sw.graffiti.plain(query);
    sw.graffiti.queries.push(plain);
    let togo;
    if (plain.channels.length > 0) {
        const objects = sw.graffiti.discover(graffiti, plain.channels, plain.schema, sw.graffiti.plain(session));
        togo = {
            [Symbol.asyncIterator]() {
                return this;
            },
            next: () => objects.next().then(result => result.done ? result : {done: false, value: sw.graffiti.select(plain, result.value)}),
            return: () => objects.return()
        };
    } else {
        togo = sw.graffiti.latestStream(() => {});
        togo.push(sw.graffiti.select(plain, []));
    }
    return togo;
};

/**
 * Write a new value for the referent of a query whose results are owned - e.g. the owner's profile - replacing the
 * objects the session's actor holds among its matches, and posting into its first channel
 * @param {Object} graffiti - The GraffitiSynchronize instance
 * @param {QueryResult} result - The query's current result
 * @param {Object} value - The new value, to which a `time` later than all of theirs is given
 * @param {Object} session - The session of the actor writing
 * @return {Promise<Boolean>} `true` if some object replaced could not be deleted - rejected if the query's result is
 * not yet known, since the objects it would replace are not
 */
sw.graffiti.replace = async function (graffiti, result, value, session) {
    if (fluid.isUnavailable(result)) {
        throw new Error("The current value is still loading - try again in a moment");
    }
    const plain = sw.graffiti.plain(result);
    const actor = sw.graffiti.plain(session).actor;
    const previous = plain.objects.filter(object => object.actor === actor);
    return sw.graffiti.replaceOwned(graffiti, previous, sw.graffiti.schemaFields(value, plain.query.schema), [plain.query.channels[0]], session);
};

/**
 * Keep only those fields of a value which its query's schema names - since a value replacing one read back from
 * Graffiti, e.g. a profile, may carry fields which were not written by the page, e.g. those the data guard stamps on
 * what it confirms, which a page may not write ("App cannot set reserved guard fields"). A schema naming no fields
 * keeps them all
 * @param {Object} value - The value
 * @param {Object} [schema] - The query's schema, naming the fields of an object's value as `properties.value.properties`
 * @return {Object} The value, with only the fields its schema names
 */
sw.graffiti.schemaFields = function (value, schema) {
    const fields = sw.graffiti.plain(schema)?.properties?.value?.properties;
    return fields ? Object.fromEntries(Object.entries(value).filter(([field]) => field in fields || field === "time")) : value;
};

/**
 * Add an object to those a query matches, e.g. an entry of a guestbook, posting into its first channel. Only the query
 * is needed, not its current result, which may be pending, e.g. whilst the component holding it turns over
 * @param {Object} graffiti - The GraffitiSynchronize instance
 * @param {Object} query - The query, which may be held in a component, and so be one of Infusion's proxies
 * @param {Object} value - The value, to which the current time is given
 * @param {Object} session - The session of the actor writing
 * @return {Promise<Object>} The object posted
 */
sw.graffiti.add = function (graffiti, query, value, session) {
    const plain = sw.graffiti.plain(query);
    return sw.graffiti.post(graffiti, {value: {...value, time: Date.now()}, channels: [plain.channels[0]]}, session);
};

// Optimistic writes - each referent held in Graffiti shown at once as written, and committed after a moment's
// idleness, last write winning. See a-scratch/reports/optimistic-concurrency-for-graffiti.md.

/**
 * Commit a referent held by a component, now - for one whose spec marks it `commit: "request"`, which is committed only
 * when asked, e.g. a profile as its owner leaves a field of it, rather than after each pause in their typing, since each
 * commit of a replaced object is a post and the deletion of its predecessors, every one confirmed with the data guard.
 * One asked for whilst a commit of it is in flight is made once that has finished
 * @param {fluid.component} that - The component holding the referent
 * @param {Object} spec - Its referents' spec, as `graffitiSpec`
 * @param {String} name - The referent, e.g. "profile"
 */
sw.graffiti.requestCommit = function (that, spec, name) {
    const commits = sw.graffiti.commits.get(fluid.unwrapProxy(that)[fluid.metadataSymbol]);
    const record = commits && commits[name];
    if (record && record.committing) {
        record.requested = true;
    } else if (record) {
        clearTimeout(record.timer);
        sw.graffiti.commit(that, sw.graffiti.plain(spec), name);
    }
};

// How long after the last write to a referent, in ms, it is committed
sw.graffiti.idleDelay = 1000;

/**
 * @typedef {Object} ReferentSpec
 * @property {String} query - The name of the component's member holding the referent's query
 * @property {String} write - How a write reaches Graffiti: "replace", for an owned singleton, e.g. a profile, whose
 * value is shown and written; "toggle", for presence, e.g. Trust, shown and written as a Boolean; or "collection", for
 * a collection, e.g. a guestbook, shown as an array of objects, and written by sw.graffiti.addTo and removeFrom
 * @property {String} [value] - For "toggle", the name of the member holding the value of the object posted to make the
 * referent present
 */

/**
 * The members of a component holding referents in Graffiti, to be merged into its layer - one for each referent, at
 * `graffiti.<name>`, which shows it at once as written, and commits it after a moment's idleness:
 *  - `graffitiOverlay`, a reactive root holding what has been written to each referent, until its commit's receipt is
 *    seen in its remote value;
 *  - `graffitiRemote.<name>`, the referent's remote value, as its query selects it;
 *  - `graffiti.<name>`, a lens showing the referent - what was written, if anything, or else its remote value - to
 *    which a write, e.g. `that.graffiti.profile.name = "Ada"`, is taken up at once;
 *  - `graffitiCommit`, the effect committing each referent written, and clearing each whose receipt is seen;
 *  - `graffitiError`, the error of the last failed commit, or "".
 * The component is to hold its connection as `connection`, and its session as `session`
 * @param {Object<String, ReferentSpec>} spec - The referents, by name
 * @return {Object} The members
 */
sw.graffiti.referents = function (spec) {
    const names = Object.keys(spec);
    return {
        graffitiSpec: spec,
        graffitiOverlay: {$reactiveRoot: {}},
        graffitiRemote: Object.fromEntries(names.map(name => [name, {
            $compute: {
                func: "sw.graffiti.query",
                args: ["{self}.connection", "{self}." + spec[name].query, "{self}.session"]
            }
        }])),
        graffiti: Object.fromEntries(names.map(name => [name, {
            $lens: {
                source: "{self}.graffitiOverlay",
                path: name,
                forward: {func: "sw.graffiti.forward." + spec[name].write, args: ["{0}", "{self}.graffitiRemote." + name]},
                backward: {func: "sw.graffiti.backward." + spec[name].write, args: ["{0}"]}
            }
        }])),
        graffitiCommit: {
            $effect: {
                func: "sw.graffiti.scheduleCommits",
                args: ["{self}", "{self}.graffitiSpec", "{self}.graffitiOverlay", ...names.map(name => "{self}.graffitiRemote." + name)]
            }
        },
        graffitiError: "$compute:sw.graffiti.firstError({self}.graffitiOverlay)"
    };
};

// A stamp distinguishing each write, so that a commit may tell whether its referent was written again meanwhile
sw.graffiti.editCount = 0;
sw.graffiti.stamp = () => ++sw.graffiti.editCount;

// Each forward arc returns plain data, copied from the overlay - not a proxy onto the overlay's site, which would make the
// lens a view of its own source
sw.graffiti.forward = {
    replace: (entry, result) => entry ? sw.graffiti.copyEntry(entry.value) : sw.graffiti.copyEntry(result.selected?.value ?? null),
    toggle: (entry, result) => entry ? !!entry.value : result.selected.length > 0,
    /**
     * A collection, as shown: the entries added and not yet seen in its remote value, newest first, then those of its
     * remote value not removed. An entry added is shown as an object of its own, with no `url` until it is committed
     * @param {Object} proxiedEntry - The overlay of the collection, `{adds, removes}`, or undefined
     * @param {QueryResult} result - Its remote value
     * @return {Object[]} The objects shown
     */
    collection: (proxiedEntry, result) => {
        const entry = sw.graffiti.copyEntry(proxiedEntry);
        const adds = entry?.adds || [];
        const removes = entry?.removes || [];
        const seen = new Set(result.selected.map(object => object.url));
        const pending = adds.filter(add => !seen.has(add.receipt)).map(add => ({url: add.receipt || null, actor: add.actor,
            value: add.value, pendingEdit: add.edit})).reverse();
        return [...pending, ...result.selected.filter(object => !removes.includes(object.url))];
    }
};

sw.graffiti.backward = {
    replace: value => ({value: sw.graffiti.copyEntry(value), edit: sw.graffiti.stamp()}),
    toggle: value => ({value: !!value, edit: sw.graffiti.stamp()}),
    collection: () => {
        throw new fluid.FluidError("A collection held in Graffiti is written by sw.graffiti.addTo and sw.graffiti.removeFrom");
    }
};

/**
 * Add an object to a collection held in Graffiti, shown at once, and committed after a moment's idleness
 * @param {Object} that - The component holding the collection
 * @param {String} name - The name of the referent
 * @param {Object} value - The value of the object added
 */
sw.graffiti.addTo = function (that, name, value) {
    const entry = sw.graffiti.plainEntry(that, name) || {adds: [], removes: []};
    const actor = fluid.peekMember(that, "session")?.actor;
    sw.graffiti.setEntry(that, name, {...entry, adds: [...entry.adds, {value: {...value, time: Date.now()}, actor, edit: sw.graffiti.stamp()}]});
};

/**
 * Remove an object from a collection held in Graffiti - one shown, whether committed or still pending
 * @param {Object} that - The component holding the collection
 * @param {String} name - The name of the referent
 * @param {Object} object - The object, as shown
 */
sw.graffiti.removeFrom = function (that, name, object) {
    const entry = sw.graffiti.plainEntry(that, name) || {adds: [], removes: []};
    const plain = sw.graffiti.plain(object);
    if (plain.url) {
        sw.graffiti.setEntry(that, name, {...entry, removes: [...entry.removes, plain.url], edit: sw.graffiti.stamp()});
    } else {
        sw.graffiti.setEntry(that, name, {...entry, adds: entry.adds.filter(add => add.edit !== plain.pendingEdit)});
    }
};

/**
 * Read the overlay of a referent as plain data, or undefined if it has none
 * @param {Object} that - The component
 * @param {String} name - The name of the referent
 * @return {Object|undefined} Its overlay
 */
sw.graffiti.plainEntry = function (that, name) {
    const entry = fluid.peekMember(that, ["graffitiOverlay", name]);
    // Blobs, e.g. a picture dropped, are kept as they are - a plain copy is made of what is not
    return entry === undefined ? undefined : sw.graffiti.copyEntry(entry);
};

/**
 * Copy an overlay as plain data, keeping any Blob within it as it is
 * @param {any} maybeProxy - The overlay, or a value within it, which may be a proxy
 * @return {any} The copy
 */
sw.graffiti.copyEntry = function (maybeProxy) {
    // A value read from a component may be one of Infusion's proxies onto its site - copied, rather than held, lest a
    // lens hold a view of its own source
    const value = fluid.unwrapProxy(maybeProxy);
    let togo = value;
    if (Array.isArray(value)) {
        togo = value.map(sw.graffiti.copyEntry);
    } else if (fluid.isPlainObject(value, true)) {
        togo = Object.fromEntries(Object.entries(value).map(([key, member]) => [key, sw.graffiti.copyEntry(member)]));
    }
    return togo;
};

/**
 * Write the overlay of a referent, or remove it, and stabilise
 * @param {Object} that - The component
 * @param {String} name - The name of the referent
 * @param {Object|undefined} entry - Its overlay, or undefined to remove it
 */
sw.graffiti.setEntry = function (that, name, entry) {
    if (entry === undefined) {
        delete that.graffitiOverlay[name];
    } else {
        that.graffitiOverlay[name] = entry;
    }
    fluid.cell.stabilize();
};

sw.graffiti.firstError = overlay => Object.values(overlay).map(entry => entry?.error).find(error => error) || "";

// The commits of each component in progress, and their timers, by component and referent
sw.graffiti.commits = new WeakMap();

/**
 * Determine whether a referent's overlay holds anything to commit - a write not yet committed
 * @param {String} write - How it is written
 * @param {Object} entry - Its overlay
 * @return {Boolean} `true` if it has
 */
sw.graffiti.isDirty = (write, entry) => write === "collection" ?
    entry.adds.some(add => !add.receipt) || entry.removes.some(url => !(entry.removed || []).includes(url)) :
    entry.receipt === undefined;

/**
 * Determine whether a referent's overlay may be cleared - its commit's receipt is seen in its remote value, or nothing
 * written differs from it - returning the overlay which remains, if any
 * @param {String} write - How it is written
 * @param {Object} entry - Its overlay
 * @param {QueryResult} result - Its remote value
 * @return {Object|undefined} What remains of its overlay, or undefined if nothing does
 */
sw.graffiti.settled = function (write, entry, result) {
    let togo = entry;
    if (write === "replace") {
        togo = entry.receipt !== undefined && result.selected?.url === entry.receipt ? undefined : entry;
    } else if (write === "toggle") {
        togo = entry.receipt !== undefined && (result.selected.length > 0) === entry.value ? undefined : entry;
    } else {
        const urls = new Set(result.objects.map(object => object.url));
        const adds = entry.adds.filter(add => !(add.receipt && urls.has(add.receipt)));
        const removes = entry.removes.filter(url => urls.has(url) || !(entry.removed || []).includes(url));
        togo = adds.length === 0 && removes.length === 0 ? undefined : {...entry, adds, removes};
    }
    return togo;
};

/**
 * Commit, after a moment's idleness, each referent of a component written and not yet committed, and clear each
 * whose commit's receipt is seen in its remote value. The effect of `graffitiCommit`
 * @param {Object} that - The component
 * @param {Object<String, ReferentSpec>} spec - Its referents
 * @param {Object} proxiedOverlay - Its overlay
 * @param {...QueryResult} results - The remote values of its referents, in the order of `spec`
 */
sw.graffiti.scheduleCommits = function (that, spec, proxiedOverlay, ...results) {
    // A plain copy - the overlay arrives as Infusion's proxies onto its sites, and what remains of an entry is written
    // back into it, which as a proxy would hold a view of its own site
    const overlay = sw.graffiti.copyEntry(proxiedOverlay);
    const commits = sw.graffiti.commits.get(fluid.unwrapProxy(that)[fluid.metadataSymbol]) || {};
    sw.graffiti.commits.set(fluid.unwrapProxy(that)[fluid.metadataSymbol], commits);
    Object.keys(spec).forEach((name, i) => {
        const entry = overlay[name];
        const record = commits[name] ||= {timer: null, committing: false, edit: null};
        if (entry !== undefined && !record.committing) {
            const remaining = sw.graffiti.settled(spec[name].write, entry, results[i]);
            if (remaining !== entry) {
                // Not within this effect, which reads the overlay it would write - and only should the entry still be the
                // one settled, since a write made meanwhile, e.g. a keystroke just after a commit, must not be lost
                const settledFrom = JSON.stringify(entry);
                fluid.invokeLater(() => {
                    if (JSON.stringify(sw.graffiti.plainEntry(that, name)) === settledFrom) {
                        sw.graffiti.setEntry(that, name, remaining);
                    }
                });
            } else if (sw.graffiti.isDirty(spec[name].write, entry) && record.edit !== JSON.stringify(entry)) {
                // Written again - committed once it rests, or, for a referent committed on request, once the page asks
                record.edit = JSON.stringify(entry);
                clearTimeout(record.timer);
                if (spec[name].commit !== "request") {
                    record.timer = setTimeout(() => sw.graffiti.commit(that, spec, name), sw.graffiti.idleDelay);
                }
            }
        }
    });
};

/**
 * Replace any Blob among the members of a value by the URL of the media it is posted as
 * @param {Object} connection - The Graffiti connection
 * @param {Object} value - The value
 * @param {Object} session - The session of the actor posting
 * @return {Promise<Object>} The value, with media URLs in place of Blobs
 */
sw.graffiti.postBlobs = async function (connection, value, session) {
    const entries = await Promise.all(Object.entries(value).map(async ([key, member]) =>
        [key, member instanceof Blob ? await sw.graffiti.postMedia(connection, member, session) : member]));
    return Object.fromEntries(entries);
};

/**
 * Commit a referent of a component, by its policy - recording the receipt in its overlay, or the error should the
 * commit fail. Should the referent be written again meanwhile, its overlay is left to be committed in turn
 * @param {Object} that - The component
 * @param {Object<String, ReferentSpec>} spec - Its referents
 * @param {String} name - The name of the referent
 */
sw.graffiti.commit = async function (that, spec, name) {
    const commits = sw.graffiti.commits.get(fluid.unwrapProxy(that)[fluid.metadataSymbol]);
    const record = commits[name];
    const entry = sw.graffiti.plainEntry(that, name);
    const result = fluid.peekMember(that, ["graffitiRemote", name]);
    const session = fluid.peekMember(that, "session");
    const connection = fluid.peekMember(that, "connection");
    if (entry === undefined || record.committing) {
        // Nothing to commit, or committed already
    } else if ([result, session, connection].some(fluid.isUnavailable) || !session) {
        // Not yet able to commit - tried again once idle
        record.timer = setTimeout(() => sw.graffiti.commit(that, spec, name), sw.graffiti.idleDelay);
    } else {
        record.committing = true;
        const write = spec[name].write;
        let committed = entry;
        try {
            const withoutTime = value => JSON.stringify({...value, time: undefined});
            if (write === "replace" && result.selected && withoutTime(entry.value) === withoutTime(result.selected.value)) {
                // Written back as it was - nothing to post
                committed = {...entry, receipt: result.selected.url};
            } else if (write === "replace") {
                const value = sw.graffiti.schemaFields(await sw.graffiti.postBlobs(connection, entry.value, session), result.query.schema);
                const {posted} = await sw.graffiti.replaceOwnedPosting(connection, result.objects.filter(object => object.actor === session.actor),
                    value, [result.query.channels[0]], session);
                committed = {...entry, value: {...entry.value, ...value}, receipt: posted.url};
            } else if (write === "toggle") {
                const present = result.selected.length > 0;
                if (entry.value && !present) {
                    const value = sw.graffiti.plain(fluid.peekMember(that, spec[name].value));
                    const posted = await sw.graffiti.add(connection, result.query, value, session);
                    committed = {...entry, receipt: posted.url};
                } else if (!entry.value && present) {
                    await Promise.all(result.selected.map(object => sw.graffiti.delete(connection, object, session)));
                    committed = {...entry, receipt: null};
                } else {
                    committed = {...entry, receipt: null};
                }
            } else {
                const adds = await Promise.all(entry.adds.map(async add => add.receipt ? add :
                    {...add, receipt: (await sw.graffiti.add(connection, result.query, add.value, session)).url}));
                const removed = [...(entry.removed || [])];
                for (const url of entry.removes.filter(url => !removed.includes(url))) {
                    const object = result.objects.find(candidate => candidate.url === url);
                    if (object) {
                        await sw.graffiti.delete(connection, object, session);
                    }
                    removed.push(url);
                }
                committed = {...entry, adds, removed};
            }
        } catch (error) {
            committed = {...entry, error: error.message || "Could not save to Graffiti"};
        } finally {
            record.committing = false;
            // Asked for again whilst this commit was in flight - committed in turn
            if (record.requested) {
                record.requested = false;
                setTimeout(() => sw.graffiti.commit(that, spec, name), 0);
            }
        }
        const current = sw.graffiti.plainEntry(that, name);
        // Last write wins - a write made whilst this commit was in flight is committed in turn, keeping what this one
        // received for any adds it made
        if (current !== undefined && JSON.stringify(current) === JSON.stringify(entry)) {
            sw.graffiti.setEntry(that, name, committed);
        } else if (current !== undefined && write === "collection") {
            sw.graffiti.setEntry(that, name, {...current, adds: current.adds.map(add =>
                committed.adds?.find(done => done.edit === add.edit) || add), removed: committed.removed});
        } else {
            fluid.cell.stabilize();
        }
    }
};
