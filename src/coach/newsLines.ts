// Naskah koran yang ditulis tangan, dipakai saat AI yang tersedia hanya model lokal kecil.
// Tiap baris: [judul, kalimat pembuka]. {lawan} diganti nama tim lawan.

export type Outcome = "menang" | "seri" | "kalah";
type Line = [headline: string, intro: string];

/** Naskah yang cocok untuk semua tim, supaya satu musim tidak mengulang judul yang sama. */
export const SHARED_LINES: Record<Outcome, Line[]> = {
  menang: [
    ["Warung Tutup Lebih Awal", "Dagangannya ludes, dan {lawan} cuma kebagian bungkusnya."],
    ["Tiga Poin Dibungkus, Karetnya Dua", "{lawan} ikut antre, tetapi pesanannya tidak pernah dipanggil."],
    ["Lawan Pulang Minta Kembalian", "{lawan} datang bawa uang pas dan tetap saja tekor."],
  ],
  seri: [
    ["Patungan, Dapatnya Sama Rata", "{lawan} bayar separuh, separuhnya lagi masih dicari di saku."],
    ["Dua Sendok, Satu Piring", "Tidak ada yang mau mengalah dengan {lawan}, jadi suapan terakhir dibiarkan dingin."],
    ["Warung Ramai, Laci Sepi", "Semua orang duduk, {lawan} juga duduk, dan tidak ada yang pesan."],
  ],
  kalah: [
    ["Dagangan Dibawa Pulang Lagi", "{lawan} cuma mencicipi gratisan, lalu pergi membawa tiga poin."],
    ["Gas Habis Saat Warung Ramai", "Kompornya mati, dan {lawan} sudah buka lapak di seberang jalan."],
    ["Nota Kosong, Perut Keroncongan", "{lawan} makan paling banyak, dan tagihannya dikirim ke sini."],
    ["Salah Baca Resep", "Garamnya tertukar gula, dan {lawan} yang paling keras tertawa."],
  ],
};

