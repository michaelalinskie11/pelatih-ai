import { crestUrl } from "@/game/crests";

/** Lambang klub. Ukuran = tinggi dalam piksel. */
export default function Crest({ teamId, size = 40, className = "" }: { teamId: string; size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- SVG data URL kecil, tidak perlu optimasi gambar
    <img src={crestUrl(teamId)} alt="" width={(size * 100) / 112} height={size} className={`shrink-0 ${className}`} draggable={false} />
  );
}
