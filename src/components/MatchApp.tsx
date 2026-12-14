"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { levelOf, opponentStyle, TACTIC_INFO } from "@/coach/tactics";
import { fulltimeLine, goalShout, kickoffLine, saveLine, shotLine, subLine } from "@/coach/voiceLines";
import { matchInfo, parseSubCommand, playerFromSimId } from "@/game/matchInfo";
import { type MatchSetup, stadiumById } from "@/game/setup";
import { orderForFormation, overall, type PlayerProfile, toPlayerInput } from "@/game/teams";
import type { NeuralBrain } from "@/sim/neural";
import type { TeamId } from "@/sim/types";
import CoachPanel, { type CoachMessage } from "./coach/CoachPanel";
import { CommentatorVoice, hasIndonesianVoice, onVoicesChanged } from "./match/commentatorVoice";
import FirstMatchGuide, { useFirstMatchGuide } from "./match/FirstMatchGuide";
import Hud from "./match/Hud";
import MatchScene, { type Controls, type HudData } from "./match/MatchScene";
import { SimView } from "./match/simView";
import { StadiumAudio } from "./match/stadiumAudio";
import SubsPanel from "./match/SubsPanel";

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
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
}

export default function MatchApp({ setup, seed, onExit, onFinish, neural }: Props) {
  const info = useMemo(() => matchInfo(setup), [setup]);
  const stadium = stadiumById(setup.stadiumId);
  const style = opponentStyle(setup.away.styleId);
  const duration = setup.minutes * 60;

  const [round, setRound] = useState(0); // naik saat "Main lagi"
  const view = useMemo(() => {
    const lineup = (side: TeamId) => {
      const team = info[side].team;
      const starters = setup[side].starters.map((id) => team.squad.find((p) => p.id === id)!).filter(Boolean);
      return orderForFormation(starters).map(toPlayerInput);
    };
    return new SimView((seed * 7919 + round * 104729) >>> 0, {
      duration,
      tactics: { away: style.tactics },
      lineups: { home: lineup("home"), away: lineup("away") },
      neural,
    });
  }, [info, setup, seed, round, duration, style, neural]);

  const [guideOpen, closeGuide] = useFirstMatchGuide();
  const [controls, setControls] = useState<Controls>({ paused: guideOpen, speed: 1, camera: "tv" });
  const [hud, setHud] = useState<HudData | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [showSubs, setShowSubs] = useState(false);
  // Hanya berpengaruh di layar kecil: panel asisten dibuka-tutup agar tidak menutupi laga.
  const [showCoach, setShowCoach] = useState(false);
  const [rosterVersion, setRosterVersion] = useState(0);
  const [benches, setBenches] = useState<Record<TeamId, string[]>>({ home: setup.home.bench, away: setup.away.bench });

  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [commentary, setCommentary] = useState<{ text: string; team: TeamId } | null>(null);
  const [analysis, setAnalysis] = useState<{ text: string; source: "ai" | "kode" } | null>(null);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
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
    audio.whistle(1, true); // peluit sepak mula
    return () => {
      audio.stop();
      audioRef.current = null;
    };
  }, [round]);
  useEffect(() => {
    audioRef.current?.setMuted(!sound);
  }, [sound]);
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
  const voiceReady = useSyncExternalStore(onVoicesChanged, hasIndonesianVoice, () => false);
  const voiceRef = useRef<CommentatorVoice | null>(null);
  const spoken = useRef({ started: false, upTo: -1, goals: 0, fulltime: false });
  useEffect(() => {
    const voice = new CommentatorVoice((talking) => audioRef.current?.duck(talking));
    voiceRef.current = voice;
    spoken.current = { started: false, upTo: -1, goals: 0, fulltime: false };
    return () => {
      voice.stop();
      voiceRef.current = null;
    };
  }, [round]);
  useEffect(() => {
    voiceRef.current?.setEnabled(sound && voiceOn);
  }, [sound, voiceOn, round]);
  useEffect(() => {
    const voice = voiceRef.current;
    const sp = spoken.current;
    if (!hud || !voice) return;
    const nameOf = (id: string) => playerFromSimId(info, id)?.name ?? null;
    if (!sp.started && voiceReady) {
      sp.started = true;
      if (hud.t < 5) voice.say(kickoffLine(info.home.name, info.away.name), 1);
    }
    if (hud.goals.length > sp.goals) {
      sp.goals = hud.goals.length;
      const g = hud.goals[hud.goals.length - 1];
      voice.say(goalShout(g.other === "own-goal" ? null : nameOf(g.player), info[g.team].name), 2);
    } else {
      // Dari kejadian baru, cukup yang terakhir: komentator tidak boleh tertinggal dari laga.
      const e = hud.feed.filter((x) => x.t > sp.upTo && (x.type === "shot" || x.type === "save" || x.type === "sub")).at(-1);
      const who = e && nameOf(e.player);
      if (e?.type === "save") voice.say(saveLine(info[e.team].name), 0);
      else if (e && who) voice.say(e.type === "sub" ? subLine(who, info[e.team].name) : shotLine(who), 0);
    }
    sp.upTo = hud.t;
    if (hud.phase === "fulltime" && !sp.fulltime) {
      sp.fulltime = true;
      voice.say(fulltimeLine(info.home.name, info.away.name, hud.score.home, hud.score.away), 2);
    }
  }, [hud, info, voiceReady]);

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
  function doSub(team: TeamId, outSimId: string, inProfileId: string): { out: string; in: string } | null {
    const squad = info[team].team.squad;
    const incoming = squad.find((p) => p.id === inProfileId);
    const outProfile = playerFromSimId(info, outSimId);
    const outPlayer = view.state.players.find((p) => p.id === outSimId);
    if (!incoming || !outProfile || !outPlayer) return null;
    const stamina = benchStaminaOf(incoming.id);
    if (!view.substitute(outSimId, toPlayerInput(incoming))) return null;
    view.setStamina(`${team}-${incoming.number}`, stamina);
    log.current.benchStamina.delete(incoming.id);
    log.current.benchStamina.set(outProfile.id, { stamina: outPlayer.stamina, since: view.state.t });
    setBenches((b) => ({ ...b, [team]: [...b[team].filter((id) => id !== incoming.id), outProfile.id] }));
    setRosterVersion((v) => v + 1);
    return { out: outProfile.name, in: incoming.name };
  }

  /** Pilih pemain cadangan terbaik untuk menggantikan pemain di posisi tertentu. */
  function bestBench(team: TeamId, outSimId: string): PlayerProfile | undefined {
    const out = view.state.players.find((p) => p.id === outSimId);
    const candidates = benches[team].map((id) => info[team].team.squad.find((p) => p.id === id)!).filter(Boolean);
    const keeper = out?.role === "GK";
    const fit = candidates.filter((p) => (p.position === "GK") === keeper);
    const pool = fit.length ? fit : candidates.filter((p) => p.position !== "GK");
    return pool.sort((a, b) => overall(b) * benchStaminaOf(b.id) - overall(a) * benchStaminaOf(a.id))[0];
  }

  useEffect(() => {
    onHudExtra.current = (d: HudData) => {
      // Stamina pemain cadangan untuk ditampilkan di panel pergantian.
      const values: Record<string, number> = {};
      for (const id of benches.home) values[id] = benchStaminaOf(id);
      setBenchStamina(values);

      // Lawan (AI) juga mengganti pemain yang kelelahan, paling sering sekali per 25 detik.
      if (d.phase !== "play" || d.t - log.current.lastAiSub < 25) return;
      const tired = d.onField.filter((p) => p.team === "away" && p.role !== "GK" && p.stamina < AI_SUB_STAMINA).sort((a, b) => a.stamina - b.stamina)[0];
      if (!tired) return;
      const sub = bestBench("away", tired.id);
      if (!sub || benchStaminaOf(sub.id) < 0.7) return;
      log.current.lastAiSub = d.t;
      doSub("away", tired.id, sub.id);
    };
  });

  // ---------------- Asisten Pelatih ----------------
  function pushMessage(m: Omit<CoachMessage, "id">) {
    setMessages((list) => [...list, { ...m, id: ++log.current.msgId }]);
  }

  function handleSubCommand(text: string): boolean {
    const cmd = parseSubCommand(text);
    if (!cmd) return false;
    pushMessage({ from: "pelatih", text });
    const home = view.state.players.filter((p) => p.team === "home");
    const out =
      cmd.outNumber === "capek"
        ? home.filter((p) => p.role !== "GK").sort((a, b) => a.stamina - b.stamina)[0]
        : home.find((p) => p.number === cmd.outNumber);
    if (!out) {
      pushMessage({ from: "asisten", text: `Nomor ${cmd.outNumber} sedang tidak bermain, Coach.` });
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
      ? benches.home.map((id) => info.home.team.squad.find((p) => p.id === id)!).find((p) => p?.number === cmd.inNumber)
      : bestBench("home", out.id);
    if (!incoming) {
      pushMessage({ from: "asisten", text: cmd.inNumber ? `Nomor ${cmd.inNumber} tidak ada di bangku cadangan, Coach.` : "Tidak ada pemain cadangan yang tersedia." });
      return true;
    }
    const done = doSub("home", out.id, incoming.id);
    pushMessage({
      from: "asisten",
      text: done ? `Siap Coach. ${done.out} keluar, ${done.in} masuk.` : "Pergantian gagal, coba lagi.",
    });
    if (done) log.current.instructions.push({ minute: minuteNow(), text, changes: `${done.out} diganti ${done.in}` });
    return true;
  }

  async function sendInstruction(text: string): Promise<boolean> {
    if (handleSubCommand(text)) return true;
    if (neural?.home) {
      pushMessage({ from: "pelatih", text });
      pushMessage({ from: "asisten", text: "Tim ini bermain dengan otaknya sendiri, Coach. Saya hanya bisa membantu mengganti pemain." });
      return true;
    }
    const s = view.state;
    setCoachError(null);
    setCoachLoading(true);
    pushMessage({ from: "pelatih", text });
    try {
      const result = await postJson<{ tactics: typeof s.tactics.home; changes: NonNullable<CoachMessage["changes"]>; reply: string }>("/api/coach", {
        instruction: text,
        teamId: info.home.team.id,
        rivalId: info.away.team.id,
        current: s.tactics.home,
        opponentId: setup.away.styleId,
        minute: Math.round((s.t / duration) * 40),
        score: { us: s.stats.home.goals, them: s.stats.away.goals },
      });
      view.setTactics("home", result.tactics);
      pushMessage({ from: "asisten", text: result.reply, changes: result.changes });
      log.current.instructions.push({
        minute: minuteNow(),
        text,
        changes: result.changes.map((c) => `${TACTIC_INFO[c.key].label} ${levelOf(c.from)} → ${levelOf(c.to)}`).join(", "),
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
    const askedAt = Date.now();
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
        // AI lokal kadang lambat; komentar yang sudah basi cukup ditampilkan, tidak dibacakan.
        if (Date.now() - askedAt < 12000) voiceRef.current?.say(r.text, 1);
      })
      .catch(() => setCommentary({ text: `Gol untuk ${info[goal.team].name}! ${scoreText}.`, team: goal.team }));
  }, [hud, info, duration]);

  useEffect(() => {
    if (!commentary) return;
    const timer = setTimeout(() => setCommentary(null), 9000);
    return () => clearTimeout(timer);
  }, [commentary]);

  const reported = useRef(false);
  useEffect(() => {
    if (!hud || hud.phase !== "fulltime" || !onFinish || reported.current) return;
    reported.current = true;
    const scorers = hud.goals.filter((g) => g.other !== "own-goal").map((g) => playerFromSimId(info, g.player)?.id);
    onFinish({ us: hud.score.home, them: hud.score.away, scorers: scorers.filter((id): id is string => !!id) });
  }, [hud, info, onFinish]);

  // ---------------- Analisis akhir laga ----------------
  useEffect(() => {
    if (!hud || hud.phase !== "fulltime" || log.current.analysisRequested) return;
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
      .catch(() => setAnalysis({ text: "Analisis tidak tersedia (asisten AI sedang tidak bisa dihubungi).", source: "kode" }));
  }, [hud, info, setup.away.styleId]);

  function rematch() {
    setHud(null);
    setMessages([]);
    setCommentary(null);
    setAnalysis(null);
    setBenches({ home: setup.home.bench, away: setup.away.bench });
    log.current = { instructions: [], goalsCommented: 0, analysisRequested: false, msgId: 0, lastAiSub: -999, benchStamina: new Map() };
    setControls((c) => ({ ...c, paused: false }));
    setRound((r) => r + 1);
  }

  const looks = useMemo(
    () => ({
      home: { teamId: info.home.team.id, shirt: info.home.shirt, shorts: info.home.shorts, socks: info.home.socks, keeperShirt: info.home.keeperShirt },
      away: { teamId: info.away.team.id, shirt: info.away.shirt, shorts: info.away.shorts, socks: info.away.socks, keeperShirt: info.away.keeperShirt },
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
          looks={looks}
          stadium={stadium}
          rosterVersion={rosterVersion}
        />
      </div>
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
        voiceReady={voiceReady}
        onSkipReplay={() => view.skipReplay()}
      />
      {hud && showSubs && hud.phase !== "fulltime" && (
        <SubsPanel info={info} hud={hud} bench={benchList} onSub={(outId, inId) => doSub("home", outId, inId)} onClose={() => setShowSubs(false)} />
      )}
      {hud && hud.phase !== "fulltime" && (
        <aside className={`absolute inset-x-2 bottom-[4.5rem] h-[55%] md:inset-x-auto md:bottom-24 md:right-5 md:top-5 md:block md:h-auto md:w-[360px] ${showCoach && !showSubs ? "" : "hidden"}`}>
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
      {guideOpen && (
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
