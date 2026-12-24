// Parts on print plates: the plates there are to choose from, how a kept choice is read, which plate each copy of the
// list goes on, where it lies, and what fits none. Knows sizes only, no item, part or page.
// While laying out, all lengths are whole hundredths of a millimetre, so that no result depends on rounding and every
// device gives the same plates.

export const PLA_DENSITY = 1.24; // g/cm³

const CORNER = [18, 28]; // mm from the front left: these printers cannot print there

/** Width, depth and height that can be printed, mm. The ids are stored in browsers: never change one. */
export const PRINTERS = [
  { id: 'a1mini', name: 'Bambu Lab A1 mini', width: 180, depth: 180, height: 180, corner: null },
  { id: 'a1', name: 'Bambu Lab A1, P2S', width: 256, depth: 256, height: 256, corner: null },
  { id: 'p1s', name: 'Bambu Lab P1S, X1 Carbon', width: 256, depth: 256, height: 250, corner: CORNER },
  { id: 'h2s', name: 'Bambu Lab H2S', width: 340, depth: 320, height: 340, corner: null },
  { id: 'h2d', name: 'Bambu Lab H2D', width: 325, depth: 320, height: 320, corner: null }, // the reach of one nozzle
  { id: 'mini', name: 'Prusa MINI', width: 180, depth: 180, height: 180, corner: null },
  { id: 'mk4s', name: 'Prusa MK4S', width: 250, depth: 210, height: 220, corner: null },
  { id: 'coreone', name: 'Prusa CORE One', width: 250, depth: 220, height: 270, corner: null },
  { id: 'k1', name: 'Creality Ender-3 V3, K1', width: 220, depth: 220, height: 250, corner: null },
];
/** The plate and the gap of someone who never chose. */
export const START = { id: 'none', width: 250, depth: 250, height: null, corner: null, gap: 6 };

// ---------------- the choice of plate ----------------
/** What can be typed, mm, whole numbers only: a side or the height of a plate of one's own, and the gap. */
export const SIDES = { min: 100, max: 1000 }, GAPS = { min: 1, max: 30 };
const isWithin = (n, { min, max }) => Number.isInteger(n) && n >= min && n <= max;
export const isSide = (n) => isWithin(n, SIDES);
export const isGap = (n) => isWithin(n, GAPS);

const LONGEST = 200; // characters of a kept choice: more is damage, and is not even parsed
/** The fields of a text that holds a plain object, else none. */
function fieldsOf(text) {
  if (typeof text !== 'string' || text.length > LONGEST) return {};
  try {
    const kept = JSON.parse(text);
    return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
  } catch { return {}; }
}
/** The plate and the gap that a kept text stands for: { id, width, depth, height, corner, gap }. The text can be anything,
 *  also null; what is damaged in it has the starting value, the plate and the gap each for itself. */
export function readPlate(text) {
  const kept = fieldsOf(text), field = (name) => (Object.hasOwn(kept, name) ? kept[name] : undefined);
  const gap = isGap(field('gap')) ? field('gap') : START.gap;
  const id = field('plate'), printer = PRINTERS.find((p) => p.id === id);
  if (printer) {
    const { name, ...plate } = printer;
    return { ...plate, gap };
  }
  const width = field('width'), depth = field('depth'), height = field('height') ?? null;
  if (id === 'own' && isSide(width) && isSide(depth) && (height === null || isSide(height))) return { id, width, depth, height, corner: null, gap };
  return { ...START, gap };
}

// ---------------- laying out ----------------
/** Plates looked back at for room. More would take long for lists with ten thousands of parts, and hardly save a plate. */
const LOOK_BACK = 500;

const whole = (mm) => Math.round(mm * 100);
const inMm = (hundredths) => hundredths / 100;

/** Three wishes how a piece lies. The first with the fewest plates counts, so parts are turned only when it helps. */
const WAYS = [
  () => false,              // as it is
  ({ w, d }) => d > w,      // the longer side along the width
  ({ w, d }) => w > d,      // the longer side along the depth
];

/**
 * Lay parts out on plates.
 * pieces: [{ w, d, h, qty }], plate: { width, depth, height, corner }, all in mm; height and corner can be null.
 * Returns { plates: [[{ piece, x, y, turned }]], left: [{ piece, qty, why }] }: piece is an index of `pieces`; x, y the
 * front left corner of the box as laid, mm; turned a quarter turn counter-clockwise seen from above; why says
 * 'long' or 'corner', and 'tall'.
 */
