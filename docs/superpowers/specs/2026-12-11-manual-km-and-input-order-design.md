# Manual KM Awal + urutan input desain

## Intent
Driver mengisi KM Awal sendiri. Form menampilkan field kosong, bukan nilai otomatis dari KM akhir sebelumnya. Urutan input di layar: Data Odometer, Foto Kilometer Awal, Foto Kilometer Akhir, Volume & Biaya BBM, Foto Struk Pengisian.

## Goals
- KM Awal editable, diawali kosong, placeholder angka.
- Tidak ada `getExpectedKmStart()` saat masuk layar atau setelah simpan.
- Server menerima KM Awal pilihan driver selama `kmEnd > kmStart`.
- Urutan kartu sesuai permintaan.
- Data lama, antrean lokal, dan foto tidak dihapus.

## Non-goals
- Tidak mengubah skema DB atau bentuk `RefuelInput`.
- Tidak mengubah logika FIFO `refuel_at` untuk sinkron.
- Tidak menyentuh web/mobile update, login, atau server lain.

## Constraints
- `kmStart` harus integer `>= 0`.
- `kmEnd` harus integer `> kmStart`.
- Tiga foto tetap wajib: `start`, `end`, `receipt`.
- `KM_END_INVALID`, `VALIDATION_ERROR`, dan error permanen lain tetap berlaku.
- `KM_START_MISMATCH` tidak lagi dihasilkan server, tetapi kode lama boleh tetap dikenali sebagai permanent untuk kompatibilitas.

## Approaches
1. **Manual penuh + urutan baru (dipilih)** — hapus auto-fill dan cek rantai KM server, susun ulang kartu. Paling sesuai permintaan; tidak ada sync gagal karena KM beda.
2. Editable tapi prefilled — masih ada nilai otomatis; ditolak karena pengguna minta otomatisnya dihilangkan.
3. Ubah UI saja — server tetap menolak KM beda; sync permanen gagal. Ditolak.

## Design
- `apps/mobile/app/(tabs)/input.tsx`:
  - `kmStart` state jadi string input, awalnya `''`.
  - Hapus `getExpectedKmStart()` dari `useFocusEffect` dan dari reset setelah simpan.
  - Ganti blok KM Awal dari teks terkunci menjadi `TextInput` dengan `keyboardType="number-pad"`, placeholder `Contoh: 45.900`, error `errors.kmStart`.
  - Konversi dengan `parseIntInput()` saat validasi/simpan.
  - Susun ulang: Data Odometer → Foto Kilometer Awal → Foto Kilometer Akhir → Volume & Biaya BBM → Foto Struk Pengisian.
  - Hapus container “Bukti Foto Lapangan” dan hitungan terlampir agar urutan tidak terpecah; tiap `PhotoSlotField` tetap menampilkan label + status Terunggah.
  - Reset `kmStart` ke `''` setelah simpan.
- `apps/server/src/routes/refuels.ts`: hapus query `last` + pengecekan `expected`/`KM_START_MISMATCH`. Pertahankan lock vehicle dan validasi `kmEnd > kmStart`.
- `apps/mobile/src/form/refuelForm.ts`: validasi KM Awal tetap `>= 0`; pastikan error muncul di field KM Awal.
- Test: perbarui test mobile/server yang mengharapkan `KM_START_MISMATCH`.

## Risks
- Driver bisa salah mengetik KM Awal; dicegah dengan validasi angka dan `kmEnd > kmStart`, bukan rantai otomatis.
- Laporan jarak tempuh bergantung pada input driver.
- Data lama tidak dimigrasi; hanya pengisian baru yang manual.
