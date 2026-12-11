# /// script
# requires-python = ">=3.11"
# dependencies = ["pyboy>=2.4"]
# ///
"""Run the real Pokémon Red ROM in an emulator (PyBoy) as ground truth.

  uv run tools/witness.py path/to/pokered.gbc

1. Differential test: random battle states go through GetDamageVarsForPlayerAttack
   on the emulated CPU and through the lifted TypeScript (rom/act4-rom.ts, run by
   node). Registers b, c, e must agree. This checks the lifter's opcode table,
   which is the part of the proof we otherwise trust.
2. Freeze witness: feed CalculateDamage the divisor 0 that Reflect at Defense 512
   produces, and watch the CPU never return. Defense 511 returns at once.
"""

import hashlib, io, json, random, subprocess, sys, collections
from pyboy import PyBoy

ROM_SHA1 = "ea9bcae617fdf159b045185467ae58b2e4a48b9a"
BANK = 0x0F
GET_DAMAGE_VARS_PLAYER = 0x5DCF
GET_DAMAGE_VARS_PLAYER_RET = 0x5E74
CALCULATE_DAMAGE = 0x5F65
SENTINEL = 0x0100  # cartridge entry point; we return here and hook it

# pokered wram/hram symbols
W = dict(
    wPlayerMovePower=0xCFD4, wPlayerMoveType=0xCFD5, wPlayerMoveEffect=0xCFD3,
    wEnemyMonDefense=0xCFF8, wBattleMonAttack=0xD025, wEnemyBattleStatus3=0xD069,
    wCriticalHitOrOHKO=0xD05E, wBattleMonLevel=0xD022, hWhoseTurn=0xFFF3,
    hLoadedROMBank=0xFFB8, rIE=0xFFFF,
)

rom_path = sys.argv[1]
assert hashlib.sha1(open(rom_path, "rb").read()).hexdigest() == ROM_SHA1, "not pokered.gbc"

pb = PyBoy(rom_path, window="null", sound_emulated=False)
pb.tick(60)  # let the boot code set up hardware
pb.memory[0x2000] = BANK  # MBC: map bank 0F at 4000–7FFF
pb.memory[W["hLoadedROMBank"]] = BANK
pb.memory[W["rIE"]] = 0  # no interrupts: we own the CPU
snapshot = io.BytesIO()
pb.save_state(snapshot)  # every call starts from here, so a hung run cannot taint the next

hit = {}
def on_hook(tag):
    rf = pb.register_file
    hit.setdefault(tag, dict(b=rf.B, c=rf.C, d=rf.D, e=rf.E, pc=rf.PC))
pb.hook_register(BANK, GET_DAMAGE_VARS_PLAYER_RET, on_hook, "ret")
pb.hook_register(0, SENTINEL, on_hook, "returned")

def call(pc, regs=None, frames=1, case=None):
    """Jump to pc with a return address of SENTINEL; run `frames` frames."""
    hit.clear()
    snapshot.seek(0)
    pb.load_state(snapshot)
    if case is not None:
        setup(case)
    rf = pb.register_file
    rf.SP = 0xDFF0
    pb.memory[0xDFF0], pb.memory[0xDFF1] = SENTINEL & 0xFF, SENTINEL >> 8
    for k, v in (regs or {}).items():
        setattr(rf, k, v)
    rf.PC = pc
    pcs = collections.Counter()
    for _ in range(frames):
        pb.tick(1)
        if "returned" in hit:
            break
        pcs[(pb.memory[W["hLoadedROMBank"]], pb.register_file.PC)] += 1
    return pcs

def put_word(addr, v):
    pb.memory[addr], pb.memory[addr + 1] = v >> 8, v & 0xFF

def setup(case):
    pb.memory[W["wPlayerMovePower"]] = case["power"]
    pb.memory[W["wPlayerMoveType"]] = 0  # NORMAL: physical
    put_word(W["wEnemyMonDefense"], case["def"])
    put_word(W["wBattleMonAttack"], case["atk"])
    pb.memory[W["wEnemyBattleStatus3"]] = 0b100 if case["reflect"] else 0
    pb.memory[W["wCriticalHitOrOHKO"]] = 0
    pb.memory[W["wBattleMonLevel"]] = case["level"]
    pb.memory[W["hWhoseTurn"]] = 0
    pb.memory[W["wPlayerMoveEffect"]] = 0  # NO_ADDITIONAL_EFFECT

# ---- 1. Differential test ---------------------------------------------------
rng = random.Random(1996)
edges = [1, 2, 3, 4, 255, 256, 511, 512, 513, 514, 999]
cases = []
for _ in range(400):
    cases.append(dict(power=rng.randint(1, 255), level=rng.randint(1, 100),
                      atk=rng.choice(edges + [rng.randint(1, 999)]),
                      **{"def": rng.choice(edges + [rng.randint(1, 999)])},
                      reflect=rng.random() < 0.5))

emu = []
for case in cases:
    call(GET_DAMAGE_VARS_PLAYER, case=case)
    emu.append(hit["ret"])

# Plain ESM runner (node >= 23 strips TS types natively)
runner = """
import { readFileSync } from "node:fs";
import { GetDamageVarsForPlayerAttack } from "./act4-rom.ts";
const cases = JSON.parse(readFileSync(0, "utf8"));
const out = cases.map((k) => {
  const mem = new Array(65536).fill(0);
  const w = (a, v) => { mem[a] = v >> 8; mem[a + 1] = v & 255; };
  mem[0xcfd4] = k.power; mem[0xcfd5] = 0; w(0xcff8, k.def); w(0xd025, k.atk);
  mem[0xd069] = k.reflect ? 4 : 0; mem[0xd05e] = 0; mem[0xd022] = k.level;
  const s = { a: 0, b: 0, c: 0, d: 0, e: 0, h: 0, l: 0, zf: false, cf: false, stack: [], mem };
  const r = GetDamageVarsForPlayerAttack(s);
  return { b: r.b, c: r.c, d: r.d, e: r.e };
});
console.log(JSON.stringify(out));
"""
with open("rom/run-lifted.mjs", "w") as f:
    f.write(runner)
lifted = json.loads(subprocess.run(["node", "rom/run-lifted.mjs"], input=json.dumps(cases),
                                   capture_output=True, text=True, check=True).stdout)

bad = [(c, e, l) for c, e, l in zip(cases, emu, lifted) if any(e[r] != l[r] for r in "bcde")]
zeros = sum(1 for e in emu if e["c"] == 0)
print(f"differential: {len(cases)} states, {len(bad)} mismatches between CPU and lifted TS; "
      f"{zeros} produced divisor c = 0")
for c, e, l in bad[:5]:
    print("  MISMATCH", c, "cpu", e, "lifted", l)

# ---- 2. Freeze witness ------------------------------------------------------
def damage_run(defense):
    case = dict(power=80, level=50, atk=200, reflect=True, **{"def": defense})
    call(GET_DAMAGE_VARS_PLAYER, case=case)
    r = hit["ret"]
    pcs = call(CALCULATE_DAMAGE, dict(B=r["b"], C=r["c"], D=r["d"], E=r["e"]), frames=600, case=case)
    return r["c"], "returned" in hit, pcs

for defense in (511, 512, 513, 514):
    c, returned, pcs = damage_run(defense)
    where = ", ".join(f"bank {b:02X}:{pc:04X}" for (b, pc), _ in pcs.most_common(2))
    print(f"Defense {defense} + Reflect: divisor c={c:3d} -> "
          + ("CalculateDamage returned" if returned else f"no return after 600 frames (10 s); CPU parked at {where}"))
pb.stop(save=False)