export function layOut(pieces, plate, gap) {
  const bed = bedOf(plate, gap), fitting = [], left = [];
  pieces.forEach(({ w, d, h, qty }, piece) => {
    const size = { w: whole(w), d: whole(d), h: whole(h) }, why = whyNot(bed, size);
    if (why.length) left.push({ piece, qty, why }); else fitting.push({ piece, qty, w: size.w, d: size.d });
  });
  let best = null;
  for (const wish of WAYS) {
    const plates = fill(bed, inOrder(fitting.map((p) => laid(bed, p, wish(p)))));
    if (!best || plates.length < best.length) best = plates;
  }
  return { plates: best.map(({ places }) => centred(bed, places)), left };
}

const bedOf = ({ width, depth, height, corner }, gap) => ({
  width: whole(width), depth: whole(depth), height: height === null ? Infinity : whole(height),
  corner: corner && { width: whole(corner[0]), depth: whole(corner[1]) }, gap: whole(gap),
});

// ---------------- does it fit ----------------
const inside = (bed, w, d) => w <= bed.width && d <= bed.depth;
/** On an empty plate a box can keep out of the corner when there is room for it beside the corner or behind it. */
const goesOn = (bed, w, d) => inside(bed, w, d)
  && (!bed.corner || bed.width - w >= bed.corner.width || bed.depth - d >= bed.corner.depth);

/** Every reason why a piece fits no plate, neither as it is nor turned. */
function whyNot(bed, { w, d, h }) {
  const why = [];
  if (!goesOn(bed, w, d) && !goesOn(bed, d, w)) why.push(inside(bed, w, d) || inside(bed, d, w) ? 'corner' : 'long');
  if (h > bed.height) why.push('tall');
  return why;
}

// ---------------- how it lies, and who comes first ----------------
/** A piece with its width and depth as laid: as wished, or the other way when it does not go on like that. */
function laid(bed, { piece, qty, w, d }, wish) {
  const turned = wish ? goesOn(bed, d, w) : !goesOn(bed, w, d);
  return turned ? { piece, qty, turned, w: d, d: w } : { piece, qty, turned, w, d };
}
/** The deepest first, because the first part of a row sets its depth. */
const inOrder = (list) => list.sort((a, b) => b.d - a.d || b.w - a.w || a.piece - b.piece);

// ---------------- rows on plates ----------------
/** plate: { rows: [{ y, d, next }], back, places }: next is where the coming part of a row begins, back where a new row does. */
function fill(bed, list) {
  const plates = [];
  for (const { piece, qty, turned, w, d } of list) {
    let at = 0; // a plate without room for one copy has none for the next: go on from there
    for (let copy = 0; copy < qty; copy++) {
      at = Math.max(at, plates.length - LOOK_BACK);
      let spot = null;
      while (at < plates.length && !(spot = takeRoom(bed, plates[at], w, d))) at++;
      if (!spot) {
        plates.push({ rows: [], back: 0, places: [] });
        spot = takeRoom(bed, plates[at], w, d); // there is room: it goes on an empty plate
      }
      plates[at].places.push({ piece, turned, w, d, ...spot });
    }
  }
  return plates;
}

/** Take room for a box on a plate, in a row that is there or in a new one: its front left corner, or null. */
function takeRoom(bed, plate, w, d) {
  const row = plate.rows.find((r) => d <= r.d && r.next + w <= bed.width) ?? newRow(bed, plate, w, d);
  if (!row) return null;
  const x = row.next;
  row.next += w + bed.gap;
  return { x, y: row.y };
}

/** A row that begins in front of the back edge of the corner starts beside the corner. A box too wide for that gets its
 *  row behind the corner. */
function newRow(bed, plate, w, d) {
  const behind = bed.corner?.depth ?? 0;
  for (const y of plate.back < behind ? [plate.back, behind] : [plate.back]) {
    const next = y < behind ? bed.corner.width : 0;
    if (next + w > bed.width || y + d > bed.depth) continue;
    const row = { y, d, next };
    plate.rows.push(row);
    plate.back = y + d + bed.gap;
    return row;
  }
  return null;
}

// ---------------- the middle of the plate ----------------
/** All parts moved together to the middle, in mm. Never to the left or to the front, where the corner is. */
function centred(bed, places) {
  let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
  for (const { x, y, w, d } of places) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + d);
  }
  const right = Math.max(0, Math.floor((bed.width - x0 - x1) / 2)), back = Math.max(0, Math.floor((bed.depth - y0 - y1) / 2));
  return places.map(({ piece, x, y, turned }) => ({ piece, x: inMm(x + right), y: inMm(y + back), turned }));
}
