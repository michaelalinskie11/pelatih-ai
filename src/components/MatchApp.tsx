"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { levelOf, opponentStyle, TACTIC_INFO } from "@/coach/tactics";
import { Director } from "@/coach/director";
import { shoutFor, tacticLine } from "@/coach/shouts";
import type { PressFacts } from "@/coach/press";
import { describeStandout } from "@/game/bestPlayer";
import { adviseTimeout, type Plan, type TimeoutAdvice } from "@/coach/timeout";
import { matchInfo, parseSubCommand, playerFromSimId } from "@/game/matchInfo";
import { type MatchSetup, stadiumById } from "@/game/setup";
import {
  orderForFormation,
  overall,
  type PlayerProfile,
  toPlayerInput,
} from "@/game/teams";
import type { NeuralBrain } from "@/sim/neural";
import type { TeamId } from "@/sim/types";
import CoachPanel, { type CoachMessage } from "./coach/CoachPanel";
import { Broadcaster } from "./match/broadcaster";
import ComicShout, { type ComicMoment } from "./match/ComicShout";
import CeremonyOverlay, {
  ceremonyWanted,
  rememberSkip,
} from "./match/CeremonyOverlay";
import FirstMatchGuide, { useFirstMatchGuide } from "./match/FirstMatchGuide";
import Hud from "./match/Hud";
import MatchScene, { type Controls, type HudData } from "./match/MatchScene";
import { SimView } from "./match/simView";
import { type BallSound, StadiumAudio } from "./match/stadiumAudio";
import MomentGallery from "./match/MomentGallery";
import type { Moment } from "./match/moments";
import PenaltyPanel from "./match/PenaltyPanel";
import PressConference from "./match/PressConference";
import SubsPanel from "./match/SubsPanel";
import type { BoardState } from "./match/TimeoutBoard";
import TimeoutPanel, { TIMEOUT_LENGTH } from "./match/TimeoutPanel";

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Permintaan gagal.");
  return data as T;
}

/** Stamina pemain cadangan pulih perlahan di bangku (per detik simulasi). */
const BENCH_RECOVERY = 0.012;
/** Lawan (AI) mengganti pemain yang staminanya di bawah ini. */
const AI_SUB_STAMINA = 0.38;
/** Perintah "ganti yang capek" hanya dijalankan jika ada pemain dengan stamina di bawah ini. */
const TIRED_FOR_COMMAND = 0.8;

interface InstructionLog {
  minute: number;
  text: string;
  changes: string;
}

interface Props {
  setup: MatchSetup;
  seed: number;
  onExit: () => void;
  /** Tim yang digerakkan otak hasil reinforcement learning (Akademi AI). */
  neural?: Partial<Record<TeamId, NeuralBrain>>;
  /** Laga liga: dipanggil sekali saat peluit akhir, dan laganya tidak bisa diulang. */
  onFinish?: (result: { us: number; them: number; scorers: string[] }) => void;
  /** Laga liga: kutipan konferensi pers untuk koran pekan ini. */
  onPress?: (press: { headline: string; quote: string }) => void;
}

