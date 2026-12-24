// The cable advice, web/js/cables.js: is a channel wide enough for these cables, which size would be, and what the list of
// cables accepts. No page, no storage and no engine.
//   1. worked examples of parts, of side exits and of what "Use this" sets;
//   2. worked examples of routes: the part that decides, the reducer to raise, new problems, what is in the way;
//   3. the search can be stopped, and tries each size once;
//   4. random parts and routes: a suggestion used is enough, and the next smaller one is not;
//   5. the kept text, what a person types, and one more cable of a kind.
// Expected values are written out here, worked out by hand from the rule: at most 45 % of the space, and 1 mm of play for
// the thickest cable. The search is not repeated here: what a size gives is asked for that size alone, and whether it
// loses a part is read from the parts and junctions of the layout.
import { isDeepStrictEqual } from 'node:util';
import { armWidth, clampParams } from '../web/geometry.js';
import { derive, prune } from '../web/js/layout.js';
import { setRoute } from '../web/js/project.js';

const { partAdvice, routeVerdict, routeSuggestions, readCables, writeCables, sizeFrom, countFrom, addCable } = await import('../web/js/cables.js').catch((e) => {
  console.log(`FAIL advice: ${e.message.split('\n')[0]}`);
  process.exit(1);
});

// ---------------- checks ----------------
let fail = 0, cases = 0;
const short = (v) => { const s = typeof v === 'string' ? v : JSON.stringify(v) ?? String(v); return s.length > 900 ? `${s.slice(0, 900)}... (${s.length} characters)` : s; };
/** Run one case: an exception is a failure of that case, not of the script. */
const check = (name, got, want) => {
  cases++;
  let r;
  try { r = got(); } catch (e) { r = `${e?.name}: ${e?.message.split('\n')[0]}`; }
  if (isDeepStrictEqual(r, want)) return;
  fail++;
  console.log(`FAIL advice, ${name}: got ${short(r)}, expected ${short(want)}`);
};
/** Nothing that is handed over may be changed: here a write into it throws. */
const freeze = (v) => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };

// ---------------- cables, and results as they are written below ----------------
/** cables(8, 2, 7, 1): two of 8 mm and one of 7 mm. The kind does not count. */
const cables = (...n) => freeze(Array.from({ length: n.length / 2 }, (_, i) => ({ kind: 'other', size: n[2 * i], count: n[2 * i + 1] })));
const DESK = cables(8, 2, 7, 1, 4.5, 1), DESK2 = cables(8, 2, 7, 1, 4.5, 2), FIVE = cables(8, 5);
const mm = (x) => +x.toFixed(2);
/** 'full+thick 54, 22.4 x 16.6', then the part that decides and the reducer to raise, when there are some. */
function verdictText({ enough, percent, space, why, at, raise }) {
  const words = [...(enough ? ['enough'] : []), ...why].join('+');
  return [`${words} ${percent}, ${mm(space.width)} x ${mm(space.height)}`, at && `at ${at.shape} ${at.part} (${at.cell})`, raise && `raise ${raise.part} (${raise.cell}) of ${raise.route}`].filter(Boolean).join(', ');
}
/** '2 x 18.6: 20; 1 x 23.25: 36' in their order, '+1' for one new problem, '-1' for one stored edit that goes; 'none', or 'stopped'. Then blocked and largest. */
function searchText({ suggestions, blocked, largest }) {
  const sizes = suggestions?.map(({ width, height, percent, problems, lost }) => `${width} x ${height}: ${percent}${problems ? ` +${problems}` : ''}${lost ? ` -${lost}` : ''}`).join('; ');
  return [suggestions ? sizes || 'none' : 'stopped', blocked && `blocked ${blocked.kind} (${blocked.at})`,
    largest && `largest ${largest.percent}${largest.thick ? `, ${largest.thick.size} needs ${largest.thick.needs}` : ''}`].filter(Boolean).join(', ');
}

// ---------------- 1. parts ----------------
const RAMP = { shape: 'ramp', wallHeight: 37.2, wallHeightEnd: 18.6 }, T212 = { shape: 'T', widthUnits: 2, widthB: 1, armB: 0 };
const X1131 = { shape: 'X', widthC: 3 }, REDUCER = { shape: 'reducer', widthUnits: 2, narrowPlace: 1 };
for (const [name, params, list, now, search] of [
  ['two round, network, usb', {}, DESK, 'enough 42, 22.4 x 16.6', 'none'],
  ['the same with a second usb', {}, DESK2, 'full 46, 22.4 x 16.6', '2 x 18.6: 20; 1 x 23.25: 36'],
  ['five round', {}, FIVE, 'full 68, 22.4 x 16.6', '2 x 18.6: 30; 1 x 27.9: 43'],
  ['one of 16 mm', {}, cables(16, 1), 'full+thick 54, 22.4 x 16.6', '1 x 23.25: 42'],
  ['one of 30 mm: width and height together', {}, cables(30, 1), 'full+thick 190, 22.4 x 16.6', '2 x 37.2: 40'],
  ['a usb, 2 cells wide', { widthUnits: 2 }, cables(4.5, 1), 'enough 2, 50.4 x 16.6', '1 x 18.6: 4; 2 x 9.3: 4'],
  ['a hub, between its posts', { shape: 'hub' }, DESK, 'full 48, 19.4 x 16.6', '2 x 18.6: 20; 1 x 23.25: 38'],
  ['50 of 30 mm', {}, cables(30, 50), 'full+thick 9505, 22.4 x 16.6', 'none, largest 405'],
  ['50 of 30 mm, 6 wide and 80 high: the present size has the most room', { widthUnits: 6, wallHeight: 80 }, cables(30, 50), 'full 279, 162.4 x 78', 'none, largest 279'],
  ['the same 8 wide, which only a link gives', { widthUnits: 8, wallHeight: 80 }, cables(30, 50), 'full 207, 218.4 x 78', 'none, largest 207'],
  ['17 of 3.54 mm, right below 45 %', {}, cables(3.54, 17), 'enough 45, 22.4 x 16.6', 'none'],
  ['17 of 3.55 mm, right above', {}, cables(3.55, 17), 'full 46, 22.4 x 16.6', '2 x 18.6: 20; 1 x 23.25: 35'],
  ['one of 15.6 mm, exactly 1 mm of play', {}, cables(15.6, 1), 'full 51, 22.4 x 16.6', '2 x 18.6: 23; 1 x 23.25: 40'],
  ['one of 15.61 mm', {}, cables(15.61, 1), 'full+thick 51, 22.4 x 16.6', '1 x 23.25: 40'],
  ['one of 21.4 mm in a high channel: exactly 1 mm of play between the walls', { wallHeight: 55.8 }, cables(21.4, 1), 'enough 30, 22.4 x 53.8', '1 x 41.85: 40'],
  ['one of 21.5 mm in the same', { wallHeight: 55.8 }, cables(21.5, 1), 'thick 30, 22.4 x 53.8', '2 x 55.8: 13'],
  ['20 high, no quarter step', { wallHeight: 20 }, DESK2, 'enough 42, 22.4 x 18', 'none'],
  ['30 high: only the lower one', { wallHeight: 30 }, DESK, 'enough 25, 22.4 x 28', '1 x 18.6: 42'],
  ['a ramp: the lower end', RAMP, FIVE, 'full 68, 22.4 x 16.6', '2 x 18.6: 30; 1 x 27.9: 43'],
  ['a T: the narrowest arm, also without length', T212, FIVE, 'full 68, 22.4 x 16.6', '2 x 18.6: 30; 1 x 27.9: 43'],
  ['a reducer: the narrow end', REDUCER, FIVE, 'full 68, 22.4 x 16.6', '2 x 18.6: 30; 1 x 27.9: 43'],
  ['walls so thick that no width is left', { pitch: 20, edgeGap: 5, wallThickness: 5 }, cables(4.5, 1), 'thick null, 0 x 16.6', '2 x 18.6: 5'],
]) check(`part, ${name}`, () => { const a = partAdvice(params, list); return [verdictText(a.now), searchText(a)]; }, [now, search]);
check('part, a bridge without height', () => verdictText(partAdvice({ shape: 'bridge', wallHeight: 8, crossHeight: 39, floorThickness: 1.4 }, cables(4.5, 1)).now), 'thick null, 22.4 x -0.13');
check('part, a hub goes up to 3 cells', () => searchText(partAdvice({ shape: 'hub' }, cables(30, 20))), 'none, largest 349');
check('part, the narrow end of a reducer goes up to 5', () => searchText(partAdvice({ shape: 'reducer', widthUnits: 6, narrowUnits: 4 }, cables(30, 50))), 'none, largest 489');

