/* global QUnit */

"use strict";

fluid.setLogging(true);

fluid.registerNamespace("fluid.tests");

QUnit.module("Fluid IL Tests");

QUnit.test("Basic live merging", function (assert) {
    fluid.def("fluid.tests.testComponent", {
        $layers: "fluid.component",
        testValue: 0
    });
    const testDef = fluid.tests.testComponent();
    assert.strictEqual(testDef.testValue, 0, "Retrieve basic value");
    assert.strictEqual(typeof(testDef.destroy), "function", "Retrieve member merged from fluid.component");
    fluid.def("fluid.tests.testComponent", {
        $layers: "fluid.component",
        testValue: 1
    });
    assert.strictEqual(testDef.testValue, 1, "Updated basic value");
    assert.strictEqual(typeof(testDef.destroy), "function", "Merged member unchanged");
});

fluid.def("fluid.tests.chainBase", {
    $layers: "fluid.component",
    settings: {
        colour: "red",
        size: {width: 10, height: 20}
    },
    label: "base"
});

fluid.def("fluid.tests.chainDerived", {
    $layers: "fluid.tests.chainBase",
    settings: {
        size: {width: 30}
    }
});

QUnit.test("Members merged from the same chain of layer definitions are shared", function (assert) {
    const plain = that => ({colour: that.settings.colour, width: that.settings.size.width, height: that.settings.size.height});
    const shadowOf = that => that[fluid.proxySymbol].shadow;
    const sourceOf = (that, segs) => fluid.get(shadowOf(that).layerMap, [...segs, fluid.metadataSymbol, "source"]);
    const first = fluid.tests.chainDerived();
    const second = fluid.tests.chainDerived();
    const coloured = fluid.tests.chainDerived({settings: {colour: "blue"}});

    assert.deepEqual(plain(first), {colour: "red", width: 30, height: 20}, "Members merged from the chain of definitions");
    assert.deepEqual(plain(coloured), {colour: "blue", width: 30, height: 20}, "Member supplied by a user record merged over the chain");
    const merged = that => fluid.deSignal(shadowOf(that).flatMerged);
    assert.strictEqual(merged(first).settings, merged(second).settings, "Member merged only from definitions is shared by instances of the chain");
    assert.notStrictEqual(merged(first).settings, merged(coloured).settings, "Member to which a user record contributes is merged afresh");
    assert.strictEqual(merged(first).label, "base", "Member of a single definition held directly");

    assert.equal(sourceOf(second, ["settings", "size", "width"]), "fluid.tests.chainDerived", "Provenance of a shared member retained for each instance");
    assert.equal(sourceOf(second, ["settings", "size", "height"]), "fluid.tests.chainBase", "Provenance of a weaker definition retained");
    assert.notEqual(sourceOf(coloured, ["settings", "colour"]), "fluid.tests.chainBase", "Provenance of a member supplied by a user record");
    assert.equal(sourceOf(coloured, ["settings", "size", "height"]), "fluid.tests.chainBase", "Provenance beneath a member merged afresh");

    // A redefinition is a fresh layer, whose chain is merged afresh
    fluid.def("fluid.tests.chainBase", {
        $layers: "fluid.component",
        settings: {
            colour: "green",
            size: {width: 10, height: 40}
        },
        label: "base"
    });
    fluid.cell.stabilize();
    assert.deepEqual(plain(first), {colour: "green", width: 30, height: 40}, "Instance updated on redefinition of a layer of its chain");
    assert.deepEqual(plain(coloured), {colour: "blue", width: 30, height: 40}, "Instance with its own member updated on redefinition");
    assert.strictEqual(merged(first).settings, merged(second).settings, "Member merged from the redefined chain is shared");
    [first, second, coloured].forEach(that => that.destroy());
});

fluid.def("fluid.tests.assocBase", {
    $layers: "fluid.component",
    shape: {p: 1}
});

fluid.def("fluid.tests.assocDerived", {
    $layers: "fluid.tests.assocBase",
    shape: 5
});

// Merging is not associative - a plain value overrides weaker material only where it is the strongest value merged, and
// so a chain of definitions cannot be premerged into a single layer over which a component's own records are merged
QUnit.test("Member of a user record merged over a chain whose definitions do not associate", function (assert) {
    const merge = function (layers) {
        const target = fluid.makeLayer("root", null);
        const mergeRecords = layers.map((layer, i) => ({mergeRecordType: "user", mergeRecordName: "layer" + i}));
        fluid.mergeLayers(target, [], {}, layers, mergeRecords);
        return target;
    };
    const A = {shape: {p: 1}}, B = {shape: 5}, C = {shape: {q: 2}};
    assert.deepEqual({...merge([A, B, C]).shape}, {p: 1, q: 2}, "All layers merged together");
    assert.deepEqual({...merge([merge([A, B]), C]).shape}, {q: 2}, "Weaker layers merged first lose the weakest material");

    const plain = fluid.tests.assocDerived();
    const shaped = fluid.tests.assocDerived({shape: {q: 2}});
    assert.strictEqual(plain.shape, 5, "Member merged only from definitions");
    assert.deepEqual({...shaped.shape}, {p: 1, q: 2}, "Member of a user record merged over every definition of the chain, as if all were merged together");
    [plain, shaped].forEach(that => that.destroy());
});

fluid.def("fluid.tests.sharedRootSource", {
    $layers: "fluid.component",
    text: "First"
});

fluid.def("fluid.tests.sharedRoot", {
    $layers: "fluid.component",
    source: {
        $component: {
            $layers: "fluid.tests.sharedRootSource"
        }
    },
    settings: {
        size: {width: 10}
    },
    state: {
        $reactiveRoot: {
            colour: "red"
        },
        prompt: "{source}.text"
    }
});

// A reactive root is first merged from the chain's shared layer map - once its value is written into the live layer of
// each instance, as it is on creation, it is merged afresh for each
QUnit.test("Layer maps of members merged only from definitions are shared by instances of the chain", function (assert) {
    const shadowOf = that => that[fluid.proxySymbol].shadow;
    const first = fluid.tests.sharedRoot();
    const second = fluid.tests.sharedRoot({source: {$component: {text: "Second"}}});
    fluid.cell.stabilize();
    const firstMap = shadowOf(first).layerMap, secondMap = shadowOf(second).layerMap;
    assert.strictEqual(firstMap.settings, secondMap.settings, "Layer map of a member merged only from definitions shared by instances");
    assert.equal(fluid.get(firstMap, ["settings", fluid.metadataSymbol, "source"]), "fluid.tests.sharedRoot", "Provenance held in the shared map");
    assert.notStrictEqual(firstMap.source, secondMap.source, "Layer map of a member supplied by a user record not shared");
    assert.notStrictEqual(firstMap.state, secondMap.state, "Layer map of a reactive root held in the live layer not shared");
    assert.equal(firstMap.state[fluid.metadataSymbol].reactiveLinks.length, 1, "Link of the reactive root recorded");
    assert.equal(first.state.prompt, "First", "Link resolved against the first instance");
    assert.equal(second.state.prompt, "Second", "Link resolved against the second instance");

    first.state.colour = "blue";
    first.source.text = "Changed";
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(first.state), {colour: "blue", prompt: "Changed"}, "Reactive root of the first instance written, and its link followed");
    assert.deepEqual(fluid.unwrapProxy(second.state), {colour: "red", prompt: "Second"}, "Reactive root of the second instance unaffected");
    [first, second].forEach(that => that.destroy());
});

fluid.def("fluid.tests.sharedRecordsBase", {
    $layers: "fluid.component",
    label: "base"
});

fluid.def("fluid.tests.sharedRecordsExtra", {
    $layers: "fluid.component",
    label: "extra"
});

fluid.def("fluid.tests.sharedRecordsHost", {
    $layers: ["fluid.tests.sharedRecordsBase", "{self}.extraLayers"],
    extraLayers: []
});

QUnit.test("Merge records of definitions shared by components resolving the same chain", function (assert) {
    const shadowOf = that => that[fluid.proxySymbol].shadow;
    const recordOf = (that, name) => shadowOf(that).mergeRecords.find(mergeRecord => mergeRecord.mergeRecordName === name);
    const first = fluid.tests.sharedRecordsHost({$layers: "fluid.tests.sharedRecordsExtra"});
    const second = fluid.tests.sharedRecordsHost({$layers: "fluid.tests.sharedRecordsExtra"});
    fluid.cell.stabilize();
    assert.strictEqual(recordOf(first, "fluid.tests.sharedRecordsBase"), recordOf(second, "fluid.tests.sharedRecordsBase"),
        "Merge record of a definition shared");
    assert.strictEqual(first.$layers, second.$layers, "Resolved layers shared");

    // The same chain, with its extra layer supplied dynamically, which upgrades the priority of that layer's record
    const dynamic = fluid.tests.sharedRecordsHost({extraLayers: ["fluid.tests.sharedRecordsExtra"], label: "user"});
    fluid.cell.stabilize();
    assert.equal(dynamic.label, "extra", "Dynamically supplied layer beats a user record");
    assert.equal(recordOf(dynamic, "fluid.tests.sharedRecordsExtra").mergeRecordType, "dynamicLayers", "Record of the dynamic layer upgraded");

    const later = fluid.tests.sharedRecordsHost({$layers: "fluid.tests.sharedRecordsExtra", label: "user"});
    fluid.cell.stabilize();
    assert.equal(recordOf(later, "fluid.tests.sharedRecordsExtra").mergeRecordType, "def", "Shared record of the definition not upgraded");
    assert.equal(later.label, "user", "User record beats the definition of a later instance of the same chain");
    [first, second, dynamic, later].forEach(that => that.destroy());
});

fluid.def("fluid.tests.basicTestComponent", {
    $layers: "fluid.component",
    testValue: 0
});

QUnit.test("Basic construction and destruction", function (assert) {

    const that = fluid.tests.basicTestComponent();
    assert.notUndefined(that, "Got a value as component instance");
    assert.ok(fluid.isComponent(that), "Got a component as component instance");

    const path = that[fluid.metadataSymbol].path;

    const shadow1 = fluid.globalInstantiator.pathToComponent[path];
    assert.notUndefined(shadow1, "Component's shadow should be present");

    assert.ok(that.destroy, "Component has a destroy method");
    that.destroy();
    fluid.cell.stabilize();

    assert.ok(fluid.isDestroyed(that), "Component successfully destroyed");

    // White-box testing: assure that component is genuinely destroyed and its shadow has been cleaned up

    const shadow2 = fluid.globalInstantiator.pathToComponent[path];
    assert.undefined(shadow2, "Component's shadow should have been destroyed");

});

// Method argument resolution

fluid.tests.lookupTaxon = function (entries, query, maxSuggestions) {
    return entries.filter(entry => entry.includes(query)).slice(0, maxSuggestions);
};

fluid.def("fluid.tests.shortMethod", {
    entries: ["Acmispon parviflorus", "Vicia hirsuta", "Stellaria graminea"],
    lookupTaxon: "$method:fluid.tests.lookupTaxon({self}.entries, {0}:query, {1}:maxSuggestions)"
});

QUnit.test("Method argument resolution", function (assert) {
    const that = fluid.tests.shortMethod();
    const results = that.lookupTaxon("Acmispon", 1);
    assert.deepEqual(results, ["Acmispon parviflorus"], "Resolved method arguments");
});

// Effects

// Basic resolution

fluid.tests.logValue = function (value, log) {
    log(value);
};

fluid.def("fluid.tests.effectsI", {
    gridBounds: [0, 10],
    log: () => {},
    fitBounds: "$effect:fluid.tests.logValue({self}.gridBounds, {self}.log)"
});

QUnit.test("Effects resolution I", function (assert) {
    const log = [];
    const that = fluid.tests.effectsI({
        log: bounds => log.push(bounds)
    });
    fluid.cell.stabilize();
    assert.deepEqual(log, [[0, 10]], "Initial effect on startup");
    log.length = 0;
    that.gridBounds = [0, 20];
    fluid.cell.stabilize();
    assert.deepEqual(log, [[0, 20]], "Effect on update");
});

// Read/write

fluid.def("fluid.tests.effectsII", {
    $layers: "fluid.component",
    count: 1,
    log: () => {},
    logCount: "$effect:fluid.tests.logValue({self}.count, {self}.log)"
});

QUnit.test("Effects resolution II - read/write and dispose", function (assert) {
    const log = [];
    const that = fluid.tests.effectsII({
        log: count => log.push(count)
    });
    fluid.cell.stabilize();
    assert.deepEqual(log, [1], "Initial effect on startup");
    log.length = 0;

    that.count++;
    fluid.cell.stabilize();
    assert.deepEqual(log, [2], "Effect on update");
    log.length = 0;
    that.count++;
    fluid.cell.stabilize();
    assert.deepEqual(log, [3], "Effect on update");
    log.length = 0;
    that.destroy();
    fluid.cell.stabilize();
    assert.deepEqual(log, [], "No attempt to log anything on destruction");
    assert.throws( () => {
        that.count++;
    }, (err) => err.message.includes("destroyed"),
    "Error thrown accessing destroyed component");
});

// Composite effects - FLUID-7028

fluid.tests.appendStage = function (payload, stage, log) {
    const togo = [...fluid.makeArray(payload), stage];
    log(stage, togo);
    return togo;
};

fluid.tests.asyncStage = async function (payload, stage, log) {
    await fluid.tests.wait(1);
    return fluid.tests.appendStage(payload, stage, log);
};

fluid.tests.logStage = function (stage, log) {
    log(stage);
};

fluid.tests.wait = delay => new Promise(resolve => setTimeout(resolve, delay));

fluid.def("fluid.tests.compositeBase", {
    $layers: "fluid.component",
    log: () => {},
    initial: "start",
    ready: {
        $effect: [{
            namespace: "load",
            func: "fluid.tests.appendStage",
            args: ["{self}.initial", "load", "{self}.log"]
        }, {
            namespace: "style",
            func: "fluid.tests.appendStage",
            args: ["{$payload}", "style", "{self}.log"]
        }, {
            namespace: "notify",
            priority: "after:style",
            func: "fluid.tests.logStage",
            args: ["notify", "{self}.log"]
        }]
    },
    consumer: "$effect:fluid.tests.logValue({self}.ready, {self}.log)"
});

fluid.def("fluid.tests.compositeDerived", {
    $layers: "fluid.tests.compositeBase",
    ready: {
        $effect: [{
            namespace: "patterns",
            priority: "before:style",
            func: "fluid.tests.appendStage",
            args: ["{$payload}", "patterns", "{self}.log"]
        }, {
            namespace: "load",
            func: "fluid.tests.appendStage",
            args: ["{self}.initial", "reload", "{self}.log"]
        }]
    }
});

QUnit.test("Composite effect runs its listener records as a chain", function (assert) {
    const log = [];
    const that = fluid.tests.compositeBase({
        log: (...args) => log.push(args)
    });
    fluid.cell.stabilize();
    assert.deepEqual(log, [
        ["load", ["start", "load"]],
        ["style", ["start", "load", "style"]],
        ["notify"],
        [["start", "load", "style"]]
    ], "Records run in order, each receiving the payload of the last, and the final payload consumed by a downstream effect");
    assert.deepEqual(that.ready, ["start", "load", "style"], "Final payload held at the composite effect's path");
    log.length = 0;
    that.initial = "again";
    fluid.cell.stabilize();
    assert.deepEqual(log.map(entry => entry[0]), ["load", "style", "notify", ["again", "load", "style"]], "Chain run afresh on change in an argument");
    that.destroy();
});

QUnit.test("Composite effects merged across layers by namespace", function (assert) {
    const log = [];
    const that = fluid.tests.compositeDerived({
        log: (...args) => log.push(args)
    });
    fluid.cell.stabilize();
    assert.deepEqual(log.map(entry => entry[0]), ["reload", "patterns", "style", "notify", ["start", "reload", "patterns", "style"]],
        "Stronger record displaces weaker of the same namespace in place, and new record is ordered by its priority");
    that.destroy();
});

fluid.tests.logArgCount = function (log, ...args) {
    log(args.length);
};

fluid.def("fluid.tests.compositeSimpleOverride", {
    $layers: "fluid.component",
    log: () => {},
    value: 1,
    logged: {
        $effect: {
            func: "fluid.tests.logArgCount",
            args: ["{self}.log", "{self}.value", "{self}.value"]
        }
    },
    added: "$effect:fluid.tests.logStage(base, {self}.log)"
});

fluid.def("fluid.tests.compositeSimpleOverrideDerived", {
    $layers: "fluid.tests.compositeSimpleOverride",
    logged: {
        $effect: {
            func: "fluid.tests.logArgCount",
            args: ["{self}.log"]
        }
    },
    added: {
        $effect: [{
            namespace: "extra",
            func: "fluid.tests.logStage",
            args: ["extra", "{self}.log"]
        }]
    }
});

QUnit.test("Simple effects merged as listener records with the empty namespace", function (assert) {
    const log = [];
    const that = fluid.tests.compositeSimpleOverrideDerived({
        log: value => log.push(value)
    });
    fluid.cell.stabilize();
    assert.deepEqual(log, [0, "base", "extra"], "Stronger simple effect displaces weaker as a whole rather than having its " +
        "arguments merged with it, and composite record accumulates with simple effect");
    that.destroy();
});

fluid.def("fluid.tests.compositeAsync", {
    $layers: "fluid.component",
    log: () => {},
    initial: "start",
    ready: {
        $effect: [{
            namespace: "load",
            func: "fluid.tests.asyncStage",
            args: ["{self}.initial", "load", "{self}.log"]
        }, {
            namespace: "notify",
            func: "fluid.tests.logStage",
            args: ["notify", "{self}.log"]
        }, {
            namespace: "style",
            priority: "after:notify",
            func: "fluid.tests.asyncStage",
            args: ["{$payload}", "style", "{self}.log"]
        }]
    },
    consumer: "$effect:fluid.tests.logValue({self}.ready, {self}.log)"
});

QUnit.test("Composite effect with asynchronous listener records", async function (assert) {
    const log = [];
    const that = fluid.tests.compositeAsync({
        log: (...args) => log.push(args[0])
    });
    fluid.cell.stabilize();
    assert.deepEqual(log, [], "Nothing logged before first promise resolves");
    const shadow = that[fluid.proxySymbol].shadow;
    const readyCell = fluid.get(shadow.shadowMap, ["ready", fluid.metadataSymbol, "signalProduct"]);
    assert.ok(fluid.isPending(readyCell.get()), "Composite effect pending whilst its chain runs");
    const ready = await fluid.cell.waitFor(readyCell);
    assert.deepEqual(ready, ["start", "load", "style"], "Composite effect can be awaited for its final payload, passed through a listener returning undefined");
    await fluid.cell.settle();
    assert.deepEqual(log, ["load", "notify", "style", ["start", "load", "style"]], "Downstream effect notified once chain completes");

    log.length = 0;
    that.initial = "first";
    fluid.cell.stabilize();
    that.initial = "second";
    await fluid.cell.settle();
    assert.deepEqual(that.ready, ["second", "load", "style"], "Final payload is that of the latest run");
    assert.deepEqual(log, ["load", "load", "notify", "style", ["second", "load", "style"]],
        "Superseded run dispatches no further records once its pending record completes, and downstream effect notified once");
    that.destroy();
});

// Identical to the previous test only using the signals API to interact with the component rather than the
// convenient but slower proxy API
QUnit.test("Effects resolution II - read/write and dispose via signals API", function (assert) {
    const log = [];
    const proxy = fluid.tests.effectsII({
        log: count => log.push(count)
    });
    fluid.cell.stabilize();
    assert.deepEqual(log, [1], "Initial effect on startup");
    log.length = 0;

    // Get the real, signalised component instance from behind the proxy
    const that = fluid.unProxy(proxy).get();
    // Upgrade the "count" property from a definition layer computed signal to a live writeable signal
    const countSignal = fluid.pathToLive(that[fluid.metadataSymbol], "count");

    // Update the count via the signals API - more efficient than using the proxy
    countSignal.set(countSignal.get() + 1);
    fluid.cell.stabilize();
    assert.deepEqual(log, [2], "Effect on update");
    log.length = 0;
    countSignal.set(countSignal.get() + 1);
    fluid.cell.stabilize();
    assert.deepEqual(log, [3], "Effect on update");
    that.destroy();
    log.length = 0;

    // The signal can't be invalidated after destruction, but all effects allocated by the component will be disposed
    countSignal.set(countSignal.get() + 1);
    assert.deepEqual(log, [], "No effect after destruction");
});


QUnit.test("Effects resolution II - no notification on unrelated update", function (assert) {
    const log = [];
    const that = fluid.tests.effectsII({
        log: count => log.push(count)
    });
    fluid.cell.stabilize();
    assert.deepEqual(log, [1], "Initial effect on startup");
    log.length = 0;

    that.unrelated = 1;
    assert.deepEqual(log, [], "No effect on unrelated update");
});


// Crucial but somewhat arguable test - a $computed whose arg is bare {self} should not be notified on updates which
// change the overall component contents. Future behaviour will probably restore tracking for members dereferenced.
// Readers of members, whether computed or plain, should not be notified by turnover which leaves those members
// unchanged - FLUID-7021

const globalHolder = {
    computedCount: 0,
    effectCount: 0,
    effectRuns: 0,
    plainEffectRuns: 0
};

fluid.def("fluid.tests.selfUpdate", {
    $layers: "fluid.component",
    selfComputed: {
        $compute: {
            args: "{self}",
            func: (self) => {
                console.log("Received computed update with ", self);
                return ++globalHolder.computedCount;
            }
        }
    },
    selfEffect: {
        $effect: {
            args: "{self}.selfComputed",
            func: (selfComputed) => {
                console.log("Effect received ", selfComputed);
                globalHolder.effectCount = selfComputed;
                ++globalHolder.effectRuns;
            }
        }
    },
    plain: {name: "unchanged"},
    plainEffect: {
        $effect: {
            args: "{self}.plain",
            func: () => ++globalHolder.plainEffectRuns
        }
    }
});

QUnit.test("Computed arg sensitivity", function (assert) {
    const that = fluid.tests.selfUpdate();
    fluid.cell.stabilize();
    const instanceId = that.instanceId;
    that.updated = 1;
    fluid.cell.stabilize();
    assert.notEqual(that.instanceId, instanceId, "Component turned over through the write to its live layer");
    assert.equal(globalHolder.effectCount, 1, "Just one update to effect");
    assert.equal(globalHolder.computedCount, 1, "Just one update to computed");
    that.otherUpdated = 1;
    fluid.cell.stabilize();
    assert.equal(globalHolder.computedCount, 1, "Computed for {self} does not update");
    assert.equal(globalHolder.effectRuns, 1, "Effect reading computed member not rerun by turnover");
    assert.equal(globalHolder.plainEffectRuns, 1, "Effect reading plain member not rerun by turnover");
});

/** FLUID-4914 derived grade resolution tests **/

fluid.def("fluid.tests.dataSource", {
    $layers: "fluid.component",
    get: {
        $method: {
            func: x => x,
            args: {value: 4}
        }
    }
});

fluid.def("fluid.tests.URLDataSource", {
    $layers: "fluid.tests.dataSource",
    url: "http://jsforcats.com",
    resolve: {
        $method: {
            func: x => x,
            args: "{dataSource}.url"
        }
    }
});

QUnit.test("FLUID-4914: resolve grade as context name", function (assert) {
    const dataSource = fluid.tests.URLDataSource();
    fluid.cell.stabilize();
    const url = dataSource.resolve();
    assert.equal(url, dataSource.url, "Resolved grade context name via invoker");
    const data = dataSource.get();
    assert.deepEqual(data, {value: 4}, "Resolved structure through base layer method call");
});

/** Taken from FLUID-5288: Improved diagnostic for incomplete grade hierarchy **/

fluid.def("fluid.tests.missingGradeComponent", {
    $layers: ["fluid.tests.nonexistentGrade"],
    fetchValue: {
        $compute: {
            args: "{self}.childValue",
            func: x => x
        }
    }
});

QUnit.test("FLUID-5288 I: Incomplete grade definition signals unavailable", function (assert) {
    const that = fluid.tests.missingGradeComponent();
    fluid.cell.stabilize();
    assert.ok(fluid.isUnavailable(that), "component with missing parent is unavailable");
    assert.ok(that.message.includes("fluid.tests.nonexistentGrade is not defined"), "Received relevant message");

    // Whitebox: Attempt to jam $compute by evaluating it early
    const realThat = that[fluid.proxySymbol].get();
    const earlyV = realThat.fetchValue.get();
    assert.ok(fluid.isUnavailable(earlyV), "Early attempt to compute value should produce unavailable");

    // Now define the grade
    fluid.def("fluid.tests.nonexistentGrade", {
        $layers: "fluid.component",
        childValue: 2
    });
    fluid.cell.stabilize();

    // Evaluate the signal again and it should now be defined
    assert.ok(fluid.isComponent(that), "Component has sprung into life after missing grade defined");
    assert.equal(that.fetchValue, 2, "Successfully computed value via supplied definition");
    // Clean up layer registry
    fluid.deleteLayer("fluid.tests.nonexistentGrade");
});

/** FLUID-7002 circular hierarchy tests */

fluid.def("fluid.tests.circularComponent", {
    $layers: "fluid.tests.circularComponent"
});

QUnit.test("FLUID-7002 circularity", function (assert) {
    const that = fluid.tests.circularComponent();
    fluid.cell.stabilize();
    assert.ok(fluid.isUnavailable(that), "component with circular hierarchy is unavailable");
    assert.ok(that.message.includes("circular"), "Received relevant message");
});

