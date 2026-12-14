import type { Metadata, Viewport } from "next";
import { Bangers, Barlow, Barlow_Condensed } from "next/font/google";
import "./globals.css";

// Barlow Condensed: huruf tegak ramping khas grafis siaran olahraga. Lisensi OFL.
const display = Barlow_Condensed({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

const body = Barlow({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

// Bangers: huruf teriakan komik, hanya untuk instruksi pelatih. Lisensi OFL.
const comic = Bangers({ variable: "--font-comic", subsets: ["latin"], weight: "400" });

export const metadata: Metadata = {
  title: "Pelatih AI: Liga Jajanan",
  description: "Futsal 3D di browser. Latih tim lewat bahasa sehari-hari, atau lawan AI yang belajar futsal sendiri dari nol.",
  openGraph: { type: "website", locale: "id_ID", siteName: "Pelatih AI" },
  appleWebApp: { title: "Pelatih AI", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#0a0f1a" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${display.variable} ${body.variable} ${comic.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
