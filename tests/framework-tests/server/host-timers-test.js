"use strict";

// Test of the tracking of timers set by code running in the framework's context - fluid.pendingHostTimers and
// fluid.clearHostTimers. A timer which reschedules itself, as one polling for a library which only a browser loads does,
// would otherwise hold node open for ever once a build has written its pages. This test would itself never exit if the
// timers it leaves were not cleared.

const vm = require("vm");

const fluid = require("../../..");

const failures = [];
const expect = function (condition, message) {
    if (!condition) {
        failures.push(message);
    }
};

/**
 * Wait for a time, by a timer of node's own rather than one of the context's, which is not tracked
 * @param {Number} delay - The time to wait, in milliseconds
 * @return {Promise} Resolves once the time has passed
 */
const wait = delay => new Promise(resolve => setTimeout(resolve, delay));

const main = async function () {
    const before = fluid.pendingHostTimers().length;
    vm.runInContext(`
        fluid.tests = fluid.tests || {};
        fluid.tests.pollForLibrary = function () {
            if (!window.fluidTestsNeverDefined) {
                setTimeout(fluid.tests.pollForLibrary, 5);
            }
        };
        fluid.tests.pollForLibrary();
        setTimeout(function () {
            fluid.tests.onceFired = true;
        }, 1);
        //# sourceURL=fluid-sfc:fluid.tests.poller`, fluid.V8Context, "fluid-sfc:fluid.tests.poller");
    await wait(50);
    expect(fluid.tests.onceFired === true, "A timeout set in the context fires");
    const pending = fluid.pendingHostTimers().slice(before);
    expect(pending.length === 1, "Only the polling timer is pending, the one which fired being forgotten: " + JSON.stringify(pending));
    expect(pending[0]?.kind === "timeout" && /fluid\.tests\.pollForLibrary.*fluid-sfc:fluid\.tests\.poller/.test(pending[0].site),
        "It is reported with the function and script which scheduled it: " + JSON.stringify(pending[0]));
    const cleared = fluid.clearHostTimers();
    expect(cleared.length === before + 1, "Clearing reports each pending timer");
    expect(fluid.pendingHostTimers().length === 0, "None is pending once cleared");
    vm.runInContext("fluid.tests.intervalId = setInterval(function () {}, 5); clearInterval(fluid.tests.intervalId);", fluid.V8Context);
    expect(fluid.pendingHostTimers().length === 0, "An interval cleared in the context is forgotten");
};

main().then(() => {
    if (failures.length === 0) {
        console.log("host-timers-test PASS");
    } else {
        console.log("host-timers-test FAIL:\n  " + failures.join("\n  "));
        process.exitCode = 1;
    }
}, error => {
    console.error(error);
    process.exitCode = 1;
});
