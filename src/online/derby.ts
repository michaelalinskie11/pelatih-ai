// Susunan laga derby online dari pilihan kedua pelatih.

import { OPPONENT_STYLES } from "@/coach/tactics";
import { kitsClash, type MatchSetup, STADIUMS } from "@/game/setup";
import { defaultLineup, teamById } from "@/game/teams";

/** Isi kode undangan tuan rumah. */
export interface HostMeta {
  v: 1;
  team: string;
  minutes: number;
  stadium: string;
}
/** Isi kode balasan tamu. */
export interface GuestMeta {
  v: 1;
  team: string;
}

export function derbySetup(host: HostMeta, guest: GuestMeta): MatchSetup {
  const home = teamById(host.team);
  const away = teamById(guest.team);
  // Jersey bentrok: tamu memakai jersey keduanya.
  const awayKit = kitsClash(home.kits[0], away.kits[0]) ? 1 : 0;
  return {
    home: { teamId: home.id, kit: 0, ...defaultLineup(home) },
    away: {
      teamId: away.id,
      kit: awayKit,
      styleId: OPPONENT_STYLES[0].id,
      ...defaultLineup(away),
    },
    stadiumId: STADIUMS.some((s) => s.id === host.stadium)
      ? host.stadium
      : STADIUMS[0].id,
    minutes: [2, 4, 6].includes(host.minutes) ? host.minutes : 4,
  };
}
