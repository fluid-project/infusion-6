/* global QUnit */

"use strict";

fluid.setLogging(true);

fluid.registerNamespace("fluid.tests.ptf");

QUnit.module("Fluid PTF Tests");

QUnit.config.reorder = false;

const qs = (sel, parent) => (parent || document).querySelector(sel);

/**
 * Load an SFC from text and await the definition of its layer.
 * @param {String} layerName - The name of the layer defined by the SFC
 * @param {String} text - The text of the SFC
 * @return {Promise<Boolean>} Resolves to `true` once the layer is defined
 */
fluid.tests.ptf.loadSFCText = function (layerName, text) {
    fluid.loadSFCText(layerName, text);
    const injDone = fluid.subscribeDocToInjections(layerName, document);
    return fluid.cell.waitFor(injDone).then(() => fluid.cell.settle()).then(() => !fluid.isUnavailable(fluid.def(layerName)));
};

fluid.tests.ptf.counterSFC = `<script>
fluid.def("fluid.tests.ptf.counter", {
    text: "Initial text",
    count: 0,
    increment: {
        $method: {
            args: "{self}",
            func: self => self.count++
        }
    }
});
</script>
<template><div class="ptf-counter"><span class="ptf-text">@{text}</span><span class="ptf-count">@{count}</span></div></template>
`;

QUnit.test("Encode and decode round trip", function (assert) {
    const parts = [{
        kind: "layer",
        contentType: "text/javascript",
        filename: "fluid.tests.layer",
        body: "fluid.def(\"fluid.tests.layer\", {});\n"
    }, {
        kind: "potentia",
        contentType: "application/json",
        filename: "/",
        body: "{\"value\": \"--ptf-boundary-\"}\n"
    }];
    const text = fluid.ptf.encode(parts);
    assert.ok(fluid.ptf.isPTF(text), "Encoded text is recognised as PTF");
    assert.ok(text.startsWith("MIME-Version: 1.0\nContent-Type: multipart/mixed; boundary=\"ptf-boundary-"), "Encoded text begins with MIME headers");
    const decoded = fluid.ptf.decode(text);
    assert.deepEqual(decoded.map(({kind, contentType, filename, body}) => ({kind, contentType, filename, body})), parts, "Parts decoded");

    const crlf = fluid.ptf.decode(text.replace(/\n/g, "\r\n"));
    assert.deepEqual(crlf.map(part => part.body), parts.map(part => part.body), "CRLF document decoded to same bodies");
});

// Text which a transport treating it as plain-text mail would damage - long lines, lines beginning with spaces, ">",
// "." or "From ", trailing whitespace, "=", characters beyond ASCII, and a long string within JSON
fluid.tests.ptf.awkwardText = "// A comment long enough that a transport wrapping lines at seventy-six characters would break it in two\n" +
    "fluid.def(\"fluid.tests.awkward\", {\n" +
    "    note: \"Grüße = greetings, naïve 😀\", \t\n" +
    "> quoted\n.dot\nFrom here\n\ttabbed  \n" +
    "    tags: \"air force, cargo plane, aircraft, airplane, army, engine, flight, fly, military, navy, technology\"\n" +
    "    " + "x".repeat(200) + "\n" +
    "});\n";

/**
 * Damage text as the transport of a PTF document pasted into a message did - as plain-text mail is written in
 * format=flowed (RFC 3676), but with the trailing spaces marking its soft line breaks lost: each line longer than 76
 * characters wrapped at its last space within them, each line beginning with a space, ">" or "From " stuffed with a
 * space, trailing whitespace stripped, and lines ended with CRLF
 * @param {String} text - The text
 * @return {String} The text, damaged
 */
fluid.tests.ptf.mangle = function (text) {
    const wrapped = text.split("\n").flatMap(line => {
        const lines = [];
        let rest = line;
        while (rest.length > 76 && rest.lastIndexOf(" ", 76) > 0) {
            const at = rest.lastIndexOf(" ", 76);
            lines.push(rest.substring(0, at));
            rest = rest.substring(at + 1);
        }
        lines.push(rest);
        return lines;
    });
    return wrapped.map(line => /^( |>|From )/.test(line) ? " " + line : line).map(line => line.replace(/[ \t]+$/, "")).join("\r\n");
};

QUnit.test("Quoted-printable round trip", function (assert) {
    const text = fluid.tests.ptf.awkwardText;
    const encoded = fluid.ptf.encodeQuotedPrintable(text);
    assert.equal(fluid.ptf.decodeQuotedPrintable(encoded), text, "Text decoded as it was");
    const lines = encoded.split("\n");
    assert.ok(lines.every(line => line.length <= fluid.ptf.transportLineWidth), "No line is longer than " + fluid.ptf.transportLineWidth);
    assert.ok(lines.every(line => !/^( |\t|>|\.|From )/.test(line) && !/[ \t]$/.test(line)),
        "No line begins with anything a transport might stuff, nor ends with whitespace");
    assert.ok(/^[\x20-\x7e]*$/.test(encoded.replace(/\n/g, "")), "Only printable ASCII is written");
    assert.equal(fluid.ptf.decodeQuotedPrintable(encoded.split("\n").map(line => line + "  ").join("\n")), text,
        "Whitespace a transport added at the ends of lines is disregarded");
});

QUnit.test("A document encoded for transport survives a transport which treats it as plain-text mail", function (assert) {
    const parts = [{
        // A layer whose name is long enough that its Content-Disposition header must be folded
        kind: "layer", contentType: "text/javascript", filename: "fluid.tests.anAwkwardLayerWithALongishName", body: fluid.tests.ptf.awkwardText
    }, {
        kind: "component", filename: "shape:8Z7UPKFiVHcYx4fqFC5-E", parts: [{
            kind: "live", contentType: "application/json", filename: "/",
            body: JSON.stringify({tags: "air force, cargo plane, aircraft, airplane, army, engine, flight, fly, military, navy"}, null, 4)
        }]
    }];
    const preamble = "This is a Potentia Transmission Format (PTF) document holding tldraw shapes together with the layers and potentia of the Infusion components they host.";
    const text = fluid.ptf.encodeForTransport(parts, preamble);
    assert.ok(text.includes(";\n filename=\"fluid.tests.anAwkwardLayerWithALongishName\""), "A long header is folded");
    assert.ok(text.split("\n").every(line => line.length <= fluid.ptf.transportLineWidth), "No line of the document is longer than " + fluid.ptf.transportLineWidth);
    const plain = parts => parts.map(({kind, contentType, filename, body, parts}) => parts ? {kind, filename, parts: plain(parts)} : {kind, contentType, filename, body});
    const decoded = fluid.ptf.decode(fluid.tests.ptf.mangle(text));
    assert.deepEqual(plain(decoded.map(part => part.parts ? {...part, contentType: undefined} : part)), plain(parts),
        "Every part decoded as it was, after the document was wrapped, stuffed, stripped and given CRLF line endings");
    assert.deepEqual(JSON.parse(decoded[1].parts[0].body), JSON.parse(parts[1].parts[0].body), "The JSON part parses");

    const unprotected = fluid.ptf.decode(fluid.tests.ptf.mangle(fluid.ptf.encode(parts, preamble)));
    assert.notEqual(unprotected[0].body, parts[0].body, "Whereas a document encoded plainly is damaged by the same transport");
});

QUnit.test("Nested multipart round trip", function (assert) {
    const inner = [{kind: "potentia", contentType: "application/json", filename: "/", body: "{}"}];
    const text = fluid.ptf.encode([
        {kind: "tldraw", contentType: "application/json", filename: "content", body: "[1]"},
        {kind: "component", filename: "shape:a", parts: inner},
        {kind: "component", filename: "shape:b", parts: inner}
    ]);
    const decoded = fluid.ptf.decode(text);
    assert.equal(decoded.length, 3, "Three outer parts decoded");
    assert.equal(decoded[0].body, "[1]", "Plain part decoded");
    assert.equal(decoded[1].contentType, "multipart/mixed", "Nested part has multipart content type");
    assert.deepEqual(decoded.slice(1).map(part => part.filename), ["shape:a", "shape:b"], "Nested part filenames decoded");
    decoded.slice(1).forEach(part => {
        assert.deepEqual(part.parts.map(({kind, contentType, filename, body}) => ({kind, contentType, filename, body})), inner,
            "Nested parts decoded");
    });
});