fluid.def("fluid.tests.indirectCircularComponent", {
    $layers: "fluid.tests.indirectCircularComponentParent"
});

fluid.def("fluid.tests.indirectCircularComponentParent", {
    $layers: "fluid.tests.indirectCircularComponent"
});


QUnit.test("FLUID-7002 indirect circularity", function (assert) {
    const that = fluid.tests.indirectCircularComponent();
    fluid.cell.stabilize();
    assert.ok(fluid.isUnavailable(that), "component with circular hierarchy is unavailable");
    assert.ok(that.message.includes("circular"), "Received relevant message");
});

/** FLUID-4930 retrunking test taken from fluid-authoring arrow rendering **/

fluid.tests.vectorToPolar = function (start, end) {
    const dx = end[0] - start[0], dy = end[1] - start[1];
    return {
        length: Math.sqrt(dx * dx + dy * dy),
        angle: Math.atan2(dy, dx)
    };
};

fluid.def("fluid.tests.retrunking", {
    $layers: "fluid.component",
    arrowGeometry: {
        length: "{self}.polar.length",
        width: 10,
        headWidth: 20,
        headHeight: 20,
        angle: "{self}.polar.angle",
        start: [100, 100],
        end: [100, 200]
    },
    polar: "$compute:fluid.tests.vectorToPolar({self}.arrowGeometry.start, {self}.arrowGeometry.end)",
    renderPoints: "$compute:fluid.tests.retrunking.verify({self}.assert, {self}.arrowGeometry)"
});

fluid.tests.retrunking.expected = {
    length: 100,
    width: 10,
    headWidth: 20,
    headHeight: 20,
    angle: Math.PI / 2,
    start: [100, 100],
    end: [100, 200]
};

fluid.tests.retrunking.verify = function (assert, arrowGeometry) {
    assert.deepEqual(arrowGeometry, fluid.tests.retrunking.expected, "FLUID-5981: Fully evaluated expander arguments");
    return true;
};

// FLUID-5981 test rescued from prehistory at https://github.com/amb26/infusion/commit/9c35b6bdb0876aed579b2c964606877523f4fb10

QUnit.test("FLUID-4930: Options retrunking test", function (assert) {
    assert.expect(3);
    const that = fluid.tests.retrunking({assert});
    fluid.cell.stabilize();
    assert.ok(that.renderPoints);
    assert.deepEqual(that.arrowGeometry, fluid.tests.retrunking.expected, "Successfully evaluated all options");
});

/** FLUID-4930 test II - taken from bagatelle renderer **/

fluid.def("fluid.tests.retrunkingII", {
    $layers: "fluid.component",
    dom: "$compute:fluid.identity({self}.selectors)",
    selectors: {
        svg: ".flc-bagatelle-svg",
        taxonDisplay: ".fld-bagatelle-taxonDisplay",
        autocomplete: ".fld-bagatelle-autocomplete",
        segment: ".fld-bagatelle-segment",
        phyloPic: ".fld-bagatelle-phyloPic",
        mousable: {
            "$compute": {
                args: ["{self}.selectors.segment", "{self}.selectors.phyloPic"],
                func: (...selectors) => selectors.join(", ")
            }
        }
    }
});

QUnit.test("FLUID-4930: Retrunking with expanders", function (assert) {
    const that = fluid.tests.retrunkingII();
    assert.equal(that.selectors.mousable, ".fld-bagatelle-segment, .fld-bagatelle-phyloPic",
        "Expander should have consumed sibling values");
});

/** FLUID-4930 retrunking test III - Structure taken from "gpii.express.user.validationMiddleware" */

fluid.def("fluid.tests.FLUID4930.schemaHolder", {
    $layers: "fluid.component",
    schema: {
        type: "object",
        title: "gpii-express-user core user schema",
        description: "This schema defines the common format for user data transmitted and received by the gpii-express-user library.",
        definitions: {
            email: {
                type: "string",
                format: "email",
                required: true,
                errors: {
                    "": "gpii.express.user.email"
                }
            },
            username: {
                required: true,
                type: "string",
                minLength: 1,
                errors: {
                    "": "gpii.express.user.username"
                }
            }
        }
    }
});

fluid.def("fluid.tests.FLUID4930.signup", {
    $layers: "fluid.tests.FLUID4930.schemaHolder",
    resources: {
        schema: {
            parsed: "$compute:{self}.generateSchema()"
        }
    },
    model: {
        inputSchema: "{self}.resources.schema.parsed"
    },
    generateSchema: "$method:fluid.tests.FLUID4930.generateSchema({self}.schema)",
    schema: {
        title: "gpii-express-user user signup schema",
        description: "This schema defines the format accepted when creating a new user.",
        properties: {
            email: "{self}.schema.definitions.email",
            username: "{self}.schema.definitions.username",
            password: "{self}.schema.definitions.password",
            confirm: "{self}.schema.definitions.confirm",
            profile: "{self}.schema.definitions.profile"
        }
    }
});

fluid.tests.FLUID4930.signupExpected = {
    "definitions": {
        "email": {
            "errors": {
                "": "gpii.express.user.email"
            },
            "format": "email",
            "required": true,
            "type": "string"
        },
        "username": {
            "errors": {
                "": "gpii.express.user.username"
            },
            "minLength": 1,
            "required": true,
            "type": "string"
        }
    },
    "description": "This schema defines the format accepted when creating a new user.",
    "properties": {
        "confirm": undefined,
        "email": {
            "errors": {
                "": "gpii.express.user.email"
            },
            "format": "email",
            "required": true,
            "type": "string"
        },
        "password": undefined,
        "profile": undefined,
        "username": {
            "errors": {
                "": "gpii.express.user.username"
            },
            "minLength": 1,
            "required": true,
            "type": "string"
        }
    },
    "title": "gpii-express-user user signup schema",
    "type": "object"
};

fluid.tests.FLUID4930.generateSchema = function (schema) {
    // signal(schema) also works, likely because of proxy wrapping - it should really only unwrap the framework's signals
    return Object.assign({}, schema);
};

QUnit.test("FLUID-4930: Retrunking III", function (assert) {
    const that = fluid.tests.FLUID4930.signup();
    assert.equal(that.schema.properties.email.type, "string", "Successfully evaluated email option");
    assert.equal(that.schema.properties.username.type, "string", "Successfully evaluated username option");
    assert.undefined(that.schema.properties.password?.type, "Peacefully evaluate undefined reference");
    const schema = fluid.def("fluid.tests.FLUID4930.schemaHolder").schema;
    assert.equal(Object.keys(schema.definitions).length, 2, "Resolved 2 keys in deep structure");
    assert.deepEqual(that.model.inputSchema, fluid.tests.FLUID4930.signupExpected, "Resolved schema through method and computation");
});

/** FLUID-4930 retrunking test IV - Structure taken from "gpii.express.user.verify.resend" */

fluid.def("fluid.tests.FLUID4930.verify.api", {
    $layers: "fluid.component",
    /* // Not supported yet - inject in subcomponent definition instead
    $distribute: {
        "source": "{self}.couch",
        "target": "{self resend}.couch"
    },*/
    couch: {
        port: 5984,
        userDbName: "users",
        userDbUrl: {
            $compute: {
                func: "fluid.percStringTemplate",
                args:     ["http://localhost:%port/%userDbName", { port: "{self}.couch.port", userDbName: "{self}.couch.userDbName" }]
            }
            /** Perhaps a DSL could write:
             * $compute(fluid.stringTemplate(http://localhost:%port/%userDbName, {
             *     port: $self.couch.port,
             *     userDbName: $self.couch.userDbName
             * })
             */
        }
    },
    resend: {
        $component: {
            $layers: "fluid.tests.FLUID4930.verify.resend",
            couch: "{api}.couch"
        }
    }
});

fluid.def("fluid.tests.FLUID4930.verify.resend", {
    $layers: "fluid.component",
    urls: {
        read: "$compute:fluid.percStringTemplate(%userDbUrl/_design/lookup/_view/byUsernameOrEmail, {self}.couch)"
    }
});

QUnit.test("FLUID-4930: Retrunking IV", function (assert) {
    const that = fluid.tests.FLUID4930.verify.api();
    // Issue here: We can't construct subcomponents without an effect - need FDS
    fluid.cell.stabilize();
    const resend = that.resend;
    assert.ok(resend, "Successfully constructed subcomponent");
    assert.ok(fluid.hasLayer(resend, "fluid.tests.FLUID4930.verify.resend"), "Constructed subcomponent with layer");
    assert.equal(that.resend.urls.read, "http://localhost:5984/users/_design/lookup/_view/byUsernameOrEmail", "Successfully evaluated email option");
});

fluid.tests.refIdentityObj = {
    a: 1
};

fluid.def("fluid.tests.expansionFringe", {
    $layers: "fluid.component",
    rootFringe: {
        $compute: {
            func: () => fluid.tests.refIdentityObj
        }
    },
    innerFringe: {
        inner: {
            $compute: {
                func: () => fluid.tests.refIdentityObj
            }
        }
    }
});

QUnit.test("Expansion fringe test", function (assert) {
    const that = fluid.tests.expansionFringe();
    assert.equal(that.rootFringe, fluid.tests.refIdentityObj, "Computed object at root has not been cloned");
    assert.equal(that.innerFringe.inner, fluid.tests.refIdentityObj, "Nested computed object has not been cloned");
});

fluid.def("fluid.tests.FLUID7000scope", {
    joined: {
        $component: {
            $layers: "fluid.component",
            value: "root",
            joined: {
                $component: {
                    $layers: "fluid.component",
                    value: "child",
                    joinedResolution: "{joined}.value" // "child"
                }
            },
            sibling: {
                $component: {
                    $layers: "fluid.component",
                    value: "sibling",
                    joinedResolution: "{joined}.value" // "child"
                }
            },
            joinedResolution: "{joined}.value", // "root"
            siblingResolution: "{sibling}.value" // "sibling"
        }
    }
});

QUnit.test("FLUID-7001 scoping test", function (assert) {
    const that = fluid.tests.FLUID7000scope();
    // Oddity here - we can't construct subcomponents without resolving effects! Needs FDS.
    fluid.cell.stabilize();
    assert.equal(that.joined.joinedResolution, "root", "Same-named scope resolved to root in its own material");
    // Can't actually support this for FLUID-7001 without stopping scope chain from being a chain - would need to
    // traverse manually which likely degrade performance a lot. See diagram from 6/5/25
    // assert.equal(that.joined.sibling.joinedResolution, "child", "Same-named scope resolved by sibling component to child");
    assert.equal(that.joined.joined.joinedResolution, "child", "Same-named scope resolved to child in double nesting");
    assert.equal(that.joined.siblingResolution, "sibling", "Resolved to sibling in own parent");
});

// Async computation test


fluid.def("fluid.tests.fetchCompute", {
    $layers: "fluid.component",
    first: "$compute:fluid.fetchJSON(../testData/data-2.json)",
    second: "$compute:fluid.fetchJSON(../testData/data-3.json)",
    result: {
        "$compute": {
            func: (a, b) => a + b,
            args: ["{self}.first.value", "{self}.second.value"]
        }
    }
});

QUnit.test("Async computation test", async function (assert) {
    const log = [];
    const that = fluid.tests.fetchCompute({
        logResult: {
            "$effect": {
                func: result => log.push(result),
                args: "{self}.result"
            }
        }
    });
    await fluid.siteToPromise(that, "result");
    assert.deepEqual(log, [5], "Received exactly one result after double async resolution");
});


// An effect reading a reactive root and an asynchronous computation, as a page's commit of its edits to a remote store
// reads the overlay of its edits and its queries of the store - e.g. sw.profilePage's graffitiCommit. The root's value
// is read as a proxy, so that scoring the effect's edges reads its cell, and the asynchronous computation holds a fit
// open, which is ended as a cell of it is read - neither may recurse into the other
fluid.def("fluid.tests.commitOverAsync", {
    $layers: "fluid.component",
    seed: 1,
    overlay: {$reactiveRoot: {}},
    remote: "$compute:fluid.tests.commitOverAsync.slow({self}.seed)",
    commit: {
        $effect: {
            func: (overlay, remote) => fluid.tests.commitOverAsync.log.push(JSON.stringify(overlay) + "/" + remote),
            args: ["{self}.overlay", "{self}.remote"]
        }
    }
});

// What the effect sees, kept outside the component - see AGENTS.md
fluid.tests.commitOverAsync.log = [];

fluid.tests.commitOverAsync.slow = value => new Promise(resolve => setTimeout(() => resolve(value * 10), 10));

QUnit.test("An effect over a reactive root and an asynchronous computation settles once it resolves", async function (assert) {
    const log = fluid.tests.commitOverAsync.log;
    log.length = 0;
    const that = fluid.tests.commitOverAsync();
    await fluid.siteToPromise(that, "remote");
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(log, ["{}/10"], "The effect is notified once, with the resolved value");
    that.overlay.profile = {name: "edited"};
    fluid.cell.stabilize();
    assert.deepEqual(log, ["{}/10", "{\"profile\":{\"name\":\"edited\"}}/10"],
        "A write to the root once the computation has resolved notifies the effect");
    that.destroy();
});

// Shape cognition test - framework should only travere and flatten signals in material which is derived from configuration

const $tv = Symbol("fluid.testValue");

// Function which returns an obnoxious circularly linked object which should not be traversed
fluid.tests.obnoxiousReturn = function () {
    const parent = {};
    parent[$tv] = "original";
    parent.child = parent;
    return Object.freeze(parent);
};

fluid.def("fluid.tests.shapeCognition", {
    $layers: "fluid.component",
    holder: {
        member: "$compute:fluid.tests.obnoxiousReturn()"
    },
    computed: "$compute:fluid.identity({self}.holder)",
    fromMethod: null,
    fromEffect: null,
    method: {
        $method: {
            func: (self, holder) => self.fromMethod = holder,
            args: ["{self}", "{self}.holder"]
        }
    },
    effect: {
        $effect: {
            func: (self, holder) => {
                self.fromEffect = holder;
            },
            args: ["{self}", "{self}.holder"]
        }
    }
});

QUnit.test("Shape cognition test", function (assert) {
    const checkObnoxious = function (totest) {
        const unwrapped = fluid.unwrapProxy(totest);
        assert.ok(unwrapped.child, "Check child property");
        assert.equal(unwrapped[$tv], "original", "Original hidden property present");
        assert.equal(unwrapped.child, unwrapped, "Child property equals parent");
    };
    const that = fluid.tests.shapeCognition();
    fluid.cell.stabilize();
    checkObnoxious(that.holder.member);
    checkObnoxious(that.computed.member);
    checkObnoxious(that.fromEffect.member);
    that.method();
    checkObnoxious(that.fromMethod.member);
});

// Arrays nested within a $reactiveRoot - FLUID-7024

fluid.def("fluid.tests.reactiveArrays", {
    $layers: "fluid.component",
    state: {
        $reactiveRoot: {
            name: "Initial",
            entries: []
        }
    },
    list: {
        $reactiveRoot: []
    },
    entryCount: "$compute:fluid.tests.countEntries({self}.state.entries)",
    listCount: "$compute:fluid.tests.countEntries({self}.list)"
});

fluid.tests.countEntries = entries => entries.length;

QUnit.test("Mutation of arrays within reactive roots", function (assert) {
    const that = fluid.tests.reactiveArrays();
    fluid.cell.stabilize();
    assert.equal(that.entryCount, 0, "Initially no entries");

    that.state.entries.push({id: 1});
    fluid.cell.stabilize();
    assert.equal(that.entryCount, 1, "Push onto nested array observed");
    assert.deepEqual(fluid.unwrapProxy(that.state), {name: "Initial", entries: [{id: 1}]}, "Push applied within reactive root");

    that.state.entries = [...that.state.entries, {id: 2}];
    fluid.cell.stabilize();
    assert.equal(that.entryCount, 2, "Reassignment of nested array from a spread of itself observed");
    assert.deepEqual(fluid.unwrapProxy(that.state.entries), [{id: 1}, {id: 2}], "Spread elements written as plain values");

    that.state.name = "Renamed";
    that.state.entries.splice(0, 1);
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(that.state), {name: "Renamed", entries: [{id: 2}]}, "Sibling write and splice both retained");

    that.list.push("a");
    that.list.push("b");
    fluid.cell.stabilize();
    assert.equal(that.listCount, 2, "Successive pushes onto top-level reactive array both observed");
    assert.deepEqual(fluid.unwrapProxy(that.list), ["a", "b"], "Top-level reactive array holds pushed elements");
});

QUnit.test("Proxy onto material which has gone away reads as empty - FLUID-7024", function (assert) {
    const that = fluid.tests.reactiveArrays();
    fluid.cell.stabilize();
    that.state.entries = [{id: 1}, {id: 2}];
    fluid.cell.stabilize();
    const element = that.state.entries[1];
    assert.equal(element.id, 2, "Proxy onto array element reads its material");
    that.state.entries = [];
    fluid.cell.stabilize();
    assert.notOk(fluid.isUnavailable(element), "Testing type of vanished material does not throw");
    assert.equal(Object.getPrototypeOf(element), null, "Vanished material has no prototype");
    assert.deepEqual(Object.keys(element), [], "Vanished material has no keys");
    assert.equal(element.id, undefined, "Member of vanished material reads as undefined");
    that.destroy();
});

// As for the editor's tabs - its open tabs are held in a reactive root, recorded in the history, whereas which of them is
// selected is a plain member which is not, so that navigating the history restores tabs without their selection
fluid.def("fluid.tests.tabHolder", {
    $layers: "fluid.component",
    openTabs: {
        $reactiveRoot: []
    },
    selectedTab: null
});

/**
 * Empty the undoable histories, so that a test may examine just the records it causes
 */
fluid.tests.clearHistories = function () {
    fluid.history.mixedStacks.forEach(stack => {
        stack.records.set([]);
        stack.index.set(0);
    });
};

/**
 * Read the writes to live state recorded in the mixed history, in the order in which they were made
 * @return {LiveHistoryRec[]} The records of the writes
 */
fluid.tests.liveWrites = function () {
    return fluid.history.mixed.get().filter(entry => entry.record.type === "group").flatMap(entry => entry.record.records);
};

QUnit.test("Only writes beneath reactive roots recorded in the history", function (assert) {
    const that = fluid.tests.tabHolder();
    fluid.cell.stabilize();
    fluid.tests.clearHistories();
    that.openTabs.push("first");
    that.selectedTab = "first";
    that.openTabs.splice(0, 1);
    that.selectedTab = null;
    fluid.cell.stabilize();
    const added = fluid.tests.liveWrites();
    assert.deepEqual(added.map(record => [record.oldValue, record.newValue]), [[[], ["first"]], [["first"], []]],
        "Mutations of reactive array recorded, each as a step of its own, but not writes to plain member");
    assert.equal(fluid.history.mixed.get().length, 2, "Each write is a step of the mixed history");
    fluid.history.back();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(that.openTabs), ["first"], "Stepping back reopens the closed tab");
    fluid.history.forward();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(that.openTabs), [], "Stepping forward closes it again");
    that.destroy();
});

// The mixed history interleaves the live and definition histories in the order in which their records were made, and
// steps through them together - here without FluidPTF.js, whose layer sources hold text, so that redefinitions are
// recorded and undone through the definitions themselves

fluid.tests.mixedSubjectDef = value => ({
    $layers: "fluid.component",
    value,
    state: {
        $reactiveRoot: {
            count: 0
        }
    }
});

fluid.def("fluid.tests.mixedSubject", fluid.tests.mixedSubjectDef(1));

QUnit.test("Mixed history interleaves live writes and layer redefinitions", function (assert) {
    const originalNow = fluid.history.now;
    let time = 1000;
    fluid.history.now = () => time;
    const that = fluid.tests.mixedSubject();
    fluid.cell.stabilize();
    fluid.tests.clearHistories();
    try {
        that.state.count = 1;
        time += 1000;
        fluid.def("fluid.tests.mixedSubject", fluid.tests.mixedSubjectDef(2));
        fluid.cell.stabilize();
        time += 1000;
        that.state.count = 2;
        fluid.cell.stabilize();
        const kinds = () => fluid.history.mixed.get().map(entry => entry.record.type);
        assert.deepEqual(kinds(), ["group", "definition", "group"], "Records of both stacks interleaved in the order made");
        assert.equal(that.value, 2, "Redefinition applied");

        // A record restored from persistence keeps the time it was made, and is placed by it
        fluid.history.pushToStack(fluid.history.definitions, {type: "restored", madeAt: 1500});
        assert.deepEqual(kinds(), ["group", "restored", "definition", "group"], "Record placed by the time it was made");
        // A record's own members are left alone, e.g. the "created" flag of the tldraw demo's records of widgets
        fluid.history.pushToStack(fluid.history.definitions, {type: "restored", created: false});
        const flagged = fluid.peek(fluid.history.definitions.records.get());
        assert.deepEqual([flagged.created, typeof(flagged.madeAt)], [false, "number"], "Stamp does not clash with the record's own members");
        fluid.history.definitions.records.set(fluid.history.definitions.records.get().filter(record => record.type !== "restored"));
        fluid.history.definitions.index.set(1);

        fluid.history.back();
        fluid.cell.stabilize();
        assert.deepEqual([that.state.count, that.value], [1, 2], "Latest write undone first");
        fluid.history.back();
        fluid.cell.stabilize();
        assert.deepEqual([that.state.count, that.value], [1, 1], "Redefinition undone next, through its definition");
        fluid.history.back();
        fluid.cell.stabilize();
        assert.deepEqual([that.state.count, that.value], [0, 1], "Earliest write undone last");
        assert.notOk(fluid.history.back(), "Nothing further to undo");

        fluid.history.forward();
        fluid.history.forward();
        fluid.cell.stabilize();
        assert.deepEqual([that.state.count, that.value], [1, 2], "Redone in the order made");
        fluid.history.forward();
        fluid.cell.stabilize();
        assert.deepEqual([that.state.count, that.value], [2, 2], "All redone");
        assert.equal(fluid.history.mixed.get().filter(entry => !entry.applied).length, 0, "Every record applied");
    } finally {
        fluid.history.now = originalNow;
        that.destroy();
        fluid.def("fluid.tests.mixedSubject", fluid.tests.mixedSubjectDef(1));
        fluid.tests.clearHistories();
    }
});

// Members merged alongside a $reactiveRoot, which may be links to referenced values - FLUID-7025

fluid.def("fluid.tests.reactiveSource", {
    $layers: "fluid.component",
    text: "From source"
});

fluid.def("fluid.tests.reactiveBase", {
    $layers: "fluid.component",
    state: {
        $reactiveRoot: {
            prompt: "",
            colour: "red",
            nested: {
                size: 1,
                weight: 2
            },
            data: "{not}.aReference"
        }
    }
});

// A mixin overriding single members of the base's reactive root with a link and a literal
fluid.def("fluid.tests.reactiveMixin", {
    $layers: "fluid.tests.reactiveBase",
    source: {
        $component: {
            $layers: "fluid.tests.reactiveSource"
        }
    },
    state: {
        prompt: "{source}.text",
        nested: {
            size: 5
        }
    }
});

QUnit.test("Reactive root members overridden by links and literals from another layer", function (assert) {
    const that = fluid.tests.reactiveMixin();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(that.state), {
        prompt: "From source", colour: "red", nested: {size: 5, weight: 2}, data: "{not}.aReference"
    }, "Linked member drawn from its source, literal overrides initial value, and data within the root is not a link");

    fluid.tests.clearHistories();
    that.source.text = "Changed at source";
    fluid.cell.stabilize();
    assert.equal(that.state.prompt, "Changed at source", "Linked member follows its source");
    assert.equal(fluid.tests.liveWrites().length, 0, "Write through link not recorded in the history");

    that.state.colour = "blue";
    fluid.cell.stabilize();
    that.source.text = "Changed again";
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(that.state), {
        prompt: "Changed again", colour: "blue", nested: {size: 5, weight: 2}, data: "{not}.aReference"
    }, "Link still honoured once the reactive root has been written into the live layer");

    that.state.prompt = "Written locally";
    fluid.cell.stabilize();
    assert.equal(that.state.prompt, "Written locally", "Linked member may be written");
    assert.equal(that.source.text, "Changed again", "Write to linked member does not reach its source");
    assert.equal(fluid.tests.liveWrites().length, 2, "Writes to the reactive root recorded in the history");
    that.source.text = "Changed once more";
    fluid.cell.stabilize();
    assert.equal(that.state.prompt, "Changed once more", "Linked member follows its source again once it changes");
    that.destroy();
});

// Members alongside the $reactiveRoot record in a single layer are equally honoured
fluid.def("fluid.tests.reactiveSingleLayer", {
    $layers: "fluid.component",
    source: {
        $component: {
            $layers: "fluid.tests.reactiveSource"
        }
    },
    state: {
        $reactiveRoot: {
            prompt: "",
            count: 0
        },
        prompt: "{source}.text",
        count: 3
    }
});

// A stronger layer supplying a member within its own $reactiveRoot record displaces a weaker link
fluid.def("fluid.tests.reactiveUnlinked", {
    $layers: "fluid.tests.reactiveMixin",
    state: {
        $reactiveRoot: {
            prompt: "Fixed"
        }
    }
});

// Members supplied by a middle layer, partly displaced by a stronger layer's $reactiveRoot record
fluid.def("fluid.tests.reactiveLayered.base", {
    $layers: "fluid.component",
    state: {$reactiveRoot: {a: 1, b: 2, c: 3}},
    other: "x"
});

fluid.def("fluid.tests.reactiveLayered.mid", {
    $layers: "fluid.tests.reactiveLayered.base",
    state: {a: 10, b: "{self}.other"}
});

