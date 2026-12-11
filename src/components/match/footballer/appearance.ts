// Penampilan pemain (kulit, rambut, wajah) diturunkan dari ID pemain:
// bervariasi antar pemain, tapi pemain yang sama selalu berwajah sama.

export type HairStyle = "cepak" | "keriting" | "botak" | "mohawk" | "gondrong" | "poni" | "cepol";
export type Eyes = "bulat" | "sipit" | "kecil";
export type Brows = "tebal" | "tipis" | "garang";
export type Mouth = "senyum" | "datar" | "nyengir";
export type FacialHair = "tidak" | "kumis" | "jenggot" | "brewok";

export interface Appearance {
  skin: string;
  hair: HairStyle;
  hairColor: string;
  eyes: Eyes;
  brows: Brows;
  mouth: Mouth;
  facialHair: FacialHair;
}

const SKIN = ["#f1c9a5", "#e0ac7e", "#c98e5d", "#a8693f", "#7f4a2a", "#5c3420"];
const HAIR_COLORS = ["#141414", "#141414", "#2b1a10", "#3b2416", "#5a3a22", "#8a5a2b", "#c9a15a"];
const HAIR: HairStyle[] = ["cepak", "cepak", "keriting", "botak", "mohawk", "gondrong", "poni", "cepol"];
const EYES: Eyes[] = ["bulat", "sipit", "kecil"];
const BROWS: Brows[] = ["tebal", "tipis", "garang"];
const MOUTH: Mouth[] = ["senyum", "datar", "nyengir"];
const FACIAL: FacialHair[] = ["tidak", "tidak", "tidak", "kumis", "jenggot", "brewok"];

/** Hash string sederhana (FNV-1a) → angka acak yang tetap. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function appearanceFor(playerId: string): Appearance {
  const h = hash(playerId);
  const pick = <T,>(list: T[], shift: number) => list[(h >>> shift) % list.length];
  return {
    skin: pick(SKIN, 0),
    hair: pick(HAIR, 3),
    hairColor: pick(HAIR_COLORS, 7),
    eyes: pick(EYES, 11),
    brows: pick(BROWS, 14),
    mouth: pick(MOUTH, 17),
    facialHair: pick(FACIAL, 20),
  };
}

/** Gambar fitur wajah (latar transparan) di kanvas, untuk ditempel di depan kepala. */
export function drawFace(a: Appearance): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const dark = "#1b1210";
  g.lineCap = "round";

  // Mata
  for (const x of [44, 84]) {
    g.fillStyle = "#ffffff";
    if (a.eyes === "bulat") {
      g.beginPath();
      g.ellipse(x, 58, 9, 8, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = dark;
      g.beginPath();
      g.arc(x + 1, 59, 4.5, 0, Math.PI * 2);
      g.fill();
    } else if (a.eyes === "sipit") {
      g.strokeStyle = dark;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(x - 8, 59);
      g.quadraticCurveTo(x, 54, x + 8, 59);
      g.stroke();
    } else {
      g.fillStyle = dark;
      g.beginPath();
      g.arc(x, 58, 4, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Alis
  g.strokeStyle = a.hairColor === "#c9a15a" ? "#7a5a2a" : dark;
  g.lineWidth = a.brows === "tebal" ? 6 : a.brows === "tipis" ? 2.5 : 5;
  for (const [x, dir] of [
    [44, 1],
    [84, -1],
  ]) {
    g.beginPath();
    if (a.brows === "garang") {
      g.moveTo(x - 10, 42 - dir * 3);
      g.lineTo(x + 10, 42 + dir * 3);
    } else {
      g.moveTo(x - 10, 44);
      g.quadraticCurveTo(x, 38, x + 10, 44);
    }
    g.stroke();
  }

  // Kumis / jenggot
  g.fillStyle = a.hairColor;
  g.globalAlpha = 0.9;
  if (a.facialHair === "kumis" || a.facialHair === "brewok") {
    g.beginPath();
    g.ellipse(64, 84, 18, 5, 0, 0, Math.PI * 2);
    g.fill();
  }
  if (a.facialHair === "jenggot" || a.facialHair === "brewok") {
    g.beginPath();
    g.moveTo(34, 86);
    g.quadraticCurveTo(64, a.facialHair === "brewok" ? 128 : 118, 94, 86);
    g.quadraticCurveTo(64, 104, 34, 86);
    g.fill();
  }
  g.globalAlpha = 1;

  // Mulut
  g.strokeStyle = "#6e2b22";
  g.lineWidth = 4;
  g.beginPath();
  if (a.mouth === "senyum") {
    g.moveTo(52, 92);
    g.quadraticCurveTo(64, 101, 76, 92);
    g.stroke();
  } else if (a.mouth === "datar") {
    g.moveTo(54, 95);
    g.lineTo(74, 95);
    g.stroke();
  } else {
    g.fillStyle = "#ffffff";
    g.moveTo(50, 90);
    g.quadraticCurveTo(64, 106, 78, 90);
    g.closePath();
    g.fill();
    g.stroke();
  }
  return c;
}