// what "Use this" sets: the values of the part afterwards
for (const [name, params, list, index, want] of [
  ['a T, arms 2, 1, 2, to 2 cells', T212, FIVE, 0, { widthUnits: 2, widthB: 0, widthC: 0 }],
  ['an X, arms 1, 1, 3, 1, to 2 cells', X1131, FIVE, 0, { widthUnits: 2, widthB: 0, widthC: 3, widthD: 0 }],
  ['a reducer 2 to 1 on the right, to 2 cells', REDUCER, FIVE, 0, { widthUnits: 3, narrowUnits: 2, narrowPlace: 1 }],
  ['a ramp that goes down', RAMP, FIVE, 1, { wallHeight: 37.2, wallHeightEnd: 27.9 }],
  ['a ramp that goes up', { shape: 'ramp', wallHeight: 18.6, wallHeightEnd: 37.2 }, FIVE, 1, { wallHeight: 27.9, wallHeightEnd: 37.2 }],
  ['a ramp whose other end would be the lower one', { shape: 'ramp', wallHeight: 20, wallHeightEnd: 18.6 }, FIVE, 1, { wallHeight: 27.9, wallHeightEnd: 27.9 }],
  ['a part in multiples', { heightMode: 'mult', heightMult: 1 }, DESK2, 1, { heightMode: 'mult', heightMult: 1.25 }],
]) check(`used, ${name}`, () => {
  const after = { ...params, ...partAdvice(params, list).suggestions[index].patch };
  return Object.fromEntries(Object.keys(want).map((key) => [key, after[key]]));
}, want);

// side exits: 13 x 14 mm in a standard channel; [the thickest passes, all pass]
const passes = (exits) => exits && [exits.thickest, exits.all];
for (const [name, params, list, want] of [
  ['5 of 4.5 mm', { exitsL: '1' }, cables(4.5, 5), [true, true]], ['6 of 4.5 mm', { exitsL: '1' }, cables(4.5, 6), [true, false]],
  ['12 mm', { exitsR: '1' }, cables(12, 1), [true, false]], ['12.5 mm', { exitsR: '1' }, cables(12.5, 1), [false, false]],
  ['4.5 mm in a channel 9.3 high', { exitsL: '1', wallHeight: 9.3 }, cables(4.5, 1), [false, false]],
  ['the lower end of a ramp', { ...RAMP, exitsL: '1' }, cables(4.5, 6), [true, false]],
  ['a curve', { shape: 'L', exitsJ: '1' }, cables(4.5, 6), [true, false]], ['no exit', {}, cables(12.5, 1), null],
]) check(`exits, ${name}: they pass, and the search is that without exits`, () => {
  const a = partAdvice(params, list), plain = partAdvice({ ...params, exitsL: '', exitsR: '', exitsJ: '' }, list);
  return [passes(a.exits), isDeepStrictEqual([a.suggestions, a.blocked, a.largest], [plain.suggestions, plain.blocked, plain.largest])];
}, [want, true]);