fluid.def("fluid.tests.reactiveLayered.top", {
    $layers: "fluid.tests.reactiveLayered.mid",
    state: {$reactiveRoot: {a: 100}}
});

QUnit.test("Reactive root links within a single layer, and displaced by a stronger layer", function (assert) {
    const single = fluid.tests.reactiveSingleLayer();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(single.state), {prompt: "From source", count: 3}, "Link and literal alongside record in a single layer");
    single.source.text = "Changed";
    fluid.cell.stabilize();
    assert.equal(single.state.prompt, "Changed", "Link within a single layer follows its source");
    single.destroy();

    const unlinked = fluid.tests.reactiveUnlinked();
    fluid.cell.stabilize();
    assert.equal(unlinked.state.prompt, "Fixed", "Stronger layer's record displaces weaker link");
    unlinked.source.text = "Changed";
    fluid.cell.stabilize();
    assert.equal(unlinked.state.prompt, "Fixed", "Displaced link not honoured");
    unlinked.destroy();

    const layered = fluid.tests.reactiveLayered.top();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(layered.state), {a: 100, b: "x", c: 3},
        "Stronger record displaces weaker literal at its member only, leaving other members and links in place");
    layered.destroy();
});

QUnit.test("Directive merged alongside a reactive root is reported, but may replace it as a whole", function (assert) {
    const that = fluid.tests.reactiveBase({state: {colour: "$compute:fluid.tests.countEntries({self}.state)"}});
    assert.ok(fluid.isUnavailable(that), "Component holding directive within reactive root is unavailable");
    const message = fluid.deSignal(that[fluid.proxySymbol].shadow.flatMerged).message;
    assert.ok(message.includes("Cannot override member colour of the reactive root at path state"), "Error identifies the member and its reactive root");

    // As for the todo list's selects, whose options are computed in place of an empty reactive root
    const replaced = fluid.tests.reactiveBase({state: "$compute:fluid.tests.countEntries({self}.list)", list: ["a", "b"]});
    fluid.cell.stabilize();
    assert.equal(replaced.state, 2, "Reactive root replaced as a whole by a directive");
    replaced.destroy();
});

// A fresh resolveRoot component resolves in place of one which has been destroyed

fluid.def("fluid.tests.rootResolved", {
    $layers: ["fluid.component", "fluid.resolveRoot"],
    notes: []
});

fluid.def("fluid.tests.rootReader", {
    $layers: "fluid.component",
    read: "{rootResolved}.notes"
});

QUnit.test("Destroyed resolveRoot component withdrawn from root scope", function (assert) {
    const first = fluid.tests.rootResolved({notes: ["first"]});
    const reader = fluid.tests.rootReader();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(reader.read), ["first"], "Root-resolved component resolved");
    first.destroy();
    fluid.cell.stabilize();
    assert.unavailableRead(() => reader.read, "Reference unavailable once root-resolved component is destroyed");
    const second = fluid.tests.rootResolved({notes: ["second"]});
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(reader.read), ["second"], "Existing reference resolves to fresh root-resolved component");
    const freshReader = fluid.tests.rootReader();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(freshReader.read), ["second"], "Fresh reference resolves to fresh root-resolved component");
    freshReader.destroy();
    reader.destroy();
    second.destroy();
});

// Higher-order reference tracking. A $contextRef's *value* is a $sitedRef cell.
// These probe whether that indirection is represented in the graph, or merely
// re-derived by each consumer through flattenSignals.

fluid.def("fluid.tests.lateRef.watcher", {
    $layers: "fluid.component",
    log: () => {},
    watch: "$effect:fluid.tests.logValue({holder}.late, {self}.log)"
});

fluid.def("fluid.tests.lateRef.holder", {
    $layers: "fluid.component",
    log: () => {},
    late: "$compute:fluid.unavailable(Not yet supplied, config)",
    watcher: {
        $component: {
            $layers: "fluid.tests.lateRef.watcher",
            log: "{holder}.log"
        }
    }
});

QUnit.test("Late-arriving cross-component reference", function (assert) {
    const log = [];
    const that = fluid.tests.lateRef.holder({log: v => log.push(v)});
    fluid.cell.stabilize();
    assert.deepEqual(log, [], "No notification whilst target is unavailable");

    that.late = 1;              // upgrades the path into the live layer
    fluid.cell.stabilize();
    assert.deepEqual(log, [1], "Notified once target becomes available");

    log.length = 0;
    that.late = 2;              // path already live - no potentia turnover
    fluid.cell.stabilize();
    assert.deepEqual(log, [2], "Notified on update to an already-live path");
});

// lensing and liveQueryILSelector tests

fluid.def("fluid.tests.editor", {
    $layers: "fluid.component"
});

fluid.def("fluid.tests.editorHolder", {
    $layers: "fluid.component",
    names: {
        $reactiveRoot: []
    },
    editors: {
        $component: {
            $layers: "fluid.tests.editor",
            $for: {
                source: "{editorHolder}.names",
                valueAs: "name"
            },
            editorName: "{self}.name"
        }
    }
});

/**
 * Stabilise and read the names of the editors currently matched by a live IL selector query.
 *
 * @param {Cell} query - A live query cell as returned from `fluid.liveQueryILSelector`.
 * @return {String[]|Unavailable} The `editorName` of each matched component, in tree order, or any
 * unavailable value which the query yielded.
 */
fluid.tests.queryEditorNames = function (query) {
    fluid.cell.stabilize();
    const editors = query.get();
    let togo;
    if (fluid.isUnavailable(editors)) {
        togo = editors;
    } else {
        togo = editors.map(editor => editor.editorName);
    }
    return togo;
};

QUnit.test("Live query over a $for-driven component list", function (assert) {
    const that = fluid.tests.editorHolder();
    const query = fluid.liveQueryILSelector(that, "fluid.tests.editor");

    assert.deepEqual(fluid.tests.queryEditorNames(query), [],
        "No editors are matched for an empty collection");

    that.names.push("alpha");
    assert.deepEqual(fluid.tests.queryEditorNames(query), ["alpha"],
        "One editor matched after first push");

    that.names.push("beta");
    assert.deepEqual(fluid.tests.queryEditorNames(query), ["alpha", "beta"],
        "Two editors matched after second push");

    that.names.splice(0, 1);
    assert.deepEqual(fluid.tests.queryEditorNames(query), ["beta"],
        "One editor remains matched after splice");

    that.destroy();
});

fluid.def("fluid.tests.selectorHolder", {
    $layers: "fluid.tests.editorHolder",
    names: {
        $reactiveRoot: ["alpha", "beta"]
    },
    others: {
        $reactiveRoot: [1]
    },
    otherChildren: {
        $component: {
            $layers: "fluid.component",
            $for: {
                source: "{selectorHolder}.others",
                valueAs: "value"
            }
        }
    },
    editorCount: "$compute:fluid.tests.countEditors({self fluid.tests.editor})",
    editorNames: "$compute:fluid.tests.joinEditorNames({self fluid.tests.editor}.editorName)"
});

fluid.tests.selectorRuns = {count: 0, names: 0};

fluid.tests.countEditors = function (editors) {
    fluid.tests.selectorRuns.count++;
    return editors.length;
};

fluid.tests.joinEditorNames = function (names) {
    fluid.tests.selectorRuns.names++;
    return names.join(",");
};

QUnit.test("Selector reference with a path yields the array of values at that path in each match", function (assert) {
    const that = fluid.tests.selectorHolder();
    fluid.cell.stabilize();
    assert.equal(that.editorNames, "alpha,beta", "Values at path read from each matched component");

    that.names.push("gamma");
    fluid.cell.stabilize();
    assert.equal(that.editorNames, "alpha,beta,gamma", "Values follow a newly matched component");

    that.names.splice(0, 1, "delta");
    fluid.cell.stabilize();
    assert.equal(that.editorNames, "delta,beta,gamma", "Values follow a change in a matched component");

    that.destroy();
});

QUnit.test("Selector results are not redelivered when the matched components are unchanged", function (assert) {
    const that = fluid.tests.selectorHolder();
    fluid.cell.stabilize();
    assert.equal(that.editorCount, 2, "Initial matched count");
    assert.equal(that.editorNames, "alpha,beta", "Initial matched names");

    fluid.tests.selectorRuns.count = 0;
    fluid.tests.selectorRuns.names = 0;
    that.others.push(2);
    fluid.cell.stabilize();
    assert.equal(that.editorCount, 2, "Matched count unchanged");
    assert.equal(that.editorNames, "alpha,beta", "Matched names unchanged");
    assert.deepEqual(fluid.tests.selectorRuns, {count: 0, names: 0},
        "Turnover of unmatched components beneath the root reevaluates neither computation");

    that.names.push("gamma");
    fluid.cell.stabilize();
    assert.equal(that.editorCount, 3, "Matched count follows a genuine change");
    assert.equal(that.editorNames, "alpha,beta,gamma", "Matched names follow a genuine change");
    assert.deepEqual(fluid.tests.selectorRuns, {count: 1, names: 1}, "Each computation reevaluated once for the change");

    that.destroy();
});

// A dynamic layer read from the component itself which has failed, e.g. one whose SFC script has a syntax error, must
// not make the component oscillate between including and excluding it

fluid.def("fluid.tests.failedDynamicLayerHolder", {
    $layers: ["fluid.component", "{self}.extraLayers"],
    extraLayers: ["fluid.tests.failedDynamicLayer"]
});

QUnit.test("A failed dynamic layer read from the component itself leaves it stably unavailable", function (assert) {
    fluid.writeLayer("fluid.tests.failedDynamicLayer", fluid.unavailable({message: "Failure evaluating script", variety: "error"}));
    const that = fluid.tests.failedDynamicLayerHolder();
    fluid.cell.stabilize();
    assert.ok(fluid.isUnavailable(that), "Component holding failed layer is unavailable, and stabilisation terminates");

    fluid.def("fluid.tests.failedDynamicLayer", {
        $layers: "fluid.component",
        repaired: true
    });
    fluid.cell.stabilize();
    assert.notOk(fluid.isUnavailable(that), "Component becomes available once the layer is repaired");
    assert.equal(that.repaired, true, "Repaired layer is merged");
    that.destroy();
    fluid.deleteLayer("fluid.tests.failedDynamicLayer");
});

// References resolving to undefined pass over to the material they override

fluid.def("fluid.tests.fallbackDefaults", {
    $layers: "fluid.component",
    limit: 100,
    nested: {
        depth: 3
    },
    title: "default title"
});

fluid.def("fluid.tests.fallbackMiddle", {
    $layers: "fluid.tests.fallbackDefaults",
    title: "{self}.options.middleTitle"
});

fluid.def("fluid.tests.fallbackReferrer", {
    $layers: "fluid.tests.fallbackMiddle",
    options: {
        $reactiveRoot: {}
    },
    limit: "{self}.options.limit",
    nested: {
        depth: "{self}.options.depth"
    },
    title: "{self}.options.title"
});

QUnit.test("A reference resolving to undefined passes over to the layer below", function (assert) {
    const that = fluid.tests.fallbackReferrer();
    fluid.cell.stabilize();
    assert.equal(that.limit, 100, "Top-level member falls back to weaker default");
    assert.equal(that.nested.depth, 3, "Nested member falls back to weaker default");
    assert.equal(that.title, "default title", "Fallback passes through a further reference which is also undefined");

    that.options.middleTitle = "middle title";
    fluid.cell.stabilize();
    assert.equal(that.title, "middle title", "Fallback delivers a further reference once defined");

    that.options.limit = 5;
    that.options.depth = 7;
    that.options.title = "own title";
    fluid.cell.stabilize();
    assert.equal(that.limit, 5, "Top-level member follows the reference once defined");
    assert.equal(that.nested.depth, 7, "Nested member follows the reference once defined");
    assert.equal(that.title, "own title", "Strongest reference wins once defined");

    that.options.limit = undefined;
    fluid.cell.stabilize();
    assert.equal(that.limit, 100, "Top-level member falls back again once the reference is undefined");
    that.destroy();
});

// $for members configured from data through layerAs

fluid.def("fluid.tests.paneHandler", {
    $layers: "fluid.component",
    maxObs: 100,
    title: "untitled",
    widgets: {
        base: {
            $component: {
                $layers: "fluid.component",
                kind: "base"
            }
        }
    }
});

fluid.def("fluid.tests.obsPaneHandler", {
    $layers: "fluid.tests.paneHandler",
    obsPane: true
});

fluid.def("fluid.tests.paneHolder", {
    $layers: "fluid.component",
    obsRows: [1, 2, 3],
    records: {
        $reactiveRoot: [{
            $layers: "fluid.tests.obsPaneHandler",
            title: "History",
            maxObs: 5,
            widgets: {
                plot: {
                    $component: {
                        $layers: "fluid.component",
                        obsRows: "{paneHolder}.obsRows"
                    }
                }
            }
        }, {
            title: "Status"
        }]
    },
    panes: {
        $component: {
            $layers: "fluid.tests.paneHandler",
            $for: {
                source: "{paneHolder}.records",
                layerAs: "paneRecord"
            }
        }
    }
});

QUnit.test("$for members are configured from their source elements through layerAs", function (assert) {
    const that = fluid.tests.paneHolder();
    fluid.cell.stabilize();
    const [history, status] = that.panes.list;
    assert.equal(history.title, "History", "Element's member merged as configuration");
    assert.equal(history.maxObs, 5, "Element's member overrides member's own layers");
    assert.equal(status.maxObs, 100, "Member's own layers supply a member the element omits");
    assert.ok(fluid.hasLayer(history, "fluid.tests.obsPaneHandler"), "Element's $layers added to member's");
    assert.equal(history.obsPane, true, "Member from element's $layers merged");
    assert.notOk(fluid.hasLayer(status, "fluid.tests.obsPaneHandler"), "Element without $layers adds none");
    assert.ok(fluid.hasLayer(history.widgets.plot, "fluid.component"), "$component record within element instantiated");
    assert.deepEqual([...history.widgets.plot.obsRows], [1, 2, 3], "Context reference within element resolved");
    assert.equal(history.widgets.base.kind, "base", "Subcomponent record from member's own layers merged alongside");
    assert.equal(fluid.layerForSite({shadow: history[fluid.metadataSymbol], segs: ["title"]}), "paneRecord",
        "Element's merge record named by layerAs");

    that.records.splice(1, 1, {title: "Status2", maxObs: 9});
    fluid.cell.stabilize();
    const [, status2] = that.panes.list;
    assert.equal(status2.title, "Status2", "Member follows change in its element");
    assert.equal(status2.maxObs, 9, "Member follows change in its element");
    that.destroy();
});


// Raw (non-framework) signals supplied directly as $compute arguments - e.g. a global registry such as fluid.layerStore.
// fluid.flattenSignals dereferences a bare cell through fluid.deSignalToSite and then treats its value as "arg material",
// recursing through every member. Since the value is not configuration-derived, it may be arbitrarily linked (here, back
// to the store itself through nested raw cells), and the traversal never terminates.

fluid.tests.rawStore = fluid.cell(undefined, {name: "Raw test layer store"});

fluid.tests.rawStoreEntry = fluid.cell({
    layerName: "fluid.tests.someLayer",
    store: fluid.tests.rawStore // Back-link: entry -> store -> entry -> ...
}, {name: "Raw test layer store entry"});

fluid.tests.rawStore.set({
    layers: {
        "fluid.tests.someLayer": fluid.tests.rawStoreEntry
    }
});

fluid.tests.rawStoreReceived = [];

/**
 * Stand-in for fluid.editor.layerList.fromStore - records what it was supplied and lists the store's layer names.
 * @param {Object} store - The layer store as delivered by the framework.
 * @param {Boolean} showUserLayersOnly - Filtering flag, resolved from a genuine IL reference.
 * @return {String[]} The names of the layers held in the store.
 */
fluid.tests.layerListFromStore = function (store, showUserLayersOnly) {
    fluid.tests.rawStoreReceived.push({store, showUserLayersOnly});
    return Object.keys(store.layers);
};

fluid.def("fluid.tests.rawSignalArg", {
    $layers: "fluid.component",
    showUserLayersOnly: false,
    layerList: {
        $compute: {
            func: "fluid.tests.layerListFromStore",
            args: [fluid.tests.rawStore, "{self}.showUserLayersOnly"]
        }
    }
});

QUnit.test("Raw signal supplied as $compute argument is not traversed", function (assert) {
    fluid.tests.rawStoreReceived.length = 0;
    const that = fluid.tests.rawSignalArg();
    fluid.cell.stabilize();

    // With the bug, flattenSignals overflows the stack inside fluid.cell.update, which catches the RangeError and
    // commits it as an unavailable value - so the suite survives but this assertion fails
    const layerList = that.layerList;
    assert.notOk(fluid.isUnavailable(layerList), "Computation with raw signal argument evaluated without error");
    assert.deepEqual(layerList, ["fluid.tests.someLayer"], "Computed result derived from store");
    assert.equal(fluid.tests.rawStoreReceived.length, 1, "Compute function invoked exactly once");

    if (fluid.tests.rawStoreReceived.length > 0) {
        const received = fluid.tests.rawStoreReceived[0].store;
        assert.equal(received, fluid.tests.rawStore._value,
            "Store value delivered by identity - material from a raw signal is not cloned or expanded");
        assert.equal(received.layers["fluid.tests.someLayer"], fluid.tests.rawStoreEntry,
            "Nested raw cells inside the store's value are left as they are");
    } else {
        assert.ok(false, "Compute function was never invoked");
    }

    // Reactivity through the raw signal should be preserved
    fluid.tests.rawStore.set({layers: {}});
    fluid.cell.stabilize();
    assert.deepEqual(that.layerList, [], "Computation updates when the raw signal is set");

    that.destroy();
});

// Method arguments referenced positionally as {N} which are not supplied at the call site should resolve to undefined,
// as with ordinary JS semantics, rather than producing an unavailable value which poisons the entire argument list

fluid.tests.missingArgLog = [];

fluid.def("fluid.tests.missingMethodArgs", {
    $layers: "fluid.component",
    allocateColour: {
        $method: {
            func: (self, layerName, layerDef) => {
                fluid.tests.missingArgLog.push({self, layerName, layerDef});
                return layerName;
            },
            args: ["{self}", "{0}:layerName", "{1}:layerDef"]
        }
    }
});

QUnit.test("Missing method arguments resolve to undefined", function (assert) {
    fluid.tests.missingArgLog.length = 0;
    const that = fluid.tests.missingMethodArgs();
    fluid.cell.stabilize();

    let result;
    try {
        result = that.allocateColour("$live");
    } catch (e) {
        assert.ok(false, "Method invocation with missing trailing argument threw: " + e.message);
    }

    assert.equal(fluid.tests.missingArgLog.length, 1, "Method function invoked exactly once");
    if (fluid.tests.missingArgLog.length > 0) {
        const received = fluid.tests.missingArgLog[0];
        assert.ok(fluid.isComponent(received.self), "{self} resolved to the component");
        assert.equal(received.layerName, "$live", "Supplied argument {0} delivered");
        assert.strictEqual(received.layerDef, undefined, "Missing argument {1} delivered as undefined");
        assert.equal(result, "$live", "Method return value delivered to caller");
    } else {
        assert.ok(false, "Method function was never invoked");
    }

    // Both arguments missing - all positional references should resolve to undefined
    fluid.tests.missingArgLog.length = 0;
    try {
        that.allocateColour();
    } catch (e) {
        assert.ok(false, "Method invocation with no arguments threw: " + e.message);
    }
    if (fluid.tests.missingArgLog.length > 0) {
        const received = fluid.tests.missingArgLog[0];
        assert.strictEqual(received.layerName, undefined, "Missing argument {0} delivered as undefined");
        assert.strictEqual(received.layerDef, undefined, "Missing argument {1} delivered as undefined");
    } else {
        assert.ok(false, "Method function was never invoked with no arguments");
    }

    that.destroy();
});

// A method whose argument is pending defers its invocation until the argument is available, returning a promise for its
// result - and one whose argument has failed is not invoked

fluid.tests.deferredMethodLog = [];

fluid.def("fluid.tests.deferredMethod", {
    $layers: "fluid.component",
    // Pending until the test resolves it
    fetched: "$compute:fluid.tests.deferredMethod.fetch({self}.fetchKey)",
    fetchKey: 1,
    failing: "$compute:fluid.tests.deferredMethod.fail()",
    act: {
        $method: {
            func: (value, extra) => {
                fluid.tests.deferredMethodLog.push({value, extra, sources: fluid.cell.ambientSources});
                return "acted on " + value;
            },
            args: ["{self}.fetched", "{0}:extra"]
        }
    },
    actOnFailure: {
        $method: {
            func: value => fluid.tests.deferredMethodLog.push({value}),
            args: ["{self}.failing"]
        }
    }
});

fluid.tests.deferredMethod.resolvers = [];

fluid.tests.deferredMethod.fetch = key => new Promise(resolve => fluid.tests.deferredMethod.resolvers.push(() => resolve("value " + key)));

fluid.tests.deferredMethod.fail = () => Promise.reject(new Error("Could not fetch"));

// A free computation is run whilst its argument is unavailable, receiving it as it stands - e.g. to disable a control
// whilst what it acts on is pending, which a computation short-circuiting to an unavailable value cannot express, since
// an attribute bound to an unavailable value is removed

fluid.def("fluid.tests.freeCompute", {
    $layers: "fluid.component",
    loaded: "$compute:fluid.tests.freeCompute.load()",
    disabled: {
        $compute: {
            func: loaded => fluid.isUnavailable(loaded),
            args: ["{self}.loaded"],
            isFree: true
        }
    },
    bound: "$compute:fluid.tests.freeCompute.describe({self}.loaded)"
});

fluid.tests.freeCompute.resolvers = [];

fluid.tests.freeCompute.load = () => new Promise(resolve => fluid.tests.freeCompute.resolvers.push(() => resolve("loaded")));

fluid.tests.freeCompute.describe = loaded => "Value " + loaded;

QUnit.test("A free computation is run whilst its argument is unavailable", async function (assert) {
    fluid.tests.freeCompute.resolvers.length = 0;
    const that = fluid.tests.freeCompute();
    fluid.cell.stabilize();
    assert.equal(fluid.peekMember(that, "disabled"), true, "The free computation runs with the pending argument");
    assert.ok(fluid.isUnavailable(fluid.peekMember(that, "bound")), "A computation which is not free short-circuits");
    fluid.tests.freeCompute.resolvers.splice(0).forEach(resolve => resolve());
    await fluid.cell.settle();
    assert.equal(fluid.peekMember(that, "disabled"), false, "The free computation runs again once its argument is available");
    assert.equal(fluid.peekMember(that, "bound"), "Value loaded", "The computation which is not free runs once its argument is available");
    that.destroy();
});

QUnit.test("A proxy onto a frozen unavailable value reports its own properties as they are", function (assert) {
    // A cell not yet computed holds fluid.cell.initialUnavailable, which is frozen - a proxy onto it, as made for any
    // unavailable value read through a component, must report its read-only properties faithfully, as the language
    // requires, rather than as further unavailable values
    const proxy = fluid.unavailableProxy(fluid.cell.initialUnavailable);
    assert.equal(proxy.variety, "config", "The variety of the frozen value is reported as it is");
    assert.ok(fluid.isConfigUnavailable(proxy), "The proxy is classified by its variety");
    assert.ok(fluid.isUnavailable(proxy.value.name), "Any other path into it is unavailable");
});

fluid.def("fluid.tests.peekNested", {
    $layers: "fluid.component",
    owner: "Ada",
    record: {activity: "Trust", account: "{self}.owner", nested: {who: "{self}.owner"}}
});

QUnit.test("fluid.peekMember resolves the references within a member", function (assert) {
    const that = fluid.tests.peekNested();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.peekMember(that, "record"), {activity: "Trust", account: "Ada", nested: {who: "Ada"}},
        "A member holding references is read with their values, at any depth");
    assert.equal(JSON.stringify(fluid.peekMember(that, "record")), JSON.stringify({activity: "Trust", account: "Ada", nested: {who: "Ada"}}),
        "It is plain data, which serialises as it is");
    that.destroy();
});

// A value written into a component is stored as plain data - a proxy read from a component, whether written itself or
// held within fresh arrays and plain objects at any depth, is unwrapped, lest the component hold a view of a site rather
// than a value, which written beneath the site it fronts would refer to itself

fluid.def("fluid.tests.proxyWrites", {
    $layers: "fluid.component",
    store: {$reactiveRoot: {items: [{name: "first"}, {name: "second"}]}},
    copied: null,
    nested: null
});

QUnit.test("A proxy written into a component is unwrapped, at the top level and at any depth", function (assert) {
    const that = fluid.tests.proxyWrites();
    fluid.cell.stabilize();
    that.copied = that.store.items[0];
    that.nested = {outer: {list: [that.store.items[1], {plain: true}]}};
    fluid.cell.stabilize();
    const copied = fluid.unwrapProxy(that.copied);
    const nested = fluid.unwrapProxy(that.nested);
    assert.deepEqual(copied, {name: "first"}, "A proxy written itself is stored as the value it fronts");
    assert.strictEqual(fluid.unwrapProxy(copied), copied, "It is plain data, not a proxy");
    assert.deepEqual(nested, {outer: {list: [{name: "second"}, {plain: true}]}}, "A proxy held at depth is stored as the value it fronts");
    assert.strictEqual(fluid.unwrapProxy(nested.outer.list[0]), nested.outer.list[0], "It is plain data, not a proxy");
    // Written back beneath the site it fronts, which as a proxy would refer to itself
    that.store = {items: that.store.items.filter(item => item.name === "first")};
    fluid.cell.stabilize();
    assert.deepEqual(fluid.peekMember(that, "store"), {items: [{name: "first"}]}, "Material written back beneath its own site reads as plain data");
    that.destroy();
});

