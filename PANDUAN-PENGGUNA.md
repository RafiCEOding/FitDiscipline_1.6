# Panduan Penggunaan FitDiscipline

## 1. Apa itu FitDiscipline?
Aplikasi latihan Push-Up dan Sit-Up yang menghitung repetisi (rep)
**otomatis lewat kamera** memakai AI di HP-mu sendiri (tidak ada video
yang dikirim ke mana pun). Cocok untuk menjaga kedisiplinan latihan harian.

## 2. Persiapan pertama (sekali saja)
1. Buka aplikasinya di Chrome HP: `http://10.183.5.94/fitdiscipline-app/`
   (HP dan laptop harus satu WiFi yang sama; IP bisa berubah bila laptop
   ganti jaringan — tanyakan IP terbaru ke pengembang bila tidak terbuka).
2. Saat diminta, ketuk **Izinkan** untuk akses kamera.
3. Di Home, ketuk **🔊 Tes Bunyi** — kalau terdengar beep, audio siap.
   Kalau sunyi, besarkan **volume media** HP (bukan volume dering).
4. Opsional: menu Chrome (⋮) → **Tambahkan ke Layar Utama** agar terbuka
   seperti aplikasi biasa.

## 3. Cara latihan
1. Di Home, pilih **Push-Up** atau **Sit-Up**. Atur dulu **Set** dan
   **Rep/set** sesuai kemampuanmu, ketuk **Simpan** (contoh: 3 set × 10 rep).
2. Letakkan HP **di samping badan** (tampilan samping, bukan dari depan),
   sandarkan agar stabil dan seluruh badan terlihat di layar.
3. Ketuk **Mulai**. Tunggu tulisan status "AI siap".
4. Lakukan gerakan dengan tempo terkontrol (jangan terburu-buru):
   - **Push-Up:** turunkan badan sampai siku menekuk (±90°), naikkan sampai
     lengan lurus. Badge berubah BAWAH (merah) → ATAS (hijau), tiap rep
     penuh berbunyi **beep**.
   - **Sit-Up (lutut ditekuk, kaki menapak):** bangkit sampai dada dekat
     lutut, rebahan kembali. Crunch setengah tidak dihitung — harus
     bangkit penuh.
5. Tombol saat latihan: **Jeda** (istirahat), **Ganti Kamera**
   (belakang/depan), **Set Berikutnya**, **Tes Bunyi**, **Selesai**.
6. Setelah set terakhir selesai, muncul **layar ringkasan** (total rep, set,
   durasi) — sesi otomatis tersimpan di HP.

## 4. Cara membuat jadwal
1. Buka tab **Jadwal** → pilih hari (Min–Sabtu) → isi olahraga, jam,
   menit → **+ Tambah**.
2. Jadwal aktif (On) akan muncul sebagai **kartu pengingat di Home** pada
   hari itu.
3. Geser tombol **On/Off** untuk menonaktifkan sementara, **Hapus** untuk
   membuang.
4. Catatan jujur: pengingat hanya muncul **saat aplikasi dibuka** —
   aplikasi tidak membunyikan alarm/notifikasi sendiri.

## 5. Cara melihat riwayat & mencadangkan data
1. Tab **Riwayat**: semua sesi tersimpan di HP, bisa disaring
   (Semua / Push-Up / Sit-Up) dan dihapus satu per satu.
2. Tulisan **"belum tersinkron"** artinya sesi belum tercadangkan ke
   server — ketuk **Sinkronkan ke Laragon** (butuh satu WiFi dengan laptop
   server menyala).

## 6. Cara membaca statistik
Tab **Statistik**: **Streak** (berapa hari beruntun latihan — putus sehari
= mulai dari 0 lagi), grafik batang 7 hari terakhir, total sesi/rep/durasi,
dan rincian per olahraga.

## 7. Tips agar hitungan akurat
- Ruangan **terang**, pakai baju **lengan pendek** dan tidak longgar
  (siku–pergelangan harus terlihat kamera).
- Pastikan **seluruh badan** masuk bingkai dari samping selama gerakan.
- Tahan 1 detik di posisi atas dan bawah — gerakan terlalu cepat tidak
  terbaca.
- Kalau rep tidak bertambah padahal gerakan sudah penuh, catat **angka
  Sudut** di posisi atas dan bawah, lalu laporkan ke pengembang untuk
  kalibrasi.

## 8. Kalau ada masalah
| Gejala | Tindakan |
|---|---|
| Error "alamat tidak aman / kamera diblokir" | IP laptop berubah → whitelist hangus. Ulangi chrome://flags → "Insecure origins treated as secure" → isi origin baru (lihat Bagian 2) → Relaunch |
| Error "izin ditolak" | Ketuk gembok di address bar → Izin → Kamera = Izinkan, muat ulang |
| Error "dipakai aplikasi lain" | Tutup aplikasi kamera lain, coba lagi |
| Skeleton tidak muncul | Pastikan seluruh badan dalam bingkai + ruangan terang, ketuk Ganti Kamera |
| Rep tidak bertambah | Gerakkan lebih lambat + penuh (lihat tips); catat angka Sudut |
| Tidak ada bunyi | Ketuk Tes Bunyi; cek volume media; cek izin Suara situs (ikon gembok di address bar) |
| Muncul "Layar gagal dimuat" | Ketuk Kembali ke Home, coba lagi; laporkan pesannya |
| Tidak bisa dibuka | Pastikan satu WiFi dengan laptop + laptop & Laragon menyala |
