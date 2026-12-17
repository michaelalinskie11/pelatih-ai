# Otak AI saya menemukan bug yang baru saja saya buat. Dua kali.

*Catatan dari proyek [Pelatih AI: Liga Jajanan](../../README.md), gim futsal 3D dengan tim yang belajar sendiri lewat reinforcement learning. English version: [My AI found a bug I had just written](ai-found-the-keeper-bug.md).*

## Masalahnya: pemain yang bergerak seperti robot

Mesin laga di proyek ini sengaja dibuat sederhana. Setiap pemain adalah titik di bidang 2D, dan seluruh gerakannya diatur satu angka: percepatan paling besar 14 m/s² ke arah mana pun. Kesederhanaan itu yang membuat 16.384 laga bisa dijalankan bersamaan di GPU laptop untuk melatih otak RL.

Tapi di layar, pemainnya terlihat aneh. Saya mengukurnya dengan skrip kecil, dan hasilnya:

- Setiap pemain berbalik lebih dari 120° tanpa melambat sekitar **10 kali per menit**. Manusia tidak bisa begitu, karena harus mengerem dulu.
- Pemain **sprint 28% dari waktu** dan hampir tidak pernah berdiri diam (0,8%).

Perbaikannya terdengar sederhana: pakai batas seperti manusia. Mempercepat 7 m/s², mengerem 10 m/s², dan cengkeraman berbelok 8 m/s². Setelah itu, pemain yang sudah sampai di posisinya **berdiri menunggu**, dan baru bergerak lagi kalau posisinya bergeser lebih dari 1,6 m.

Angkanya langsung membaik: berbalik tanpa mengerem turun ke 0,5 kali per menit, dan sprint tinggal 11%. Statistik laga juga masih masuk akal. Gol naik dari 1,28 ke 1,88 per tim per laga, yang malah lebih dekat ke futsal sungguhan.

Saya pikir sudah beres.

## Bug pertama: kiper yang ikut berdiri menunggu

Karena aturan gerak berubah, otak RL harus dilatih ulang. Setelah 45 menit di GPU, rapornya terlihat bagus, bahkan terlalu bagus: menang 100%, skor rata-rata 15 − 0,3. Tapi ada satu angka yang aneh: **0,5 umpan per laga**. Otak versi lama mengoper 14 kali.

Proyek ini punya skrip `inspect_goals.py` yang membedah setiap gol: dari jarak berapa, ke pojok mana, dan di mana posisi kiper lawan. Hasilnya:

```
jenis tendangan terakhir: 96% tembakan ke pojok y+
jarak tembak:             6,5 / 7,0 / 11,1 m   (persentil 10 / 50 / 90)
kiper lawan |y|:          0,0 / 0,0 / 0,7 m
```

Kiper lawan **selalu tepat di tengah gawang**. Otak RL tidak perlu mengoper. Ia cukup membawa bola sampai sekitar 7 meter, lalu menembak ke pojok yang sama.

Penyebabnya adalah aturan baru saya sendiri. "Berdiri menunggu sampai posisimu bergeser lebih dari 1,6 m" juga berlaku untuk kiper. Padahal titik ideal kiper (di garis antara bola dan tengah gawang, 1,3 m di depan gawang) hampir tidak pernah bergeser sejauh itu. Kiper jadi diam terus.

Perbaikannya satu baris: kiper tidak ikut aturan berdiri menunggu.

## Bug kedua: berhenti 0,4 meter terlalu cepat

Otak dilatih ulang lagi, 45 menit. Rapornya membaik, tapi pembedahan gol menunjukkan pola yang sama: **98% tembakan ke satu pojok**, dengan kiper di |y| ≈ 0,1.

Ternyata masih ada sisa bug di rumus pengereman yang saya tulis untuk membuat pemain berhenti tepat waktu:

```ts
const speed = Math.sqrt(2 * PLAYER_DECEL * 0.8 * Math.max(0, d - STOP_RADIUS * 0.5));
```