// two of 7.18 mm take 45.5 % of the window, whose two lower corners are cut, and would take 44.5 % of 13 x 14 mm
check('exits, the cut corners count: they pass', () => passes(partAdvice({ exitsL: '1' }, cables(7.18, 2)).exits), [true, false]);
// an exit lies between two cells; where one of these is open on that wall, there is no wall and nothing to pass
const LONG_L = { shape: 'L', armA: 2, armB: 2 }, LONG_T = { shape: 'T', armA: 2, armB: 2, armC: 2 };
for (const [name, params, isJudged] of [
  ['both cells open', { lengthUnits: 3, exitsL: '10', opensL: '110' }, false], ['no cell open', { lengthUnits: 3, exitsL: '10' }, true],
  ['the cell before it open', { lengthUnits: 3, exitsL: '10', opensL: '100' }, false], ['the cell after it open', { lengthUnits: 3, exitsR: '10', opensR: '010' }, false],
  ['another cell open', { lengthUnits: 3, exitsL: '10', opensL: '001' }, true], ['the other wall open', { lengthUnits: 3, exitsL: '10', opensR: '110' }, true],
  ['a second exit without an open cell', { lengthUnits: 3, exitsL: '11', opensL: '100' }, true],
  ['the open corner beside it', { lengthUnits: 3, exitsL: '01', cornerEnd: 'left' }, false], ['the open corner on the other side', { lengthUnits: 3, exitsR: '01', cornerEnd: 'left' }, true],
  ['the open corner one cell further', { lengthUnits: 3, exitsL: '10', cornerEnd: 'left' }, true],
  ['a curve, open beside it', { ...LONG_L, exitsJ: '1', opensL: '01' }, false], ['a curve, the other wall open', { ...LONG_L, exitsJ: '1', opensR: '11' }, true],
  ['a T, open beside it', { ...LONG_T, exitsJ: '1', opensJ: '01' }, false], ['a T, another cell open', { ...LONG_T, exitsJ: '1', opensJ: '001' }, true],
]) check(`exits, beside open cells: ${name}: the cable of 12.5 mm passes, null when there is no exit to judge`, () => passes(partAdvice(params, cables(12.5, 1)).exits), isJudged ? [false, false] : null);

// ---------------- 2. routes ----------------
const START = { width: 1, wallHeight: 18.6, wallThickness: 2, floorThickness: 2, turns: 'round', longest: 8 };
/** `routes`: [points, own values] each; their ids are a, b, c in this order. */
const project = (routes, more = {}, settings = {}) => freeze({
  format: 'underware-project', version: 1, name: 'Desk', board: { cols: 30, rows: 30 }, settings: { ...START, ...settings },
  routes: routes.map(([points, own], i) => ({ id: 'abcdefgh'[i], points, ...own })), crossings: [], parts: [], edits: [], ...more,
});
const under = (cell, below, above, along = 'row') => ({ cell, under: below, over: above, along });
const wide = (width, more) => ({ width, ...more }), high = (wallHeight) => ({ wallHeight });

const ROW = [[1, 4], [10, 4]], ACROSS = [[5, 1], [5, 7]];
const TIGHT = project([[ROW], [ACROSS, high(40)]], { crossings: [under([5, 4], 'a', 'b')] });
const BESIDE = project([[ROW], [[[1, 5], [10, 5]]]]);
const LOW_REDUCER = project([[[[4, 4], [5, 4], [5, 5], [3, 5]], high(40)], [[[4, 4], [1, 4]], wide(2)]]);
const inLine = (more) => project([[[[1, 4], [4, 4]]], [[[4, 4], [8, 4]], wide(2, more)]]);
const OVER = project([[ROW], [ACROSS]], { crossings: [under([5, 4], 'b', 'a', 'column')] });
const UNDER = project([[ROW], [ACROSS]], { crossings: [under([5, 4], 'a', 'b')] });
const ROUND_IT = project([[[[3, 10], [3, 4], [7, 4], [7, 10]]], [[[5, 1], [5, 9]]]], { crossings: [under([5, 4], 'a', 'b')] });
// b turns right above and below the crossing. 2 cells wide it stays joined, as low as a; from 3 on no arm of it is left
const JOINED = project([[[[9, 10], [11, 10]]], [[[7, 9], [10, 9], [10, 11], [7, 11]]]]);
const CORNER = project([[[[1, 4], [4, 4]]], [[[4, 4], [4, 8]], wide(2)]]);
const MERGED = project([[[[1, 4], [15, 4]]], [[[7, 0], [7, 9]], wide(3)], [[[11, 0], [11, 9]]]], { crossings: [under([7, 4], 'a', 'b'), under([11, 4], 'a', 'c')] });
const SPLIT = project([[[[1, 4], [15, 4]]], [[[4, 0], [4, 9]], { extra: 'left' }], [[[7, 0], [7, 9]], wide(3, { extra: 'left' })]], { crossings: [under([4, 4], 'a', 'b'), under([7, 4], 'a', 'c')] });
// the bridge at (4,4) is refused already, and b takes that of c away when it gets 3 cells wide
const NOT_MINE = project([[[[1, 4], [18, 4]]], [[[4, 0], [4, 9]], wide(2)], [[[7, 0], [7, 9]]]], { crossings: [under([4, 4], 'a', 'b'), under([7, 4], 'a', 'c')] });
// a turns right beside b, so its bridge has no cell before it; with b 2 wide it is refused for that too
// b is refused under d and a now, and stays so. With d 6 wide the bridge of c under a goes at (6,6), a cell that the
// refused bridge of b covers too: it is no crossing of b, and d has no part in it
const BESIDE_REFUSED = project([[[[6, 14], [6, 3]]], [[[2, 5], [14, 5], [14, 11]], wide(2)], [[[13, 9], [13, 6], [3, 6]], wide(3)], [[[3, 10], [3, 1]], wide(3)]],
  { crossings: [under([3, 5], 'b', 'd'), under([6, 5], 'b', 'a'), under([6, 6], 'c', 'a')] }, { longest: 1 });
// from 5 cells on the turn, which cannot be made now either, leaves no straight part beside it
const LAST_PART = project([[[[4, 0], [4, 2], [5, 2]], wide(4)]], {}, { turns: 'sharp' });
// a turns in the cell in which c turns too, and that of c cannot be made: with a 6 wide its own turn goes in the same place
const SAME_PLACE = project([[[[2, 1], [2, 0], [9, 0]]], [[[1, 2], [1, 0]], { extra: 'left' }], [[[2, 2], [2, 0], [1, 0]], wide(2)]], {}, { floorThickness: 4.5 });
// a goes on from the turn of b, which cannot be made. As wide and high as b, the whole of a lies in the block of that turn
const IN_A_TURN = project([[[[10, 12], [10, 11]]], [[[12, 13], [10, 13], [10, 12]], wide(6)]], {}, { wallHeight: 55.8 });
const REFUSED = project([[[[4, 8], [4, 4], [10, 4]]], [ACROSS, { extra: 'left' }]], { crossings: [under([5, 4], 'a', 'b')] });
const THREE = [[1, 4], [20, 4]], [FIRST, SECOND, THIRD] = ['straight@1,4,3:1,8,none', 'straight@9,4,3:1,8,none', 'straight@17,4,3:1,4,none'];
// an edit belongs to a part of one width: at 2 cells the walls are those of the project again
const thickWall = (...ids) => ({ edits: ids.map((part) => ({ part, wallThickness: 5 })) });
const BRANCH = project([[ROW, wide(2)], [[[5, 4], [5, 9]]]]);