QUnit.test("Decode hand-written document", function (assert) {
    const text = `MIME-Version: 1.0
Content-Type: multipart/mixed;
    boundary=simple

--simple
Content-Type: application/json
Content-Disposition: attachment; filename="/child"
Content-Description: Live

{"a": 1}
--simple--
Trailing epilogue
`;
    const decoded = fluid.ptf.decode(text);
    assert.equal(decoded.length, 1, "One part decoded across folded header and unquoted boundary");
    assert.equal(decoded[0].kind, "live", "Kind decoded from Content-Description");
    assert.equal(decoded[0].filename, "/child", "Filename decoded");
    assert.deepEqual(JSON.parse(decoded[0].body), {a: 1}, "Body decoded");
    assert.ok(!fluid.ptf.isPTF("<b>Some html</b>"), "Arbitrary text not recognised as PTF");
    assert.ok(fluid.isUnavailable(fluid.ptf.decode("Some text")), "Decoding arbitrary text produces unavailable value");

    // FLUID-7024 - material preceding the document, e.g. a covering message, is tolerated
    const covered = "Here is my component, please paste it into your canvas:\r\n\r\n" + text.replace(/\n/g, "\r\n");
    assert.ok(fluid.ptf.isPTF(covered), "Document preceded by other material is recognised as PTF");
    assert.deepEqual(fluid.ptf.decode(covered).map(part => [part.kind, part.filename, part.body]),
        decoded.map(part => [part.kind, part.filename, part.body]), "Document preceded by other material decoded as before");
    assert.ok(!fluid.ptf.isPTF("MIME-Version: 1.0\nContent-Type: text/plain\n\nHello"), "Document which is not multipart not recognised");
});

fluid.tests.ptf.globalFunc = function (a) {
    return a + 1;
};

QUnit.test("Layer rendering as JavaScript", function (assert) {
    const def = {
        $layers: "fluid.component",
        "quoted-key": [1, "two", null, {nested: true}],
        empty: {},
        arrow: x => x * 2,
        classic: function (x) {
            return x * 3;
        },
        shorthand(x) {
            return x * 4;
        }
    };
    const text = fluid.layerToJavaScript("fluid.tests.ptf.rendered", def);
    const captured = {};
    new Function("fluid", text)({
        def: (layerName, layer) => {
            captured[layerName] = layer;
        }
    });
    const rendered = captured["fluid.tests.ptf.rendered"];
    assert.deepEqual(rendered["quoted-key"], def["quoted-key"], "Array and quoted key rendered");
    assert.deepEqual(rendered.empty, {}, "Empty object rendered");
    assert.equal(rendered.$layers, "fluid.component", "String rendered");
    assert.equal(rendered.arrow(1), 2, "Arrow function rendered");
    assert.equal(rendered.classic(1), 3, "Function expression rendered");
    assert.equal(rendered.shorthand(1), 4, "Method shorthand rendered");
});

fluid.def("fluid.tests.ptf.literals", {
    $layers: "fluid.component",
    escaped: "\\{escaped}",
    price: "\\$5.00",
    text: "plain",
    reference: "{self}.escaped"
});

QUnit.test("Literal strings beginning with a brace or dollar survive transmission", async function (assert) {
    const that = fluid.tests.ptf.literals();
    fluid.cell.stabilize();
    assert.equal(that.escaped, "{escaped}", "Escaped configuration is literal in the source component");
    // Written at runtime, these are values rather than configuration, and are held literally
    that.text = "{\"a\": 1}";
    that.price = "$6.00";
    fluid.cell.stabilize();

    const def = fluid.readLayer("fluid.tests.ptf.literals").get().raw;
    const captured = {};
    new Function("fluid", fluid.layerToJavaScript("fluid.tests.ptf.literals", def))({
        def: (layerName, layer) => {
            captured[layerName] = layer;
        }
    });
    assert.equal(captured["fluid.tests.ptf.literals"].escaped, "\\{escaped}", "Escape preserved when the layer is rendered as JavaScript");

    const text = fluid.ptf.componentToPTF(that).replaceAll("fluid.tests.ptf.literals", "fluid.tests.ptf.literalsCopy");
    const {that: copy, unresolved} = await fluid.ptf.instantiate(text);
    assert.deepEqual(unresolved, [], "All parts applied");
    assert.equal(copy.escaped, "{escaped}", "Escaped configuration literal after transmission");
    assert.equal(copy.reference, "{escaped}", "Reference still resolved after transmission");
    assert.equal(copy.text, "{\"a\": 1}", "Live value beginning with a brace literal after transmission");
    assert.equal(copy.price, "$6.00", "Live value beginning with a dollar literal after transmission");
    that.destroy();
    copy.destroy();
});

QUnit.test("Layer MIME types and SFC tag layer", async function (assert) {
    fluid.def("fluid.tests.ptf.jsLayer", {
        $layers: "fluid.component",
        value: 1
    });
    assert.equal(fluid.layerMimeType("fluid.tests.ptf.jsLayer"), "text/javascript", "JavaScript layer");
    assert.equal(fluid.layerMimeType("{fluid-tests-component-1}.value"), "application/json", "Live layer");

    // An SFC without template whose $layers is written explicitly, and after another member
    const plainSFC = `<script>
fluid.def("fluid.tests.ptf.plain", {
    value: 2,
    $layers: "fluid.component"
});
</script>`;
    const loaded = await fluid.tests.ptf.loadSFCText("fluid.tests.ptf.plain", plainSFC);
    assert.ok(loaded, "Plain SFC loaded");
    assert.deepEqual(fluid.def("fluid.tests.ptf.plain").$layers, ["fluid.sfcLayer", "fluid.component"], "Tag layer added to explicit $layers");
    assert.equal(fluid.def("fluid.tests.ptf.plain").value, 2, "Remainder of definition intact");
    assert.equal(fluid.layerMimeType("fluid.tests.ptf.plain"), "text/x-vue", "SFC layer without template");

    // An SFC whose layer derives from another SFC's layer - the tag layer must precede it to give a consistent C3 linearization
    const derivedSFC = `<script>
fluid.def("fluid.tests.ptf.derived", {
    $layers: "fluid.tests.ptf.plain",
    extra: 3
});
</script>`;
    const derivedLoaded = await fluid.tests.ptf.loadSFCText("fluid.tests.ptf.derived", derivedSFC);
    assert.ok(derivedLoaded, "Derived SFC loaded");
    assert.deepEqual(fluid.def("fluid.tests.ptf.derived").$layers, ["fluid.sfcLayer", "fluid.tests.ptf.plain"],
        "Tag layer precedes SFC-derived parent layer");
    const derived = fluid.tests.ptf.derived();
    assert.notOk(fluid.isUnavailable(derived), "Component derived from SFC layer instantiates");
    assert.equal(derived.value, 2, "Member inherited from SFC parent layer");
    assert.equal(derived.extra, 3, "Own member of derived SFC layer");
    derived.destroy();

    // An empty definition with a template requires $layers, and its view's $layers and template, to be added to it
    const emptySFC = `<script>
fluid.def("fluid.tests.ptf.empty", {});
</script>
<template><div class="ptf-empty">Empty</div></template>`;
    const emptyLoaded = await fluid.tests.ptf.loadSFCText("fluid.tests.ptf.empty", emptySFC);
    assert.ok(emptyLoaded, "SFC with empty definition loaded");
    assert.deepEqual(fluid.def("fluid.tests.ptf.empty"), {
        $layers: ["fluid.sfcLayer", "fluid.component"],
        view: {
            $component: {
                $layers: ["fluid.sfcTemplateViewComponent"],
                template: {sfcLayer: "fluid.tests.ptf.empty"}
            }
        }
    }, "Empty definition augmented with $layers and its view's $layers and template");

    // A definition which already configures its view has its template added alongside its own members
    const viewSFC = `<script>
fluid.def("fluid.tests.ptf.ownView", {
    view: {
        $component: {
            elideParent: false
        }
    }
});
</script>
<template><div class="ptf-own-view">Own view</div></template>`;
    const viewLoaded = await fluid.tests.ptf.loadSFCText("fluid.tests.ptf.ownView", viewSFC);
    assert.ok(viewLoaded, "SFC with view configuration loaded");
    assert.deepEqual(fluid.def("fluid.tests.ptf.ownView").view.$component, {
        $layers: ["fluid.sfcTemplateViewComponent"],
        elideParent: false,
        template: {sfcLayer: "fluid.tests.ptf.ownView"}
    }, "Existing view configuration augmented with its $layers and template");

    const counterLoaded = await fluid.tests.ptf.loadSFCText("fluid.tests.ptf.counter", fluid.tests.ptf.counterSFC);
    assert.ok(counterLoaded, "Counter SFC loaded");
    assert.deepEqual(fluid.def("fluid.tests.ptf.counter").$layers, ["fluid.sfcLayer", "fluid.component"],
        "Tag layer added to component");
    assert.deepEqual(fluid.def("fluid.tests.ptf.counter").view.$component.$layers, ["fluid.sfcTemplateViewComponent"],
        "Template layer added to component's view");
    assert.equal(fluid.layerMimeType("fluid.tests.ptf.counter"), "text/x-vue", "SFC layer with template");
});

