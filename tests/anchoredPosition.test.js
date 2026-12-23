import { computeAnchoredPosition, readViewport } from '../assets/js/ui/anchoredPosition.js';

/** A rect like getBoundingClientRect() returns. */
function rect(top, left, width = 44, height = 44) {
    return { top, left, width, height, right: left + width, bottom: top + height };
}

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const POPOVER = { width: 300, height: 360 };

describe('computeAnchoredPosition', () => {
    it('opens below the anchor when there is room, right-aligned with it', () => {
        const pos = computeAnchoredPosition(rect(100, 600), POPOVER, DESKTOP);
        expect(pos).toEqual({ placement: 'below', top: 148, left: 644 - 300, maxHeight: null });
    });

    it('opens above with a 4px gap when only above fits', () => {
        const pos = computeAnchoredPosition(rect(700, 600), POPOVER, DESKTOP);
        expect(pos.placement).toBe('above');
        expect(pos.top).toBe(700 - 4 - 360);
        expect(pos.top + POPOVER.height).toBe(700 - 4);
        expect(pos.maxHeight).toBeNull();
    });

    it('fits neither way: takes the larger side and caps its height to that space', () => {
        const viewport = { width: 1280, height: 500 };
        // below: 500 - 16 - (300 + 4) = 180; above: (256 - 4) - 16 = 236
        const above = computeAnchoredPosition(rect(256, 600), POPOVER, viewport);
        expect(above).toEqual({ placement: 'above', top: 16, left: 344, maxHeight: 236 });

        // below: 500 - 16 - (184 + 4) = 296; above: (140 - 4) - 16 = 120
        const below = computeAnchoredPosition(rect(140, 600), POPOVER, viewport);
        expect(below).toEqual({ placement: 'below', top: 188, left: 344, maxHeight: 296 });
        expect(below.top + below.maxHeight).toBe(500 - 16);
    });

    it('clamps to the right gutter for an anchor at the right edge', () => {
        // The anchor pokes past the right edge, so right-aligning would overflow.
        const pos = computeAnchoredPosition(rect(100, 1250, 44), POPOVER, DESKTOP);
        expect(pos.left).toBe(1280 - 16 - 300);
    });

    it('clamps to the left gutter for an anchor at the left edge', () => {
        const pos = computeAnchoredPosition(rect(100, 4), POPOVER, DESKTOP);
        expect(pos.left).toBe(16);
    });

    it('keeps a phone-width popover inside the 16px gutters near the bottom', () => {
        // Full usable width (390 - 2 x 16), anchored at the right of the card.
        const pos = computeAnchoredPosition(rect(790, 330), { width: 358, height: 360 }, PHONE);
        expect(pos.placement).toBe('above');
        expect(pos.left).toBe(16);
        expect(pos.left + 358).toBe(390 - 16);
        expect(pos.top).toBeGreaterThanOrEqual(16);
        expect(pos.top + 360).toBeLessThanOrEqual(790 - 4);
    });

    it('pins to the left gutter when the popover is wider than the space', () => {
        const pos = computeAnchoredPosition(rect(100, 200), { width: 400, height: 100 }, { width: 320, height: 600 });
        expect(pos.left).toBe(16);
    });

    it('works in visual-viewport coordinates (URL bar, pinch offset)', () => {
        const viewport = { width: 390, height: 700, offsetLeft: 0, offsetTop: 40 };
        // Visible bottom is 740 - 16; anchor bottom 640 + 4 leaves 80, so it opens above.
        const pos = computeAnchoredPosition(rect(596, 330), POPOVER, viewport);
        expect(pos.placement).toBe('above');
        expect(pos.top).toBe(596 - 4 - 360);
        expect(pos.top).toBeGreaterThanOrEqual(40 + 16);
    });

    it('an exact fit below still opens below', () => {
        // below: 800 - 16 - (380 + 4) = 400
        const pos = computeAnchoredPosition(rect(336, 600), { width: 300, height: 400 }, DESKTOP);
        expect(pos).toMatchObject({ placement: 'below', top: 384, maxHeight: null });
    });

    it('a tie between the two sides goes below', () => {
        // below: 500 - 16 - (272 + 4) = 208; above: (228 - 4) - 16 = 208
        const pos = computeAnchoredPosition(rect(228, 600), POPOVER, { width: 1280, height: 500 });
        expect(pos).toMatchObject({ placement: 'below', top: 276, maxHeight: 208 });
    });

    it('clamps into the viewport when the anchor is scrolled off the top', () => {
        const pos = computeAnchoredPosition(rect(-100, 600), POPOVER, DESKTOP);
        expect(pos.placement).toBe('below');
        expect(pos.top).toBe(16);
    });

    it('never returns a negative maxHeight', () => {
        const pos = computeAnchoredPosition(rect(10, 600, 44, 20), POPOVER, { width: 1280, height: 40 });
        expect(pos.maxHeight).toBe(0);
        expect(pos.top).toBeGreaterThanOrEqual(0);
    });

    it('clamps horizontally within a panned visual viewport', () => {
        const viewport = { width: 200, height: 800, offsetLeft: 100, offsetTop: 0 };
        const pos = computeAnchoredPosition(rect(100, 100), { width: 150, height: 100 }, viewport);
        expect(pos.left).toBe(116);
    });

    it('honours custom gap and gutter', () => {
        const pos = computeAnchoredPosition(rect(100, 4), POPOVER, DESKTOP, { gap: 10, gutter: 8 });
        expect(pos.top).toBe(154);
        expect(pos.left).toBe(8);
    });
});

