"use client";

// Lobi derby online: tuan rumah membuat kode undangan, tamu membalas dengan kode balasan.
// Kode ditukar lewat chat apa saja (WhatsApp, Discord); setelah itu kedua browser tersambung langsung.

import { useEffect, useRef, useState } from "react";
import Crest from "@/components/Crest";
import TopBar from "@/components/menu/TopBar";
import { DURATIONS, type MatchSetup, STADIUMS } from "@/game/setup";
import { TEAMS, teamById } from "@/game/teams";
import { derbySetup, type GuestMeta, type HostMeta } from "@/online/derby";
import { PeerLink } from "@/online/link";
import type { Role } from "@/online/lockstep";

export interface DerbyStart {
  setup: MatchSetup;
  seed: number;
  link: PeerLink;
  role: Role;
}

type Step =
  | { s: "pilih" }
  | { s: "tuan-rumah"; code?: string; link?: PeerLink; busy?: boolean }
  | {
      s: "tamu";
      invite?: HostMeta;
      reply?: (m: GuestMeta) => Promise<string>;
      link?: PeerLink;
      code?: string;
      busy?: boolean;
    };

function TeamPicker({
  value,
  onChange,
  taken,
}: {
  value: string;
  onChange: (id: string) => void;
  taken?: string;
}) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {TEAMS.map((t) => (
        <button
          key={t.id}
          disabled={t.id === taken}
          onClick={() => onChange(t.id)}
          aria-pressed={t.id === value}
          className={`glass flex flex-col items-center gap-1 px-2 py-3 transition disabled:opacity-25 ${t.id === value ? "" : "opacity-70 hover:opacity-100"}`}
          style={
            t.id === value
              ? { boxShadow: `inset 0 -4px 0 ${t.accent}` }
              : undefined
          }
        >
          <Crest teamId={t.id} size={44} />
          <span className="font-display text-center text-sm font-bold uppercase leading-tight">
            {t.name}
          </span>
        </button>
      ))}
    </div>
  );
}

function CodeBox({ code, label }: { code: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-2">
      <div className="font-display text-sm font-bold uppercase tracking-[0.2em] text-signal">
        {label}
      </div>
      <textarea
        readOnly
        value={code}
        rows={3}
        onFocus={(e) => e.currentTarget.select()}
        aria-label={label}
        className="w-full resize-none break-all bg-ink/70 p-3 font-mono text-xs text-paper/80 outline-none ring-1 ring-white/10"
      />
      <button
        onClick={async () => {
          await navigator.clipboard.writeText(code).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        }}
        className="font-display cut-both justify-self-start bg-signal px-6 py-2 text-lg font-bold uppercase text-ink"
      >
        {copied ? "Tersalin!" : "Salin kode"}
      </button>
    </div>
  );
}

const pasteBox =
  "w-full resize-none bg-ink/70 p-3 font-mono text-xs outline-none ring-1 ring-white/15 focus:ring-signal";
const bigButton =
  "font-display cut-both justify-self-start bg-signal px-8 py-3 text-xl font-bold uppercase text-ink disabled:opacity-50";