for (const [name, P, id, list, now, search] of [
  ['a bridge under a high channel decides', TIGHT, 'a', cables(4.5, 1), 'enough 12, 22.4 x 6.06, at bridge bridge@4,4,3:1,1 (4,4)', 'none'],
  ['a neighbour beside it', BESIDE, 'a', FIVE, 'full 68, 22.4 x 16.6', '2 x 18.6: 30 +1; 1 x 27.9: 43'],
  ['a reducer lower than the narrower route', LOW_REDUCER, 'a', cables(10, 4),
    'full 84, 22.4 x 16.6, at reducer reducer@3,4,3:2,1,0,1 (3,4), raise reducer@3,4,3:2,1,0,1 (3,4) of b', 'none, blocked turn (5,4)'],
  ['the same for the wider route', LOW_REDUCER, 'b', cables(10, 4), 'enough 38, 50.4 x 16.6', 'none'],
  ['a reducer that is as low as the route', inLine(), 'a', cables(16, 1), 'full+thick 54, 22.4 x 16.6, raise reducer@4,4,1:2,1,0,1 (4,4) of b', '2 x 23.25: 19 +1'],
  ['the same, high enough and only too full: no reducer to raise', inLine(), 'a', FIVE, 'full 68, 22.4 x 16.6', '2 x 18.6: 30'],
  ['a reducer as low as the route, once the wider route is raised', inLine(high(23.25)), 'a', cables(16, 1), 'full+thick 54, 22.4 x 16.6', '1 x 23.25: 42'],
  ['the wider route does not count the narrow end', inLine(), 'b', FIVE, 'enough 30, 50.4 x 16.6', '2 x 13.95: 42 +1'],
  ['a T counts with the width of this route, the wide one', BRANCH, 'a', FIVE, 'enough 30, 50.4 x 16.6', '2 x 13.95: 42 +1'],
  ['only sizes that lose the bridge under it', OVER, 'a', cables(30, 1), 'full+thick 190, 22.4 x 16.6', 'none, blocked bridge (5,4)'],
  ['no size, also none that loses it', OVER, 'a', cables(30, 50), 'full+thick 9505, 22.4 x 16.6', 'none, largest 4482'],
  ['it passes under instead', UNDER, 'a', cables(30, 1), 'full+thick 190, 22.4 x 16.6', '2 x 37.2: 41'],
  ['turns beside a bridge', ROUND_IT, 'a', cables(8, 12), 'full 162, 22.4 x 16.6', 'none, blocked bridge (5,4)'],
  ['a joined crossing between two turns', JOINED, 'b', cables(30, 1), 'full+thick 190, 22.4 x 16.6', 'none, blocked crossing (10,10)'],
  ['new problems: a match that only moves', CORNER, 'a', cables(8, 11), 'full 149, 22.4 x 16.6', '3 x 18.6: 42'],
  ['new problems: a bridge lost in a refused one', MERGED, 'c', FIVE, 'full 68, 22.4 x 16.6', '1 x 27.9: 43'],
  ['new problems: the place is the crossing that is lost, not that of the merged problem', MERGED, 'c', cables(30, 1), 'full+thick 190, 22.4 x 16.6', 'none, blocked bridge (11,4)'],
  ['new problems: the bridge lost is that of another route', NOT_MINE, 'b', cables(30, 2), 'full+thick 169, 50.4 x 16.6', 'none, blocked bridge (7,4)'],
  ['new problems: a refused bridge that only splits', SPLIT, 'c', FIVE, 'enough 19, 78.4 x 16.6', '2 x 18.6: 30; 3 x 13.95: 27'],
  ['new problems: a refused bridge that is refused for one more reason', REFUSED, 'b', FIVE, 'full 68, 22.4 x 16.6', '2 x 18.6: 30; 1 x 27.9: 43'],
  ['new problems: a bridge lost beside a refused one that covers its cell', BESIDE_REFUSED, 'd', cables(22, 2, 29, 2), 'full+thick 160, 78.4 x 16.6', '6 x 32.55: 42 +2'],
  ['a size that leaves the route without any part is not offered', LAST_PART, 'a', cables(8, 1, 14.5, 5), 'full 50, 106.4 x 16.6', '4 x 23.25: 39'],
  ['only sizes that leave the route without any part', LAST_PART, 'a', cables(30, 4), 'full+thick 160, 106.4 x 16.6', 'none, blocked turn (4,2)'],
  ['new problems: a turn lost where one of another route is refused already', SAME_PLACE, 'a', cables(27.5, 4), 'full+thick 752, 22.4 x 14.1', 'none, blocked turn (2,0)'],
  ['only a size that leaves the route without any part, in the turn of another route', IN_A_TURN, 'a', cables(30, 5, 12, 2), 'full+thick 312, 22.4 x 53.8', 'none, blocked turn (10,13)'],
  ['parts with thicker walls: the first by row, then column', project([[THREE]], thickWall(THIRD, SECOND)), 'a', DESK, 'full 57, 16.4 x 16.6, at straight straight@9,4,3:1,8,none (9,4)', '2 x 18.6: 19 -2; 1 x 23.25: 44'],
  ['the same with the first one in a lower row', project([[[[9, 1], [9, 5], [1, 5]]]], thickWall('straight@1,5,3:1,7,none', 'straight@9,1,0:1,3,none')), 'a', DESK,
    'full 57, 16.4 x 16.6, at straight straight@9,1,0:1,3,none (9,1)', '2 x 18.6: 19 -2; 1 x 23.25: 44'],
]) check(`route, ${name}`, () => [verdictText(routeVerdict(P, id, list).now), searchText(routeSuggestions(P, id, list))], [now, search]);

for (const [name, P, id, list, now] of [
  ['of two reducers to raise the lowest is named, not the first', project([[[[4, 4], [10, 4]], high(40)], [[[4, 4], [1, 4]], wide(2, high(27.9))], [[[10, 4], [14, 4]], wide(2)]]), 'a', cables(10, 4),
    'full 84, 22.4 x 16.6, at reducer reducer@10,4,1:2,1,0,1 (10,4), raise reducer@10,4,1:2,1,0,1 (10,4) of c'],
  ['a turn counts with its own width, here that of the narrower route', CORNER, 'b', FIVE, 'full 68, 22.4 x 16.6, at L L@4,5,2:1,1,1,1 (4,5)'],
]) check(`route, ${name}`, () => verdictText(routeVerdict(P, id, list).now), now);