QUnit.test("SFC component transmitted and reconstructed", async function (assert) {
    const container = qs(".container");
    const that = fluid.tests.ptf.counter({container, text: "User text"});
    fluid.cell.stabilize();
    that.increment();
    fluid.cell.stabilize();
    assert.equal(qs(".ptf-count", container).textContent, "1", "Source component rendered updated count");

    const parts = fluid.ptf.componentToParts(that);
    assert.deepEqual(parts.map(part => [part.kind, part.filename, part.contentType]), [
        ["layer", "fluid.tests.ptf.counter", "text/x-vue"],
        ["potentia", "/", "application/json"],
        ["live", "/", "application/json"]
    ], "Expected parts assembled");
    assert.equal(parts[0].body, fluid.tests.ptf.counterSFC, "SFC text transmitted verbatim");
    assert.deepEqual(JSON.parse(parts[1].body), {$layers: ["fluid.tests.ptf.counter"], text: "User text"}, "User potentia transmitted without container");
    assert.deepEqual(JSON.parse(parts[2].body), {count: 1}, "Live layer transmitted");

    // Rename the layer throughout the document so that reconstruction must register it afresh
    const text = fluid.ptf.componentToPTF(that).replaceAll("fluid.tests.ptf.counter", "fluid.tests.ptf.counterCopy");
    const target = qs(".target-container");
    const {that: copy, unresolved} = await fluid.ptf.instantiate(text, {potentia: {container: target}});
    assert.deepEqual(unresolved, [], "All parts applied");
    assert.equal(fluid.layerMimeType("fluid.tests.ptf.counterCopy"), "text/x-vue", "Transmitted layer registered as SFC");
    assert.equal(copy.text, "User text", "User potentia reconstructed");
    assert.equal(copy.count, 1, "Live state reconstructed");
    assert.equal(qs(".ptf-text", target).textContent, "User text", "Reconstructed component rendered text");
    assert.equal(qs(".ptf-count", target).textContent, "1", "Reconstructed component rendered count");
    copy.increment();
    fluid.cell.stabilize();
    assert.equal(qs(".ptf-count", target).textContent, "2", "Reconstructed component responds");
    assert.equal(that.count, 1, "Source component unaffected");
    that.destroy();
    copy.destroy();
});

// FLUID-7024 - a host, e.g. the tldraw demo, may await the definition of a transmitted layer before
// constructing anything from it, so registering its part must define it without any component demanding it
QUnit.test("Transmitted SFC layer defined on registration", async function (assert) {
    const layerName = "fluid.tests.ptf.undemanded";
    const body = fluid.tests.ptf.counterSFC.replaceAll("fluid.tests.ptf.counter", layerName);
    fluid.ptf.registerLayerParts([{kind: "layer", contentType: "text/x-vue", filename: layerName, body}]);
    const docEffect = fluid.readSFC(layerName).docInjectEffects.get(document);
    assert.ok(docEffect, "SFC bound into the default document on registration");
    await fluid.cell.waitFor(docEffect.injDone);
    await fluid.cell.settle();
    assert.equal(fluid.layerRecToUnavailable(fluid.readLayer(layerName).get()), null, "Layer defined without being demanded");
});

QUnit.test("Text of a JavaScript layer part, including its free functions, transmitted verbatim", function (assert) {
    const layerName = "fluid.tests.ptf.jsWithFunctions";
    const plain = `fluid.def("${layerName}", {
    $layers: "fluid.component",
    total: "$compute:fluid.tests.ptf.jsWithFunctions.sum({self}.values)",
    values: [1, 2, 3]
});

// A free function referred to by name, which a rendering of the definition would lose
fluid.tests.ptf.jsWithFunctions.sum = values => values.reduce((a, b) => a + b, 0);
`;
    const provenance = {model: "test-model", prompt: "Sum\n  the values", datestamp: "2026-10-23T12:00:00.000Z"};
    const body = fluid.writeJSProvenance(plain, provenance);
    assert.ok(body.endsWith("// <provenance>\n//     <model>test-model</model>\n//     <prompt>Sum\n//   the values</prompt>\n"
        + "//     <datestamp>2026-10-23T12:00:00.000Z</datestamp>\n// </provenance>\n"), "Provenance written in line comments");
    assert.deepEqual(fluid.readJSProvenance(body), provenance, "Provenance read back from comments");
    const rewritten = fluid.writeJSProvenance(body, {model: "other-model"});
    assert.deepEqual(fluid.readJSProvenance(rewritten), {model: "other-model"}, "Provenance in comments replaced");
    assert.equal(rewritten.match(/<provenance>/g).length, 1, "Existing comments replaced rather than added to");
    assert.equal(fluid.readJSProvenance(plain), null, "No provenance read from layer without it");

    const part = {kind: "layer", contentType: "text/javascript", filename: layerName, body};
    assert.deepEqual(fluid.ptf.readLayerProvenance(part), provenance, "Provenance read from layer part by its type");
    fluid.ptf.registerLayerPart(part);
    const that = fluid.tests.ptf.jsWithFunctions();
    assert.equal(that.total, 6, "Layer registered with its free function");
    assert.deepEqual(fluid.ptf.layerToPart(layerName), part, "Layer transmitted as the text it was registered from");
    assert.equal(fluid.ptf.componentToParts(that)[0].body, body, "Text transmitted with component");
    assert.equal(fluid.history.layerSource(layerName).body, body, "Text recorded as the layer's source for its history");
    that.destroy();

    // Redefining the layer by other means renders it afresh from its definition
    fluid.def(layerName, {$layers: "fluid.component", values: [4]});
    const rendered = fluid.ptf.layerToPart(layerName).body;
    assert.ok(rendered.includes("values: [") && !rendered.includes(".sum ="), "Layer redefined directly rendered from its definition");
    fluid.deleteLayer(layerName);
});

QUnit.test("Provenance of an SFC written, read, and carried through its loading and transmission", async function (assert) {
    const layerName = "fluid.tests.ptf.provenanced";
    const plain = fluid.tests.ptf.counterSFC.replaceAll("fluid.tests.ptf.counter", layerName);
    assert.equal(fluid.readSFCProvenance(plain), null, "No provenance read from an SFC without a block");
    const provenance = {model: "test-model", prompt: "Make a <counter> & \"show\" it\nplease", datestamp: "2026-10-23T12:00:00.000Z"};
    const body = fluid.writeSFCProvenance(plain, provenance);
    assert.ok(body.startsWith(plain.trimEnd()), "Provenance block appended to the SFC's existing text");
    assert.ok(body.includes("<prompt>Make a &lt;counter&gt; &amp; \"show\" it\nplease</prompt>"), "Prompt escaped as text");
    assert.deepEqual(fluid.readSFCProvenance(body), provenance, "Provenance read back");
    const rewritten = fluid.writeSFCProvenance(body, {model: "other-model"});
    assert.deepEqual(fluid.readSFCProvenance(rewritten), {model: "other-model"}, "Provenance replaced, omitting absent fields");
    assert.equal(rewritten.match(/<provenance>/g).length, 1, "Existing block replaced rather than added to");

    const loaded = await fluid.tests.ptf.loadSFCText(layerName, body);
    assert.ok(loaded, "SFC holding a provenance block loaded");
    const container = qs(".container");
    const that = fluid.tests.ptf.provenanced({container, text: "Provenanced"});
    fluid.cell.stabilize();
    assert.equal(qs(".ptf-text", container).textContent, "Provenanced", "Component rendered from SFC holding a provenance block");
    assert.equal(container.querySelectorAll("provenance").length, 0, "Provenance block not rendered");
    const parts = fluid.ptf.componentToParts(that);
    assert.equal(parts[0].body, body, "SFC text including its provenance block transmitted verbatim");
    that.destroy();
});