export default function DerbyLobby({
  onHome,
  onStart,
}: {
  onHome: () => void;
  onStart: (d: DerbyStart) => void;
}) {
  const [step, setStep] = useState<Step>({ s: "pilih" });
  const [team, setTeam] = useState(TEAMS[0].id);
  const [minutes, setMinutes] = useState(4);
  const [stadium, setStadium] = useState(STADIUMS[0].id);
  const [paste, setPaste] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const started = useRef(false);
  const hostMeta = useRef<HostMeta | null>(null);

  // Tutup sambungan yang belum dipakai jika pemain kembali ke menu.
  const linkRef = useRef<PeerLink | null>(null);
  useEffect(
    () => () => {
      if (!started.current) linkRef.current?.close();
    },
    [],
  );

  const link = step.s !== "pilih" ? step.link : undefined;
  useEffect(() => {
    if (!link) return;
    linkRef.current = link;
    const timer = setTimeout(() => setSlow(true), 15000);
    // Tamu: mulai begitu tuan rumah mengirim susunan laga.
    const offMessage = link.onMessage((w) => {
      if (w.k === "setup" && !started.current) {
        started.current = true;
        onStart({ setup: w.setup, seed: w.seed, link, role: "guest" });
      }
    });
    return () => {
      clearTimeout(timer);
      offMessage();
    };
  }, [link, onStart]);

  async function createRoom() {
    setError(null);
    setStep({ s: "tuan-rumah", busy: true });
    try {
      const meta: HostMeta = { v: 1, team, minutes, stadium };
      hostMeta.current = meta;
      const { link, code } = await PeerLink.host(meta);
      setStep({ s: "tuan-rumah", link, code });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep({ s: "tuan-rumah" });
    }
  }

  async function acceptReply() {
    if (step.s !== "tuan-rumah" || !step.link || !hostMeta.current) return;
    setError(null);
    try {
      const guest = await step.link.accept<GuestMeta>(paste);
      const l = step.link;
      const begin = () => {
        if (started.current) return;
        started.current = true;
        const setup = derbySetup(hostMeta.current!, guest);
        const seed = Math.floor(Math.random() * 1e6);
        l.send({ k: "setup", setup, seed });
        onStart({ setup, seed, link: l, role: "host" });
      };
      if (l.status === "tersambung") begin();
      else {
        setStep({ ...step, busy: true });
        l.onStatus((st) => {
          if (st === "tersambung") begin();
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function readInvite() {
    setError(null);
    try {
      const { link, meta, reply } = await PeerLink.join<HostMeta, GuestMeta>(
        paste,
      );
      setPaste("");
      setTeam(TEAMS.find((t) => t.id !== meta.team)!.id);
      setStep({ s: "tamu", invite: meta, reply, link });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function makeReply() {
    if (step.s !== "tamu" || !step.reply) return;
    setStep({ ...step, busy: true });
    const code = await step.reply({ v: 1, team });
    setStep({ ...step, busy: false, code });
  }

  const card = "glass grid gap-5 p-5 md:p-7";
  const invite = step.s === "tamu" ? step.invite : undefined;
  const waiting =
    step.s === "tamu"
      ? !!step.code
      : step.s === "tuan-rumah" && !!step.busy && !!step.code;
  return (
    <div className="fixed inset-0 overflow-y-auto bg-ink">
      <TopBar />
      <main className="mx-auto grid max-w-3xl gap-6 px-5 pb-10 pt-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="font-display text-sm font-bold uppercase tracking-[0.3em] text-signal">
              Derby online
            </div>
            <h1 className="font-display text-5xl font-extrabold uppercase leading-none">
              Lawan temanmu
            </h1>
            <p className="mt-2 max-w-xl text-paper/75">
              Dua pelatih, dua perangkat, satu laga. Tukar dua kode lewat chat,
              lalu kalian tersambung langsung tanpa akun.
            </p>
          </div>
          <button
            onClick={onHome}
            className="font-display px-3 py-2 text-lg font-semibold uppercase text-muted hover:text-paper"
          >
            Kembali
          </button>
        </div>

        {step.s === "pilih" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              onClick={() => setStep({ s: "tuan-rumah" })}
              className="cut-right bg-signal px-6 py-5 text-left text-ink transition hover:brightness-110"
            >
              <div className="font-display text-3xl font-extrabold uppercase leading-none">
                Buat ruang
              </div>
              <p className="mt-1.5 leading-snug">
                Kamu tuan rumah: pilih tim dan stadion, lalu kirim kode undangan
                ke temanmu.
              </p>
            </button>
            <button
              onClick={() => setStep({ s: "tamu" })}
              className="glass px-6 py-5 text-left transition hover:bg-white/15"
            >
              <div className="font-display text-3xl font-extrabold uppercase leading-none">
                Gabung
              </div>
              <p className="mt-1.5 leading-snug text-paper/75">
                Temanmu sudah mengirim kode undangan? Tempel di sini.
              </p>
            </button>
          </div>
        )}

        {step.s === "tuan-rumah" && !step.code && (
          <div className={card}>
            <div className="font-display text-2xl font-bold uppercase">
              1. Pilih timmu
            </div>
            <TeamPicker value={team} onChange={setTeam} />
            <div className="flex flex-wrap gap-6">
              <div>
                <div className="font-display text-sm font-bold uppercase tracking-[0.2em] text-paper/60">
                  Lama laga
                </div>
                <div className="mt-1 flex">
                  {DURATIONS.map((m) => (
                    <button
                      key={m}
                      onClick={() => setMinutes(m)}
                      className={`font-display px-4 py-2 text-lg font-bold uppercase ${m === minutes ? "bg-signal text-ink" : "glass"}`}
                    >
                      {m} menit
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="font-display text-sm font-bold uppercase tracking-[0.2em] text-paper/60">
                  Stadion
                </div>
                <div className="mt-1 flex flex-wrap">
                  {STADIUMS.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setStadium(s.id)}
                      className={`font-display px-4 py-2 text-lg font-bold uppercase ${s.id === stadium ? "bg-signal text-ink" : "glass"}`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <button
              disabled={step.busy}
              onClick={createRoom}
              className={bigButton}
            >
              {step.busy ? "Menyiapkan..." : "Buat kode undangan"}
            </button>
          </div>
        )}

        {step.s === "tuan-rumah" && step.code && (
          <div className={card}>
            <div className="font-display text-2xl font-bold uppercase">
              2. Kirim kode ini ke temanmu
            </div>
            <CodeBox code={step.code} label="Kode undangan" />
            <div className="font-display text-2xl font-bold uppercase">
              3. Tempel kode balasan darinya
            </div>
            <textarea
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              rows={3}
              placeholder="PAI1...."
              aria-label="Kode balasan"
              className={pasteBox}
            />
            <button
              disabled={!paste.trim() || step.busy}
              onClick={acceptReply}
              className={bigButton}
            >
              {step.busy ? "Menyambungkan..." : "Sambungkan & mulai"}
            </button>
          </div>
        )}

        {step.s === "tamu" && !invite && (
          <div className={card}>
            <div className="font-display text-2xl font-bold uppercase">
              1. Tempel kode undangan
            </div>
            <textarea
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              rows={3}
              placeholder="PAI1...."
              aria-label="Kode undangan"
              className={pasteBox}
            />
            <button
              disabled={!paste.trim()}
              onClick={readInvite}
              className={bigButton}
            >
              Lanjut
            </button>
          </div>
        )}

        {step.s === "tamu" && invite && !step.code && (
          <div className={card}>
            <div className="flex items-center gap-3">
              <Crest teamId={invite.team} size={48} />
              <p className="text-lg leading-snug">
                <b>{teamById(invite.team).name}</b> mengundangmu: laga{" "}
                {invite.minutes} menit di{" "}
                {STADIUMS.find((s) => s.id === invite.stadium)?.name ??
                  "stadion"}
                .
              </p>
            </div>
            <div className="font-display text-2xl font-bold uppercase">
              2. Pilih timmu
            </div>
            <TeamPicker value={team} onChange={setTeam} taken={invite.team} />
            <button
              disabled={step.busy}
              onClick={makeReply}
              className={bigButton}
            >
              {step.busy ? "Menyiapkan..." : "Buat kode balasan"}
            </button>
          </div>
        )}

        {step.s === "tamu" && step.code && (
          <div className={card}>
            <div className="font-display text-2xl font-bold uppercase">
              3. Kirim kode balasan ini
            </div>
            <CodeBox code={step.code} label="Kode balasan" />
            <p className="text-paper/75">
              Laga dimulai otomatis begitu temanmu menempelkan kode ini.
            </p>
          </div>
        )}

        {slow && waiting && (
          <p className="border-l-4 border-signal bg-panel px-4 py-3 text-sm leading-relaxed">
            Belum tersambung juga? Sebagian jaringan (Wi-Fi kampus atau kantor,
            sebagian data seluler) memblokir sambungan langsung antar-perangkat.
            Coba pakai Wi-Fi yang sama, atau salah satu memakai hotspot HP, lalu
            buat kode baru.
          </p>
        )}
        {error && (
          <p className="border-l-4 border-[#e5312b] bg-panel px-4 py-3 text-sm">
            {error}
          </p>
        )}
      </main>
    </div>
  );
}
