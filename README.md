# FitDiscipline

FitDiscipline adalah **Progressive Web App (PWA)** untuk kedisiplinan olahraga dengan **AI pose detection on-device**. Aplikasi menghitung repetisi dan durasi tahan dari video kamera secara lokal di perangkat, menyimpan riwayat di IndexedDB, dan bisa menyinkronkan metadata sesi ke backend PHP + MySQL tanpa login.

- **Demo GitHub Pages:** `https://raficoeding.github.io/FitDiscipline_1.6/` *(jika Pages sudah aktif di repo `FitDiscipline_1.6`)*
- **Panduan pengguna:** [`PANDUAN-PENGGUNA.md`](PANDUAN-PENGGUNA.md)
- **Catatan arsitektur/blueprint:** [`BLUEPRINT-PWA.md`](BLUEPRINT-PWA.md)
- **Sumber repo GitHub:** `https://github.com/RafiCEOding/FitDiscipline_1.6.git`

## Fitur utama

- **Pose detection on-device** memakai MediaPipe Pose Landmarker (`pose_landmarker_lite.task`) + WASM di Web Worker; frame kamera tidak dikirim ke server.
- **Olahraga aktif:**
  - `PUSH_UP` — Push-Up, hitung rep, posisi kamera **Samping** atau **Depan**.
  - `SIT_UP` — Sit-Up, hitung rep.
  - `SQUAT` — Squat, hitung rep.
  - `PLANK` — Plank, hitung **detik tahan**; timer hanya maju selama form valid.
- **Target set & rep/detik** per olahraga, bisa diubah di Home.
- **Jadwal** harian mingguan, pengingat in-app saat app dibuka/kembali aktif; tidak ada notifikasi sistem/alarm latar.
- **Riwayat** sesi lokal, sinkronisasi manual ke backend, filter per olahraga, dan empty state yang memandu memulai latihan.
- **Statistik**: streak harian, streak terpanjang, total sesi, total rep, total detik tahan, grafik 7 hari, breakdown per olahraga.
- **Target mingguan**: jumlah sesi target dalam 7 hari terakhir, default 5, bisa diatur 1–14 di Pengaturan; progres target ditampilkan di Statistik.
- **Lencana pencapaian**: streak **3/7/30 hari** berdasarkan streak terpanjang dan **rekor rep terbanyak** dalam satu sesi rep; Plank tidak dicampur sebagai rep.
- **Ringkasan pasca-latihan**: total rep/detik tahan, set selesai, durasi, **rekor baru**, dan **skor form sederhana**.
- **Skor form sederhana**: `FormScoreTracker` menghitung `round(frame form-valid / total frame * 100)`. Untuk olahraga rep, frame valid berarti pose utama terlacak; untuk Plank, frame valid juga harus memenuhi toleransi form. Tanpa frame, skor `0`.
- **Data contoh**: isi 7 sesi contoh untuk melihat Statistik/Riwayat, lalu hapus hanya data contoh tanpa menghapus data asli.
- **Pengaturan** dari tombol gear di header: tema **Sistem/Terang/Gelap**, audio mute + volume, tes bunyi, target mingguan, ekspor/impor backup JSON, hapus riwayat lokal, dan tombol data contoh.
- **PWA/offline**: service worker cache app shell + model + WASM; core latihan tetap bisa dipakai offline; sinkronisasi backend butuh jaringan dan backend berjalan; pengingat tetap in-app.
- **Install aplikasi**: tombol **Install aplikasi** muncul di header saat browser memancarkan `beforeinstallprompt`; memakai `PwaInstallManager`, `prompt()`, `userChoice`, `appinstalled`, dan menyembunyikan tombol saat sudah standalone/terinstall.
- **Aksesibilitas mobile**: layout responsif, target sentuh cukup besar, kontras teks, navigasi bawah, kamera hanya diisi saat latihan.

## Screenshot

Screenshot di bawah dibuat dari aplikasi di repo ini pada viewport **780×1688**.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/home.png" alt="Home FitDiscipline" width="240"><br><sub>Home</sub></td>
    <td align="center"><img src="docs/screenshots/stats.png" alt="Statistik FitDiscipline" width="240"><br><sub>Statistik</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/history.png" alt="Riwayat FitDiscipline" width="240"><br><sub>Riwayat</sub></td>
    <td align="center"><img src="docs/screenshots/settings-dark.png" alt="Pengaturan mode gelap FitDiscipline" width="240"><br><sub>Pengaturan mode gelap</sub></td>
  </tr>
</table>

## Teknologi

