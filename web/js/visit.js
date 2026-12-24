// A part of the project in the editor: what the editor shows of it, and what a change there means for the project.
// The editor counts exits and openings as digits, whose number changes with the shape and the walls. The project keeps
// the places of a route part on its walls. `switchesOf` goes from digit to place, `digitsFor` of the layout back.
// A visit can be to all parts of a row. The editor shows the first one, and some of the others can be its reverse.
// No page and no storage here: the caller stores the project that comes back.
import { DEFAULTS, clampParams } from '../geometry.js';
import { derive, placement, places } from './layout.js';
import { digitsFor, formOf } from './layout/shapes.js';
import { setEdit, setPart } from './project.js';

const DIGITS = { exits: ['exitsL', 'exitsR', 'exitsJ'], opens: ['opensL', 'opensR', 'opensJ'] };
const LISTS = Object.keys(DIGITS), DIGIT_KEYS = LISTS.flatMap((list) => DIGITS[list]);
const THICKNESSES = ['wallThickness', 'floorThickness'];
const ROUTE_KEYS = [...THICKNESSES, 'latches', ...DIGIT_KEYS]; // all else of a route part follows from the project
const NO_DIGITS = Object.fromEntries(DIGIT_KEYS.map((key) => [key, '']));

const pick = (from, keys) => Object.fromEntries(keys.filter((key) => key in from).map((key) => [key, from[key]]));

/** The parts of a visit, in the order of its ids. */
function partsOf({ ids }, layout) {
  const wanted = new Set(ids), found = new Map(layout.parts.filter((p) => wanted.has(p.id)).map((p) => [p.id, p]));
  return ids.map((id) => found.get(id)).filter(Boolean);
}
const editsById = (project) => new Map(project.edits.map((edit) => [edit.part, edit]));

// ---------------- digits and places ----------------
/** Every switch of a part with its place, and whether it is on when `patch` changes the digits: { exits, opens }. Only
 *  the digits count here: with other walls, which the same patch can ask for, they would stand for other places. */
function switchesOf(params, patch = {}) {
  const q = clampParams({ ...params, ...pick(patch, DIGIT_KEYS) }), offered = places(q);
  return Object.fromEntries(LISTS.map((list) => [list, offered[list].map((at) => ({ ...at, on: q[at.key][at.index] === '1' }))]));
}
/** A place of the first part on another part of the visit, and the other way round. The reverse is the same solid
 *  turned by 180 degrees, so its places count from the other end. */
function placeOn(visit, part, [x, y, side]) {
  return visit.reversed.has(part.id) ? [0 - x, 2 * visit.length - y, (side + 2) % 4] : [x, y, side];
}
/** The places of the first part whose wall stays, because a bridge passes under one of the parts there. */
const shutPlaces = (visit, parts) => new Set(parts.flatMap((part) => part.overBridge.map((place) => String(placeOn(visit, part, place)))));
/** The `data-focus` of the switch of an opening, as the plans of exits.js and joints.js write it. */
const focusOf = ({ key, index }) => (key === 'opensJ' ? `wcell:${index}` : `open:${key.at(-1)}:${index}`);
const inOrder = (a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0];

// ---------------- walls that can be opened ----------------
const AHEAD = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // from a cell to the next one, by side
const HALF = DEFAULTS.pitch / 2;
/** The cell and the side of the board that an opening of a part looks to. */
function facing(part, [x, y, side]) {
  const [dx, dy] = AHEAD[side], m = placement(part), px = (x - dx) * HALF, py = (y - dy) * HALF; // the middle of its cell
  const at = [0, 1].map((axis) => Math.floor((m[axis] * px + m[4 + axis] * py + m[12 + axis]) / DEFAULTS.pitch));
  return String([...at, (side + part.turn) % 4]);
}
/** Can the editor open the wall of the part `wall` all along an open end of the part `end`, which lies in these cells? */
export function canOpenWall(end, wall, cells) {
  const text = String(cells), shut = new Set(wall.overBridge.map(String));
  const offered = new Set(places(wall.params).opens.filter(({ place }) => !shut.has(String(place))).map(({ place }) => facing(wall, place)));
  // a route of one cell has two ends in it: the other one looks elsewhere
  return end.openings.some((o) => String(o.cells) === text
    && o.cells.every(([column, row]) => offered.has(String([column + AHEAD[o.side][0], row + AHEAD[o.side][1], (o.side + 2) % 4]))));
}

// ---------------- a visit ----------------
/** What stays the same during a visit to these parts, which are one part or those of one row. A part that is not equal to
 *  the first one is left out: `ids` of the visit are those that it changes. Edits can change the parameters later, so
 *  which parts are the reverse of the first is settled here. */
