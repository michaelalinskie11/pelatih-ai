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
export const GOAL_PAUSE = 2.5;

export const PLAYER_RADIUS = 0.35;
export const PLAYER_MAX_SPEED = 6.2;
export const PLAYER_ACCEL = 14;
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

export const PASS_SPEED_MIN = 9;
export const PASS_SPEED_MAX = 17;
export const SHOT_SPEED = 21;
export const KICK_COOLDOWN = 0.35;
/** Peluang per detik pemain lawan yang menempel berhasil merebut bola. */
export const STEAL_RATE = 1.6;

/** Di atas kecepatan ini pemain dianggap sprint dan staminanya terkuras. */
export const SPRINT_THRESHOLD = 4.6;
/** Stamina yang terkuras per detik per (m/s di atas ambang sprint). */
export const STAMINA_DRAIN = 0.022;
/** Stamina yang pulih per detik saat bergerak pelan. */
export const STAMINA_RECOVERY = 0.012;
/** Kecepatan maksimum saat stamina habis (persentase dari normal). */
export const TIRED_SPEED_FACTOR = 0.68;
