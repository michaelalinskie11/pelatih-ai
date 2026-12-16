// Sambungan langsung antar-browser (WebRTC data channel) tanpa server milik kita.
// Kedua pemain bertukar "kode undangan" dan "kode balasan" lewat chat; isinya deskripsi
// sambungan (SDP) yang dikompres. Server STUN publik hanya dipakai untuk mengetahui alamat
// jaringan masing-masing; isi laga tidak pernah lewat server mana pun.

import type { Wire } from "./lockstep";

const ICE: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];
const PREFIX = "PAI1.";

export type LinkStatus = "menunggu" | "tersambung" | "terputus";

async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
const toB64 = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const fromB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
    c.charCodeAt(0),
  );

/** Objek -> kode teks pendek yang aman ditempel di chat. */
export async function encodeCode(obj: unknown): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  return PREFIX + toB64(await pipe(raw, new CompressionStream("deflate-raw")));
}
export async function decodeCode<T>(code: string): Promise<T> {
  const clean = code.trim().replace(/\s+/g, "");
  if (!clean.startsWith(PREFIX))
    throw new Error(
      "Kode tidak dikenali. Salin kode dari temanmu secara utuh.",
    );
  try {
    const bytes = await pipe(
      fromB64(clean.slice(PREFIX.length)),
      new DecompressionStream("deflate-raw"),
    );
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    throw new Error(
      "Kode rusak atau terpotong. Minta temanmu menyalinnya lagi.",
    );
  }
}

/** Tunggu sampai semua alamat jaringan terkumpul (paling lama beberapa detik). */
function gathered(pc: RTCPeerConnection, ms = 4000) {
  return new Promise<void>((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const done = () => {
      if (pc.iceGatheringState !== "complete") return;
      pc.removeEventListener("icegatheringstatechange", done);
      resolve();
    };
    pc.addEventListener("icegatheringstatechange", done);
    setTimeout(resolve, ms);
  });
}

export class PeerLink {
  private pc = new RTCPeerConnection({ iceServers: ICE });
  private channel: RTCDataChannel | null = null;
  private listeners = new Set<(w: Wire) => void>();
  private statusListeners = new Set<(s: LinkStatus) => void>();
  status: LinkStatus = "menunggu";

  private constructor() {
    this.pc.addEventListener("connectionstatechange", () => {
      if (
        ["failed", "closed", "disconnected"].includes(this.pc.connectionState)
      )
        this.setStatus("terputus");
    });
  }

  private setStatus(s: LinkStatus) {
    if (this.status === s || this.status === "terputus") return;
    this.status = s;
    for (const f of this.statusListeners) f(s);
  }

  private attach(ch: RTCDataChannel) {
    this.channel = ch;
    ch.onopen = () => this.setStatus("tersambung");
    ch.onclose = () => this.setStatus("terputus");
    ch.onmessage = (e) => {
      const w = JSON.parse(e.data as string) as Wire;
      for (const f of this.listeners) f(w);
    };
    if (ch.readyState === "open") this.setStatus("tersambung");
  }

  /** Tuan rumah: buat ruang. `meta` ikut di dalam kode undangan (misalnya tim dan lama laga). */
  static async host<M>(meta: M): Promise<{ link: PeerLink; code: string }> {
    const link = new PeerLink();
    link.attach(link.pc.createDataChannel("derby", { ordered: true }));
    await link.pc.setLocalDescription(await link.pc.createOffer());
    await gathered(link.pc);
    return {
      link,
      code: await encodeCode({ sdp: link.pc.localDescription!.sdp, meta }),
    };
  }

  /** Tamu: baca kode undangan. Kode balasan dibuat setelah tamu memilih timnya. */
  static async join<M, R>(
    code: string,
  ): Promise<{ link: PeerLink; meta: M; reply: (meta: R) => Promise<string> }> {
    const offer = await decodeCode<{ sdp: string; meta: M }>(code);
    const link = new PeerLink();
    link.pc.addEventListener("datachannel", (e) => link.attach(e.channel));
    await link.pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
    return {
      link,
      meta: offer.meta,
      reply: async (meta: R) => {
        await link.pc.setLocalDescription(await link.pc.createAnswer());
        await gathered(link.pc);
        return encodeCode({ sdp: link.pc.localDescription!.sdp, meta });
      },
    };
  }

  /** Tuan rumah: tempel kode balasan tamu. Mengembalikan `meta` dari tamu. */
  async accept<R>(code: string): Promise<R> {
    const answer = await decodeCode<{ sdp: string; meta: R }>(code);
    await this.pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    return answer.meta;
  }

  send(w: Wire) {
    if (this.channel?.readyState === "open")
      this.channel.send(JSON.stringify(w));
  }
  onMessage(f: (w: Wire) => void) {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }
  onStatus(f: (s: LinkStatus) => void) {
    this.statusListeners.add(f);
    return () => this.statusListeners.delete(f);
  }
  close() {
    this.send({ k: "keluar" });
    this.channel?.close();
    this.pc.close();
  }
}
