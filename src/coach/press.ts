// Konferensi pers setelah laga: pertanyaan wartawan disusun kode dari kejadian laga yang nyata,
// jadi tidak pernah menanyakan hal yang tidak terjadi. Jawaban dipilih (atau ditulis) pemain.

export type Tone = "rendah hati" | "percaya diri" | "bercanda" | "bebas";

export interface Answer {
  tone: Exclude<Tone, "bebas">;
  text: string;
}
export interface Question {
  reporter: string;
  outlet: string;
  text: string;
  answers: Answer[];
}

export interface PressFacts {
  us: { id: string; name: string; short: string };
  them: { name: string };
  score: { us: number; them: number };
  /** Instruksi terakhir yang berarti (teks dan menitnya), dan time-out jika dipakai. */
  instruction: { minute: number; text: string } | null;
  timeout: { minute: number; plan: string } | null;
  star: { name: string; ours: boolean; desc: string } | null;
  possession: number;
  shots: number;
  opponentStyle: string;
  seed: number;
}

const REPORTERS: [string, string][] = [
  ["Rina", "Harian Jajanan"],
  ["Budi", "Kuliner Sport TV"],
  ["Siti", "Gorengan Post"],
  ["Anton", "Radio Sambal FM"],
  ["Dewi", "Majalah Kerupuk"],
  ["Yusuf", "Warta Warung"],
];

/** Satu kelakar per tim, untuk jawaban bercanda. */
const QUIPS: Record<string, { win: string; lose: string }> = {
  bakso: { win: "Seperti bakso, kami bulat, padat, dan susah dipotong.", lose: "Kuahnya tumpah hari ini. Besok kami masak lagi dari tulang." },
  rendang: { win: "Rendang itu dimasak lama. Hasilnya, ya, seperti malam ini.", lose: "Apinya kurang besar. Rendang setengah matang memang tidak enak." },
  esteh: { win: "Segar, manis, dan dingin di depan gawang. Itu resep kami.", lose: "Esnya keburu cair. Lain kali kami bawa termos." },
  kerupuk: { win: "Renyah dari menit pertama sampai terakhir. Kriuk.", lose: "Kalengnya lupa ditutup. Kami jadi melempem." },
  cilok: { win: "Kenyal. Ditekan lawan pun kami tidak hancur.", lose: "Sausnya kurang pedas. Pemain kurang semangat." },
  sambal: { win: "Pedasnya baru terasa belakangan. Lawan sudah kepedasan.", lose: "Kami kepedasan sendiri. Butuh segelas es teh." },
};

function pick<T>(list: T[], seed: number, k: number): T {
  return list[Math.abs(Math.imul(seed + 7, 2654435761 + k * 97)) % list.length];
}