// what a use drops of the stored edits, which are named by place and size of a part: [cells, mm, edits]
const unclipped = (...ids) => ({ edits: ids.map((part) => ({ part, latches: false })) });
for (const [name, P, list, want] of [
  ['a straight of two routes is parted by another height', project([[[[1, 4], [4, 4]]], [[[4, 4], [8, 4]]]], unclipped(FIRST)), cables(16, 1), [[1, 23.25, 1]]],
  ['another width, and the edits are on the other route', project([[ROW], [[[1, 5], [10, 5]]]], unclipped('straight@1,5,3:1,8,none')), FIVE, [[2, 18.6, 0], [1, 27.9, 0]]],
  ['both parts of this route have one, and one of the other', project([[ROW], [[[1, 5], [10, 5]]]], unclipped(FIRST, 'straight@9,4,3:1,2,none', 'straight@1,5,3:1,8,none')), FIVE, [[2, 18.6, 2], [1, 27.9, 0]]],
  ['no edits', BESIDE, FIVE, [[2, 18.6, 0], [1, 27.9, 0]]],
]) check(`route, edits that go, ${name}`, () => routeSuggestions(P, 'a', list).suggestions.map((s) => [s.width, s.height, s.lost]), want);

// one corner of a is lost while its other one becomes possible: the number of turns that cannot be made stays the same
check('route, new problems: a turn lost while another one becomes possible is not offered', () => {
  const P = project([[[[3, 13], [9, 13], [9, 15], [7, 15]], wide(2, { extra: 'left' })], [[[7, 15], [6, 15]], wide(2)], [[[8, 10], [8, 20]], wide(3)]], {}, { turns: 'sharp' });
  return [routeVerdict(P, 'a', cables(4.5, 1)).now.enough, routeSuggestions(P, 'a', cables(4.5, 1)).suggestions.filter((s) => s.width === 1)];
}, [true, []]);

/** The search for route a, without the count of edits: here the edits differ. */
const searchOf = (P, list) => { const { suggestions, ...rest } = routeSuggestions(P, 'a', list); return { ...rest, suggestions: suggestions.map(({ lost, ...s }) => s) }; };
const exit = (part, more) => ({ part, exits: [[-1, 2, 3]], ...more }), low = { floorThickness: 5 }; // with this floor the window is 11 mm high
for (const [name, edits, list, want] of [
  ['one part has one', [exit(SECOND)], cables(4.5, 6), [true, false]], ['none', [], cables(4.5, 6), null],
  ['the lower one decides', [exit(SECOND), exit(THIRD, low)], cables(10.5, 1), [false, false]], ['also when it comes first', [exit(FIRST, low), exit(SECOND)], cables(10.5, 1), [false, false]],
  ['a lower part without an exit does not count', [{ part: FIRST, ...low }, exit(SECOND)], cables(10.5, 1), [true, false]],
  ['a cell beside it is open', [exit(SECOND, { opens: [[-1, 1, 3]] })], cables(12.5, 1), null],
  ['a cell beside one is open, another one is left', [exit(FIRST, { ...low, opens: [[-1, 3, 3]] }), exit(SECOND)], cables(10.5, 1), [true, false]],
]) check(`route, exits, ${name}: they pass, and the search is that without exits`, () => {
  const [P, plain] = [edits, edits.map(({ exits, ...edit }) => edit)].map((some) => project([[THREE]], { edits: some.filter((edit) => Object.keys(edit).length > 1) }));
  return [passes(routeVerdict(P, 'a', list).exits), isDeepStrictEqual(searchOf(P, list), searchOf(plain, list))];
}, [want, true]);

check('an empty list gives no answer: part, verdict and search of a route', () => [partAdvice({}, []), routeVerdict(BESIDE, 'a', []), routeSuggestions(BESIDE, 'a', [])], [null, null, null]);

// ---------------- 3. the search ends ----------------
for (const [height, sizes] of [[18.6, 66], [20, 72]]) {
  check(`stop, ${height} high and nothing is enough: each size is asked for once`, () => {
    let asked = 0;
    routeSuggestions(project([[ROW, high(height)]]), 'a', cables(30, 50), () => { asked++; return true; });
    return asked;
  }, sizes);
}
check('stop after three sizes: result, times asked, times the project is read after the last', () => {
  let asked = 0, reads = 0, atStop = null;
  const P = new Proxy(project([[ROW]]), { get(target, key) { if (key === 'routes') reads++; return target[key]; } });
  const result = routeSuggestions(P, 'a', cables(30, 50), () => { if (++asked <= 3) return true; atStop = reads; return false; });
  return [result, asked, reads - atStop];
}, [{ suggestions: null, blocked: null, largest: null }, 4, 0]);

// ---------------- 4. random parts and routes ----------------
const STEP = 4.65; // mm, a quarter of the usual height
let seed = 0;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = (list) => list[int(0, list.length - 1)];
const someCables = () => freeze(Array.from({ length: int(1, 3) }, () => ({ kind: 'other', size: int(4, 60) / 2, count: pick([1, 1, 2, int(1, 10), int(1, 50)]) })));
const seen = { enough: 0, suggestions: 0, together: 0, blocked: 0, largest: 0 }; // results, over parts and over routes
let faults = [];
const fault = (what, ...where) => { faults.push(`${what}: ${JSON.stringify(where)}`); };
const isNear = (a, b) => Math.abs(a - b) < 0.005;
/** What holds for each answer; gives the suggestions with `kind`: what they change. */
function judged(now, { suggestions, blocked, largest }, size, where) {
  if (now.enough) seen.enough++;
  const kinds = suggestions.map((s) => `${s.width !== size.width ? 'width' : ''}${isNear(s.height, size.height) ? '' : 'height'}`);
  if (![[], ['width'], ['height'], ['width', 'height'], ...(now.enough ? [] : [['widthheight']])].some((ok) => isDeepStrictEqual(kinds, ok))) fault('other suggestions than these two, or in another order', kinds, where);
  if (now.enough && (blocked || largest)) fault('enough, with blocked or largest', where);
  if (now.enough && suggestions.some((s) => s.width > size.width || s.height > size.height + 0.005)) fault('enough, and a larger one is suggested', where);
  if (!now.enough && [suggestions.length > 0, blocked !== null, largest !== null].filter(Boolean).length !== 1) fault('not exactly one of suggestions, blocked and largest', where);
  if (blocked) seen.blocked++;
  if (largest) seen.largest++;
  if (kinds.includes('widthheight')) seen.together++;
  seen.suggestions += suggestions.length;
  return suggestions.map((s, i) => ({ ...s, kind: kinds[i] }));
}

