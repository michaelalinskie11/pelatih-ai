// Kemampuan perangkat, untuk menyesuaikan beban grafis.

/** HP & tablet (layar sentuh): resolusi, bayangan, dan jumlah penonton dikurangi agar tetap lancar. */
export const isTouchDevice = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

/** Tanpa WebGL2 stadion 3D tidak bisa digambar sama sekali. */
export function hasWebGL(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

/** Tingkat grafis: 0 = ringan (HP, GPU bawaan lemah), 1 = sedang, 2 = penuh. */
export type Quality = 0 | 1 | 2;

/** Tebakan awal dari nama GPU; setelah itu menyesuaikan kecepatan gambar yang sebenarnya. */
export function guessQuality(): Quality {
  if (typeof window === "undefined") return 1;
  const forced = new URLSearchParams(window.location.search).get("grafis");
  if (forced && /^[012]$/.test(forced)) return Number(forced) as Quality;
  if (isTouchDevice()) return 0;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    if (/SwiftShader|Basic Render|llvmpipe/i.test(name)) return 0;
    if (/NVIDIA|GeForce|RTX|GTX|Radeon (RX|Pro)|Arc\(TM\) A|Apple M/i.test(name)) return 2;
  } catch {
    // Nama GPU disembunyikan browser: mulai dari tengah.
  }
  return 1;
}

/** Kerapatan piksel 3D: dibatasi jumlah piksel total, jadi HP tetap tajam dan layar besar tetap lancar. */
export function pixelRatio(quality: Quality): number {
  if (typeof window === "undefined") return 1;
  const budget = [0.85e6, 1.3e6, 3.4e6][quality];
  const fit = Math.sqrt(budget / (window.innerWidth * window.innerHeight));
  return Math.max(0.6, Math.min(window.devicePixelRatio, 2, fit));
}
