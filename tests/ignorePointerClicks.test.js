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

    test.each(['pointerdown', 'mousedown'])('%s cannot move focus inside the window, and can afterwards', (type) => {
        const press = () => {
            // A browser's pointerdown has detail 0, unlike its mousedown.
            const event = new MouseEvent(type, { bubbles: true, cancelable: true, detail: type === 'mousedown' ? 1 : 0 });
            button.dispatchEvent(event);
            return event.defaultPrevented;
        };
        ignorePointerClicks();
        expect(press()).toBe(true);
        jest.advanceTimersByTime(499);
        expect(press()).toBe(true);
        jest.advanceTimersByTime(1);
        expect(press()).toBe(false);
    });

    test('leaves touchstart alone, so the page still scrolls', () => {
        ignorePointerClicks();
        const event = new Event('touchstart', { bubbles: true, cancelable: true });
        button.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
    });

    test('a second call restarts the window without stacking listeners', () => {
        // The document's listeners, as a browser keeps them: the same function counts once per type.
        const listeners = { click: new Set(), pointerdown: new Set(), mousedown: new Set() };
        const counts = () => Object.values(listeners).map((set) => set.size);
        const { addEventListener, removeEventListener } = document;
        jest.spyOn(document, 'addEventListener').mockImplementation(function add(type, fn, options) {
            listeners[type]?.add(fn);
            addEventListener.call(this, type, fn, options);
        });
        jest.spyOn(document, 'removeEventListener').mockImplementation(function remove(type, fn, options) {
            listeners[type]?.delete(fn);
            removeEventListener.call(this, type, fn, options);
        });

        ignorePointerClicks();
        jest.advanceTimersByTime(300);
        ignorePointerClicks();
        expect(counts()).toEqual([1, 1, 1]);
        jest.advanceTimersByTime(300); // past the first window, inside the second
        click(1);
        expect(clicked).not.toHaveBeenCalled();

        jest.advanceTimersByTime(200);
        expect(counts()).toEqual([0, 0, 0]);
        expect(jest.getTimerCount()).toBe(0);
        click(1);
        expect(clicked).toHaveBeenCalledTimes(1);
    });

    test('an ignored click does not restart the window by itself', () => {
        ignorePointerClicks();
        jest.advanceTimersByTime(400);
        click(1);
        jest.advanceTimersByTime(100);
        click(1);
        expect(clicked).toHaveBeenCalledTimes(1);
    });

    describe('until a pause', () => {
        /** Click `count` times, `gap` ms apart, and stop right after the last. */
        const clickOn = (count, gap) => {
            for (let i = 0; i < count; i += 1) {
                jest.advanceTimersByTime(gap);
                click(1);
            }
        };

        test('goes on while the clicks do, and ends half a second after the last', () => {
            ignorePointerClicks({ untilPause: true });
            clickOn(8, 400);
            expect(clicked).not.toHaveBeenCalled();
            jest.advanceTimersByTime(499);
            click(1);
            expect(clicked).not.toHaveBeenCalled();
            jest.advanceTimersByTime(500);
            click(1);
            expect(clicked).toHaveBeenCalledTimes(1);
            expect(jest.getTimerCount()).toBe(0);
        });

        test('a slow tap counts from when it is pressed', () => {
            ignorePointerClicks({ untilPause: true });
            jest.advanceTimersByTime(400);
            button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
            jest.advanceTimersByTime(300);
            click(1);
            expect(clicked).not.toHaveBeenCalled();
        });

        test('a plain call in the meantime does not take it back', () => {
            ignorePointerClicks({ untilPause: true });
            ignorePointerClicks(); // the room's own, as it opens
            clickOn(3, 400);
            expect(clicked).not.toHaveBeenCalled();
        });

        test('is over with the window: the next plain call is plain', () => {
            ignorePointerClicks({ untilPause: true });
            jest.advanceTimersByTime(500);
            ignorePointerClicks();
            clickOn(2, 300);
            expect(clicked).toHaveBeenCalledTimes(1);
        });

        test('ends after 10.5 seconds at the most, however long the clicks go on', () => {
            ignorePointerClicks({ untilPause: true });
            clickOn(99, 100); // up to 9.9 s
            expect(clicked).not.toHaveBeenCalled();
            jest.advanceTimersByTime(99);
            click(1); // the last that restarts it, just before 10 s
            clickOn(4, 100);
            expect(clicked).not.toHaveBeenCalled();
            clickOn(1, 101); // 10.5 s
            expect(clicked).toHaveBeenCalledTimes(1);
        });

        test('never stops the keyboard, and keys do not make it longer', () => {
            ignorePointerClicks({ untilPause: true });
            jest.advanceTimersByTime(400);
            expect(click(0).defaultPrevented).toBe(false);
            expect(clicked).toHaveBeenCalledTimes(1);
            jest.advanceTimersByTime(100);
            click(1);
            expect(clicked).toHaveBeenCalledTimes(2);
        });
    });
});
