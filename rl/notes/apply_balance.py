"""Pasang hasil rl/balance_search.py ke kedua mesin (TypeScript & PyTorch).

    python rl/notes/apply_balance.py rl/runs/balance.json
"""
import io, json, re, sys
import pathlib
ROOT = str(pathlib.Path(__file__).resolve().parents[2]) + "/"
K = json.load(open(sys.argv[1]))["knobs"]


def load(n):
    return io.open(ROOT + n, encoding="utf8").read()


def save(n, s):
    io.open(ROOT + n, "w", encoding="utf8").write(s)


def once(s, a, b):
    assert s.count(a) == 1, (s.count(a), a)
    return s.replace(a, b)


c = load("src/sim/constants.ts")
if "LINE_SHIFT" not in c:
    c = once(c, "export const STAMINA_DRAIN = 0.022;", "export const STAMINA_DRAIN = 0;")
    c = once(c, "export const TIRED_SPEED_FACTOR = 0.68;", "export const TIRED_SPEED_FACTOR = 0;")
    c += '''/** Laju lelah & pulih disetel untuk laga sepanjang ini; laga lebih lama melelahkan dengan laju lebih pelan. */
export const FATIGUE_DURATION = 120;

/**
 * Penyeimbang taktik. Angkanya hasil pencarian otomatis (rl/balance_search.py): 17 gaya saling diadu untuk
 * ratusan kombinasi aturan, lalu dipilih kombinasi yang membuat setiap taktik punya penangkal.
 */
/** Seberapa jauh garis pertahanan 0..1 menggeser bek & gelandang (bagian dari panjang lapangan). */
export const LINE_SHIFT = 0;
/** Umpan terobosan tim yang bermain langsung: meter di depan gelandang/penyerang. */
export const THROUGH_BALL = 0;
/** Beda kecepatan mengejar bola antara pressing 0 dan 1. */
export const PRESS_SLOPE = 0;
/** Tim yang sabar melepas bola lebih awal saat ditekan: tambahan jarak lawan (meter). */
export const ESCAPE_DISTANCE = 0;
/** Beda keberanian menembak dari jauh antara gaya sabar (0) dan langsung (1). */
export const SHOT_SLOPE = 0;
/**
 * Batu-gunting-kertas: lama (detik) lawan "terlewati", yaitu tidak bisa mengejar atau merebut bola.
 * Umpan tim sabar melewati penekan ber-pressing tinggi; umpan tim langsung membuat bek bergaris tinggi terlambat berbalik.
 */
export const WRONGFOOT_TIME = 0;
export const BEHIND_TIME = 0;
'''
    b = load("src/sim/brain.ts")
    b = once(b, "  DRIBBLE_SPEED,\n", "  DRIBBLE_SPEED,\n  ESCAPE_DISTANCE,\n")
    b = once(b, "  KEEPER_RUSH_DISTANCE,\n", "  KEEPER_RUSH_DISTANCE,\n  LINE_SHIFT,\n")
    b = once(b, "  PLAYER_MAX_SPEED,\n  SHOT_SPEED,\n", "  PLAYER_MAX_SPEED,\n  PRESS_SLOPE,\n  SHOT_SLOPE,\n  SHOT_SPEED,\n  THROUGH_BALL,\n")
    b = once(b, '(p.role === "FWD" ? 0.12 : 0.28)', '(p.role === "FWD" ? 0.12 : LINE_SHIFT)')
    b = once(b, "const urgency = 0.75 + t.pressing * 0.25;", "const urgency = 0.875 + (t.pressing - 0.5) * PRESS_SLOPE;")
    b = once(b, "/** Umpan kiper harus aman:", '''/** Titik tujuan umpan: sedikit di depan lari penerima, dan ke ruang kosong di depannya jika tim bermain langsung. */
function passTarget(s: MatchState, p: Player, r: Player): Vec {
  const to = add(r.pos, scale(r.vel, 0.4));
  const push = Math.max(0, s.tactics[p.team].directness - 0.5) * 2 * THROUGH_BALL;
  if (push > 0 && (r.role === "MID" || r.role === "FWD")) to.x = clamp(to.x + attackDir(p.team) * push, -HALF_LENGTH + 4, HALF_LENGTH - 4);
  return to;
}

/** Umpan kiper harus aman:''')
    assert b.count("const to = add(r.pos, scale(r.vel, 0.4));") == 3
    head, tail = b.split("/** Umpan kiper harus aman:")
    b = head + "/** Umpan kiper harus aman:" + tail.replace("const to = add(r.pos, scale(r.vel, 0.4));", "const to = passTarget(s, p, r);")
    b = once(b, "0.4 + t.directness * 0.35;", "0.575 + (t.directness - 0.5) * SHOT_SLOPE;")
    b = once(b, "const underPressure = press < 2.2;", "const underPressure = press < 2.2 + Math.max(0, 0.5 - t.directness) * 2 * ESCAPE_DISTANCE;")
    b = once(b, "const lead = add(best.r.pos, scale(best.r.vel, 0.4));", "const lead = passTarget(s, p, best.r);")
    save("src/sim/brain.ts", b)
    m = load("src/sim/match.ts")
    m = once(m, "  DT,\n  GOAL_HALF,", "  DT,\n  FATIGUE_DURATION,\n  GOAL_HALF,")
    m = once(m, "STAMINA_DRAIN * staminaDrainFactor(p.attrs) * DT;", "STAMINA_DRAIN * staminaDrainFactor(p.attrs) * pace;")
    m = once(m, "p.stamina += STAMINA_RECOVERY * DT;", "p.stamina += STAMINA_RECOVERY * pace;")
    m = once(m, '  if (p.role !== "GK") {\n    if (speedNow', '  if (p.role !== "GK") {\n    const pace = DT * (FATIGUE_DURATION / s.duration);\n    if (speedNow')
    m = once(m, "  BALL_RADIUS,\n  BLOCK_RADIUS,", "  BALL_RADIUS,\n  BEHIND_TIME,\n  BLOCK_RADIUS,")
    m = once(m, "  WALL_BOUNCE,\n}", "  WALL_BOUNCE,\n  WRONGFOOT_TIME,\n}")
    m = once(m, "function kick(s: MatchState, p: Player, intent: KickIntent) {", '''/** Umpan yang cocok melawan gaya lawan membuat sebagian lawan terlewati sesaat. */
function wrongFoot(s: MatchState, p: Player) {
  const above = (x: number) => Math.max(0, x - 0.5) * 2;
  const mine = s.tactics[p.team].directness;
  const rival = s.tactics[p.team === "home" ? "away" : "home"];
  const pressers = above(1 - mine) * above(rival.pressing) * WRONGFOOT_TIME;
  const backs = above(mine) * above(rival.defensiveLine) * BEHIND_TIME;
  for (const o of s.players) {
    if (o.team === p.team || o.role === "GK") continue;
    if (dist(o.pos, p.pos) < 4) o.cooldown = Math.max(o.cooldown, pressers);
    if (o.role === "DEF") o.cooldown = Math.max(o.cooldown, backs);
  }
}

function kick(s: MatchState, p: Player, intent: KickIntent) {''')
    m = once(m, "    s.stats[p.team].passes++;\n", "    s.stats[p.team].passes++;\n    wrongFoot(s, p);\n")
    save("src/sim/match.ts", m)