QUnit.test("JavaScript component with subcomponent transmitted and reconstructed", async function (assert) {
    fluid.def("fluid.tests.ptf.jsChild", {
        $layers: "fluid.component",
        doubled: {
            $compute: {
                func: x => x * 2,
                args: "{self}.value"
            }
        }
    });
    fluid.def("fluid.tests.ptf.jsParent", {
        $layers: "fluid.component",
        child: {
            $component: {
                $layers: "fluid.tests.ptf.jsChild",
                value: 1
            }
        }
    });
    const that = fluid.tests.ptf.jsParent({extra: {deep: [1, 2]}});
    fluid.cell.stabilize();
    fluid.setForComponent(that.child, "value", 5);
    fluid.cell.stabilize();
    assert.equal(that.child.doubled, 10, "Source subcomponent updated");

    const parts = fluid.ptf.componentToParts(that);
    assert.deepEqual(parts.map(part => [part.kind, part.filename, part.contentType]), [
        ["layer", "fluid.tests.ptf.jsParent", "text/javascript"],
        ["layer", "fluid.tests.ptf.jsChild", "text/javascript"],
        ["potentia", "/", "application/json"],
        ["live", "/child", "application/json"]
    ], "Expected parts assembled for parent and subcomponent");

    const text = fluid.ptf.componentToPTF(that).replaceAll("fluid.tests.ptf.js", "fluid.tests.ptf.copied");
    const {that: copy, unresolved} = await fluid.ptf.instantiate(text);
    assert.deepEqual(unresolved, [], "All parts applied");
    assert.deepEqual(copy.extra, {deep: [1, 2]}, "User potentia reconstructed");
    assert.equal(copy.child.value, 5, "Subcomponent live state reconstructed");
    assert.equal(copy.child.doubled, 10, "Transmitted function in JavaScript layer operates");
    that.destroy();
    copy.destroy();
});

QUnit.test("Layers transmitted with the most derived first", function (assert) {
    fluid.def("fluid.tests.ptf.base", {
        $layers: "fluid.component",
        value: 1
    });
    fluid.def("fluid.tests.ptf.middle", {
        $layers: "fluid.tests.ptf.base",
        middleValue: 2
    });
    fluid.def("fluid.tests.ptf.mixin", {
        $layers: "fluid.component",
        mixinValue: 3
    });
    fluid.def("fluid.tests.ptf.derived", {
        $layers: ["fluid.tests.ptf.middle", "fluid.tests.ptf.mixin"],
        child: {
            $component: {
                $layers: "fluid.tests.ptf.base"
            }
        },
        other: {
            $component: {
                $layers: "fluid.tests.ptf.unrelated"
            }
        }
    });
    fluid.def("fluid.tests.ptf.unrelated", {
        $layers: "fluid.component"
    });
    assert.deepEqual(fluid.ptf.sortLayerNames(["fluid.tests.ptf.base", "fluid.tests.ptf.unrelated", "fluid.tests.ptf.mixin",
        "fluid.tests.ptf.middle", "fluid.tests.ptf.derived"]),
    ["fluid.tests.ptf.unrelated", "fluid.tests.ptf.derived", "fluid.tests.ptf.mixin", "fluid.tests.ptf.middle", "fluid.tests.ptf.base"],
    "Each layer follows all those derived from it, those of equal rank in supplied order");

    const that = fluid.tests.ptf.derived();
    fluid.cell.stabilize();
    const layerNames = fluid.ptf.componentToParts(that).filter(part => part.kind === "layer").map(part => part.filename);
    assert.equal(layerNames[0], "fluid.tests.ptf.derived", "Layer of the transmitted component comes first");
    assert.equal(fluid.peek(layerNames), "fluid.tests.ptf.base", "Base layer, also used by a subcomponent, comes last");
    assert.ok(layerNames.indexOf("fluid.tests.ptf.middle") < layerNames.indexOf("fluid.tests.ptf.base"), "Intermediate layer precedes its base");
    assert.deepEqual([...layerNames].sort(), ["fluid.tests.ptf.base", "fluid.tests.ptf.derived", "fluid.tests.ptf.middle",
        "fluid.tests.ptf.mixin", "fluid.tests.ptf.unrelated"], "All user layers transmitted");
    that.destroy();
});

QUnit.test("Subcomponent still being constructed is transmitted from its potentia", function (assert) {
    fluid.def("fluid.tests.ptf.pendingChild", {
        $layers: "fluid.component",
        value: "child"
    });
    fluid.def("fluid.tests.ptf.withPending", {
        $layers: "fluid.component",
        pending: {
            $component: {
                $layers: "fluid.tests.ptf.pendingChild"
            }
        }
    });
    const that = fluid.tests.ptf.withPending();
    // Before the graph is stabilised, the subcomponent has been declared but not yet constructed, as a view is whilst its
    // template loads
    const pendingShadow = fluid.ptf.componentToShadow(that).childComponents.pending;
    assert.ok(pendingShadow && !pendingShadow.that, "Subcomponent has a shadow but no instance");
    const layerNamesOf = parts => parts.filter(part => part.kind === "layer").map(part => part.filename);
    const pendingLayers = layerNamesOf(fluid.ptf.componentToParts(that));
    assert.deepEqual(pendingLayers, ["fluid.tests.ptf.withPending", "fluid.tests.ptf.pendingChild"],
        "User layers of the root and of the subcomponent awaiting construction transmitted");
    fluid.cell.stabilize();
    assert.deepEqual(layerNamesOf(fluid.ptf.componentToParts(that)), pendingLayers, "The same layers transmitted once it is constructed");
    that.destroy();
});

QUnit.test("Component injecting its grandparent transmitted and reconstructed - FLUID-7020", async function (assert) {
    fluid.def("fluid.tests.ptf.loader", {
        $layers: "fluid.component",
        value: "loader",
        panel: {
            $component: {
                $layers: "fluid.component",
                filter: {
                    $component: {
                        $layers: "fluid.component",
                        filterRoot: "{loader}",
                        loaderValue: "{filterRoot}.value"
                    }
                }
            }
        }
    });
    const that = fluid.tests.ptf.loader();
    fluid.cell.stabilize();
    assert.ok(that.panel.filter.filterRoot === that, "Grandparent injected into source component");

    const parts = fluid.ptf.componentToParts(that);
    assert.deepEqual(parts.map(part => [part.kind, part.filename]), [
        ["layer", "fluid.tests.ptf.loader"],
        ["potentia", "/"]
    ], "Injected grandparent is not traversed again when assembling parts");

    // Destroy the source and erase its definition so that reconstruction must register it afresh from the document
    const text = fluid.ptf.componentToPTF(that);
    that.destroy();
    fluid.deleteLayer("fluid.tests.ptf.loader");
    assert.ok(fluid.isUnavailable(fluid.readLayer("fluid.tests.ptf.loader").get()), "Definition erased from the registry");

    const {that: copy, unresolved} = await fluid.ptf.instantiate(text);
    assert.deepEqual(unresolved, [], "All parts applied");
    assert.notOk(fluid.isUnavailable(fluid.readLayer("fluid.tests.ptf.loader").get()), "Transmitted definition registered");
    assert.ok(copy.panel.filter.filterRoot === copy, "Grandparent injected into reconstructed component");
    assert.equal(copy.panel.filter.loaderValue, "loader", "Injected grandparent resolves by its injected name");
    copy.destroy();
});

