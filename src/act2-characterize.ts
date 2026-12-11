// Act 2 – characterize the bug exactly, as a theorem Dafny proves.
//
// Ported from pret/pokered engine/battle/core.asm, GetDamageVarsForPlayerAttack.
// Two stat sources, as in the ROM:
//   in-battle stats  (wBattleMonAttack, wEnemyMonDefense): stage modifiers applied,
//                    clamped to 1..999 (core.asm "if the stat is 0, bump it up to 1")
//   unmodified stats (wPartyMon1Attack, GetEnemyMonStat): what a critical hit reads,
//                    always >= 5 because the Gen 1 stat formula ends in "+ 5"
//
// First hypothesis, from folklore ("Reflect at 512+ Defense freezes the game"):
//   ensures \result === (reflect && !crit && (defense === 512 || defense === 513))
// Dafny could not prove it; `npm run enumerate` showed it is actually false.

//@ contract Register c after .scaleStats: the defender's stat as the one byte the divider sees.
//@ requires 0 <= attack && attack <= 65535 && 1 <= defense && defense <= 65535
//@ ensures 0 <= \result && \result <= 255
export function scaledDefense(attack: number, defense: number): number {
  if (attack > 255 || defense > 255) {
    return Math.floor(defense / 4) % 256;
  }
  return defense;
}

//@ contract The divisor fed to CalculateDamage is 0 (the game hangs) exactly when a non-critical hit meets either a 512–513 stat behind Reflect, or a stat of 1–3 (1 behind Reflect) against an attacking stat above 255.
//@ requires 1 <= attack && attack <= 999 && 1 <= defense && defense <= 999
//@ requires 5 <= unmodAttack && unmodAttack <= 999 && 5 <= unmodDefense && unmodDefense <= 999
//@ ensures \result === (!crit && ((reflect && (defense === 512 || defense === 513)) || (attack > 255 && (reflect ? defense === 1 : defense <= 3))))
export function freezes(
  attack: number, defense: number, unmodAttack: number, unmodDefense: number,
  reflect: boolean, crit: boolean,
): boolean {
  let atk = attack;
  let def = defense;
  if (reflect) def = def * 2; // sla c / rl b – no cap at 999
  if (crit) {
    // .physicalAttackCritCheck: re-read both stats, discarding Reflect and stages
    atk = unmodAttack;
    def = unmodDefense;
  }
  return scaledDefense(atk, def) === 0;
}
