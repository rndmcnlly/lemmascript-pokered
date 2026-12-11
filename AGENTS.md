# AGENTS.md

Orientation for coding agents working in this repo. Humans: start at `README.md`.

## What this is

A teaching repo for [LemmaScript](https://github.com/midspiral/LemmaScript):
TypeScript with `//@` specs, checked by Dafny. The worked example is a real
Pokémon Red bug (division by zero in battle damage), taken from the
[pret/pokered](https://github.com/pret/pokered) disassembly and, in Act 4, from
the ROM's own bytes.

## Ubiquitous language

Use these words consistently in code, comments and prose.

- **divisor**: the one-byte defensive stat left in register `c` after `.scaleStats`;
  0 means the game will freeze in `CalculateDamage`.
- **in-battle stat** vs **unmodified stat**: with or without stat stages applied.
  A critical hit reads the unmodified one.
- **screen**: Reflect (physical) or Light Screen (special); doubles the defensive stat, uncapped.
- **freeze characterization**: `act2Freezes` / `freezes`, the exact condition for divisor 0.
- **hand port** (Acts 1–3) vs **lifted code** (Act 4, generated from ROM bytes).
- **trusted summary**: a contract we assume rather than prove (`or8`, `enemyMonStat`,
  `AddNTimes`). Every one is listed in `tools/lift.mjs`.

## Layout and commands

| Path | Role | Command |
|------|------|---------|
| `src/act1-faithful.ts` | hand port; fails verification **on purpose** | `npm run act1` |
| `src/act2-characterize.ts`, `src/act3-patched.ts` | must verify, 0 errors | `npm run check` |
| `src/act4-rom.template.ts` | theorems over lifted ROM code | `npm run lift -- ROM && npm run act4` |
| `tools/lift.mjs` | SM83 bytes → TS; the opcode table is trusted | |
| `tools/witness.py` | PyBoy: differential test of the lifter and a live freeze | `npm run witness -- ROM` |
| `tools/enumerate.mjs`, `tools/reach.mjs` | brute-force and ROM-table reachability | `npm run enumerate`, `node tools/reach.mjs ROM` |
| `rom/` | everything derived from the ROM; **gitignored, never commit** | |

`*.dfy.gen` files are regenerated; `*.dfy` files are LemmaScript's merge targets. If you
edit a `.ts` source, run `npx lsc regen --backend=dafny <file>` rather than editing `.dfy`.

## Rules

- The ROM is not in the repo and must never be. Anything derived from it goes in `rom/`.
  Every ROM-reading tool checks SHA-1 `ea9bcae6…48b9a` (pret's `pokered.gbc`).
- Extending the lifter: add one opcode at a time, with a semantics line that a reader can
  check against the Pan Docs, then rerun `tools/witness.py`. It must report 0 mismatches.
- A Dafny timeout is not a refutation. Before you weaken a spec, try a counterexample
  (`tools/enumerate.mjs` style) or split the proof.
- Prefer the `contract` / `requires` / `ensures` vocabulary of LemmaScript's SPEC over ad hoc comments.
