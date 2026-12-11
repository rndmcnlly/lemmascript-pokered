// Act 4 – theorems about the cartridge's own machine code.
//
// This is a TEMPLATE. `npm run lift -- path/to/pokered.gbc` splices the lifted
// SM83 code in at the marker below and writes rom/act4-rom.ts (gitignored),
// which `npm run act4` verifies. The theorems at the bottom restate Act 2's
// characterization, but now over RAM bytes and the real instruction stream:
// if they verify, the hand port in Acts 1–3 told the truth about the game.
//@ backend dafny

// Machine state: the registers this code touches, Z and C flags, a stack of
// pushed 16-bit words, and all 64 KiB of the address space as bytes.
export interface State {
  a: number; b: number; c: number; d: number; e: number; h: number; l: number;
  zf: boolean; cf: boolean;
  stack: number[];
  mem: number[];
}

//@ requires 0 <= addr && addr < mem.length
export function rd(mem: number[], addr: number): number {
  return mem[addr];
}

// Trusted fact about bitwise OR on bytes (LemmaScript has no `|` in its model).
// tools/witness.py checks every lifted `or` against the real CPU.
//@ extern
//@ requires 0 <= x && x <= 255 && 0 <= y && y <= 255
//@ ensures 0 <= \result && \result <= 255
//@ ensures \result === 0 <==> (x === 0 && y === 0)
export function or8(x: number, y: number): number {
  return x | y;
}

// Trusted summary of GetEnemyMonStat: CalcStat for stat `which`, from species,
// level, DVs and stat exp in memory. The Gen 1 formula ends in "+ 5" and caps at 999.
//@ extern
//@ ensures 5 <= \result && \result <= 999
export function enemyMonStat(which: number, mem: number[]): number {
  throw new Error("summarized: run the ROM (tools/witness.py) for real values");
}

// @@LIFTED@@

// ---- Theorems --------------------------------------------------------------
// Each restates Act 2's characterization of "divisor is 0" in terms of RAM.
// Addresses are pokered's wram symbols (comments); the ROM fixes their values.

//@ pure
export function word(mem: number[], addr: number): number {
  //@ requires 0 <= addr && addr + 1 < mem.length
  return mem[addr] * 256 + mem[addr + 1];
}

// Act 2's characterization, copied verbatim (src/act2-characterize.ts, `freezes`).
//@ pure
export function act2Freezes(defense: number, attack: number, screen: boolean, crit: boolean): boolean {
  return !crit && ((screen && (defense === 512 || defense === 513)) || (attack > 255 && (screen ? defense === 1 : defense <= 3)));
}

//@ contract Player's physical move: the ROM's divisor is 0 exactly when Act 2 says.
//@ requires s.mem.length === 65536 && forall(i: nat, i < s.mem.length ==> 0 <= s.mem[i] && s.mem[i] <= 255)
//@ requires 0 <= s.a && s.a <= 255 && 0 <= s.b && s.b <= 255 && 0 <= s.c && s.c <= 255 && 0 <= s.d && s.d <= 255 && 0 <= s.e && s.e <= 255 && 0 <= s.h && s.h <= 255 && 0 <= s.l && s.l <= 255
//@ requires forall(i: nat, i < s.stack.length ==> 0 <= s.stack[i] && s.stack[i] <= 65535)
//@ requires s.mem[0xcfd4] !== 0 && s.mem[0xcfd5] < 0x14
//@ requires 1 <= word(s.mem, 0xcff8) && word(s.mem, 0xcff8) <= 999 && 1 <= word(s.mem, 0xd025) && word(s.mem, 0xd025) <= 999
//@ ensures \result === act2Freezes(word(s.mem, 0xcff8), word(s.mem, 0xd025), Math.floor(s.mem[0xd069] / 4) % 2 === 1, s.mem[0xd05e] !== 0)
export function playerPhysicalFreezes(s: State): boolean {
  // wPlayerMovePower $cfd4, wPlayerMoveType $cfd5, wEnemyMonDefense $cff8, wBattleMonAttack $d025, wEnemyBattleStatus3 $d069 bit 2 = Reflect
  return GetDamageVarsForPlayerAttack(s).c === 0;
}

//@ contract Player's special move: same law, with Special and Light Screen (Exercise 1, answered by the ROM).
//@ requires s.mem.length === 65536 && forall(i: nat, i < s.mem.length ==> 0 <= s.mem[i] && s.mem[i] <= 255)
//@ requires 0 <= s.a && s.a <= 255 && 0 <= s.b && s.b <= 255 && 0 <= s.c && s.c <= 255 && 0 <= s.d && s.d <= 255 && 0 <= s.e && s.e <= 255 && 0 <= s.h && s.h <= 255 && 0 <= s.l && s.l <= 255
//@ requires forall(i: nat, i < s.stack.length ==> 0 <= s.stack[i] && s.stack[i] <= 65535)
//@ requires s.mem[0xcfd4] !== 0 && s.mem[0xcfd5] >= 0x14
//@ requires 1 <= word(s.mem, 0xcffc) && word(s.mem, 0xcffc) <= 999 && 1 <= word(s.mem, 0xd02b) && word(s.mem, 0xd02b) <= 999
//@ ensures \result === act2Freezes(word(s.mem, 0xcffc), word(s.mem, 0xd02b), Math.floor(s.mem[0xd069] / 2) % 2 === 1, s.mem[0xd05e] !== 0)
export function playerSpecialFreezes(s: State): boolean {
  // wEnemyMonSpecial $cffc, wBattleMonSpecial $d02b, wEnemyBattleStatus3 bit 1 = Light Screen
  return GetDamageVarsForPlayerAttack(s).c === 0;
}