// The material of a layer's definition is mat-forming - proxied wherever it is read, and written as a reactive root is,
// by an immutable update of the member holding it - and the definition itself is frozen as it is defined, so that it is
// never altered - see a-scratch/reports/nested-writes-to-plain-material.md

fluid.def("fluid.tests.frozenMaterial", {
    $layers: "fluid.component",
    materials: {a: "x", b: "y"},
    list: [1, 2],
    joined: {
        $compute: {
            func: materials => materials.a + "/" + materials.b,
            args: ["{self}.materials"]
        }
    },
    listLength: {
        $compute: {
            func: list => list.length,
            args: ["{self}.list"]
        }
    }
});

QUnit.test("A write within the material of a layer's definition is applied to the component, leaving the definition unaltered", function (assert) {
    const that = fluid.tests.frozenMaterial();
    fluid.cell.stabilize();
    that.materials.a = "NEW";
    that.list.push(3);
    fluid.cell.stabilize();
    assert.equal(fluid.peekMember(that, "joined"), "NEW/y", "A write within plain material is applied, and notifies what reads it");
    assert.equal(fluid.peekMember(that, "listLength"), 3, "A mutating method of a plain array is applied, and notifies what reads it");
    assert.deepEqual(fluid.def("fluid.tests.frozenMaterial").materials, {a: "x", b: "y"}, "The definition is unaltered");
    assert.ok(Object.isFrozen(fluid.def("fluid.tests.frozenMaterial").materials), "The definition is frozen");
    const other = fluid.tests.frozenMaterial();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.peekMember(other, "materials"), {a: "x", b: "y"}, "Another instance starts from the definition");
    other.destroy();
    that.destroy();
});

// Array material is proxied as an array - the proxy passes Array.isArray, and is spread by Array.prototype.flat, as
// fluid.definedLayers spreads the candidates it is given

fluid.def("fluid.tests.arrayMaterial", {
    $layers: "fluid.component",
    candidates: ["fluid.tests.arrayMaterial.absent", "fluid.component"],
    chosen: "$compute:fluid.firstDefinedLayer({self}.candidates)",
    state: {$reactiveRoot: {list: [1, 2]}}
});

QUnit.test("Array material read through a proxy is an array", function (assert) {
    const that = fluid.tests.arrayMaterial();
    fluid.cell.stabilize();
    assert.ok(fluid.unwrapProxy(that.candidates) !== that.candidates, "Plain array material is read as a proxy");
    assert.ok(Array.isArray(that.candidates), "It passes Array.isArray");
    assert.ok(Array.isArray(that.state.list), "As does an array within a reactive root");
    assert.deepEqual([that.candidates].flat(), ["fluid.tests.arrayMaterial.absent", "fluid.component"], "It is spread by flat");
    assert.deepEqual(fluid.peekMember(that, "chosen"), ["fluid.component"], "A computation given it spreads it so");
    that.destroy();
});

// A member holding definition material stays mat-forming once written whole - its merged material is then the cell of the
// live layer holding what was written, yet a write within it is still applied to the component

QUnit.test("A member of definition material written whole is still written within", function (assert) {
    const that = fluid.tests.frozenMaterial();
    fluid.cell.stabilize();
    that.materials = {a: "p", b: "q"};
    fluid.cell.stabilize();
    assert.equal(fluid.peekMember(that, "joined"), "p/q", "The member written whole");
    that.materials.a = "r";
    fluid.cell.stabilize();
    assert.ok(fluid.unwrapProxy(that.materials) !== that.materials, "It is still read through a proxy");
    assert.equal(fluid.peekMember(that, "joined"), "r/q", "A write within it is applied, and notifies what reads it");
    that.destroy();
});

// A key absent from material merged from several layers reads as undefined, as one absent from any plain object would

fluid.def("fluid.tests.mergedStanzas", {
    $layers: "fluid.component",
    stanzas: {intro: {order: 10, text: "base"}, docs: {order: 20, documentation: true}}
});

fluid.def("fluid.tests.mergedStanzasDerived", {
    $layers: "fluid.tests.mergedStanzas",
    stanzas: {intro: {text: "derived"}}
});

QUnit.test("A key absent from material merged from several layers reads as undefined", function (assert) {
    const that = fluid.tests.mergedStanzasDerived();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(that.stanzas).intro, {order: 10, text: "derived"}, "The material merged");
    assert.strictEqual(that.stanzas.intro.documentation, undefined, "An absent key reads as undefined, not as unavailable");
    that.destroy();
});

// Frozen material read through a proxy is reported faithfully - a proxy onto it, whose target is a signal holding a
// configurable property of the same name, e.g. `name`, must not report the material's own as non-configurable

fluid.def("fluid.tests.frozenNamed", {
    $layers: "fluid.component",
    store: {$reactiveRoot: {items: [{name: "first"}]}},
    copied: null
});

QUnit.test("Frozen material whose keys a signal also holds is read through a proxy", function (assert) {
    const that = fluid.tests.frozenNamed();
    fluid.cell.stabilize();
    assert.deepEqual(Object.entries(that.store.items[0]), [["name", "first"]], "Its properties are enumerated through the proxy");
    that.copied = that.store.items[0];
    fluid.cell.stabilize();
    assert.deepEqual(fluid.peekMember(that, "copied"), {name: "first"}, "It is copied into another member");
    that.destroy();
});

// A method's argument which is a path into one of its invocation's own arguments, e.g. {0}.detail.tag, is resolved afresh
// for each invocation - a reference into a local context is never cached, lest every invocation be given the value of
// the first. A value so delivered which looks like configuration, e.g. a reference, is delivered as it is

fluid.def("fluid.tests.pathIntoArgument", {
    $layers: "fluid.component",
    record: {
        $method: {
            func: (tag, text) => fluid.tests.pathIntoArgument.seen.push([tag, text]),
            args: ["{0}.detail.tag", "{0}.detail.text"]
        }
    }
});

fluid.tests.pathIntoArgument.seen = [];

QUnit.test("A path into a method's argument is resolved afresh for each invocation", function (assert) {
    const seen = fluid.tests.pathIntoArgument.seen;
    seen.length = 0;
    const that = fluid.tests.pathIntoArgument();
    fluid.cell.stabilize();
    const tags = ["right", "sfc:sw.profilePage", "$compute:fluid.identity(1)", "{self}.record"];
    tags.forEach((tag, i) => that.record({detail: {tag, text: "text " + i}}));
    assert.deepEqual(seen, tags.map((tag, i) => [tag, "text " + i]), "Each invocation receives its own argument's values, delivered as they are");
    that.destroy();
});

// Invocations of a method deferred whilst its arguments are pending act in turn, each on the world as the one before
// left it - two clicks on a toggle whilst what it toggles is loading turn it on and then off, rather than both acting
// on the value first loaded

fluid.def("fluid.tests.deferredToggle", {
    $layers: "fluid.component",
    source: 0,
    log: [],
    // Pending until the test resolves it, whenever source changes - as a value written to and fetched again from a store
    on: "$compute:fluid.tests.deferredToggle.fetch({self}.source)",
    toggle: "$method:fluid.tests.deferredToggle.toggle({self}, {self}.on)"
});

fluid.tests.deferredToggle.resolvers = [];

fluid.tests.deferredToggle.fetch = source => new Promise(resolve => fluid.tests.deferredToggle.resolvers.push(() => resolve(source % 2 === 1)));

fluid.tests.deferredToggle.toggle = (self, on) => {
    self.log = [...self.log, on];
    self.source = on ? 0 : 1;
};

/**
 * Resolve every value pending for fluid.tests.deferredToggle, and let what awaits them run
 */
fluid.tests.deferredToggle.resolveAll = async function () {
    fluid.tests.deferredToggle.resolvers.splice(0).forEach(resolve => resolve());
    await new Promise(resolve => setTimeout(resolve, 0));
    fluid.cell.stabilize();
};

QUnit.test("Invocations of a method deferred whilst its arguments are pending act in turn", async function (assert) {
    fluid.tests.deferredToggle.resolvers.length = 0;
    const that = fluid.tests.deferredToggle();
    fluid.cell.stabilize();
    const first = that.toggle();
    const second = that.toggle();
    assert.ok(fluid.isPromise(first) && fluid.isPromise(second), "Both invocations are deferred whilst the value is pending");
    assert.deepEqual(fluid.peekMember(that, "log"), [], "Neither has acted");
    await fluid.tests.deferredToggle.resolveAll();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(fluid.peekMember(that, "log"), [false], "The first acts on the value first loaded, turning it on");
    assert.ok(fluid.isUnavailable(fluid.peekMember(that, "on")), "The value is fetched afresh, and pending again");
    await fluid.tests.deferredToggle.resolveAll();
    await second;
    assert.deepEqual(fluid.peekMember(that, "log"), [false, true], "The second acts on the value the first left, turning it off");
    // Read, so that the value is fetched afresh - nothing else here depends on it
    assert.ok(fluid.isUnavailable(fluid.peekMember(that, "on")), "The value is fetched afresh once more");
    await fluid.tests.deferredToggle.resolveAll();
    assert.equal(fluid.peekMember(that, "on"), false, "The value is left off");
    assert.equal(that.toggle(), undefined, "Once none are deferred and the value is available, an invocation acts at once");
    assert.deepEqual(fluid.peekMember(that, "log"), [false, true, false], "It acts on the current value");
    await fluid.tests.deferredToggle.resolveAll();
    that.destroy();
});

// The async iterator of a computation is returned once it is superseded by a later run of the computation, or its cell
// is abandoned by its component being destroyed, rather than running on

fluid.tests.streamingMember = {running: 0, started: 0};

fluid.def("fluid.tests.streaming", {
    $layers: "fluid.component",
    stream: "$compute:fluid.tests.streaming.stream({self}.label)",
    label: "first"
});

/**
 * A stream which delivers one value and then waits for changes indefinitely, as a query does. It is written as an
 * iterator rather than an async generator, since a generator awaiting cannot be returned until it next yields
 * @param {String} label - A label for the values it delivers
 * @return {AsyncIterator<String>} The stream
 */
fluid.tests.streaming.stream = function (label) {
    const record = fluid.tests.streamingMember;
    record.running++;
    record.started++;
    let delivered = false;
    let returned = false;
    let wake = null;
    return {
        [Symbol.asyncIterator]() {
            return this;
        },
        next() {
            let togo;
            if (returned) {
                togo = Promise.resolve({done: true, value: undefined});
            } else if (!delivered) {
                delivered = true;
                togo = Promise.resolve({done: false, value: label + " 1"});
            } else {
                togo = new Promise(resolve => wake = resolve);
            }
            return togo;
        },
        return() {
            if (!returned) {
                returned = true;
                record.running--;
                if (wake) {
                    wake({done: true, value: undefined});
                }
            }
            return Promise.resolve({done: true, value: undefined});
        }
    };
};

QUnit.test("The iterator of a superseded or abandoned asynchronous computation is returned", async function (assert) {
    const record = fluid.tests.streamingMember;
    record.running = 0;
    record.started = 0;
    const that = fluid.tests.streaming();
    fluid.cell.stabilize();
    assert.equal(await fluid.contextRefToPromise("{self}.stream", that), "first 1", "The stream delivers its first value");
    assert.equal(record.running, 1, "One iterator is running");
    // The first write to label both turns the component over and changes the computation's argument
    that.label = "second";
    fluid.cell.stabilize();
    assert.equal(await fluid.contextRefToPromise("{self}.stream", that), "second 1", "The stream delivers the first value of its new run");
    assert.equal(record.started, 2, "A fresh iterator was started");
    assert.equal(record.running, 1, "The superseded iterator was returned");
    that.label = "third";
    fluid.cell.stabilize();
    assert.equal(await fluid.contextRefToPromise("{self}.stream", that), "third 1", "The stream delivers the first value of a later run");
    assert.equal(record.running, 1, "The iterator superseded by a later run was returned");
    that.destroy();
    // Destruction completes as the graph is next stabilised
    fluid.cell.stabilize();
    assert.equal(record.running, 0, "The iterator of a destroyed component's computation was returned");
});

QUnit.test("A method whose argument is pending is invoked once it is available", async function (assert) {
    fluid.tests.deferredMethodLog.length = 0;
    fluid.tests.deferredMethod.resolvers.length = 0;
    const that = fluid.tests.deferredMethod();
    fluid.cell.stabilize();
    const result = fluid.cell.withAmbientSource("dom", () => that.act("first"))();
    assert.ok(fluid.isPromise(result), "Invoked whilst its argument is pending, the method returns a promise");
    assert.equal(fluid.tests.deferredMethodLog.length, 0, "The method's function is not invoked whilst its argument is pending");
    fluid.tests.deferredMethod.resolvers.splice(0).forEach(resolve => resolve());
    assert.equal(await result, "acted on value 1", "The promise resolves with the function's result");
    assert.equal(fluid.tests.deferredMethodLog.length, 1, "The function is invoked once its argument is available");
    const invocation = fluid.tests.deferredMethodLog[0];
    assert.equal(invocation.value, "value 1", "The function receives the argument's value");
    assert.equal(invocation.extra, "first", "The function receives the arguments supplied by the caller");
    assert.ok(invocation.sources?.includes("dom"), "The deferred invocation carries the sources of the update requesting it");
    assert.equal(that.act("second"), "acted on value 1", "Invoked whilst its argument is available, the method is invoked at once");

    fluid.tests.deferredMethodLog.length = 0;
    const failed = that.actOnFailure();
    await new Promise(resolve => setTimeout(resolve, 0));
    const failedNow = that.actOnFailure();
    assert.ok(fluid.isUnavailable(failedNow), "Invoked whilst its argument has failed, the method returns an unavailable value");
    assert.equal(fluid.tests.deferredMethodLog.length, 0, "The function is not invoked with a failed argument");
    // The first invocation found the argument pending, and was deferred - its promise resolves with the failure, rather
    // than rejecting, which would go unhandled by a caller discarding it, e.g. a DOM event handler
    assert.ok(fluid.isPromise(failed), "Invoked whilst its argument was pending, the method returned a promise");
    assert.ok(fluid.isUnavailable(await failed), "Once the argument fails, the promise resolves with the unavailable value");
    assert.equal(fluid.tests.deferredMethodLog.length, 0, "The function was never invoked with a failed argument");
    that.destroy();
});

// Method arguments resolving to structures should be returned unchanged

fluid.tests.structuredArgLog = [];

fluid.def("fluid.tests.structuredMethodArgs", {
    $layers: "fluid.component",
    allocateColour: {
        $method: {
            func: (self, layerName, layerDef) => {
                fluid.tests.structuredArgLog.push({self, layerName, layerDef});
                return layerName;
            },
            args: ["{self}", "{0}:layerName", "{1}:layerDef"]
        }
    }
});

QUnit.test("Structured method argument containing unavailable value is delivered unchanged", function (assert) {
    fluid.tests.structuredArgLog.length = 0;
    const that = fluid.tests.structuredMethodArgs();
    fluid.cell.stabilize();

    const layerDef = {
        $layers: "fluid.component",
        colour: fluid.unavailable("Colour not yet allocated", "config")
    };

    let result;
    try {
        result = that.allocateColour("$live", layerDef);
    } catch (e) {
        assert.ok(false, "Method invocation with structured argument threw: " + e.message);
    }

    assert.equal(fluid.tests.structuredArgLog.length, 1, "Method function invoked exactly once");
    if (fluid.tests.structuredArgLog.length > 0) {
        const received = fluid.tests.structuredArgLog[0];
        assert.equal(received.layerName, "$live", "Supplied argument {0} delivered");
        assert.notOk(fluid.isUnavailable(received.layerDef), "Structured argument {1} not collapsed into an unavailable value");
        assert.strictEqual(received.layerDef, layerDef, "Structured argument {1} delivered by identity, unchanged");
        assert.ok(fluid.isUnavailable(received.layerDef?.colour), "Unavailable member of structured argument preserved");
        assert.equal(result, "$live", "Method return value delivered to caller");
    } else {
        assert.ok(false, "Method function was never invoked");
    }

    that.destroy();
});

QUnit.test("Layer definition released from its gate whilst being read by an instantiating component", async assert => {
    const loading = fluid.cell(fluid.unavailable("Loading fluid.tests.gated", "pending"), {name: "loading"});
    // A loader which is an effect, pending whilst its source is - pulling an effect ends its fit
    const loader = fluid.cell.effect(() => true, [loading], {name: "loader for fluid.tests.gated"});
    // As fluid.ensureImportsLoaded does, the layer's record holds the pending loader until its definition arrives
    fluid.writeLayer("fluid.tests.gated", loader);
    const that = fluid.initFreeComponent("fluid.tests.gated", {});
    fluid.cell.stabilize();

    const effectLog = [];
    // As the SFC's script does - the definition arrives whilst injection is still pending, and so is gated on it
    fluid.writeLayer("fluid.tests.gated", {
        $layers: ["fluid.component"],
        value: 42,
        logEffect: {
            $effect: {
                func: value => effectLog.push(value),
                args: "{self}.value"
            }
        }
    });
    assert.ok(fluid.gatedLayers.has("fluid.tests.gated"), "Definition gated on pending injection");
    fluid.cell.stabilize();

    // On completion the component re-reads its layer, whose record still holds the injection signal - pulling it to
    // test its availability ends its fit, which runs the gate effect and writes the definition mid-read
    loading.set(true);
    await fluid.cell.settle();
    assert.notOk(fluid.gatedLayers.has("fluid.tests.gated"), "Gate released");
    assert.deepEqual(effectLog, [42], "Component's effects allocated");
    assert.equal(that.value, 42, "Component instantiated from released definition");
    that.destroy();
});

fluid.def("fluid.tests.parentBase", {
    $layers: "fluid.component",
    value: 1,
    child: {
        $component: {
            $layers: "fluid.component",
            parentValue: "{$parent}.value"
        }
    }
});

// Contributes to the child's record, so that it is merged afresh from two layers whenever the parent turns over
fluid.def("fluid.tests.parentExtra", {
    child: {
        $component: {
            extra: true
        }
    }
});

QUnit.test("{$parent} reference and subcomponent merged from several layers survives turnover - FLUID-7019", function (assert) {
    const that = fluid.tests.parentBase({$layers: "fluid.tests.parentExtra"});
    fluid.cell.stabilize();
    const childShadow = that.child[fluid.metadataSymbol];
    assert.equal(that.child.parentValue, 1, "Child resolves member of its parent via {$parent}");
    assert.equal(that.child.extra, true, "Child record merged from both layers");

    // Cause the parent to turn over by replacing its definition
    const oldDef = fluid.def("fluid.tests.parentBase");
    fluid.def("fluid.tests.parentBase", {...oldDef, value: 2});
    fluid.cell.stabilize();
    assert.equal(that.child.parentValue, 2, "Child observes updated parent value");
    assert.equal(that.child[fluid.metadataSymbol], childShadow, "Child component preserved across parent turnover");
    assert.notOk(fluid.isDestroyed(that.child), "Child component not destroyed");
    fluid.def("fluid.tests.parentBase", oldDef);
    that.destroy();
});

// FLUID-5614 "double deep trees": a subcomponent record contributed along two paths through the layer hierarchy
fluid.def("fluid.tests.deepC", {
    $layers: "fluid.component",
    fromC: "C",
    overridden: "C"
});

fluid.def("fluid.tests.deepD", {
    $layers: "fluid.component",
    fromD: "D",
    overridden: "D"
});

fluid.def("fluid.tests.deepA", {
    $layers: "fluid.component",
    value: 0,
    sub: {
        $component: {
            $layers: "fluid.tests.deepC",
            fromA: "A",
            shared: "A"
        }
    }
});

fluid.def("fluid.tests.deepB", {
    $layers: "fluid.tests.deepA",
    sub: {
        $component: {
            $layers: "fluid.tests.deepD",
            fromB: "B",
            shared: "B"
        }
    }
});

QUnit.test("Subcomponent records contributed along two paths accumulate - FLUID-5614, FLUID-7019", function (assert) {
    const that = fluid.tests.deepB({
        sub: {
            $component: {
                fromUser: "user"
            }
        }
    });
    fluid.cell.stabilize();
    const sub = that.sub;
    assert.ok(fluid.hasLayer(sub, "fluid.tests.deepC"), "Layer contributed by base layer's record retained");
    assert.ok(fluid.hasLayer(sub, "fluid.tests.deepD"), "Layer contributed by derived layer's record retained");
    assert.deepEqual([sub.fromA, sub.fromB, sub.fromC, sub.fromD, sub.fromUser], ["A", "B", "C", "D", "user"],
        "Members of every contribution and of all contributed layers present");
    assert.equal(sub.shared, "B", "Member contributed by derived layer's record overrides that of base layer's");
    assert.equal(sub.overridden, "D", "Later contributed layer overrides earlier one");

    const instanceId = sub.instanceId;
    that.value = 1;
    fluid.cell.stabilize();
    assert.equal(that.sub.instanceId, instanceId, "Subcomponent not turned over when its parent turns over with unchanged contributions");
    that.destroy();
});

fluid.def("fluid.tests.mixedRecord", {
    $layers: "fluid.component",
    sub: {
        $component: {
            $layers: "fluid.component"
        }
    }
});

QUnit.test("Plain value merged with a subcomponent record is reported - FLUID-7019", function (assert) {
    const that = fluid.tests.mixedRecord({sub: {value: 1}});
    assert.ok(fluid.isUnavailable(that), "Component holding malformed subcomponent record is unavailable");
    const message = fluid.deSignal(that[fluid.proxySymbol].shadow.flatMerged).message;
    assert.ok(message.includes("at path sub from user"), "Error identifies the path and source of the malformed value");
    assert.ok(message.includes("{$component: ...}"), "Error explains how the record should be written");
});

// Injected component references - FLUID-7020

fluid.def("fluid.tests.injection.innerType", {
    $layers: "fluid.component",
    value: "inner"
});

fluid.def("fluid.tests.injection.otherType", {
    $layers: "fluid.component",
    value: "other"
});

fluid.def("fluid.tests.injection.holder", {
    $layers: "fluid.component",
    original: {
        $component: {
            $layers: "fluid.component",
            inner: {
                $component: {
                    $layers: "fluid.tests.injection.innerType"
                }
            }
        }
    },
    other: {
        $component: {
            $layers: "fluid.tests.injection.otherType"
        }
    },
    injected: "{original}.inner",
    reader: {
        $component: {
            $layers: "fluid.component",
            byMember: "{injected}.value",
            byNickName: "{innerType}.value",
            byLayerName: "{fluid.tests.injection.innerType}.value",
            byOriginalName: "{inner}.value"
        }
    },
    // References which do not designate a component at a location in the tree are not injected
    plainValue: "{original}.inner.value",
    selfRef: "{self}"
});

QUnit.test("Injected component reference - FLUID-7020", function (assert) {
    const that = fluid.tests.injection.holder();
    fluid.cell.stabilize();
    const shadow = that[fluid.metadataSymbol];
    const innerShadow = that.original.inner[fluid.metadataSymbol];
    const injectedPath = fluid.composeSegment(shadow.path, "injected");

    assert.equal(that.injected, that.original.inner, "Injected member is the same component as the original");
    assert.equal(that.injected.value, "inner", "Injected component's members are readable through its injected site");
    assert.equal(innerShadow.path, fluid.composeSegments([shadow.path, "original", "inner"]), "Injected component retains its original path");
    assert.equal(shadow.childComponents.injected, innerShadow, "Injected component is recorded as a child of its new parent");
    assert.equal(fluid.globalInstantiator.pathToComponent[injectedPath], innerShadow, "Injected component is recorded at its injected path");
    assert.ok(innerShadow.injectedPaths[injectedPath], "Injected path is recorded on the injected component");

    assert.equal(that.reader.byMember, "inner", "Injected component resolves by its injected member name");
    assert.equal(that.reader.byNickName, "inner", "Injected component resolves by its layer's nickname");
    assert.equal(that.reader.byLayerName, "inner", "Injected component resolves by its layer name");
    assert.unavailableRead(() => that.reader.byOriginalName, "Injected component does not resolve by its member name at its original site");
    assert.equal(that.plainValue, "inner", "Reference to a plain value resolves to that value");
    ["plainValue", "selfRef"].forEach(member => {
        assert.undefined(shadow.childComponents[member], `Reference at member ${member} not designating an injectable component is not injected`);
    });

    that.original.inner.destroy();
    fluid.cell.stabilize();
    assert.ok(fluid.isDestroyedShadow(innerShadow), "Original component destroyed");
    assert.unavailableRead(() => that.injected, "Injected member is unavailable once its component is destroyed");
    assert.undefined(shadow.childComponents.injected, "Injected component is no longer recorded as a child of its new parent");
    assert.undefined(fluid.globalInstantiator.pathToComponent[injectedPath], "Injected component is no longer recorded at its injected path");
    assert.unavailableRead(() => that.reader.byMember, "Injected member name no longer resolves");
    assert.unavailableRead(() => that.reader.byNickName, "Injected component's layer nickname no longer resolves");
    that.destroy();
});