### Frontend

- TypeScript 5.x **strict mode**
- Vite 6
- Web Components native
- CSS design tokens
- Dexie.js / IndexedDB untuk data lokal
- localStorage untuk preferensi ringan
- MediaPipe Tasks Vision (`@mediapipe/tasks-vision`) + WASM
- Web Worker untuk inferensi pose
- Web Audio API untuk sinyal rep/tes bunyi
- PWA manifest + Service Worker

### Backend

- PHP native 8.x
- MySQL 8 `utf8mb4`
- Tanpa login; identitas perangkat memakai `device_id` UUID v4 + header `X-Device-Id`
- Endpoint:
  - `GET /api/health`
  - `POST /api/v1/sync/push`
  - `GET /api/v1/sync/pull?device_id=...&since=...`
- Skema database di `fitdiscipline-api/sql/schema.sql`
- Aman retry karena `client_uuid` idempoten di sisi server

### Testing & CI

- Vitest untuk unit test domain, state machine, pose, preferences, backup, demo data, sync validation.
- GitHub Actions:
  - `.github/workflows/ci.yml`: `npm ci` → `npm test` → `npm run build`.
  - `.github/workflows/deploy.yml`: test lalu build `--mode github`, deploy GitHub Pages.

## Struktur folder

```text
.
├── .github/workflows/        # CI + deploy GitHub Pages
├── docs/screenshots/         # screenshot README
├── PANDUAN-PENGGUNA.md       # panduan pemakai
├── BLUEPRINT-PWA.md          # arsitektur & rancangan PWA
├── fitdiscipline-app/
│   ├── public/
│   │   ├── icons/
│   │   ├── manifest.webmanifest
│   │   ├── sw.js             # service worker
│   │   ├── models/           # pose_landmarker_lite.task
│   │   └── mediapipe/wasm/   # WASM MediaPipe lokal
│   ├── src/
│   │   ├── ai/               # sudut, EMA, rep engine, hold engine, form score, helper worker
│   │   ├── core/             # preferences, theme, audio, backup, PWA install
│   │   ├── data/             # Dexie DB, repository, demo, sync client, stats
│   │   ├── domain/           # model + exercise registry
│   │   ├── ui/               # screens + CSS tokens
│   │   ├── workers/          # pose-worker.ts
│   │   └── main.ts
│   ├── tests/                # Vitest
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
└── fitdiscipline-api/
    ├── api/                  # health.php, push.php, pull.php, validate.php
    ├── config/db.php
    ├── sql/schema.sql
    ├── index.php
    └── .htaccess
```

## Menjalankan lokal

### Prasyarat

- Node.js 22
- npm
- Browser modern dengan akses kamera pada **secure context**: `localhost` atau HTTPS
- Untuk backend lokal: **Laragon/Apache**, PHP 8, MySQL
- Frontend dev memakai Vite port `5173`; preview port `4174`
- Backend lokal yang dipakai saat app di-serve di Laragon: `http://localhost/fitdiscipline-api`

### Frontend

```bash
cd fitdiscipline-app
npm ci
npm run dev
```

Build production lokal:

```bash
npm run build
npm run preview
```

Base Vite lokal adalah `/fitdiscipline-app/`. Build output ada di `fitdiscipline-app/dist/`; saat menyalin ke Laragon `C:\laragon\www\fitdiscipline-app`, **pertahankan `.htaccess`** di target. Pada Windows, app bisa dibuka di `http://localhost/fitdiscipline-app/`.

Build untuk GitHub Pages:

```bash
npm run build -- --mode github
```

Mode `github` memakai base `/FitDiscipline_1.6/`; workflow deploy memakai mode ini.

### Backend Laragon

1. Salin/serve folder `fitdiscipline-api` di `C:\laragon\www\fitdiscipline-api`.
2. Buat database `fitdiscipline` MySQL 8 `utf8mb4`.
3. Impor skema `fitdiscipline-api/sql/schema.sql`, misalnya lewat phpMyAdmin/Laragon atau `mysql -u root < sql/schema.sql`.
4. Sesuaikan kredensial di `fitdiscipline-api/config/db.php` bila bukan `root` tanpa password.
5. Cek health di `http://localhost/fitdiscipline-api/api/health`.

Default API frontend adalah **origin yang sama + `/fitdiscipline-api`**. Saat mengembangkan frontend dengan Vite, gunakan override query:

```text
http://localhost:5173/fitdiscipline-app/?api=http://localhost/fitdiscipline-api
```

