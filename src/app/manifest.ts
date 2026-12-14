import type { MetadataRoute } from "next";

/** Agar permainan bisa dipasang di layar utama HP dan dibuka tanpa bilah alamat. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pelatih AI: Liga Jajanan",
    short_name: "Pelatih AI",
    description: "Latih tim futsal lewat bahasa sehari-hari, atau lawan AI yang belajar sendiri.",
    lang: "id",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0f1a",
    theme_color: "#ffd21f",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
