// Jalankan semua tes: npm test
// Tes otak RL (test-neural) ikut dijalankan dengan sedikit laga; ujian lengkapnya lewat perintahnya sendiri.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const files = readdirSync("scripts").filter((f) => /^test-.*\.ts$/.test(f));
let failed = 0;
for (const f of files) {
  const start = Date.now();
  const r = spawnSync(process.execPath, ["--import", "tsx", `scripts/${f}`, ...(f === "test-neural.ts" ? ["20"] : [])], { encoding: "utf8" });
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? "✅" : "❌"} ${f} (${((Date.now() - start) / 1000).toFixed(0)} detik)`);
  if (!ok) console.log((r.stdout + r.stderr).split("\n").filter((l) => !l.startsWith("✅")).join("\n"));
}
console.log(failed ? `\n${failed} berkas tes gagal` : "\nSemua tes lulus");
process.exit(failed ? 1 : 0);
