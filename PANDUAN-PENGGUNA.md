# Panduan Penggunaan FitDiscipline

## 1. Apa itu FitDiscipline?
Aplikasi latihan **Push-Up, Sit-Up, Squat, dan Plank** yang menghitung
gerakan **otomatis lewat kamera** memakai AI di HP-mu sendiri (tidak ada
video yang dikirim ke mana pun). Push-Up/Sit-Up/Squat dihitung per **rep**;
Plank dihitung per **detik** selama form lurus. Cocok untuk menjaga
kedisiplinan latihan harian.

## 2. Persiapan pertama (sekali saja)
1. Buka aplikasinya di Chrome HP: `http://10.183.5.94/fitdiscipline-app/`
   (HP dan laptop harus satu WiFi yang sama; IP bisa berubah bila laptop
   ganti jaringan — tanyakan IP terbaru ke pengembang bila tidak terbuka).
2. Saat diminta, ketuk **Izinkan** untuk akses kamera.
3. Di Home, ketuk tombol kecil **🔊 Cek suara sebelum latihan** di bagian
   atas — kalau terdengar beep, audio siap. Kalau sunyi, besarkan
   **volume media** HP (bukan volume dering).
4. Opsional: menu Chrome (⋮) → **Tambahkan ke Layar Utama** agar terbuka
   seperti aplikasi biasa.

## 3. Cara latihan
1. Di Home, pilih **Push-Up / Sit-Up / Squat / Plank**. Atur dulu **Set**
   dan target per set (**Rep/set** atau **Detik/set** untuk Plank), lalu
   ketuk **Simpan target** (contoh: 3 set × 10 rep, atau 3 set × 30 detik).
   Khusus **Push-Up**, pilih **Posisi kamera: Samping / Depan** (lihat
   langkah 2).
2. Posisi HP sesuai pilihan:
   - **Samping** (default): letakkan HP **di samping badan** (tampilan
     samping, bukan dari depan), sandarkan agar stabil dan seluruh badan
     terlihat di layar.
   - **Depan**: berdirikan HP **di depan badan menghadap pengguna**
     (kamera depan dipakai otomatis) dan pastikan dada serta kedua lengan
     terlihat. Bisa diganti ke kamera belakang lewat **Ganti Kamera**.
3. Ketuk **Mulai**. Tunggu tulisan status "AI siap".
4. Lakukan gerakan dengan tempo terkontrol (jangan terburu-buru):
   - **Push-Up:** turunkan badan sampai siku menekuk (±90°), naikkan sampai
     lengan lurus. Badge berubah BAWAH (merah) → ATAS (hijau), tiap rep
     penuh berbunyi **beep**.
   - **Sit-Up (lutut ditekuk, kaki menapak):** bangkit sampai dada dekat
     lutut, rebahan kembali. Crunch setengah tidak dihitung — harus
     bangkit penuh.
   - **Squat:** berdiri tegak, tekuk lutut sampai paha sejajar lantai,
     lalu berdiri lagi. Jongkok setengah tidak dihitung.
   - **Plank:** tahan posisi dengan **bahu–pinggul–pergelangan kaki
     lurus**. Timer **hanya berjalan saat badge FORM BAIK**; bila form
     rusak, timer berhenti dan terdengar bunyi peringatan rendah.
5. Tombol saat latihan: **Jeda** (istirahat), **Ganti Kamera**
   (belakang/depan), **Set Berikutnya**, **Tes Bunyi**, **Selesai**.
6. Setelah set terakhir selesai, muncul **layar ringkasan** (total rep
   atau detik, set, durasi) — sesi otomatis tersimpan di HP.

## 4. Cara membuat jadwal
1. Buka tab **Jadwal** → pilih hari (Min–Sabtu) → pilih olahraga dan jam
   lewat kolom waktu → **+ Tambah**.
2. Jadwal aktif (On) akan muncul sebagai **kartu pengingat di Home** pada
   hari itu.
3. Geser tombol **On/Off** untuk menonaktifkan sementara, **Edit** untuk
   mengubah olahraga/jam, **Hapus** untuk membuang.
4. Catatan jujur: pengingat hanya muncul **saat aplikasi dibuka** —
   aplikasi tidak membunyikan alarm/notifikasi sendiri.

