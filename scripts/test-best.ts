// Uji pemilihan pemain terbaik laga.
import { bestPlayer, describeStandout } from "../src/game/bestPlayer";
import { simulateFull } from "../src/sim/match";
import type { MatchEvent } from "../src/sim/types";

let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};
const e = (type: MatchEvent["type"], player: string, other?: string): MatchEvent => ({ t: 1, type, team: player.startsWith("home") ? "home" : "away", player, other });

check(bestPlayer([], null) === null, "Tanpa kejadian: tidak ada pemain terbaik");
check(bestPlayer([e("goal", "home-9"), e("steal", "away-4")], "home")?.player === "home-9", "Pencetak gol di atas perebut bola");
check(bestPlayer([e("goal", "home-9"), ...Array.from({ length: 5 }, () => e("save", "away-1"))], "home")?.player === "away-1", "Kiper dengan 5 penyelamatan bisa terpilih walau kalah");
check(bestPlayer([e("goal", "home-9"), e("goal", "away-9")], "away")?.player === "away-9", "Nilai sama: tim pemenang didahulukan");
check(bestPlayer([e("goal", "away-3", "own-goal"), e("steal", "home-2")], "away")?.player === "home-2", "Gol bunuh diri tidak dihitung");
check(describeStandout({ player: "x", goals: 2, saves: 0, steals: 3 }) === "2 gol dan 3 rebutan", "Keterangan ditulis rapi");
let found = 0;
for (let s = 1; s <= 10; s++) if (bestPlayer(simulateFull(s, { duration: 120 }).events, null)) found++;
check(found === 10, "Selalu ada pemain terbaik di laga sungguhan");
console.log(failed ? `\n${failed} tes gagal` : "\nSemua tes lulus");
process.exit(failed ? 1 : 0);
