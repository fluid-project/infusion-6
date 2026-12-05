# A nested write into plain material mutates it in place

Status: diagnosed, and resolved by option 2 - freezing - 2026-12-04; see §5. Met as obstacle 6 of the self-templating social.wiki page - see
[social-wiki-template-embedding.md](../social.wiki/social-wiki-template-embedding.md) §5.

## 1. What happens

Reading a component's member through its proxy gives a proxy only if its material is *mat-forming* - within a reactive
root, holding signals beneath it, or beneath a lens (`fluid.isMatForming`), or sourced from such material elsewhere
(`fluid.proxyUpstream`). Otherwise a plain object or array is handed out bare - the material itself. A write within it,
e.g. `that.materials.a = "NEW"` or `that.list.push(3)`, then mutates that object in place, never reaching the proxy's
`set` trap or `fluid.setForComponent`:
- nothing is notified - a computation reading the member, or a path within it, keeps its old value;
- the object is very often the one written in the layer's definition, which is therefore altered;
- so every instance of the layer made afterwards starts with the written value.

## 2. Reproduction

Under node, with Infusion loaded by `require`:

```js
const defined = {a: "x", b: "y"};
fluid.def("t.plain", {$layers: "fluid.component", materials: defined, list: [1, 2],
    joined: "$compute:fluid.identity({self}.materials.a)",
    whole: {$compute: {func: m => m.a + "/" + m.b, args: ["{self}.materials"]}},
    listLength: {$compute: {func: l => l.length, args: ["{self}.list"]}}});
const that = fluid.initFreeComponent("t.plain");
that.materials.a = "NEW";   // that.materials is `defined` itself, not a proxy
that.list.push(3);
fluid.cell.stabilize();
// joined: "x", whole: "x/y", listLength: 2 - none updated
// defined is now {a: "NEW", b: "y"}, and a second instance of t.plain starts with it
```

`fluid.setForComponent(that, ["materials", "a"], "NEW")` works correctly - the fault lies only in the proxy handing out
bare material. The cases first tried under node appeared to pass because they read the mutated object straight back.

## 3. A fix attempted, and why it was withdrawn

Never handing out bare material - proxying a plain object or array not mat-forming over its own sited signal
(`fluid.getForComponent(shadow, segs)`), or at the site it is sourced from - fixes the reproduction: computations see
the write, the layer's definition is untouched, a second instance starts clean. But:
- proxying arrays failed 71 tests: `$for` rendering, iteration, and anything taking the material for a true array -
  `Array.isArray` is false for a proxy whose target is a signal;
- proxying plain objects alone still failed 43: `$for` rendering and keyed lists, writes through iteration variables
  reaching their source (the todo-list demos), "Ask me anything", and tests asserting that material is shared or
  uncloned ("Expansion fringe test", "Shape cognition test", "Merge records of definitions shared…").

So handing out bare material is relied upon - by list rendering, by the following of writes upstream through
iteration variables, and by tests of sharing. The change was reverted; Infusion is as it was.

## 4. Options

- **Proxy all material**, and bring list rendering and upstream writes to accept proxies - the principled fix, and the
  largest; arrays need a proxy which is a true array, e.g. one whose target is an array kept in step with the signal.
- **Freeze material handed out bare** (in development at least), so that a write within it throws rather than corrupting
  the layer - a loud failure in place of a silent one, leaving writes to be made through `fluid.setForComponent` or by
  writing the member whole. Material legitimately mutated in place would show up as errors.
- **Clone material on merge**, so that a mutation at least no longer reaches the layer's definition or other instances -
  but it would still notify nothing.

Meanwhile, the page writes its materials whole (`sw.profilePage.setMaterial`), which works.

## 5. Resolution: the material of a layer's definition is frozen

Decided: there should never be an attempt to mutate such material. `fluid.def` now freezes the material of each layer
as it is defined (`fluid.freezeLayerMaterial`, in Fluid.js): every plain object and array within the definition, at
every level, once each, so that a cycle is no hazard. A write within it - `that.materials.a = "NEW"`, `that.list.push(3)`
- now throws a `TypeError` in strict code, rather than altering the definition and every later instance. Material is
written by writing the member whole, or with `fluid.setForComponent`, as before.

**Where the freeze is applied.** Freezing material as the proxy hands it out bare was tried first, and failed 57 view
tests: bare material includes the framework's own working state - a view's `vTree`, whose vnodes the renderer stamps
with `listKey` - and vnodes refer back to their parents, so that an unguarded recursive freeze never ended. The hazard
named is the material of a definition, shared by every instance; computed material belongs to its computation alone.
So the freeze is applied where definitions enter, and computed material is left as it was.