const sizeOf = (q) => {
  const arms = { T: 'ABC', X: 'ABCD' }[q.shape];
  return { width: arms ? Math.min(...[...arms].map((arm) => armWidth(q, arm))) : q.shape === 'reducer' ? q.narrowUnits : q.widthUnits, height: Math.min(q.H0, q.H1) };
};
/** A part of the same shape, of which only the place that counts has to have this size. */
function sized({ shape, wallThickness, floorThickness, crossHeight }, width, height) {
  const params = { shape, wallThickness, floorThickness, crossHeight, widthUnits: width, wallHeight: height, wallHeightEnd: height };
  return shape === 'reducer' ? { ...params, widthUnits: 6, narrowUnits: width } : params;
}
check('random parts: a suggestion used is enough as promised, the next smaller one of its kind is not, and none is missing', () => {
  faults = [];
  seed = 11;
  for (let i = 0; i < 700; i++) {
    const shape = pick(['straight', 'ramp', 'reducer', 'L', 'T', 'X', 'S', 'Y', 'hub', 'bridge']), height = () => pick([9.3, 12, 18.6, 18.6, 20, 27.9, 45, 80]), list = someCables();
    const params = freeze({
      shape, widthUnits: int(1, 6), wallHeight: height(), wallHeightEnd: height(), wallThickness: pick([2, 2, 1.2, 5]), floorThickness: pick([2, 2, 1.2, 5]),
      ...(rnd() < 0.2 && { heightMode: 'mult', heightMult: int(2, 16) / 4, heightMultEnd: int(2, 16) / 4 }), ...(shape === 'reducer' && { narrowUnits: int(1, 5), narrowPlace: int(0, 5) }),
      ...(['T', 'X'].includes(shape) && { widthB: int(0, 6), widthC: int(0, 6), widthD: int(0, 6) }), ...(shape === 'bridge' && { crossHeight: pick([18.6, 25]) }),
    });
    const q = clampParams(params), size = sizeOf(q), a = partAdvice(params, list), where = [params, list], isEnough = (width, h) => partAdvice(sized(q, width, h), list).now.enough;
    const found = judged(a.now, a, size, where), most = { hub: 3, reducer: 5 }[shape] ?? 6, least = q.floorThickness + 5 - 1e-9;
    for (const s of found) {
      if (!isDeepStrictEqual(Object.keys(s).sort(), ['height', 'kind', 'patch', 'percent', 'width'])) fault('other fields', Object.keys(s), where);
      const after = { ...params, ...s.patch }, { now } = partAdvice(after, list), got = sizeOf(clampParams(after));
      if (!now.enough || now.percent !== s.percent || got.width !== s.width || !isNear(got.height, s.height)) fault('used, it is another one', s, now, got, where);
      if (s.kind.includes('width') && s.width > 1 && isEnough(s.width - 1, s.height)) fault('one cell narrower is enough', s, where);
      if (s.kind.includes('height') && s.height - STEP >= least && isEnough(s.width, +(s.height - STEP).toFixed(2))) fault('a quarter step lower is enough', s, where);
    }
    if (found.some((s) => s.kind === 'widthheight') || a.blocked) { if (a.blocked) fault('a part has nothing to lose', where); }
    // the largest that a missing suggestion could have had
    if (!found.some((s) => s.kind.startsWith('width') && s.kind !== 'widthheight')) {
      const width = a.now.enough ? size.width - 1 : most;
      if (width > 0 && isEnough(width, size.height)) fault('no width is suggested, and one is enough', width, where);
    }
    if (!found.some((s) => s.kind === 'height')) {
      const steps = Array.from({ length: 12 }, (_, k) => +((k + 1) * STEP).toFixed(2)).filter((h) => h >= least && (!a.now.enough || h < size.height - 0.005));
      if (steps.length && isEnough(size.width, steps.at(-1))) fault('no height is suggested, and one is enough', where);
    }
  }
  return faults.slice(0, 3);
}, []);
check('random parts: enough of each result', () => [seen.enough > 100, seen.suggestions > 300, seen.together > 30, seen.largest > 30, seen.blocked], [true, true, true, true, 0]);