QUnit.test("Options refining a borrowed view transmitted and reconstructed", async function (assert) {
    // An umbrella borrowing its subcomponent's view, constructed with options refining that view - see "Options targeted
    // at an injected site refine the component injected there" in FluidILTests.js
    fluid.def("fluid.tests.ptf.refineFirst", {
        $layers: "fluid.component",
        view: {
            $component: {
                $layers: "fluid.component",
                colour: "red",
                size: 1
            }
        }
    });
    fluid.def("fluid.tests.ptf.refineUmbrella", {
        $layers: "fluid.component",
        first: {
            $component: {
                $layers: "fluid.tests.ptf.refineFirst"
            }
        },
        view: "{first}.view"
    });
    const that = fluid.tests.ptf.refineUmbrella({view: {$component: {colour: "blue"}}});
    fluid.cell.stabilize();
    fluid.setForComponent(that.view, "size", 4);
    fluid.cell.stabilize();
    assert.equal(that.first.view.colour, "blue", "Source's borrowed view refined");
    assert.equal(that.first.view.size, 4, "And written live through the injected site");

    const parts = fluid.ptf.componentToParts(that);
    const potentia = JSON.parse(parts.find(fluid.ptf.isRootPotentiaPart).body);
    assert.deepEqual(potentia.view, {$component: {colour: "blue"}}, "The refinement is transmitted where it was written, at the umbrella's view");
    assert.equal(parts.filter(part => part.kind === "potentia" && part.filename !== "/").length, 0,
        "Nothing of the refinement is written into the parts of the view it refines");

    const text = fluid.ptf.componentToPTF(that);
    that.destroy();
    fluid.deleteLayer("fluid.tests.ptf.refineUmbrella");
    fluid.deleteLayer("fluid.tests.ptf.refineFirst");

    const {that: copy, unresolved} = await fluid.ptf.instantiate(text);
    assert.deepEqual(unresolved, [], "All parts applied");
    assert.equal(copy.view, copy.first.view, "The reconstructed umbrella borrows its subcomponent's view");
    assert.equal(copy.first.view.colour, "blue", "Which is refined again by the transmitted options");
    assert.equal(copy.first.view.size, 4, "And holds the live state written through the injected site");
    copy.destroy();
});

QUnit.test("Parts applied in place to an existing component, and construction deferring availability", async function (assert) {
    fluid.def("fluid.tests.ptf.inPlaceChild", {
        $layers: "fluid.component",
        value: 1
    });
    fluid.def("fluid.tests.ptf.inPlace", {
        $layers: "fluid.component",
        count: 0,
        text: "Original",
        child: {
            $component: {
                $layers: "fluid.tests.ptf.inPlaceChild"
            }
        }
    });
    const that = fluid.tests.ptf.inPlace();
    fluid.cell.stabilize();
    const parts = fluid.ptf.decode(fluid.ptf.encode([
        {kind: "potentia", contentType: "application/json", filename: "/", body: JSON.stringify({$layers: ["fluid.tests.ptf.other"]})},
        {kind: "potentia", contentType: "application/json", filename: "/extra", body: JSON.stringify({$layers: ["fluid.tests.ptf.inPlaceChild"], value: 7})},
        {kind: "live", contentType: "application/json", filename: "/", body: JSON.stringify({count: 3})},
        {kind: "live", contentType: "application/json", filename: "/child", body: JSON.stringify({value: 5})},
        {kind: "live", contentType: "application/json", filename: "/missing", body: JSON.stringify({value: 9})}
    ]));
    assert.ok(fluid.ptf.isRootPotentiaPart(parts[0]), "Potentia for / recognised as root potentia");
    assert.notOk(fluid.ptf.isRootPotentiaPart(parts[1]), "Potentia for subcomponent not recognised as root potentia");
    const unresolved = await fluid.ptf.applyParts(that, parts);
    assert.deepEqual(unresolved, ["/missing"], "Part for absent subcomponent reported as unresolved");
    assert.equal(that.count, 3, "Live part applied to existing component");
    assert.equal(that.text, "Original", "Unmentioned state of existing component retained");
    assert.equal(that.child.value, 5, "Live part applied to existing subcomponent");
    const extraShadow = fluid.ptf.resolveShadow(fluid.ptf.componentToShadow(that), ["extra"]);
    assert.equal(extraShadow.that.value, 7, "Fresh subcomponent created from potentia part");
    assert.deepEqual(fluid.deSignal(that.$layers), fluid.deSignal(fluid.tests.ptf.inPlace().$layers), "Root potentia ignored");

    // A component whose layer is not yet defined is returned by constructParts, unavailable
    const pendingParts = [
        {kind: "potentia", contentType: "application/json", filename: "/", body: JSON.stringify({$layers: ["fluid.tests.ptf.later"]})},
        {kind: "live", contentType: "application/json", filename: "/", body: JSON.stringify({count: 4})}
    ];
    const pending = fluid.ptf.constructParts(pendingParts);
    fluid.cell.stabilize();
    assert.ok(fluid.isUnavailable(fluid.ptf.componentToShadow(pending).availableInstance.get()), "Component of undefined layer constructed unavailable");
    const applied = fluid.ptf.applyParts(pending, pendingParts);
    fluid.def("fluid.tests.ptf.later", {
        $layers: "fluid.component",
        count: 0
    });
    assert.deepEqual(await applied, [], "Parts applied once layer defined");
    assert.equal(pending.count, 4, "Live part applied to component once available");

    assert.throws(() => fluid.ptf.constructParts([pendingParts[1]]), "Construction without root potentia throws");
    that.destroy();
    pending.destroy();
});

// Undoable histories of an arena, and their persistence

/**
 * Empty both of the arena's history stacks
 */
fluid.tests.ptf.clearHistories = function () {
    fluid.ptf.historyFromJSON(fluid.history.live, {records: [], index: 0});
    fluid.ptf.historyFromJSON(fluid.history.definitions, {records: [], index: 0});
};

fluid.def("fluid.tests.ptf.historical", {
    $layers: "fluid.component",
    state: {
        $reactiveRoot: {
            count: 0
        }
    },
    notes: {
        $reactiveRoot: {
            label: "Initial"
        }
    },
    // A plain member, writes to which are not recorded
    label: "Initial"
});

QUnit.test("Live history of the arena stepped back and forward", function (assert) {
    fluid.tests.ptf.clearHistories();
    // By default each write is a step of its own - coalescing of bursts of writes is tested below
    const that = fluid.tests.ptf.historical();
    fluid.cell.stabilize();
    assert.equal(fluid.history.live.canBack.get(), false, "Nothing to undo initially");
    that.state.count = 1;
    that.state.count = 2;
    that.notes.label = "Changed";
    that.label = "Plain";
    fluid.cell.stabilize();
    const records = fluid.history.live.records.get();
    assert.deepEqual(records.map(record => [record.type, record.records.length]), [["group", 1], ["group", 1], ["group", 1]], "Each write a step of its own");
    assert.deepEqual(records.map(({records: [record]}) => [record.oldValue, record.newValue]), [[{count: 0}, {count: 1}], [{count: 1}, {count: 2}], [{label: "Initial"}, {label: "Changed"}]],
        "Writes beneath reactive roots recorded, at the whole of each root, but not the write to a plain member");
    assert.ok(fluid.history.stepBack(fluid.history.live), "Stepped back");
    fluid.cell.stabilize();
    assert.equal(that.notes.label, "Initial", "Write beneath second reactive root undone");
    fluid.history.stepBack(fluid.history.live);
    fluid.cell.stabilize();
    assert.equal(that.state.count, 1, "Write beneath reactive root undone");
    assert.equal(fluid.history.live.records.get().length, 3, "Undoing records nothing further");
    fluid.history.stepForward(fluid.history.live);
    fluid.cell.stabilize();
    assert.equal(that.state.count, 2, "Write redone");
    assert.equal(fluid.history.live.canForward.get(), true, "Further write may be redone");

    that.state.count = 5;
    fluid.cell.stabilize();
    assert.equal(fluid.history.live.records.get().length, 3, "Fresh write discards the records stepped back through");
    assert.equal(fluid.history.live.canForward.get(), false, "Nothing to redo after fresh write");

    // Live parts applied from a PTF document are restored state, not fresh changes
    return fluid.ptf.applyParts(that, [{kind: "live", contentType: "application/json", filename: "/", body: JSON.stringify({label: "Applied"})}]).then(() => {
        assert.equal(that.label, "Applied", "Live part applied");
        assert.equal(fluid.history.live.records.get().length, 3, "Applied live part not recorded");

        // A component outside the arena is not recorded
        const originalRoot = fluid.history.arenaRoot;
        const host = fluid.tests.ptf.arenaHost();
        fluid.history.arenaRoot = fluid.ptf.componentToShadow(host);
        try {
            that.state.count = 6;
            assert.equal(fluid.history.live.records.get().length, 3, "Write to component outside arena not recorded");
        } finally {
            fluid.history.arenaRoot = originalRoot;
            host.destroy();
        }

        that.destroy();
        fluid.cell.stabilize();
        assert.notOk(fluid.history.stepBack(fluid.history.live), "Records of destroyed component are stepped over");
        assert.equal(fluid.history.live.index.get(), 0, "Stepped back to beginning");
        fluid.tests.ptf.clearHistories();
    });
});

