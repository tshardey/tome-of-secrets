/**
 * @jest-environment jsdom
 */
import { ignorePointerClicks } from '../assets/js/ui/ignorePointerClicks.js';

describe('ignorePointerClicks', () => {
    let button;
    let clicked;

    beforeEach(() => {
        jest.useFakeTimers();
        document.body.innerHTML = '<a href="#x"><button type="button">Delete</button></a>';
        button = document.querySelector('button');
        clicked = jest.fn();
        button.addEventListener('click', clicked);
    });

    afterEach(() => {
        jest.runOnlyPendingTimers();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    /** A browser's click: detail counts pointer clicks, and is 0 for the keyboard. */
    const click = (detail) => {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail });
        button.dispatchEvent(event);
        return event;
    };

    test('stops pointer clicks inside the window, first or second of a pair', () => {
        ignorePointerClicks();
        expect(click(1).defaultPrevented).toBe(true);
        jest.advanceTimersByTime(499);
        expect(click(2).defaultPrevented).toBe(true);
        expect(clicked).not.toHaveBeenCalled();
    });

    test('lets a click through afterwards', () => {
        ignorePointerClicks();
        jest.advanceTimersByTime(500);
        expect(click(1).defaultPrevented).toBe(false);
        expect(clicked).toHaveBeenCalledTimes(1);
    });

    test('never stops keyboard activation', () => {
        ignorePointerClicks();
        expect(click(0).defaultPrevented).toBe(false);
        expect(clicked).toHaveBeenCalledTimes(1);
    });

    test('a second call restarts the window with the same single listener', () => {
        // The document's click listeners, as a browser keeps them: the same function counts once.
        const listeners = new Set();
        const { addEventListener, removeEventListener } = document;
        jest.spyOn(document, 'addEventListener').mockImplementation(function add(type, fn, options) {
            if (type === 'click') listeners.add(fn);
            addEventListener.call(this, type, fn, options);
        });
        jest.spyOn(document, 'removeEventListener').mockImplementation(function remove(type, fn, options) {
            if (type === 'click') listeners.delete(fn);
            removeEventListener.call(this, type, fn, options);
        });

        ignorePointerClicks();
        jest.advanceTimersByTime(300);
        ignorePointerClicks();
        expect(listeners.size).toBe(1);
        jest.advanceTimersByTime(300); // past the first window, inside the second
        click(1);
        expect(clicked).not.toHaveBeenCalled();

        jest.advanceTimersByTime(200);
        expect(listeners.size).toBe(0);
        expect(jest.getTimerCount()).toBe(0);
        click(1);
        expect(clicked).toHaveBeenCalledTimes(1);
    });
});