const AHEAD = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** Routes one after the other, each from the last cell of the one before, and often one that branches off or crosses. */
function chain() {
  const own = () => ({ width: pick([1, 1, 2, 2, 3, 4, 6]), ...(rnd() < 0.3 && { extra: 'left' }), ...(rnd() < 0.15 && high(pick([12, 25, 30]))) });
  const routes = [], crossings = [];
  let at = [int(2, 6), int(8, 20)], ahead = 1;
  for (let i = int(2, 4); i > 0; i--) {
    const points = [at];
    let side = ahead;
    for (let left = pick([1, 1, 1, 2, 3]); left > 0; left--) {
      const n = int(1, 6), to = at.map((v, axis) => v + AHEAD[side][axis] * n);
      if (to.some((v) => v < 0 || v > 29)) break;
      points.push(at = to);
      if (left > 1) side = (side + pick([1, 3])) % 4;
    }
    if (points.length < 2) break;
    routes.push([rnd() < 0.4 ? [...points].reverse() : points, own()]);
    ahead = side;
  }
  if (rnd() < 0.7 && routes.length) {
    const met = int(0, routes.length - 1), [points] = routes[met], i = int(1, points.length - 1), [a, b] = [points[i - 1], points[i]], axis = a[1] === b[1] ? 0 : 1;
    const cell = [...a], far = int(2, 6);
    cell[axis] = int(Math.min(a[axis], b[axis]), Math.max(a[axis], b[axis]));
    const [before, after] = [-far, far].map((by) => cell.map((v, k) => (k === axis ? v : Math.max(0, Math.min(29, v + by))))), isBranch = rnd() < 0.3;
    routes.push([isBranch ? [cell, after] : [before, after], rnd() < 0.7 ? wide(1) : own()]);
    const [one, two] = ['abcdefgh'[met], 'abcdefgh'[routes.length - 1]], ways = [axis ? 'column' : 'row', axis ? 'row' : 'column'];
    if (!isBranch && rnd() < 0.8) crossings.push(rnd() < 0.5 ? under(cell, two, one, ways[1]) : under(cell, one, two, ways[0]));
  }
  return project(routes, { crossings }, { turns: pick(['round', 'sharp']), longest: pick([1, 3, 8]) });
}
/** Every second part has an edit that takes no room, and in some projects one part has thicker walls. */
function edited(P) {
  const { parts } = derive(P), edits = parts.filter((part, i) => i % 2).map(({ id }) => ({ part: id, latches: false }));
  const thick = rnd() < 0.7 ? null : pick(parts);
  return freeze({ ...P, edits: thick ? [...edits.filter((edit) => edit.part !== thick.id), { part: thick.id, wallThickness: pick([3, 5]) }] : edits });
}
const has = (cells, at) => cells.some((cell) => String(cell) === String(at));
/** The crossings of a layout whose bridge is asked for and cannot be made. */
const refusals = (D) => D.junctions.filter((j) => j.choice !== 'joined' && j.options[j.choice]?.possible === false), refused = (D) => refusals(D).map((j) => j.cell);
const isBare = (D, id) => !D.parts.some(({ from }) => from.routes?.includes(id) || from.narrower === id);
/** The turns and joined crossings of a route that are parts: cells that such a part covers. */
function blocksOf(D, id) {
  const { stretches } = D.routes.find((r) => r.id === id), met = D.junctions.filter((j) => ['turn', 'T', 'X'].includes(j.kind) && j.lines.some((l) => l.route === id));
  const parts = D.parts.filter((p) => p.from.routes?.includes(id) && (['L', 'T', 'X'].includes(p.params.shape) || (p.params.cornerEnd ?? 'none') !== 'none'));
  return [...stretches.slice(1).map((s) => s.from), ...met.map((j) => j.cell)].filter((cell) => parts.some((p) => has(p.cells, cell)));
}
/** Does the route lose a part from one layout to the other? A bridge names all routes that its crossings belong to: those
 *  on its own row or column, where one of its routes passes under. */
function loses(before, after, id) {
  const had = refused(before), made = blocksOf(after, id), gone = refusals(after).filter(({ cell }) => !has(had, cell));
  const holds = ({ kind, routes, cells, at }, { cell, choice, lines }) => {
    const { route, along } = lines[choice === 'second' ? 1 : 0], axis = along === 'row' ? 1 : 0;
    return kind === 'bridge' && routes.includes(route) && has(cells, cell) && cell[axis] === at[axis];
  };
  return after.problems.some((p) => p.routes.includes(id) && gone.some((junction) => holds(p, junction))) || blocksOf(before, id).some((cell) => !has(made, cell))
    || (isBare(after, id) && !isBare(before, id));
}
check('random routes: a suggestion used is enough as promised and loses no part, no smaller one of its kind is and does, and the place in the way is a part that is there', () => {
  faults = [];
  seed = 7;
  for (const key of [...Object.keys(seen), 'dropped', 'keptAll', 'others']) seen[key] = 0;
  for (let i = 0; i < 300; i++) {
    const P = edited(chain()), list = someCables(), { id, width = P.settings.width, wallHeight = P.settings.wallHeight } = pick(P.routes), size = { width, height: wallHeight };
    const { now } = routeVerdict(P, id, list), a = routeSuggestions(P, id, list), before = derive(P), where = [P.routes, P.crossings, P.settings, P.edits, id, list];
    const tried = (s) => { const Q = setRoute(P, id, { width: s.width, wallHeight: s.height }); return { Q, now: routeVerdict(Q, id, list).now }; };
    const isFine = (s) => { const { Q, now: then } = tried(s); return then.enough && !loses(before, derive(Q), id); };
    for (const { kind, ...s } of judged(now, a, size, where)) {
      if (!isDeepStrictEqual(Object.keys(s).sort(), ['height', 'lost', 'percent', 'problems', 'width'])) fault('other fields', Object.keys(s), where);
      const { Q, now: then } = tried(s), after = derive(Q);
      if (!then.enough || then.percent !== s.percent) fault('used, it is another one', s, then, where);
      const { dropped } = prune(Q, P), own = new Set(before.parts.filter((p) => p.from.routes?.includes(id)).map((p) => p.id));
      if (dropped.length !== s.lost) fault('used, other edits go', s, dropped, where);
      if (dropped.some((part) => !own.has(part))) seen.others++;
      if (dropped.length) seen.dropped++; else if (kind === 'width' && P.edits.length) seen.keptAll++;
      if (loses(before, after, id)) fault('used, it loses a part', s, where);
      if (after.problems.length - before.problems.length > s.problems) fault('used, it brings more problems', s, where);
      const narrower = kind.includes('width') ? Array.from({ length: s.width - 1 }, (_, k) => ({ ...s, width: k + 1 })) : [];
      const lower = kind.includes('height') ? Array.from({ length: 12 }, (_, k) => ({ ...s, height: +((k + 1) * STEP).toFixed(2) })).filter((x) => x.height >= 7 && x.height < s.height - 0.005) : [];
      const smaller = [...narrower, ...lower].find(isFine);
      if (smaller) fault('a smaller one is enough', s, smaller, where);
    }
    if (a.blocked) {
      const { kind, at } = a.blocked, isThere = kind === 'bridge' ? before.junctions.some((j) => String(j.cell) === String(at) && j.choice !== 'joined') && !has(refused(before), at) : has(blocksOf(before, id), at);
      // or the route keeps no part at some width, beside a turn or bridge that cannot be made now either
      const isLast = () => before.problems.some((p) => p.kind !== 'match' && p.routes.includes(id) && String(p.at) === String(at)) && [1, 2, 3, 4, 5, 6].some((w) => isBare(derive(setRoute(P, id, { width: w })), id));
      if (!isThere && !isLast()) fault('nothing is lost at that place', a.blocked, where);
    }
  }
  return faults.slice(0, 3);
}, []);
check('random routes: enough of each result', () => [seen.enough > 40, seen.suggestions > 150, seen.together > 15, seen.largest > 10, seen.blocked > 8, seen.dropped > 40, seen.keptAll > 5], [true, true, true, true, true, true, true]);

