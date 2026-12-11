# Blog Post Skeleton: LemmaScript via the Gen 1 Pokémon Reflect Freeze

Target artifact: `docs/index.html` (single self-contained HTML page for GitHub Pages, vanilla JS + inline SVG, no external libraries).
Target length: 2,500–3,500 words (planned total: ~3,300 words including the constellation sidebar).
Primary reader: Dipika Rajesh (and her coding agents), receiving this repository to inspect, run, and build on.

---

## 1. Titles

- **Working title:** *Proving TypeScript with LemmaScript: Four Acts on a 1996 Game Boy Freeze*
- **Alternate 1:** *Specs in Comments, Proofs on Cartridge Bytes: A Walkthrough of LemmaScript*
- **Alternate 2:** *From `//@` to Z3: Learning LemmaScript on Pokémon Red's Division-by-Zero Bug*

---

## 2. Thesis (One Paragraph)

LemmaScript brings auto-active formal verification directly into ordinary TypeScript through `//@` specification comments backed by Dafny (and Z3) or Lean, letting developers and their coding agents check contracts, refute folklore, and prove patches without leaving the language they already write. Using a real 1996 Pokémon Red battle bug (the division-by-zero freeze in `.scaleStats`) as a four-act worked example, this post traces the full arc of practical verification: catching a defect through local assume–guarantee contracts, replacing incomplete human folklore with an exact theorem paired with exhaustive enumeration, proving a patch both safe and behavior-preserving while managing solver boundaries, and finally lifting 181 SM83 machine instructions straight from the cartridge ROM so the proofs apply to the shipping bytes rather than a hand port. Along the way, it makes explicit what each discipline contributes (formal methods, software engineering, reverse engineering, technical game analysis) and what remains in the trusted base at every step.

---

## 3. Section-by-Section Outline

### Section 1: Opening: Verification Without Leaving TypeScript (and Why a 1996 Game Boy Bug)
- **Word budget:** ~350 words
- **Purpose:** Center LemmaScript immediately as the subject of the post, introduce the Gen 1 Reflect freeze strictly as a compact, concrete testbed, and establish the four disciplines and shared ubiquitous language up front so both human readers and agents can navigate the repo.
- **Key beats:**
  - Frame the practical problem: formal verification usually demands rewriting code in a specialist language; LemmaScript (a tech-preview toolchain by Midspiral) puts specifications inside TypeScript comments (`//@`) and delegates proof obligations to Dafny/Z3 or Lean.
  - Introduce the worked example in three sentences: Pokémon Red's `GetDamageVarsForPlayerAttack` (`.scaleStats`) scales 16-bit stats down to fit the Game Boy's one-byte `_Divide` routine; Reflect doubles Defense without capping, and the resulting **divisor** in register `c` can hit `0`, hanging the game in `CalculateDamage`.
  - Name the four disciplines being crossed and their vernacular: **formal methods** (contracts, verification conditions, soundness vs. completeness, refinement, trusted computing base), **software engineering** (modular boundaries, regression safety, specification drift), **reverse engineering** (disassembly, opcodes, RAM maps, binary lifting, differential testing), and **technical game analysis / game studies** (speedrun preservation, folklore vs. mechanics, in-game reachability).
  - Introduce the repo's ubiquitous language cleanly (so headings and code stay consistent): **divisor**, **in-battle stat** vs. **unmodified stat**, **screen**, **freeze characterization**, **hand port** vs. **lifted code**, **trusted summary**.
  - State the contract with the reader (and coding agents): every claim below maps to a file and a runnable command in this repository.
- **Repo files / commands cited:** `README.md`, `AGENTS.md`, `npm install`, `dotnet tool restore`, `npm run check`.
- **Widget:** None (keep the opening brisk and readable).

---