## 5. Cara melihat riwayat & mencadangkan data
1. Tab **Riwayat**: semua sesi tersimpan di HP, bisa disaring per olahraga
   (Push-Up / Sit-Up / Squat / Plank) dan dihapus satu per satu. Sesi Plank
   menampilkan **detik**, olahraga lain menampilkan **rep**.
2. Tulisan **"belum tersinkron"** artinya sesi belum tercadangkan ke
   server — ketuk **Sinkronkan ke Laragon** (butuh satu WiFi dengan laptop
   server menyala).

## 6. Pengaturan aplikasi
Buka ikon **gear** di kanan atas header.
- **Suara Latihan:** hidupkan/matikan **Mute**, atur **Volume**, lalu ketuk
  **Tes Bunyi** untuk memastikan audio siap sebelum latihan.
- **Tampilan:** pilih **Sistem** (mengikuti tema HP), **Terang**, atau **Gelap**.
- **Data:**
  - **Ekspor Data** menyimpan riwayat, jadwal, dan target ke file JSON.
  - **Impor Data** menggabungkan backup: sesi yang belum ada ditambahkan,
    sedangkan jadwal dan target dari backup diterapkan. Sesi duplikat dilewati.
  - **Isi data contoh** menambahkan beberapa sesi contoh agar grafik 7 hari,
    streak, dan Riwayat bisa langsung didemokan.
  - **Hapus data contoh** hanya membuang sesi bertanda **contoh**; sesi asli
    tidak tersentuh.
  - **Hapus Riwayat Latihan** hanya menghapus riwayat di HP ini. Data di server
    tetap ada dan bisa muncul lagi bila kamu menekan Sinkronkan di Riwayat.

## 7. Cara membaca statistik
Tab **Statistik**: **Streak** (berapa hari beruntun latihan — putus sehari
= mulai dari 0 lagi), grafik batang 7 hari terakhir, total sesi/rep/
detik tahan/durasi, dan rincian per olahraga (Plank memakai satuan detik).

## 8. Tips agar hitungan akurat
- Ruangan **terang**, pakai baju **lengan pendek** dan tidak longgar
  (siku–pergelangan harus terlihat kamera).
- Pastikan **seluruh badan** masuk bingkai sesuai posisi yang dipilih
  (samping: dari samping; depan: dada dan kedua lengan terlihat).
- Mode **Depan** memakai sudut yang berbeda dari mode Samping. Bila rep
  tidak bertambah padahal gerakan sudah penuh, catat angka **Sudut** di
  posisi atas dan bawah lalu laporkan ke pengembang untuk kalibrasi.
- Tahan 1 detik di posisi atas dan bawah — gerakan terlalu cepat tidak
  terbaca.
- **Squat:** pastikan lutut dan pergelangan kaki terlihat dari samping.
- **Plank:** seluruh badan dari bahu sampai kaki harus masuk bingkai;
  jangan biarkan pinggul turun atau naik.
- Kalau rep/timer tidak bertambah padahal gerakan sudah benar, catat
  **angka Sudut** lalu laporkan ke pengembang untuk kalibrasi.

## 9. Kalau ada masalah
| Gejala | Tindakan |
|---|---|
| Error "alamat tidak aman / kamera diblokir" | IP laptop berubah → whitelist hangus. Ulangi chrome://flags → "Insecure origins treated as secure" → isi origin baru (lihat Bagian 2) → Relaunch |
| Error "izin ditolak" | Ketuk gembok di address bar → Izin → Kamera = Izinkan, muat ulang |
| Error "dipakai aplikasi lain" | Tutup aplikasi kamera lain, coba lagi |
| Skeleton tidak muncul | Pastikan seluruh badan dalam bingkai + ruangan terang, ketuk Ganti Kamera |
| Rep tidak bertambah | Gerakkan lebih lambat + penuh (lihat tips); catat angka Sudut |
| Timer Plank tidak jalan | Pastikan badge FORM BAIK; luruskan bahu–pinggul–kaki dan masukkan seluruh badan ke bingkai |
| Tidak ada bunyi | Ketuk Cek suara sebelum latihan (Home) atau Tes Bunyi (saat latihan); cek volume media; cek izin Suara situs (ikon gembok di address bar) |
| Muncul "Layar gagal dimuat" | Ketuk Kembali ke Home, coba lagi; laporkan pesannya |
| Tidak bisa dibuka | Pastikan satu WiFi dengan laptop + laptop & Laragon menyala |