export function pressQuestions(f: PressFacts): Question[] {
  const { us, them, score } = f;
  const result = score.us > score.them ? "menang" : score.us < score.them ? "kalah" : "seri";
  const quip = QUIPS[us.id] ?? { win: "Kami lapar, jadi kami makan.", lose: "Hari ini kami yang dimakan." };
  const reporters = [0, 1, 2].map((k) => {
    const [name, outlet] = REPORTERS[(Math.abs(f.seed) + k * 2) % REPORTERS.length];
    return { reporter: name, outlet };
  });
  const s = `${score.us}-${score.them}`;
  const questions: Question[] = [];

  // 1. Hasil laga
  questions.push({
    ...reporters[0],
    text:
      result === "menang"
        ? `Kemenangan ${s} atas ${them.name}. Apa kuncinya malam ini?`
        : result === "kalah"
          ? `${us.name} kalah ${s} dari ${them.name}. Apa yang salah?`
          : `Imbang ${s} melawan ${them.name}. Puas dengan satu poin?`,
    answers:
      result === "menang"
        ? [
            { tone: "rendah hati", text: `Kerja keras semua pemain. ${them.name} lawan yang sulit, kami hanya sedikit lebih beruntung.` },
            { tone: "percaya diri", text: "Kami bermain sesuai rencana sejak menit pertama. Hasil ini pantas untuk kami." },
            { tone: "bercanda", text: quip.win },
          ]
        : result === "kalah"
          ? [
              { tone: "rendah hati", text: `Saya yang bertanggung jawab. ${them.name} lebih tajam hari ini, dan kami harus belajar.` },
              { tone: "percaya diri", text: "Kami tidak bermain buruk. Bolanya saja yang tidak mau masuk. Minggu depan berbeda." },
              { tone: "bercanda", text: quip.lose },
            ]
          : [
              { tone: "rendah hati", text: `Satu poin melawan ${them.name} tidak buruk. Kami ambil, lalu kami perbaiki.` },
              { tone: "percaya diri", text: "Kami seharusnya menang. Peluangnya ada, tinggal penyelesaian." },
              { tone: "bercanda", text: "Seri itu seperti nasi tanpa lauk. Kenyang, tapi kurang puas." },
            ],
  });

  // 2. Keputusan pelatih
  if (f.timeout) {
    questions.push({
      ...reporters[1],
      text: `Anda memanggil time-out di menit ${f.timeout.minute} dan memilih "${f.timeout.plan}". Apa yang Anda lihat di papan taktik?`,
      answers: [
        { tone: "rendah hati", text: "Asisten saya yang menemukan polanya. Saya hanya memilih rencana yang paling masuk akal." },
        { tone: "percaya diri", text: "Saya sudah membaca permainan mereka. Time-out itu hanya untuk memastikan semua pemain paham." },
        { tone: "bercanda", text: "Sejujurnya, papan hologram itu keren sekali. Saya sempat lupa mau bilang apa." },
      ],
    });
  } else if (f.instruction) {
    questions.push({
      ...reporters[1],
      text: `Di menit ${f.instruction.minute} Anda berteriak "${f.instruction.text}". Apa yang Anda lihat saat itu?`,
      answers: [
        { tone: "rendah hati", text: "Ada ruang yang bisa dimanfaatkan, dan pemain menjalankannya dengan baik. Pujian untuk mereka." },
        { tone: "percaya diri", text: "Saya melihat kelemahan lawan lebih dulu dari siapa pun di stadion ini." },
        { tone: "bercanda", text: "Saya cuma berteriak. Untungnya mereka mendengar, padahal penontonnya ramai sekali." },
      ],
    });
  } else {
    questions.push({
      ...reporters[1],
      text: "Anda nyaris tidak memberi instruksi sepanjang laga. Apakah itu disengaja?",
      answers: [
        { tone: "rendah hati", text: "Pemain sudah tahu apa yang harus dilakukan. Kadang tugas pelatih adalah tidak mengganggu." },
        { tone: "percaya diri", text: "Semua instruksi sudah diberikan sebelum laga. Itu tandanya persiapan kami matang." },
        { tone: "bercanda", text: "Suara saya habis waktu upacara masuk lapangan. Terlalu semangat bernyanyi." },
      ],
    });
  }

  // 3. Pemain terbaik, atau statistik yang mencolok
  if (f.star?.ours) {
    questions.push({
      ...reporters[2],
      text: `${f.star.name} tampil menonjol (${f.star.desc}). Ada pesan untuknya?`,
      answers: [
        { tone: "rendah hati", text: `${f.star.name} bermain bagus, tetapi ia tidak bermain sendirian. Ini kerja tim.` },
        { tone: "percaya diri", text: `${f.star.name} adalah pemain terbaik di liga ini. Hari ini semua orang melihatnya.` },
        { tone: "bercanda", text: `Malam ini ${f.star.name} boleh pesan makanan apa saja. Saya yang traktir.` },
      ],
    });
  } else if (f.possession <= 42 || f.shots <= 3) {
    const low = f.possession <= 42;
    questions.push({
      ...reporters[2],
      text: low ? `Tim Anda hanya menguasai bola ${f.possession}%. Apakah itu rencana?` : `Tim Anda hanya melepaskan ${f.shots} tembakan. Apakah Anda khawatir?`,
      answers: [
        { tone: "rendah hati", text: "Angka itu jujur. Kami harus lebih berani memegang bola dan menembak." },
        { tone: "percaya diri", text: "Statistik tidak mencetak gol. Kami tahu kapan harus menyerang." },
        { tone: "bercanda", text: low ? "Bola itu bulat, kami memberikannya ke lawan karena kami sopan." : "Kami menghemat tembakan. Harga peluru sedang mahal." },
      ],
    });
  } else {
    questions.push({
      ...reporters[2],
      text: `Lawan bermain dengan gaya ${f.opponentStyle}. Apakah Anda terkejut?`,
      answers: [
        { tone: "rendah hati", text: "Mereka bermain sangat terorganisasi. Kami harus bekerja keras untuk menahannya." },
        { tone: "percaya diri", text: "Kami sudah mempelajari mereka. Tidak ada yang mengejutkan malam ini." },
        { tone: "bercanda", text: "Terkejut? Yang mengejutkan cuma harga parkir di luar stadion." },
      ],
    });
  }
  return questions;
}

/** Judul koran besok, dari nada yang paling sering dipakai pelatih. */
export function pressHeadline(f: PressFacts, tones: Tone[]): string {
  const count = (t: Tone) => tones.filter((x) => x === t).length;
  const main = (["bercanda", "percaya diri", "rendah hati", "bebas"] as Tone[]).sort((a, b) => count(b) - count(a))[0];
  const who = `Pelatih ${f.us.name}`;
  const result = f.score.us > f.score.them ? "menang" : f.score.us < f.score.them ? "kalah" : "seri";
  const options: Record<Tone, string[]> = {
    "rendah hati": [`${who} tetap membumi`, `${who}: "Ini kerja tim"`],
    "percaya diri": result === "kalah" ? [`${who} pantang menyerah`, `${who} menolak tunduk`] : [`${who} makin percaya diri`, `${who} kirim pesan ke seluruh liga`],
    bercanda: [`${who} bikin ruang pers tertawa`, `Konferensi pers rasa stand-up comedy`],
    bebas: [`${who} bicara dari hati`, `Pernyataan mengejutkan ${who}`],
  };
  return pick(options[main], f.seed, tones.length);
}