//@ contract Enemy's physical move, non-critical: Act 2's law over the ROM bytes. (Split from the crit case: proved together, Z3 timed out at 900 s.)
//@ requires s.mem.length === 65536 && forall(i: nat, i < s.mem.length ==> 0 <= s.mem[i] && s.mem[i] <= 255)
//@ requires 0 <= s.a && s.a <= 255 && 0 <= s.b && s.b <= 255 && 0 <= s.c && s.c <= 255 && 0 <= s.d && s.d <= 255 && 0 <= s.e && s.e <= 255 && 0 <= s.h && s.h <= 255 && 0 <= s.l && s.l <= 255
//@ requires forall(i: nat, i < s.stack.length ==> 0 <= s.stack[i] && s.stack[i] <= 65535)
//@ requires s.mem[0xcfce] !== 0 && s.mem[0xcfcf] < 0x14
//@ requires 1 <= word(s.mem, 0xd027) && word(s.mem, 0xd027) <= 999 && 1 <= word(s.mem, 0xcff6) && word(s.mem, 0xcff6) <= 999
//@ requires s.mem[0xcc2f] <= 5 && 5 <= word(s.mem, 0xd191 + 44 * s.mem[0xcc2f]) && word(s.mem, 0xd191 + 44 * s.mem[0xcc2f]) <= 999
//@ requires s.mem[0xd05e] === 0
//@ ensures \result === act2Freezes(word(s.mem, 0xd027), word(s.mem, 0xcff6), Math.floor(s.mem[0xd064] / 4) % 2 === 1, false)
export function enemyPhysicalFreezesNoCrit(s: State): boolean {
  // wEnemyMovePower $cfce, wBattleMonDefense $d027, wEnemyMonAttack $cff6, wPlayerBattleStatus3 $d064 bit 2 = Reflect
  return GetDamageVarsForEnemyAttack(s).c === 0;
}

//@ contract Enemy's physical move, critical: never freezes, because the ROM re-reads the player's party Defense (>= 5) and discards Reflect (Exercise 2).
//@ requires s.mem.length === 65536 && forall(i: nat, i < s.mem.length ==> 0 <= s.mem[i] && s.mem[i] <= 255)
//@ requires 0 <= s.a && s.a <= 255 && 0 <= s.b && s.b <= 255 && 0 <= s.c && s.c <= 255 && 0 <= s.d && s.d <= 255 && 0 <= s.e && s.e <= 255 && 0 <= s.h && s.h <= 255 && 0 <= s.l && s.l <= 255
//@ requires forall(i: nat, i < s.stack.length ==> 0 <= s.stack[i] && s.stack[i] <= 65535)
//@ requires s.mem[0xcfce] !== 0 && s.mem[0xcfcf] < 0x14
//@ requires 1 <= word(s.mem, 0xd027) && word(s.mem, 0xd027) <= 999 && 1 <= word(s.mem, 0xcff6) && word(s.mem, 0xcff6) <= 999
//@ requires s.mem[0xcc2f] <= 5 && 5 <= word(s.mem, 0xd191 + 44 * s.mem[0xcc2f]) && word(s.mem, 0xd191 + 44 * s.mem[0xcc2f]) <= 999
//@ requires s.mem[0xd05e] !== 0
//@ ensures !\result
export function enemyPhysicalCritNeverFreezes(s: State): boolean {
  // wPartyMon1Defense $d191 (+44 per slot, wPlayerMonNumber $cc2f)
  return GetDamageVarsForEnemyAttack(s).c === 0;
}

//@ contract Enemy's special move against the player: same law with Light Screen.
//@ requires s.mem.length === 65536 && forall(i: nat, i < s.mem.length ==> 0 <= s.mem[i] && s.mem[i] <= 255)
//@ requires 0 <= s.a && s.a <= 255 && 0 <= s.b && s.b <= 255 && 0 <= s.c && s.c <= 255 && 0 <= s.d && s.d <= 255 && 0 <= s.e && s.e <= 255 && 0 <= s.h && s.h <= 255 && 0 <= s.l && s.l <= 255
//@ requires forall(i: nat, i < s.stack.length ==> 0 <= s.stack[i] && s.stack[i] <= 65535)
//@ requires s.mem[0xcfce] !== 0 && s.mem[0xcfcf] >= 0x14
//@ requires 1 <= word(s.mem, 0xd02b) && word(s.mem, 0xd02b) <= 999 && 1 <= word(s.mem, 0xcffc) && word(s.mem, 0xcffc) <= 999
//@ requires s.mem[0xcc2f] <= 5 && 5 <= word(s.mem, 0xd195 + 44 * s.mem[0xcc2f]) && word(s.mem, 0xd195 + 44 * s.mem[0xcc2f]) <= 999
//@ ensures \result === act2Freezes(word(s.mem, 0xd02b), word(s.mem, 0xcffc), Math.floor(s.mem[0xd064] / 2) % 2 === 1, s.mem[0xd05e] !== 0)
export function enemySpecialFreezes(s: State): boolean {
  // wBattleMonSpecial $d02b, wEnemyMonSpecial $cffc, wPartyMon1Special $d195
  return GetDamageVarsForEnemyAttack(s).c === 0;
}
