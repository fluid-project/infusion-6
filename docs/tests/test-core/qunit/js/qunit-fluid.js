/*
Copyright The Infusion copyright holders
See the AUTHORS.md file at the top-level directory of this distribution and at
https://github.com/fluid-project/infusion/raw/main/AUTHORS.md.

Licensed under the Educational Community License (ECL), Version 2.0 or the New
BSD license. You may not use this file except in compliance with one these
Licenses.

You may obtain a copy of the ECL 2.0 License and BSD License at
https://github.com/fluid-project/infusion/raw/main/Infusion-LICENSE.txt
*/

/* global QUnit */

"use strict";

QUnit.assert.expectFluidError = function (message, toInvoke, errorTexts) {
    const assert = this;
    errorTexts = fluid.makeArray(errorTexts);
    let gotFailure;
    let capturedActivity;
    const captureActivity = function (args, activity) {
        capturedActivity = fluid.renderActivity(activity).map(activity => JSON.stringify(activity)).join("");
    };

    try {
        // Displaces the listener added by any previous call
        fluid.failureEvent.addListener(captureActivity, "captureActivity", "before:fail");
        this.expect(1);
        toInvoke();
    } catch (e) {
        gotFailure = true;
        if (!(e instanceof fluid.FluidError)) {
            assert.ok(false, message + " - received non-framework exception");
            throw e;
        }
        if (errorTexts.length > 0) {
            const fullText = e.message + capturedActivity;
            const missingText = errorTexts.find(errorText => !fullText.includes(errorText));
            assert.undefined(missingText, message + " - message text must contain each of " + errorTexts.join(", "));
        } else {
            assert.true(true, message);
        }
    } finally {
        if (!gotFailure) {
            assert.ok(false, "No failure received for test " + message);
        }
    }
};

QUnit.assert.expect = function (asserts) {
    if (arguments.length === 1) {
        if (this.test.expected === undefined) {
            this.test.expected = asserts;
        } else {
            this.test.expected += asserts;
        }
    } else {
        return this.test.expected;
    }
};

QUnit.assert.fail = function (message) {
    this.ok(false, message);
};

QUnit.assert.undefined = function (value, message) {
    this.ok(value === undefined, message);
};

QUnit.assert.notUndefined = function (value, message) {
    this.ok(value !== undefined, message);
};

QUnit.assert.unavailable = function (value, message) {
    this.ok(fluid.isUnavailable(value), message);
};

/**
 * Assert that a read of a member of a component through its proxy, outside a computation, finds the member unavailable
 * - which the framework reports by throwing a fluid.FluidError bearing the unavailable value, rather than handing
 * imperative code an unavailable value which would pass for data - see fluid.readUnavailableMember. To inspect the
 * unavailable value itself, read the member with fluid.peekMember instead
 * @param {Function} toRead - A function making the read
 * @param {String} message - The assertion's message
 */
QUnit.assert.unavailableRead = function (toRead, message) {
    let error = null;
    try {
        toRead();
    } catch (e) {
        error = e;
    }
    this.ok(error instanceof fluid.FluidError && fluid.isUnavailable(error.unavailable),
        message + (error ? "" : " - the read succeeded rather than finding the member unavailable"));
};

/* Assert that two values are nearly equal, taking into account floating point slop if they are both Numbers
 */
QUnit.assert.nearEqual = function (actual, expected, message) {
    this.pushResult({
        result: fluid.defaultEquality(expected, actual),
        actual,
        expected,
        message
    });
};

fluid.returnAsync = function (value) {
    return new Promise(resolve => setTimeout(() => resolve(value), 0));
};

fluid.invokeAsync = function (func) {
    return new Promise(resolve => setTimeout(() => resolve(func()), 0));
};

fluid.isIgnorableNode = function (node) {
    return node.nodeType === 3 && /^\s*$/.test(node.nodeValue); // Whitespace text node
};

const renderNodePath = segs => segs.length === 0 ? "<root>" : segs.join(".");


/* Assert that one or more DOM nodes and possibly their descendents match a JSON specification
 */
QUnit.assert.assertNode = function (node, expected, message, segs = []) {
    if (!node.nodeType) { // Some types of DOM nodes (e.g. select) have a valid "length" property
        if (node.length === 1 && expected.length === undefined) {
            node = node[0];
        }
        else if (node.length !== undefined) {
            expected = fluid.makeArray(expected);
            this.equal(node.length, expected.length, `${message} - ${renderNodePath(segs)}: Expected number of nodes `);
            for (let i = 0; i < node.length; ++i) {
                QUnit.assert.assertNode.call(this, node[i], expected[i], message, [...segs, `${i}(${node[i].tagName.toLowerCase()})`]);
            }
            return;
        }
    }
    for (let key in expected) {
        let attr = key.startsWith("$") ? null : node.getAttribute(key);
        let messageExt = " - attribute " + key + "";
        if (key === "$tagName") {
            attr = node.tagName.toLowerCase();
            messageExt = " - node name";
        }
        else if (key === "$nodeValue") {
            attr = node.childNodes[0].nodeValue;
        } else if (key === "$textContent") {
            attr = node.textContent;
        } else if (key === "$innerHTML") {
            attr = node.innerHTML;
        }
        const evalue = expected[key];
        const pass = evalue === attr;
        if (key === "$children") {
            const children = [...node.childNodes].filter(node => !fluid.isIgnorableNode(node));
            QUnit.assert.assertNode.call(this, children, evalue, "> " + message, segs);
        } else {
            this.ok(pass, `${message} - ${renderNodePath(segs)} ${messageExt} expected value: ${evalue} actual: ${attr}`);
        }
    }
};

/**
 * Global guard, applied after every test, that the reactive graph has been left quiescent - no effects queued and no
 * fits other than static ones left open. This catches a synchronous test which only passed because deferred
 * auto-stabilization happened to tidy up behind it, as well as fits leaked by a test. An assertion is only made on
 * failure, so that tests declaring an expected assertion count are unaffected.
 */
QUnit.hooks.afterEach(function (assert) {
    if (fluid.cell?.isQuiescent && !fluid.cell.isQuiescent()) {
        const openFits = [...fluid.cell.CurrentFits].filter(fit => !fit.staticFit).map(fit => fit.fitId);
        assert.pushResult({
            result: false,
            actual: {openFits, queuedEffects: fluid.cell.EffectQueue.map(effect => effect.name)},
            expected: {openFits: [], queuedEffects: []},
            message: "Reactive graph should be quiescent at end of test"
        });
    }
});