export default function MatchApp({
  setup,
  seed,
  onExit,
  onFinish,
  onPress,
  neural,
}: Props) {
  const info = useMemo(() => matchInfo(setup), [setup]);
  const stadium = stadiumById(setup.stadiumId);
  const style = opponentStyle(setup.away.styleId);
  const duration = setup.minutes * 60;

  const [round, setRound] = useState(0); // naik saat "Main lagi"
  const view = useMemo(() => {
    const lineup = (side: TeamId) => {
      const team = info[side].team;
      const starters = setup[side].starters
        .map((id) => team.squad.find((p) => p.id === id)!)
        .filter(Boolean);
      return orderForFormation(starters).map(toPlayerInput);
    };
    const v = new SimView((seed * 7919 + round * 104729) >>> 0, {
      duration,
      tactics: { away: style.tactics },
      lineups: { home: lineup("home"), away: lineup("away") },
      neural,
    });
    // Upacara masuk lapangan hanya sebelum laga pertama, dan bisa dimatikan pemain.
    if (round === 0 && ceremonyWanted()) v.startCeremony();
    return v;
  }, [info, setup, seed, round, duration, style, neural]);

  const [guideOpen, closeGuide] = useFirstMatchGuide();
  const [controls, setControls] = useState<Controls>({
    paused: false,
    speed: 1,
    camera: "tv",
  });
  const [hud, setHud] = useState<HudData | null>(null);
  const inCeremony = hud?.ceremony != null;
  const [showStats, setShowStats] = useState(false);
  const [showSubs, setShowSubs] = useState(false);
  // Hanya berpengaruh di layar kecil: panel asisten dibuka-tutup agar tidak menutupi laga.
  const [showCoach, setShowCoach] = useState(false);
  const [rosterVersion, setRosterVersion] = useState(0);
  const [benches, setBenches] = useState<Record<TeamId, string[]>>({
    home: setup.home.bench,
    away: setup.away.bench,
  });

  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [commentary, setCommentary] = useState<{
    text: string;
    team: TeamId;
  } | null>(null);
  const [analysis, setAnalysis] = useState<{
    text: string;
    source: "ai" | "kode";
  } | null>(null);

  const controlsRef = useRef(controls);
  useEffect(() => {
    controlsRef.current = controls;
  }, [controls]);

  // Catatan per laga yang tidak perlu memicu render ulang.
  const log = useRef({
    instructions: [] as InstructionLog[],
    goalsCommented: 0,
    analysisRequested: false,
    msgId: 0,
    lastAiSub: -999,
    // Stamina pemain di bangku: nilai saat keluar + waktu keluar (detik simulasi).
    benchStamina: new Map<string, { stamina: number; since: number }>(),
  });

  const callTimeoutRef = useRef(() => {});
  useEffect(() => {
    callTimeoutRef.current = callTimeout;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
      if (e.code === "KeyT") callTimeoutRef.current();
      if (e.code === "Space") {
        e.preventDefault();
        setControls((c) => ({ ...c, paused: !c.paused }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------------- Suara stadion ----------------
  const [sound, setSound] = useState(true);
  const audioRef = useRef<StadiumAudio | null>(null);
  const heard = useRef({ goals: 0, shots: 0, fulltime: false });
  useEffect(() => {
    const audio = new StadiumAudio();
    audioRef.current = audio;
    heard.current = { goals: 0, shots: 0, fulltime: false };
    audio.start();
    return () => {
      audio.stop();
      audioRef.current = null;
    };
  }, [round]);
  useEffect(() => {
    audioRef.current?.setMuted(!sound);
  }, [sound]);
  // Peluit sepak mula begitu laga benar-benar dimulai (setelah upacara, jika ada).
  const whistled = useRef(-1);
  useEffect(() => {
    if (!hud || hud.ceremony != null || whistled.current === round) return;
    whistled.current = round;
    audioRef.current?.whistle(1, true);
  }, [hud, round]);
  // Panduan laga pertama muncul setelah upacara, dan laga dijeda selama dibaca.
  useEffect(() => {
    if (guideOpen && hud && hud.ceremony == null && !controlsRef.current.paused)
      setControls((c) => ({ ...c, paused: true }));
  }, [guideOpen, hud]);
  const skipCeremony = useCallback(
    (always: boolean) => {
      if (always) rememberSkip();
      view.skipCeremony();
    },
    [view],
  );
  useEffect(() => {
    const audio = audioRef.current;
    if (!hud || !audio) return;
    const h = heard.current;
    const shots = hud.stats.home.shots + hud.stats.away.shots;
    if (hud.goals.length > h.goals) audio.goal();
    else if (shots > h.shots) audio.shot();
    if (hud.phase === "fulltime" && !h.fulltime) {
      h.fulltime = true;
      audio.whistle(3, true);
    }
    h.goals = hud.goals.length;
    h.shots = shots;
  }, [hud]);

  // ---------------- Komentator bersuara ----------------
  const [voiceOn, setVoiceOn] = useState(true);
  const boothRef = useRef<{
    voice: Broadcaster;
    director: Director;
    upTo: number;
    parry: number;
  } | null>(null);
  const [homeId, awayId] = [info.home.team.id, info.away.team.id];
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio?.context || !audio.booth || !audio.touchline) return;
    const voice = new Broadcaster(
      audio.context,
      audio.booth,
      audio.touchline,
      (talking) => audio.duck(talking),
    );
    const director = new Director({ home: homeId, away: awayId }, (simId) => {
      const [side, number] = simId.split("-");
      return number ? `${side === "home" ? homeId : awayId}/${number}` : null;
    });
    boothRef.current = { voice, director, upTo: -1, parry: -1 };
    // Tanpa rekaman (gagal diunduh) laga tetap berjalan dengan suara stadion saja.
    voice
      .load(["umum", homeId, awayId])
      .catch((err) => console.warn("Suara komentator tidak termuat:", err));
    return () => {
      voice.close();
      boothRef.current = null;
    };
  }, [round, homeId, awayId]);
  useEffect(() => {
    boothRef.current?.voice.setEnabled(sound && voiceOn);
  }, [sound, voiceOn, round, homeId, awayId]);
  useEffect(() => {
    const b = boothRef.current;
    if (!hud || !b?.voice.ready || controlsRef.current.paused) return;
    const events = [
      ...hud.feed,
      ...hud.goals.filter((g) => !hud.feed.includes(g)),
    ].filter((e) => e.t > b.upTo);
    const parry = hud.parry && hud.parry.t > b.parry ? hud.parry : null;
    b.upTo = hud.t;
    if (parry) b.parry = parry.t;
    const cue = b.director.update(
      {
        t: hud.t,
        duration,
        phase: hud.phase,
        replay: hud.replay === "on",
        score: hud.score,
        events,
        parry: parry?.player ?? null,
        owner: hud.owner,
        possession: {
          home: hud.stats.home.possession,
          away: hud.stats.away.possession,
        },
        lowestStamina: Math.min(
          ...hud.onField.filter((p) => p.role !== "GK").map((p) => p.stamina),
        ),
      },
      b.voice.quiet,
    );
    if (cue) b.voice.say(cue.ids, cue.priority);
  }, [hud, duration]);

  const onBall = useCallback(
    (kind: BallSound, power: number) => audioRef.current?.ball(kind, power),
    [],
  );

  // ---------------- Teriakan pelatih bergaya komik ----------------
  const shoutRef = useRef(0);
  const [comic, setComic] = useState<ComicMoment | null>(null);
  const hideComic = useCallback(() => setComic(null), []);
  function shout(text: string) {
    const what = shoutFor(text);
    shoutRef.current = performance.now();
    setComic((c) => ({
      id: (c?.id ?? 0) + performance.now(),
      shout: what,
      text,
      stickers: [],
    }));
    if (sound) boothRef.current?.voice.shout(what.voice);
  }
  const stick = (stickers: string[]) =>
    setComic((c) => (c ? { ...c, stickers } : c));

  // Dipanggil setiap ada ringkasan baru dari simulasi (beberapa kali per detik, di luar render).
  // Isinya diperbarui setiap render lewat efek di bawah, agar selalu memakai state terbaru.
  const onHudExtra = useRef<(d: HudData) => void>(() => {});
  const onHud = useCallback((d: HudData) => {
    setHud(d);
    onHudExtra.current(d);
  }, []);
  const [benchStamina, setBenchStamina] = useState<Record<string, number>>({});
  const minuteNow = () => Math.floor(view.state.t / 60);

  // ---------------- Pergantian pemain ----------------
  const benchStaminaOf = (profileId: string) => {
    const b = log.current.benchStamina.get(profileId);
    if (!b) return 1;
    return Math.min(1, b.stamina + (view.state.t - b.since) * BENCH_RECOVERY);
  };

  /** Lakukan pergantian. Mengembalikan nama pemain keluar/masuk, atau null jika gagal. */
  function doSub(
    team: TeamId,
    outSimId: string,
    inProfileId: string,
  ): { out: string; in: string } | null {
    const squad = info[team].team.squad;
    const incoming = squad.find((p) => p.id === inProfileId);
    const outProfile = playerFromSimId(info, outSimId);
    const outPlayer = view.state.players.find((p) => p.id === outSimId);
    if (!incoming || !outProfile || !outPlayer) return null;
    const stamina = benchStaminaOf(incoming.id);
    if (!view.substitute(outSimId, toPlayerInput(incoming))) return null;
    view.setStamina(`${team}-${incoming.number}`, stamina);
    log.current.benchStamina.delete(incoming.id);
    log.current.benchStamina.set(outProfile.id, {
      stamina: outPlayer.stamina,
      since: view.state.t,
    });
    setBenches((b) => ({
      ...b,
      [team]: [...b[team].filter((id) => id !== incoming.id), outProfile.id],
    }));
    setRosterVersion((v) => v + 1);
    return { out: outProfile.name, in: incoming.name };
  }

  /** Pilih pemain cadangan terbaik untuk menggantikan pemain di posisi tertentu. */
  function bestBench(
    team: TeamId,
    outSimId: string,
  ): PlayerProfile | undefined {
    const out = view.state.players.find((p) => p.id === outSimId);
    const candidates = benches[team]
      .map((id) => info[team].team.squad.find((p) => p.id === id)!)
      .filter(Boolean);
    const keeper = out?.role === "GK";
    const fit = candidates.filter((p) => (p.position === "GK") === keeper);
    const pool = fit.length
      ? fit
      : candidates.filter((p) => p.position !== "GK");
    return pool.sort(
      (a, b) =>
        overall(b) * benchStaminaOf(b.id) - overall(a) * benchStaminaOf(a.id),
    )[0];
  }

  useEffect(() => {
    onHudExtra.current = (d: HudData) => {
      // Stamina pemain cadangan untuk ditampilkan di panel pergantian.
      const values: Record<string, number> = {};
      for (const id of benches.home) values[id] = benchStaminaOf(id);
      setBenchStamina(values);

      // Lawan (AI) juga mengganti pemain yang kelelahan, paling sering sekali per 25 detik.
      if (d.phase !== "play" || d.t - log.current.lastAiSub < 25) return;
      const tired = d.onField
        .filter(
          (p) =>
            p.team === "away" && p.role !== "GK" && p.stamina < AI_SUB_STAMINA,
        )
        .sort((a, b) => a.stamina - b.stamina)[0];
      if (!tired) return;
      const sub = bestBench("away", tired.id);
      if (!sub || benchStaminaOf(sub.id) < 0.7) return;
      log.current.lastAiSub = d.t;
      doSub("away", tired.id, sub.id);
    };
  });

  // ---------------- Time-out dengan papan taktik ----------------
  const boardRef = useRef<BoardState>({ plan: null, findings: [] });
  const [advice, setAdvice] = useState<TimeoutAdvice | null>(null);
  const inTimeout = hud?.timeout != null;
  function callTimeout() {
    if (!view.callTimeout("home")) return;
    const s = view.state;
    const a = adviseTimeout({
      t: s.t,
      duration,
      score: { us: s.stats.home.goals, them: s.stats.away.goals },
      tactics: s.tactics.home,
      opponentStyle: neural?.away ? "akademi-ai" : setup.away.styleId,
      shotsAgainst: view.shots.filter((x) => x.team === "away"),
      shotsFor: view.shots.filter((x) => x.team === "home"),
      dangerTime: view.danger.home,
      possession: {
        us: s.stats.home.possession,
        them: s.stats.away.possession,
      },
      steals: { us: s.stats.home.steals, them: s.stats.away.steals },
      players: s.players
        .filter((p) => p.team === "home")
        .map((p) => ({
          id: p.id,
          name: playerFromSimId(info, p.id)?.name ?? p.name,
          number: p.number,
          role: p.role,
          stamina: p.stamina,
          x: p.pos.x,
          y: p.pos.y,
        })),
    });
    boardRef.current = { plan: a.plans[0] ?? null, findings: a.findings };
    setAdvice(a);
    setShowCoach(false);
    setShowSubs(false);
    setShowStats(false);
    audioRef.current?.whistle(2);
  }
  const hoverPlan = useCallback((p: Plan | null) => {
    boardRef.current = { ...boardRef.current, plan: p };
  }, []);
  function pickPlan(p: Plan | null) {
    boardRef.current = { ...boardRef.current, plan: p };
    // Papan tetap tampil sebentar dengan rencana terpilih, lalu laga berlanjut.
    setTimeout(() => {
      view.endTimeout();
      setAdvice(null);
      audioRef.current?.whistle(1);
      if (!p) return;
      if (neural?.home) return;
      const before = view.state.tactics.home;
      view.setTactics("home", p.tactics);
      pushMessage({ from: "pelatih", text: `Time-out: ${p.title}` });
      const changes = (Object.keys(p.tactics) as (keyof typeof p.tactics)[])
        .filter((k) => Math.abs(p.tactics[k] - before[k]) > 0.05)
        .map((key) => ({ key, from: before[key], to: p.tactics[key] }));
      pushMessage({ from: "asisten", text: p.why, changes });
      shout(p.shout);
      stick(
        changes.map(
          (c) =>
            `${TACTIC_INFO[c.key].label} ${c.to > c.from ? "naik" : "turun"}`,
        ),
      );
      if (p.sub) {
        const incoming = bestBench("home", p.sub);
        const done = incoming && doSub("home", p.sub, incoming.id);
        if (done) stick([`${done.in} masuk!`]);
      }
      log.current.instructions.push({
        minute: minuteNow(),
        text: `Time-out: ${p.title}`,
        changes: changes
          .map(
            (c) =>
              `${TACTIC_INFO[c.key].label} ${levelOf(c.from)} → ${levelOf(c.to)}`,
          )
          .join(", "),
      });
    }, 1400);
  }
  // Time-out habis tanpa pilihan: laga berlanjut apa adanya.
  useEffect(() => {
    if (hud?.timeout != null && hud.timeout > TIMEOUT_LENGTH && advice)
      pickPlan(null);
  });

  // ---------------- Asisten Pelatih ----------------
  function pushMessage(m: Omit<CoachMessage, "id">) {
    setMessages((list) => [...list, { ...m, id: ++log.current.msgId }]);
  }

  function handleSubCommand(text: string): boolean {
    const cmd = parseSubCommand(text);
    if (!cmd) return false;
    shout(text);
    pushMessage({ from: "pelatih", text });
    const home = view.state.players.filter((p) => p.team === "home");
    const out =
      cmd.outNumber === "capek"
        ? home
            .filter((p) => p.role !== "GK")
            .sort((a, b) => a.stamina - b.stamina)[0]
        : home.find((p) => p.number === cmd.outNumber);
    if (!out) {
      pushMessage({
        from: "asisten",
        text: `Nomor ${cmd.outNumber} sedang tidak bermain, Coach.`,
      });
      return true;
    }
    // "Yang capek" hanya berlaku jika memang ada yang lelah; jangan mengganti pemain yang masih segar.
    if (cmd.outNumber === "capek" && out.stamina > TIRED_FOR_COMMAND) {
      pushMessage({
        from: "asisten",
        text: `Belum ada yang capek, Coach. Stamina terendah ${out.name} masih ${Math.round(out.stamina * 100)}%.`,
      });
      return true;
    }
    const incoming = cmd.inNumber
      ? benches.home
          .map((id) => info.home.team.squad.find((p) => p.id === id)!)
          .find((p) => p?.number === cmd.inNumber)
      : bestBench("home", out.id);
    if (!incoming) {
      pushMessage({
        from: "asisten",
        text: cmd.inNumber
          ? `Nomor ${cmd.inNumber} tidak ada di bangku cadangan, Coach.`
          : "Tidak ada pemain cadangan yang tersedia.",
      });
      return true;
    }
    const done = doSub("home", out.id, incoming.id);
    pushMessage({
      from: "asisten",
      text: done
        ? `Siap Coach. ${done.out} keluar, ${done.in} masuk.`
        : "Pergantian gagal, coba lagi.",
    });
    if (done) {
      stick([`${done.in} masuk!`]);
      log.current.instructions.push({
        minute: minuteNow(),
        text,
        changes: `${done.out} diganti ${done.in}`,
      });
    }
    return true;
  }

  async function sendInstruction(text: string): Promise<boolean> {
    if (handleSubCommand(text)) return true;
    if (neural?.home) {
      pushMessage({ from: "pelatih", text });
      pushMessage({
        from: "asisten",
        text: "Tim ini bermain dengan otaknya sendiri, Coach. Saya hanya bisa membantu mengganti pemain.",
      });
      return true;
    }
    const s = view.state;
    setCoachError(null);
    setCoachLoading(true);
    shout(text);
    pushMessage({ from: "pelatih", text });
    try {
      const result = await postJson<{
        tactics: typeof s.tactics.home;
        changes: NonNullable<CoachMessage["changes"]>;
        reply: string;
      }>("/api/coach", {
        instruction: text,
        teamId: info.home.team.id,
        rivalId: info.away.team.id,
        current: s.tactics.home,
        opponentId: setup.away.styleId,
        minute: Math.round((s.t / duration) * 40),
        score: { us: s.stats.home.goals, them: s.stats.away.goals },
      });
      view.setTactics("home", result.tactics);
      stick(
        result.changes.map(
          (c) =>
            `${TACTIC_INFO[c.key].label} ${c.to > c.from ? "naik" : "turun"}`,
        ),
      );
      const line = tacticLine(result.changes);
      if (line) boothRef.current?.voice.follow([line]);
      pushMessage({
        from: "asisten",
        text: result.reply,
        changes: result.changes,
      });
      log.current.instructions.push({
        minute: minuteNow(),
        text,
        changes: result.changes
          .map(
            (c) =>
              `${TACTIC_INFO[c.key].label} ${levelOf(c.from)} → ${levelOf(c.to)}`,
          )
          .join(", "),
      });
      return true;
    } catch (err) {
      setMessages((m) => m.slice(0, -1));
      setCoachError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setCoachLoading(false);
    }
  }

  // ---------------- Komentator gol ----------------
  useEffect(() => {
    if (!hud || hud.goals.length <= log.current.goalsCommented) return;
    const goal = hud.goals[hud.goals.length - 1];
    log.current.goalsCommented = hud.goals.length;
    const scorer = playerFromSimId(info, goal.player);
    const conceding = goal.team === "home" ? info.away : info.home;
    const scoreText = `${info.home.name} ${hud.score.home} - ${hud.score.away} ${info.away.name}`;
    postJson<{ text: string }>("/api/commentary", {
      kind: "goal",
      scorerTeam: info[goal.team].name,
      concedingTeam: conceding.name,
      scorerNumber: scorer?.number ?? 0,
      scorerName: scorer?.name ?? "",
      ownGoal: goal.other === "own-goal",
      minute: Math.round((goal.t / duration) * 40),
      score: scoreText,
    })
      .then((r) => {
        setCommentary({ text: r.text, team: goal.team });
      })
      .catch(() =>
        setCommentary({
          text: `Gol untuk ${info[goal.team].name}! ${scoreText}.`,
          team: goal.team,
        }),
      );
  }, [hud, info, duration]);

  useEffect(() => {
    if (!commentary) return;
    const timer = setTimeout(() => setCommentary(null), 9000);
    return () => clearTimeout(timer);
  }, [commentary]);

  const reported = useRef(false);
  useEffect(() => {
    if (!hud || hud.phase !== "fulltime" || !onFinish || reported.current)
      return;
    reported.current = true;
    const scorers = hud.goals
      .filter((g) => g.other !== "own-goal")
      .map((g) => playerFromSimId(info, g.player)?.id);
    onFinish({
      us: hud.score.home,
      them: hud.score.away,
      scorers: scorers.filter((id): id is string => !!id),
    });
  }, [hud, info, onFinish]);

  // ---------------- Analisis akhir laga ----------------
  useEffect(() => {
    if (!hud || hud.phase !== "fulltime" || log.current.analysisRequested)
      return;
    log.current.analysisRequested = true;
    const total = hud.stats.home.possession + hud.stats.away.possession || 1;
    const summary = (team: TeamId) => ({
      name: info[team].name,
      ...hud.stats[team],
      possessionPct: Math.round((hud.stats[team].possession / total) * 100),
      staminaPct: Math.round(hud.stamina[team] * 100),
    });
    postJson<{ text: string; source: "ai" | "kode" }>("/api/commentary", {
      kind: "fulltime",
      opponentId: setup.away.styleId,
      us: summary("home"),
      them: summary("away"),
      instructions: log.current.instructions,
    })
      .then((r) => setAnalysis({ text: r.text, source: r.source }))
      .catch(() =>
        setAnalysis({
          text: "Analisis tidak tersedia (asisten AI sedang tidak bisa dihubungi).",
          source: "kode",
        }),
      );
  }, [hud, info, setup.away.styleId]);

  // ---------------- Kartu momen ----------------
  const [moments, setMoments] = useState<Moment[]>([]);
  const [gallery, setGallery] = useState(false);
  const [toast, setToast] = useState<number>(0);
  const onPhoto = useCallback(
    (kind: "gol" | "akhir", photo: string, index: number) => {
      const s = view.state;
      const goal = s.events.filter((e) => e.type === "goal")[index];
      const team = kind === "gol" && goal ? goal.team : s.stats.home.goals >= s.stats.away.goals ? "home" : "away";
      const scorer = goal && goal.other !== "own-goal" ? (playerFromSimId(info, goal.player)?.name ?? null) : null;
      // Skor saat foto diambil: gol ke-`index` dan sebelumnya.
      const upTo = s.events.filter((e) => e.type === "goal").slice(0, kind === "gol" ? index + 1 : undefined);
      const count = (t: TeamId) => upTo.filter((e) => e.team === t).length;
      const sec = Math.floor(goal && kind === "gol" ? goal.t : s.t);
      setMoments((list) => [
        ...list,
        {
          photo,
          kind,
          team: { name: info[team].name, short: info[team].short, id: info[team].team.id, color: info[team].shirt },
          home: { name: info.home.name, id: info.home.team.id },
          away: { name: info.away.name, id: info.away.team.id },
          scorer: kind === "gol" ? scorer : null,
          minute: `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`,
          score: `${count("home")}-${count("away")}`,
        },
      ]);
      if (kind === "gol") setToast(performance.now());
    },
    [view, info],
  );
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(0), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // ---------------- Adu penalti ----------------
  const heardPenalty = useRef({ kicks: 0, shown: 0 });
  useEffect(() => {
    const pen = hud?.penalty;
    const audio = audioRef.current;
    if (!pen || !audio) return;
    const h = heardPenalty.current;
    const last = pen.kicks.at(-1);
    if (pen.kicks.length > h.kicks) {
      h.kicks = pen.kicks.length;
      audio.ball("tendang", 0.85);
    }
    if (pen.phase === "hasil" && last && h.shown < pen.kicks.length) {
      h.shown = pen.kicks.length;
      const kick = pen.last;
      const clip = (simId: string) => `${simId.startsWith("home") ? info.home.team.id : info.away.team.id}/${simId.split("-")[1]}`;
      if (last.outcome === "gol") {
        audio.ball("jaring", 1);
        audio.goal();
        if (kick) boothRef.current?.voice.say([`${clip(kick.kicker)}-gol1`], 2);
      } else if (last.outcome === "ditangkap" || last.outcome === "ditepis") {
        audio.ball("sarung", 1);
        audio.shot();
        if (kick) boothRef.current?.voice.say([`${clip(kick.keeper)}-${last.outcome === "ditangkap" ? "tangkap" : "tepis1"}`], 2);
      } else {
        if (last.outcome === "tiang") audio.ball("papan", 1);
        audio.shot();
      }
    }
    if (pen.phase === "selesai" && h.shown !== -1) {
      h.shown = -1;
      audio.whistle(3, true);
    }
  }, [hud, info]);
  function startShootout() {
    heardPenalty.current = { kicks: 0, shown: 0 };
    view.startShootout();
    audioRef.current?.whistle(1);
  }

  // ---------------- Konferensi pers ----------------
  const [press, setPress] = useState<PressFacts | null>(null);
  function openPress() {
    if (!hud) return;
    const said = log.current.instructions;
    const timeout = said.findLast((x) => x.text.startsWith("Time-out: "));
    const instruction = said.findLast(
      (x) => !x.text.startsWith("Time-out: ") && !/ganti/i.test(x.text),
    );
    const star = hud.best ? playerFromSimId(info, hud.best.player) : undefined;
    const total = hud.stats.home.possession + hud.stats.away.possession || 1;
    setPress({
      us: {
        id: info.home.team.id,
        name: info.home.name,
        short: info.home.short,
      },
      them: { name: info.away.name },
      score: { us: hud.score.home, them: hud.score.away },
      instruction: instruction
        ? { minute: instruction.minute + 1, text: instruction.text }
        : null,
      timeout: timeout
        ? {
            minute: timeout.minute + 1,
            plan: timeout.text.slice("Time-out: ".length),
          }
        : null,
      star:
        star && hud.best
          ? {
              name: star.name,
              ours: hud.best.player.startsWith("home-"),
              desc: describeStandout(hud.best),
            }
          : null,
      possession: Math.round((hud.stats.home.possession / total) * 100),
      shots: hud.stats.home.shots,
      opponentStyle: neural?.away ? "otak AI" : style.name,
      seed: seed + round * 31,
    });
  }
  const flash = useCallback(() => audioRef.current?.shutter(), []);

  function rematch() {
    setHud(null);
    setMessages([]);
    setCommentary(null);
    setComic(null);
    setPress(null);
    setMoments([]);
    setGallery(false);
    setAnalysis(null);
    setBenches({ home: setup.home.bench, away: setup.away.bench });
    log.current = {
      instructions: [],
      goalsCommented: 0,
      analysisRequested: false,
      msgId: 0,
      lastAiSub: -999,
      benchStamina: new Map(),
    };
    setControls((c) => ({ ...c, paused: false }));
    setRound((r) => r + 1);
  }

  const looks = useMemo(
    () => ({
      home: {
        teamId: info.home.team.id,
        shirt: info.home.shirt,
        shorts: info.home.shorts,
        socks: info.home.socks,
        keeperShirt: info.home.keeperShirt,
      },
      away: {
        teamId: info.away.team.id,
        shirt: info.away.shirt,
        shorts: info.away.shorts,
        socks: info.away.socks,
        keeperShirt: info.away.keeperShirt,
      },
    }),
    [info],
  );

  const benchList = benches.home
    .map((id) => info.home.team.squad.find((p) => p.id === id)!)
    .filter(Boolean)
    .map((profile) => ({ profile, stamina: benchStamina[profile.id] ?? 1 }));

  return (
    <main className="fixed inset-0 overflow-hidden bg-ink font-sans">
      <div className="absolute inset-0">
        <MatchScene
          key={round}
          view={view}
          controlsRef={controlsRef}
          onHud={onHud}
          onBall={onBall}
          shoutRef={shoutRef}
          boardRef={boardRef}
          onPhoto={onPhoto}
          looks={looks}
          stadium={stadium}
          rosterVersion={rosterVersion}
        />
      </div>
      {hud && inCeremony && (
        <CeremonyOverlay
          info={info}
          hud={hud}
          stadium={stadium.name}
          onSkip={skipCeremony}
        />
      )}
      {inTimeout && advice && hud && (
        <TimeoutPanel
          advice={advice}
          current={hud.tactics.home}
          elapsed={hud.timeout ?? 0}
          onHover={hoverPlan}
          onPick={pickPlan}
        />
      )}
      {!inCeremony && (
        <Hud
          info={info}
          hud={hud}
          duration={duration}
          controls={controls}
          setControls={setControls}
          showStats={showStats && !showSubs}
          setShowStats={(v) => {
            setShowStats(v);
            if (v) setShowSubs(false);
          }}
          showSubs={showSubs}
          setShowSubs={(v) => {
            setShowSubs(v);
            if (v) {
              setShowStats(false);
              setShowCoach(false);
            }
          }}
          commentary={commentary}
          analysis={analysis}
          onRematch={onFinish ? undefined : rematch}
          onExit={onExit}
          showCoach={showCoach}
          setShowCoach={setShowCoach}
          sound={sound}
          setSound={setSound}
          voiceOn={voiceOn}
          setVoiceOn={setVoiceOn}
          onSkipReplay={() => view.skipReplay()}
          onTimeout={callTimeout}
          onPress={openPress}
        moments={moments.length}
        onMoments={() => setGallery(true)}
        onShootout={onFinish || hud?.penalty ? undefined : startShootout}
          inTimeout={inTimeout}
        />
      )}
      {hud && showSubs && hud.phase !== "fulltime" && (
        <SubsPanel
          info={info}
          hud={hud}
          bench={benchList}
          onSub={(outId, inId) => doSub("home", outId, inId)}
          onClose={() => setShowSubs(false)}
        />
      )}
      {hud && hud.phase !== "fulltime" && !inCeremony && !inTimeout && (
        <aside
          className={`absolute inset-x-2 bottom-[4.5rem] h-[55%] md:inset-x-auto md:bottom-24 md:right-5 md:top-5 md:block md:h-auto md:w-[360px] ${showCoach && !showSubs ? "" : "hidden"}`}
        >
          <CoachPanel
            teamName={info.home.name}
            accent={info.home.shirt}
            tactics={hud.tactics.home}
            messages={messages}
            loading={coachLoading}
            error={coachError}
            disabled={hud.phase !== "play" && hud.phase !== "goal"}
            selfTaught={!!neural?.home}
            onSend={sendInstruction}
          />
        </aside>
      )}
      {comic && hud && hud.phase !== "fulltime" && hud.replay !== "on" && (
        <ComicShout
          moment={comic}
          accent={info.home.shirt}
          onDone={hideComic}
        />
      )}
      {toast > 0 && hud?.phase !== "fulltime" && (
        <div key={toast} className="font-display animate-slide-in pointer-events-none absolute bottom-24 left-5 z-10 border-l-4 border-signal bg-ink/90 px-4 py-2 text-sm font-bold uppercase tracking-wide">
          Momen gol tersimpan · bagikan di akhir laga
        </div>
      )}
      {gallery && <MomentGallery moments={moments} onClose={() => setGallery(false)} />}
      {hud?.penalty && (
        <PenaltyPanel
          info={info}
          view={hud.penalty}
          onShoot={(aim, power) => view.stage?.shoot(aim, power)}
          onDive={(zone) => view.stage?.chooseDive(zone)}
          onRematch={rematch}
          onExit={onExit}
        />
      )}
      {press && (
        <PressConference
          facts={press}
          teams={[info.home.team.id, info.away.team.id]}
          accent={info.home.shirt}
          onFlash={flash}
          onDone={(r) => {
            setPress(null);
            if (r) onPress?.({ headline: r.headline, quote: r.quote });
          }}
        />
      )}
      {guideOpen && hud && !inCeremony && (
        <FirstMatchGuide
          onClose={() => {
            closeGuide();
            setControls((c) => ({ ...c, paused: false }));
          }}
        />
      )}
    </main>
  );
}
