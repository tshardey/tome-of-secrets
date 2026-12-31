import { roomShape } from '../assets/js/restoration/roomShape.js';

test('a room without a size is 2048 px square', () => {
    expect(roomShape({})).toEqual({ width: 2048, height: 2048, ratio: 1, viewWidth: 640, viewHeight: 640, unit: 0.3125 });
});

test('the wide room is 640 by 360 units', () => {
    expect(roomShape({ size: [2720, 1530] })).toMatchObject({ width: 2720, height: 1530, viewWidth: 640, viewHeight: 360 });
    expect(roomShape({ size: [2720, 1530] }).ratio).toBeCloseTo(16 / 9, 10);
    expect(1 / roomShape({ size: [2720, 1530] }).unit).toBeCloseTo(4.25, 10);
});
