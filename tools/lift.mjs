// Lift SM83 (Game Boy CPU) machine code from the Pokémon Red ROM into
// LemmaScript-verifiable TypeScript, so the proofs in Act 4 are about the
// cartridge's own bytes rather than a hand port.
//
//   node tools/lift.mjs path/to/pokered.gbc     (or POKERED_ROM=...)
//
// Writes rom/act4-rom.ts by splicing lifted code into src/act4-rom.template.ts.
// rom/ is gitignored: nothing derived from the ROM is committed.
//
// Trust base, deliberately small and readable:
//   1. the SHA-1 check below (this is the pret-verified US Red ROM)
//   2. the OPS table: one line of semantics per opcode, checked against an
//      emulator by tools/witness.py
//   3. CALLS: summaries of the two subroutines we do not lift
// Poka-yoke: unknown opcodes, backward jumps, jumps out of range, and reads of
// anything a summarized call clobbered all abort the lift.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";

const ROM_SHA1 = "ea9bcae617fdf159b045185467ae58b2e4a48b9a"; // pret/pokered roms.sha1, pokered.gbc

// Routines to lift: [name, bank, first byte, last byte (the final ret)].
const ROUTINES = [
  ["GetDamageVarsForPlayerAttack", 0x0f, 0x5dcf, 0x5e74],
  ["GetDamageVarsForEnemyAttack", 0x0f, 0x5e75, 0x5f1b],
];

// Subroutines we summarize instead of lifting. Each summary is TRUSTED.
// `clobbers` must be dead after the call; the lifter checks that.
const CALLS = {
  0x3a87: { // AddNTimes (home bank): `and a / ret z / .loop add hl,bc / dec a / jr nz`
    name: "AddNTimes",
    emit: (t) => [
      `${t} = { ...${t}, h: Math.floor(((${t}.h * 256 + ${t}.l + (${t}.b * 256 + ${t}.c) * ${t}.a) % 65536) / 256), l: (${t}.h * 256 + ${t}.l + (${t}.b * 256 + ${t}.c) * ${t}.a) % 256, a: 0, zf: true };`,
    ],
    clobbers: ["cf"],
  },
  0x5f1c: { // GetEnemyMonStat (bank 0F): CalcStat into hProduct+2..3; saves bc, de.
    name: "GetEnemyMonStat", // emitted in emitRoutine: calls the extern enemyMonStat
    clobbers: ["a", "h", "l", "zf", "cf"],
  },
};

// ---------------------------------------------------------------------------
// Opcode table. Each entry: [mnemonic, length, emit(t, imm) -> TS lines, reads, writes].
// t is the state variable; imm is the immediate (byte or little-endian word).
// Flags: only Z and C are modeled. The lifter rejects any opcode that reads H/N.
const R = (r) => (t) => `${t}.${r}`;
const set = (t, fields) => `${t} = { ...${t}, ${fields} };`;
const rd = (t, addr) => `rd(${t}.mem, ${typeof addr === "number" ? "0x" + addr.toString(16) : addr})`;
const HL = (t) => `(${t}.h * 256 + ${t}.l)`;
const incHL = (t) => `h: Math.floor((${HL(t)} + 1) % 65536 / 256), l: (${HL(t)} + 1) % 256`;

