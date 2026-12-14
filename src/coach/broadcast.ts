// Naskah siaran dua komentator. Satu sumber untuk pembuat rekaman (scripts/voice) dan permainan,
// jadi setiap rekaman selalu punya teks yang sama persis.

import { TEAMS } from "@/game/teams";

/** "utama" = penyiar yang mengikuti jalannya laga, "analis" = rekannya yang jenaka, "pelatih" = teriakan dari pinggir lapangan. */
export type Speaker = "utama" | "analis" | "pelatih";
export type Mood = "tenang" | "seru" | "gol";

export interface Line {
  id: string;
  /** Berkas rekaman tempat baris ini berada: ID tim, atau "umum". */
  pack: string;
  speaker: Speaker;
  mood: Mood;
  text: string;
}

const NUMBERS = ["kosong", "satu", "dua", "tiga", "empat", "lima"];

/** Ejaan yang lebih mudah dibaca mesin suara. */
export const spoken = (name: string) => name.replace("München", "Munchen").replace("Jr.", "Junior");

const GENERAL: [string, Speaker, Mood, string][] = [
  ["buka", "utama", "seru", "Selamat datang di Liga Jajanan! Malam yang kita tunggu-tunggu!"],
  ["mulai", "utama", "seru", "Dan peluit berbunyi! Pertandingan dimulai!"],
  ["akhir", "utama", "seru", "Kita memasuki menit-menit akhir!"],
  ["selesai", "utama", "seru", "Peluit panjang! Pertandingan selesai!"],
  ["seri", "utama", "tenang", "Kedua tim harus puas berbagi angka."],
  ["ulang1", "utama", "tenang", "Mari kita lihat tayangan ulangnya."],
  ["ulang2", "utama", "tenang", "Kita lihat sekali lagi dari sudut yang berbeda."],

  ["a-buka1", "analis", "tenang", "Tribunnya penuh, Bung. Yang jual kacang saja sampai tidak bisa lewat."],
  ["a-buka2", "analis", "tenang", "Dua-duanya lapar kemenangan. Saya sih lapar beneran."],
  ["a-gol1", "analis", "seru", "Itu baru namanya penyelesaian, Bung! Dingin sekali!"],
  ["a-gol2", "analis", "seru", "Kipernya cuma bisa menonton! Gratis lagi nontonnya!"],
  ["a-gol3", "analis", "seru", "Astaga, jaringnya sampai minta ampun!"],
  ["a-gol4", "analis", "seru", "Beknya ke mana tadi? Antre gorengan?"],
  ["a-tepis1", "analis", "seru", "Tangannya panjang sekali, Bung! Seperti tangan ibu mengambil remote!"],
  ["a-tepis2", "analis", "seru", "Refleks luar biasa! Itu sudah setengah gol!"],
  ["a-tepis3", "analis", "tenang", "Tenang sekali kipernya. Seperti menangkap kerupuk jatuh."],
  ["a-rebut1", "analis", "tenang", "Bersih sekali rebutannya. Wasit pun mengangguk."],
  ["a-capek", "analis", "tenang", "Napasnya sudah tinggal satu-satu. Pelatih harus segera mengganti."],
  ["a-imbang", "analis", "tenang", "Imbang begini, jantung saya yang tidak kuat."],
  ["a-unggul", "analis", "tenang", "Sudah unggul, jangan lengah. Banyak tim kalah karena sudah merasa kenyang."],
  ["a-sepi1", "analis", "tenang", "Sabar, Bung. Masak rendang saja butuh waktu."],
  ["a-sepi2", "analis", "tenang", "Dua tim ini saling mengintip. Siapa yang berani duluan?"],
  ["a-sepi3", "analis", "tenang", "Suporternya tidak berhenti bernyanyi dari tadi. Suaranya pasti habis besok."],
  ["a-sepi4", "analis", "tenang", "Saya suka tempo seperti ini. Enak sambil minum teh."],
  ["a-ganti", "analis", "tenang", "Pergantian yang tepat. Tenaga baru, kaki segar."],
  ["a-tutup", "analis", "tenang", "Pertandingan yang menghibur, Bung. Sekarang, waktunya makan."],

  ["p-tekan", "pelatih", "gol", "Tekan! Tekan terus! Jangan kasih napas!"],
  ["p-bertahan", "pelatih", "gol", "Mundur! Rapatkan barisan!"],
  ["p-sayap", "pelatih", "gol", "Lewat sayap! Buka lebar!"],
  ["p-tengah", "pelatih", "gol", "Rapat ke tengah! Lewat tengah!"],
  ["p-sabar", "pelatih", "seru", "Tenang! Sabar! Mainkan bolanya!"],
  ["p-cepat", "pelatih", "gol", "Serang balik! Cepat! Cepat! Cepat!"],
  ["p-ganti", "pelatih", "gol", "Ganti! Ganti pemain!"],
  ["p-ayo", "pelatih", "gol", "Ayo! Dengar saya! Ikuti instruksi!"],

  // Analis menanggapi instruksi pelatih yang benar-benar baru saja diterapkan.
  ["t-pressing-naik", "analis", "seru", "Pelatihnya berteriak dari pinggir lapangan! Mereka disuruh menekan habis-habisan!"],
  ["t-pressing-turun", "analis", "tenang", "Pelatih menyuruh timnya menunggu. Tidak mau buang tenaga."],
  ["t-garis-naik", "analis", "seru", "Lihat itu, garis pertahanannya naik! Berani sekali pelatih yang satu ini!"],
  ["t-garis-turun", "analis", "tenang", "Semua mundur. Pelatihnya pasang pagar di depan gawang."],
  ["t-lebar-naik", "analis", "tenang", "Instruksi baru dari pelatih. Sekarang mereka membuka sayap."],
  ["t-lebar-turun", "analis", "tenang", "Sekarang mereka merapat ke tengah. Ada perintah dari bangku cadangan."],
  ["t-gaya-naik", "analis", "seru", "Pelatihnya minta main langsung! Bola akan cepat ke depan!"],
  ["t-gaya-turun", "analis", "tenang", "Pelatih minta tenang. Umpan pendek, sabar, kuasai bola."],
];

