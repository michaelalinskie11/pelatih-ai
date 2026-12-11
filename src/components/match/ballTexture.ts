import { CanvasTexture, SRGBColorSpace } from "three";

// Pola bola klasik (12 segilima hitam + 20 segienam putih), dihitung per piksel.
// Pusat segilima = 12 titik sudut ikosahedron, pusat segienam = 20 pusat sisinya.
// Setiap piksel diwarnai menurut pusat terdekat; batas antar-panel diberi garis jahitan.

function centers(): { dir: [number, number, number]; penta: boolean }[] {
  const p = (1 + Math.sqrt(5)) / 2;
  const raw: [number, number, number][] = [];
  for (const a of [-1, 1])
    for (const b of [-p, p]) {
      raw.push([0, a, b], [a, b, 0], [b, 0, a]);
    }
  const norm = (v: number[]): [number, number, number] => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const verts = raw.map(norm);
  const out = verts.map((dir) => ({ dir, penta: true }));
  // Sisi ikosahedron: tiga titik yang saling bertetangga (jarak terdekat).
  const d2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const edge = Math.min(...verts.slice(1).map((v) => d2(verts[0], v)));
  const near = (a: number[], b: number[]) => Math.abs(d2(a, b) - edge) < 1e-6;
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++)
      for (let k = j + 1; k < 12; k++) {
        if (near(verts[i], verts[j]) && near(verts[j], verts[k]) && near(verts[i], verts[k])) {
          out.push({ dir: norm([0, 1, 2].map((c) => verts[i][c] + verts[j][c] + verts[k][c])), penta: false });
        }
      }
  return out;
}

export function makeBallTexture(size = 512): CanvasTexture {
  const w = size;
  const h = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;
  const img = g.createImageData(w, h);
  const cs = centers();
  for (let y = 0; y < h; y++) {
    // Pemetaan sama dengan UV SphereGeometry three.js.
    const theta = ((y + 0.5) / h) * Math.PI;
    for (let x = 0; x < w; x++) {
      const phi = ((x + 0.5) / w) * Math.PI * 2;
      const dx = -Math.cos(phi) * Math.sin(theta);
      const dy = Math.cos(theta);
      const dz = Math.sin(phi) * Math.sin(theta);
      let best = -2;
      let second = -2;
      let penta = false;
      for (const c of cs) {
        // Segienam sedikit "didorong" agar segilima tidak terlalu besar (mendekati ikosahedron terpancung).
        const dot = c.dir[0] * dx + c.dir[1] * dy + c.dir[2] * dz + (c.penta ? 0 : 0.035);
        if (dot > best) {
          second = best;
          best = dot;
          penta = c.penta;
        } else if (dot > second) second = dot;
      }
      const seam = best - second < 0.012;
      // Sedikit gradasi agar panel terlihat "menggembung".
      const shade = Math.min(1, 0.88 + (best - 0.85) * 0.8);
      const base = seam ? 70 : penta ? 22 : 246;
      const v = Math.round(base * (seam ? 1 : shade));
      const i = (y * w + x) * 4;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = penta && !seam ? v + 4 : v;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