### Section 2: How LemmaScript Works: Annotations, Backends, and the Spec Loop
- **Word budget:** ~400 words (+ ~275 words for the Constellation Sidebar directly following or set beside this section)
- **Purpose:** Give the reader a clear mental model of LemmaScript's syntax, CLI lifecycle, and boundaries before reading any Pokémon logic.
- **Key beats:**
  - Show the annotation vocabulary embedded in valid TypeScript: `//@ requires` (precondition), `//@ ensures` (postcondition, using `\result`, `==>`, `<==>`, `forall`), `//@ contract` (prose twin of the formal spec), `//@ pure` (side-effect-free helper callable inside specs), `//@ extern` (trusted summary of unverified or unmodeled code), `//@ backend dafny` (selecting the verification backend).
  - Explain the toolchain loop: `lsc gen`, `lsc check`, and `lsc regen` (generating `*.dfy.gen` and merging into `*.dfy` targets, keeping TypeScript as the single source of truth; mention `bin/dafny` shim and pinned Dafny 4.11 in `.config/dotnet-tools.json`).
  - Explain `lsc claimcheck` briefly: checking that the human-readable `//@ contract` prose matches the formal `requires`/`ensures` clauses (preventing comment–spec drift).
  - Explain how LemmaScript handles boundaries with `havoc` / `autohavoc` / `extern`: when code crosses outside what the verifier models (like bitwise `|` or an external ROM routine), you declare an explicit contract rather than silently assuming safety.
  - Note what runs underneath: LemmaScript translates TypeScript + specs into Dafny (which generates verification conditions for the Z3 SMT solver) or Lean (via Velvet). Emphasize that LemmaScript is a tech preview: fast enough for real reasoning, sharp-edged enough that knowing how the solver thinks matters.
- **Repo files / commands cited:** `src/act1-faithful.ts` (short snippet of `scaledDefense`), `src/act4-rom.template.ts` (`//@ backend dafny`, `//@ extern`, `//@ pure`), `npx lsc regen --backend=dafny <file>`, `lsc claimcheck`, `.config/dotnet-tools.json`, `bin/dafny`.
- **Widget:** None here (the Constellation Sidebar serves as the visual/conceptual anchor).

---

### Section 3: Act 1: Assume–Guarantee as a Bug Finder
- **Word budget:** ~350 words
- **Purpose:** Show the lowest-friction win of LemmaScript: writing local contracts on small functions and letting Dafny discover a division-by-zero bug by composition.
- **Key beats:**
  - Walk through the hand port of `.scaleStats` (`scaledAttack`, `scaledDefense`) and `CalculateDamage` (`baseDamage`, `physicalDamage`).
  - Point out the crucial design point: nobody wrote "the game never divides by zero" as a global theorem. `scaledDefense` honestly promises `0 <= \result <= 255`; `baseDamage` honestly requires `1 <= def && def <= 255`.
  - Run `npm run act1`: Dafny fails on line 66 (`baseDamage(lvl, power, a, d)`) because the promise does not discharge the precondition.
  - Name the formal-methods principle: **assume–guarantee reasoning** and **verification conditions (VCs)**. Each function is checked locally against its own contract and the contracts of its callees.
  - Note why the Game Boy's hardware caused this: `_Divide` takes a one-byte divisor, so whenever `attack > 255 || defense > 255`, `.scaleStats` shifts both 16-bit stats right by 2 (`srl b / rr c`, twice) and keeps only the low byte. Reflect doubles Defense first (`sla c / rl b`) with no 999 cap.
- **Repo files / commands cited:** `src/act1-faithful.ts` (lines 14–67), `npm run act1`.
- **Widget:** **Widget 1: The `.scaleStats` Byte Pipeline** (interactive Defense/Attack/Screen/Crit simulator showing the shift registers and divisor collapsing to 0).

---