Pada GitHub Pages, app tetap bisa dipakai offline tanpa backend; sinkronisasi backend butuh URL API terpisah lewat `?api=https://...` dan CORS sesuai konfigurasi server. Untuk hosting yang sama (mis. Laragon), backend dan app sebaiknya satu origin supaya tidak perlu CORS.

## Pengujian & kualitas

Dari `fitdiscipline-app`:

```bash
npm test              # vitest run
npm run test:watch    # watch mode
npm run typecheck     # tsc --noEmit
npm run build         # tsc --noEmit + vite build
```

CI yang ditambahkan untuk tahap D menjalankan `npm ci`, `npm test`, dan `npm run build` di `fitdiscipline-app`.

## Pose detection: cara kerja

1. Browser mengambil frame dari kamera `getUserMedia`.
2. Frame dikirim ke `pose-worker.ts`; **tidak diupload ke backend**.
3. MediaPipe menghasilkan **33 landmark tubuh** per frame.
4. Kode aplikasi memilih sisi tubuh yang lebih terlihat (`LEFT`/`RIGHT` atau auto-side), menghitung sudut, lalu menerapkan smoothing **EMA**, ambang enter/exit, **hysteresis**, dan **debounce `minFramesPerState`** untuk mengurangi noise.
5. **Olahraga ber-repetisi** memakai `RepCounterEngine` state machine seperti `IDLE → MOVING_UP → UP → MOVING_DOWN → DOWN`; satu rep dihitung saat konfirmasi ATAS diikuti konfirmasi BAWAH yang stabil. Konfigurasi direction-aware mendukung olahraga yang “atas” berarti sudut kecil atau sudut besar.
6. **Plank** memakai `HoldEngine`; timer hanya maju saat form valid, dan tidak memajukan waktu jika landmark tidak terlihat atau form keluar toleransi.
7. Pengaturan per-olahraga ada di `src/domain/model/pose-config.ts` + `exercise-registry.ts`; threshold dihitung dalam derajat dan sebaiknya dikalibrasi dengan perangkat/kamera asli.

## Privasi & data

- Inferensi pose berjalan **on-device**; video/frame kamera tidak dikirim ke server FitDiscipline.
- Kamera hanya dibuka saat layar latihan aktif dan dilepas saat keluar.
- Data sesi disimpan di IndexedDB perangkat; preferensi ringan di localStorage; tidak ada login/server-side profile.
- Backend menerima hanya **metadata sesi** untuk sinkronisasi (ID, olahraga, tanggal, rep/set, durasi, status), bukan video/foto/gambar.
- Backup JSON **tidak** memasukkan `deviceId`, preferensi perangkat, cache, atau kredensial; impor memuat sesi secara merge berdasarkan `clientUuid`, bukan restore replace-all.
- Data contoh (`isDemo`) ditandai “contoh”, tidak masuk sinkronisasi backend, dan bisa dihapus hanya data contoh.

## Keterbatasan & catatan

- Hasil pose bergantung pada pencahayaan, jarak kamera, kualitas kamera, pakaian, oklusi, dan apakah **seluruh tubuh** terlihat. Sisi yang tertutup dapat membuat hitungan berhenti atau tidak akurat.
- Kebutuhan kamera memakai secure context: gunakan `localhost` atau HTTPS; browser bisa memblokir kamera atau audio sampai ada interaksi pengguna.
- Model + WASM berbobot; unduhan pertama membutuhkan jaringan, lalu disimpan cache oleh service worker sejauh browser mengizinkan.
- Pengingat hanya di dalam aplikasi; tidak ada notifikasi OS, push, alarm, atau pengingat latar.
- **Hapus riwayat lokal** hanya menghapus data lokal; data server tidak ikut terhapus dan bisa kembali saat sinkronisasi.
- Sinkronisasi backend manual dari Riwayat; tidak ada login multi-device/cloud account.
- Threshold deteksi berbasis sudut tidak menggantikan pelatihan/profesionalisme; koreksi postur tetap dibutuhkan.
- `PUSH_UP` memiliki posisi Samping/Depan, tetapi tidak semua olahraga memiliki view FRONT.
- **Jumping Jack belum aktif** (tidak ada di registry); olahraga aktif hanya Push-Up, Sit-Up, Squat, Plank.
- Tidak ada lisensi yang disertakan.

## Tahap berikutnya

C.2, C.3, dan C.4 sudah ditambahkan lokal. B.7 Jumping Jack tetap opsional dan belum aktif. Catatan commit proses tetap mengikuti preferensi pengguna; perubahan saat ini tidak dilakukan otomatis sebagai commit.