for ts, py in [("STAMINA_DRAIN", "DRAIN"), ("TIRED_SPEED_FACTOR", "TIRED"), ("LINE_SHIFT", "LINE_SHIFT"), ("THROUGH_BALL", "THROUGH"), ("PRESS_SLOPE", "PRESS_SLOPE"), ("ESCAPE_DISTANCE", "ESCAPE"), ("SHOT_SLOPE", "SHOT_SLOPE"), ("WRONGFOOT_TIME", "WRONGFOOT"), ("BEHIND_TIME", "BEHIND")]:
    c, n = re.subn(rf"(export const {ts} = )[-0-9.]+;", rf"\g<1>{K[py]};", c)
    assert n == 1, ts
save("src/sim/constants.ts", c)
f = load("rl/futsal.py")
f, n1 = re.subn(r"SPRINT_AT, DRAIN, RECOVER, TIRED = .*", f"SPRINT_AT, DRAIN, RECOVER, TIRED = 4.6, {K['DRAIN']}, 0.012, {K['TIRED']}", f)
f, n2 = re.subn(r"LINE_SHIFT, THROUGH = .*", f"LINE_SHIFT, THROUGH = {K['LINE_SHIFT']}, {float(K['THROUGH'])}", f)
f, n3 = re.subn(r"PRESS_SLOPE, ESCAPE, SHOT_SLOPE = .*", f"PRESS_SLOPE, ESCAPE, SHOT_SLOPE = {K['PRESS_SLOPE']}, {float(K['ESCAPE'])}, {float(K['SHOT_SLOPE'])}", f)
f, n4 = re.subn(r"WRONGFOOT, BEHIND = .*", f"WRONGFOOT, BEHIND = {float(K['WRONGFOOT'])}, {float(K['BEHIND'])}", f)
assert (n1, n2, n3, n4) == (1, 1, 1, 1)
save("rl/futsal.py", f)
print("terpasang", K)