QUnit.test("Bursts of writes coalesced into single steps", async function (assert) {
    fluid.tests.ptf.clearHistories();
    const originalNow = fluid.history.now;
    let time = 1000;
    fluid.history.now = () => time;
    fluid.history.coalesce = true;
    const that = fluid.tests.ptf.historical();
    const other = fluid.tests.ptf.historical();
    fluid.cell.stabilize();
    const steps = () => fluid.history.live.records.get().map(step => step.records.map(record => [record.oldValue, record.newValue]));
    try {
        // Writes in quick succession, e.g. keystrokes, form one step, with successive writes to one site folded together
        that.state.count = 1;
        time += 500;
        that.state.count = 2;
        time += 500;
        that.notes.label = "Typed";
        assert.deepEqual(steps(), [[[{count: 0}, {count: 2}], [{label: "Initial"}, {label: "Typed"}]]], "Burst of writes coalesced into one step");
        // A write to another component begins a step of its own
        other.state.count = 7;
        // As does a write after a pause
        time += 1000;
        that.state.count = 3;
        assert.equal(steps().length, 3, "Write to other component and write after pause begin fresh steps");

        // A gesture is a step of its own, extending until its promise settles, however long that takes
        let finish;
        const gestureResult = fluid.history.withinGesture(fluid.ptf.componentToShadow(that), () => {
            that.state.count = 4;
            return new Promise(resolve => finish = resolve);
        });
        time += 5000;
        that.notes.label = "During gesture";
        time += 5000;
        that.state.count = 5;
        finish("done");
        assert.equal(await gestureResult, "done", "Gesture's promise passed on");
        assert.deepEqual(fluid.peek(steps()), [[{count: 3}, {count: 4}], [{label: "Typed"}, {label: "During gesture"}], [{count: 4}, {count: 5}]],
            "Writes throughout gesture coalesced into one step");
        assert.equal(steps().length, 4, "Gesture began a step of its own, despite following within the window");
        that.notes.label = "After gesture";
        assert.equal(steps().length, 5, "Write after gesture has settled begins a fresh step");

        // Stepping back through a coalesced step undoes all of it
        fluid.history.stepBack(fluid.history.live);
        fluid.history.stepBack(fluid.history.live);
        fluid.cell.stabilize();
        assert.deepEqual([that.state.count, that.notes.label], [3, "Typed"], "Whole of gesture's step undone");
        fluid.history.stepForward(fluid.history.live);
        fluid.cell.stabilize();
        assert.deepEqual([that.state.count, that.notes.label], [5, "During gesture"], "Whole of gesture's step redone");
        // A write after stepping back does not extend the step before it
        that.state.count = 9;
        assert.deepEqual(fluid.peek(steps()), [[{count: 5}, {count: 9}]], "Write after stepping back begins a fresh step");
        assert.equal(steps().length, 5, "Step stepped back through discarded");

        // A gesture which does not return a promise ends at once
        fluid.history.withinGesture(fluid.ptf.componentToShadow(that), () => {
            that.state.count = 10;
        });
        assert.deepEqual(fluid.history.openGestures.size, 0, "Synchronous gesture ended");
    } finally {
        fluid.history.now = originalNow;
        fluid.history.coalesce = false;
        that.destroy();
        other.destroy();
        fluid.tests.ptf.clearHistories();
    }
});

QUnit.test("Definition history of the arena stepped back and forward", async function (assert) {
    fluid.tests.ptf.clearHistories();
    fluid.def("fluid.tests.ptf.redefined", {$layers: "fluid.component", value: 1});
    assert.equal(fluid.history.definitions.records.get().length, 0, "Initial definition is not a redefinition");
    fluid.def("fluid.tests.ptf.redefined", {$layers: "fluid.component", value: 2});
    const records = fluid.history.definitions.records.get();
    assert.equal(records.length, 1, "Redefinition recorded");
    assert.equal(records[0].layerName, "fluid.tests.ptf.redefined", "Redefined layer recorded");
    assert.ok(records[0].oldSource.body.includes("value: 1") && records[0].newSource.body.includes("value: 2"), "Old and new sources recorded");
    fluid.history.stepBack(fluid.history.definitions);
    assert.equal(fluid.def("fluid.tests.ptf.redefined").value, 1, "Redefinition undone");
    fluid.history.stepForward(fluid.history.definitions);
    assert.equal(fluid.def("fluid.tests.ptf.redefined").value, 2, "Redefinition redone");
    assert.equal(fluid.history.definitions.records.get().length, 1, "Stepping records nothing further");

    // An SFC is redefined asynchronously, and its source is its text, including its template
    const layerName = "fluid.tests.ptf.historicalSFC";
    const sfc = template => `<script>
fluid.def("${layerName}", {$layers: "fluid.component"});
</script>
<template><div class="historical">${template}</div></template>
`;
    await fluid.tests.ptf.loadSFCText(layerName, sfc("First"));
    assert.equal(fluid.history.definitions.records.get().length, 1, "Loading SFC is not a redefinition");
    await fluid.tests.ptf.loadSFCText(layerName, sfc("Second"));
    const sfcRecord = fluid.peek(fluid.history.definitions.records.get());
    assert.deepEqual([sfcRecord.layerName, sfcRecord.oldSource.body, sfcRecord.newSource.body], [layerName, sfc("First"), sfc("Second")],
        "Edit of SFC template recorded with its text");
    fluid.history.stepBack(fluid.history.definitions);
    await fluid.cell.settle();
    assert.equal(fluid.readSFC(layerName).textSignal.get(), sfc("First"), "SFC edit undone");
    assert.equal(fluid.history.definitions.records.get().length, 2, "Undoing SFC edit records nothing further");
    assert.equal(fluid.history.definitions.index.get(), 1, "Positioned before undone edit");
    fluid.tests.ptf.clearHistories();
});

QUnit.test("Deletion of a layer recorded in the definition history - FLUID-7024", function (assert) {
    fluid.tests.ptf.clearHistories();
    fluid.def("fluid.tests.ptf.deleted", {$layers: "fluid.component", value: 3});
    fluid.deleteLayer("fluid.tests.ptf.deleted");
    const records = fluid.history.definitions.records.get();
    assert.equal(records.length, 1, "Deletion recorded");
    assert.deepEqual([records[0].layerName, records[0].newSource], ["fluid.tests.ptf.deleted", null], "Deletion recorded with no new source");
    const isDefined = () => fluid.layerRecToUnavailable(fluid.readLayer("fluid.tests.ptf.deleted").get()) === null;
    assert.notOk(isDefined(), "Layer deleted");
    fluid.history.stepBack(fluid.history.definitions);
    assert.equal(fluid.def("fluid.tests.ptf.deleted").value, 3, "Deletion undone");
    fluid.history.stepForward(fluid.history.definitions);
    assert.notOk(isDefined(), "Deletion redone");
    assert.equal(fluid.history.definitions.records.get().length, 1, "Stepping records nothing further");
    fluid.tests.ptf.clearHistories();
});

fluid.def("fluid.tests.ptf.arenaHost", {
    $layers: "fluid.component"
});

QUnit.test("Sites in a nominated arena referred to relative to its root", function (assert) {
    const originalRoot = fluid.history.arenaRoot;
    const host = fluid.tests.ptf.arenaHost();
    const outside = fluid.tests.ptf.historical();
    fluid.history.arenaRoot = fluid.ptf.componentToShadow(host);
    try {
        const first = fluid.initChildComponent(host, "fluid.tests.ptf.historical", {}, "widget-a");
        fluid.cell.stabilize();
        const site = fluid.renderSite({shadow: fluid.ptf.componentToShadow(first), segs: ["state"]});
        const ref = fluid.history.siteToRef(site);
        assert.deepEqual(ref, {segs: ["widget-a"], path: "state"}, "Site referred to by its path from the root");
        assert.equal(fluid.history.burstKey(site), "widget-a", "Burst key is the member of the arena holding the site");
        const outsideSite = fluid.renderSite({shadow: fluid.ptf.componentToShadow(outside), segs: ["state"]});
        assert.equal(fluid.history.siteToRef(outsideSite), null, "Site outside the arena cannot be referred to");
        assert.notOk(fluid.history.arenaContains(fluid.history.arenaRoot), "The root itself is not in the arena");

        // Reconstruct the member under the same name, as on undoing its deletion or restoring the arena
        fluid.tests.ptf.clearHistories();
        first.state.count = 3;
        fluid.cell.stabilize();
        first.destroy();
        fluid.cell.stabilize();
        const second = fluid.initChildComponent(host, "fluid.tests.ptf.historical", {}, "widget-a");
        fluid.cell.stabilize();
        assert.equal(fluid.history.refToSite(ref), fluid.renderSite({shadow: fluid.ptf.componentToShadow(second), segs: ["state"]}),
            "Reference resolved to reconstructed member");
        assert.equal(fluid.history.refToSite({...ref, segs: ["widget-gone"]}), null, "Reference to missing member resolves to nothing");
        fluid.history.stepBack(fluid.history.live);
        fluid.cell.stabilize();
        assert.equal(second.state.count, 0, "Record of write to former member undone on reconstructed member");
    } finally {
        fluid.history.arenaRoot = originalRoot;
        host.destroy();
        outside.destroy();
        fluid.tests.ptf.clearHistories();
    }
});

