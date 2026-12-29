import { boundsOf, zoomTo } from '../assets/js/utils/mapGeometry.js';
import { SHAPES, WINGS } from './fixtures/libraryMapView.js';

const SIZE = [2048, 1536];
const HEIGHT = SIZE[1] / SIZE[0]; // of the frame, in frame widths
const HEART = boundsOf([SHAPES.heart.outline]);
const wingBounds = (id) => boundsOf(WINGS.find((wing) => wing.id === id).rooms.map((number) => SHAPES[number].outline));

/** Where bounds end up in the frame, in frame widths. */
const inFrame = ({ left, top, right, bottom }, { x, y, scale }) => ({
    left: x + (left / SIZE[0]) * scale,
    right: x + (right / SIZE[0]) * scale,
    top: y + (top / SIZE[0]) * scale,
    bottom: y + (bottom / SIZE[0]) * scale
});

test('bounds go around all the outlines', () => {
    expect(boundsOf([[[5, 9], [20, 4]], [[3, 6], [7, 30]]])).toEqual({ left: 3, top: 4, right: 20, bottom: 30 });
});

test.each([['1', 1.80], ['2', 2.19], ['3', 2.19], ['4', 2.20], ['5', 2.26]])('wing %s zooms %f times', (id, scale) => {
    expect(zoomTo(wingBounds(id), SIZE, { fill: 0.96, clamp: true }).scale).toBeCloseTo(scale, 2);
});

test('the Heart zooms 3.11 times', () => {
    expect(zoomTo(HEART, SIZE, { fill: 0.96, clamp: true }).scale).toBeCloseTo(3.11, 2);
});

test.each(['1', '2', '3', '4', '5', 'heart'])('with clamp the zoom to %s shows all of it and nothing beyond the map', (id) => {
    const bounds = id === 'heart' ? HEART : wingBounds(id);
    const zoom = zoomTo(bounds, SIZE, { fill: 0.96, clamp: true });
    const map = inFrame({ left: 0, top: 0, right: SIZE[0], bottom: SIZE[1] }, zoom);
    expect(map.left).toBeLessThanOrEqual(0);
    expect(map.top).toBeLessThanOrEqual(0);
    expect(map.right).toBeGreaterThanOrEqual(1);
    expect(map.bottom).toBeGreaterThanOrEqual(HEIGHT);

    const shown = inFrame(bounds, zoom);
    expect(shown.left).toBeGreaterThanOrEqual(0);
    expect(shown.top).toBeGreaterThanOrEqual(0);
    expect(shown.right).toBeLessThanOrEqual(1);
    expect(shown.bottom).toBeLessThanOrEqual(HEIGHT);
});

test('every wing is held back by an edge of the map; without clamp it would show the night beyond', () => {
    ['1', '2', '3', '4', '5'].forEach((id) => {
        expect(zoomTo(wingBounds(id), SIZE, { fill: 0.96, clamp: true }))
            .not.toEqual(zoomTo(wingBounds(id), SIZE, { fill: 0.96, clamp: false }));
    });
});

test('the Heart at 1.5 fills the frame past its edges', () => {
    const shown = inFrame(HEART, zoomTo(HEART, SIZE, { fill: 1.5, clamp: false }));
    expect(shown.left).toBeLessThan(0);
    expect(shown.top).toBeLessThan(0);
    expect(shown.right).toBeGreaterThan(1);
    expect(shown.bottom).toBeGreaterThan(HEIGHT);
    expect(shown.bottom - shown.top).toBeCloseTo(1.5 * HEIGHT, 5); // its height is the tighter side
    expect((shown.left + shown.right) / 2).toBeCloseTo(0.5, 5);
    expect((shown.top + shown.bottom) / 2).toBeCloseTo(HEIGHT / 2, 5);
});

test('a clamped zoom never makes the map smaller than the frame', () => {
    const all = { left: 0, top: 0, right: SIZE[0], bottom: SIZE[1] };
    expect(zoomTo(all, SIZE, { fill: 0.96, clamp: true })).toEqual({ x: 0, y: 0, scale: 1 });
});
