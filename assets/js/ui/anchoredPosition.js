/**
 * Where to put a `position: fixed` popover anchored to a button so it stays inside the viewport.
 *
 * Pure: give it the anchor's rect, the popover's measured size and the visible viewport, and it
 * returns fixed-position coordinates. It opens below the anchor when there is room, above when
 * only that fits, and otherwise on the roomier side with its height capped (the popover's content
 * scrolls inside it). Horizontally it right-aligns with the anchor (or left-aligns, with
 * `align: 'left'`) and is clamped to the gutters.
 *
 * @param {{top:number, bottom:number, left:number, right:number}} anchorRect - from getBoundingClientRect()
 * @param {{width:number, height:number}} popoverSize - the popover's natural size
 * @param {{width:number, height:number, offsetLeft?:number, offsetTop?:number}} viewport - see readViewport()
 * @param {{gap?:number, gutter?:number, align?:('right'|'left'), placementHeight?:number, minHeight?:number}} [options]
 *   gap: between anchor and popover (4px). gutter: distance kept from every viewport edge (16px).
 *   placementHeight: choose the side as if the popover were this tall, for content that grows
 *   later, so it does not jump sides (default: its height). minHeight: never cap it lower than
 *   this; when neither side has that much room it covers the anchor instead (default: 0).
 * @returns {{top:number, left:number, maxHeight:(number|null), placement:('below'|'above')}}
 *   maxHeight is null when the popover fits at its natural height.
 */
export function computeAnchoredPosition(anchorRect, popoverSize, viewport, options = {}) {
    const gap = options.gap ?? 4;
    const gutter = options.gutter ?? 16;
    const minX = (viewport.offsetLeft || 0) + gutter;
    const minY = (viewport.offsetTop || 0) + gutter;
    const maxX = (viewport.offsetLeft || 0) + viewport.width - gutter;
    const maxY = (viewport.offsetTop || 0) + viewport.height - gutter;
    const { width, height } = popoverSize;
    const placementHeight = Math.max(height, options.placementHeight ?? 0);

    const spaceBelow = maxY - (anchorRect.bottom + gap);
    const spaceAbove = (anchorRect.top - gap) - minY;

    let placement;
    if (placementHeight <= spaceBelow) {
        placement = 'below';
    } else if (placementHeight <= spaceAbove) {
        placement = 'above';
    } else {
        placement = spaceAbove > spaceBelow ? 'above' : 'below';
    }
    const space = Math.max(0, placement === 'above' ? spaceAbove : spaceBelow);
    const floor = Math.min(options.minHeight ?? 0, Math.max(0, maxY - minY));
    const cap = Math.max(space, floor);
    const maxHeight = height > cap ? cap : null;

    const shownHeight = maxHeight ?? height;
    let top = placement === 'below' ? anchorRect.bottom + gap : anchorRect.top - gap - shownHeight;
    // An anchor partly off screen (or minHeight) can still push it out; keep it inside the edges.
    top = clamp(top, minY, maxY - shownHeight);

    // Line up with the anchor's edge, then clamp; too wide means pin to the left gutter.
    const alignedLeft = options.align === 'left' ? anchorRect.left : anchorRect.right - width;
    const left = clamp(alignedLeft, minX, maxX - width);

    return { top, left, maxHeight, placement };
}

/** The visible viewport in fixed-position coordinates; visualViewport tracks the phone URL bar. */
export function readViewport(win = window) {
    const vv = win.visualViewport;
    if (vv) {
        return { width: vv.width, height: vv.height, offsetLeft: vv.offsetLeft, offsetTop: vv.offsetTop };
    }
    return { width: win.innerWidth, height: win.innerHeight, offsetLeft: 0, offsetTop: 0 };
}

/** Min wins over max, so a popover larger than the space pins to the top/left gutter. */
function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
}
