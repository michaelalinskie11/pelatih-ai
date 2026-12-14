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