export const NEWS_LINES: Record<string, Record<Outcome, Line[]>> = {
  bakso: {
    menang: [
      ["Kuah Bakso Kelewat Panas", "{lawan} datang dengan sendok dan pulang dengan lidah melepuh."],
      ["Bakso Menggelinding, Lawan Pusing", "Para pemain {lawan} mengejar bola, yang didapat malah pentol."],
      ["Porsi Jumbo untuk Tiga Poin", "Gerobak Bakso München parkir di kotak penalti {lawan} dan tidak mau pindah."],
    ],
    seri: [
      ["Bakso Kurang Micin", "Semua bahan sudah masuk panci, tetapi rasanya tetap tanggung."],
      ["Mangkuk Dibagi Dua", "Bakso München dan {lawan} akhirnya makan dari mangkuk yang sama."],
    ],
    kalah: [
      ["Kuah Tumpah di Lapangan", "Bakso München terpeleset kuahnya sendiri, dan {lawan} tinggal mengepel."],
      ["Bakso Tinggal Kuah", "Pentolnya habis disantap {lawan} sebelum peluit akhir."],
    ],
  },
  rendang: {
    menang: [
      ["Rendang Matang Sempurna", "Dimasak pelan-pelan, {lawan} empuk juga di ujung laga."],
      ["Bumbu Meresap ke Gawang", "{lawan} menutup semua pintu, tetapi aroma Rendang Madrid masuk lewat jendela."],
      ["Sabar Itu Santan", "Rendang Madrid tidak terburu-buru, dan {lawan} gosong duluan."],
    ],
    seri: [
      ["Rendang Masih Jadi Kalio", "Apinya kurang besar, jadi hasilnya setengah matang."],
      ["Kuah Belum Susut", "Rendang Madrid terus mengaduk, {lawan} terus menambah air."],
    ],
    kalah: [
      ["Rendang Gosong di Wajan", "Rendang Madrid lupa mengecilkan api, dan {lawan} yang kenyang."],
      ["Santan Pecah di Menit Genting", "Resep nenek moyang tidak mempan melawan {lawan}."],
    ],
  },
  esteh: {
    menang: [
      ["Es Teh Bikin Beku Lawan", "{lawan} menggigil dari sepak mula sampai peluit akhir."],
      ["Manis di Awal, Manis di Akhir", "Es Teh Manis United tampil segar, {lawan} kehausan mengejar bola."],
      ["Segelas Tiga Poin, Tanpa Sedotan", "Es Teh Manis United menenggak {lawan} sekali teguk."],
    ],
    seri: [
      ["Es Teh Tawar", "Gulanya mengendap di bawah dan tidak ada yang mau mengaduk."],
      ["Setengah Manis, Setengah Es", "Es Teh Manis United dan {lawan} sama-sama pesan, tidak ada yang dilayani."],
    ],
    kalah: [
      ["Es Batunya Keburu Cair", "Es Teh Manis United kelamaan di bawah matahari, {lawan} datang membawa ember."],
      ["Teh Tumpah, Gelas Retak", "{lawan} menyenggol meja dan Es Teh Manis United tidak sempat menangkap gelasnya."],
    ],
  },
  kerupuk: {
    menang: [
      ["Kriuknya Terdengar sampai Parkiran", "Borussia Kerupuk renyah dari depan sampai belakang, {lawan} kebagian remah."],
      ["Kaleng Dibuka, Lawan Dikunyah", "{lawan} mengira cuma camilan, ternyata menu utama."],
      ["Garing tapi Menang", "Leluconnya tidak lucu, permainannya tetap membuat {lawan} terdiam."],
    ],
    seri: [
      ["Kerupuk Setengah Renyah", "Borussia Kerupuk dan {lawan} adu gigit, tidak ada yang patah."],
      ["Tutup Kaleng Macet", "Semua orang lapar, tetapi kerupuknya tidak bisa keluar."],
    ],
    kalah: [
      ["Kerupuk Melempem", "Borussia Kerupuk lupa menutup kaleng, dan {lawan} datang membawa angin lembap."],
      ["Tinggal Remah di Piring", "{lawan} menggigit terlalu keras dan Borussia Kerupuk patah di tengah."],
    ],
  },
  cilok: {
    menang: [
      ["Kenyal Tak Tertembus", "{lawan} mengunyah sepanjang laga dan tetap tidak bisa menelan Inter Cilok."],
      ["Satu Tusuk, Beres", "Inter Cilok menusuk di saat yang tepat, {lawan} cuma kebagian saus."],
      ["Abang Cilok Borong Poin", "Gerobaknya kecil, tetapi {lawan} antre paling belakang."],
    ],
    seri: [
      ["Sausnya Habis Duluan", "Inter Cilok dan {lawan} saling celup tanpa ada yang kenyang."],
      ["Kenyal Lawan Alot", "Dua tim saling kunyah sampai rahang pegal."],
    ],
    kalah: [
      ["Cilok Lepas dari Tusuknya", "Inter Cilok menggelinding ke got, {lawan} melenggang pulang."],
      ["Kurang Aci, Kurang Aksi", "{lawan} menggigit sekali dan Inter Cilok langsung hancur."],
    ],
  },
  sambal: {
    menang: [
      ["Pedasnya Nampol", "{lawan} minta air sejak awal, dan galonnya kosong."],
      ["Ulekan Maut Sambal Ijo", "{lawan} masuk cobek dan keluar sudah halus."],
      ["Lawan Berkeringat, Sambal Berpesta", "Sporting Sambal Ijo menaikkan level pedas, {lawan} mengibarkan serbet putih."],
    ],
    seri: [
      ["Pedas Level Sedang", "Sporting Sambal Ijo cuma membuat {lawan} sedikit bersin."],
      ["Cobek Ditinggal di Rumah", "Cabainya ada, tetapi tidak ada yang mengulek."],
    ],
    kalah: [
      ["Kepedasan Sendiri", "Sporting Sambal Ijo mencicipi resepnya sendiri, dan {lawan} yang tertawa."],
      ["Sambal Rasa Tomat", "Janjinya pedas, tetapi {lawan} bahkan tidak minta minum."],
    ],
  },
};
