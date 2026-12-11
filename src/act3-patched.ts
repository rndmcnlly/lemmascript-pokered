// Act 3 – a patch, proved safe, and proved to change nothing else.
//
// The patch mirrors what the ROM already does for the attacker's stat:
// if the scaled stat is 0, bump it up to 1. Two obligations:
//   safety      – the divisor is never 0, for every reachable input
//   refinement  – whenever the original ROM would NOT have frozen, the patched
//                 divisor is identical (so no speedrun route or damage roll changes)

//@ contract Register b after .scaleStats: the attacker's stat as one byte, bumped from 0 to 1.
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

//@ contract Register c after .scaleStats in the unpatched ROM (may be 0).
//@ requires 0 <= attack && attack <= 65535 && 1 <= defense && defense <= 65535
//@ ensures 0 <= \result && \result <= 255
export function scaledDefense(attack: number, defense: number): number {
  if (attack > 255 || defense > 255) {
    return Math.floor(defense / 4) % 256;
  }
  return defense;
}

//@ contract The divisor the unpatched ROM hands to CalculateDamage.
//@ requires 1 <= attack && attack <= 999 && 1 <= defense && defense <= 999
//@ requires 5 <= unmodAttack && unmodAttack <= 999 && 5 <= unmodDefense && unmodDefense <= 999
//@ ensures 0 <= \result && \result <= 255
//@ pure
export function romDivisor(
  attack: number, defense: number, unmodAttack: number, unmodDefense: number,
  reflect: boolean, crit: boolean,
): number {
  if (crit) return scaledDefense(unmodAttack, unmodDefense);
  if (reflect) return scaledDefense(attack, defense * 2);
  return scaledDefense(attack, defense);
}

//@ contract The patched divisor is never 0, and equals the ROM's divisor whenever the ROM's was nonzero.
//@ requires 1 <= attack && attack <= 999 && 1 <= defense && defense <= 999
//@ requires 5 <= unmodAttack && unmodAttack <= 999 && 5 <= unmodDefense && unmodDefense <= 999
//@ ensures 1 <= \result && \result <= 255
//@ ensures romDivisor(attack, defense, unmodAttack, unmodDefense, reflect, crit) !== 0 ==> \result === romDivisor(attack, defense, unmodAttack, unmodDefense, reflect, crit)
export function patchedDivisor(
  attack: number, defense: number, unmodAttack: number, unmodDefense: number,
  reflect: boolean, crit: boolean,
): number {
  const d = romDivisor(attack, defense, unmodAttack, unmodDefense, reflect, crit);
  if (d === 0) return 1; // the missing `inc c`
  return d;
}

//@ requires 1 <= level && level <= 200 && 1 <= power && power <= 255
//@ requires 1 <= atk && atk <= 255 && 1 <= def && def <= 255
//@ ensures 0 <= \result
export function baseDamage(level: number, power: number, atk: number, def: number): number {
  const l = Math.floor((2 * level) / 5) + 2;
  return Math.floor(Math.floor((l * power * atk) / def) / 50);
}

//@ contract Act 1's physicalDamage with the patched divisor: now verifies for every reachable input.
//@ requires 1 <= level && level <= 100 && 1 <= power && power <= 255
//@ requires 1 <= attack && attack <= 999 && 1 <= defense && defense <= 999
//@ requires 5 <= unmodAttack && unmodAttack <= 999 && 5 <= unmodDefense && unmodDefense <= 999
//@ ensures 0 <= \result
export function physicalDamage(
  level: number, power: number,
  attack: number, defense: number, unmodAttack: number, unmodDefense: number,
  reflect: boolean, crit: boolean,
): number {
  const atk = crit ? unmodAttack : attack;
  const def = crit ? unmodDefense : reflect ? defense * 2 : defense;
  const lvl = crit ? level * 2 : level;
  // Calling scaledAttack (rather than inlining its arithmetic here) lets Dafny
  // reason from its contract alone; the inlined version times out in Z3.
  const a = scaledAttack(atk, def);
  const d = patchedDivisor(attack, defense, unmodAttack, unmodDefense, reflect, crit);
  return baseDamage(lvl, power, a, d);
}

// Contrast: TryRunningFromBattle, a few hundred lines earlier in the same file,
// does the same "divide by 4, keep the low byte" trick on the enemy's Speed, and
// DOES guard it (`and a / jr z, .canEscape`). Delete the guard line below and
// `npm run check` fails on the division. Same idiom, guarded once, not twice.

//@ contract Wild-battle escape: always if faster; otherwise compare a random byte against playerSpeed*32 / ((enemySpeed/4) mod 256) plus 30 per extra attempt.
//@ requires 1 <= playerSpeed && playerSpeed <= 999 && 1 <= enemySpeed && enemySpeed <= 999
//@ requires 1 <= attempts && attempts <= 255 && 0 <= r && r <= 255
//@ ensures playerSpeed >= enemySpeed ==> \result
export function canEscape(playerSpeed: number, enemySpeed: number, attempts: number, r: number): boolean {
  if (playerSpeed >= enemySpeed) return true;
  const div = Math.floor(enemySpeed / 4) % 256;
  if (div === 0) return true; // the guard the damage code lacks
  const q = Math.floor((playerSpeed * 32) / div);
  if (q > 255) return true;
  const total = q + 30 * (attempts - 1);
  if (total > 255) return true; // `add b / jr c` – carry out of the byte
  return r <= total;
}

// Bonus: the famous 1/256 miss. MoveHitTest does `call BattleRandom / cp b /
// jr nc, .moveMissed`, with accuracy stored as a byte where "100%" is 255.

//@ contract A move hits when the random byte is strictly below the accuracy byte, so a roll of 255 misses even a "100%" move.
//@ requires 0 <= accuracy && accuracy <= 255 && 0 <= r && r <= 255
//@ ensures r === 255 ==> !\result
export function moveHits(accuracy: number, r: number): boolean {
  return r < accuracy;
}