const regs8 = { 0: "b", 1: "c", 2: "d", 3: "e", 4: "h", 5: "l", 7: "a" };
const OPS = {
  0xaf: ["xor a", 1, (t) => [set(t, "a: 0, zf: true, cf: false")], [], ["a", "zf", "cf"]],
  0xa7: ["and a", 1, (t) => [set(t, `zf: ${t}.a === 0, cf: false`)], ["a"], ["zf", "cf"]],
  0xb0: ["or b", 1, (t) => [set(t, `a: or8(${t}.a, ${t}.b), zf: or8(${t}.a, ${t}.b) === 0, cf: false`)], ["a", "b"], ["a", "zf", "cf"]],
  0xb4: ["or h", 1, (t) => [set(t, `a: or8(${t}.a, ${t}.h), zf: or8(${t}.a, ${t}.h) === 0, cf: false`)], ["a", "h"], ["a", "zf", "cf"]],
  0x2c: ["inc l", 1, (t) => [set(t, `l: (${t}.l + 1) % 256, zf: (${t}.l + 1) % 256 === 0`)], ["l"], ["l", "zf"]],
  0x22: ["ld [hli], a", 1, (t) => [set(t, `mem: ${t}.mem.with(${HL(t)}, ${t}.a), ${incHL(t)}`)], ["a", "h", "l"], ["h", "l"]],
  0x77: ["ld [hl], a", 1, (t) => [set(t, `mem: ${t}.mem.with(${HL(t)}, ${t}.a)`)], ["a", "h", "l"], []],
  0x2a: ["ld a, [hli]", 1, (t) => [set(t, `a: ${rd(t, HL(t))}, ${incHL(t)}`)], ["h", "l"], ["a", "h", "l"]],
  0x7e: ["ld a, [hl]", 1, (t) => [set(t, `a: ${rd(t, HL(t))}`)], ["h", "l"], ["a"]],
  0x4e: ["ld c, [hl]", 1, (t) => [set(t, `c: ${rd(t, HL(t))}`)], ["h", "l"], ["c"]],
  0x6e: ["ld l, [hl]", 1, (t) => [set(t, `l: ${rd(t, HL(t))}`)], ["h", "l"], ["l"]],
  0x21: ["ld hl, nn", 3, (t, n) => [set(t, `h: ${n >> 8}, l: ${n & 0xff}`)], [], ["h", "l"]],
  0x01: ["ld bc, nn", 3, (t, n) => [set(t, `b: ${n >> 8}, c: ${n & 0xff}`)], [], ["b", "c"]],
  0x3e: ["ld a, n", 2, (t, n) => [set(t, `a: ${n}`)], [], ["a"]],
  0x0e: ["ld c, n", 2, (t, n) => [set(t, `c: ${n}`)], [], ["c"]],
  0xfa: ["ld a, [nn]", 3, (t, n) => [set(t, `a: ${rd(t, n)}`)], [], ["a"]],
  0xf0: ["ldh a, [n]", 2, (t, n) => [set(t, `a: ${rd(t, 0xff00 + n)}`)], [], ["a"]],
  0xfe: ["cp n", 2, (t, n) => [set(t, `zf: ${t}.a === ${n}, cf: ${t}.a < ${n}`)], ["a"], ["zf", "cf"]],
  0xc5: ["push bc", 1, (t) => [set(t, `stack: [...${t}.stack, ${t}.b * 256 + ${t}.c]`)], ["b", "c"], []],
  0xc1: ["pop bc", 1, (t) => [
    `if (${t}.stack.length === 0) return ${t}; // unreachable for balanced push/pop; keeps pop total`,
    set(t, `b: Math.floor(${t}.stack[${t}.stack.length - 1] / 256), c: ${t}.stack[${t}.stack.length - 1] % 256, stack: ${t}.stack.slice(0, ${t}.stack.length - 1)`),
  ], [], ["b", "c"]],
};
// ld r, r' (0x40–0x7f minus [hl] forms and halt), only the ones the routines use
for (const [op, dst, src] of [[0x57, "d", "a"], [0x47, "b", "a"], [0x4f, "c", "a"], [0x67, "h", "a"], [0x7d, "a", "l"], [0x45, "b", "l"], [0x5f, "e", "a"]])
  OPS[op] = [`ld ${dst}, ${src}`, 1, (t) => [set(t, `${dst}: ${t}.${src}`)], [src], [dst]];

// CB-prefixed: shifts and bit tests
const CB = {
  0x57: ["bit 2, a", (t) => [set(t, `zf: Math.floor(${t}.a / 4) % 2 === 0`)], ["a"], ["zf"]],
  0x4f: ["bit 1, a", (t) => [set(t, `zf: Math.floor(${t}.a / 2) % 2 === 0`)], ["a"], ["zf"]],
};
for (const [code, r] of [[0x21, "c"], [0x23, "e"]]) // sla r
  CB[code] = [`sla ${r}`, (t) => [set(t, `${r}: (${t}.${r} * 2) % 256, cf: ${t}.${r} >= 128, zf: (${t}.${r} * 2) % 256 === 0`)], [r], [r, "cf", "zf"]];
for (const [code, r] of [[0x10, "b"]]) // rl r
  CB[code] = [`rl ${r}`, (t) => [set(t, `${r}: (${t}.${r} * 2 + (${t}.cf ? 1 : 0)) % 256, cf: ${t}.${r} >= 128, zf: (${t}.${r} * 2 + (${t}.cf ? 1 : 0)) % 256 === 0`)], [r, "cf"], [r, "cf", "zf"]];
for (const [code, r] of [[0x38, "b"], [0x3c, "h"]]) // srl r
  CB[code] = [`srl ${r}`, (t) => [set(t, `${r}: Math.floor(${t}.${r} / 2), cf: ${t}.${r} % 2 === 1, zf: Math.floor(${t}.${r} / 2) === 0`)], [r], [r, "cf", "zf"]];
for (const [code, r] of [[0x19, "c"], [0x1d, "l"]]) // rr r
  CB[code] = [`rr ${r}`, (t) => [set(t, `${r}: Math.floor(${t}.${r} / 2) + (${t}.cf ? 128 : 0), cf: ${t}.${r} % 2 === 1, zf: Math.floor(${t}.${r} / 2) + (${t}.cf ? 128 : 0) === 0`)], [r, "cf"], [r, "cf", "zf"]];

