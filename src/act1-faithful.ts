// Act 1 – the faithful port. `npm run act1` is EXPECTED to fail verification.
//
// Ported from pret/pokered engine/battle/core.asm: GetDamageVarsForPlayerAttack
// (.scaleStats) and CalculateDamage. The Game Boy's Divide routine takes a
// ONE-BYTE divisor, so when either stat needs a second byte (> 255) the game
// divides BOTH stats by 4 and keeps only the low byte of each. Reflect doubles
// the defensive stat first, with no cap at 999. The disassemblers' own comment:
//   "defensive stat can actually end up as 0, leading to a division by 0 freeze"
//
// Stats come from two sources, as in the ROM:
//   in-battle  (stage modifiers applied, clamped 1..999)
//   unmodified (what a critical hit re-reads; always >= 5)

//@ contract Register b after .scaleStats: the attacker's stat as one byte. The ROM bumps a 0 up to 1 (`inc l`).
//@ requires 0 <= attack && attack <= 65535 && 0 <= defense && defense <= 65535
//@ ensures 1 <= \result && \result <= 255
export function scaledAttack(attack: number, defense: number): number {
  if (attack > 255 || defense > 255) {
    const a = Math.floor(attack / 4) % 256;
    if (a === 0) return 1;
    return a;
  }
  if (attack === 0) return 1;
  return attack;
}

//@ contract Register c after .scaleStats: the defender's stat as one byte. Note the missing bump-to-1.
//@ requires 0 <= attack && attack <= 65535 && 1 <= defense && defense <= 65535
//@ ensures 0 <= \result && \result <= 255
export function scaledDefense(attack: number, defense: number): number {
  if (attack > 255 || defense > 255) {
    return Math.floor(defense / 4) % 256;
  }
  return defense;
}

//@ contract CalculateDamage before modifiers: floor(floor((floor(2L/5)+2) * power * atk / def) / 50).
//@ requires 1 <= level && level <= 200 && 1 <= power && power <= 255
//@ requires 1 <= atk && atk <= 255 && 1 <= def && def <= 255
//@ ensures 0 <= \result
export function baseDamage(level: number, power: number, atk: number, def: number): number {
  const l = Math.floor((2 * level) / 5) + 2;
  return Math.floor(Math.floor((l * power * atk) / def) / 50);
}

//@ contract A physical hit from the player's mon. A crit re-reads unmodified stats (discarding Reflect) and doubles the level.
//@ requires 1 <= level && level <= 100 && 1 <= power && power <= 255
//@ requires 1 <= attack && attack <= 999 && 1 <= defense && defense <= 999
//@ requires 5 <= unmodAttack && unmodAttack <= 999 && 5 <= unmodDefense && unmodDefense <= 999
export function physicalDamage(
  level: number, power: number,
  attack: number, defense: number, unmodAttack: number, unmodDefense: number,
  reflect: boolean, crit: boolean,
): number {
  let atk = attack;
  let def = defense;
  let lvl = level;
  if (reflect) def = def * 2; // sla c / rl b
  if (crit) {
    atk = unmodAttack;
    def = unmodDefense;
    lvl = level * 2; // sla e
  }
  const a = scaledAttack(atk, def);
  const d = scaledDefense(atk, def);
  return baseDamage(lvl, power, a, d); // Dafny: precondition `1 <= def` could not be proved
}