QUnit.test("Histories persisted and restored", function (assert) {
    const originalRoot = fluid.history.arenaRoot;
    const host = fluid.tests.ptf.arenaHost();
    fluid.history.arenaRoot = fluid.ptf.componentToShadow(host);
    try {
        const a = fluid.initChildComponent(host, "fluid.tests.ptf.historical", {}, "a");
        fluid.cell.stabilize();
        const site = fluid.renderSite({shadow: fluid.ptf.componentToShadow(a), segs: ["state"]});
        const stack = fluid.history.makeStack("test", () => true);
        [{segs: ["a"], path: "state"}, {segs: ["b"], path: "state"}].forEach((ref, i) =>
            fluid.history.pushToStack(stack, {type: "live", site: fluid.history.refToSite(ref), ref, oldValue: i, newValue: {n: i + 1, f: () => {}}}));
        stack.index.set(1);
        const persisted = fluid.ptf.historyToJSON(stack, record => fluid.ptf.encodeLiveRecord(record));
        assert.deepEqual(persisted, {
            records: [
                {type: "live", ref: {segs: ["a"], path: "state"}, oldValue: 0, newValue: {n: 1}},
                {type: "live", ref: {segs: ["b"], path: "state"}, oldValue: 1, newValue: {n: 2}}
            ],
            index: 1
        }, "Records persisted through their references, with values made JSON-amenable");
        const restored = fluid.history.makeStack("restored", () => true);
        // A record persisted with a reference of some other form is omitted
        const withStale = {...persisted, records: [{type: "live", ref: {shapeId: "shape:x"}, oldValue: 0, newValue: 1}, ...persisted.records], index: 2};
        fluid.ptf.historyFromJSON(restored, JSON.parse(JSON.stringify(withStale)), record => fluid.ptf.decodeLiveRecord(record));
        assert.deepEqual(restored.records.get(), [
            {type: "live", site, ref: {segs: ["a"], path: "state"}, oldValue: 0, newValue: {n: 1}},
            {type: "live", site: null, ref: {segs: ["b"], path: "state"}, oldValue: 1, newValue: {n: 2}}
        ], "Records restored at their current sites, retaining their references even where these do not currently resolve");
        assert.equal(restored.index.get(), 1, "Index restored, omitting the stale record");
    } finally {
        fluid.history.arenaRoot = originalRoot;
        host.destroy();
    }
});

QUnit.test("Persistence adapters", function (assert) {
    assert.equal(fluid.persistenceAdapter, fluid.emptyPersistenceAdapter, "Nothing is persisted by default");
    assert.equal(fluid.emptyPersistenceAdapter.load(), null, "Empty adapter loads nothing");
    const items = {};
    const storage = {
        getItem: key => items[key] ?? null,
        setItem: (key, value) => items[key] = value
    };
    const plain = fluid.makeLocalStoragePersistenceAdapter(storage, new URL("https://example.com/demo/tldraw/?other=1#frag"));
    assert.equal(plain.key, "infusion-arena:https://example.com/demo/tldraw/#0", "Arena id defaults to 0");
    assert.equal(plain.load(), null, "Nothing loaded initially");
    plain.save("Arena 0");
    const other = fluid.makeLocalStoragePersistenceAdapter(storage, new URL("https://example.com/demo/tldraw/?infusionArenaId=xyz"));
    assert.equal(other.key, "infusion-arena:https://example.com/demo/tldraw/#xyz", "Arena id read from URL parameter");
    assert.equal(other.load(), null, "Arenas are persisted separately");
    other.save("Arena xyz");
    assert.equal(plain.load(), "Arena 0", "Arena loaded");
    assert.equal(other.load(), "Arena xyz", "Other arena loaded");
    const broken = fluid.makeLocalStoragePersistenceAdapter({getItem: () => {
        throw new Error("Denied");
    }, setItem: () => {
        throw new Error("Full");
    }}, new URL("https://example.com/"));
    assert.equal(broken.load(), null, "Unavailable storage loads nothing");
    broken.save("Lost");
    assert.ok(true, "Failure to save does not throw");
});

