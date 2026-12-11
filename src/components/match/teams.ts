import type { TeamId } from "@/sim/types";

/** Identitas visual kedua tim (fiktif). */
export const TEAMS: Record<TeamId, { name: string; short: string; primary: string; secondary: string; keeper: string }> = {
  home: { name: "Garuda FC", short: "GAR", primary: "#e63946", secondary: "#ffffff", keeper: "#ffd23f" },
  away: { name: "Rajawali FC", short: "RAJ", primary: "#2f6fdf", secondary: "#ffffff", keeper: "#7cf29a" },
};
