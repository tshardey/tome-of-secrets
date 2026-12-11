/**
 * Overflow finder shared by the layout specs (phone-sections.spec.js, desktop-sections.spec.js).
 * It runs inside the page: specs pass `findOverflow.toString()` to page.evaluate and rebuild it
 * there, so it must stay self-contained (no closures over Node-side values).
 */

/**
 * Visible elements inside `root` whose box crosses the viewport's left or right edge,
 * except inside an in-viewport horizontal scroller (an intentional scroll row).
 * Returns a readable selector per offender.
 */
function findOverflow(root, vw) {
    const describe = (el) => {
        let s = el.tagName.toLowerCase();
        if (el.id) s += `#${el.id}`;
        const classes = Array.from(el.classList).slice(0, 2);
        if (classes.length) s += `.${classes.join('.')}`;
        return s;
    };
    const inScroller = (el) => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const ox = getComputedStyle(p).overflowX;
            if (ox === 'auto' || ox === 'scroll') {
                const r = p.getBoundingClientRect();
                if (r.left >= -1 && r.right <= vw + 1) return true;
            }
        }
        return false;
    };
    const clippingAncestor = (el) => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const ox = getComputedStyle(p).overflowX;
            if (ox === 'hidden' || ox === 'clip') return p;
            if (ox === 'auto' || ox === 'scroll') return null; // scrollers are handled separately
        }
        return null;
    };
    const out = [];
    for (const el of root.querySelectorAll('*')) {
        if (!el.checkVisibility || !el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) continue;
        const cs = getComputedStyle(el);
        // A vertical scroller (overflow-y: auto makes overflow-x auto too) that also scrolls
        // sideways is clipping content, not an intentional scroll row.
        if (['auto', 'scroll'].includes(cs.overflowY) && cs.overflowX !== 'hidden'
            && el.scrollWidth > el.clientWidth + 1 && el.scrollHeight > el.clientHeight + 1) {
            out.push(`${describe(el)} scrolls sideways (${el.scrollWidth} > ${el.clientWidth})`);
        }
        if (cs.position === 'fixed') continue; // overlays are checked on their own
        if (cs.clip && cs.clip !== 'auto') continue; // visually hidden
        const r = el.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1) continue;
        // Cut off by an ancestor that hides overflow (e.g. a card wider than its column).
        const clipper = clippingAncestor(el);
        // Inside a visually hidden element (e.g. a stacked table's thead): not on screen.
        if (clipper && (getComputedStyle(clipper).clip !== 'auto' || clipper.getBoundingClientRect().width <= 1)) continue;
        if (clipper) {
            const c = clipper.getBoundingClientRect();
            if (r.right > c.right + 1 || r.left < c.left - 1) {
                out.push(`${describe(el)} clipped by ${describe(clipper)} [${Math.round(r.left)}..${Math.round(r.right)} in ${Math.round(c.left)}..${Math.round(c.right)}]`);
                continue;
            }
        }
        if (r.right <= vw + 1 && r.left >= -1) continue;
        if (inScroller(el)) continue;
        out.push(`${describe(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
    }
    // Report the outermost offenders first; children of an offender usually follow it.
    return out.slice(0, 15);
}

module.exports = { findOverflow };