describe('computeAnchoredPosition options (book selector, #234)', () => {
    it('left-aligns with the anchor, and still clamps to the right gutter', () => {
        expect(computeAnchoredPosition(rect(100, 200), POPOVER, DESKTOP, { align: 'left' }).left).toBe(200);
        expect(computeAnchoredPosition(rect(100, 1200), POPOVER, DESKTOP, { align: 'left' }).left).toBe(1280 - 16 - 300);
    });

    it('picks the side for placementHeight, so growing up to it never changes sides', () => {
        const anchor = rect(600, 200); // 136px below, 580px above
        const at = (height) => computeAnchoredPosition(anchor, { width: 300, height }, DESKTOP, { placementHeight: 336 });
        expect(computeAnchoredPosition(anchor, { width: 300, height: 100 }, DESKTOP).placement).toBe('below');
        expect(at(100)).toMatchObject({ placement: 'above', top: 600 - 4 - 100, maxHeight: null });
        expect(at(336)).toMatchObject({ placement: 'above', top: 600 - 4 - 336, maxHeight: null });
    });

    it('does not cap a popover that fits its side although placementHeight does not', () => {
        const pos = computeAnchoredPosition(rect(140, 200), { width: 300, height: 100 }, { width: 1280, height: 400 }, { placementHeight: 336 });
        expect(pos).toMatchObject({ placement: 'below', maxHeight: null });
    });

    it('never caps below minHeight: covers the anchor and stays inside the gutters', () => {
        const viewport = { width: 390, height: 260 };
        const pos = computeAnchoredPosition(rect(110, 20), POPOVER, viewport, { minHeight: 170 });
        expect(pos.maxHeight).toBe(170);
        expect(pos.top).toBeGreaterThanOrEqual(16);
        expect(pos.top + 170).toBeLessThanOrEqual(260 - 16);
    });

    it('minHeight gives way to a viewport shorter than it', () => {
        const pos = computeAnchoredPosition(rect(50, 20), POPOVER, { width: 390, height: 150 }, { minHeight: 170 });
        expect(pos).toMatchObject({ top: 16, maxHeight: 150 - 32 });
    });
});

describe('readViewport', () => {
    it('prefers visualViewport', () => {
        const win = { innerWidth: 390, innerHeight: 844, visualViewport: { width: 390, height: 700, offsetLeft: 0, offsetTop: 12 } };
        expect(readViewport(win)).toEqual({ width: 390, height: 700, offsetLeft: 0, offsetTop: 12 });
    });

    it('falls back to the window size', () => {
        expect(readViewport({ innerWidth: 1280, innerHeight: 800 })).toEqual({ width: 1280, height: 800, offsetLeft: 0, offsetTop: 0 });
    });
});