// Control flow: jr cc, e / ret cc / call nn
const JR = { 0x18: null, 0x20: "!t.zf", 0x28: "t.zf", 0x30: "!t.cf", 0x38: "t.cf" };
const RET = { 0xc9: null, 0xc8: "t.zf" };

// ---------------------------------------------------------------------------
function decode(rom, bank, start, end) {
  const off = (addr) => bank * 0x4000 + (addr - 0x4000);
  const ins = [];
  for (let pc = start; pc <= end;) {
    const op = rom[off(pc)];
    const imm8 = rom[off(pc + 1)], imm16 = rom[off(pc + 1)] | (rom[off(pc + 2)] << 8);
    let i;
    if (op === 0xcb) {
      const cb = CB[imm8];
      if (!cb) throw new Error(`unknown opcode CB ${imm8.toString(16)} at ${hex(pc)}`);
      i = { pc, len: 2, text: cb[0], emit: cb[1], reads: cb[2], writes: cb[3] };
    } else if (op in JR) {
      const target = pc + 2 + ((imm8 << 24) >> 24);
      if (target <= pc) throw new Error(`backward jump at ${hex(pc)}: loops need invariants, not this lifter`);
      if (target > end) throw new Error(`jump out of routine at ${hex(pc)}`);
      i = { pc, len: 2, text: `jr ${{ "t.zf": "z, ", "!t.zf": "nz, ", "t.cf": "c, ", "!t.cf": "nc, " }[JR[op]] ?? ""}${hex(target)}`, kind: "jr", cond: JR[op], target, reads: JR[op] ? [JR[op].replace("!t.", "").replace("t.", "")] : [], writes: [] };
    } else if (op in RET) {
      i = { pc, len: 1, text: RET[op] ? "ret z" : "ret", kind: "ret", cond: RET[op], reads: RET[op] ? ["zf"] : [], writes: [] };
    } else if (op === 0xcd) {
      if (!CALLS[imm16]) throw new Error(`call to unsummarized ${hex(imm16)} at ${hex(pc)}`);
      i = { pc, len: 3, text: `call ${CALLS[imm16].name}`, kind: "call", target: imm16, reads: [], writes: CALLS[imm16].clobbers };
    } else if (OPS[op]) {
      const [text, len, emit, reads, writes] = OPS[op];
      i = { pc, len, text: text.replace("nn", hex(imm16)).replace(/\bn\b/, `$${imm8.toString(16).padStart(2, "0")}`), emit: (t) => emit(t, len === 3 ? imm16 : imm8), reads, writes };
    } else throw new Error(`unknown opcode ${op.toString(16)} at ${hex(pc)}`);
    i.bytes = [...rom.subarray(off(pc), off(pc) + i.len)];
    ins.push(i);
    pc += i.len;
  }
  return ins;
}

// Every register a summarized call clobbers must be written before it is read,
// on every path. Forward-only control flow makes this a simple walk.
function checkClobbers(ins) {
  const at = new Map(ins.map((i, k) => [i.pc, k]));
  const walk = (k, dead) => {
    for (; k < ins.length && dead.size; k++) {
      const i = ins[k];
      for (const r of i.reads) if (dead.has(r)) throw new Error(`${r} read at ${hex(i.pc)} after a call clobbered it`);
      if (i.kind !== "call") for (const w of i.writes) dead.delete(w);
      if (i.kind === "jr") { walk(at.get(i.target), new Set(dead)); if (!i.cond) return; }
      if (i.kind === "ret") { if (!i.cond) return; }
    }
  };
  ins.forEach((i, k) => { if (i.kind === "call") walk(k + 1, new Set(CALLS[i.target].clobbers)); });
}

