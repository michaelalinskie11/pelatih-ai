// Kartu momen: foto dari kamera siaran saat gol, diolah menjadi kartu bergaya komik yang siap
// dibagikan (1080 x 1350, ukuran unggahan media sosial).

import { crestUrl } from "@/game/crests";

export interface Moment {
  /** Foto JPEG dari layar 3D. */
  photo: string;
  kind: "gol" | "akhir";
  team: { name: string; short: string; id: string; color: string };
  /** Tuan rumah dan tamu, untuk papan skor (urutannya sama dengan `score`). */
  home: { name: string; id: string };
  away: { name: string; id: string };
  scorer: string | null;
  minute: string;
  score: string;
}

const W = 1080;
const H = 1350;
const INK = "#0b0d14";

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

function comicFont() {
  return (
    getComputedStyle(document.documentElement)
      .getPropertyValue("--font-comic")
      .trim() || "Impact"
  );
}
function displayFont() {
  return (
    getComputedStyle(document.documentElement)
      .getPropertyValue("--font-display")
      .trim() || "Arial Narrow"
  );
}

/** Teks bertinta tebal dengan bayangan, seperti huruf komik. */
function inked(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  maxWidth?: number,
) {
  g.font = `${size}px ${comicFont()}, Impact, sans-serif`;
  g.lineJoin = "round";
  g.lineWidth = size * 0.14;
  g.strokeStyle = INK;
  g.fillStyle = INK;
  g.fillText(text, x + size * 0.07, y + size * 0.07, maxWidth);
  g.strokeText(text, x, y, maxWidth);
  g.fillStyle = fill;
  g.fillText(text, x, y, maxWidth);
}

/** Gambar kartu dan kembalikan sebagai JPEG data URL. */
export async function drawMomentCard(m: Moment): Promise<string> {
  await document.fonts?.ready;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;

  // Latar: warna tim, sinar dari tengah, titik cetak.
  g.fillStyle = m.team.color;
  g.fillRect(0, 0, W, H);
  g.save();
  g.translate(W / 2, H * 0.42);
  g.fillStyle = "rgba(255,255,255,0.13)";
  for (let i = 0; i < 36; i += 2) {
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 1400, (i / 36) * Math.PI * 2, ((i + 1) / 36) * Math.PI * 2);
    g.fill();
  }
  g.restore();
  g.fillStyle = "rgba(11,13,20,0.22)";
  for (let y = 0; y < H; y += 16)
    for (let x = (y / 16) % 2 ? 8 : 0; x < W; x += 16) {
      const r = 1 + 4 * (y / H);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

  // Foto siaran: warna dipertegas, bingkai putih dan tinta, sedikit miring.
  const photo = await loadImage(m.photo);
  const [pw, ph] = [940, 600];
  g.save();
  g.translate(W / 2, 470);
  g.rotate(-0.035);
  g.fillStyle = "#ffffff";
  g.fillRect(-pw / 2 - 22, -ph / 2 - 22, pw + 44, ph + 44);
  g.fillStyle = INK;
  g.fillRect(-pw / 2 - 8, -ph / 2 - 8, pw + 16, ph + 16);
  const scale = Math.max(pw / photo.width, ph / photo.height);
  const [sw, sh] = [pw / scale, ph / scale];
  g.filter = "contrast(1.25) saturate(1.35)";
  g.drawImage(
    photo,
    (photo.width - sw) / 2,
    (photo.height - sh) / 2,
    sw,
    sh,
    -pw / 2,
    -ph / 2,
    pw,
    ph,
  );
  g.filter = "none";
  // Titik cetak halus di atas foto, supaya menyatu dengan gaya komik.
  g.fillStyle = "rgba(0,0,0,0.12)";
  for (let y = -ph / 2; y < ph / 2; y += 7)
    for (let x = -pw / 2 + ((y / 7) % 2 ? 3.5 : 0); x < pw / 2; x += 7)
      g.fillRect(x, y, 1.6, 1.6);
  g.restore();

  // Ledakan kata besar.
  const word = m.kind === "gol" ? "GOOOL!" : "SELESAI!";
  g.save();
  g.translate(W * 0.68, 205);
  g.rotate(-0.1);
  g.beginPath();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r = i % 2 ? 120 : 175 + (i % 4) * 12;
    g.lineTo(Math.cos(a) * r * 1.55, Math.sin(a) * r * 0.85);
  }
  g.closePath();
  g.fillStyle = "#ffe45c";
  g.lineWidth = 12;
  g.strokeStyle = INK;
  g.fill();
  g.stroke();
  g.textAlign = "center";
  g.textBaseline = "middle";
  inked(g, word, 0, 10, word.length > 6 ? 120 : 150, "#e5312b", 380);
  g.restore();

  // Keterangan: pencetak gol dan menit.
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.save();
  g.translate(70, 900);
  g.rotate(-0.02);
  const headline = m.scorer ?? m.team.name;
  g.fillStyle = "#ffffff";
  g.fillRect(-10, -20, 960, 175);
  g.lineWidth = 8;
  g.strokeStyle = INK;
  g.strokeRect(-10, -20, 960, 175);
  inked(g, headline.toUpperCase(), 20, 85, 96, m.team.color, 900);
  g.font = `700 40px ${displayFont()}, sans-serif`;
  g.fillStyle = INK;
  g.fillText(
    m.kind === "gol"
      ? `MENIT ${m.minute}  ·  ${m.team.name.toUpperCase()}`
      : `PELUIT AKHIR  ·  ${m.minute}`,
    20,
    135,
    900,
  );
  g.restore();

  // Papan skor dengan lambang kedua tim.
  const [home, away] = await Promise.all([
    loadImage(crestUrl(m.home.id)),
    loadImage(crestUrl(m.away.id)),
  ]).catch(() => [null, null]);
  g.fillStyle = INK;
  g.fillRect(0, 1110, W, 150);
  if (home) g.drawImage(home, 60, 1125, 108, 120);
  if (away) g.drawImage(away, W - 168, 1125, 108, 120);
  g.textAlign = "center";
  g.font = `700 28px ${displayFont()}, sans-serif`;
  g.fillStyle = "#c9d3e8";
  g.fillText(
    `${m.home.name.toUpperCase()}  vs  ${m.away.name.toUpperCase()}`,
    W / 2,
    1142,
    640,
  );
  g.font = `800 96px ${displayFont()}, sans-serif`;
  g.fillStyle = "#ffffff";
  g.fillText(m.score, W / 2, 1240);

  // Kaki kartu
  g.fillStyle = "#ffd21f";
  g.fillRect(0, 1260, W, 90);
  g.fillStyle = INK;
  g.font = `800 44px ${displayFont()}, sans-serif`;
  g.fillText("PELATIH AI  ·  LIGA JAJANAN", W / 2, 1320);
  return c.toDataURL("image/jpeg", 0.9);
}

/** Bagikan sebagai berkas gambar jika perangkat mendukung, selain itu unduh. */
export async function shareMomentCard(url: string, title: string) {
  const blob = await (await fetch(url)).blob();
  const file = new File(
    [blob],
    `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jpg`,
    { type: "image/jpeg" },
  );
  // Di HP buka menu bagikan; di komputer langsung unduh.
  if (
    window.matchMedia("(pointer: coarse)").matches &&
    navigator.canShare?.({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title,
        text: "Dari Pelatih AI: Liga Jajanan",
      });
      return;
    } catch {
      // Menu bagikan ditutup pengguna: tidak perlu diunduh.
      return;
    }
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
}
