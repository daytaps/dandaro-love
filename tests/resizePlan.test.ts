import { computeResize } from '../src/lib/resizePlan';

test('scales the long edge down to 1080', () => {
  expect(computeResize(4000, 3000)).toEqual({ width: 1080, height: 810 });
});

test('does not upscale small images', () => {
  expect(computeResize(800, 600)).toEqual({ width: 800, height: 600 });
});
