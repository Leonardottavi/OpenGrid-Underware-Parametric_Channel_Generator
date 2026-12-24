// Cells and sides of the plan. Columns go right, rows go down, and a quarter turn is clockwise as seen on the plan.
// A side is 0 up, 1 right, 2 down, 3 left; an axis is 0 along a row, 1 along a column, so `cell[axis]` moves along it.
import { DEFAULTS } from '../../geometry.js';

export const PITCH = DEFAULTS.pitch; // mm, one cell
export const SIDES = [0, 1, 2, 3];
export const SIDE_NAMES = ['top', 'right', 'bottom', 'left'];
const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export const opposite = (side) => (side + 2) % 4;
export const axisOf = (side) => (side % 2 ? 0 : 1);
/** +1 for right and down, where the numbers of the cells grow; -1 for left and up. */
export const signOf = (side) => STEP[side][axisOf(side)];
/** The side of an axis where the numbers grow. */
export const highSide = (axis) => (axis ? 2 : 1);

// A cell as one number: maps are much faster with it than with a text, and its order is the reading order, by row,
// then by column. Parts can lie off the board, so there is room on every side.
const ROW = 4096, MARGIN = 1024;
export const keyOf = ([column, row]) => (row + MARGIN) * ROW + column + MARGIN;
export const cellOf = (key) => [(key % ROW) - MARGIN, Math.floor(key / ROW) - MARGIN];
export const beside = (key, side) => key + STEP[side][1] * ROW + STEP[side][0];
export const faceOf = (key, side) => key * 4 + side;
export const byNumber = (a, b) => a - b;

/** The cells of a rectangle, from its first and last column and row. */
export function cellsIn([c0, c1], [r0, r1]) {
  const cells = [];
  for (let row = r0; row <= r1; row++) for (let column = c0; column <= c1; column++) cells.push([column, row]);
  return cells;
}
/** A point or cell after quarter turns about (0, 0). */
export function turned([x, y], turn) {
  for (let i = 0; i < turn; i++) [x, y] = [-y, x];
  return [x + 0, y + 0]; // + 0: no -0
}
export const pushTo = (map, key, value) => {
  const list = map.get(key);
  if (list) list.push(value); else map.set(key, [value]);
};
