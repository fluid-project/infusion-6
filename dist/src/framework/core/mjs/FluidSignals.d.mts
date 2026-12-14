export default fluid;
export type CacheState = number;
/**
 * A "fit" or connected region of updating graph
 */
export type Fit = {
    /**
     * - An array of cells for which the _consumedSources member has been set during this fit.
     */
    targetsConsumed: Cell[];
    /**
     * - An array of source names, supplied to fluid.set, with which this fit has been marked
     */
    sources: string[];
    /**
     * - Indicates if this fit is currently active.
     */
    isActive: boolean;
};
/**
 * A reactive cell
 */
export type Cell = {
    /**
     * - Retrieves the current value of the cell.
     */
    get: (arg0: boolean | undefined, arg1: boolean | undefined) => any;
    /**
     * - Sets a new value for the cell.
     */
    set: (arg0: any) => void;
    /**
     * - Sets up or tears down a reactive computation
     * for the cell, which may be asynchronous by returning a promise or async iterable.
     */
    computed: (arg0: Function, arg1: Array<Cell>, arg2: ComputedProps | undefined) => Cell;
    /**
     * - The current value stored in the cell.
     */
    _value: any;
    /**
     * - A name or address for the cell.
     */
    name?: string | undefined;
    /**
     * - The cache state of the cell (clean, check, or dirty).
     */
    _state: CacheState;
    /**
     * - A "high watermark" of our _state at the point we went into a pending state
     */
    _prePendingState: CacheState;
    /**
     * - Cell from along which we were dirtied - follow it back with fluid.cell.findCause,
     * or fluid.cell.explain for the names along the whole chain of cause, including the writes which began it
     */
    _dirtyFrom: Cell | null;
    /**
     * - Why the cell was last given a value by `set`, if any were recorded - the
     * `cause` and `source` supplied to it, and any source markers in force - see fluid.cell.explain
     */
    _setCause: string[] | null;
    /**
     * - The cell whose update was in progress when this one was last given a value by
     * `set`, e.g. an effect writing to a component, or `null` if it was set from outside the graph
     */
    _setDuring: Cell | null;
    /**
     * - Cells that have us as sources (out links), in the order in which
     * they began to observe us, each with the number of times it does so - see fluid.cell.addObserver
     */
    _observers: Map<Cell, number> | null;
    /**
     * - Array of incoming edges which could update this node
     */
    _inEdges: Edge[] | null;
    /**
     * - Sources from which arcs have been traversed during this fit
     */
    _consumedSources: Cell[] | null;
    /**
     * - Captures dynamic dependency tracking information for an update which is in progress
     */
    _trackingRecord: CellTrackingRecord | null;
    /**
     * - The number of promises returned by the cell's asynchronous computation which have
     * yet to settle - an earlier one may settle whilst a later one is outstanding, e.g. one validating a later edit
     */
    _inFlight: number;
    /**
     * - The greatest staleness with which the cell was marked whilst its own update was in
     * progress, e.g. by an effect writing a value which one of its sources depends on, which is restored once the update
     * completes rather than being lost when the cell is marked clean - see fluid.cell.updateIfNecessary. A computed cell
     * is only so marked by a change to a source whose value its update has already received
     */
    _restale: CacheState;
    /**
     * - The sources whose values the update in progress has received
     */
    _receivedThisUpdate: Set<Cell> | null;
    /**
     * - Is this an effect node
     */
    _isEffect: boolean;
    /**
     * - If an effect, are we queued?
     */
    _isQueued: boolean;
    /**
     * - Whether fluid.cell.updateIfNecessary is bringing the cell up to date
     */
    _checking: boolean;
    /**
     * - The current update fit that the cell is enlisted in
     */
    _fit: Fit | null;
    /**
     * - The cell's own policy for when an update leaves its value morally unchanged - see
     * fluid.cell.isEquivalent
     */
    equiv?: Function | undefined;
};
/**
 * An edge between two reactive cells
 */
export type Edge = {
    /**
     * - The cell that we are the edge to (a computer for)
     */
    target: Cell;
    /**
     * - The key for the edge, either the first staticSource or null if there are not any
     */
    key: Cell | null;
    /**
     * - Sources in reference order, not deduplicated (in links)
     */
    sources: Cell[] | null;
    /**
     * - Static sources supplied
     */
    staticSources: Cell[] | null;
    /**
     * - The function to be called to compute the value
     */
    fn: Function;
    /**
     * - Set once the edge's computation has returned a promise or async iterable, after which
     * each update along it is treated as asynchronous from the outset - see fluid.cell.update
     */
    isAsync: boolean;
    /**
     * - Indicates if the edge's computation should be invoked on unavailable values
     */
    isFree: boolean;
    /**
     * - If a source is required for propagation across this edge. A source is usually a
     * String, but may be any value compared by identity, e.g. the shadow of a component - see `excludeSource: "self"` in
     * fluid.expandEffectRecord
     */
    includeSource: any;
    /**
     * - If an update with a particular source should not propagate across this edge
     */
    excludeSource: any;
    /**
     * - Optional function to be applied to map any arguments supplied to `fn`
     */
    mapArg: Function | null;
    /**
     * - Optional function to take charge of dispatch to `fn`
     */
    dispatcher: Function | null;
};
export type CellTrackingRecord = {
    /**
     * - The previous global reaction context.
     */
    prevReaction: Edge | null;
    /**
     * - The previous list of demanded source cells.
     */
    prevGets: Cell[] | null;
    /**
     * - The previous index in the sources array.
     */
    prevIndex: number;
};
export type ComputedProps = {
    /**
     * - Indicates if this is a "free" computation that will deliver unavailable values
     */
    isFree: boolean;
    /**
     * - Optional function to map arguments supplied to computation
     */
    mapArg?: Function | undefined;
    /**
     * - The identity of the relation amongst the cell's relations, overriding its first static
     * source - e.g. the path of the site in the component tree from which the relation is made, which survives the
     * replacement of the cells along it. See `fluid.cell.edgeKey`
     */
    key?: any;
};
export type UpdateRecorder = {
    /**
     * - Every cell whose computation was evaluated whilst the recorder was active, in order
     */
    cells: Set<Cell>;
    /**
     * - Stops the recording
     */
    stop: Function;
};
export type UpstreamRecord = {
    /**
     * - Every cell reached, including the roots
     */
    cells: Set<Cell>;
    /**
     * - The cells reached at which the walk ended - those with no sources, which are inputs
     * to the graph, set from outside it, and those at which `stop` ended it
     */
    leaves: Cell[];
};
declare namespace fluid {
    /**
     * *
     */
    type CacheClean = number;
}
import fluid from "./FluidCore.mjs";
//# sourceMappingURL=FluidSignals.d.mts.map