fluid.def("fluid.tests.islandCounter", {
    $layers: "fluid.component",
    state: {$reactiveRoot: {count: 0}},
    count: "{self}.state.count",
    label: "unlabelled",
    inner: {$component: {$layers: "fluid.component", note: "default note"}},
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<div class="counter"><span class="count">@{count}</span><span class="label">@{label}</span><span class="note">@{inner.note}</span></div>`
        }
    }
});

fluid.def("fluid.tests.islandHost", {
    $layers: "fluid.component",
    html: "",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            verbatim: true,
            template: "{$parent}.html"
        }
    }
});

/**
 * Find the component of an island of a host, by its member name
 * @param {fluid.component} that - The host
 * @param {String} memberName - The island's member name
 * @return {fluid.component} The island's component
 */
fluid.tests.islandOf = (that, memberName) => {
    const shadow = that[fluid.metadataSymbol].childComponents[memberName];
    return fluid.proxyMat(shadow.computer, shadow, []);
};

/**
 * Render markup holding an island in a fresh host, and return the host and its container
 * @param {String} html - The markup
 * @return {Object} `{that, container}`
 */
fluid.tests.hostIsland = function (html) {
    const container = document.body.appendChild(document.createElement("div"));
    const that = fluid.tests.islandHost({container, html});
    fluid.cell.stabilize();
    return {that, container};
};

QUnit.test("An island's state is written back into its markup, and restored from it", async function (assert) {
    const markup = fluid.ptf.islandMarkup({layers: ["fluid.tests.islandCounter"], id: "counter", potentia: {label: "Given"}});
    assert.equal(markup, `<div fluid-layers="fluid.tests.islandCounter" fluid-id="counter" fluid-potentia='{"label":"Given"}'></div>`,
        "An island is written as one element, its potentia in an attribute");
    const first = fluid.tests.hostIsland(markup);
    const island = fluid.tests.islandOf(first.that, "counter");
    assert.equal(island.label, "Given", "Configured by its potentia");
    island.state.count = 4;
    island.inner.note = "edited note";
    fluid.cell.stabilize();
    const element = first.container.querySelector("[fluid-id=\"counter\"]");
    const potentia = fluid.ptf.islandPotentia(island, fluid.elementAttrs(element));
    assert.deepEqual(potentia, {label: "Given", $live: {"/": {state: {count: 4}}, "/inner": {note: "edited note"}}},
        "Its potentia now holds what was written into it since, by path");
    const saved = fluid.ptf.islandMarkup({layers: ["fluid.tests.islandCounter"], id: "counter", potentia});
    first.that.destroy();
    first.container.remove();

    const second = fluid.tests.hostIsland(saved);
    const restored = fluid.tests.islandOf(second.that, "counter");
    await fluid.ptf.awaitAvailable(fluid.ptf.componentToShadow(restored));
    await new Promise(resolve => setTimeout(resolve, 0));
    fluid.cell.stabilize();
    assert.equal(restored.count, 4, "Its live state is restored from its markup");
    assert.equal(second.container.querySelector(".count").textContent, "4", "And rendered");
    assert.equal(second.container.querySelector(".note").textContent, "edited note", "A nested component's live state restored");
    assert.equal(second.container.querySelector(".label").textContent, "Given", "Its potentia kept");
    restored.state.count = 5;
    second.that.html = saved + "<p>Another block</p>";
    fluid.cell.stabilize();
    assert.equal(fluid.tests.islandOf(second.that, "counter").count, 5,
        "An island outliving its markup's re-rendering keeps what was written into it since");

    // 2. Copied as PTF, and pasted back as an island
    const parts = fluid.ptf.decode(fluid.ptf.encode(fluid.ptf.islandToParts(restored, fluid.elementAttrs(second.container.querySelector("[fluid-id=\"counter\"]")))));
    assert.ok(parts.some(part => part.kind === "layer" && part.filename === "fluid.tests.islandCounter"), "Copied with its layer");
    const pasted = fluid.ptf.islandFromParts(parts);
    assert.deepEqual(pasted.layers, ["fluid.tests.islandCounter"], "Pasted with its layers");
    assert.deepEqual(pasted.potentia, {label: "Given", $live: {"/": {state: {count: 5}}, "/inner": {note: "edited note"}}},
        "Pasted with its potentia and live state");
    const {that: reconstructed} = await fluid.ptf.instantiateParts(parts);
    assert.equal(reconstructed.count, 5, "The copied PTF reconstructs it elsewhere too");
    reconstructed.destroy();
    second.that.destroy();
    second.container.remove();
});

QUnit.test("The potentia of a PTF document's nested components fold into an island's", function (assert) {
    const parts = [
        {kind: "potentia", contentType: "application/json", filename: "/", body: JSON.stringify({$layers: ["a.b", "c.d"], x: 1})},
        {kind: "potentia", contentType: "application/json", filename: "/inner/deeper", body: JSON.stringify({y: 2})},
        {kind: "potentia", contentType: "application/json", filename: "/inner", body: JSON.stringify({z: 3})}
    ];
    const island = fluid.ptf.islandFromParts(parts);
    assert.deepEqual(island.layers, ["a.b", "c.d"], "Layers taken from the root");
    assert.deepEqual(island.potentia, {x: 1, inner: {$component: {z: 3, deeper: {$component: {y: 2}}}}},
        "Each nested component's potentia held at its member as a $component record");
    assert.equal(fluid.ptf.islandMarkup({layers: island.layers, potentia: {quote: "it's <b>"}}),
        `<div fluid-layers="a.b c.d" fluid-potentia='{"quote":"it&#39;s &lt;b>"}'></div>`, "Quotes in potentia escaped");
});

/**
 * Make the files of a ZIP file, as fluid.zip.read reads them, from their texts
 * @param {Object<String, String>} files - The text of each file, keyed by its path within the ZIP file
 * @return {Object[]} `{name, bytes}` for each
 */
fluid.tests.ptf.zipEntries = files => Object.entries(files).map(([name, text]) => ({name, bytes: new TextEncoder().encode(text)}));

/**
 * Read the widget a ZIP file of texts holds, reporting any error as its message
 * @param {Object<String, String>} files - The text of each file, keyed by its path within the ZIP file
 * @return {Object} `{widget}`, or `{error}` - the message of the error reading it
 */
fluid.tests.ptf.readZip = function (files) {
    let togo;
    try {
        togo = {widget: fluid.zip.toWidget(fluid.tests.ptf.zipEntries(files))};
    } catch (error) {
        togo = {error: error.message};
    }
    return togo;
};

fluid.tests.ptf.zipBase = `<script>
fluid.def("zip.chartBase", {$layers: "fluid.component", title: ""});
</script>
<template><div>@{title}</div></template>`;

fluid.tests.ptf.zipDriver = `<fluid-import src="./zip-chartBase.vue"></fluid-import>
<script>
fluid.def("zip.historyChart", {$layers: "zip.chartBase", title: "History"});
fluid.def("zip.driver", {$layers: "fluid.component", historyChart: {$component: {$layers: "zip.historyChart"}}});
</script>
<template><main><div @id="historyChart"></div></main></template>`;

QUnit.test("ZIP file of a driver and the layers it imports, with no potentia", function (assert) {
    const {widget, error} = fluid.tests.ptf.readZip({
        "zip-chartBase.vue": fluid.tests.ptf.zipBase,
        "zip-driver.vue": fluid.tests.ptf.zipDriver
    });
    assert.equal(error, undefined, "The ZIP file is read");
    assert.deepEqual(widget.parts.filter(part => part.kind === "layer").map(part => part.filename), ["zip.chartBase", "zip.driver"],
        "Each file at the top level is a layer, named for its file as an SFC's is");
    const root = widget.parts.find(part => part.kind === "potentia" && part.filename === "/");
    assert.deepEqual(JSON.parse(root.body), {$layers: ["zip.driver"]}, "The root is the driver, the only layer no other file refers to");
});

QUnit.test("ZIP file whose layers can't be published as they are", function (assert) {
    const misnamed = fluid.tests.ptf.readZip({
        "zip-chart-base.vue": fluid.tests.ptf.zipBase,
        "zip-driver.vue": fluid.tests.ptf.zipDriver.replace("zip-chartBase.vue", "zip-chart-base.vue")
    });
    assert.ok(misnamed.error.includes("zip-chart-base.vue defines zip.chartBase but no zip.chart.base") &&
        misnamed.error.includes("zip-chartBase.vue"), "A file defining a layer other than its name gives is refused, naming the file it should be: " + misnamed.error);
    const unheld = fluid.tests.ptf.readZip({"zip-driver.vue": fluid.tests.ptf.zipDriver});
    assert.ok(unheld.error.includes("zip-driver.vue imports ./zip-chartBase.vue, which the ZIP file doesn't hold"),
        "An import of a file the ZIP file doesn't hold is refused: " + unheld.error);
    const script = fluid.tests.ptf.readZip({
        "zip-core.js": "window.zip = {};",
        "zip-chartBase.vue": "<script src=\"./zip-core.js\"></script>\n" + fluid.tests.ptf.zipBase,
        "zip-driver.vue": fluid.tests.ptf.zipDriver
    });
    assert.ok(script.error.includes("zip-core.js is a script loaded by its src"), "A plain script loaded by its src is refused: " + script.error);
    const byLayers = fluid.tests.ptf.readZip({
        "zip-chartBase.vue": fluid.tests.ptf.zipBase,
        "zip-driver.vue": fluid.tests.ptf.zipDriver.replace("<div @id=\"historyChart\"></div>", "<div fluid-layers=\"zip.historyChart\"></div>")
    });
    assert.equal(byLayers.error, undefined, "A component placed in a template by fluid-layers is accepted");
    const selfContainer = fluid.tests.ptf.readZip({
        "zip-chartBase.vue": fluid.tests.ptf.zipBase.replace("title: \"\"", "title: \"\", drawEffect: \"$effect:fluid.identity({self}.container)\""),
        "zip-driver.vue": fluid.tests.ptf.zipDriver
    });
    assert.ok(selfContainer.error.includes("zip-chartBase.vue refers to {self}.container") &&
        selfContainer.error.includes("{self}.view.container"), "{self}.container is refused, pointing to {self}.view.container: " + selfContainer.error);
    const viewContainer = fluid.tests.ptf.readZip({
        "zip-chartBase.vue": fluid.tests.ptf.zipBase.replace("title: \"\"", "title: \"\", drawEffect: \"$effect:fluid.identity({self}.view.container)\""),
        "zip-driver.vue": fluid.tests.ptf.zipDriver
    });
    assert.equal(viewContainer.error, undefined, "{self}.view.container is accepted");
    const twoRoots = fluid.tests.ptf.readZip({
        "zip-chartBase.vue": fluid.tests.ptf.zipBase,
        "zip-other.vue": "<script>\nfluid.def(\"zip.other\", {$layers: \"fluid.component\"});\n</script>"
    });
    assert.ok(twoRoots.error.includes("no components/potentia.json") && twoRoots.error.includes("zip.chartBase, zip.other"),
        "Several layers of which none is the driver are refused, naming them: " + twoRoots.error);
    const named = fluid.tests.ptf.readZip({
        "zip-chartBase.vue": fluid.tests.ptf.zipBase,
        "zip-other.vue": "<script>\nfluid.def(\"zip.other\", {$layers: \"fluid.component\"});\n</script>",
        "components/potentia.json": JSON.stringify({$layers: ["zip.other"]})
    });
    assert.equal(named.error, undefined, "A root named by components/potentia.json needs no driver to be told");
});