export const LINES: Line[] = [
  ...GENERAL.map(([id, speaker, mood, text]) => ({ id, pack: "umum", speaker, mood, text })),
  ...[1, 2, 3, 4, 5].flatMap((w) =>
    NUMBERS.slice(0, w).map((lose, l): Line => ({ id: `skor-${w}-${l}`, pack: "umum", speaker: "utama", mood: "seru", text: `Skor sekarang, ${NUMBERS[w]} ${lose}!` })),
  ),
  ...[1, 2, 3, 4, 5].map((n): Line => ({ id: `sama-${n}`, pack: "umum", speaker: "utama", mood: "seru", text: `Skor menjadi sama kuat, ${NUMBERS[n]} sama!` })),
  ...TEAMS.flatMap((t): Line[] => {
    const team = spoken(t.name);
    const utama = (id: string, mood: Mood, text: string): Line => ({ id: `${t.id}/${id}`, pack: t.id, speaker: "utama", mood, text });
    return [
      utama("tuan", "seru", `Tuan rumah hari ini, ${team}!`),
      utama("tamu", "seru", `Melawan tamunya, ${team}!`),
      utama("menang", "gol", `Kemenangan untuk ${team}!`),
      utama("tekan", "tenang", `${team} terus menekan.`),
      utama("bunuh-diri", "seru", `Aduh, gol bunuh diri! Hadiah untuk ${team}!`),
      ...t.squad.flatMap((p): Line[] => {
        const name = spoken(p.name);
        const say = (id: string, mood: Mood, text: string) => utama(`${p.number}-${id}`, mood, text);
        if (p.position === "GK")
          return [
            say("tangkap", "tenang", `Ditangkap oleh ${name}. Aman.`),
            say("tepis1", "seru", `Ditepis oleh ${name}! Penyelamatan gemilang!`),
            say("tepis2", "seru", `${name} terbang! Bola tidak jadi masuk!`),
          ];
        return [
          say("gol1", "gol", `Gooool! ${name}! Luar biasa, ${name}!`),
          say("gol2", "gol", `Masuk! Gol untuk ${team}! ${name} tidak memberi ampun!`),
          say("tembak", "seru", `${name} menembak!`),
          say("bawa", "tenang", `Bola di kaki ${name}.`),
          say("rebut", "seru", `Bola direbut oleh ${name}!`),
          say("masuk", "tenang", `Pergantian pemain. ${name} masuk ke lapangan.`),
        ];
      }),
    ];
  }),
];

const BY_ID = new Map(LINES.map((l) => [l.id, l]));
export const lineById = (id: string) => BY_ID.get(id);
