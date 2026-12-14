/**
 * Tunggu jawaban AI paling lama `ms`, lalu menyerah supaya kode bisa mengambil alih.
 * Permintaannya sengaja tidak dibatalkan: model lokal yang sedang dimuat tetap selesai dimuat,
 * sehingga permintaan berikutnya dijawab cepat.
 */
export function within<T>(answer: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`AI belum menjawab setelah ${Math.round(ms / 1000)} detik.`)), ms);
  });
  return Promise.race([answer, limit]).finally(() => clearTimeout(timer));
}