// ---------------- 5. the kept text, and typed values ----------------
const GOOD = '{"kind":"round","size":8,"count":2}', ROUND = { kind: 'round', size: 8, count: 2 };
const entryOf = (kind, size = '8', count = '2') => `{"kind":${kind},"size":${size},"count":${count}}`;
const many = (n) => `[${Array(n).fill(GOOD).join()}]`;
const read = (text) => structuredClone(readCables(text));
/** The rows whose text gives another list: [name, text, list]. */
const wrongIn = (rows) => rows.map(([name, text, want]) => [name, read(text), want]).filter(([, got, want]) => !isDeepStrictEqual(got, want));
check('kept text that is no list: those that give another one than the empty list', () => wrongIn([
  ...[null, '', 'null', '{}', '7', '[', '"usb"', 'true', GOOD].map((text) => [String(text), text, []]), ['2 000 000 brackets', '['.repeat(2_000_000), []],
  ['U+2028 between entries', `[${GOOD},\u2028${GOOD}]`, []], ['1000 entries', many(1000), []], ['2001 characters', `[${GOOD}]`.padEnd(2001), []],
]), []);
check('kept entry that nobody could have made: those that stay, or cost the entries beside them', () => wrongIn([
  ...['"constructor"', '"__proto__"', '"toString"', '"USB"', '"usb\\n"', '" usb"', '["usb"]', '""', 'null', '0'].map((kind) => [`the kind ${kind}`, entryOf(kind)]),
  ...['0.99', '0.996', '30.004', '30.01', '-8', '"8"', '1e999', 'null', '[8]', 'true'].map((size) => [`the size ${size}`, entryOf('"usb"', size)]),
  ...['0', '1.5', '51', '1e999', 'true', '"2"', '-1', 'null', '[2]'].map((count) => [`the count ${count}`, entryOf('"usb"', '8', count)]),
  ['a size only inside __proto__', '{"kind":"usb","__proto__":{"size":8},"count":2}'], ['no kind', '{"size":8,"count":2}'], ...['null', '7', '"usb"', '[]', '{}'].map((x) => [x, x]),
].map(([name, entry]) => [name, `[${GOOD},${entry},${GOOD}]`, [ROUND, ROUND]])), []);
check('kept text that is good: those that give another list', () => wrongIn([
  ['an empty list', '[]', []], ['2000 characters', `[${GOOD}]`.padEnd(2000), [ROUND]], ['21 entries', many(21), Array(20).fill(ROUND)],
  ['21 entries behind a bad one', `[7,${many(21).slice(1)}`, Array(20).fill(ROUND)], ['an unknown key', '[{"kind":"usb","size":4.5,"count":1,"name":"<b>","id":"x"}]', [{ kind: 'usb', size: 4.5, count: 1 }]],
  ['the borders', `[${entryOf('"flat"', '1', '1')},${entryOf('"other"', '30', '50')}]`, [{ kind: 'flat', size: 1, count: 1 }, { kind: 'other', size: 30, count: 50 }]],
  ['a size with three decimals', `[${entryOf('"hdmi"', '4.567', '1')}]`, [{ kind: 'hdmi', size: 4.57, count: 1 }]],
  ...['usb', 'network', 'hdmi', 'displayport', 'flat', 'round', 'strip', 'other'].map((kind) => [`the kind ${kind}`, `[${entryOf(`"${kind}"`)}]`, [{ kind, size: 8, count: 2 }]]),
]), []);
check('written: the text of one entry, whatever else it has; the longest list, and what comes back', () => {
  const longest = Array.from({ length: 20 }, () => ({ kind: 'displayport', size: 29.99, count: 50 })), text = writeCables(freeze(longest));
  return [writeCables(freeze([{ id: 'x', count: 2, size: 8, kind: 'round' }])), text.length, isDeepStrictEqual(read(text), longest)];
}, [`[${GOOD}]`, 941, true]);

const typed = (take, texts) => Object.fromEntries(texts.map((text) => [text, take(text)]));
check('typed thickness', () => typed(sizeFrom, ['4,5', '4.5', ' 4.5 ', '30', '1', '030', '4,567', '0.5', '30.5', '0,996', '', ' ', '-8', '+8', '1e1', '0x8', '4,5,1', '4 5', 'Infinity', '٤', '４']), {
  '4,5': 4.5, 4.5: 4.5, ' 4.5 ': 4.5, 30: 30, 1: 1, '030': 30, '4,567': 4.57, 0.5: null, 30.5: null, '0,996': null, '': null, ' ': null, '-8': null, '+8': null, '1e1': null, '0x8': null,
  '4,5,1': null, '4 5': null, Infinity: null, '٤': null, '４': null,
});
check('typed number', () => typed(countFrom, ['3', '50', '1', ' 3 ', '0', '51', '2.5', '2,0', '', '-3', '1e1', '٤']), {
  3: 3, 50: 50, 1: 1, ' 3 ': 3, 0: null, 51: null, 2.5: null, '2,0': null, '': null, '-3': null, '1e1': null, '٤': null,
});

const rowsAfter = (rows, kind) => addCable(freeze(rows), kind);
const USB = { kind: 'usb', size: 4.5, count: 1 }, NINES = Array(19).fill({ kind: 'hdmi', size: 9, count: 1 });
check('one more of a kind: [in its row], [a row with 50 is full], [another thickness is another row]', () => [
  rowsAfter([ROUND, USB], 'round'), rowsAfter([{ ...USB, count: 50 }], 'usb'), rowsAfter([{ ...USB, size: 4 }], 'usb'),
], [[{ ...ROUND, count: 3 }, USB], [{ ...USB, count: 50 }, USB], [{ ...USB, size: 4 }, USB]]);
check('one more of a kind, with 20 rows: a new row, one that can take it, one that is full', () => [
  rowsAfter([...NINES, USB], 'round'), rowsAfter([...NINES, USB], 'usb'), rowsAfter([...NINES, { ...USB, count: 50 }], 'usb'),
], [null, [...NINES, { ...USB, count: 2 }], null]);

console.log(fail ? `cables: ${fail} of ${cases} checks failed` : `cables OK: ${cases} checks`);
process.exit(fail ? 1 : 0);