**What it exposed.**
- **Tests mutating member arrays.** Four tests kept logs as member arrays which effects pushed to - "Writes to component
  members with an excluded source…", "A write made by an effect inherits the source… - FLUID-5498", "A write to a
  member defined by a reference…" and "A debounced effect runs once its arguments have rested…". Their logs are now
  held outside the component, on the layer's namespace, e.g. `fluid.tests.sourced.log`.
- **A latent fault in `fluid.proxyMat`.** Its `getOwnPropertyDescriptor` trap reported a frozen property of the material
  as non-configurable whenever its target - the signal - held a property of the same name, which a cell does in `name`;
  the language forbids a proxy so to report a property which its target holds configurable. Material with a frozen `name`,
  e.g. the initial value of a reactive root `{items: [{name: "first"}]}`, broke enumeration of it through its proxy.
  The trap now reports non-configurability only where the target's own property is itself non-configurable.

**Tests** in `FluidILTests.js`: "A write within the material of a layer's definition throws, rather than altering the
definition", and "Frozen material whose keys a signal also holds is read through a proxy".

**Checked:** Infusion's node tests (2762), browser QUnit tests (463) and demo scripts (63); the social.wiki proof of
concept's smoke test and the self-templating page's test. Not yet run: the "Edit in Infusion" extension's scenarios,
whose wend pages define layers of their own, which the sandbox declined to run.

## 6. Towards proxying all definition material - analysis

Proposed: the *material of a layer's definition* should be mat-forming - whatever appears within a definition,
whether or not it is reactive. An experiment proxying all plain material (2026-12-04, reverted) showed what goes wrong
when this is done naively, and so what the change must include:

1. **A nested write needs an anchor.** Within a reactive root, `fluid.setForComponent` finds the root and writes it back
   whole, changed at the path (`fluid.setImmutable`). Plain material has no root, so a write to `materials.a` made a
   cell at that leaf path in the live layer (`fluid.pathToLive`), after which the live layer held `materials` as an
   object holding a cell, and a later write of the whole member failed - `existing.set is not a function`. So a member
   holding definition material must be an **implicit reactive root**: a write beneath it an immutable update of the
   member written whole - notified, recorded in history, and copying rather than mutating, so that it works over
   frozen material.
2. **Computed products are not material.** Most failures came from proxying the results of computations - above all
   a view's `vTree`, which holds cells (a vnode's `text`): proxied, they were designalised, and list rendering rendered
   nothing (`that.view.vTree.children[0].text.get is not a function`). The criterion must be provenance: material
   merged from definitions and user arguments, not every plain value a member holds. The means exist: the layer map,
   built as layers merge, already marks reactive roots, and `fluid.transferShadowMap` carries the marks into the shadow
   map which `fluid.isMatForming` consults - definition material could be marked in the same pass.
