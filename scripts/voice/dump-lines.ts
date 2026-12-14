// Tulis naskah siaran ke JSON untuk pembuat rekaman: npx tsx scripts/voice/dump-lines.ts
import { writeFileSync } from "node:fs";
import { LINES } from "../../src/coach/broadcast";

writeFileSync("scripts/voice/lines.json", JSON.stringify(LINES, null, 1));
console.log(LINES.length, "baris,", LINES.reduce((n, l) => n + l.text.length, 0), "huruf");
