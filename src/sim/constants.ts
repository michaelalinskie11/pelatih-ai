// Ukuran lapangan dan fisika (satuan meter dan detik).

/** Panjang lapangan (sumbu x), gawang di x = ±HALF_LENGTH. */
export const FIELD_LENGTH = 40;
/** Lebar lapangan (sumbu y). */
export const FIELD_WIDTH = 24;
export const HALF_LENGTH = FIELD_LENGTH / 2;
export const HALF_WIDTH = FIELD_WIDTH / 2;

export const GOAL_WIDTH = 4.2;
export const GOAL_HALF = GOAL_WIDTH / 2;
/** Kedalaman kotak penalti (area kiper). */
export const BOX_DEPTH = 6;
export const BOX_HALF_WIDTH = 6;

/** Langkah waktu simulasi tetap: 60 kali per detik. */
export const DT = 1 / 60;
/** Lama pertandingan (detik simulasi). Ditampilkan sebagai 40 "menit" futsal. */
export const MATCH_DURATION = 300;
export const DISPLAY_MINUTES = 40;
export const GOAL_PAUSE = 4;

export const PLAYER_RADIUS = 0.35;
export const PLAYER_MAX_SPEED = 6.2;
/**
 * Batas gerak seperti manusia (m/s²): mempercepat, mengerem, dan cengkeraman saat berbelok.
 * Dulu satu batas 14 untuk semuanya, sehingga pemain bisa berbalik arah penuh tanpa mengerem.
 */
export const PLAYER_ACCEL = 7;
export const PLAYER_DECEL = 10;
export const PLAYER_TURN = 8;
/** Di bawah kecepatan ini (m/s) pemain bebas berputar; batas belok baru berlaku saat berlari. */
export const FREE_TURN_SPEED = 1.5;
/** Kiper: percepatan ke segala arah (langkah geser dan lompatan), seperti sebelum batas gerak manusia. */
export const GK_ACCEL = 14;
/** Pemain berhenti jika sudah sedekat ini dengan tujuannya (m)... */
export const STOP_RADIUS = 0.8;
/** ...dan baru bergerak lagi jika tujuannya sudah lebih jauh dari ini, agar tidak bergoyang mengejar titik yang bergeser. */
export const RESUME_RADIUS = 1.6;
/** Mengambil posisi: jogging jika tujuannya dekat, berlari kencang jika lebih jauh dari ini (m). */
export const POSITION_FAR = 6;
export const POSITION_JOG = 0.55;
export const DRIBBLE_SPEED = 4.8;
export const GK_MAX_SPEED = 5;

export const BALL_RADIUS = 0.22;
/** Hambatan gulir bola: kecepatan berkurang sebanyak ini per detik (eksponensial). */
export const BALL_FRICTION = 0.9;
export const WALL_BOUNCE = 0.65;
/** Jarak dari pemain di mana bola bisa dikuasai. */
export const CONTROL_RADIUS = 0.75;
/** Bola yang melaju lebih cepat dari ini sulit dikontrol (kecuali kiper). */
export const MAX_CONTROL_SPEED = 14;
/**
 * Sentuhan pertama: bola di bawah kecepatan ini selalu terkontrol. Di atasnya, peluang sentuhan terlalu
 * keras naik sampai FIRST_TOUCH_MISS pada MAX_CONTROL_SPEED; bola lalu memantul dan sesaat bebas.
 */
export const FIRST_TOUCH_EASY = 8;
export const FIRST_TOUCH_MISS = 0.5;
/** Detik pemain belum bisa menguasai bola lagi setelah sentuhannya terlalu keras. */
export const FIRST_TOUCH_RECOVER = 0.35;

export const PASS_SPEED_MIN = 9;
export const PASS_SPEED_MAX = 17;
export const SHOT_SPEED = 25;
export const KICK_COOLDOWN = 0.35;
/**
 * Aturan di bawah ini menutup celah yang ditemukan otak RL pada latihan pertamanya (9 gol per menit):
 * ia "menembak" menembus badan bek, mengejar bolanya sendiri, lalu mencetak gol dari jarak dekat
 * ke gawang yang kipernya diam di garis.
 */
/** Setelah menembak, penembak tidak langsung bisa menguasai bolanya lagi. */
export const SHOT_COOLDOWN = 0.9;
/** Bola kencang yang lewat sedekat ini dengan lawan membentur badannya. */
export const BLOCK_RADIUS = 0.5;
/** Jarak terjauh untuk menembak, untuk semua otak. Tanpa batas ini RL memakai tembakan sebagai umpan kilat 30 meter. */
export const MAX_SHOT_DISTANCE = 15;
/**
 * Kiper: tambahan jangkauan (meter) dan peluang menangkap bola kencang. Bersama SHOT_SPEED, angka ini dipilih
 * dari sapuan 1500 laga per kombinasi di GPU agar laga 2 menit menghasilkan rata-rata sekitar 2,7 gol.
 */
export const KEEPER_REACH = 0.2;
export const KEEPER_CATCH = 0.45;
/** Kiper menyergap bola di kaki penyerang jauh lebih efektif daripada pemain lapangan. */
export const KEEPER_STEAL_RATE = 5;
/** Kiper keluar dari garis saat pembawa bola lawan sedekat ini dengan gawang (meter). */
export const KEEPER_RUSH_DISTANCE = 6.5;
/** Peluang per detik pemain lawan yang menempel berhasil merebut bola. */
export const STEAL_RATE = 2.4;

/** Di atas kecepatan ini pemain dianggap sprint dan staminanya terkuras. */
export const SPRINT_THRESHOLD = 4.6;
/** Stamina yang terkuras per detik per (m/s di atas ambang sprint). */
export const STAMINA_DRAIN = 0.55;
/** Stamina yang pulih per detik saat bergerak pelan. */
export const STAMINA_RECOVERY = 0.012;
/** Kecepatan maksimum saat stamina habis (persentase dari normal). */
export const TIRED_SPEED_FACTOR = 0.542;
/** Laju lelah & pulih disetel untuk laga sepanjang ini; laga lebih lama melelahkan dengan laju lebih pelan. */
export const FATIGUE_DURATION = 120;

/**
 * Penyeimbang taktik. Angkanya hasil pencarian otomatis (rl/balance_search.py): 17 gaya saling diadu untuk
 * ratusan kombinasi aturan, lalu dipilih kombinasi yang membuat setiap taktik punya penangkal.
 */
/** Seberapa jauh garis pertahanan 0..1 menggeser bek & gelandang (bagian dari panjang lapangan). */
export const LINE_SHIFT = 0.106;
/** Umpan terobosan tim yang bermain langsung: meter di depan gelandang/penyerang. */
export const THROUGH_BALL = 0.0;
/** Beda kecepatan mengejar bola antara pressing 0 dan 1. */
export const PRESS_SLOPE = 0.155;
/** Tim yang sabar melepas bola lebih awal saat ditekan: tambahan jarak lawan (meter). */
export const ESCAPE_DISTANCE = 0.0;
/** Beda keberanian menembak dari jauh antara gaya sabar (0) dan langsung (1). */
export const SHOT_SLOPE = -0.042;
/**
 * Batu-gunting-kertas: lama (detik) lawan "terlewati", yaitu tidak bisa mengejar atau merebut bola.
 * Umpan tim sabar melewati penekan ber-pressing tinggi; umpan tim langsung membuat bek bergaris tinggi terlambat berbalik.
 */
export const WRONGFOOT_TIME = 0.625;
export const BEHIND_TIME = 0.0;
