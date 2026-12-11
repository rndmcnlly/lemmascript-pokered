// Brute-force model checking for Act 2: try every reachable (in-battle) stat pair
// and report which inputs make the ROM's divisor 0. No prover involved.
// A failed Dafny proof means "false OR too hard for the solver"; this settles which.
// Critical hits are omitted: they re-read unmodified stats (>= 5), which never scale to 0.
// Run: npm run enumerate
const scaledDefense = (a, d) => (a > 255 || d > 255 ? Math.floor(d / 4) % 256 : d);

const hits = {};
for (let attack = 1; attack <= 999; attack++)
  for (let defense = 1; defense <= 999; defense++)
    for (const reflect of [false, true]) {
      const def = reflect ? defense * 2 : defense;
      if (scaledDefense(attack, def) !== 0) continue;
      const key = `reflect=${reflect} defense=${defense} attack${attack > 255 ? ">255" : "<=255"}`;
      hits[key] = (hits[key] ?? 0) + 1;
    }

console.table(Object.entries(hits).map(([k, n]) => ({ case: k, attackValues: n })));