export function openVisit(project, layout, ids) {
  const parts = partsOf({ ids }, layout), first = clampParams(parts[0].params);
  const forms = new Map(parts.map((part) => [part.id, formOf(clampParams(part.params), first)]));
  const idsOf = (...wanted) => [...forms.keys()].filter((id) => wanted.includes(forms.get(id)));
  return { ids: idsOf('same', 'reverse'), placed: !parts[0].fixed, length: first.lengthUnits, reversed: new Set(idsOf('reverse')) };
}

/** What the editor shows:
 *  params      the first part, as it is built
 *  fixed(key)  does the project set this value?
 *  usual       the values that ↺ gives back
 *  own(key)    does the part have a value of its own, so that there is a ↺?
 *  shut        the `data-focus` of the openings that stay shut over a bridge
 *  floorLimit  the floor of a bridge that counts, when more was asked for, else null
 *  passage     the thickest cable that passes under what lies over a bridge, null when nothing is lost */
export function visitView(visit, project, layout) {
  const parts = partsOf(visit, layout), [{ params, passage }] = parts, q = clampParams(params);
  if (visit.placed) {
    return {
      params, fixed: (key) => key === 'shape', usual: DEFAULTS, own: (key) => q[key] !== DEFAULTS[key], shut: [], floorLimit: null, passage,
    };
  }
  const stored = editsById(project), edits = visit.ids.map((id) => stored.get(id)).filter(Boolean), shut = shutPlaces(visit, parts);
  return {
    params,
    fixed: (key) => !ROUTE_KEYS.includes(key),
    usual: { ...DEFAULTS, ...pick(project.settings, THICKNESSES) },
    own: (key) => edits.some((edit) => key in edit), // also a value that has no effect, or the one of the project
    shut: shut.size ? switchesOf(params).opens.filter(({ place }) => shut.has(String(place))).map(focusOf) : [],
    floorLimit: edits.some((edit) => edit.floorThickness > q.floorThickness) ? q.floorThickness : null,
    passage,
  };
}

/** The project after a change in the editor: { project, shut }. `shut`: an opening over a bridge was asked for, which
 *  stays shut. A change of what the project sets gives the project as it was, whatever else is in the patch. */
export function visitChange(visit, project, patch) {
  const parts = partsOf(visit, derive(project)), shown = clampParams(parts[0].params);
  const refused = Object.keys(patch).some((key) => (visit.placed ? key === 'shape' : !ROUTE_KEYS.includes(key)) && patch[key] !== shown[key]);
  if (refused) return { project, shut: false };
  return visit.placed ? changePlaced(project, parts, patch) : changeEdits(visit, project, parts, patch);
}

/** Placed parts store digits. With other walls these are written anew, so that they stand for the same places. */
function changePlaced(project, parts, patch) {
  const next = parts.reduce((changed, { id, params }) => {
    const values = { ...params, ...patch };
    if (THICKNESSES.some((key) => key in patch)) {
      const on = Object.entries(switchesOf(params, patch)).map(([list, all]) => [list, all.filter((at) => at.on).map((at) => at.place)]);
      Object.assign(values, NO_DIGITS, digitsFor(clampParams({ ...values, ...NO_DIGITS }), Object.fromEntries(on), []));
    }
    return setPart(changed, id, { params: values });
  }, project);
  return { project: next, shut: false };
}

/** Each part of a route gets the change in its own edit, which starts from what is stored: a value that nobody touched
 *  can differ from the one shown, such as the floor of a bridge or a place that has no effect. */
function changeEdits(visit, project, parts, patch) {
  const { params } = parts[0], asked = clampParams({ ...params, ...patch }), shut = shutPlaces(visit, parts), stored = editsById(project);
  const touched = LISTS.filter((list) => DIGITS[list].some((key) => key in patch));
  const switches = touched.length ? switchesOf(params, patch) : {}, isShut = ({ place }) => shut.has(String(place));
  const next = parts.reduce((changed, part) => {
    const edit = { ...stored.get(part.id) };
    delete edit.part;
    const store = (key, value, usual) => { if (usual) delete edit[key]; else edit[key] = value; };
    for (const key of THICKNESSES) if (key in patch) store(key, asked[key], asked[key] === project.settings[key]);
    if ('latches' in patch) store('latches', false, asked.latches);
    for (const list of touched) {
      // places without a switch stay stored, and so do those over a bridge, whose switch is off
      const live = switches[list].filter((at) => list !== 'opens' || !isShut(at)).map(({ place, on }) => ({ place: placeOn(visit, part, place), on }));
      const known = new Set(live.map(({ place }) => String(place)));
      const kept = (edit[list] ?? []).filter((place) => !known.has(String(place)));
      const all = [...kept, ...live.filter((at) => at.on).map((at) => at.place)].sort(inOrder);
      store(list, all, !all.length);
    }
    return setEdit(changed, part.id, Object.keys(edit).length ? edit : null);
  }, project);
  return { project: next, shut: touched.includes('opens') && switches.opens.some((at) => at.on && isShut(at)) };
}