3. **Arrays are no obstacle.** Arrays within reactive roots have long been proxied, and fail `Array.isArray`, since a
   proxy's target is the cell; the framework unwraps where it needs a true array (e.g. `mapArg:
   fluid.deproxyAndDesignal` in list rendering). Definition arrays would join them - user code testing
   `Array.isArray(that.list)` would see `false`, as it already does of a reactive root's arrays.
4. **Identity.** Material read through a proxy is no longer `===` the definition's object. Tests asserting the sharing or
   cloning of definition material ("Expansion fringe test", "Shape cognition test", "Merge records of definitions
   shared…") will need revisiting.
5. **Cost.** Every read of option-like material forms a proxy.

**Freezing must stay.** Proxying governs only reads through a component's proxy. Computations, effects and methods
receive their arguments deproxied: a `$compute`, `$effect` or `$method` given `{self}.materials` receives the bare
definition object itself (checked - not a proxy, the definition's own, frozen). So does `fluid.unwrapProxy`, and
`fluid.def(name)` read back. On those routes freezing is the only guard against corrupting the definition. The two
are complementary - the proxy routes writes, the freeze stops mutation on every route the proxy does not cover - and do
not conflict, since an immutable update copies.

## 7. A limited experiment: definition material as mat-forming

(2026-12-04.) The model: material *sourced from the direct arguments to `fluid.def`* - or a component's user arguments -
is mat-forming, and is proxied wherever it is read or written; anything which emerges as the output of a `$compute` or
the like is *free material*, and is not touched at all.

**Implemented as** `fluid.definitionMaterialIsMatForming` in FluidIL.js, left in place but switched off. As each instance
is computed, after `fluid.transferShadowMap`, `fluid.markDefinitionMaterial` marks as a reactive root, in the shadow map,
each top-level member whose merged material is plain definition material (`fluid.isDefinitionMaterial`): an object or
array holding no directive record (a key beginning `$`), no reference, and no object other than plain ones. Computed
products never pass through the merge, so are never marked. Marking as a reactive root makes the member mat-forming
everywhere at once - reads through the component's proxy, the arguments of computations, effects and methods (which
already arrive as proxies wherever material is mat-forming), and nested writes, as immutable updates of the member
written whole.

**What it fixes.** The reproduction of §2 behaves as it should: a computation of `{self}.materials.a`, and one of the
whole member, see a nested write; `that.list.push(3)` is applied, and notified; the definition is untouched; a second
instance starts from it. Plain definition material arrives at a `$compute` or `$method` as a proxy.

**The damage** - of 2762 assertions, 14 fail, in four tests and one group; no test file stops early:
1. **By design** - "A write within the material of a layer's definition throws…" (2): the nested write it expects to
   throw now succeeds. It would be rewritten to assert that the write is applied.
2. **Proxy identity across turnover** - "Computed arg sensitivity" ("Effect reading plain member not rerun by turnover")
   and "$bindable rebinds on genuine change of its arguments only - FLUID-7021" (3). An argument which is now a proxy
   is a fresh proxy after each turnover of its component, since proxies are cached in the shadow map, which turnover
   remakes - so it looks changed: the effect reruns, the bindable rebinds. Arguments within reactive roots presumably
   behave so already, untested. The remedy: compare arguments by the material they front (deproxied), or cache proxies
   by site so that they survive turnover.
3. **"Ask me anything"** (8, in the tldraw demo's tests): reading `stanzas.introduction.documentation` of the system
   prompt component fails, outside a computation, as unavailable ("Component at path undefined has no member
   documentation"). Not yet diagnosed: in isolation, neither an absent key within definition material, nor a stanza
   nulled by a derived layer, fails - something particular to the arena's prompt layers.

So the model's fallout is small and of two kinds, beyond the test which expected the old behaviour: the identity of
proxies across turnover, and one unexplained failure in the arena's prompt. Freezing (§5) stays in place meanwhile; under
this model it would guard only the explicit escape hatches, `fluid.unwrapProxy` and `fluid.def(name)` read back.

## 8. The remaining failures resolved - the model switched on

(2026-12-04.) Each of §7's failures had a cause in the framework, now fixed, and the model is switched on
(`fluid.definitionMaterialIsMatForming`): Infusion's node tests (2769), browser QUnit tests (464) and demo scripts (63),
and the social.wiki proof of concept's two tests, all pass.

1. **Proxy identity across turnover.** `fluid.proxyMat` held each proxy in the shadow map, which turnover remakes, so
   that an argument which is a proxy looked changed after every turnover - an effect reran, a bindable rebound. A
   proxy onto the sited signal of its path is now held beside that signal, in the shadow's `sitedRefMap`, which
   survives turnover, and keeps its identity. (Arguments within reactive roots were subject to the same fault.)
2. **A key absent from material merged from several layers read as unavailable.** `fluid.getThroughSignalsImpl` took
   any object bearing a `$m` record for a component lacking a member - but material merged from several layers, e.g.
   the arena's prompt `stanzas` with a stanza refined by a derived layer, bears one of its own. A missing member is now
   reported only of a component, whose `$m` is its shadow (`fluid.isShadow`); an absent key reads as undefined, as of
   any plain object. This was the "Ask me anything" failure.
3. **Array proxies were not arrays.** A proxy passes `Array.isArray` exactly when its target is an array, and a proxy's
   target was the signal - so no array proxy, of a reactive root's array or of definition material, was an array.
   `Array.prototype.flat`, in `fluid.definedLayers`, would not spread one, so that `fluid.firstDefinedLayer` chose no
   layer - the live example's failure in the browser. Array material is now proxied over a stand-in array: every trap
   reads through the signal as before, including `has`, which `flat` consults before reading each index; the
   stand-in's non-configurable `length` is reported as the invariants of proxies require.
4. **The test expecting a nested write to throw** is rewritten: the write is applied, and notifies, and the definition
   is unaltered and frozen.

Tests: "A write within the material of a layer's definition is applied to the component, leaving the definition
unaltered", "A key absent from material merged from several layers reads as undefined", "Array material read through
a proxy is an array", "Frozen material whose keys a signal also holds is read through a proxy".

**Open:** members whose material mixes literals and references are not yet marked - they keep their former treatment,
mat-forming only where their references make signals; marking them would need the links of reactive roots
(`fluid.extractReactiveLinks`). The "Edit in Infusion" extension's 17 scenarios all pass under the model (384 checks,
2026-12-05).