QUnit.test("Injected component reference withdrawn when its record changes - FLUID-7020", function (assert) {
    const that = fluid.tests.injection.holder();
    fluid.cell.stabilize();
    const shadow = that[fluid.metadataSymbol];
    const innerShadow = that.original.inner[fluid.metadataSymbol];
    const otherShadow = that.other[fluid.metadataSymbol];
    const injectedPath = fluid.composeSegment(shadow.path, "injected");
    assert.equal(that.reader.byNickName, "inner", "Injected component initially resolves by its layer's nickname");

    const oldDef = fluid.def("fluid.tests.injection.holder");
    fluid.def("fluid.tests.injection.holder", {...oldDef, injected: "{other}"});
    fluid.cell.stabilize();
    assert.equal(that.injected, that.other, "Freshly referenced component is injected");
    assert.equal(that.reader.byMember, "other", "Injected member name resolves to freshly injected component");
    assert.unavailableRead(() => that.reader.byNickName, "Formerly injected component's layer nickname no longer resolves");
    assert.equal(fluid.globalInstantiator.pathToComponent[injectedPath], otherShadow, "Freshly injected component recorded at the injected path");
    assert.notOk(innerShadow.injectedPaths[injectedPath], "Formerly injected component no longer records the injected path");
    assert.notOk(fluid.isDestroyed(that.original.inner), "Formerly injected component is not destroyed");

    fluid.def("fluid.tests.injection.holder", oldDef);
    that.destroy();
});

fluid.def("fluid.tests.injection.freeHolder", {
    $layers: "fluid.component"
});

QUnit.test("Destroying a component holding an injected component leaves it intact - FLUID-7020", function (assert) {
    const target = fluid.tests.injection.innerType();
    const targetShadow = target[fluid.metadataSymbol];
    const that = fluid.tests.injection.freeHolder({
        injected: `{/${targetShadow.path}}`
    });
    fluid.cell.stabilize();
    const injectedPath = fluid.composeSegment(that[fluid.metadataSymbol].path, "injected");
    assert.equal(that.injected, target, "Free component injected through global reference");
    assert.ok(targetShadow.injectedPaths[injectedPath], "Injected path is recorded on the injected component");

    that.destroy();
    fluid.cell.stabilize();
    assert.ok(fluid.isDestroyed(that), "Component holding injected component is destroyed");
    assert.notOk(fluid.isDestroyed(target), "Injected component is not destroyed");
    assert.equal(target.value, "inner", "Injected component is still readable");
    assert.notOk(targetShadow.injectedPaths[injectedPath], "Injected path is no longer recorded on the injected component");
    assert.undefined(fluid.globalInstantiator.pathToComponent[injectedPath], "Injected component is no longer recorded at its injected path");
    target.destroy();
});

QUnit.test("Destroying a component lensed from a data item deletes the item - FLUID-7020", function (assert) {
    const that = fluid.tests.editorHolder();
    that.names.push("alpha");
    that.names.push("beta");
    that.names.push("gamma");
    fluid.cell.stabilize();
    const query = fluid.liveQueryILSelector(that, "fluid.tests.editor");
    assert.deepEqual(fluid.tests.queryEditorNames(query), ["alpha", "beta", "gamma"], "Three editors lensed from data");

    const [, beta] = query.get();
    beta.destroy();
    assert.deepEqual([...that.names], ["alpha", "gamma"], "Destroying lensed component deletes its data item from the source");
    assert.deepEqual(fluid.tests.queryEditorNames(query), ["alpha", "gamma"], "Component list follows the deletion");
    assert.notOk(fluid.isDestroyed(that), "Holder of the source data is not destroyed");
    that.destroy();
});

fluid.def("fluid.tests.injection.overridden", {
    $layers: "fluid.component",
    sub: {
        $component: {
            $layers: "fluid.tests.injection.innerType",
            value: "own"
        }
    }
});

QUnit.test("Reference overrides weaker subcomponent record and is injected - FLUID-7020", function (assert) {
    const target = fluid.tests.injection.otherType();
    const targetShadow = target[fluid.metadataSymbol];
    const that = fluid.tests.injection.overridden({
        sub: `{/${targetShadow.path}}`
    });
    fluid.cell.stabilize();
    const shadow = that[fluid.metadataSymbol];
    assert.equal(that.sub, target, "Reference overrides weaker subcomponent record");
    assert.equal(that.sub.value, "other", "Injected component's own value is visible");
    assert.notOk(Object.values(fluid.globalInstantiator.pathToComponent).some(oneShadow => oneShadow.path === fluid.composeSegment(shadow.path, "sub")),
        "No component was created for the overridden subcomponent record");
    that.destroy();
    target.destroy();
});

QUnit.test("Subcomponent record holding a String is reported - FLUID-7020", function (assert) {
    const that = fluid.tests.injection.freeHolder({sub: {$component: "{self}"}});
    assert.ok(fluid.isUnavailable(that), "Component holding a String subcomponent record is unavailable");
    const message = fluid.deSignal(that[fluid.proxySymbol].shadow.flatMerged).message;
    assert.ok(message.includes("\"{context}.path\""), "Error explains that a reference should be written directly");
});

fluid.def("fluid.tests.injection.flattenedArgument", {
    $layers: "fluid.component",
    original: {
        $component: {
            $layers: "fluid.component",
            inner: {
                $component: {
                    $layers: "fluid.tests.injection.innerType"
                }
            }
        }
    },
    innerValue: {
        $compute: {
            func: inner => fluid.isComponent(inner) ? inner.value : "not a component",
            args: "{original}.inner"
        }
    }
});

QUnit.test("Reference to a component member is flattened as a component argument - FLUID-7020", function (assert) {
    const that = fluid.tests.injection.flattenedArgument();
    fluid.cell.stabilize();
    assert.equal(that.innerValue, "inner", "Argument designating a subcomponent through a path arrives as the component");
    that.destroy();
});

fluid.def("fluid.tests.injection.vizLoader", {
    $layers: "fluid.component",
    value: "loader",
    // A nearer component of the same name as the one injected below, which the injection hides
    filterRoot: {
        $component: {
            $layers: "fluid.tests.injection.otherType"
        }
    },
    panel: {
        $component: {
            $layers: "fluid.component",
            outerReader: {
                $component: {
                    $layers: "fluid.component",
                    root: "{filterRoot}.value"
                }
            },
            filter: {
                $component: {
                    $layers: "fluid.component",
                    // Injection of a grandparent under a different name - an Infusion 4 idiom
                    filterRoot: "{vizLoader}",
                    reader: {
                        $component: {
                            $layers: "fluid.component",
                            root: "{filterRoot}.value",
                            loader: "{vizLoader}.value"
                        }
                    }
                }
            }
        }
    }
});

QUnit.test("Injection of an ancestor component - FLUID-7020", function (assert) {
    const that = fluid.tests.injection.vizLoader();
    fluid.cell.stabilize();
    const shadow = that[fluid.metadataSymbol];
    const filter = that.panel.filter;
    const filterShadow = filter[fluid.metadataSymbol];
    const injectedPath = fluid.composeSegment(filterShadow.path, "filterRoot");

    assert.equal(filter.filterRoot, that, "Grandparent is injected under a different name");
    assert.equal(filterShadow.childComponents.filterRoot, shadow, "Grandparent is recorded as a child of the injecting component");
    assert.equal(fluid.globalInstantiator.pathToComponent[injectedPath], shadow, "Grandparent is recorded at its injected path");
    assert.equal(filter.reader.root, "loader", "Injected name hides the more distant component of the same name");
    assert.equal(filter.reader.loader, "loader", "Grandparent still resolves by its own name");
    assert.equal(that.panel.outerReader.root, "other", "Outside the injecting component the name resolves as before");
    assert.equal(that.filterRoot.value, "other", "Grandparent's own subcomponent of the same name is undisturbed");

    let visited = 0;
    fluid.visitComponentChildren(shadow, () => ++visited, {visited: {}});
    assert.equal(visited, 6, "Visiting the tree is not trapped by the cyclic injection");

    filter.destroy();
    fluid.cell.stabilize();
    assert.notOk(fluid.isDestroyed(that), "Destroying the injecting component leaves the injected grandparent intact");
    assert.undefined(fluid.globalInstantiator.pathToComponent[injectedPath], "Injected path is withdrawn");
    assert.undefined(shadow.injectedPaths[injectedPath], "Injected path is withdrawn from the grandparent");
    assert.equal(that.panel.outerReader.root, "other", "Name resolves as before");
    that.destroy();

    const that2 = fluid.tests.injection.vizLoader();
    fluid.cell.stabilize();
    const shadow2 = that2[fluid.metadataSymbol];
    const filterShadow2 = that2.panel.filter[fluid.metadataSymbol];
    assert.equal(that2.panel.filter.filterRoot, that2, "Grandparent is injected in a fresh tree");
    that2.destroy();
    fluid.cell.stabilize();
    assert.ok(fluid.isDestroyedShadow(shadow2), "Grandparent is destroyed whilst injected into its grandchild");
    assert.ok(fluid.isDestroyedShadow(filterShadow2), "Grandchild injecting it is destroyed with it");
});

// $bindable streaming a signal - FLUID-7021

fluid.tests.bindableSource = fluid.cell(1, {name: "fluid.tests.bindableSource"});
fluid.tests.bindableLog = [];

fluid.def("fluid.tests.bindableStream", {
    $layers: "fluid.component",
    bound: {
        $bindable: {
            bind: {
                func: () => {
                    fluid.tests.bindableLog.push("bind");
                    return fluid.tests.bindableSource;
                }
            },
            unbind: {
                func: boundValue => fluid.tests.bindableLog.push("unbind " + fluid.isSignal(boundValue)),
                args: ["{boundValue}"]
            }
        }
    },
    doubled: "$compute:fluid.tests.double({self}.bound)"
});

fluid.tests.double = value => value * 2;

QUnit.test("$bindable binding a signal streams its updates to readers - FLUID-7021", function (assert) {
    fluid.tests.bindableLog.length = 0;
    const that = fluid.tests.bindableStream();
    fluid.cell.stabilize();
    assert.equal(that.bound, 1, "Reader of the bindable sees through the bound signal to its value");
    assert.equal(that.doubled, 2, "Computation over the bindable sees the bound signal's value");
    fluid.tests.bindableSource.set(2);
    fluid.cell.stabilize();
    assert.equal(that.bound, 2, "Update to the bound signal is seen by reader");
    assert.equal(that.doubled, 4, "Update to the bound signal reaches computation over the bindable");
    assert.deepEqual(fluid.tests.bindableLog, ["bind"], "Bound signal's updates do not cause rebinding");
    that.destroy();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.tests.bindableLog, ["bind", "unbind true"], "Bound signal itself is supplied to unbind on destruction");
});

// An unread $bindable whose arguments settle asynchronously - FLUID-7036

fluid.tests.asyncBindable = {
    container: fluid.cell(fluid.unavailable({message: "No container yet", variety: "I/O"}), {name: "fluid.tests.asyncBindable.container"}),
    data: fluid.cell(1, {name: "fluid.tests.asyncBindable.data"}),
    log: []
};

fluid.tests.asyncBindable.getContainer = () => fluid.tests.asyncBindable.container.get();
fluid.tests.asyncBindable.getData = () => fluid.tests.asyncBindable.data.get();
fluid.tests.asyncBindable.make = container => ({container});
fluid.tests.asyncBindable.later = value => fluid.returnAsync(value);
fluid.tests.asyncBindable.bind = (map, data) => {
    fluid.tests.asyncBindable.log.push("bind " + data);
    return {data};
};
fluid.tests.asyncBindable.unbind = bound => fluid.tests.asyncBindable.log.push("unbind " + bound.data);

// Its map, like hortis.libreMap's, is ready only once a composite effect's asynchronous stages have run
fluid.def("fluid.tests.asyncBindable.map", {
    $layers: "fluid.component",
    container: "$compute:fluid.tests.asyncBindable.getContainer()",
    map: {
        $bindable: {
            bind: "fluid.tests.asyncBindable.make({self}.container)",
            onceOnly: true
        }
    },
    readyMap: {
        $effect: [{
            namespace: "load",
            func: "fluid.tests.asyncBindable.later",
            args: "{self}.map"
        }, {
            namespace: "applyStyle",
            priority: "after:load",
            func: "fluid.tests.asyncBindable.later",
            args: ["{$payload}"]
        }]
    }
});

fluid.def("fluid.tests.asyncBindable.page", {
    $layers: "fluid.component",
    data: "$compute:fluid.tests.asyncBindable.getData()",
    map: {
        $component: {
            $layers: "fluid.tests.asyncBindable.map"
        }
    },
    // Read by nothing
    hover: {
        $bindable: {
            bind: "fluid.tests.asyncBindable.bind({self}.map.readyMap, {self}.data)",
            unbind: "fluid.tests.asyncBindable.unbind({boundValue})"
        }
    }
});

QUnit.test("Unread $bindable binds once its arguments settle asynchronously - FLUID-7036", async function (assert) {
    const log = fluid.tests.asyncBindable.log;
    log.length = 0;
    const that = fluid.tests.asyncBindable.page();
    await fluid.cell.settle();
    assert.deepEqual(log, [], "Nothing is bound whilst the map has no container");

    fluid.tests.asyncBindable.container.set({});
    await fluid.cell.settle();
    assert.deepEqual(log, ["bind 1"], "Bound once the map's composite effect settles");

    fluid.tests.asyncBindable.data.set(2);
    await fluid.cell.settle();
    assert.deepEqual(log, ["bind 1", "unbind 1", "bind 2"], "Rebound when a further argument changes");

    that.destroy();
    await fluid.cell.settle();
    assert.deepEqual(log, ["bind 1", "unbind 1", "bind 2", "unbind 2"], "Unbound on destruction");
    fluid.tests.asyncBindable.container.set(fluid.unavailable({message: "No container yet", variety: "I/O"}));
    fluid.tests.asyncBindable.data.set(1);
});

// A merged plain-object member spreads as the object it was written as - FLUID-7038

fluid.def("fluid.tests.plainMember.base", {
    $layers: "fluid.component",
    query: {project_id: 303782}
});

fluid.def("fluid.tests.plainMember", {
    $layers: "fluid.tests.plainMember.base",
    query: {verifiable: "true"}
});

QUnit.test("Merged plain-object member carries no enumerable metadata - FLUID-7038", function (assert) {
    const that = fluid.tests.plainMember();
    fluid.cell.stabilize();
    const query = fluid.unwrapProxy(that.query);
    assert.ok(query[fluid.metadataSymbol], "Merged member still bears its metadata");
    assert.deepEqual(Reflect.ownKeys({...query}), ["project_id", "verifiable"], "Spreading the member copies exactly its configured keys");
    assert.deepEqual(Reflect.ownKeys(Object.assign({}, query)), ["project_id", "verifiable"], "Assigning from it copies exactly its configured keys");
    assert.equal(String(new URLSearchParams({...query, per_page: "500"})), "project_id=303782&verifiable=true&per_page=500",
        "Member may be spread into URLSearchParams");
    that.destroy();
});

// Avatars - FLUID-7021

fluid.def("fluid.tests.avatar.marker", {
    $layers: "fluid.component",
    preferredSize: null,
    $variety: "framework"
});

fluid.def("fluid.tests.avatar.base", {
    $layers: "fluid.tests.avatar.marker",
    fromBase: "base",
    // Only resolvable where the layer is genuinely deployed
    hostValue: "{fluid.tests.avatar.missingHost}.value"
});

fluid.def("fluid.tests.avatar.derived", {
    $layers: "fluid.tests.avatar.base",
    preferredSize: {w: 100, h: 50}
});

fluid.def("fluid.tests.avatar.linked", {
    fromLinkage: true
});

fluid.def("fluid.tests.avatar.linker", {
    $layers: "fluid.component",
    linkage: {
        $linkage: {
            inputLayers: ["fluid.tests.avatar.marker"],
            outputLayers: ["fluid.tests.avatar.linked"]
        }
    }
});

QUnit.test("Avatars accumulate the material a layer brings to a component - FLUID-7021", function (assert) {
    const avatar = fluid.avatar("fluid.tests.avatar.derived");
    fluid.cell.stabilize();
    const shadow = avatar[fluid.proxySymbol].shadow;
    assert.equal(shadow.parentShadow, fluid.avatarsShadow(), "Avatar is held in the avatars area");
    assert.equal(fluid.avatarsShadow().parentShadow, fluid.globalInstantiator.rootShadow, "Avatars area is at the root of the component tree");
    assert.equal(fluid.avatar("fluid.tests.avatar.derived")[fluid.proxySymbol].shadow, shadow, "Avatar is allocated once per layer");
    assert.equal(fluid.def("fluid.tests.avatar.derived").fromBase, undefined, "Shallow inspection of the definition misses inherited material");

    const merged = fluid.avatarMerged("fluid.tests.avatar.derived");
    assert.ok(merged.$layers.includes("fluid.tests.avatar.marker"), "Avatar accumulates the layers of its parents");
    assert.equal(merged.fromBase, "base", "Avatar accumulates the members of its parents");
    assert.deepEqual({...merged.preferredSize}, {w: 100, h: 50}, "Avatar's own member overrides its parent's placeholder");
    assert.unavailableRead(() => avatar.hostValue, "Member depending on a missing prerequisite is unavailable");
    assert.equal(avatar.fromBase, "base", "Avatar is otherwise a regular component");

    const linker = fluid.tests.avatar.linker();
    fluid.cell.stabilize();
    const linkedMerged = fluid.avatarMerged("fluid.tests.avatar.derived");
    assert.ok(linkedMerged.$layers.includes("fluid.tests.avatar.linked"), "Avatar accumulates layers broadcast by linkage");
    assert.equal(linkedMerged.fromLinkage, true, "Avatar accumulates the members of layers broadcast by linkage");
    linker.destroy();
    fluid.cell.stabilize();
    assert.notOk(fluid.avatarMerged("fluid.tests.avatar.derived").$layers.includes("fluid.tests.avatar.linked"),
        "Layer broadcast by linkage is withdrawn when the linkage is destroyed");

    const oldDef = fluid.def("fluid.tests.avatar.base");
    fluid.def("fluid.tests.avatar.base", {...oldDef, fromBase: "updated"});
    fluid.cell.stabilize();
    assert.equal(fluid.avatarMerged("fluid.tests.avatar.derived").fromBase, "updated", "Avatar tracks redefinition of its parent layers");
    fluid.def("fluid.tests.avatar.base", oldDef);
});

fluid.tests.avatar.log = [];

fluid.def("fluid.tests.avatar.computedSize", {
    $layers: "fluid.tests.avatar.marker",
    width: 30,
    preferredSize: "$compute:fluid.tests.avatar.size({self}.width)",
    // Only resolvable where the layer is genuinely deployed
    hostValue: "{fluid.tests.avatar.missingHost}.value",
    effect: "$effect:fluid.tests.avatar.logEffect({self}.width)",
    linkage: {
        $linkage: {
            inputLayers: ["fluid.tests.avatar.marker"],
            outputLayers: ["fluid.tests.avatar.linked"]
        }
    },
    bound: {
        $bindable: {
            bind: "fluid.tests.avatar.logBind({self}.width)"
        }
    }
});

fluid.tests.avatar.size = width => ({w: width, h: width * 2});
fluid.tests.avatar.logEffect = () => fluid.tests.avatar.log.push("effect");
fluid.tests.avatar.logBind = () => fluid.tests.avatar.log.push("bind");

fluid.def("fluid.tests.avatar.rootSingleton", {
    $layers: "fluid.resolveRoot",
    value: "live"
});

fluid.def("fluid.tests.avatar.rootReader", {
    $layers: "fluid.component",
    read: "{rootSingleton}.value"
});

QUnit.test("Avatars are inert, expose computed members and are destroyed with their layer - FLUID-7021", function (assert) {
    fluid.tests.avatar.log.length = 0;
    const avatar = fluid.avatar("fluid.tests.avatar.computedSize");
    fluid.cell.stabilize();
    const shadow = avatar[fluid.proxySymbol].shadow;
    assert.ok(shadow.inert, "Avatar is inert");
    assert.unavailableRead(() => avatar.hostValue, "Member depending on a missing prerequisite is unavailable");
    assert.deepEqual({...avatar.preferredSize}, {w: 30, h: 60}, "Computed member is readable from the avatar");
    assert.equal(fluid.avatarMerged("fluid.tests.avatar.computedSize").preferredSize, "$compute:fluid.tests.avatar.size({self}.width)",
        "Merged structure holds the raw record");

    const missingAvatar = fluid.avatar("fluid.tests.avatar.missingLayer");
    fluid.cell.stabilize();
    assert.ok(fluid.isUnavailable(missingAvatar), "Avatar of an undefined layer is unavailable");
    assert.undefined(fluid.unavailableComponentMap.get()[missingAvatar[fluid.proxySymbol].shadow.path],
        "Unavailable avatar is not tracked as holding up the system");
    assert.unavailableRead(() => avatar.bound, "Bindable is not bound when read");
    assert.deepEqual(fluid.tests.avatar.log, [], "Avatar allocates no effects and binds nothing");
    assert.notOk(fluid.avatarMerged("fluid.tests.avatar.derived").$layers.includes("fluid.tests.avatar.linked"),
        "Linkage held by an avatar is not registered");
    let visited = 0;
    fluid.visitComponentChildren(fluid.globalInstantiator.rootShadow, oneShadow => {
        visited += oneShadow.path.startsWith("avatars") ? 1 : 0;
    }, {visited: {}});
    assert.equal(visited, 0, "Avatars are not visited by traversals from the root");

    // An avatar allocated first would otherwise claim the name at root, since the first component registered there wins
    fluid.avatar("fluid.tests.avatar.rootSingleton");
    fluid.cell.stabilize();
    const live = fluid.tests.avatar.rootSingleton({value: "fromLive"});
    const reader = fluid.tests.avatar.rootReader();
    fluid.cell.stabilize();
    assert.equal(reader.read, "fromLive", "Avatar of a resolveRoot layer does not claim its name at root");

    fluid.deleteLayer("fluid.tests.avatar.computedSize");
    fluid.cell.stabilize();
    assert.ok(fluid.isDestroyedShadow(shadow), "Avatar destroyed when its layer is deleted");
    assert.undefined(fluid.avatarsShadow().childComponents["fluid.tests.avatar.computedSize"], "Avatar removed from the avatars area");
    reader.destroy();
    live.destroy();
});

fluid.tests.rebindLog = [];

fluid.tests.bindTarget = function (self, target) {
    fluid.tests.rebindLog.push("bind " + target.name);
    return {boundTo: target.name, instanceId: self.instanceId};
};

fluid.def("fluid.tests.rebindable", {
    $layers: "fluid.component",
    target: {name: "first"},
    other: 0,
    bound: {
        $bindable: {
            bind: "fluid.tests.bindTarget({self}, {self}.target)",
            // A bare function is accepted as an unbinder
            unbind: bound => fluid.tests.rebindLog.push("unbind " + bound.boundTo)
        }
    }
});

QUnit.test("$bindable rebinds on genuine change of its arguments only - FLUID-7021", function (assert) {
    fluid.tests.rebindLog.length = 0;
    const that = fluid.tests.rebindable();
    fluid.cell.stabilize();
    assert.equal(that.bound.boundTo, "first", "Value bound");
    const instanceId = that.instanceId;
    that.other = 1;
    fluid.cell.stabilize();
    assert.notEqual(that.instanceId, instanceId, "Component has turned over through a write to its live layer");
    assert.deepEqual(fluid.tests.rebindLog, ["bind first"], "Turnover of a component supplied as an argument does not rebind");
    that.target = {name: "second"};
    fluid.cell.stabilize();
    assert.equal(that.bound.boundTo, "second", "Value rebound on genuine change of argument");
    assert.deepEqual(fluid.tests.rebindLog, ["bind first", "unbind first", "bind second"], "Old value unbound before new value bound");
    that.destroy();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.tests.rebindLog, ["bind first", "unbind first", "bind second", "unbind second"], "Value unbound on destruction");
});

fluid.def("fluid.tests.onceOnlyBindable", {
    $layers: "fluid.tests.rebindable",
    bound: {
        $bindable: {
            onceOnly: true
        }
    }
});

QUnit.test("$bindable marked onceOnly is bound exactly once during its lifetime - FLUID-7021", function (assert) {
    fluid.tests.rebindLog.length = 0;
    const that = fluid.tests.onceOnlyBindable();
    fluid.cell.stabilize();
    assert.equal(that.bound.boundTo, "first", "Value bound");
    const productAt = () => that[fluid.metadataSymbol].shadowMap.bound[fluid.metadataSymbol].signalProduct;
    const product = productAt();
    // The first write raises target into the live layer, remerging the component - the bindable's record, merged from
    // two layers, is then a fresh object merged from the same material, and its signal product must be carried over
    that.target = {name: "second"};
    fluid.cell.stabilize();
    assert.equal(productAt(), product, "Signal product of a record merged from several layers is carried over a remerge");
    that.target = fluid.unavailable("Transiently unavailable", "pending");
    fluid.cell.stabilize();
    that.target = {name: "third"};
    fluid.cell.stabilize();
    assert.equal(that.bound.boundTo, "first", "Value bound once only survives change and transient unavailability of its arguments");
    assert.deepEqual(fluid.tests.rebindLog, ["bind first"], "Never rebound");
    that.destroy();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.tests.rebindLog, ["bind first", "unbind first"], "Unbound once on destruction");
});

fluid.def("fluid.tests.availability.waiting", {
    $layers: ["fluid.component", "fluid.tests.availability.lateLayer"]
});

