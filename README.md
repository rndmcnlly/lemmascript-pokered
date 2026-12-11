# Formal methods on Gen 1 Pokémon: the Reflect freeze

Agentically authored by Adam Smith ([amsmith@ucsc.edu](mailto:amsmith@ucsc.edu)),
prepared for Dipika Rajesh and their agents. The companion post is
[`docs/index.html`](docs/index.html), published at
<https://rndmcnlly.github.io/lemmascript-pokered/>.

Pokémon Red/Blue can hang mid-battle on a division by zero. This repo ports the
responsible routine from the [pret/pokered](https://github.com/pret/pokered)
disassembly to TypeScript, writes its intended behavior as
[LemmaScript](https://github.com/midspiral/LemmaScript) `//@` specs, and has
Dafny (through the Z3 SMT solver) prove or refute them for *every* input, not just the ones a
playtester happened to try.

The source is `engine/battle/core.asm`, `GetDamageVarsForPlayerAttack`, label
`.scaleStats` (about line 4107 at the time of writing). The Game Boy's `Divide`
routine takes a one-byte divisor, so when either stat needs a second byte the
game divides both by 4 and keeps the low byte. Reflect doubles Defense first,
with no cap. The disassemblers left this note:

```asm
; defensive stat can actually end up as 0, leading to a division by 0 freeze during damage calculation
```

## Setup

Node ≥ 18 and the .NET 8 SDK. Everything else is project-local.

```sh
npm install
dotnet tool restore        # Dafny 4.11, pinned in .config/dotnet-tools.json
npm run check              # Acts 2 and 3: should end "0 errors"
```

`bin/dafny` is a shim so `lsc`, which calls `dafny` on `PATH`, finds the local
tool. The npm scripts put `bin/` on `PATH` for you.

## The three acts

| Act | File | Command | Expected |
|-----|------|---------|----------|
| 1. Faithful port | `src/act1-faithful.ts` | `npm run act1` | **1 error**: `baseDamage`'s `requires 1 <= def` |
| 2. Characterize the bug | `src/act2-characterize.ts` | `npm run check` | proved: exact freeze condition |
| 2½. Model check | `tools/enumerate.mjs` | `npm run enumerate` | table of every freezing input |
| 3. Patch, proved | `src/act3-patched.ts` | `npm run check` | proved: safety and refinement |

**Act 1: the verifier as bug finder.** We port the routine, specify only what
each piece *needs* (`baseDamage` needs a nonzero divisor) and *promises*
(`scaledDefense` returns 0..255). That's enough. Dafny cannot show that the
promise satisfies the need, and points at the call. Note that nobody had to write
"don't divide by zero" as a top-level property: the obligation falls out of
composing local contracts (assume–guarantee reasoning).

**Act 2: the verifier as theorem checker.** The folklore says "Reflect plus 512+
Defense freezes." We wrote that as an `ensures` and Dafny refused it. A failed
proof means *either* the claim is false *or* the solver gave up (SMT over
nonlinear integer arithmetic is incomplete), so we ran the exhaustive
enumerator, a tiny explicit-state model checker. It found a second route:
in-battle Defense of 1–3 (reachable with Screech, since the ROM clamps
stage-modified stats to ≥ 1) against an Attack above 255. The corrected `ensures`
in `act2-characterize.ts` is proved for every input its preconditions allow (the
enumerator covers the 1,996,002 non-crit cases). Critical hits never freeze,
because they re-read unmodified stats, which are ≥ 5.

The popular "512+" story is the folklore; the community wiki does better.
Bulbapedia's [Division by 0](https://bulbapedia.bulbagarden.net/w/index.php?title=List_of_battle_glitches_in_Generation_I&oldid=4658166#Division_by_0)
entry already lists both routes. The proof sharpens it in two places, both
confirmed on the real CPU by `tools/witness.py`: behind a screen only Defense 1
freezes (2 and 3 double to 4 and 6, which scale to 1), and a critical hit never
freezes. The witness also finds that Bulbapedia's
[Escape](https://bulbapedia.bulbagarden.net/w/index.php?title=Escape&oldid=4673597#Generation_I_and_II)
worked example overstates first-attempt odds: the ROM adds 30 per *previous*
attempt and escapes on `random <= odds`, matching `canEscape` in Act 3.

**Act 3: the verifier as patch reviewer.** The ROM already bumps a zero
*attack* stat to 1 (`inc l`), but has no matching guard for defense. We add it and prove two things:

- *safety*: `patchedDivisor` is always in 1..255, so `physicalDamage` verifies;
- *refinement*: wherever the original did not freeze, the patch returns the
  same divisor. A speedrunner's damage rolls are untouched.

The file also holds two contrasts. `canEscape` (from `TryRunningFromBattle`)
uses the same divide-by-4-keep-a-byte trick on Speed and *does* guard against
zero, so the same team got it right in one place and not the other. And `moveHits` proves
the famous 1/256 miss: "100%" accuracy is stored as 255, and the check is
`random < 255`.

## Act 4: the cartridge's own bytes

Acts 1–3 reason about *our port*. Act 4 reasons about the game. You need your
own dump of Pokémon Red (US); every tool checks its SHA-1 against pret's
`pokered.gbc` and refuses anything else. Nothing derived from the ROM is
committed: it all lands in the gitignored `rom/`.

```sh
npm run lift -- path/to/pokered.gbc     # 181 SM83 instructions -> rom/act4-rom.ts
npm run act4                            # Dafny; the slowest theorem takes minutes
npm run witness -- path/to/pokered.gbc  # PyBoy: lifter vs real CPU, and a live freeze
node tools/reach.mjs path/to/pokered.gbc  # which species actually hit 512–513
```

`tools/lift.mjs` decodes `GetDamageVarsForPlayerAttack` and
`GetDamageVarsForEnemyAttack` (bank `$0F`, `$5DCF–$5F1B`) with a table of
45 opcode encodings, and emits one TypeScript function per basic block over a
`State` of 8-bit registers, Z/C flags and 64 KiB of memory, each line
annotated with its address and bytes. The template's theorems restate Act 2's
`freezes` over RAM addresses. **When they verify, Acts 1–3 were about the real game.**
They do: all four routines × move categories. The enemy-physical theorem timed out
at 900 s as one goal; split into non-crit (8.6 s) and crit (253 s, the path that
indexes the party by a multiply) it verified. Splitting a proof by cases is the
standard first move when a solver times out.

What you still trust, and how each part is checked:

| Trusted | Checked by |
|---------|-----------|
| SHA-1 identifies the right ROM | pret's `roms.sha1` |
| opcode table in `lift.mjs` (45 encodings, ~1 line each) | `witness.py`: 400 random states, CPU vs lifted TS, 0 mismatches |
| `or8`, `AddNTimes`, `enemyMonStat` summaries | Pan Docs; the Gen 1 stat formula (≥ 5) |
| LemmaScript's TS→Dafny translation, Dafny, Z3 | their own test suites |

The witness also runs `CalculateDamage` on the emulated CPU: Defense 511 and 514
behind Reflect return, but 512 and 513 never do (still stuck in `_Divide` 10
seconds later). Reachability from the ROM's base-stat and stat-stage tables: for
example, a level 75 Cloyster at +1 Defense with near-max DVs and stat exp sits at 513.

## Vocabulary we are practicing

- **Precondition / postcondition** (`requires` / `ensures`), and **contract**
  for the pair; `//@ contract` is the prose twin, checkable with `lsc claimcheck`.
- **Verification condition**: a logical formula Dafny generates per obligation
  and hands to Z3. "25 verified" counts these.
- **Modular verification**: callers see only a callee's contract. In Act 3 an
  inlined version of `scaledAttack` timed out; calling it behind its contract
  verified in ~2 s. Good specs act as abstraction boundaries for the solver too.
- **Soundness vs completeness**: a green check is a real proof (relative to the
  model); a red one is not necessarily a real bug. Enumeration is complete
  here only because the input space is small and finite.
- **Refinement**: the patched program's behaviors are a subset of the
  original's wherever the original was defined.
- **Trusted base**: we trust that the TS port matches the assembly, that
  `lsc` translates faithfully, and Dafny/Z3. The port is the weakest link: see
  Exercise 4.

## Check yourself

1. Dafny says a postcondition "could not be proved." What do you know?
   (a) the claim is false; (b) the claim is true but unprovable; (c) either;
   (d) the code has a runtime bug.
2. Why do critical hits never freeze, even behind Reflect?
   (a) crits skip `.scaleStats`; (b) crits re-read unmodified stats, discarding
   Reflect, and those are ≥ 5; (c) the level doubling compensates;
   (d) Dafny cannot see the crit branch.
3. Why is the enumerator *not* a replacement for the proof in general?

<details><summary>Answers</summary>

1. (c). Only a counterexample (or enumeration) separates (a) from (b).
2. (b). Look at `.physicalAttackCritCheck`: it overwrites `bc` after Reflect doubled it.
3. It works only because inputs here are a few million bounded integers.
   Add HP, status, RNG state, and a sequence of turns, and the state space explodes.
   Proof covers it symbolically.
</details>

## Exercises

1. **Light Screen.** `.specialAttack` has the same shape with Special and
   Light Screen. Write `freezesSpecial` and predict its theorem *before*
   running Dafny.
2. **Enemy side.** `GetDamageVarsForEnemyAttack` mirrors the player version.
   Is the characterization identical? What differs in which stats a crit reads?
3. **Reachability.** Our `requires` admit Defense 512–513 and 1–3. Show they are
   reachable in real play: which species, level, and stage changes get there?
   (Formal methods only tell you what the *model* admits; reachability
   is a separate claim.)
4. **Trust the port?** Pick one line of `scaledDefense` and justify it against
   the assembly instruction by instruction (`srl b / rr c` twice, then only `c`
   survives). What would a bad port look like that still verifies?
5. **Damage is not monotone in Defense.** Find, by enumeration, two Defense
   values d1 < d2 where the *patched* game deals more damage against d2. Then
   state it in LemmaScript as an `//@ assert` on concrete values. Why can
   scaling cause this?
