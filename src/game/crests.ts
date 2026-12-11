// Lambang klub Liga Jajanan, digambar sendiri sebagai SVG (tanpa aset luar).
// Satu sumber dipakai di menu, HUD, dan tekstur 3D di stadion.

import { teamById, type TeamProfile } from "./teams";

const OUT = "#0b0f19";

/** Bentuk perisai dasar (viewBox 0 0 100 112). */
const SHAPES = {
  shield: "M50 4 L94 16 L94 52 C94 80 74 98 50 108 C26 98 6 80 6 52 L6 16 Z",
  round: "M50 6 A47 47 0 1 1 49.9 6 Z",
  badge: "M14 6 L86 6 L94 20 L94 66 C94 88 70 104 50 108 C30 104 6 88 6 66 L6 20 Z",
  crown: "M50 18 A44 44 0 1 1 49.9 18 Z",
};

interface Design {
  shape: keyof typeof SHAPES;
  /** Warna dasar, warna kedua, warna ikon. */
  base: string;
  second: string;
  icon: string;
  art: (c: Design) => string;
}

// --- Ikon makanan -----------------------------------------------------------

const baksoArt = (c: Design) => `
  <path d="M22 62 L78 62 C76 80 64 88 50 88 C36 88 24 80 22 62 Z" fill="${c.icon}" stroke="${OUT}" stroke-width="3"/>
  <circle cx="38" cy="56" r="10" fill="#8a5a3c" stroke="${OUT}" stroke-width="3"/>
  <circle cx="62" cy="56" r="10" fill="#8a5a3c" stroke="${OUT}" stroke-width="3"/>
  <circle cx="50" cy="48" r="11" fill="#9b6745" stroke="${OUT}" stroke-width="3"/>
  <circle cx="46" cy="44" r="3" fill="#ffffff" opacity="0.55"/>
  <path d="M40 34 C36 28 44 24 40 18 M52 32 C48 26 56 22 52 16 M64 34 C60 28 68 24 64 18" fill="none" stroke="${c.icon}" stroke-width="3" stroke-linecap="round"/>`;

const rendangArt = (c: Design) => `
  <path d="M26 22 L34 6 L42 18 L50 2 L58 18 L66 6 L74 22 Z" fill="${c.icon}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M30 66 L44 48 L62 52 L72 70 L56 84 L36 82 Z" fill="#5a2a1a" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M40 62 L52 58 M48 72 L62 66" stroke="#8b4a2b" stroke-width="3" stroke-linecap="round"/>
  <path d="M66 44 C74 38 80 42 78 50 C72 50 68 48 66 44 Z" fill="#3f9a4a" stroke="${OUT}" stroke-width="2.5"/>`;

const estehArt = (c: Design) => `
  <path d="M32 32 L68 32 L63 92 L37 92 Z" fill="#c9762b" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M33 42 L67 42" stroke="#e7a25c" stroke-width="3"/>
  <rect x="38" y="48" width="10" height="10" fill="#e8f6ff" stroke="${OUT}" stroke-width="2" transform="rotate(-12 43 53)"/>
  <rect x="52" y="60" width="10" height="10" fill="#e8f6ff" stroke="${OUT}" stroke-width="2" transform="rotate(10 57 65)"/>
  <path d="M58 36 L66 12 L76 12" fill="none" stroke="${c.icon}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M58 36 L66 12 L76 12" fill="none" stroke="${OUT}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;

function kerupukArt(c: Design) {
  // Kerupuk bergerigi: lingkaran dengan tepi bergelombang.
  const pts: string[] = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r = 30 + (i % 2 ? 3.5 : -1.5);
    pts.push(`${(50 + Math.cos(a) * r).toFixed(1)},${(58 + Math.sin(a) * r).toFixed(1)}`);
  }
  const dots = [
    [40, 50],
    [58, 46],
    [50, 64],
    [64, 66],
    [36, 68],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#d89a2b"/>`)
    .join("");
  return `<polygon points="${pts.join(" ")}" fill="${c.icon}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>${dots}`;
}