QUnit.test("Unavailable components are tracked until available or destroyed - FLUID-7021", function (assert) {
    const that = fluid.tests.availability.waiting();
    const path = that[fluid.proxySymbol].shadow.path;
    fluid.cell.stabilize();
    assert.ok(fluid.unavailableComponentMap.get()[path], "Component awaiting a layer is tracked as unavailable");
    const unavailable = fluid.unavailableComponents.get();
    assert.ok(fluid.isUnavailable(unavailable), "System reports some components unavailable");
    assert.equal(unavailable.variety, "pending", "Unavailability is pending rather than an error");
    fluid.def("fluid.tests.availability.lateLayer", {value: 1});
    fluid.cell.stabilize();
    assert.undefined(fluid.unavailableComponentMap.get()[path], "Component no longer tracked once its layer arrives");

    const other = fluid.tests.availability.waiting({$layers: "fluid.tests.availability.neverLayer"});
    const otherPath = other[fluid.proxySymbol].shadow.path;
    fluid.cell.stabilize();
    assert.ok(fluid.unavailableComponentMap.get()[otherPath], "Second component awaiting a layer is tracked");
    // An unavailable component's proxy exposes no members, including its destroy method
    fluid.destroyComponent(other);
    fluid.cell.stabilize();
    assert.undefined(fluid.unavailableComponentMap.get()[otherPath], "Destroyed component is no longer tracked");
    that.destroy();
});

fluid.def("fluid.tests.selfReference.inner", {
    $layers: "fluid.component",
    seed: 1,
    bounds: "$compute:fluid.identity({self}.seed)",
    doubled: "$compute:fluid.tests.selfReference.double({self}.bounds)"
});

fluid.tests.selfReference.double = x => 2 * x;

fluid.def("fluid.tests.selfReference.outer", {
    $layers: "fluid.component",
    bounds: 5,
    inner: {
        $component: {
            $layers: "fluid.tests.selfReference.inner",
            // A mistake made by the AI, intending {outer}.bounds
            bounds: "{self}.bounds"
        }
    },
    // A reference to a value including its own site
    whole: {
        part: "{self}.whole"
    }
});

QUnit.test("Reference designating its own value is unavailable rather than cycling", function (assert) {
    const that = fluid.tests.selfReference.outer();
    fluid.cell.stabilize();
    const bounds = fluid.peekMember(that.inner, "bounds");
    assert.ok(fluid.isUnavailable(bounds), "Self-reference is unavailable");
    assert.ok(fluid.unavailableToCauses(fluid.unProxy(bounds))[0].message.includes("Reference {self}.bounds at path bounds refers to its own value"),
        "Self-reference described");
    assert.ok(fluid.isUnavailable(fluid.peekMember(that.inner, "doubled")), "Unavailability propagates to dependents");
    assert.ok(fluid.isUnavailable(fluid.peekMember(that, "whole.part")), "Reference to a value including its own site is unavailable");
    assert.equal(fluid.deSignal(that.bounds), 5, "Outer member unaffected");
    assert.ok(fluid.segsOverlap(["a", "b"], ["a"]) && fluid.segsOverlap(["a"], ["a", "b"]) && !fluid.segsOverlap(["a", "b"], ["a", "c"]),
        "Overlapping paths detected");
    that.destroy();
});

fluid.def("fluid.tests.missingMember", {
    $layers: "fluid.component",
    count: 3,
    plain: "$compute:fluid.identity({self}.absent.deep)",
    inner: {
        $component: {
            $layers: "fluid.component",
            // Written as {self}, which designates the subcomponent, intending its parent
            doubled: "$compute:fluid.tests.selfReference.double({self}.count)"
        }
    }
});

QUnit.test("Value computed from a reference to a missing member is explained", function (assert) {
    const that = fluid.tests.missingMember();
    fluid.cell.stabilize();
    const plainCell = fluid.getForComponent(that[fluid.metadataSymbol], "plain");
    const plain = fluid.deSignal(plainCell);
    assert.ok(fluid.isUnavailable(plain), "Value computed from missing member is unavailable");
    const causes = fluid.cell.explainUnavailable(plainCell);
    assert.equal(causes.length, 1, "One cause found for value computed from missing member");
    assert.ok(causes[0].message.startsWith("Component at path " + that[fluid.metadataSymbol].path + " has no member absent"),
        "Missing member described");
    assert.notOk(causes[0].message.includes("parent"), "No hint about the parent, which has no such member either");
    assert.deepEqual(fluid.cell.explainUnavailable(fluid.getForComponent(that[fluid.metadataSymbol], "count")), [],
        "Available value needs no explanation");

    const innerShadow = that.inner[fluid.metadataSymbol];
    // As documented, the explanation reads the graph as it stands, so the value must have been read
    const doubledCell = fluid.getForComponent(innerShadow, "doubled");
    assert.ok(fluid.isUnavailable(fluid.deSignal(doubledCell)), "Value computed from member held by parent is unavailable");
    const doubledCauses = fluid.cell.explainUnavailable(doubledCell);
    assert.equal(doubledCauses.length, 1, "One cause found for value computed from member held by parent");
    assert.ok(doubledCauses[0].message.endsWith("has no member count, although its parent component at path "
        + that[fluid.metadataSymbol].path + " does"), "Parent's member noted");
    assert.equal(doubledCauses[0].hint, fluid.parentMemberHintText, "Hint explains the meaning of {self}");
    that.destroy();
});

fluid.def("fluid.tests.keyedFor", {
    $layers: "fluid.component",
    assets: {
        bootstrap: {href: "b.css"},
        main: {href: "m.css"},
        katex: {priority: 10, href: "k.css"},
        late: {priority: "last", href: "l.css"},
        print: {priority: "after:main", href: "p.css"}
    },
    tags: {
        $component: {
            $layers: "fluid.component",
            $for: {
                source: "{keyedFor}.assets",
                valueAs: "asset",
                keyAs: "key"
            }
        }
    }
});

fluid.def("fluid.tests.keyedForAdapted", {
    $layers: "fluid.tests.keyedFor",
    assets: {
        early: {priority: "before:bootstrap", href: "e.css"},
        main: null
    }
});

QUnit.test("$for over a keyed collection honours priorities and skips removed entries", function (assert) {
    const that = fluid.tests.keyedFor();
    fluid.cell.stabilize();
    assert.deepEqual(that.tags.list.map(member => member.key), ["katex", "bootstrap", "main", "print", "late"],
        "Entries ordered by numeric, relative and extremal priorities, otherwise by key order");
    assert.deepEqual(that.tags.list.map(member => member.asset.href), ["k.css", "b.css", "m.css", "p.css", "l.css"],
        "Iteration variables follow their entries");
    that.destroy();

    const adapted = fluid.tests.keyedForAdapted();
    fluid.cell.stabilize();
    // print's target has been removed, and so it keeps its place amongst the entries with constraints
    assert.deepEqual(adapted.tags.list.map(member => member.key), ["katex", "early", "bootstrap", "late", "print"],
        "Entry contributed by a stronger layer placed by constraint, and entry removed by null skipped");
    adapted.destroy();
});

fluid.def("fluid.tests.positionedFor", {
    $layers: "fluid.component",
    items: ["a", "b", "c"],
    assets: {
        main: {href: "m.css"},
        katex: {priority: "first", href: "k.css"},
        print: {href: "p.css"}
    },
    arrayMembers: {
        $component: {
            $layers: "fluid.component",
            $for: {
                source: "{positionedFor}.items",
                valueAs: "item",
                positionAs: "position"
            }
        }
    },
    keyedMembers: {
        $component: {
            $layers: "fluid.component",
            $for: {
                source: "{positionedFor}.assets",
                keyAs: "key",
                positionAs: "position"
            }
        }
    }
});

QUnit.test("$for positionAs gives position of member regardless of keying", function (assert) {
    const that = fluid.tests.positionedFor();
    fluid.cell.stabilize();
    assert.deepEqual(that.arrayMembers.list.map(member => member.position), [
        {index: 0, first: true, last: false},
        {index: 1, first: false, last: false},
        {index: 2, first: false, last: true}
    ], "Positions of members over an array");
    assert.deepEqual(that.keyedMembers.list.map(member => [member.key, member.position]), [
        ["katex", {index: 0, first: true, last: false}],
        ["main", {index: 1, first: false, last: false}],
        ["print", {index: 2, first: false, last: true}]
    ], "Positions of members over a keyed collection follow its ordering rather than its keys");

    that.items = ["a", "b", "c", "d"];
    fluid.cell.stabilize();
    assert.deepEqual(that.arrayMembers.list.map(member => member.position.last), [false, false, false, true],
        "Former last member is no longer last once the collection grows");
    that.items = ["a"];
    fluid.cell.stabilize();
    assert.deepEqual(that.arrayMembers.list.map(member => member.position), [{index: 0, first: true, last: true}],
        "Sole member is both first and last");
    that.destroy();
});

fluid.def("fluid.tests.forOverComputedProxy", {
    $layers: "fluid.component",
    // A reactive root, as a wend site's configuration is
    config: {
        $reactiveRoot: {
            links: [{title: "One"}, {title: "Two"}]
        }
    },
    holder: {
        $component: {
            $layers: "fluid.component",
            // A $compute returning the array it was given from another component's material returns a proxy onto
            // that material, which is not itself an Array - see fluid.proxyMat
            passed: "$compute:fluid.tests.forOverComputedProxy.pass({forOverComputedProxy}.config.links)",
            members: {
                $component: {
                    $layers: "fluid.component",
                    $for: {
                        source: "{holder}.passed",
                        valueAs: "link"
                    },
                    title: "{self}.link.title"
                }
            }
        }
    }
});

fluid.tests.forOverComputedProxy.pass = links => links || [];

QUnit.test("$for over a computed proxy onto material - stabilises, and its source may be enumerated and stringified", function (assert) {
    const that = fluid.tests.forOverComputedProxy();
    fluid.cell.stabilize();
    assert.deepEqual(that.holder.members.list.map(member => member.title), ["One", "Two"],
        "A member is made for each element of the array fronted by the proxy");
    assert.deepEqual(Object.keys(that.holder.passed), ["0", "1"], "The proxy onto an array may be enumerated");
    const shadow = that[fluid.metadataSymbol];
    const instance = shadow.computer._value;
    assert.equal(String(that.holder.passed), "[object Object],[object Object]", "The proxy onto an array may be stringified");
    fluid.cell.stabilize();
    assert.notOk("config" in shadow.liveLayer, "Stringifying it writes nothing back to the material it fronts");
    assert.equal(shadow.computer._value, instance, "Nor re-merges the component holding it");
    that.destroy();
});

fluid.def("fluid.tests.removable", {
    $layers: ["fluid.component", "{self}.extraLayers"],
    extraLayers: [],
    header: {
        $component: {
            $layers: "fluid.component",
            label: "header",
            colour: "red"
        }
    },
    footer: {
        $component: {
            $layers: "fluid.component",
            label: "footer"
        }
    },
    headerLabel: "{self}.header.label"
});

fluid.def("fluid.tests.removeHeader", {
    header: null
});

fluid.def("fluid.tests.removeFooter", {
    footer: {
        $component: null
    }
});

fluid.def("fluid.tests.restoreHeader", {
    header: {
        $component: {
            $layers: "fluid.component",
            label: "restored"
        }
    }
});

QUnit.test("Removing a subcomponent with null", function (assert) {
    const that = fluid.tests.removable();
    fluid.cell.stabilize();
    assert.equal(that.header.label, "header", "Subcomponent is present without removal");
    const headerShadow = that.header[fluid.metadataSymbol];

    that.extraLayers = ["fluid.tests.removeHeader", "fluid.tests.removeFooter"];
    fluid.cell.stabilize();
    assert.notOk(fluid.isUnavailable(that), "Parent remains available when subcomponents are removed");
    assert.equal(that.header, null, "Subcomponent removed by null");
    assert.equal(that.footer, null, "Subcomponent removed by {$component: null}");
    assert.ok(fluid.isDestroyedShadow(headerShadow), "Removed subcomponent destroyed");
    assert.notOk(that[fluid.metadataSymbol].childComponents.header, "Removed subcomponent no longer a child");

    // As for FLUID-5743, later layers are stronger
    that.extraLayers = ["fluid.tests.removeHeader", "fluid.tests.restoreHeader"];
    fluid.cell.stabilize();
    assert.equal(that.header.label, "restored", "Stronger contribution brings subcomponent back");
    assert.equal(that.header.colour, undefined, "Only contributions stronger than the removal apply");
    assert.equal(that.footer.label, "footer", "Subcomponent comes back when layer holding null is withdrawn");

    that.extraLayers = [];
    fluid.cell.stabilize();
    assert.equal(that.header.label, "header", "Original subcomponent comes back when all layers withdrawn");
    assert.equal(that.headerLabel, "header", "Reference into restored subcomponent resolves");
    that.destroy();
});

fluid.def("fluid.tests.typeLookup", {
    $layers: ["fluid.component", "{self}.typeLayers"],
    type: "post",
    candidates: "$compute:fluid.tests.typeLookup.candidates({self}.type)",
    typeLayers: "$compute:fluid.firstDefinedLayer({self}.candidates)"
});

fluid.tests.typeLookup.candidates = type => ["fluid.tests.lookupType." + type, "fluid.tests.lookupType.default"];

fluid.def("fluid.tests.lookupType.default", {
    label: "default"
});

QUnit.test("Dynamic layers chosen from those which are defined", function (assert) {
    assert.deepEqual(fluid.definedLayers("fluid.component", ["fluid.tests.lookupType.nonexistent", "fluid.tests.lookupType.default"]),
        ["fluid.component", "fluid.tests.lookupType.default"], "Undefined layer filtered from candidates");
    const that = fluid.tests.typeLookup();
    fluid.cell.stabilize();
    assert.equal(that.label, "default", "Fallback layer applied when preferred layer is not defined");
    assert.notOk(fluid.isUnavailable(that), "Component is available");

    fluid.def("fluid.tests.lookupType.post", {
        label: "post"
    });
    fluid.cell.stabilize();
    assert.equal(that.label, "post", "Preferred layer applied once it is defined");

    that.type = "other";
    fluid.cell.stabilize();
    assert.equal(that.label, "default", "Fallback layer applied when type changes");

    that.type = "post";
    fluid.cell.stabilize();
    fluid.deleteLayer("fluid.tests.lookupType.post");
    fluid.cell.stabilize();
    assert.equal(that.label, "default", "Fallback layer applied once preferred layer is deleted");
    that.destroy();
});

fluid.def("fluid.tests.linkTarget", {
    $layers: "fluid.component",
    adapted: false
});

fluid.def("fluid.tests.linkTarget.adapted", {
    adapted: true
});

fluid.def("fluid.tests.conditionalLinkageHost", {
    $layers: "fluid.component",
    enabled: false,
    holderLinkage: {
        $linkage: [{
            $if: "{self}.enabled",
            inputLayers: "fluid.tests.linkTarget",
            outputLayers: "fluid.tests.linkTarget.adapted"
        }]
    }
});

QUnit.test("$if on an entry of a $linkage record", function (assert) {
    const host = fluid.tests.conditionalLinkageHost();
    const target = fluid.tests.linkTarget();
    fluid.cell.stabilize();
    assert.equal(target.adapted, false, "Linkage whose condition is false is not applied");
    host.enabled = true;
    fluid.cell.stabilize();
    assert.equal(target.adapted, true, "Linkage applied once its condition holds");
    host.enabled = false;
    fluid.cell.stabilize();
    assert.equal(target.adapted, false, "Linkage withdrawn once its condition fails");
    host.enabled = true;
    fluid.cell.stabilize();
    host.destroy();
    fluid.cell.stabilize();
    assert.equal(target.adapted, false, "Linkage withdrawn on destruction of its holder");
    target.destroy();
});

fluid.def("fluid.tests.linkType.page", {});
fluid.def("fluid.tests.linkType.post", {});

fluid.def("fluid.tests.linkHeader", {
    $layers: "fluid.component",
    kind: "plain"
});

fluid.def("fluid.tests.linkHeader.post", {
    kind: "post"
});

fluid.def("fluid.tests.linkDoc", {
    $layers: ["fluid.component", "{self}.typeLayer"],
    typeLayer: "fluid.tests.linkType.page",
    header: {
        $component: {
            $layers: "fluid.tests.linkHeader"
        }
    },
    inner: {
        $component: {
            $layers: "fluid.component",
            header: {
                $component: {
                    $layers: "fluid.tests.linkHeader"
                }
            }
        }
    }
});

fluid.def("fluid.tests.linkSite", {
    $layers: "fluid.component",
    docA: {
        $component: {
            $layers: "fluid.tests.linkDoc"
        }
    },
    docB: {
        $component: {
            $layers: "fluid.tests.linkDoc",
            typeLayer: "fluid.tests.linkType.post"
        }
    }
});

fluid.def("fluid.tests.linkSiteWithLinkage", {
    $layers: "fluid.tests.linkSite",
    headerLinkage: {
        $linkage: [{
            selector: "fluid.tests.linkType.post > fluid.tests.linkHeader",
            outputLayers: "fluid.tests.linkHeader.post",
            scope: "{self}"
        }]
    }
});

QUnit.test("Linkage by ancestor selector, confined to a scope", function (assert) {
    const site = fluid.tests.linkSiteWithLinkage();
    const other = fluid.tests.linkSite();
    fluid.cell.stabilize();
    assert.equal(site.docA.header.kind, "plain", "Header within page document not adapted");
    assert.equal(site.docB.header.kind, "post", "Header which is child of post document adapted");
    assert.equal(site.docB.inner.header.kind, "plain", "Header which is not a direct child of post document not adapted");
    assert.equal(other.docB.header.kind, "plain", "Header of post document outside linkage's scope not adapted");

    site.docA.typeLayer = "fluid.tests.linkType.post";
    fluid.cell.stabilize();
    assert.equal(site.docA.header.kind, "post", "Header adapted once its parent acquires the layer matched by the selector");
    site.docA.typeLayer = "fluid.tests.linkType.page";
    fluid.cell.stabilize();
    assert.equal(site.docA.header.kind, "plain", "Adaptation withdrawn once its parent loses the layer");

    site.destroy();
    fluid.cell.stabilize();
    assert.equal(other.docB.header.kind, "plain", "Header outside scope unaffected by destruction of linkage");
    other.destroy();
});

fluid.def("fluid.tests.precedence.base", {
    $layers: "fluid.component",
    kind: "base"
});

fluid.def("fluid.tests.precedence.post", {
    kind: "post"
});

fluid.def("fluid.tests.precedence.doc", {
    $layers: "fluid.component",
    header: {
        $component: {
            $layers: "fluid.tests.precedence.base"
        }
    }
});

fluid.def("fluid.tests.precedence.type", {
    header: {
        $component: {
            $layers: ["fluid.tests.precedence.base", "fluid.tests.precedence.post"]
        }
    }
});

fluid.def("fluid.tests.precedence.typedDoc", {
    $layers: ["fluid.tests.precedence.doc", "fluid.tests.precedence.type"]
});

QUnit.test("Layers named by a stronger subcomponent record are stronger, in the order it lists them", function (assert) {
    const that = fluid.tests.precedence.typedDoc();
    fluid.cell.stabilize();
    assert.equal(that.header.kind, "post", "Layer listed last by the stronger record wins");
    assert.deepEqual(that.header.$layers, ["fluid.component", "fluid.tests.precedence.base", "fluid.tests.precedence.post"],
        "Layers ordered weakest first");
    that.destroy();
});

// Sources of writes, tracked through the merging of a component's layers - FLUID-5498

fluid.def("fluid.tests.sourced", {
    $layers: "fluid.component",
    hash: {$reactiveRoot: {pane: "intro"}},
    plain: "a",
    rootEffect: {
        $effect: {
            func: pane => fluid.tests.sourced.log.push("root:" + pane),
            args: ["{self}.hash.pane"],
            excludeSource: "hash"
        }
    },
    plainEffect: {
        $effect: {
            func: plain => fluid.tests.sourced.log.push("plain:" + plain),
            args: ["{self}.plain"],
            excludeSource: "hash"
        }
    }
});

// What the effects saw - held outside the component, whose own material is never mutated in place
fluid.tests.sourced.log = [];

QUnit.test("Writes to component members with an excluded source are not delivered to effects", function (assert) {
    const that = fluid.tests.sourced();
    fluid.cell.stabilize();
    const log = fluid.tests.sourced.log;
    log.length = 0;
    fluid.cell.withAmbientSource("hash", () => {
        that.hash.pane = "solow";
    })();
    fluid.cell.stabilize();
    assert.deepEqual([...log], [], "Sourced write to a reactive root is excluded");
    fluid.cell.withAmbientSource("hash", () => {
        that.plain = "b";
    })();
    fluid.cell.stabilize();
    assert.deepEqual([...log], [], "Sourced write to a plain member is excluded");
    that.hash.pane = "history";
    that.plain = "c";
    fluid.cell.stabilize();
    assert.deepEqual([...log].sort(), ["plain:c", "root:history"], "Unsourced writes are delivered");
    that.destroy();
});

// As the story page of howe-sound - navigation by the hash selects a pane, but must not be taken as the user's own choice
fluid.def("fluid.tests.storyPage", {
    $layers: "fluid.component",
    hash: {$reactiveRoot: {pane: "intro"}},
    panes: ["intro", "history", "solow"],
    activeSection: 0,
    listenPaneHash: {
        $effect: {
            func: (self, pane, panes) => {
                self.activeSection = Math.max(panes.indexOf(pane), 0);
            },
            args: ["{self}", "{self}.hash.pane", "{self}.panes"]
        }
    },
    activePane: "$compute:fluid.identity({self}.activeSection)",
    updatePaneHash: {
        $effect: {
            func: activePane => fluid.tests.storyPage.userChoices.push(activePane),
            args: ["{self}.activePane"],
            excludeSource: "hash"
        }
    }
});

// The user's choices - held outside the component, whose own material is never mutated in place
fluid.tests.storyPage.userChoices = [];

QUnit.test("A write made by an effect inherits the source of the change which triggered it - FLUID-5498", function (assert) {
    const that = fluid.tests.storyPage();
    fluid.cell.stabilize();
    const userChoices = fluid.tests.storyPage.userChoices;
    userChoices.length = 0;
    fluid.cell.withAmbientSource("hash", () => {
        that.hash.pane = "solow";
    })();
    fluid.cell.stabilize();
    assert.equal(that.activeSection, 2, "Section selected by the hash");
    assert.deepEqual([...userChoices], [], "Selection driven by the hash is not taken as the user's choice");
    that.activeSection = 1;
    fluid.cell.stabilize();
    assert.deepEqual([...userChoices], [1], "The user's own selection is delivered");
    that.destroy();
});

// Asynchronous computation, detected from the result - G1 of the IMERSS requirements

fluid.tests.loadRows = () => new Promise(resolve => setTimeout(() => resolve([1, 2, 3]), 5));

fluid.tests.streamValues = async function* () {
    yield 1;
    await fluid.tests.wait(5);
    yield 2;
};

fluid.tests.wait = delay => new Promise(resolve => setTimeout(resolve, delay));

fluid.tests.countRuns = 0;

fluid.tests.countRows = function (rows) {
    ++fluid.tests.countRuns;
    return rows.length;
};

fluid.def("fluid.tests.asyncCompute", {
    $layers: "fluid.component",
    rows: "$compute:fluid.tests.loadRows()",
    count: "$compute:fluid.tests.countRows({self}.rows)",
    streamed: "$compute:fluid.tests.streamValues()"
});

QUnit.test("$compute over a function returning a promise or async iterable", async function (assert) {
    fluid.tests.countRuns = 0;
    const that = fluid.tests.asyncCompute();
    fluid.cell.stabilize();
    const read = member => fluid.deSignal(fluid.getForComponent(that[fluid.metadataSymbol], [member]));
    assert.ok(fluid.isPending(read("rows")), "Value pending whilst the promise is unsettled");
    assert.ok(fluid.isPending(read("count")), "Dependent value pending");
    assert.ok(fluid.isPending(read("streamed")), "Value of async generator pending before its first value");
    await fluid.tests.wait(30);
    fluid.cell.stabilize();
    assert.deepEqual([...that.rows], [1, 2, 3], "Value is that resolved by the promise");
    assert.equal(that.count, 3, "Dependent computed from the resolved value");
    assert.equal(fluid.tests.countRuns, 1, "Dependent computed once, never from the promise itself");
    assert.equal(that.streamed, 2, "Value is the last yielded by the async generator");
    that.destroy();
});

// Members read within a computation, and components destroyed beneath it

fluid.def("fluid.tests.trackedFilter", {
    $layers: "fluid.component",
    isActive: true,
    filterState: null
});

fluid.tests.foldRuns = 0;

fluid.tests.foldFilters = function (filters) {
    ++fluid.tests.foldRuns;
    return filters.map(filter => filter.isActive ? filter.filterState : "inactive");
};

fluid.def("fluid.tests.trackedFold", {
    $layers: "fluid.component",
    a: {$component: {$layers: "fluid.tests.trackedFilter"}},
    b: {$component: {$layers: "fluid.tests.trackedFilter", filterState: 1}},
    filters: "{self fluid.tests.trackedFilter}",
    fold: "$compute:fluid.tests.foldFilters({self}.filters)"
});

QUnit.test("Members read through a component within a computation are its dependencies", function (assert) {
    fluid.tests.foldRuns = 0;
    const that = fluid.tests.trackedFold();
    fluid.cell.stabilize();
    assert.deepEqual([...that.fold], [null, 1], "Initial fold");
    that.a.filterState = "x";
    fluid.cell.stabilize();
    assert.deepEqual([...that.fold], ["x", 1], "Fold reruns on a write to a member it read");
    that.b.isActive = false;
    fluid.cell.stabilize();
    assert.deepEqual([...that.fold], ["x", "inactive"], "Fold reruns on a write to another member it read");
    const runs = fluid.tests.foldRuns;
    that.a.unread = true;
    fluid.cell.stabilize();
    assert.equal(fluid.tests.foldRuns, runs, "Fold does not rerun on a write to a member it did not read");
    that.destroy();
});

