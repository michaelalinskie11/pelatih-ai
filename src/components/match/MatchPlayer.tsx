"use client";

import { type RefObject, useMemo, useRef } from "react";
import type { Player } from "@/sim/types";
import { appearanceFor } from "./footballer/appearance";
import Footballer, { type FootballerDriver, type FootballerLook } from "./footballer/Footballer";
import type { SimView } from "./simView";

export interface TeamLook {
  /** ID tim (untuk lambang klub di stadion). */
  teamId?: string;
  shirt: string;
  shorts: string;
  socks: string;
  keeperShirt: string;
}

interface Props {
  player: Player;
  index: number;
  look: TeamLook;
  viewRef: RefObject<SimView>;
}

/** Satu pemain di laga: model 3D yang membaca keadaannya dari simulasi setiap frame. */
export default function MatchPlayer({ player, index, look, viewRef }: Props) {
  const keeper = player.role === "GK";
  const footballerLook = useMemo<FootballerLook>(
    () => ({
      shirt: keeper ? look.keeperShirt : look.shirt,
      shorts: keeper ? "#1d1d1d" : look.shorts,
      socks: keeper ? look.keeperShirt : look.socks,
      boots: "#141414",
      keeper,
      gloves: "#f3f3f3",
      number: player.number,
      numberColor: isLight(keeper ? look.keeperShirt : look.shirt) ? "#141414" : "#ffffff",
      appearance: appearanceFor(player.id + player.name),
    }),
    [keeper, look, player.number, player.id, player.name],
  );

  const driver = useRef<FootballerDriver>({
    read(out) {
      const view = viewRef.current;
      const p = view.playerPos(index);
      out.x = p.x;
      out.z = p.y;
      out.facing = view.playerFacing(index);
      out.speed = view.playerSpeed(index);
      const kick = view.kickOf(index);
      out.sinceKick = kick.since;
      out.kickFoot = kick.foot;
      out.kickPower = kick.power;
      out.timeScale = view.timeScale;
      out.celebrating = view.celebrating(view.state.players[index]?.id ?? "");
    },
  });

  return <Footballer look={footballerLook} driverRef={driver} />;
}

/** Warna terang → nomor punggung gelap, dan sebaliknya. */
function isLight(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 160;
}
