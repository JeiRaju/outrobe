/** Geometry for the outline drawn around a piece. Points are [x, y] in screen pixels here. */

export const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** How far a point is from the stretch between a and b. */
export function gapToLine(point, a, b) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return gap(point, a);
  const along = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared;
  const t = Math.min(1, Math.max(0, along));
  return gap(point, [a[0] + t * dx, a[1] + t * dy]);
}

/** Index of the closest item within reach, or -1. `measure` gives an item's distance. */
export function closest(items, reach, measure) {
  let best = -1;
  let least = reach;
  items.forEach((item, i) => {
    const distance = measure(item, i);
    if (distance < least) [best, least] = [i, distance];
  });
  return best;
}

/**
 * Which points of a traced line to keep (Ramer-Douglas-Peucker): a traced edge has hundreds
 * of points, and only the ones where it bends matter. Returns their indexes.
 */
export function importantPoints(points, tolerance, first = 0, last = points.length - 1) {
  if (last - first < 2) return first === last ? [first] : [first, last];
  let furthest = first;
  let most = 0;
  for (let i = first + 1; i < last; i++) {
    const distance = gapToLine(points[i], points[first], points[last]);
    if (distance > most) [most, furthest] = [distance, i];
  }
  if (most <= tolerance) return [first, last];
  return [
    ...importantPoints(points, tolerance, first, furthest).slice(0, -1),
    ...importantPoints(points, tolerance, furthest, last),
  ];
}
