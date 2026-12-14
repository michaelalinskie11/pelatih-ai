// Seragam pemain: warna, motif, lambang, sponsor, nama, dan nomor digambar di kanvas, lalu
// dikalikan dengan bayangan lipatan kain asli supaya terlihat seperti kain sungguhan.
// Koordinat memakai skala 0..1000 mengikuti tata letak UV avatar Rocketbox.

import { CanvasTexture, SRGBColorSpace } from "three";
import { crestUrl } from "@/game/crests";

export interface KitLook {
  teamId?: string;
  shirt: string;
  shorts: string;
  socks: string;
  boots: string;
  skin: string;
  keeper: boolean;
  gloves: string;
  number: number;
  name: string;
}

const SIZE = 1024;
const FONT = "'Barlow Condensed', 'Arial Narrow', sans-serif";

const SPONSORS: Record<string, string> = {
  bakso: "KUAH+",
  rendang: "SANTAN AIR",
  esteh: "GULA CAIR",
  kerupuk: "KALENG.ID",
  cilok: "SAUSKU",
  sambal: "LEVEL 10",
};

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const isLight = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return r * 0.299 + g * 0.587 + b * 0.114 > 150;
};
const tone = (hex: string, k: number) => `rgb(${rgb(hex).map((v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))))).join()})`;

const images = new Map<string, Promise<HTMLImageElement>>();
function loadImage(url: string): Promise<HTMLImageElement> {
  let p = images.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
    p.catch(() => images.delete(url));
    images.set(url, p);
  }
  return p;
}

type G = CanvasRenderingContext2D;

/** Motif khas tiap klub, hanya di badan dan lengan baju. */
function pattern(g: G, look: KitLook, trim: string) {
  const dark = tone(look.shirt, -0.2);
  const light = tone(look.shirt, 0.14);
  g.save();
  g.beginPath();
  g.rect(232, 78, 536, 765);
  g.clip();
  const id = look.keeper ? "kiper" : look.teamId;
  if (id === "cilok") {
    g.fillStyle = dark;
    for (let x = 372; x < 640; x += 64) g.fillRect(x, 78, 32, 765);
  } else if (id === "rendang") {
    // Anak panah samar, seperti daging dianyam.
    g.strokeStyle = dark;
    g.lineWidth = 16;
    for (let y = -40; y < 900; y += 46) {
      g.beginPath();
      g.moveTo(232, y);
      g.lineTo(500, y + 90);
      g.lineTo(768, y);
      g.stroke();
    }
  } else if (id === "esteh") {
    g.strokeStyle = light;
    g.lineWidth = 20;
    for (let y = 70; y < 860; y += 52) {
      g.beginPath();
      for (let x = 232; x <= 768; x += 8) g.lineTo(x, y + Math.sin(x * 0.045) * 11);
      g.stroke();
    }
  } else if (id === "kerupuk") {
    g.fillStyle = trim;
    for (const y of [235, 690]) {
      g.beginPath();
      for (let x = 340; x <= 660; x += 20) g.lineTo(x, y + ((x / 20) % 2 ? -12 : 12));
      for (let x = 660; x >= 340; x -= 20) g.lineTo(x, y + 40 + ((x / 20) % 2 ? -12 : 12));
      g.fill();
    }
  } else if (id === "bakso") {
    // Deretan bola yang makin rapat ke bawah.
    g.fillStyle = dark;
    for (let row = 0; row < 8; row++)
      for (let x = 352; x < 660; x += 34) {
        const r = 12 - row * 1.4;
        for (const y of [800 - row * 30, 118 + row * 30]) {
          g.beginPath();
          g.arc(x + (row % 2) * 17, y, r, 0, Math.PI * 2);
          g.fill();
        }
      }
  } else if (id === "sambal") {
    g.fillStyle = dark;
    g.beginPath();
    g.moveTo(340, 480);
    g.lineTo(660, 700);
    g.lineTo(660, 850);
    g.lineTo(340, 850);
    g.moveTo(340, 80);
    g.lineTo(660, 80);
    g.lineTo(660, 300);
    g.lineTo(340, 200);
    g.fill();
  } else {
    g.strokeStyle = dark;
    g.lineWidth = 5;
    for (let y = 80; y < 850; y += 36)
      for (let x = 232; x < 780; x += 42) {
        g.beginPath();
        for (let k = 0; k <= 6; k++) g.lineTo(x + ((y / 36) % 2 ? 21 : 0) + Math.cos((k * Math.PI) / 3 + 0.52) * 19, y + Math.sin((k * Math.PI) / 3 + 0.52) * 19);
        g.stroke();
      }
  }
  g.restore();
}

