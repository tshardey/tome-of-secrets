/**
 * What the player sees of a spot of a wide room whose list was just opened: '' when the picture, the
 * spot, its row and the first thing to choose are all in sight, or else what is wrong.
 */
const spotSight = (page, section, id) => page.evaluate(([sectionId, spotId]) => {
    const room = document.querySelector(`[data-tab-panel="${sectionId}"]`);
    const boxOf = (el) => el.getBoundingClientRect();
    const [picture, frame] = ['.heart-room__picture', '.heart-frame'].map((selector) => boxOf(room.querySelector(selector)));
    const place = room.querySelector(`[data-place-spot="${spotId}"]`);
    const toggle = boxOf(place.querySelector('button'));
    const first = place.querySelector('[data-place="thing"]');
    const mark = room.querySelector('.heart-spot-mark');
    if (!first || mark?.dataset.spot !== spotId) return 'no list or no mark';
    const spotMark = boxOf(mark);
    const middle = [(spotMark.left + spotMark.right) / 2, (spotMark.top + spotMark.bottom) / 2]; // floor-4 stands at the edge
    const { left, width, top, bottom } = boxOf(first);
    const free = document.querySelector('.bottom-bar').getClientRects().length > 0 ? boxOf(document.querySelector('.bottom-bar')).top : window.innerHeight;
    const problems = {
        'the picture is not in the window': frame.top < 0 || frame.bottom > window.innerHeight,
        'the picture is too low': frame.height <= 140,
        'the spot is not in the picture': middle[0] < frame.left || middle[0] > frame.right || middle[1] < frame.top || middle[1] > frame.bottom,
        'the row is behind the picture': toggle.top < picture.bottom - 1 && toggle.left < picture.right,
        'the row is too small': toggle.height < 43.5 || toggle.width < 200,
        'the first thing is too low': bottom > free + 0.5,
        'the first thing is covered': [top + 2, bottom - 2].some((y) => !first.contains(document.elementFromPoint(left + width / 2, y)))
    };
    return Object.keys(problems).filter((name) => problems[name]).join('; ');
}, [section, id]);

module.exports = { spotSight };