fluid.def("fluid.tests.consulting", {
    $layers: "fluid.component",
    open: false,
    trigger: 0,
    consult: {
        $effect: {
            func: (self, trigger) => {
                // Whether open is consulted rather than depended upon
                fluid.tests.consultRuns.push([trigger, fluid.cell.untracked(() => self.open)]);
            },
            args: ["{self}", "{self}.trigger"]
        }
    }
});

QUnit.test("A member consulted with fluid.cell.untracked is not a dependency", function (assert) {
    fluid.tests.consultRuns = [];
    const that = fluid.tests.consulting();
    fluid.cell.stabilize();
    that.open = true;
    fluid.cell.stabilize();
    assert.deepEqual(fluid.tests.consultRuns, [[0, false]], "Effect not rerun on a write to a member it only consulted");
    that.trigger = 1;
    fluid.cell.stabilize();
    assert.deepEqual(fluid.tests.consultRuns, [[0, false], [1, true]], "Effect rerun on a write to its argument, consulting the member at its current value");
    that.destroy();
});

fluid.def("fluid.tests.destroyedReader", {
    $layers: "fluid.component",
    sibling: {
        $component: {
            $layers: "fluid.component",
            value: 42
        }
    },
    // Holds on to a proxy for the sibling, and reads one of its members within the computation
    reading: {
        $compute: {
            func: (sibling) => {
                ++fluid.tests.readerRuns;
                return sibling.value;
            },
            args: ["{self}.sibling"]
        }
    }
});

QUnit.test("A destroyed component, and each of its members, reads as unavailable within a computation", function (assert) {
    fluid.tests.readerRuns = 0;
    const that = fluid.tests.destroyedReader();
    fluid.cell.stabilize();
    const shadow = that[fluid.metadataSymbol];
    const reading = () => fluid.deSignal(fluid.getForComponent(shadow, ["reading"]));
    assert.equal(reading(), 42, "Member of sibling read");
    const sibling = that.sibling;
    const siblingShadow = sibling[fluid.metadataSymbol] || sibling[fluid.proxySymbol]?.shadow;
    const memberCell = fluid.getForComponent(siblingShadow, ["value"]);
    const runs = fluid.tests.readerRuns;
    that.sibling = null;
    fluid.cell.stabilize();
    assert.ok(fluid.isUnavailable(reading()), "Computation which read the destroyed component's member is unavailable");
    assert.equal(fluid.tests.readerRuns - runs, 0, "The computation is not run with the destroyed component");
    const memberValue = memberCell.get();
    assert.ok(fluid.isUnavailable(memberValue), "Member cell of the destroyed component reads as unavailable");
    assert.ok(/has been destroyed/.test(fluid.formatUnavailable(memberValue)), "Unavailable value reports the destruction");
    assert.throws(() => sibling.value, /has been destroyed/, "Reading the destroyed component outside a computation is an error");
    fluid.destroyComponent(fluid.proxyMat(shadow.computer, shadow, []));
});

// An effect which commits validated drafts to its own component - as for a shared validation service
fluid.tests.commitRuns = [];

fluid.def("fluid.tests.draftCommitter", {
    $layers: "fluid.component",
    draft: "[1]",
    text: "[1]",
    history: [],
    validDraft: "$compute:fluid.tests.draftCommitter.validate({self}.draft)",
    commitValid: {
        $effect: {
            func: (self, text) => {
                fluid.tests.commitRuns.push(text);
                // The current text and history are consulted, not depended on
                fluid.cell.untracked(() => {
                    self.history = [...self.history, self.text];
                    self.text = text;
                });
            },
            args: ["{self}", "{self}.validDraft"]
        }
    }
});

fluid.tests.draftCommitter.validate = draft => draft.startsWith("[") ? draft : fluid.unavailable("Draft is not valid");

QUnit.test("An effect writing members of its own component is notified of each later change, once", assert => {
    fluid.tests.commitRuns.length = 0;
    const that = fluid.tests.draftCommitter();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.tests.commitRuns, ["[1]"], "Initial draft committed once - its write of members it had not written before does not rerun it");
    that.draft = "[13]";
    fluid.cell.stabilize();
    that.draft = "invalid";
    fluid.cell.stabilize();
    that.draft = "[134]";
    fluid.cell.stabilize();
    assert.deepEqual(fluid.tests.commitRuns, ["[1]", "[13]", "[134]"], "Each later valid draft committed once");
    assert.equal(that.text, "[134]", "Latest draft committed");
    assert.deepEqual(fluid.deproxyMat(that.history), ["[1]", "[1]", "[13]"], "Each commit recorded in history once");
    that.destroy();
});

fluid.def("fluid.tests.escapedLiterals", {
    $layers: "fluid.component",
    text: "\\{\"a\": 1}",
    price: "\\$5.00",
    share: "\\\\server",
    windowsPath: "C:\\temp",
    reference: "{self}.price",
    nested: {
        deep: "\\{not a reference}"
    },
    echoed: {
        $compute: {
            func: x => x,
            args: ["\\{argument}"]
        }
    }
});

QUnit.test("A configuration string escaped with a leading backslash is literal", function (assert) {
    const that = fluid.tests.escapedLiterals();
    assert.equal(that.text, "{\"a\": 1}", "Escaped brace is literal");
    assert.equal(that.price, "$5.00", "Escaped dollar is literal");
    assert.equal(that.share, "\\server", "Escaped backslash is literal");
    assert.equal(that.windowsPath, "C:\\temp", "A backslash elsewhere in a string is unchanged");
    assert.equal(that.reference, "$5.00", "An unescaped reference is resolved, to the literal value");
    assert.equal(that.nested.deep, "{not a reference}", "Escaped string nested within a member is literal");
    assert.equal(that.echoed, "{argument}", "Escaped argument of a computation is literal");
    that.destroy();
});

// Each notification of an effect excluding "self", as [component, value]
fluid.tests.declaredSourceSeen = [];

fluid.def("fluid.tests.declaredSource", {
    $layers: "fluid.component",
    input: 1,
    output: 0,
    // As for a widget writing back what its user has entered
    writeBack: {
        $effect: {
            func: (self, input) => self.output = input * 10,
            args: ["{self}", "{self}.input"],
            source: "self"
        }
    },
    // As for a widget rendering the model, which should not hear its own write-back
    render: {
        $effect: {
            func: output => fluid.tests.declaredSourceSeen.push(["self", output]),
            args: "{self}.output",
            excludeSource: "self"
        }
    },
    observer: {
        $component: {
            $layers: "fluid.component",
            render: {
                $effect: {
                    func: output => fluid.tests.declaredSourceSeen.push(["observer", output]),
                    args: "{fluid.tests.declaredSource}.output",
                    excludeSource: "self"
                }
            }
        }
    }
});

QUnit.test("Writes made by an $effect declaring a source carry it", function (assert) {
    fluid.tests.declaredSourceSeen.length = 0;
    const that = fluid.tests.declaredSource();
    fluid.cell.stabilize();
    fluid.tests.declaredSourceSeen.length = 0;
    that.input = 2;
    fluid.cell.stabilize();
    assert.equal(that.output, 20, "Effect wrote its output");
    assert.deepEqual(fluid.tests.declaredSourceSeen, [["observer", 20]],
        "The write is marked as originated by the component - its own effect excluding \"self\" is not notified, another component's is");
    that.output = 5;
    fluid.cell.stabilize();
    assert.deepEqual(fluid.tests.declaredSourceSeen, [["observer", 20], ["self", 5], ["observer", 5]],
        "A write from elsewhere reaches both");
    that.destroy();
});

fluid.def("fluid.tests.methodFromEffect", {
    $layers: "fluid.component",
    draft: "a",
    text: "",
    history: [],
    // An action reading the values it updates
    commit: {
        $method: {
            func: (self, text) => {
                self.history = [...self.history, self.text];
                self.text = text;
            },
            args: ["{self}", "{0}"]
        }
    },
    commitDraft: {
        $effect: {
            func: (self, draft) => self.commit(draft),
            args: ["{self}", "{self}.draft"]
        }
    }
});

QUnit.test("Values read by a method invoked from an effect are not its dependencies", function (assert) {
    const reported = [];
    const oldReport = fluid.cell.reportCycle;
    fluid.cell.reportCycle = message => reported.push(message);
    try {
        const that = fluid.tests.methodFromEffect();
        fluid.cell.stabilize();
        that.draft = "b";
        fluid.cell.stabilize();
        assert.equal(that.text, "b", "Latest draft committed");
        assert.deepEqual(fluid.deproxyMat(that.history), ["", "a"], "Each draft committed once - the effect is not rerun by the method's own updates");
        assert.deepEqual(reported, [], "No cycle reported");
        that.destroy();
    } finally {
        fluid.cell.reportCycle = oldReport;
    }
});

fluid.def("fluid.tests.selfInvalidatingEffect", {
    $layers: "fluid.component",
    pane: "intro",
    renders: [],
    // Wrongly records each render in a member which it reads by pushing to it - the push is an immutable update of
    // the mat-forming member, which makes the effect stale whilst it runs
    record: {
        $effect: {
            func: (self, pane) => self.renders.push(pane),
            args: ["{self}", "{self}.pane"]
        }
    }
});

QUnit.test("An effect writing a member which it reads is reported naming the member", function (assert) {
    const reported = [];
    const mutations = [];
    const oldReport = fluid.cell.reportCycle;
    const oldMutationReport = fluid.reportMutationInEffect;
    fluid.cell.reportCycle = message => reported.push(message);
    fluid.reportMutationInEffect = message => mutations.push(message);
    try {
        const that = fluid.tests.selfInvalidatingEffect();
        fluid.cell.stabilize();
        assert.equal(mutations.length, 1, "The push is reported once, as it is made");
        assert.ok(/called push on renders of component at path selfInvalidatingEffect-\d+/.test(mutations[0]),
            "The report names the method and the member: " + mutations[0]);
        assert.equal(reported.length, 1, "The cycle is reported once");
        assert.ok(/wrote [^.]* at path renders for component path selfInvalidatingEffect-\d+ whilst running/.test(reported[0]), "The report names the member written: " + reported[0]);
        that.destroy();
    } finally {
        fluid.cell.reportCycle = oldReport;
        fluid.reportMutationInEffect = oldMutationReport;
    }
});

fluid.def("fluid.tests.untrackedMutationEffect", {
    $layers: "fluid.component",
    pane: "intro",
    renders: [],
    // Records each render in a member, reading it untracked, so that the effect does not depend on what it writes
    record: {
        $effect: {
            func: (self, pane) => fluid.cell.untracked(() => self.renders.push(pane)),
            args: ["{self}", "{self}.pane"]
        }
    }
});

QUnit.test("An effect mutating a member untracked is not reported", function (assert) {
    const reported = [];
    const mutations = [];
    const oldReport = fluid.cell.reportCycle;
    const oldMutationReport = fluid.reportMutationInEffect;
    fluid.cell.reportCycle = message => reported.push(message);
    fluid.reportMutationInEffect = message => mutations.push(message);
    try {
        const that = fluid.tests.untrackedMutationEffect();
        fluid.cell.stabilize();
        that.pane = "detail";
        fluid.cell.stabilize();
        assert.deepEqual(fluid.deproxyMat(that.renders), ["intro", "detail"], "Each pane recorded once");
        assert.deepEqual(mutations, [], "No mutation reported");
        assert.deepEqual(reported, [], "No cycle reported");
        that.destroy();
    } finally {
        fluid.cell.reportCycle = oldReport;
        fluid.reportMutationInEffect = oldMutationReport;
    }
});

fluid.def("fluid.tests.writeThroughSource", {
    $layers: "fluid.component",
    state: {$reactiveRoot: {pane: "intro"}},
    todos: {$reactiveRoot: [{text: "one"}, {text: "two"}]},
    reader: {
        $component: {
            $layers: "fluid.component",
            pane: "{writeThroughSource}.state.pane",
            region: "{writeThroughSource}.state.region",
            record: "$effect:fluid.tests.writeThroughSource.record({self}.pane)"
        }
    },
    items: {
        $component: {
            $layers: "fluid.component",
            $for: {
                source: "{writeThroughSource}.todos",
                valueAs: "todo"
            }
        }
    }
});

// The panes the reader saw - held outside it, since a component's own material is never mutated in place
fluid.tests.writeThroughSource.panes = [];

fluid.tests.writeThroughSource.record = pane => fluid.tests.writeThroughSource.panes.push(pane);

QUnit.test("A write to a member defined by a reference is applied to its source", function (assert) {
    fluid.tests.writeThroughSource.panes.length = 0;
    const that = fluid.tests.writeThroughSource();
    fluid.cell.stabilize();
    const reader = that.reader;
    reader.pane = "history";
    fluid.cell.stabilize();
    assert.equal(that.state.pane, "history", "Write to the member is applied to the source");
    assert.equal(reader.pane, "history", "Member holds the written value");
    that.state.pane = "solow";
    fluid.cell.stabilize();
    assert.equal(reader.pane, "solow", "Member still follows its source after being written");
    assert.deepEqual([...fluid.tests.writeThroughSource.panes], ["intro", "history", "solow"], "Each value seen once");
    reader.region = "north";
    fluid.cell.stabilize();
    assert.deepEqual({...that.state}, {pane: "solow", region: "north"}, "Write to a member the source lacks adds it to the source");

    that.items.list[1].todo = {text: "replaced"};
    fluid.cell.stabilize();
    assert.deepEqual(that.todos.map(todo => todo.text), ["one", "replaced"], "Write to an iteration variable replaces the element of its source");
    that.destroy();
});

/** $lens **/

// A range of numbers held in a parent as {lower, upper}, or null for the whole of its bounds, viewed by its child as
// {min, max} through a lens - as for an elevation filter and its dual range input
fluid.def("fluid.tests.lensedRange", {
    $layers: "fluid.component",
    bounds: {lower: 0, upper: 100},
    filterState: null,
    // The range as seen through the lens, as read by a computation
    rangeSeen: "$compute:fluid.identity({self}.input.range)",
    input: {
        $component: {
            $layers: "fluid.component",
            minRange: "{lensedRange}.bounds.lower",
            maxRange: "{lensedRange}.bounds.upper",
            range: {
                $reactiveRoot: {min: null, max: null},
                min: "{self}.minRange",
                max: "{self}.maxRange"
            }
        }
    }
});

fluid.def("fluid.tests.lensedRange.lensed", {
    input: {
        $component: {
            range: {
                $lens: {
                    source: "{lensedRange}.filterState",
                    forward: "fluid.tests.lensedRange.toRange({0}, {self}.minRange, {self}.maxRange)",
                    backward: "fluid.tests.lensedRange.toState({0}, {self}.minRange, {self}.maxRange)"
                }
            }
        }
    }
});

fluid.tests.lensedRange.toRange = (state, min, max) => state ? {min: state.lower, max: state.upper} : {min, max};

fluid.tests.lensedRange.toState = (range, min, max) => range.min === min && range.max === max ? null : {lower: range.min, upper: range.max};

QUnit.test("A $lens laid over a reactive root relates it to its source in both directions", function (assert) {
    const that = fluid.tests.lensedRange({$layers: "fluid.tests.lensedRange.lensed"});
    fluid.cell.stabilize();
    assert.deepEqual({...that.input.range}, {min: 0, max: 100}, "Lens follows the bounds whilst the source holds no state");
    that.input.range.min = 20;
    fluid.cell.stabilize();
    assert.deepEqual(that.filterState, {lower: 20, upper: 100}, "Write beneath the lens is applied to its source through the backward arc");
    assert.deepEqual({...that.input.range}, {min: 20, max: 100}, "Lens follows its source along the forward arc");
    assert.deepEqual({...that.rangeSeen}, {min: 20, max: 100}, "Computation reading the lens is notified");
    that.filterState = {lower: 30, upper: 60};
    fluid.cell.stabilize();
    assert.deepEqual({...that.input.range}, {min: 30, max: 60}, "Write to the source is seen through the lens");
    that.input.range = {min: 0, max: 100};
    fluid.cell.stabilize();
    assert.equal(that.filterState, null, "Write of the whole lens restores the source's empty state");
    that.destroy();
});

// A source held in a resolveRoot's reactive root, reached through a reference, and viewed through two lenses in turn
fluid.def("fluid.tests.lensStore", {
    $layers: "fluid.resolveRoot",
    store: {
        $reactiveRoot: {}
    }
});

fluid.def("fluid.tests.lensChain", {
    $layers: "fluid.component",
    // The store's encoding of a set of keys as a comma-separated string
    keys: {
        $lens: {
            source: "{lensStore}.store",
            forward: "fluid.tests.lensChain.decode({0})",
            backward: "fluid.tests.lensChain.encode({0}, {lensStore}.store)"
        }
    },
    first: {
        $lens: {
            source: "{self}.keys",
            forward: "fluid.tests.lensChain.first({0})",
            backward: "fluid.tests.lensChain.withFirst({0}, {self}.keys)"
        }
    }
});

fluid.tests.lensChain.decode = store => store.keys ? Object.fromEntries(store.keys.split(",").map(key => [key, true])) : {};

fluid.tests.lensChain.encode = (keys, store) => ({...store, keys: Object.keys(keys).filter(key => keys[key]).join(",") || undefined});

fluid.tests.lensChain.first = keys => Object.keys(keys)[0] || null;

fluid.tests.lensChain.withFirst = (first, keys) => ({[first]: true, ...keys});

QUnit.test("A write through a chain of lenses reaches the site of the first lens's source", function (assert) {
    const store = fluid.tests.lensStore();
    const that = fluid.tests.lensChain();
    fluid.cell.stabilize();
    assert.deepEqual({...that.keys}, {}, "Empty store decodes to no keys");
    that.keys.b = true;
    fluid.cell.stabilize();
    assert.equal(store.store.keys, "b", "Write beneath a lens over a resolveRoot's reactive root is encoded into it");
    that.first = "a";
    fluid.cell.stabilize();
    assert.equal(store.store.keys, "a,b", "Write to a lens over a lens passes through both backward arcs");
    assert.deepEqual({...that.keys}, {a: true, b: true}, "Intermediate lens follows the store");
    store.store = {keys: "c"};
    fluid.cell.stabilize();
    assert.equal(that.first, "c", "Write to the store is seen through both lenses");
    that.destroy();
    store.destroy();
});

fluid.def("fluid.tests.siteEdgeHolder", {
    $layers: "fluid.component",
    child: {
        $component: {
            $layers: "fluid.component"
        }
    }
});

QUnit.test("Relations made from a site are keyed by its path, replaced on turnover and torn down with their component", function (assert) {
    // A relation made onto a cell which already holds a value is trusted to agree with it, and is not run until a source
    // changes - this one is fresh
    const target = fluid.cell(undefined, {name: "target"});
    const that = fluid.tests.siteEdgeHolder();
    const shadow = that.child[fluid.metadataSymbol];
    const first = fluid.cell(1, {name: "first"});
    fluid.attachSiteEdge(shadow, ["arc"], target, x => x * 10, [first]);
    assert.equal(target.get(), 10, "Relation from the site drives the target");
    assert.equal(fluid.siteEdgeKey(shadow, ["arc"]), shadow.path + ":arc", "Key is the site's path in the component tree");
    // As if the component turned over and allocated a fresh cell at the site
    const second = fluid.cell(2, {name: "second"});
    fluid.attachSiteEdge(shadow, ["arc"], target, x => x * 100, [second]);
    assert.equal(target._inEdges.length, 1, "Relation made afresh from the same site replaces the first");
    assert.equal(target.get(), 200, "Fresh relation drives the target");
    fluid.attachSiteEdge(shadow, ["other"], target, x => x + 1, [first]);
    assert.equal(target._inEdges.length, 2, "Relation from another site stands beside it");
    fluid.detachSiteEdge(shadow, ["other"]);
    assert.equal(target._inEdges.length, 1, "Relation detached by its site");
    that.destroy();
    fluid.cell.stabilize();
    assert.equal(target._inEdges.length, 0, "Relation torn down when its component is destroyed");
    second.set(3);
    assert.equal(target.get(), 200, "Target no longer follows the destroyed component's source");
});

QUnit.test("fluid.deproxyUnavailable recovers the unavailable value fronted by any proxy", function (assert) {
    const unavailable = fluid.unavailable({message: "Not here", variety: "pending"});
    assert.equal(fluid.deproxyUnavailable(unavailable), unavailable, "An unavailable value which is not a proxy is returned as it is");
    const proxy = fluid.unavailableProxy(unavailable);
    assert.ok(fluid.isUnavailable(proxy), "The proxy of an unavailable value reads as unavailable");
    assert.equal(fluid.deproxyUnavailable(proxy), unavailable, "The proxy of an unavailable value is unwrapped");
    assert.equal(fluid.deproxyUnavailable(proxy).variety, "pending", "Its members may then be read");
    const plain = {variety: "pending"};
    assert.equal(fluid.deproxyUnavailable(plain), plain, "A value which fronts no unavailable value is returned as it is");
});

// A lens viewing a store whose value may become unavailable, e.g. whilst it is being loaded
fluid.def("fluid.tests.pendingLens", {
    $layers: "fluid.component",
    range: {
        $lens: {
            source: "{lensStore}.store",
            forward: "fluid.tests.pendingLens.copy({0})",
            backward: "fluid.tests.pendingLens.copy({0})"
        }
    }
});

fluid.tests.pendingLens.copy = range => ({...range});

QUnit.test("A cell holding the proxy of a member whose material becomes unavailable can update", function (assert) {
    const store = fluid.tests.lensStore();
    store.store = {lower: 1, upper: 5};
    const that = fluid.tests.pendingLens();
    fluid.cell.stabilize();
    // A cell whose value is the proxy of the lensed member, as a cell holds the range of a dual range input. When it
    // updates, it reads the stale value of its old value should that read as unavailable
    const holder = fluid.cell(undefined, {name: "Holder of range proxy"}).computed(() => that.range);
    assert.equal(holder.get().upper, 5, "Cell holds the proxy of the member");
    store.store = fluid.unavailable({message: "Store is being loaded", variety: "pending"});
    let updated;
    try {
        updated = holder.get();
    } catch (error) {
        updated = error;
    }
    assert.ok(!(updated instanceof Error), "Cell updates without failing once the member's material is unavailable - " + updated);
    assert.ok(fluid.isUnavailable(updated), "Proxy of the member reads as unavailable");
    assert.unavailableRead(() => store.store, "Updating the cell leaves the store's own unavailable value as it was");
    assert.equal(fluid.deproxyUnavailable(updated).variety, "pending", "The unavailable value fronted by the member's proxy is recovered");
    assert.equal(fluid.peekMember(store, "store").message, "Store is being loaded",
        "The unavailable value fronted by a proxy onto the material of a component is recovered");
    store.store = {lower: 2, upper: 8};
    fluid.cell.stabilize();
    assert.equal(holder.get().upper, 8, "Cell holds the member again once its material is available");
    that.destroy();
    store.destroy();
});

// A lens which owns a single address within a store shared with other members
fluid.def("fluid.tests.addressLens", {
    $layers: "fluid.component",
    storeKey: "keys",
    keys: {
        $lens: {
            source: "{lensStore}.store",
            path: "{self}.storeKey",
            forward: "fluid.tests.addressLens.decode({0})",
            backward: "fluid.tests.addressLens.encode({0})"
        }
    }
});

fluid.tests.addressLens.decode = text => text ? Object.fromEntries(text.split(",").map(key => [key, true])) : {};
fluid.tests.addressLens.encode = keys => Object.keys(keys).filter(key => keys[key]).join(",") || fluid.deleteMarker;

QUnit.test("A lens with a path owns only its address, and writes through its registered address writer", function (assert) {
    const store = fluid.tests.lensStore();
    store.store = {keys: "a", other: "x"};
    const that = fluid.tests.addressLens();
    fluid.cell.stabilize();
    assert.deepEqual({...that.keys}, {a: true}, "Lens views the value at its address");
    const sources = [];
    const writer = fluid.siteWriterOf(that[fluid.metadataSymbol], ["keys"]);
    assert.equal(writer.key, fluid.siteEdgeKey(that[fluid.metadataSymbol], ["keys"]), "Writer registered under the lens's site key");
    const storeCell = fluid.pathToLive(store[fluid.metadataSymbol], "store");
    const watcher = fluid.cell.effect(() => {
        sources.push(fluid.cell.findFit(watcher)?.sources.slice() || []);
    }, [storeCell]);
    that.keys.b = true;
    fluid.cell.stabilize();
    assert.deepEqual(fluid.copy(store.store), {keys: "a,b", other: "x"}, "Write leaves the store's other members as they were");
    assert.ok(fluid.peek(sources).includes(writer.key), "Write carries the writer's key as its source");
    assert.equal(writer.lastWrite.value, "a,b", "Writer records its last write");
    that.keys = {};
    fluid.cell.stabilize();
    assert.deepEqual(fluid.copy(store.store), {other: "x"}, "Backward arc returning the delete marker removes the address");
    store.store = {keys: "c", other: "y"};
    fluid.cell.stabilize();
    assert.deepEqual({...that.keys}, {c: true}, "Write to the store is seen through the lens");
    watcher.dispose();
    that.destroy();
    store.destroy();
});

// queryILSelector from the root of the component tree

fluid.def("fluid.tests.queryRootTarget", {
    $layers: "fluid.component",
    value: 42
});

