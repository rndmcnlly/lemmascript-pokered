// Reachability, from the ROM's own data tables: which real Pokémon can stand
// at a Defense (or Special) the theorems say freezes the game?
//
//   node tools/reach.mjs path/to/pokered.gbc
//
// The proofs quantify over every stat in 1..999; this answers which of those
// values the game can actually produce. Tables read from the ROM:
//   BaseStats 0E:43DE (Mew at 01:425B), StatModifierRatios 0F:76CB,
//   MonsterNames 07:421E, PokedexOrder 10:5024.
// Stat formula (CalcStat): floor(((base + DV) * 2 + floor(ceil(sqrt(statExp)) / 4)) * L / 100) + 5,
// with the sqrt term capped at 255. Stages (CalculateModifiedStat): floor(stat * num / den),
// clamped to 1..999. NOT modeled: badge boosts and the Gen 1 stat-recalculation
// glitches (paralysis/burn reapplication), which reach MORE values. So every
// witness below is real, but the lists may be incomplete (an under-approximation).

import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const rom = readFileSync(process.argv[2] ?? process.env.POKERED_ROM);
if (createHash("sha1").update(rom).digest("hex") !== "ea9bcae617fdf159b045185467ae58b2e4a48b9a")
  throw new Error("not pokered.gbc");
const at = (bank, addr) => bank * 0x4000 + (addr - 0x4000 * (bank > 0 ? 1 : 0));

// Species: dex number -> { name, base: {def, spc, atk} }
const charmap = { 0x50: "", 0xe8: ".", 0xe3: "-", 0xe0: "'", 0xef: "♂", 0xf5: "♀", 0x7f: " " };
const decode = (bytes) => [...bytes].map((b) => (b >= 0x80 && b <= 0x99 ? String.fromCharCode(65 + b - 0x80) : charmap[b] ?? "?")).join("");
const names = {};
for (let internal = 1; internal <= 190; internal++) {
  const dex = rom[at(0x10, 0x5024) + internal - 1];
  if (dex) names[dex] = decode(rom.subarray(at(0x07, 0x421e) + (internal - 1) * 10, at(0x07, 0x421e) + internal * 10));
}
const species = [];
for (let dex = 1; dex <= 151; dex++) {
  const p = dex === 151 ? at(0x01, 0x425b) : at(0x0e, 0x43de) + (dex - 1) * 28;
  if (rom[p] !== dex) throw new Error(`base stats table misaligned at dex ${dex}`);
  species.push({ dex, name: names[dex], atk: rom[p + 2], def: rom[p + 3], spc: rom[p + 5] });
}
const ratios = [];
for (let k = 0; k < 13; k++) ratios.push([rom[at(0x0f, 0x76cb) + 2 * k], rom[at(0x0f, 0x76cb) + 2 * k + 1]]);

const calcStat = (base, dv, sqrtTerm, level) => Math.floor(((base + dv) * 2 + Math.floor(sqrtTerm / 4)) * level / 100) + 5;
const staged = (stat, stage) => Math.min(999, Math.max(1, Math.floor(stat * ratios[stage + 6][0] / ratios[stage + 6][1])));

// For each species and stat, the smallest number of stat stages away from 0 that reaches a target.
function witnesses(statKey, targets, { dvs, sqrtTerms }) {
  const out = [];
  for (const s of species) {
    let best = null;
    for (let stage = -6; stage <= 6; stage++)
      for (let level = 1; level <= 100; level++)
        for (const dv of dvs)
          for (const sq of sqrtTerms) {
            const v = staged(calcStat(s[statKey], dv, sq, level), stage);
            if (targets.has(v) && (!best || Math.abs(stage) < Math.abs(best.stage) || (Math.abs(stage) === Math.abs(best.stage) && level < best.level)))
              best = { name: s.name, stage, level, dv, statExpTerm: sq, value: v };
          }
    if (best) out.push(best);
  }
  return out.sort((a, b) => Math.abs(a.stage) - Math.abs(b.stage) || a.level - b.level);
}

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
const player = { dvs: range(0, 15), sqrtTerms: range(0, 255) }; // any DVs, any stat exp
const trainer = { dvs: [8], sqrtTerms: [0] }; // trainer mons: Defense/Special DV 8, no stat exp

const show = (title, rows, n = 8) => {
  console.log(`\n${title}: ${rows.length} species`);
  console.table(rows.slice(0, n).map((r) => ({ species: r.name, stage: r.stage, level: r.level, DV: r.dv, statExpTerm: r.statExpTerm, value: r.value })));
};
show("Defense 512–513 behind Reflect (player's mon, any DVs/stat exp)", witnesses("def", new Set([512, 513]), player));
show("Defense 512–513 behind Reflect (trainer's mon)", witnesses("def", new Set([512, 513]), trainer));
show("Special 512–513 behind Light Screen (player's mon)", witnesses("spc", new Set([512, 513]), player));
// Most natural in a link battle, where both players pick levels freely. Whether a
// given low level is obtainable in-game is beyond what these tables say.
show("Defense 1–3, no Reflect (link-battle mon, after stat drops)", witnesses("def", new Set([1, 2, 3]), player), 5);
const strong = species.filter((s) => staged(calcStat(s.atk, 15, 255, 100), 0) > 255);
console.log(`\nAttack > 255 at stage 0 (L100, max DVs/stat exp): ${strong.length} species, e.g. ${strong.slice(0, 6).map((s) => s.name).join(", ")}`);