### Section 4: Act 2: Proving a Folklore Claim Wrong
- **Word budget:** ~500 words
- **Purpose:** Teach the central epistemic rule of SMT-backed verification (what a failed proof actually means) and show how LemmaScript pairs with a cheap explicit-state enumerator to sharpen a specification into an exact theorem.
- **Key beats:**
  - Start with the Pokémon community's folklore: "Reflect at 512+ Defense freezes the game." Write it directly as an `//@ ensures` on `freezes` and hand it to Dafny.
  - Dafny refuses to prove it. Pause here to name **soundness vs. completeness**: a green check is a proof (relative to the model), but a red check is ambiguous. Either the claim is false, or Z3 gave up (SMT over nonlinear integer arithmetic is incomplete).
  - Bring in the cheap complement: `npm run enumerate` (`tools/enumerate.mjs`), a tiny explicit-state model checker over the finite input space. It immediately hands back counterexamples to the folklore, exposing a second route nobody talks about: in-battle Defense of `1–3` (reachable via Screech, since stage-modified stats clamp to `1..999`) against an Attack above `255` (and Defense `1` behind Reflect, which doubles to `2`, then divides by `4` to `0`).
  - Also catch the upper edge: `514` behind Reflect doubles to `1028`, shifts to `257`, low byte `1` (does not freeze). Only `512` and `513` wrap to `0` (`1024 / 4 = 256 ≡ 0 mod 256`; `1026 / 4 = 256 ≡ 0 mod 256`).
  - Explain critical hits and share the author's own modeling error: the first hand port got crits wrong. Reading `.physicalAttackCritCheck` in the assembly revealed that crits re-read **unmodified stats** (discarding both stat stages and Reflect), and the Gen 1 stat formula ends in `+ 5`, so unmodified stats are always `>= 5`. Therefore crits never freeze.
  - Lesson for formal methods: a proof only certifies the model; reading the artifact still matters.
  - State the final proved **freeze characterization** in `src/act2-characterize.ts`: `!crit && ((reflect && (defense === 512 || defense === 513)) || (attack > 255 && (reflect ? defense === 1 : defense <= 3)))`, verified symbolically across all ~4 million inputs.
- **Repo files / commands cited:** `src/act2-characterize.ts`, `tools/enumerate.mjs`, `npm run enumerate`, `npm run check`.
- **Widget:** **Widget 2: Folklore vs. Exact Law (Input-Space Map)** (toggles between Folklore, Exact Law, and Missed Cases across the Attack x Defense plane with magnified boundary bands).

---

### Section 5: Act 3: Proving a Patch Safe, Proving It Harmless, and Helping the Solver
- **Word budget:** ~450 words
- **Purpose:** Demonstrate two industrial software-engineering verification properties (safety and refinement), expose a real-world SMT performance cliff solved by modular specs, and add two quick code-archaeology contrasts from the same ROM file.
- **Key beats:**
  - Design the minimal patch: the ROM already guards a zero *attack* stat by bumping it to `1` (`inc l`), but omits the matching `inc c` for defense. `patchedDivisor` adds `if (d === 0) return 1;`.
  - Express two distinct obligations in `src/act3-patched.ts`:
    - **Safety:** `1 <= \result && \result <= 255`, which lets `physicalDamage` verify end-to-end.
    - **Refinement:** using `//@ pure` on `romDivisor`, prove `romDivisor(...) !== 0 ==> \result === romDivisor(...)`. Every non-freezing damage roll and speedrun route is provably untouched.
  - The solver engineering lesson (**modular verification**): when `scaledAttack`'s division/modulo arithmetic was inlined into `physicalDamage`, Z3 timed out. Calling `scaledAttack` behind its LemmaScript contract verified in ~2 seconds. Good contracts are abstraction boundaries for the SMT solver, not just documentation for humans.
  - Two quick contrasts from `core.asm` inside the same file:
    - `canEscape` (`TryRunningFromBattle`, a few hundred lines earlier in the same assembly file) uses the exact same divide-by-4-keep-low-byte idiom on enemy Speed and *does* guard zero (`and a / jr z, .canEscape`). Same team, same idiom, guarded once and missed once.
    - `moveHits` (`MoveHitTest`) proves the famous 1/256 miss in four lines: "100%" accuracy is stored as `255`, and `r < accuracy` fails when `r === 255`.