Saat jarak `d` ke tujuan kurang dari 0,4 m, kecepatan yang diminta menjadi nol. Untuk pemain lapangan itu tidak masalah. Tapi ketika lawan menembak dari sudut sedang, kiper seharusnya bergeser sekitar 0,4 m, persis sebesar zona mati itu. Jadi kiper tetap diam.

Setelah kiper kembali memakai cara mendekat yang presisi (melambat bertahap dan berhenti tepat di titiknya), semuanya kembali normal:

| | Asli | Bug kiper | Setelah diperbaiki |
|---|---|---|---|
| Gol per tim per laga (tim biasa vs tim biasa) | 1,28 | 1,88 | 1,13 |
| Keunggulan taktik terkuat | +0,22 | +0,75 | +0,23 |
| Umpan per laga, otak RL 45 menit | 14 | 0,5 | 20 |
| Tembakan RL ke pojok yang sama | 57% | 96% | 55% |

Otak RL yang terakhir menembak ke kedua pojok, sering mengoper sebelum mencetak gol, dan mengoper lebih sering daripada versi lama.

## Tes yang belum pernah gagal belum bisa dipercaya

Kedua bug ini lolos dari semua tes yang ada. Jadi saya menulis `test-motion.ts` untuk menjaganya. Bagian yang paling banyak mengajarkan sesuatu justru proses menulis tesnya.

**Percobaan pertama**: mengukur seberapa jauh kiper bergeser selama bola di daerah pertahanannya. Tes lulus pada kode yang benar. Saya lalu memasang kembali bug-nya untuk memastikan tesnya gagal, dan ternyata **tes tetap lulus**. Kiper yang berbug tetap bergeser jauh, hanya saja dalam lompatan-lompatan besar.

**Percobaan kedua**: mengukur pergeseran kiper ke sisi bola saat bola berada di samping. Lagi-lagi lulus pada kode yang berbug. Saat bola cukup jauh ke samping, titik ideal kiper akhirnya bergeser lebih dari 1,6 m, sehingga kiper berbug pun bergerak.

**Percobaan ketiga**: mengukur hal yang benar-benar dieksploitasi RL, yaitu **jarak kiper dari titik idealnya sendiri** saat lawan membawa bola dalam jarak tembak.

```
kode benar:        rata-rata 0,30 m
dengan bug kiper:  rata-rata 0,58 m
```

Akhirnya ada pembeda yang jelas. Ambangnya saya pasang di 0,42 m, lalu saya cek dua arah: tes lulus pada kode yang benar, dan gagal pada kedua versi berbug.

## Pelajaran

1. **Statistik keseluruhan bisa menipu.** Gol naik 47%, dan itu terlihat seperti efek wajar dari aturan gerak baru, bukan tanda bug. Yang membongkarnya adalah melihat *bagaimana* gol terjadi, bukan *berapa banyak*.
2. **Agen RL adalah penguji yang sangat tekun.** Ia tidak peduli niat kode, hanya celahnya. Dalam hitungan menit ia menemukan bug yang lolos dari semua tes dan dari mata saya sendiri. Membedah perilakunya adalah cara mendapatkan informasi itu secara gratis.
3. **Sebuah tes baru berarti setelah terbukti bisa gagal.** Dua dari tiga versi pertama tes saya lulus pada kode yang rusak. Tanpa memasang kembali bug-nya dengan sengaja, saya tidak akan tahu.
4. **Ukur hal yang benar-benar dieksploitasi.** "Kiper bergerak" dan "kiper berada di tempat yang tepat saat lawan menembak" terdengar mirip, tapi hanya yang kedua yang penting.

Kode lengkapnya ada di [repositori ini](../../README.md): aturan gerak di `src/sim/match.ts` dan `rl/futsal.py`, pembedah gol di `rl/inspect_goals.py`, dan tesnya di `scripts/test-motion.ts`.
