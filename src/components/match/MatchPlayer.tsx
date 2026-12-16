"use client";

import { type RefObject, useMemo, useRef } from "react";
import type { Player } from "@/sim/types";
import { appearanceFor } from "./footballer/appearance";
import Footballer, {
  type FootballerDriver,
  type FootballerLook,
} from "./footballer/Footballer";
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
      teamId: look.teamId,
      shirt: keeper ? look.keeperShirt : look.shirt,
      shorts: keeper ? "#1d1d1d" : look.shorts,
      socks: keeper ? look.keeperShirt : look.socks,
      keeper,
      gloves: "#f3f3f3",
      number: player.number,
      name: player.name,
      appearance: appearanceFor(player.id),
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
      if (keeper) {
        const s = view.saveOf(index);
        out.save = { since: s.since, x: s.x, y: s.h, z: s.y };
        out.holding = view.holds(index) ? view.ballHeld() : 0;
        out.facing = view.keeperFacing(index);
      }
      out.timeScale = view.timeScale;
      // Upacara dan adu penalti punya arah hadap sendiri (berbaris, menunggu giliran): jangan menoleh ke bola.
      const b = view.ceremony === null && !view.stage ? view.ballPos() : null;
      out.ball = b ? { x: b.x, z: b.y } : undefined;
      out.hasBall =
        view.state.ball.owner === view.state.players[index]?.id &&
        view.replay !== "on";
      out.celebrating = view.celebrating(view.state.players[index]?.id ?? "");
    },
  });

  return <Footballer look={footballerLook} driverRef={driver} />;
}