- **Repo files / commands cited:** `src/act3-patched.ts` (`romDivisor`, `patchedDivisor`, `physicalDamage`, `canEscape`, `moveHits`), `npm run check`.
- **Widget:** **Widget 3: Contract as Solver Wall** (interactive toggle comparing Inlined Arithmetic vs. Modular Contract in `physicalDamage`, illustrating what enters Z3's verification condition and why abstraction turns a timeout into ~2 s).

---

### Section 6: Act 4: Closing the Gap to the Cartridge Bytes
- **Word budget:** ~700 words
- **Purpose:** Confront the weakest link in Acts 1–3 ("you only proved your TypeScript hand port, not the game") by lifting real SM83 machine code from the ROM into LemmaScript, proving the same theorems over raw RAM, and auditing every remaining piece of the trusted base.
- **Key beats:**
  - Name the gap cleanly: Acts 1–3 are proofs about a **hand port**. Act 4 turns the proof onto **lifted code** generated mechanically from the cartridge's own bytes.
  - Describe the lifter (`tools/lift.mjs`):
    - Legal and integrity hygiene: checks SHA-1 (`ea9bcae617fdf159b045185467ae58b2e4a48b9a`, pret's `pokered.gbc`), refuses anything else, writes everything derived into gitignored `rom/`.
    - Decodes 181 SM83 instructions covering both `GetDamageVarsForPlayerAttack` and `GetDamageVarsForEnemyAttack` (bank `$0F`, `$5DCF–$5F1B`) using a compact ~30-opcode table, emitting one TypeScript function per basic block over an explicit `State` (`a, b, c, d, e, h, l`, `zf, cf`, `stack`, 64 KiB `mem`).
    - Poka-yoke guardrails: unknown opcodes, backward jumps (no unverified loops), out-of-range jumps, unmodeled flags (`H`/`N`), and reads of clobbered registers all abort the lift.
  - Describe the theorems in `src/act4-rom.template.ts`: they restate `act2Freezes` over actual WRAM addresses (`$CFF8`, `$D025`, `$D069`, `$D05E`, etc.) and call the lifted routines directly.
  - Verification results and solver splitting:
    - `playerPhysicalFreezes`, `playerSpecialFreezes` (Light Screen + Special), and `enemySpecialFreezes` all verify.
    - For enemy physical moves, proving crit and non-crit together caused a 900-second Z3 timeout, so the theorem was split into `enemyPhysicalFreezesNoCrit` and `enemyPhysicalCritNeverFreezes` (re-reading the player's party Defense at `$D191 + 44 * slot`).
    - **[TODO-RESULT]** Leave a clearly marked slot for the final verification outcome and timing of the split enemy-physical theorems so the narrative works cleanly whether both verify immediately or need a further helper lemma.
  - Auditing the **trusted base** instead of hand-waving it:
    - Three **trusted summaries** (`//@ extern` or summarized calls): `or8` (bitwise OR, because LemmaScript has no `|` in its model), `AddNTimes`, and `enemyMonStat` (`GetEnemyMonStat`, summarized as `5 <= \result <= 999`).
    - Differential testing (`tools/witness.py`, PyBoy emulator): runs 400 random battle states through both the emulated SM83 CPU and the lifted TypeScript; registers `b`, `c`, `e` match with 0 mismatches, empirically checking the opcode table.
    - Live freeze witness (`tools/witness.py` calling `CalculateDamage` at `$5F65`): Defense `511` and `514` behind Reflect return promptly; Defense `512` and `513` hang inside `_Divide` for 10+ seconds.
  - Separate **model validity** from **in-game reachability** (`tools/reach.mjs`): proofs quantify over all stats in `1..999`, which does not by itself prove a real Pokémon can reach `512–513` or `1–3`. Reading `BaseStats` and `StatModifierRatios` directly from the ROM yields concrete witnesses: e.g. a level 75 player Cloyster at +1 Defense with near-max DVs/stat exp hits `513`; a trainer Cloyster at level 67 reaches `512–513` at +2 Defense. Note that `reach.mjs` is an under-approximation (it omits badge boosts and Gen 1 stat-recalculation glitches).
- **Repo files / commands cited:** `tools/lift.mjs`, `src/act4-rom.template.ts`, `tools/witness.py`, `tools/reach.mjs`, `npm run lift -- path/to/pokered.gbc`, `npm run act4`, `npm run witness -- path/to/pokered.gbc`, `node tools/reach.mjs path/to/pokered.gbc`.
- **Widgets:** **Widget 4: Lifted SM83 Hex-to-TypeScript Inspector** and **Widget 5: The Shrinking Trust Base (Hand Port vs. Lifted ROM)**.

---

### Section 7: Closing: What LemmaScript Changes (and How to Chew on This Repo)
- **Word budget:** ~275 words
- **Purpose:** Bring the lens back to LemmaScript, transagentic practice (humans + coding agents working alongside a verifier), and concrete entry points for Dipika and her agents.
- **Key beats:**
  - Honest assessment of LemmaScript today: low syntactic friction for TypeScript teams, genuine proof power through Dafny/Z3, clear sharp edges (tech preview status, nonlinear arithmetic timeouts requiring modular specs or case splits, missing bitwise primitives like `|` requiring `//@ extern`).
  - Why this matters for human–agent collaboration: coding agents are prolific at drafting code, ports, and candidate invariants, and bad at knowing when they have subtly misread a corner case (just like the author's first crit model). A verifier turns the spec into an objective referee; small scripts (`enumerate.mjs`, `witness.py`) diagnose failures when the referee says no.
  - Concrete handoff to Dipika and her agents: point to `README.md`'s Check Yourself questions and Exercises 1–5 (noting that Act 4 already answered Exercises 1 and 2 on the ROM bytes, while Exercise 5 on non-monotonicity of damage in Defense and deeper binary-lifting extensions remain wide open to try).
- **Repo files / commands cited:** `README.md` (Exercises 1–5), `AGENTS.md`.
- **Widget:** None.

---

## 4. Supporting "Constellation" Sidebar Plan

- **Placement:** Visually set off as an `<aside>` immediately after Section 2 (before Act 1 begins), so readers have the conceptual map in mind without interrupting the narrative arc of Acts 1–4.
- **Word budget:** ~275 words (compact, scannable, 6 short entries, zero hype).
- **Title:** *Where LemmaScript Sits: A Small Verification Constellation*
- **Entries (one crisp sentence or two each, accurate characterization only):**
  1. **Dafny & Z3 (underneath this repo):** Dafny is an auto-active verification language that compiles specifications into logical verification conditions and hands them to the Z3 SMT solver; LemmaScript compiles annotated TypeScript into Dafny so you do not have to switch ecosystems.
  2. **Lean & Velvet (the other backend):** LemmaScript can also target Lean (via Velvet), trading Z3's automated SMT search for interactive proof tactics and a small dependent-type kernel when proofs outgrow automated solvers.
  3. **Frama-C / ACSL (the syntactic ancestor):** C's ANSI/ISO C Specification Language pioneered putting formal `requires`/`ensures` contracts inside `/*@ ... */` and `//@` comments with `\result`; LemmaScript borrows that ergonomic lineage for TypeScript.
  4. **Translation validation (CompCert-style thinking):** Rather than formally verifying a compiler or lifter itself, translation validation checks that a specific translated output preserves the source's semantics; Act 4 sits adjacent to this mindset, using a tiny readable lifter plus empirical differential testing against PyBoy rather than a mechanized proof of the lifter.
  5. **Symbolic execution & binary lifters (angr-style):** Full binary-analysis frameworks lift arbitrary machine code into intermediate representations and explore paths symbolically; they handle whole binaries and complex control flow, whereas Act 4's 30-opcode lifter trades generality for a tiny, human-auditable trust base tailored to two loop-free routines.
  6. **Property-based testing & exhaustive enumeration (the cheap complement):** QuickCheck-style fuzzing and explicit-state enumeration (like `tools/enumerate.mjs`) cannot replace symbolic proofs when state spaces explode, but they immediately distinguish a false theorem from a solver timeout.

---

## 5. Interactive Widget Specifications

All widgets live inside `docs/index.html`, implemented in vanilla JS + inline SVG with zero external dependencies, responsive down to mobile (~360px), and styled with clean semantic HTML/CSS. Each widget teaches **one** focused idea.

### Widget 1: The `.scaleStats` Byte Pipeline (placed in Section 3 / Act 1)
- **Single idea it teaches:** How doubling Defense (`sla c / rl b`), dividing both stats by 4 (`srl b / rr c`, twice), and keeping only register `c` collapses two completely different input regimes (`512–513` with Reflect, and `1–3` against Attack `> 255`) to divisor `0`.
- **Inputs:**
  - `Defense` slider + numeric input (`1–999`, default `512`)
  - `Attack` slider + numeric input (`1–999`, default `100`)
  - `Screen (Reflect / Light Screen)` toggle (default `on`)
  - `Critical hit` toggle (default `off`)
  - 4 one-click preset buttons: *Reflect + 511 (safe)*, *Reflect + 512 (freeze)*, *Screech to Def 3 vs. Atk 300 (freeze)*, *Crit ignores Reflect (safe)*
- **What it shows:**
  - A horizontal 4-stage pipeline diagram (inline SVG or structured bit boxes):
    1. **Source stat** (in-battle `defense` or unmodified `>= 5` on crit, highlighting that crit discards Screen)
    2. **After Screen** (16-bit `b:c` in decimal, hex, and 16-bit binary; shows `512 -> 1024 = 0x0400`)
    3. **Scale trigger (`atk > 255 || def > 255`)** and **two right shifts (`>> 2`)** (showing `0x0400 -> 0x0100`, with high byte `b = 0x01` crossed out / discarded)
    4. **Divisor in register `c`** (one byte, `0–255`), turning red with a `DIVIDE BY ZERO: FREEZE` badge when `c === 0`, or green with `1 <= c <= 255` otherwise.
  - Alongside, a single live line showing `baseDamage` precondition check: `requires 1 <= def` -> `PASS` or `FAIL`.
- **Approx size:** ~100% column width, ~240–280px tall.

### Widget 2: Folklore vs. Exact Law (Input-Space Map) (placed in Section 4 / Act 2)
- **Single idea it teaches:** Why informal folklore can be *almost* right and still fail verification, and where the hidden `Defense 1–3` freeze band lives in the ~4M-state input space.
- **Inputs:**
  - Mode segmented control: `Folklore ("Reflect + 512+")` | `Exact Law (freezes)` | `Diff (Missed by Folklore)`
  - `Screen` toggle (`on` / `off`)
  - `Critical hit` toggle (`on` / `off`)
  - Hover / tap crosshair over the map to inspect a concrete `(attack, defense)` tuple and see both the folklore verdict and the proved verdict.
- **What it shows:**
  - Inline SVG 2D plot of `Attack (1–999)` on the Y-axis vs. `Defense (1–999)` on the X-axis. Because `1–3` and `512–513` are razor-thin at 1:1 scale, the SVG uses a broken/magnified X-axis showing three clear bands: `1..5` (zoomed), `6..509` (compressed), `510..516` (zoomed), `517..999` (compressed), with break ticks clearly marked.
  - Highlights:
    - Under *Folklore*: falsely marks `514–999` (if interpreted as "512+") and misses `1–3` entirely.
    - Under *Exact Law*: illuminates the exact proved regions (`512–513` across all Attack when Screen is on; `Defense 1` for Attack `> 255` when Screen is on; `Defense 1–3` for Attack `> 255` when Screen is off; completely empty when Crit is on).
    - Under *Diff*: colors false positives in one tone and false negatives (missed freezes) in another, with a live count of freezing `(attack, defense)` pairs for the current `(screen, crit)` slice.
- **Approx size:** ~100% column width, ~280–320px tall.

### Widget 3: Contract as Solver Wall (placed in Section 5 / Act 3)
- **Single idea it teaches:** Modular verification is not just code organization; hiding nonlinear arithmetic behind a function's LemmaScript contract prevents Z3 from blowing up on a single giant verification condition.
- **Inputs:**
  - Toggle switch: `Inlined scaledAttack` vs. `Behind scaledAttack's contract`
  - Clickable diagram nodes (`scaledAttack`, `patchedDivisor`, `baseDamage`) to inspect the exact assertions Z3 receives.
- **What it shows:**
  - Two-pane inline SVG / HTML flow showing the verification condition handed to Z3 for `physicalDamage`:
    - In **Inlined** mode: `scaledAttack`'s nested `Math.floor(attack / 4) % 256` branches spill into the same VC alongside `patchedDivisor` and `baseDamage`'s nested divisions; shows the solver status badge: `Z3: timeout`.
    - In **Contract** mode: a solid wall separates `scaledAttack`'s body (proved once in isolation) from `physicalDamage`, passing only the opaque fact `1 <= a && a <= 255` across the wall; shows the solver status badge: `Z3: verified (~2 s)`.
  - Clicking any box prints the matching 3–5 line excerpt from `src/act3-patched.ts`.
- **Approx size:** ~100% column width, ~220–260px tall.

### Widget 4: Lifted SM83 Hex-to-TypeScript Inspector (placed in Section 6 / Act 4)
- **Single idea it teaches:** Act 4's lifter is not magic or AI translation; it is a small, mechanical, line-by-line mapping from real cartridge opcodes to immutable TypeScript `State` updates that a human can audit against the Pan Docs.
- **Inputs:**
  - Hover or click any instruction in a curated 8–10 instruction slice from `.scaleStats` (e.g., `ld a, b`, `or h`, `jr z`, `srl b`, `rr c`, `srl b`, `rr c`, `ld a, l`, `or a`, `inc l`, showing the exact asymmetry where attack gets `inc l` and defense does not).
  - Keyboard arrows (`Up`/`Down`) to step through instructions sequentially.
- **What it shows:**
  - Left pane: ROM address (e.g. `0F:5E..`), hex bytes (note: must be verified from the lifted output or marked cleanly so we do not fabricate addresses/bytes!), and SM83 mnemonic.
  - Right pane: the exact TypeScript statement emitted by `tools/lift.mjs` (`t = { ...t, ... };`), plus a footer strip showing the lifter's `reads` / `writes` sets, whether the line uses the opcode table or a trusted summary (`or8`), and a one-line Pan Docs check.
- **Approx size:** ~100% column width, ~260–300px tall.
- **Important drafting constraint:** Do not guess ROM hex bytes or exact instruction addresses when building this widget; verify the exact slice from `tools/lift.mjs` / `pret/pokered` or mark exact hex/PC slots to fill from a local lift run (without committing ROM dumps, a short 8–10 instruction disassembly/lifted excerpt of `.scaleStats` should be double-checked against the repo's policy on ROM-derived artifacts: see Fact-Check Item 8 below!).

### Widget 5: The Shrinking Trust Base (Hand Port vs. Lifted ROM) (placed in Section 6 / Act 4)
- **Single idea it teaches:** Formal verification never eliminates trust; it shrinks and reshapes the trusted computing base (TCB), moving the riskiest link (human translation) to smaller, independently checkable pieces.
- **Inputs:**
  - Segmented toggle: `Acts 1–3 (Hand Port)` | `Act 4 (Lifted ROM)`
  - Click any layer in the stack to inspect it in a detail panel.
- **What it shows:**
  - Vertical layered stack diagram (inline SVG or flex stack) comparing the two trust bases:
    - **Acts 1–3 stack:** *Hand port matches ROM assembly* (highlighted as largest / weakest link: human review only) -> *LemmaScript TS-to-Dafny* -> *Dafny* -> *Z3*.
    - **Act 4 stack:** *ROM SHA-1 (`ea9bcae6...48b9a`)* (checked against pret) -> *~30-opcode table in `tools/lift.mjs`* (checked by `witness.py`: 400 random states, 0 mismatches) -> *3 trusted summaries (`or8`, `AddNTimes`, `enemyMonStat`)* (checked against Pan Docs & Gen 1 stat formula) -> *LemmaScript TS-to-Dafny* -> *Dafny* -> *Z3*.
  - Clicking a layer displays: **What you trust**, **How this repo checks it**, **What a bug here could break**, and the exact file path.
- **Approx size:** ~100% column width, ~260–300px tall.

---

## 6. Pre-Publish Fact-Check & Verification Checklist

Every item below must be verified directly against the repo (or local run output) before publishing `docs/index.html`:

1. **`TODO-RESULT` for Act 4 enemy physical theorems:** Run `npm run act4` (or check the final recorded run) for `enemyPhysicalFreezesNoCrit` and `enemyPhysicalCritNeverFreezes` in `src/act4-rom.template.ts`, and replace the `TODO-RESULT` placeholder with the verified status and approximate wall-clock timing.
2. **Exact LemmaScript CLI & feature claims:** Verify against the installed `lsc` package (`package.json` / `node_modules`) that every mentioned subcommand and keyword (`lsc gen`, `lsc check`, `lsc regen`, `lsc claimcheck`, `havoc`, `extern`, `autohavoc`, Lean/Velvet backend) matches the current Midspiral LemmaScript tech-preview surface and terminology.
3. **Exact input count in Act 2:** Check `tools/enumerate.mjs` to confirm the exact number of input combinations tested ("~4 million inputs" = `999 * 999 * 2 * 2 = 3,992,004` for `(attack, defense, reflect, crit)`) and confirm the exact command output.
4. **Act 3 timing and VC counts:** Confirm `npm run check` passes with `0 errors`, record the actual Dafny VC count (README mentions "25 verified" as an example; check the exact current total), and verify the ~2 s runtime for `src/act3-patched.ts`.
5. **Opcode count and line count in `tools/lift.mjs`:** Count the exact number of opcodes in `OPS` + `ld r, r'` + `CB` + `JR` + `RET` + `call` and confirm the lifted instruction count is `181` across `$5DCF–$5F1B`.
6. **PyBoy witness numbers (`tools/witness.py`):** Confirm the exact trial count (`400` random states, `0` mismatches) and the exact freeze test cases (`511`, `514` return; `512`, `513` hang in `_Divide` for 10+ s).
7. **Reachability witnesses (`tools/reach.mjs`):** Confirm the exact Cloyster rows (`L75, +1 Defense, near-max DVs/stat exp = 513` and `trainer Cloyster L67 at +2`) from a live `node tools/reach.mjs` run so level, stage, DV, and stat-exp details match verbatim.
8. **ROM-policy check for Widget 4:** `AGENTS.md` states that nothing derived from the ROM is committed (`rom/` is gitignored). Before embedding any instruction listing in Widget 4, confirm with the author whether a short illustrative snippet of `.scaleStats` mnemonics + `tools/lift.mjs` emitter output (without raw copyrighted ROM dumps, or derived from public `pret/pokered` mnemonics + `lift.mjs` templates) complies cleanly with the repo's ROM rule.
9. **Check all file paths, symbols, and line references:** Confirm `src/act1-faithful.ts` line 66, `src/act2-characterize.ts`, `src/act3-patched.ts`, `src/act4-rom.template.ts`, `tools/lift.mjs`, `tools/witness.py`, `tools/reach.mjs`, `tools/enumerate.mjs`, and all npm scripts in `package.json`.
10. **Widget accuracy check:** Verify Widget 1 and Widget 2's JavaScript logic matches `src/act2-characterize.ts` (`freezes` / `scaledDefense`) identically on boundary values (`defense` in `{1, 2, 3, 4, 5, 511, 512, 513, 514}`, `attack` in `{255, 256}`, all 4 `(screen, crit)` pairs).

---

## 7. Notes to the Drafting Writer (Voice, Style, and Editorial Guardrails)

- **Voice:** Plain, confident, calm authority. Sound like an engineer-researcher walking a sharp colleague through a bench notebook, not a vendor pitching a product and not a hype blog celebrating retro gaming trivia.
- **LemmaScript stays the protagonist:** Every act should open and close on what LemmaScript (and its verification workflow) just taught us: Act 1 is local assume–guarantee composition; Act 2 is soundness vs. completeness and pairing proof with enumeration; Act 3 is safety, refinement, and modular solver boundaries; Act 4 is shrinking the trusted computing base via lifting and empirical witnessing. Pokémon Red is the concrete substrate that makes those ideas tangible.
- **Punctuation & typography (strict house style):**
  - **No em dashes.** Never write `—` or `--` as an em dash. Use colons, commas, or parentheses instead.
  - Use **en dashes (`–`)** properly for numeric/act ranges (`Acts 1–3`, `512–513`, `1–3`, `2,500–3,500`) and conceptual oppositions (`assume–guarantee`, `soundness–completeness`, `human–agent`).
  - **No emoji.**
- **Explicit disciplines and vernacular:** Name the discipline when you switch registers (formal methods, software engineering, reverse engineering, technical game analysis) and define specialized terms in plain English on first use without talking down to the reader. Use the repo's ubiquitous language (`divisor`, `in-battle stat`, `unmodified stat`, `screen`, `freeze characterization`, `hand port`, `lifted code`, `trusted summary`) consistently.
- **Write for both humans and coding agents:** Use clear, descriptive section headings; name exact file paths, function names, and npm commands; avoid vague claims like "fast" or "huge" when a real number or file path exists.
- **Epistemic honesty:** Keep the author's mistake on crits in Act 2, the Z3 timeouts in Acts 3 and 4, the missing bitwise `|` in LemmaScript, and the explicit trusted-base table in Act 4. Honest limitations make the verification story far more credible and far more useful to Dipika and her agents.
- **Handling `TODO-RESULT`:** In Section 6, structure the sentence about the split enemy-physical theorems so it reads naturally once the result is dropped in, and leave a visible `[TODO-RESULT: ...]` marker so the revision pass cannot miss it.
- **Word budget discipline:** Keep prose tight (~3,000–3,300 words total). Let the 5 small widgets carry the mechanical intuition instead of repeating bit-shift arithmetic in long prose paragraphs.
