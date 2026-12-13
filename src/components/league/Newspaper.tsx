import type { News } from "@/game/league";

/** Koran "Harian Jajanan" untuk satu pekan. */
export default function Newspaper({ round, news }: { round: number; news: News | undefined }) {
  return (
    <article className="bg-[#efe9da] px-6 py-5 text-[#1c1a16]">
      <div className="flex items-baseline justify-between border-b-2 border-[#1c1a16] pb-1.5">
        <span className="font-display text-xl font-extrabold uppercase">Harian Jajanan</span>
        <span className="text-sm">Edisi pekan {round + 1}</span>
      </div>
      {news ? (
        <>
          <h3 className="font-display mt-3 text-[2.1rem] font-extrabold uppercase leading-[1.02]">{news.headline}</h3>
          <p className="mt-3 text-[15px] leading-relaxed">{news.body}</p>
          <p className="mt-3 text-xs text-[#6d6757]">{news.source === "ai" ? "Ditulis AI, skor dan hasil sudah dicek." : "Skor dan klasemen diambil dari data liga."}</p>
        </>
      ) : (
        <p className="py-8 text-[15px]">Redaksi sedang menulis berita pekan ini...</p>
      )}
    </article>
  );
}
