// Informasi tim yang dipakai tampilan pertandingan, diturunkan dari MatchSetup.

import type { TeamId } from "@/sim/types";
import { keeperShirt, kitOf, type MatchSetup, type TeamSetup } from "./setup";
import { type PlayerProfile, type TeamProfile, teamById, withBonus } from "./teams";

export interface SideInfo {
  team: TeamProfile;
  name: string;
  short: string;
  shirt: string;
  shorts: string;
  socks: string;
  keeperShirt: string;
}

export type MatchInfo = Record<TeamId, SideInfo>;

export function matchInfo(setup: MatchSetup): MatchInfo {
  const homeKit = kitOf(setup.home);
  const awayKit = kitOf(setup.away);
  const side = (who: TeamSetup, kit: typeof homeKit, other: typeof homeKit): SideInfo => {
    const team = withBonus(teamById(who.teamId), who.bonus);
    return { team, name: team.name, short: team.short, ...kit, keeperShirt: keeperShirt(kit, other) };
  };
  return { home: side(setup.home, homeKit, awayKit), away: side(setup.away, awayKit, homeKit) };
}

/** Pemain dari ID simulasi ("home-9") → profil pemain. */
export function playerFromSimId(info: MatchInfo, simId: string): PlayerProfile | undefined {
  const [team, num] = simId.split("-") as [TeamId, string];
  return info[team]?.team.squad.find((p) => p.number === Number(num));
}

export function playerLabel(info: MatchInfo, simId: string): string {
  const p = playerFromSimId(info, simId);
  return p ? `${p.name} (${p.number})` : simId;
}

// ---------------------------------------------------------------------------
// Perintah ganti pemain lewat Asisten Pelatih. Diproses oleh KODE (bukan AI),
// agar pemain yang diganti selalu tepat.
// ---------------------------------------------------------------------------

export type SubCommand = { outNumber: number | "capek"; inNumber?: number };

const NUM = String.raw`(?:nomor|no\.?|#)?\s*(\d{1,2})`;

export function parseSubCommand(text: string): SubCommand | null {
  const t = text.toLowerCase();
  if (!/\b(ganti|tukar|keluarkan|subtitusi|substitusi)\b/.test(t)) return null;
  const tired = /(capek|lelah|kehabisan|paling lemas)/.test(t) && !new RegExp(String.raw`\b(ganti|tukar|keluarkan)\s+${NUM}`).test(t);
  const out = t.match(new RegExp(String.raw`\b(?:ganti|tukar|keluarkan)\s+(?:pemain\s+)?${NUM}`));
  const inn = t.match(new RegExp(String.raw`\b(?:dengan|sama|oleh|masukkan|masuk)\s+(?:pemain\s+)?${NUM}`));
  if (tired) return { outNumber: "capek", inNumber: inn ? Number(inn[1]) : undefined };
  if (!out) return null;
  return { outNumber: Number(out[1]), inNumber: inn ? Number(inn[1]) : undefined };
}
