# Rubik's Cube Solver — make.fun bounty entry

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/eenaiittt/makefun-rubiks-cube-solver-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/eenaiittt/makefun-rubiks-cube-solver-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A Node 22 program that solves 10 scrambled 3×3×3 cubes in one run, as short as it can, for the
[make.fun bounty "Build the best Rubik's Cube solver, 6 December 2026"](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206).

## Method

Herbert Kociemba's two-phase algorithm (cubejs 1.3.2, `twophase.mjs`, MIT — see `NOTICE`), run harder than the
house baseline: instead of taking the first solution of at most 22 moves, every cube is searched on **all three
two-phase axes** (U/D, R/L and F/B as the phase-1 axis, by relabelling the cube's faces) with a fixed node budget
per axis, keeping the shortest solution found. Two fallback passes guarantee an answer for every cube: a
second-chance search at 21 moves, then the first solution of at most 22 moves. Every solution is replayed on its
cube and verified solved before it is written out.

Deterministic: every search is bounded by a node count, never by the wall clock — no clock reads, no randomness.
Two executions write byte-identical files.

## Practice-set score

| | score (of 1,000,000) | moves per cube |
| --- | --- | --- |
| House baseline two-phase 1.0.0 | 585,405 | 22, 22, 22, 22, 20, 22, 22, 22, 22, 21 |
| This solver | **697,332** | 19, 20, 19, 20, 19, 19, 20, 18, 19, 18 |

## Run it locally

```sh
# practice set from the competition kit
mkdir -p out scores
MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
MAKEFUN_OUTPUT_DIR=out MAKEFUN_REFERENCE_DIR=<kit>/practice/reference MAKEFUN_SCORES_DIR=scores \
  node <kit>/program/scorer/score.ts
cat scores/scores.json
```

The program reads `$MAKEFUN_INPUT_DIR` (default `/input`) and writes `$MAKEFUN_OUTPUT_DIR` (default `/output`),
one `solution.txt` per instance. Node 22+, no dependencies, no network.

## Licence

MIT — see `LICENSE`. The two-phase code derives from cubejs 1.3.2 (MIT); its copyright lines are in `NOTICE`.
