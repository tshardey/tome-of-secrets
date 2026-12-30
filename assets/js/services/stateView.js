/**
 * Read-only state view: an adapter-shaped object for calculations that must not write.
 *
 * The view is Object.create(stateAdapter), so every read method (getBook, getActiveAssignments,
 * getSameBookLinks, isSecondaryQuestForBook, getDustyBlueprints, ...) runs unchanged against the
 * view's own `state`, a scratch copy. Every method that could persist or emit is replaced by one
 * that throws, so a calculation run over the view can change its scratch `state` directly but can
 * never reach storage, the cloud sync events or the UI listeners.
 *
 * Used by the Finished sheet's preview (finishPreview.js) to run the same completion core the
 * real completion runs, without saving anything.
 */

/**
 * Method name prefixes that mutate StateAdapter state. Any method starting with one of these is
 * blocked on a view. tests/stateView.test.js checks every StateAdapter method that persists
 * (calls setStateKey, updateStateKeys or a _persist / list helper) is covered by this list.
 * A new StateAdapter writer whose name starts with a verb not listed here (record..., toggle...)
 * must add that verb, or a view would let it write.
 */
export const STATE_VIEW_BLOCKED_PREFIXES = Object.freeze([
    'add', 'remove', 'update', 'set', 'move', 'mark', 'place', 'spend', 'consume', 'complete', 'link',
    'unlink', 'delete', 'deduct', 'increment', 'clear', 'redeem', 'refund', 'expire', 'reset',
    'undo', 'refresh', 'apply', 'sync', 'credit', 'reload', 'buy',
    '_persist', '_mutate', '_replace', '_remove', '_unequip'
]);

/** Names blocked outright, whatever their prefix. */
const BLOCKED_NAMES = new Set(['emit', 'on', 'off']);

/**
 * @param {string} name
 * @returns {boolean} true when a view blocks this method
 */
export function isStateViewBlockedMethod(name) {
    if (BLOCKED_NAMES.has(name)) return true;
    return STATE_VIEW_BLOCKED_PREFIXES.some(prefix => name.startsWith(prefix));
}

function cloneState(state) {
    if (typeof structuredClone === 'function') {
        try {
            return structuredClone(state);
        } catch (_e) {
            // fall through to the JSON round-trip (plain JSON shapes only)
        }
    }
    return JSON.parse(JSON.stringify(state ?? {}));
}

function methodNames(adapter) {
    const names = new Set();
    for (let proto = Object.getPrototypeOf(adapter); proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
        for (const name of Object.getOwnPropertyNames(proto)) {
            if (name === 'constructor') continue;
            const descriptor = Object.getOwnPropertyDescriptor(proto, name);
            if (descriptor && typeof descriptor.value === 'function') names.add(name);
        }
    }
    for (const name of Object.keys(adapter)) {
        if (typeof adapter[name] === 'function') names.add(name);
    }
    return names;
}

/**
 * @param {Object} stateAdapter - the live StateAdapter
 * @param {{ state?: Object, getBook?: (id: string) => Object|null }} [options]
 *   state: the scratch state (default: a deep copy of stateAdapter.state)
 *   getBook: overrides the book lookup (default: the adapter's own, read through the view's state)
 * @returns {Object} a read-only view
 */
export function createStateView(stateAdapter, { state, getBook } = {}) {
    if (!stateAdapter) throw new Error('createStateView needs a stateAdapter');
    const view = Object.create(stateAdapter);
    Object.defineProperty(view, 'state', {
        value: state ?? cloneState(stateAdapter.state),
        writable: true,
        enumerable: true
    });
    Object.defineProperty(view, 'listeners', { value: new Map(), enumerable: false });
    for (const name of methodNames(stateAdapter)) {
        if (!isStateViewBlockedMethod(name)) continue;
        Object.defineProperty(view, name, {
            value() {
                throw new Error(`stateView is read-only: ${name}`);
            },
            enumerable: false
        });
    }
    for (const name of BLOCKED_NAMES) {
        if (Object.prototype.hasOwnProperty.call(view, name)) continue;
        Object.defineProperty(view, name, {
            value() {
                throw new Error(`stateView is read-only: ${name}`);
            },
            enumerable: false
        });
    }
    if (typeof getBook === 'function') {
        Object.defineProperty(view, 'getBook', { value: getBook, enumerable: false });
    }
    return view;
}