const cilokArt = (c: Design) => `
  <path d="M24 86 L78 26" stroke="#c9a46b" stroke-width="5" stroke-linecap="round"/>
  <path d="M24 86 L78 26" stroke="${OUT}" stroke-width="1.2" stroke-linecap="round"/>
  <circle cx="40" cy="68" r="11" fill="#efe4cf" stroke="${OUT}" stroke-width="3"/>
  <circle cx="54" cy="53" r="11" fill="#efe4cf" stroke="${OUT}" stroke-width="3"/>
  <circle cx="68" cy="38" r="10" fill="#efe4cf" stroke="${OUT}" stroke-width="3"/>
  <path d="M34 66 C40 70 46 66 46 62 M48 51 C54 55 60 51 60 47" fill="none" stroke="#c23b22" stroke-width="3" stroke-linecap="round"/>
  <path d="M26 30 L29 37 L36 38 L31 43 L32 50 L26 46 L20 50 L21 43 L16 38 L23 37 Z" fill="${c.icon}" stroke="${OUT}" stroke-width="2"/>`;

const sambalArt = (c: Design) => `
  <path d="M30 40 C26 64 40 86 66 90 C72 90 72 84 66 82 C50 76 44 60 46 42 Z" fill="${c.icon}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M36 50 C36 62 42 72 52 78" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.5"/>
  <path d="M28 40 C30 32 44 32 48 40 Z" fill="#2c6b2f" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M38 34 C38 26 42 20 50 18" fill="none" stroke="#2c6b2f" stroke-width="4" stroke-linecap="round"/>
  <path d="M66 22 C60 30 68 34 64 42 C72 38 76 30 70 22 C70 28 68 28 66 22 Z" fill="#ff8a1f" stroke="${OUT}" stroke-width="2"/>`;

const DESIGNS: Record<string, Design> = {
  bakso: { shape: "round", base: "#e8742a", second: "#f4ead8", icon: "#f4ead8", art: baksoArt },
  rendang: { shape: "crown", base: "#a3242b", second: "#f6efe0", icon: "#d9a521", art: rendangArt },
  esteh: { shape: "shield", base: "#3e8e5a", second: "#f1e6c8", icon: "#e63946", art: estehArt },
  kerupuk: { shape: "round", base: "#151515", second: "#e9c03b", icon: "#f7dc8a", art: kerupukArt },
  cilok: { shape: "badge", base: "#2a1b4a", second: "#7b4fc9", icon: "#f06aa8", art: cilokArt },
  sambal: { shape: "shield", base: "#2f7d3b", second: "#151515", icon: "#d7262b", art: sambalArt },
};

export function crestSvg(team: TeamProfile): string {
  const d = DESIGNS[team.id] ?? DESIGNS.bakso;
  const path = SHAPES[d.shape];
  // Cincin dalam berwarna kedua + isi warna dasar, lalu ikon dan singkatan tim.
  const inner = `<path d="${path}" fill="${d.base}" stroke="${d.second}" stroke-width="7" transform="translate(50 56) scale(0.86) translate(-50 -56)"/>`;
  const label =
    d.shape === "round" || d.shape === "crown"
      ? `<text x="50" y="${d.shape === "crown" ? 104 : 100}" text-anchor="middle" font-family="'Barlow Condensed', Arial Narrow, sans-serif" font-weight="800" font-size="13" fill="${d.second}" letter-spacing="1.5">${team.short}</text>`
      : `<text x="50" y="100" text-anchor="middle" font-family="'Barlow Condensed', Arial Narrow, sans-serif" font-weight="800" font-size="12" fill="${d.second}" letter-spacing="1.5">${team.short}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 112">
  <path d="${path}" fill="${OUT}"/>
  <path d="${path}" fill="${d.second}" transform="translate(50 56) scale(0.95) translate(-50 -56)"/>
  ${inner}
  ${d.art(d)}
  ${label}
</svg>`;
}

const cache = new Map<string, string>();

/** Data URL lambang, aman dipakai di <img> maupun sebagai tekstur. */
export function crestUrl(teamId: string): string {
  let url = cache.get(teamId);
  if (!url) {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(crestSvg(teamById(teamId)))}`;
    cache.set(teamId, url);
  }
  return url;
}