function lettering(g: G, text: string, x: number, y: number, size: number, color: string, opts: { flip?: boolean; width?: number; weight?: number } = {}) {
  g.save();
  g.translate(x, y);
  if (opts.flip) g.rotate(Math.PI);
  g.font = `${opts.weight ?? 800} ${size}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = color;
  g.fillText(text, 0, 0, opts.width);
  g.restore();
}

/** Nama punggung: kata terakhir, seperti jersey sungguhan ("Vini Cabe Jr." → "CABE JR."). */
export function backName(name: string): string {
  const words = name.toUpperCase().split(" ");
  const tail = words.at(-1) === "JR." ? words.slice(-2) : words.slice(-1);
  return tail.join(" ");
}

function paint(g: G, look: KitLook, shade: HTMLImageElement, crest: HTMLImageElement | null) {
  const ink = isLight(look.shirt) ? "#14161c" : "#ffffff";
  // Aksen: warna celana, kecuali terlalu mirip dengan baju.
  const far = rgb(look.shirt).reduce((s, v, i) => s + Math.abs(v - rgb(look.shorts)[i]), 0) > 120;
  const trim = far ? look.shorts : ink;
  g.setTransform(SIZE / 1000, 0, 0, SIZE / 1000, 0, 0);
  g.fillStyle = look.shirt;
  g.fillRect(0, 0, 1000, 1000);
  pattern(g, look, trim);

  // Manset dan kerah
  g.fillStyle = trim;
  g.fillRect(232, 300, 46, 330);
  g.fillRect(722, 300, 46, 330);
  g.beginPath();
  g.ellipse(500, 478, 52, 38, 0, 0, Math.PI * 2);
  g.fill();

  // Celana
  g.fillStyle = look.shorts;
  for (const [x, w] of [[0, 288], [712, 288], [284, 35], [682, 34]]) g.fillRect(x, 0, w, w > 100 ? 213 : 300);
  g.fillStyle = look.shirt;
  g.fillRect(0, 186, 288, 12);
  g.fillRect(712, 186, 288, 12);

  // Kulit (lutut & lengan), atau lengan panjang dan sarung tangan untuk kiper
  g.fillStyle = look.skin;
  g.fillRect(0, 213, 284, 99);
  g.fillRect(716, 213, 284, 99);
  for (const x of [0, 702]) {
    g.fillStyle = look.keeper ? look.shirt : look.skin;
    g.fillRect(x, 632, 298, 368);
    g.fillRect(x ? x + 68 : x, 585, 230, 47);
    if (look.keeper) {
      g.fillStyle = look.gloves;
      g.fillRect(x, 838, 298, 162);
      g.fillStyle = look.boots;
      g.fillRect(x, 838, 298, 12);
    }
  }

  // Kaus kaki
  for (const x of [0, 738]) {
    g.fillStyle = look.socks;
    g.fillRect(x, 312, 262, 262);
    g.fillStyle = isLight(look.socks) ? tone(look.socks, -0.45) : "#ffffff";
    g.fillRect(x, 352, 262, 10);
    g.fillRect(x, 370, 262, 10);
  }

  // Sepatu
  g.fillStyle = look.boots;
  for (const flip of [false, true]) {
    const at = (x: number) => (flip ? 1000 - x : x);
    g.beginPath();
    for (const [x, y] of [[238, 690], [325, 690], [325, 858], [402, 858], [402, 1000], [205, 1000], [222, 940], [238, 900]]) g.lineTo(at(x), y);
    g.fill();
  }

  // Dada: lambang, sponsor, nomor kecil. Punggung: nama dan nomor (terbalik di peta tekstur).
  if (crest) g.drawImage(crest, 534, 552, 46, 52);
  lettering(g, SPONSORS[look.teamId ?? ""] ?? "LIGA JAJANAN", 500, 648, 46, ink, { width: 190 });
  lettering(g, String(look.number), 452, 580, 40, ink);
  lettering(g, backName(look.name), 500, 372, 40, ink, { flip: true, width: 190, weight: 700 });
  lettering(g, String(look.number), 500, 268, 168, ink, { flip: true });
  const inkShorts = isLight(look.shorts) ? "#14161c" : "#ffffff";
  lettering(g, String(look.number), 172, 150, 46, inkShorts);

  // Lipatan kain, kulit, dan sol sepatu
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "multiply";
  g.drawImage(shade, 0, 0, SIZE, SIZE);
  g.globalCompositeOperation = "source-over";
}

/** Tekstur seragam. Langsung bisa dipakai; gambarnya menyusul begitu bahan-bahannya termuat. */
export function makeKitTexture(look: KitLook): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const g = c.getContext("2d")!;
  g.fillStyle = look.shirt;
  g.fillRect(0, 0, SIZE, SIZE);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 8;
  Promise.all([loadImage("/models/manusia/seragam-bayangan.webp"), look.teamId ? loadImage(crestUrl(look.teamId)).catch(() => null) : null, document.fonts?.ready])
    .then(([shade, crest]) => {
      paint(g, look, shade, crest);
      tex.needsUpdate = true;
    })
    .catch(() => {});
  return tex;
}
