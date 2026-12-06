// Rubik's Cube solver for make.fun's rubiks-cube-solver-01-run-20261206.
// One program solves 10 scrambled 3x3x3 cubes in a single run: it reads /input/<id>/cube.txt (a 54-letter facelet
// string) and writes /output/<id>/solution.txt (moves separated by spaces, half-turn metric) for each.
//
// Method: Herbert Kociemba's two-phase algorithm (cubejs 1.3.2, twophase.mjs, MIT — see NOTICE), run harder than the
// house baseline: instead of taking the first solution of at most 22 moves, each cube is searched on all three
// two-phase axes (U/D, R/L, F/B as the phase-1 axis, by relabelling the cube's faces) with a fixed node budget per
// axis, keeping the shortest solution found. Two fallback passes guarantee an answer for every cube: a second-chance
// search at 21 moves, then the first solution of at most 22 moves.
//
// Deterministic: every search is bounded by a node count, never by the wall clock (no Date, no performance.now, no
// randomness). Two executions write byte-identical files. Every solution is replayed on its cube and verified solved
// before it is written out.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, FACES, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Node budget per axis for the primary search (solutions of at most 20 moves). */
const NODES_PRIMARY = 17000000;
/** Node budget per axis for the second-chance search (solutions of at most 21 moves). */
const NODES_SECOND = 10000000;
/** Node cap for the fallback search (first solution of at most 22 moves). */
const NODES_FALLBACK = 20000000;

// ---------------------------------------------------------------- axis relabelling
// A relabelling is a rotation of the cube as a permutation of its six faces: fwd[old face] = new face. It maps the
// cube to the same physical cube seen with a different pair of faces as U/D, so the two-phase solver (whose phase-1
// subgroup is tied to the U/D axis) searches a different subgroup. The relabelled cube's facelet string is the
// position permutation of that rotation composed with the same face map as a letter substitution, which keeps the
// string canonical (each face's centre still names its face). A solution of the relabelled cube maps back by the
// inverse face map, power for power, and is verified on the original cube before use.

const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];

/** The 54-position permutation of a rotation: perm[old position] = new position of that sticker. */
function buildPerm(fwd) {
  const perm = new Array(54);
  const facesOf = (list) => list.map((p) => (p / 9) | 0);
  const cornerFaces = CORNER_FACELET.map(facesOf);
  const edgeFaces = EDGE_FACELET.map(facesOf);
  const cornerByFaces = new Map(cornerFaces.map((fs, i) => [fs.slice().sort().join(','), i]));
  const edgeByFaces = new Map(edgeFaces.map((fs, i) => [fs.slice().sort().join(','), i]));
  for (let i = 0; i < 8; i++) {
    const target = cornerByFaces.get(cornerFaces[i].map((x) => fwd[x]).sort().join(','));
    for (let n = 0; n < 3; n++) perm[CORNER_FACELET[i][n]] = CORNER_FACELET[target][cornerFaces[target].indexOf(fwd[cornerFaces[i][n]])];
  }
  for (let i = 0; i < 12; i++) {
    const target = edgeByFaces.get(edgeFaces[i].map((x) => fwd[x]).sort().join(','));
    for (let n = 0; n < 2; n++) perm[EDGE_FACELET[i][n]] = EDGE_FACELET[target][edgeFaces[target].indexOf(fwd[edgeFaces[i][n]])];
  }
  for (let g = 0; g < 6; g++) perm[9 * g + 4] = 9 * fwd[g] + 4;
  return perm;
}

/** The facelet string of the cube relabelled by fwd (positions permuted, letters substituted by the same map). */
function relabelString(s, fwd, perm) {
  const inv = new Array(54);
  for (let p = 0; p < 54; p++) inv[perm[p]] = p;
  const out = new Array(54);
  for (let q = 0; q < 54; q++) out[q] = FACES[fwd[FACES.indexOf(s[inv[q]])]];
  return out.join('');
}

function invMap(fwd) {
  const inv = new Array(6);
  for (let i = 0; i < 6; i++) inv[fwd[i]] = i;
  return inv;
}

// The three axes: U/D (identity), R/L (rotation about the F axis), F/B (rotation about the R axis).
// Faces are U=0, R=1, F=2, D=3, L=4, B=5.
const AXES = [
  { name: 'UD', fwd: [0, 1, 2, 3, 4, 5] },
  { name: 'RL', fwd: [1, 3, 2, 4, 0, 5] },
  { name: 'FB', fwd: [5, 1, 0, 2, 4, 3] },
];
for (const ax of AXES) {
  ax.inv = invMap(ax.fwd);
  ax.perm = buildPerm(ax.fwd);
}

// ---------------------------------------------------------------- solving

/** Solves one axis of one cube and returns the verified moves for the original cube, or null. */
function tryAxis(cube, facelets, ax, opts) {
  const relabelled = ax.name === 'UD' ? cube : Cube.fromFacelets(relabelString(facelets, ax.fwd, ax.perm));
  if (relabelled === null) return null;
  const { moves } = solve(relabelled, opts);
  if (!moves) return null;
  const mapped = ax.name === 'UD' ? moves : moves.map((m) => ax.inv[(m / 3) | 0] * 3 + (m % 3));
  // Never emit an unsolved cube: replay the mapped solution on the original cube.
  if (!cube.clone().apply(mapped).isSolved()) return null;
  return mapped;
}

/** The shortest verified solution for one cube, or [] when no search found one (still a valid-format answer). */
function solveCube(cube, facelets) {
  let best = null;
  for (const ax of AXES) {
    const moves = tryAxis(cube, facelets, ax, { maxLength: 20, nodes: NODES_PRIMARY, first: false });
    if (moves && (!best || moves.length < best.length)) best = moves;
  }
  if (best) return best;
  for (const ax of AXES) {
    const moves = tryAxis(cube, facelets, ax, { maxLength: 21, nodes: NODES_SECOND, first: false });
    if (moves && (!best || moves.length < best.length)) best = moves;
  }
  if (best) return best;
  for (const ax of AXES) {
    const moves = tryAxis(cube, facelets, ax, { maxLength: 22, nodes: NODES_FALLBACK, first: true });
    if (moves) return moves;
  }
  return [];
}

initTables();
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  const moves = cube === null ? [] : solveCube(cube, facelets);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