QUnit.test("queryILSelector may search the whole tree from its root, which holds simple components", function (assert) {
    const that = fluid.tests.queryRootTarget();
    fluid.cell.stabilize();
    // The root, and its child resolveRootComponent, are simple components, which have no availableInstance. Any
    // unavailable components elsewhere in the tree, e.g. left by other tests, are reported as unavailable values
    const results = fluid.queryILSelector(fluid.globalInstantiator.rootComponent, "fluid.tests.queryRootTarget");
    const found = results.filter(result => !fluid.isUnavailable(result));
    assert.equal(found.length, 1, "The one component matching the selector is found");
    assert.equal(found[0].value, 42, "It is the component created");
    that.destroy();
});

// A write does not make its writer depend on what it overwrites, e.g. an effect seeding a reactive root which the user
// then edits, as a form seeds the draft of its user's entries from what it is showing
fluid.def("fluid.tests.seededDraft", {
    $layers: "fluid.component",
    subject: "first",
    seed: "$compute:fluid.tests.seededDraft.seed({self}.subject)",
    draft: {
        $reactiveRoot: {}
    },
    seedDraft: "$effect:fluid.tests.seededDraft.seedDraft({self}, {self}.seed)",
    plain: null,
    seedPlain: "$effect:fluid.tests.seededDraft.seedPlain({self}, {self}.seed)"
});

fluid.tests.seededDraft.seed = subject => ({subject, comment: ""});

fluid.tests.seededDraft.runs = 0;

fluid.tests.seededDraft.seedDraft = function (that, seed) {
    ++fluid.tests.seededDraft.runs;
    that.draft = seed;
};

fluid.tests.seededDraft.seedPlain = function (that, seed) {
    that.plain = seed.subject;
};

QUnit.test("An effect writing a value does not come to depend on it", function (assert) {
    fluid.tests.seededDraft.runs = 0;
    const that = fluid.tests.seededDraft();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(that.draft), {subject: "first", comment: ""}, "Draft seeded");
    assert.equal(that.plain, "first", "Plain member seeded");
    assert.equal(fluid.tests.seededDraft.runs, 1, "Seeding effect run once");

    that.draft.comment = "Typed";
    that.plain = "Overwritten";
    fluid.cell.stabilize();
    assert.equal(that.draft.comment, "Typed", "Write beneath the seeded reactive root is held");
    assert.equal(that.plain, "Overwritten", "Write to the seeded plain member is held");
    assert.equal(fluid.tests.seededDraft.runs, 1, "Seeding effect not run again by writes to what it wrote");

    that.subject = "second";
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(that.draft), {subject: "second", comment: ""}, "Draft seeded afresh when its seed changes");
    assert.equal(that.plain, "second", "Plain member seeded afresh when its seed changes");
    that.destroy();
});

// Diagnosis of a component waiting for a layer which is not defined

fluid.def("fluid.tests.pageNeedingMixin", {
    $layers: ["fluid.component", "fluid.tests.undefinedMixin"],
    member: "from the page"
});

fluid.def("fluid.tests.pageHolder", {
    $layers: "fluid.component",
    page: {
        $component: {
            $layers: "fluid.tests.pageNeedingMixin"
        }
    }
});

QUnit.test("A component waiting for a layer which is not defined is reported as such", function (assert) {
    const holder = fluid.tests.pageHolder();
    fluid.cell.stabilize();
    const page = holder.page;
    const results = fluid.queryILSelector(holder, "fluid.tests.pageNeedingMixin");
    assert.equal(results.length, 1, "The waiting component is traversed by a query");
    assert.ok(fluid.isUnavailable(results[0]), "It is returned as unavailable, since its layers can't be resolved to match it");
    assert.equal(results[0].message, "Layer fluid.tests.undefinedMixin is not defined", "Its unavailable value says why");
    assert.throws(() => results[0].member, /Cannot access member member of component at path .*page, which is unavailable: Layer fluid.tests.undefinedMixin is not defined/,
        "Reading a member of the query's entry for it outside a computation reports why it is unavailable");
    assert.ok(fluid.isUnavailable(fluid.deproxyUnavailable(results[0])) && !fluid.isProxy(fluid.deproxyUnavailable(results[0])),
        "The entry unwraps to the component's unavailable value");
    const live = fluid.liveQueryILSelector(holder, "fluid.tests.pageNeedingMixin").get();
    assert.ok(fluid.isUnavailable(live) && !fluid.isProxy(live) && live.message === "Layer fluid.tests.undefinedMixin is not defined",
        "The live query is the component's unavailable value");

    assert.throws(() => page.member, /Cannot access member member of component at path .*page, which is unavailable: Layer fluid.tests.undefinedMixin is not defined/,
        "Reading a member of the waiting component outside a computation reports why it is unavailable, rather than reading undefined");
    assert.equal(page.then, undefined, "A member probed by generic code, e.g. by await, reads quietly");
    assert.equal(page.message, "Layer fluid.tests.undefinedMixin is not defined", "A member of the unavailable value itself may be read");

    const record = fluid.undefinedLayers().find(rec => rec.layerName === "fluid.tests.undefinedMixin");
    assert.ok(record, "The undefined layer is listed");
    assert.deepEqual(record.requiredBy, ["fluid.tests.pageNeedingMixin"], "The layer requiring it is recorded");
    assert.ok(record.componentPaths.some(path => path.endsWith("page")), "The path of the waiting component is recorded");
    assert.equal(record.imported, false, "No import supplies it");
    assert.ok(/required by layer fluid.tests.pageNeedingMixin for component at path .*page is not defined: no import or module supplies it/.test(record.message),
        "Its message names who waits for it and why it is missing");
    assert.ok(record.message.includes("foo-barBaz.vue for foo.barBaz"), "Its message explains how imported Single File Components are loaded");

    fluid.importMap["fluid.tests.undefinedMixin"] = {path: "fluid-tests-undefinedMixin.vue"};
    const imported = fluid.undefinedLayers().find(rec => rec.layerName === "fluid.tests.undefinedMixin");
    assert.ok(imported.imported && imported.message.endsWith("the file imported for it was loaded but did not define it"),
        "A layer registered for import which is still undefined is reported as not defined by its file");
    delete fluid.importMap["fluid.tests.undefinedMixin"];

    const logged = [];
    const capture = args => logged.push(args.join(" "));
    fluid.loggingEvent.addListener(capture, "testCapture", "after:describeUnavailableArgs");
    const reported = fluid.reportUndefinedLayers();
    const reportedAgain = fluid.reportUndefinedLayers();
    fluid.loggingEvent.removeListener("testCapture");
    assert.ok(reported.some(rec => rec.layerName === "fluid.tests.undefinedMixin"), "The undefined layer is reported");
    assert.ok(logged.some(line => line.includes("Layer fluid.tests.undefinedMixin, required by layer fluid.tests.pageNeedingMixin")),
        "Its report is logged");
    assert.notOk(reportedAgain.some(rec => rec.layerName === "fluid.tests.undefinedMixin"), "It is reported only once");

    fluid.def("fluid.tests.undefinedMixin", {
        mixinMember: "from the mixin"
    });
    fluid.cell.stabilize();
    assert.equal(holder.page.member, "from the page", "Once the layer is defined, the component is available");
    assert.equal(holder.page.mixinMember, "from the mixin", "The layer contributes its members");
    assert.notOk(fluid.undefinedLayers().some(rec => rec.layerName === "fluid.tests.undefinedMixin"), "The layer is no longer listed");
    holder.destroy();
});

QUnit.test("A member of an unavailable component may be read within a computation", function (assert) {
    fluid.def("fluid.tests.pageNeedingLaterMixin", {
        $layers: ["fluid.component", "fluid.tests.laterMixin"],
        member: "from the page"
    });
    const holder = fluid.tests.pageHolder({
        page: {
            $component: {
                $layers: "fluid.tests.pageNeedingLaterMixin"
            }
        }
    });
    fluid.cell.stabilize();
    const page = holder.page;
    const reader = fluid.cell(undefined, {name: "Reader of member of waiting component"}).computed(() => page.member);
    let initial;
    try {
        initial = reader.get();
        assert.ok(true, "Reading a member of the waiting component within a computation does not throw");
    } catch (e) {
        assert.ok(false, "Reading within a computation threw: " + e.message);
    }
    assert.ok(initial === undefined || fluid.isUnavailable(initial), "The member reads as not yet available");
    fluid.def("fluid.tests.laterMixin", {});
    fluid.cell.stabilize();
    assert.equal(reader.get(), "from the page", "The computation reads the member once the component is available");
    holder.destroy();
});

QUnit.test("Unavailable values logged are described as text", function (assert) {
    const unavailable = fluid.unavailable({message: "Something is missing"}, "config");
    const args = ["Failure for layer x:", unavailable, "and", fluid.unavailable({message: "Another"})];
    fluid.describeUnavailableArgs(args);
    assert.deepEqual(args.filter(arg => typeof(arg) === "string"),
        ["Failure for layer x:", "[unavailable (config): Something is missing]", "and", "[unavailable (error): Another]"],
        "Each unavailable value is preceded by its variety and message");
    assert.strictEqual(args[2], unavailable, "The value itself is kept, for inspection");

    const logged = [];
    const capture = args => logged.push([...args]);
    fluid.loggingEvent.addListener(capture, "testCapture", "after:describeUnavailableArgs");
    fluid.log(fluid.logLevel.FAIL, "Logged:", unavailable);
    fluid.loggingEvent.removeListener("testCapture");
    assert.ok(logged.some(args => args.includes("[unavailable (config): Something is missing]")), "fluid.log describes unavailable arguments");
});

// Finding which layer supplied a member

fluid.def("fluid.tests.memberBase", {
    $layers: "fluid.component",
    shared: "from the base",
    baseOnly: "from the base"
});

fluid.def("fluid.tests.memberMixin", {
    shared: "from the mixin",
    mixinOnly: "from the mixin",
    child: {
        $component: {
            childMember: "from the mixin"
        }
    }
});

fluid.def("fluid.tests.memberHost", {
    $layers: ["fluid.tests.memberBase", "fluid.tests.memberMixin"],
    shared: "from the host",
    child: {
        $component: {
            $layers: "fluid.component"
        }
    }
});

QUnit.test("The layer supplying a member may be found", function (assert) {
    const that = fluid.tests.memberHost();
    fluid.cell.stabilize();
    assert.equal(that.shared, "from the host", "A component's own definition is stronger than the layers it names");
    assert.equal(fluid.layerForMember(that, "shared"), "fluid.tests.memberHost", "The component's own layer is reported as supplying it");
    assert.equal(fluid.layerForMember(that, "mixinOnly"), "fluid.tests.memberMixin", "A member supplied by a mixin is found");
    assert.equal(fluid.layerForMember(that, "baseOnly"), "fluid.tests.memberBase", "A member supplied by a base layer is found");
    assert.equal(that.child.childMember, "from the mixin", "A mixin's configuration of a subcomponent is merged");
    assert.equal(fluid.layerForMember(that, "child.childMember"), "fluid.tests.memberMixin", "A member of a subcomponent is found by its path");
    assert.equal(fluid.layerForMember(that, "nonesuch"), undefined, "A member no layer supplies has none");
    that.destroy();
});

fluid.def("fluid.tests.liveUpgrade", {
    $layers: "fluid.component",
    flag: false,
    child: {
        $component: {
            $layers: "fluid.component",
            seen: "{fluid.tests.liveUpgrade}.flag"
        }
    }
});

QUnit.test("The remerge caused by a first write to a member explains its cause - FLUID-7032 diagnostics", function (assert) {
    const that = fluid.tests.liveUpgrade();
    fluid.cell.stabilize();
    assert.equal(that.child.seen, false, "Child reads the flag");
    const shadow = that[fluid.metadataSymbol];
    that.flag = true;
    fluid.cell.stabilize();
    assert.equal(that.child.seen, true, "Child sees the flag once written");
    const explanation = fluid.cell.explain(shadow.flatMerged);
    assert.ok(/^potentia for path .* \(set: first write to flag of component at path .*, upgrading it to live and remerging the component - see fluid.pathToLive\)$/.test(explanation[1]),
        "The remerge is explained by the first write to the member - found " + JSON.stringify(explanation));
    that.destroy();
});

fluid.def("fluid.tests.equivCompute", {
    $layers: "fluid.component",
    items: [1, 2],
    copy: {
        $compute: {
            func: list => [...list],
            args: ["{self}.items"],
            equiv: "fluid.equiv.elementwise"
        }
    },
    copyRuns: 0,
    length: "$compute:fluid.tests.equivComputeLength({self}, {self}.copy)"
});

fluid.tests.equivComputeLength = function (that, copy) {
    fluid.cell.untracked(() => that.copyRuns = fluid.unwrapProxy(that.copyRuns) + 1);
    return copy.length;
};

QUnit.test("The equiv of a $compute record cuts off a recomputation which leaves its value morally unchanged", function (assert) {
    const that = fluid.tests.equivCompute();
    fluid.cell.stabilize();
    assert.equal(that.length, 2, "Initial value computed");
    const held = fluid.unwrapProxy(that.copy);
    const runs = fluid.unwrapProxy(that.copyRuns);
    that.items = [1, 2];
    fluid.cell.stabilize();
    assert.equal(fluid.unwrapProxy(that.copy), held, "Fresh but equal items leave the identical copy held");
    assert.equal(that.length, 2, "Dependent value unchanged");
    assert.equal(fluid.unwrapProxy(that.copyRuns), runs, "Dependent computation not rerun");
    that.items = [1, 2, 3];
    fluid.cell.stabilize();
    assert.equal(that.length, 3, "A different value propagates");
    that.destroy();
});

fluid.def("fluid.tests.otherEditor", {
    $layers: "fluid.tests.editor"
});

QUnit.test("Live queries of one tree share a single traversal of it", function (assert) {
    const that = fluid.tests.editorHolder();
    const editors = fluid.liveQueryILSelector(that, "fluid.tests.editor");
    const others = fluid.liveQueryILSelector(that, "fluid.tests.otherEditor");
    const index = fluid.queryIndexFor(that);
    assert.equal(fluid.queryIndexFor(that), index, "The index of a tree is allocated once");
    assert.notEqual(fluid.queryIndexFor(that, true), index, "The index of its children alone is distinct");
    let traversals = 0;
    const originalVisit = fluid.visitComponentsForMatching;
    fluid.visitComponentsForMatching = function () {
        ++traversals;
        return originalVisit.apply(this, arguments);
    };
    try {
        that.names.push("alpha");
        that.names.push("beta");
        assert.deepEqual(fluid.tests.queryEditorNames(editors), ["alpha", "beta"], "Editors matched");
        assert.deepEqual(fluid.tests.queryEditorNames(others), [], "The other query matches none of them");
        const before = traversals;
        that.names.push("gamma");
        fluid.tests.queryEditorNames(editors);
        fluid.tests.queryEditorNames(others);
        assert.equal(traversals - before, 1, "Both queries are recomputed from a single traversal of the tree");
        assert.deepEqual(fluid.tests.queryEditorNames(editors), ["alpha", "beta", "gamma"], "The first query is up to date, in tree order");
        const othersBefore = others.get();
        that.names.push("delta");
        assert.equal(fluid.tests.queryEditorNames(others).length, 0, "The other query still matches nothing");
        assert.equal(others.get(), othersBefore, "and delivers the identical list, since its matches are unchanged");
    } finally {
        fluid.visitComponentsForMatching = originalVisit;
    }
    that.destroy();
});

// $transient, debounce and $oldValue - see a-scratch/reports/transient-state.md

fluid.def("fluid.tests.transientHolder", {
    $layers: "fluid.component",
    drag: {$transient: null},
    scratch: {$transient: {count: 0}},
    timer: {
        $transient: null,
        dispose: "fluid.tests.transientDisposed"
    },
    flag: false,
    readerRuns: 0,
    // A computation reading the flag, which must not be rerun by writes to the transient members
    reader: "$compute:fluid.tests.transientReader({self}, {self}.flag)"
});

fluid.tests.transientDisposals = [];
fluid.tests.transientDisposed = value => fluid.tests.transientDisposals.push(value);
fluid.tests.transientReader = function (that, flag) {
    fluid.cell.untracked(() => that.readerRuns = fluid.unwrapProxy(that.readerRuns) + 1);
    return flag;
};

QUnit.test("A $transient member holds state outside the reactive graph", function (assert) {
    fluid.tests.transientDisposals.length = 0;
    const that = fluid.tests.transientHolder();
    fluid.cell.stabilize();
    const shadow = that[fluid.metadataSymbol];
    assert.equal(that.drag, null, "Initial value read");
    assert.deepEqual(fluid.unwrapProxy(that.scratch), {count: 0}, "Initial object value read");
    const instance = shadow.computer._value;
    const runs = fluid.unwrapProxy(that.readerRuns);
    that.drag = {startPos: 10};
    that.scratch.count = 3;
    fluid.cell.stabilize();
    assert.deepEqual(that.drag, {startPos: 10}, "Written value read back");
    assert.equal(that.scratch.count, 3, "Value mutated in place");
    assert.equal(shadow.computer._value, instance, "A write to a $transient member does not remerge its component");
    assert.notOk("drag" in shadow.liveLayer, "Nor raise it into the live layer");
    assert.equal(fluid.unwrapProxy(that.readerRuns), runs, "Nor rerun any computation");
    fluid.tests.transientHolder.other = fluid.tests.transientHolder();
    const other = fluid.tests.transientHolder.other;
    fluid.cell.stabilize();
    assert.equal(other.scratch.count, 0, "Each instance has its own copy of the initial value");
    other.destroy();

    // A turnover of the component keeps the state
    that.flag = true;
    fluid.cell.stabilize();
    assert.notEqual(shadow.computer._value, instance, "The component turned over");
    assert.deepEqual(that.drag, {startPos: 10}, "The $transient value survives turnover");

    that.timer = 1;
    that.timer = 2;
    assert.deepEqual(fluid.tests.transientDisposals, [1], "The value overwritten is disposed");
    that.destroy();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.tests.transientDisposals, [1, 2], "The value held is disposed with its component");
});

fluid.def("fluid.tests.debouncedEffect", {
    $layers: "fluid.component",
    value: 0,
    apply: {
        $effect: {
            func: value => fluid.tests.debouncedEffect.runs.push(value),
            args: ["{self}.value"],
            debounce: 30
        }
    }
});

// The runs of the effect - held outside the component, whose own material is never mutated in place
fluid.tests.debouncedEffect.runs = [];

QUnit.test("A debounced effect runs once its arguments have rested, with their latest values", async function (assert) {
    const runs = fluid.tests.debouncedEffect.runs;
    runs.length = 0;
    const that = fluid.tests.debouncedEffect();
    fluid.cell.stabilize();
    that.value = 1;
    fluid.cell.stabilize();
    that.value = 2;
    fluid.cell.stabilize();
    assert.deepEqual(runs, [], "No run whilst the arguments are changing");
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.deepEqual(runs, [2], "A single run with the latest value once they have rested");
    that.value = 3;
    fluid.cell.stabilize();
    that.destroy();
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.deepEqual(runs, [2], "A run pending as its component is destroyed is cancelled");
});

fluid.def("fluid.tests.oldValueReducer", {
    $layers: "fluid.component",
    key: "a",
    shown: "$compute:fluid.tests.accumulateShown({$oldValue}, {self}.key)",
    transition: "$compute:fluid.tests.transition({$oldValue}, {self}.key)"
});

fluid.tests.accumulateShown = (old, key) => old?.[key] ? old : {...old, [key]: true};
fluid.tests.transition = (old, key) => ({from: old?.to, to: key});

QUnit.test("A $compute may build on its own previous result through {$oldValue}", function (assert) {
    const that = fluid.tests.oldValueReducer();
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(that.shown), {a: true}, "First result built from no previous value");
    assert.deepEqual(fluid.unwrapProxy(that.transition), {from: undefined, to: "a"}, "First transition has no origin");
    that.key = "b";
    fluid.cell.stabilize();
    assert.deepEqual(fluid.unwrapProxy(that.shown), {a: true, b: true}, "Accumulated from the previous result");
    assert.deepEqual(fluid.unwrapProxy(that.transition), {from: "a", to: "b"}, "Transition from the previous value");
    const shown = fluid.unwrapProxy(that.shown);
    that.key = "a";
    fluid.cell.stabilize();
    assert.equal(fluid.unwrapProxy(that.shown), shown, "A reducer returning its previous result keeps its identity");
    that.destroy();
});

/*** Options targeted at an injected site refine its target - see a-scratch/reports/injected-site-refinement.md ***/

fluid.def("fluid.tests.refine.first", {
    $layers: "fluid.component",
    view: {
        $component: {
            $layers: "fluid.component",
            colour: "red",
            size: 1
        }
    }
});

fluid.def("fluid.tests.refine.umbrella", {
    $layers: "fluid.component",
    first: {
        $component: {
            $layers: "fluid.tests.refine.first"
        }
    },
    // The umbrella borrows the view of its subcomponent
    view: "{first}.view",
    note: "from the umbrella"
});

QUnit.test("Options targeted at an injected site refine the component injected there", function (assert) {
    const that = fluid.tests.refine.umbrella({view: {$component: {colour: "blue"}}});
    fluid.cell.stabilize();
    assert.equal(that.view, that.first.view, "The view is still borrowed - the options did not displace the reference");
    assert.equal(that.first.view.colour, "blue", "The options are merged into the component injected");
    assert.equal(that.first.view.size, 1, "Alongside its own");
    assert.equal(that.view.colour, "blue", "And read so through the injected site");
    const source = fluid.get(that.first.view[fluid.metadataSymbol].layerMap, ["colour", fluid.metadataSymbol, "source"]);
    assert.ok(/^distribution from .*\.view/.test(source), "The layer map says where the refinement came from: " + source);
    that.destroy();
});

QUnit.test("Options naming $layers at an injected site construct a fresh component there", function (assert) {
    const that = fluid.tests.refine.umbrella({view: {$component: {$layers: "fluid.component", colour: "green"}}});
    fluid.cell.stabilize();
    assert.notEqual(that.view, that.first.view, "A fresh component displaces the reference");
    assert.equal(that.view.colour, "green", "Constructed from the options");
    assert.equal(that.first.view.colour, "red", "The subcomponent's view is untouched");
    that.destroy();
});

QUnit.test("A refinement is retracted with its injecting site, and resolves references where it was written", function (assert) {
    // A target outside the injecting component, reached by a global reference
    const target = fluid.tests.refine.first();
    fluid.cell.stabilize();
    const targetPath = target[fluid.metadataSymbol].path;
    const injecting = fluid.tests.refine.umbrella({
        first: null,
        view: "{/" + targetPath + "}.view"
    });
    fluid.cell.stabilize();
    assert.equal(target.view.colour, "red", "No refinement is written by a bare injection");
    injecting.destroy();

    const refining = fluid.tests.refine.umbrella({
        first: null,
        view: {$component: {colour: "{umbrella}.note"}}
    });
    fluid.cell.stabilize();
    const refinedView = fluid.peekMember(refining, "view");
    assert.ok(fluid.isUnavailable(refinedView) || refinedView === undefined || !refinedView.colour,
        "With no reference to inject, a refinement has no target - nothing is constructed from options naming no layers");
    refining.destroy();

    fluid.def("fluid.tests.refine.reaching", {
        $layers: "fluid.component",
        note: "from the reaching component",
        view: "{/" + targetPath + "}.view"
    });
    const reaching = fluid.tests.refine.reaching({view: {$component: {colour: "{reaching}.note"}}});
    fluid.cell.stabilize();
    assert.equal(target.view.colour, "from the reaching component", "A refinement reaches a target anywhere, its references "
        + "resolved where they were written");
    reaching.destroy();
    fluid.cell.stabilize();
    assert.equal(target.view.colour, "red", "Destroying the injecting site retracts its refinement, and the target remerges");
    target.destroy();
});

QUnit.test("Refinements from several sites are ordered by path, and stand against the target's own options", function (assert) {
    const target = fluid.tests.refine.first({view: {$component: {size: 5}}});
    fluid.cell.stabilize();
    const targetPath = target[fluid.metadataSymbol].path;
    fluid.def("fluid.tests.refine.site", {
        $layers: "fluid.component",
        view: "{/" + targetPath + "}.view"
    });
    const a = fluid.tests.refine.site({view: {$component: {colour: "amber", size: 7}}});
    const b = fluid.tests.refine.site({view: {$component: {colour: "blue"}}});
    fluid.cell.stabilize();
    const [first, second] = [a, b].sort((x, y) => x[fluid.metadataSymbol].path < y[fluid.metadataSymbol].path ? -1 : 1);
    assert.equal(target.view.colour, second === b ? "blue" : "amber", "The refinement from the later path is the stronger");
    assert.equal(target.view.size, 7, "A refinement is stronger than the options the target was constructed with");
    target.view.size = 9;
    fluid.cell.stabilize();
    assert.equal(target.view.size, 9, "But weaker than a live write");
    first.destroy();
    second.destroy();
    target.destroy();
});

QUnit.test("A refinement of a value which is not a component is unavailable", function (assert) {
    fluid.def("fluid.tests.refine.notComponent", {
        $layers: "fluid.component",
        plain: "a value",
        view: "{self}.plain"
    });
    const that = fluid.tests.refine.notComponent({view: {$component: {colour: "blue"}}});
    fluid.cell.stabilize();
    const view = fluid.unwrapProxy ? fluid.unwrapProxy(that).view : that.view;
    assert.ok(fluid.isUnavailable(fluid.deSignal(view)) || fluid.isUnavailable(view), "The member is unavailable");
    that.destroy();
});
