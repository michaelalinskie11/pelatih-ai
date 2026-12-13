import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ikon dev Next.js menutupi tombol di pojok layar; pesan error tetap muncul.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