// Emit one function per basic block; a block ends at a jump, ret, or jump target.
// Control flow is a DAG (forward jumps only), so there is no recursion.
function emitRoutine(name, ins) {
  const targets = new Set(ins.filter((i) => i.kind === "jr").map((i) => i.target));
  const leaders = new Set([ins[0].pc, ...targets]);
  ins.forEach((i, k) => { if ((i.kind === "jr" || i.kind === "ret") && ins[k + 1]) leaders.add(ins[k + 1].pc); });
  const blockName = (pc) => (pc === ins[0].pc ? name : `${name}_${hex(pc).slice(3)}`);
  const out = [];
  let lines = null;
  const close = (fallthrough) => { if (fallthrough !== undefined) lines.push(`  return ${blockName(fallthrough)}(${cur});`); lines.push("}"); out.push(lines.join("\n")); lines = null; };
  let calls = 0, cur = "s", n = 0;
  // SSA: each instruction binds a fresh const (t1, t2, ...). No reassignment
  // means LemmaScript emits each block as a transparent Dafny function, which
  // the theorems can unfold, rather than an opaque method.
  const ssa = (ls) => ls.map((l) => {
    if (!l.startsWith(`${cur} = `)) return l;
    const next = `t${++n}`;
    const out = `const ${next} = ` + l.slice(cur.length + 3);
    cur = next;
    return out;
  });
  for (const [k, i] of ins.entries()) {
    if (leaders.has(i.pc)) {
      if (lines) close(i.pc);
      cur = "s";
      lines = [...WF, `export function ${blockName(i.pc)}(s: State): State {`];
    }
    const listing = `  // ${hex(i.pc)}  ${i.bytes.map((b) => b.toString(16).padStart(2, "0")).join(" ").padEnd(8)}  ${i.text}`;
    lines.push(listing);
    const t = cur;
    if (i.kind === "jr") {
      lines.push(i.cond ? `  if (${i.cond.replace("t.", t + ".")}) return ${blockName(i.target)}(${t});` : `  return ${blockName(i.target)}(${t});`);
      if (!i.cond) { close(); continue; }
    } else if (i.kind === "ret") {
      lines.push(i.cond ? `  if (${i.cond.replace("t.", t + ".")}) return ${t};` : `  return ${t};`);
      if (!i.cond) { close(); continue; }
    } else if (i.kind === "call") {
      if (CALLS[i.target].name === "GetEnemyMonStat") {
        const v = `stat${calls++}`;
        lines.push(`  const ${v} = enemyMonStat(${t}.c, ${t}.mem); // trusted summary: CalcStat, 5..999`);
        lines.push(...ssa([set(t, `mem: ${t}.mem.with(0xff97, Math.floor(${v} / 256)).with(0xff98, ${v} % 256)`)]).map((l) => "  " + l));
      } else lines.push(...ssa(CALLS[i.target].emit(t)).map((l) => "  " + l));
    } else lines.push(...ssa(i.emit(t)).map((l) => "  " + l));
    if (k === ins.length - 1) close();
  }
  // Blocks are defined callee-first so readers (and Dafny) see definitions before use.
  return out.reverse().join("\n\n");
}

// Well-formedness: every register a byte, every memory cell a byte, stack words 16-bit.
// Each block requires it; Dafny checks every instruction preserves it.
const WF = [
  "//@ requires s.mem.length === 65536 && forall(i: nat, i < s.mem.length ==> 0 <= s.mem[i] && s.mem[i] <= 255)",
  "//@ requires " + "abcdehl".split("").map((r) => `0 <= s.${r} && s.${r} <= 255`).join(" && "),
  "//@ requires forall(i: nat, i < s.stack.length ==> 0 <= s.stack[i] && s.stack[i] <= 65535)",
];

const hex = (n) => "$" + n.toString(16).padStart(4, "0");

// ---------------------------------------------------------------------------
const romPath = process.argv[2] ?? process.env.POKERED_ROM;
if (!romPath) { console.error("usage: node tools/lift.mjs path/to/pokered.gbc"); process.exit(2); }
const rom = readFileSync(romPath);
const sha = createHash("sha1").update(rom).digest("hex");
if (sha !== ROM_SHA1) { console.error(`ROM SHA-1 ${sha} != pokered.gbc ${ROM_SHA1}; refusing to lift`); process.exit(1); }

const sections = [];
const listing = {};
for (const [name, bank, start, end] of ROUTINES) {
  const ins = decode(rom, bank, start, end);
  checkClobbers(ins);
  sections.push(`// ---- ${name}: ROM bank $${bank.toString(16).padStart(2, "0")}, ${hex(start)}–${hex(end)}, ${ins.length} instructions\n\n${emitRoutine(name, ins)}`);
  listing[name] = ins.map((i) => ({ pc: i.pc, bytes: i.bytes, text: i.text }));
}

const template = readFileSync(new URL("../src/act4-rom.template.ts", import.meta.url), "utf8");
const marker = "// @@LIFTED@@";
if (!template.includes(marker)) throw new Error("template lacks " + marker);
mkdirSync(new URL("../rom/", import.meta.url), { recursive: true });
writeFileSync(new URL("../rom/act4-rom.ts", import.meta.url),
  template.replace(marker, `// Lifted by tools/lift.mjs from ROM SHA-1 ${sha}. Do not edit; do not commit.\n\n${sections.join("\n\n")}`));
writeFileSync(new URL("../rom/listing.json", import.meta.url), JSON.stringify(listing, null, 1));
console.log("wrote rom/act4-rom.ts and rom/listing.json:", Object.entries(listing).map(([k, v]) => `${k} ${v.length} instrs`).join(", "));
