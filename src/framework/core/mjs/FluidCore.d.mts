export default fluid;
/**
 * A record explaining the cause that a value is unavailable.
 */
export type UnavailableCause = {
    /**
     * - A human-readable message describing the cause.
     */
    message: string;
    /**
     * - The variety assigned to the cause (e.g., "error", "config", "pending").
     */
    variety: string;
    /**
     * - An optional site associated with the cause of unavailability
     */
    site?: string | undefined;
    /**
     * - An optional hint towards correcting the cause, e.g. explaining a commonly
     * misunderstood construct which may be responsible for it
     */
    hint?: string | undefined;
};
/**
 * A marker representing an "Unavailable" state.
 */
export type Unavailable = UnavailableCause;
/**
 * A marker representing an unavailable state which has multiple causes.
 */
export type CausedUnavailable = Unavailable;
declare namespace fluid {
    let version: string;
    let Error: ErrorConstructor;
    let global: any;
    let _isLogging: boolean;
    function isLogging(): boolean;
    function setLogging(enabled: any): void;
    function log(...args: any[]): void;
    /**
     * Check whether the argument is a primitive type
     *
     * @param {any} value - The value to be tested
     * @return {Boolean} `true` if the supplied value is a JavaScript (ES5) primitive
     */
    function isPrimitive(value: any): boolean;
    /**
     * Converts the given argument into an array or shallow copies it.
     * - If the argument is `null` or `undefined`, returns an empty array.
     * - If the argument is a primitive value or not iterable, wraps it in a single-element array.
     * - If the argument is iterable, converts it into an array using the spread operator.
     * @param {any} arg - The value to be converted into an array.
     * @return {Array} An array representation of the input value.
     */
    function makeArray(arg: any): any[];
    /**
     * Compares two arrays for equality by checking if they have the same length
     * and if all elements at corresponding indices are strictly equal.
     *
     * @param {Array} array1 - The first array to compare.
     * @param {Array} array2 - The second array to compare.
     * @return {Boolean} `true` if the arrays are equal, `false` otherwise.
     */
    function arrayEqual(array1: any[], array2: any[]): boolean;
    /**
     * Pushes an element or elements onto an array, initialising the array as a member of a holding object if it is
     * not already allocated.
     * @param {Array|Object} holder - The holding object whose member is to receive the pushed element(s).
     * @param {String} member - The member of the <code>holder</code> onto which the element(s) are to be pushed
     * @param {Array|any} topush - If an array, these elements will be added to the end of the array using Array.push.apply.
     * If a non-array, it will be pushed to the end of the array using Array.push.
     */
    function pushArray(holder: any[] | Object, member: string, topush: any[] | any): void;
    /**
     * Iterates over the properties of an object, invoking a provided function for each item.
     *
     * @param {Object} source - The object or array to iterate over. If `null` or `undefined`, the function does nothing.
     * @param {Function} func - The function to be invoked for each item. It is called with two arguments:
     *   - `value` (any): The value of the current property or element.
     *   - `key` (String|Number): The key of the current property.
     */
    function each(source: Object, func: Function): void;
    let NoValue: symbol;
    /**
     * Transforms the properties of an object or elements of an array by applying a provided function to each item.
     *
     * @param {Object} source - The object to transform. If `null` or `undefined`, the function returns the input as-is.
     * @param {Function} func - The transformation function to apply to each item. It is called with two arguments:
     *   - `value` (any): The value of the current property or element.
     *   - `key` (String): The key of the current property .
     * @return {Object} A new object or array with transformed values. If `source` is `null` or `undefined`, it is returned unchanged.
     */
    function transform(source: Object, func: Function): Object;
    function invokeLater(func: any): number;
    namespace unavailablePriority {
        let pending: number;
        let config: number;
        let error: number;
    }
    /** @typedef {Object} UnavailableCause
     * A record explaining the cause that a value is unavailable.
     * @property {String} message - A human-readable message describing the cause.
     * @property {String} variety - The variety assigned to the cause (e.g., "error", "config", "pending").
     * @property {String} [site] - An optional site associated with the cause of unavailability
     * @property {String} [hint] - An optional hint towards correcting the cause, e.g. explaining a commonly
     *   misunderstood construct which may be responsible for it
     */
    /**
     * @typedef {UnavailableCause} Unavailable
     * A marker representing an "Unavailable" state.
     * @property {Any} staleValue - The most recently seen state of an unavailable value which is unavailable through
     *   depending on pending I/O
     */
    /** @typedef {Unavailable} CausedUnavailable
     * A marker representing an unavailable state which has multiple causes.
     * @property {UnavailableCause[]} causes - An array of cause records.
     */
    /**
     * Upgrades a cause value into a standardized cause object.
     * @param {Object|String|Error} cause - The cause to upgrade. Can be a string, Error, or object.
     * @param {String} defaultVariety - The default variety to assign if not present.
     * @return {UnavailableCause} The upgraded cause object.
     */
    function upgradeCause(cause: Object | string | Error, defaultVariety: string): UnavailableCause;
    /**
     * Formats an array of cause records into a human-readable string describing why a value is unavailable.
     * Each cause's message is included, separated by newlines.
     *
     * @param {UnavailableCause[]} causes - An array of cause records explaining the unavailability.
     * @return {String} A formatted string listing all cause messages.
     */
    function formatCauses(causes: UnavailableCause[]): string;
    /**
     * Applies a fresh set of causes and variety to an existing Unavailable instance. Single or multiple supplied
     * cause will be upgraded via fluid.upgradeCause.
     *
     * @param {Unavailable} instance - The object to annotate with unavailability information.
     * @param {Object|Array|String|Error} [cause={}] - The cause or array of causes for unavailability.
     *        Can be a string, Error, object, or array of these.
     * @param {String} [variety="error"] - The variety of unavailability (e.g., "error", "config", "pending").
     * @return {Unavailable} The annotated instance.
     */
    function applyUnavailable(instance: Unavailable, cause?: Object | any[] | string | Error, variety?: string): Unavailable;
    /**
     * Create a marker representing an "Unavailable" state with an associated cause or list of causes, which each
     * contain an site address or external resource (e.g. URL) responsible for unavailability of this value.
     * The marker is mutable.
     *
     * @param {Object|Array<UnavailableCause>} [cause={}] - A list of dependencies or reasons for unavailability.
     * @param {String} [variety="error"] - The variety of unavailable value:
     * * "error" indicates a syntax or structural issue that needs design intervention.
     * * "config" indicates the value is not available because it has been configured away
     * * "pending" indicates pending I/O - a stale value may be stored at `staleValue` representing a previous evaluation
     * @return {Unavailable} A marker of type "Unavailable".
     */
    function unavailable(cause?: Object | Array<UnavailableCause>, variety?: string): Unavailable;
    /**
     * Creates an "Unavailable" marker representing a value that is pending due to I/O.
     * Sets the variety to "pending", provides a standard message, and records the site and stale value.
     *
     * @param {Any} staleValue - The most recently seen value before it became unavailable due to pending I/O.
     * @param {String} site - The site or resource (e.g. URL) responsible for the pending I/O.
     * @return {Unavailable} An object representing the unavailable state due to pending I/O.
     */
    function pending(staleValue: Any, site: string): Unavailable;
    function isPending(value: any): boolean;
    function isConfigUnavailable(value: any): boolean;
    /**
     * Check if an object is a marker of type "Unavailable"
     *
     * @param {Object} totest - The object to test.
     * @return {Boolean} `true` if the object is a marker of type "Unavailable", otherwise `false`.
     */
    function isUnavailable(totest: Object): boolean;
    function isErrorUnavailable(totest: any): boolean;
    function deproxyUnavailable(target: any): any;
    /**
     * Extracts the array of causes from an "Unavailable" marker.
     * If the marker has a `causes` property, returns it; otherwise, returns an array containing the unwrapped marker itself.
     *
     * @param {Unavailable} unavailable - The "Unavailable" marker to extract causes from.
     * @return {UnavailableCause[]} An array of cause records explaining the unavailability.
     */
    function unavailableToCauses(unavailable: Unavailable): UnavailableCause[];
    /**
     * Merge two "unavailable" markers into a single marker, combining their causes.
     * If the existing marker is `null` or `undefined`, the fresh marker is returned as-is.
     *
     * @param {Unavailable|null|undefined} existing - The existing "unavailable" marker, or `null`/`undefined` if none exists.
     * @param {Unavailable} fresh - The new "unavailable" marker to merge with the existing one.
     * @return {Unavailable} A combined "unavailable" marker with merged causes, or the fresh marker if no existing marker is provided.
     */
    function mergeUnavailable(existing: Unavailable | null | undefined, fresh: Unavailable): Unavailable;
    /**
     * Merges multiple results into a single unavailable object.
     * @param {Array} values - An array of values to check for unavailability
     * @return {Unavailable|null} unavailable - The merged unavailable result, or null if no supplied values were unavailable
     */
    function mergeUnavailables(values: any[]): Unavailable | null;
    /** Support for traversing substrate via string paths **/
    function getPathSegmentImpl(accept: any, path: any, i: any): any;
    /** Parse an IL path separated by periods (.) into its component segments.
     * @param {String} path - The path expression to be split
     * @return {String[]} Path parsed into segments.
     */
    function parsePath(path: string): string[];
    /**
     * Optionally parse a path expression into its component segments.
     * If the input is a primitive value (e.g., a string), it is parsed into segments using `fluid.parsePath`.
     * If the input is already an array of segments, it is returned unchanged.
     *
     * @param {String|String[]} path - The path expression to be split into segments,
     *     or an array of path segments.
     * @return {String[]} The path represented as an array of segments.
     */
    function pathToSegs(path: string | string[]): string[];
    namespace missingPolicies {
        export function unavailable(root: any, path: any): UnavailableCause;
        export function error_1(root: any, path: any): any;
        export { error_1 as error };
    }
    /**
     * Retrieve the value at a specified path within a nested object structure.
     * Traverses the object hierarchy based on the path segments.
     *
     * @param {Object} root - The root object to begin traversal from.
     * @param {String|String[]} path - The path to the desired value, specified as a string or an array of path segments.
     * @param {"unavailable"|"error"} [missingPolicy] - An optional policy from `fluid.missingPolicies` to be followed if a value is not found
     * @return {any} The value at the specified path, or `undefined` if the path traverses beyond defined objects.
     */
    function get(root: Object, path: string | string[], missingPolicy?: "unavailable" | "error"): any;
    /**
     * Set a value at a specified path within a nested object structure.
     * Creates intermediate objects as needed to ensure the path exists.
     *
     * @param {Object} root - The root object to begin traversal from.
     * @param {String|String[]} path - The path to the location where the value should be set, specified as a string or an array of path segments.
     * @param {any} newValue - The value to set at the specified path.
     */
    function set(root: Object, path: string | string[], newValue: any): void;
    /** Managing the global namespace **/
    /** Returns any value held at a particular global path. This may be an object or a function, depending on what has been stored there.
     * @param {String|String[]} path - The global path from which the value is to be fetched
     * @return {any} The value that was stored at the path, or a fluid.unavailable value if there is none.
     */
    function getGlobalValue(path: string | string[]): any;
    /**
     * Set a value in the global namespace at a specified path.
     * This uses `fluid.set` to traverse and create the necessary structure within `fluid.global`.
     * @param {String|String[]} path - The path in the global namespace where the value should be set, specified as a string or an array of path segments.
     * @param {any} value - The value to set at the specified global path.
     */
    function setGlobalValue(path: string | string[], value: any): void;
    /** Ensures that the supplied path has an object allocated in the global Infusion namespace, and retrieves the current value.
     * If no value is stored, a fresh {} will be assigned at the path, and to all currently empty paths leading to the global namespace root.
     * In a browser environment, the global Infusion namespace is rooted in the global `window`.
     * @param {String|String[]} path - The global path at which the namespace is to be allocated.
     * @return {any} Any current value held at the supplied path - or a freshly allocated {} to be held at that path if it was previously empty
     */
    function registerNamespace(path: string | string[]): any;
}
//# sourceMappingURL=FluidCore.d.mts.map