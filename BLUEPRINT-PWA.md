# BLUEPRINT APLIKASI FITDISCIPLINE — REVISI PWA
## Progressive Web App - Kedisiplinan Olahraga dengan AI On-Device

**Dokumen ini adalah REVISI dari `BLUEPRINT.md` (versi native Android).**
Blueprint asli **tidak diubah** dan tetap menjadi rujukan. Seluruh deviasi
didaftarkan transparan di **§10 PETA DEVIASI** — baca itu dulu kalau mau tahu
apa yang berbeda dan alasannya.

- **Basis keputusan:** user memilih *Opsi B* (in-app reminder, tanpa alarm
  sistem) dan *PWA murni* (tanpa wrapper TWA/APK).
- **Status:** disetujui untuk implementasi.

---

## 1. TECH STACK

| Komponen | Teknologi | Alasan |
|---|---|---|
| **Bahasa** | TypeScript 5.x (strict) | Setara Kotlin: type-safe, sesuai Clean Architecture |
| **Build tool** | Vite 6 | Cepat, HMR, build statis untuk Laragon |
| **UI** | Web Components + CSS Design Token |_Setara Jetpack Compose + Material 3_ |
| **Architecture** | Clean Architecture 3-Layer + MVVM-ish | Sama persis seperti blueprint asli |
| **DI** | Factory + Container (tanpa Hilt) | Pengganti Hilt; nol dependency berat |
| **Database** | Dexie.js (IndexedDB) | Pengganti Room; type-safe, queryable, transaksi |
| **Preferences** | localStorage + IndexedDB | Pengganti DataStore |
| **AI/CV** | `@mediapipe/tasks-vision` (WASM) di **Web Worker** | 33 landmark on-device, identik dengan native |
| **Camera** | `getUserMedia` + `<video>` + Canvas | Pengganti CameraX |
| **Offline** | Service Worker + Workbox | Pengganti Foreground Service |
| **Sync** | Background Sync API | Pengganti WorkManager |
| **Scheduler** | In-app reminder (lihat §5) | Keputusan user Opsi B |
| **Audio feedback** | Web Audio API (`OscillatorNode`) | Bunyi konfirmasi rep — **pengganti getar**, sesuai permintaan user |
| **Backend** | PHP native + MySQL di Laragon (SUDAH SELESAI) | Sudah teruji; tidak berubah |
| **Testing** | Vitest | Porting dari unit test state machine |

**MediaPipe Model:** `pose_landmarker_lite.task` (default, ~5,8 MB varian float16)
di-host lokal (bukan CDN) agar Service Worker bisa cache dan app tetap jalan offline.

**Catatan hosting model pada PWA:**
- Model di-host di `public/models/pose_landmarker_lite.task`
- WASM di-host di `public/mediapipe/wasm/` (FilesetResolver diarahkan lokal)
- Worker memakai `{ type: "module" }`

---

## 2. ARSITEKTUR APLIKASI (Clean Architecture 3-Layer)

```
┌─────────────────────────────────────────────────┐
│           PRESENTATION LAYER                     │
│  Web Components + Screen Controller + Router    │
└──────────────────────┬──────────────────────────┘
                       │ depends on
┌──────────────────────▼──────────────────────────┐
│              DOMAIN LAYER                        │
│  Services + Domain Models + Repository Ifaces   │
│  (Pure TypeScript — nol browser/Android API)    │
└──────────────────────┬──────────────────────────┘
                       │ implemented by
┌──────────────────────▼──────────────────────────┐
│               DATA LAYER                         │
│  Dexie (IndexedDB) + DAO + Repository Impl      │
│  MediaPipe Worker + getUserMedia Integration     │
│  In-app Reminder Scheduler + Service Worker      │
└─────────────────────────────────────────────────┘
```

### Package Structure

```
fitdiscipline-app/
├── index.html
├── manifest.webmanifest
├── sw.js                         # Service Worker
├── public/
│   ├── models/pose_landmarker_lite.task
│   └── mediapipe/wasm/           # FilesetResolver lokal
├── src/
│   ├── di/                       # Factory + container
│   │   └── container.ts
│   ├── domain/
│   │   ├── model/
│   │   │   ├── exercise.ts       # Model latihan
│   │   │   ├── pose-type.ts      # Enum: PUSH_UP, SIT_UP
│   │   │   ├── pose-config.ts    # Konfigurasi pose
│   │   │   ├── workout-session.ts
│   │   │   ├── streak.ts
│   │   │   └── schedule.ts
│   │   ├── repository/
│   │   │   ├── exercise-repository.ts
│   │   │   ├── schedule-repository.ts
│   │   │   └── stats-repository.ts
│   │   └── service/              # Use Case → Service
│   │       ├── start-workout-service.ts
│   │       ├── log-workout-service.ts
│   │       ├── get-streak-service.ts
│   │       ├── schedule-reminder-service.ts
│   │       └── calculate-stats-service.ts
│   ├── data/
│   │   ├── local/
│   │   │   ├── db.ts             # Dexie schema
│   │   │   └── dao/
│   │   │       ├── exercise-dao.ts
│   │   │       ├── workout-session-dao.ts
│   │   │       └── schedule-dao.ts
│   │   ├── remote/
│   │   │   └── sync-client.ts    # POST push / GET pull (Laragon)
│   │   └── repository/
│   │       ├── exercise-repository-impl.ts
│   │       ├── schedule-repository-impl.ts
│   │       └── stats-repository-impl.ts
│   ├── workers/
│   │   └── pose-worker.ts        # MediaPipe WASM di worker
│   ├── ai/
│   │   ├── pose-landmarker-helper.ts  # Worker bridge
│   │   ├── rep-counter-engine.ts      # State machine (PRIORITAS TINGGI)
│   │   └── angle-utils.ts             # Hitung sudut, EMA
│   ├── ui/
│   │   ├── router.ts
│   │   ├── screens/
│   │   │   ├── home-screen.ts
│   │   │   ├── picker-screen.ts
│   │   │   ├── schedule-screen.ts
│   │   │   ├── workout-screen.ts
│   │   │   ├── history-screen.ts
│   │   │   ├── stats-screen.ts
│   │   │   └── summary-screen.ts
│   │   ├── components/           # Overlay, counter, cards
│   │   └── theme/
│   │       └── tokens.css
│   └── core/
│       ├── reminder.ts           # In-app reminder (§5)
│       └── service-worker-reg.ts
└── tests/
    └── rep-counter-engine.test.ts
```

---

## 3. RANCANGAN UML

### 3.1 Use Case Diagram (sama, hard interlock dihapus → in-app reminder)

```
                    ┌─────────────────────────────────────────────────┐
                    │              FitDiscipline PWA                    │
   ┌──────┐         │                                                 │
   │      │─────────┼──▶ Atur Jadwal Latihan  │                        │
   │      │─────────┼──▶ Pilih Jenis Olahraga │                        │
   │      │─────────┼──▶ Mulai Sesi Latihan   │                        │
   │      │         │            │                                    │
   │      │         │            ▼                                    │
   │ User │         │  ┌─────────────────────┐                        │
   │      │─────────┼──▶ Hitung Rep Otomatis  │◄──────┐              │
   │      │         │  │ (AI Pose Detection)  │       │              │
   │      │─────────┼──▶ Selesaikan Sesi      │       │ Deteksi     │
   │      │─────────┼──▶ Lihat Riwayat Latihan│       │ Pose        │
   │      │─────────┼──▶ Lihat Statistik      │───────┘ (MediaPipe) │
   │      │─────────┼──▶ Lihat Pengingat      │                        │
   │      │         │  │ Latihan Hari Ini     │ (Baru, in-app)        │
   └──────┘         │  └─────────────────────┘                        │
                    └─────────────────────────────────────────────────┘
```

**Perubahan vs asli:** use case "Terima Alarm/Notifikasi" dan "Buka App paksa"
diubah menjadi "Lihat Pengingat Latihan Hari Ini" (dibuka saat app aktif).

### 3.2 Activity Diagram — Deteksi Kamera & Penghitungan Rep

```
┌──────────────────┐
│  Buka Home       │
└────────┬─────────┘
         ▼
┌──────────────────┐
│ Lihat Pengingat  │──▶ Tampilkan "Latihan jam 7:00"
│ Hari Ini         │     (dari jadwal; Opsi B)
└────────┬─────────┘
         ▼
┌──────────────────┐
│ Pilih Olahraga:  │
│  • Push-Up       │
│  • Sit-Up        │
└────────┬─────────┘
         ▼
┌──────────────────┐
│ Load PoseConfig  │ (threshold dll, identik native)
└────────┬─────────┘
         ▼
┌──────────────────┐
│ Minta Izin       │
│ getUserMedia     │──▶ camera permission
└────────┬─────────┘
         ▼
┌──────────────────┐
│ Inisialisasi     │ MediaPipe WASM di Web Worker
│ PoseLandmarker   │ (bukan blocking UI thread)
│ + getUserMedia   │
└────────┬─────────┘
         ▼
┌──────────────────┐
│ Preview Kamera   │──▶ Overlay 33 Pose Landmarks
│ (real-time)      │    (Canvas di atas <video>)
└────────┬─────────┘
         ▼
┌──────────────────┐     ┌──────────────────────────┐
│ Loop:            │────▶│ pose-worker.ts           │
│ tiap frame baru  │     │ detectForVideo(video,ts) │
│ (requestVideoFrame│     └───────────┬──────────────┘
│  Callback)       │                 ▼
└──────────────────┘     ┌──────────────────────────┐
                         │ 33 landmarks (x,y,z,      │
                         │ visibility)               │
                         └───────────┬──────────────┘
                                     ▼
                         ┌──────────────────────────┐
                         │ RepCounterEngine          │
                         │ (state machine, DI DALAM  │
                         │  worker):                 │
                         │ angle = ∠ a-b-c           │
                         │ State: IDLE→UP→DOWN→IDLE  │
                         │ + EMA smoothing           │
                         │ + confidence filter       │
                         │ + minFramesPerState       │
                         └───────────┬──────────────┘
                                     ▼
                         ┌──────────────────────────┐
                         │ Rep Detected?             │
                         └──────┬──────────┬────────┘
                            Yes │          │ No
                                ▼          ▼
                     ┌──────────────┐  ┌──────────┐
                     │ Update UI:   │  │ Continue │
                     │ Rep + Bunyi │  └──────────┘
                     └──────┬───────┘
                            ▼
                     ┌──────────────────┐
                     │ Target Tercapai? │
                     └────┬─────────┬───┘
                      Yes │         │ No ──▶ Loop
                          ▼
┌──────────────────┐
│ Selesai / Set    │──▶ Simpan ke Dexie ──▶ Tandai pending_sync=1
└──────────────────┘         │
                            ▼
                  ┌─────────────────────┐
                  │ Sync ke Laragon     │ (Background Sync API)
                  │ (kalau online)      │ POST /api/v1/sync/push
                  └─────────────────────┘
```

### 3.3 Class Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                        DOMAIN LAYER                         │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────────┐      ┌──────────────────────────┐      │
│  │   Exercise      │      │    WorkoutSession        │      │
│  ├─────────────────┤      ├──────────────────────────┤      │
│  │ id: string      │      │ id: string (UUID)        │      │
│  │ name: string    │      │ exerciseId: string       │      │
│  │ targetReps: int │      │ date: string (ISO date)  │      │
│  │ targetSets: int │      │ completedReps: number    │      │
│  │ poseType        │      │ completedSets: number    │      │
│  └─────────────────┘      │ durationSecs: number     │      │
│                            │ isCompleted: boolean     │      │
│  ┌─────────────────┐      │ clientUuid: string       │  ◄── BARU
│  │    Schedule     │      │ pendingSync: boolean     │  ◄── BARU
│  ├─────────────────┤      │ updatedAt: number        │  ◄── BARU
│  │ id: string      │      └──────────────────────────┘      │
│  │ exerciseId      │                                        │
│  │ dayOfWeek: 0-6  │      ┌──────────────────────────┐      │
│  │ hour, minute    │      │      UserStats           │      │
│  │ isEnabled       │      ├──────────────────────────┤      │
│  └─────────────────┘      │ currentStreak, longest   │      │
│                            │ totalWorkouts, totalReps │      │
│  ┌─────────────────┐      │ thisWeekCount            │      │
│  │ PoseConfig      │      └──────────────────────────┘      │
│  ├─────────────────┤                                        │
│  │ primaryAngle    │      ┌──────────────────────────┐      │
│  │ upThreshold     │      │  RepState (enum)         │      │
│  │ downThreshold   │      ├──────────────────────────┤      │
│  │ hysteresis      │      │ IDLE / MOVING_UP /       │      │
│  │ minFrames       │      │ UP / MOVING_DOWN / DOWN  │      │
│  │ upIsSmallAngle  │ ◄─── Direction flag (fix)    │      │
│  │ formCheck       │      └──────────────────────────┘      │
│  └─────────────────┘                                        │
│  ┌────────────────────────────────────────────────────────┐ │
│  │  <<interface>> ExerciseRepository                      │ │
│  │  +getExercises(): Promise<Exercise[]>                  │ │
│  │  +getExercise(id): Promise<Exercise>                    │ │
│  │  <<interface>> ScheduleRepository                      │ │
│  │  +getSchedules() / addSchedule / delete / toggle        │ │
│  │  <<interface>> StatsRepository                          │ │
│  │  +getStreak() / getHistory() / getWeeklyStats()         │ │
│  └────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│                         DATA LAYER                          │
├─────────────────────────────────────────────────────────────┤
│  ┌────────────────────────────────────────────────────────┐ │
│  │                    Dexie Database                       │ │
│  │  Tables: exercises, workout_sessions, schedules         │ │
│  │  + SyncClient (fetch ke Laragon)                        │ │
│  └────────────────────────────────────────────────────────┘ │
│  ┌────────────────────────────────────────────────────────┐ │
│  │              SyncClient (SUDAH ADA di backend)          │ │
│  │  +push(sessions[]): Promise<void>   → /api/v1/sync/push│ │
│  │  +pull(since): Promise<Session[]>  → /api/v1/sync/pull│ │
│  └────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│                          AI LAYER                           │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────────────────────────────────────────────┐   │
│  │            pose-worker.ts (Web Worker)                │   │
│  │  - PoseLandmarker (WASM, di worker)                   │   │
│  │  - RepCounterEngine (juga di worker)                   │   │
│  │  + onmessage: {video, timestampMs, config}             │   │
│  │  + postMessage: {landmarks, repCount, state, angle}    │   │
│  └──────────────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────┐   │
│  │            RepCounterEngine                           │   │
│  │  -currentState: RepState                              │   │
│  │  -repCount: number                                    │   │
│  │  -config: PoseConfig                                  │   │
│  │  -emaAngle: number                                    │   │
│  │  +processLandmarks(landmarks): RepResult               │   │
│  │  +reset()                                              │   │
│  │  -calculateAngle(a, b, c): number                     │   │
│  │  -isInUpZone / isInDownZone (direction-aware)         │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│                    PRESENTATION LAYER                       │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────────────┐  ┌────────────────────────┐        │
│  │   WorkoutScreen     │  │    HomeScreen          │        │
│  ├─────────────────────┤  ├────────────────────────┤        │
│  │ -uiState            │  │ -uiState               │        │
│  │ +uiState            │  │ +uiState               │        │
│  │ +startWorkout()     │  │ +loadReminder()        │  ◄── BARU
│  │ +stopWorkout()      │  │ +loadTodaySchedule()   │        │
│  │ +onRepCountUpdated()│  │ +quickStartWorkout()   │        │
│  │ +nextSet()          │  └────────────────────────┘        │
│  └─────────────────────┘                                    │
│  ┌─────────────────────┐  ┌────────────────────────┐        │
│  │   StatsScreen       │  │   ReminderService      │        │
│  ├─────────────────────┤  ├────────────────────────┤        │
│  │ -uiState            │  │ +getTodayReminder()    │  ◄── BARU
│  │ +loadStats()        │  │ (cek jadwal vs waktu   │        │
│  │ +loadHistory()      │  │  sekarang, Opsi B)     │        │
│  └─────────────────────┘  └────────────────────────┘        │
└─────────────────────────────────────────────────────────────┘
```

---

## 4. RANCANGAN DATABASE (Dexie / IndexedDB)

Skema mengikuti Room asli + kolom sync dari desain backend.

### Tabel exercises
| Field | Tipe | Constraint |
|---|---|---|
| id | string | PK (uuid) |
| name | string | — |
| targetReps | number | — |
| targetSets | number | — |
| poseType | string | PUSH_UP \| SIT_UP |

### Tabel workout_sessions
| Field | Tipe | Constraint | Index |
|---|---|---|---|
| id | string | PK (uuid) | — |
| exerciseId | string | FK | ✓ |
| date | string | ISO YYYY-MM-DD | ✓ |
| completedReps | number | — | — |
| completedSets | number | — | — |
| durationSeconds | number | — | — |
| isCompleted | boolean | — | — |
| clientUuid | string | UNIQUE | ✓ |
| pendingSync | boolean | default false | ✓ |
| updatedAt | number | epoch ms | ✓ |

### Tabel schedules
| Field | Tipe | Constraint |
|---|---|---|
| id | string | PK (uuid) |
| exerciseId | string | FK |
| dayOfWeek | number | 0=Minggu … 6=Sabtu |
| hour | number | 0–23 |
| minute | number | 0–59 |
| isEnabled | boolean | default true |

### Tabel devices
| Field | Tipe | Constraint |
|---|---|---|
| deviceId | string | PK (UUID v4, dibuat di klien) |
| createdAt | number | epoch ms |

### Query Penting (mirip DAO asli)
```typescript
// workout-session-dao.ts
getAllSessions(): Promise<WorkoutSession[]>          // order by date desc
getSessionsSince(startDate): Promise<WorkoutSession[]>
getPendingSync(): Promise<WorkoutSession[]>          // pendingSync = true
markSynced(ids: string[]): Promise<void>             // pendingSync = false

// schedule-dao.ts
getActiveSchedules(): Promise<Schedule[]>            // isEnabled = true
getSchedulesForDay(day: number): Promise<Schedule[]> // dayOfWeek = day

// SyncClient (sudah ada backend, tinggal klien)
push(sessions): Promise<void>    // POST /api/v1/sync/push
pull(since): Promise<Session[]>  // GET  /api/v1/sync/pull?since=
```

---

## 5. SMART SCHEDULER — IN-APP REMINDER (Opsi B)

**Keputusan: tidak ada alarm sistem.** Web tidak punya Web API untuk alarm lokal
tepat waktu (Notification Triggers API dibatalkan; service worker mati dalam
menit; `setTimeout` di-throttle saat background). decided: **in-app reminder**.

### Cara Kerja
```
┌──────────────────────────────────────────┐
│  App dibuka / resumed (visibilitychange) │
└────────┬─────────────────────────────────┘
         ▼
┌──────────────────────────────────────────┐
│ ReminderService.getTodayReminder()       │
│  - Ambil schedules isEnabled=true        │
│  - Filter dayOfWeek = hari ini           │
│  - Bandingkan dengan waktu sekarang      │
└────────┬─────────────────────────────────┘
         ▼
┌──────────────────────────────────────────┐
│ Ada jadwal hari ini?                     │
│  • Sudah lewat ≤ 2 jam  → "Waktunya!"    │
│  • Mendatang             → "Jam 7:00"    │
│  • Sudah lewat > 2 jam   → disembunyikan │
└────────┬─────────────────────────────────┘
         ▼
┌──────────────────────────────────────────┐
│ Tampilkan kartu di Home Screen          │
│ + tombol "Mulai" → langsung ke Picker   │
└──────────────────────────────────────────┘
```

**Perilaku saat app aktif (bukan idle):**
- Service Worker menjaga scheduling ringan: setiap kali app dibuka,
  `visibilitychange` memicu pengecekan. Tidak ada push dari server.
- Kartu pengingat **tidak** membunyikan apa pun dan **tidak** bergetar —
  murni teks di dalam halaman Home. (Bunyi hanya ada di layar Workout
  sebagai konfirmasi rep, lihat §7 butir 4.)

**Yang tidak ada (dicatat jujur):**
- Tidak berbunyi saat HP terkunci atau app ditutup
- Tidak ada "hard interlock" (buka app paksa)
- Pengguna harus membuka app secara berkala untuk melihat pengingat

**Alternatif masa depan (bukan bagian scope saat ini):** Web Push via VAPID
backend (membutuhkan backend menjadwalkan push). Ini Opsi A yang ditolak;
bisa ditambahkan nanti tanpa mengubah domain layer.

---

## 6. AI REP COUNTER

### 6.1 & 6.2 PoseType & PoseConfig — IDENTIK dengan native

```typescript
enum PoseType { PUSH_UP, SIT_UP }

interface AngleDefinition { a: number; b: number; c: number }

interface PoseConfig {
  primaryAngle: AngleDefinition;
  upThreshold: number;
  downThreshold: number;
  hysteresisMargin: number;
  minFramesPerState: number;
  upIsSmallAngle: boolean;   // false=PUSH_UP, true=SIT_UP
  landmarkSide: 'LEFT' | 'RIGHT' | 'AUTO';
  formCheck?: FormCheckConfig;
}
```

### 6.3 Konfigurasi Push-Up (IDENTIK)
- Landmark: `SHOULDER(11/12) → ELBOW(13/14) → WRIST(15/16)`
- Sudut: ∠ Shoulder-Elbow-Wrist
- `UP_THRESHOLD = 160°` (lengan lurus = ATAS)
- `DOWN_THRESHOLD = 90°` (siku menekuk = BAWAH)
- `HYSTERESIS = 10°`, `MIN_FRAMES = 5`
- `upIsSmallAngle = false`
- Form check: ∠ Shoulder-Hip-Ankle ≈ 180°±15° (opsional)

### 6.4 Konfigurasi Sit-Up (DIKALIBRASI — gaya lutut ditekuk, Revisi 3)
- Landmark: `SHOULDER(11/12) → HIP(23/24) → KNEE(25/26)`
- Sudut: ∠ Shoulder-Hip-Knee
- `UP_THRESHOLD = 70°` (badan terangkat penuh = ATAS; zona efektif ≤82°)
- `DOWN_THRESHOLD = 105°` (rebahan lutut ditekuk ≈100° = BAWAH; zona efektif ≥93°)
- Zona netral 82–93°: crunch dangkal tidak dihitung (anti false-positive)
- `HYSTERESIS = 12°`, `MIN_FRAMES = 5`
- `upIsSmallAngle = true` ← **perbaikan dari pseudocode native**
- Form check: kaki di bawah hip, ROM penuh
- Alasan: nilai lama (95°/150°) berasumsi kaki lurus (rebahan ≈150–180°).
  Sit-up standar lutut ditekuk + kaki menapak terbaca ±100° saat rebahan,
  sehingga threshold lama membuat rep TIDAK PERNAH terhitung. Lihat §10.

### 6.5 Tabel Perbandingan (Push-Up IDENTIK, Sit-Up Revisi 3)

| Parameter | Push-Up | Sit-Up |
|---|---|---|
| Landmark sudut utama | Sh→El→Wr (11-13-15/12-14-16) | Sh→Hip→Knee (11-23-25/12-24-26) |
| Sudut besar = ATAS | Ya | Tidak (sudut besar = BAWAH) |
| UP_THRESHOLD | 160° | 70° (Revisi 3, dulu 95°) |
| DOWN_THRESHOLD | 90° | 105° (Revisi 3, dulu 150°) |
| upIsSmallAngle | false | true |
| Hysteresis | 10° | 12° |
| Target default | 3×10 | 3×15 |

### 6.6 Algoritma State Machine — DIRECTION-AWARE

Berbeda dari pseudocode native yang ambigu. Perbaikan dilakukan:

```typescript
class RepCounterEngine {
  private state = RepState.IDLE;
  private repCount = 0;
  private stableFrames = 0;
  private emaAngle: number | null = null;

  constructor(private config: PoseConfig) {}

  processLandmarks(landmarks: NormalizedLandmark[]): RepResult {
    const angle = this.emaSmooth(this.calculatePrimaryAngle(landmarks));
    if (angle === null) {
      this.stableFrames = 0;
      return { repCount: this.repCount, lastAngle: null, state: this.state };
    }

    const inUp   = this.isInUpZone(angle);
    const inDown = this.isInDownZone(angle);

    // State machine
    if (inUp && this.state !== RepState.UP && this.state !== RepState.DOWN) {
      this.stableFrames++;
      if (this.stableFrames >= this.config.minFramesPerState) {
        this.state = RepState.UP;
        this.stableFrames = 0;
      } else {
        this.state = RepState.MOVING_UP;
      }
    } else if (inDown && (this.state === RepState.UP || this.state === RepState.MOVING_DOWN)) {
      this.stableFrames++;
      if (this.stableFrames >= this.config.minFramesPerState) {
        if (this.state === RepState.UP) this.repCount++;  // ← REP COMPLETE
        this.state = RepState.DOWN;
        this.stableFrames = 0;
      } else {
        this.state = RepState.MOVING_DOWN;
      }
    } else {
      this.stableFrames = 0;
      if (this.state === RepState.MOVING_UP)  this.state = RepState.IDLE;
      if (this.state === RepState.MOVING_DOWN) this.state = RepState.DOWN;
    }

    return { repCount: this.repCount, lastAngle: angle, state: this.state };
  }

  private isInUpZone(angle: number): boolean {
    const h = this.config.hysteresisMargin;
    return this.config.upIsSmallAngle
      ? angle <= this.config.upThreshold + h
      : angle >= this.config.upThreshold - h;
  }

  private isInDownZone(angle: number): boolean {
    const h = this.config.hysteresisMargin;
    return this.config.upIsSmallAngle
      ? angle >= this.config.downThreshold - h
      : angle <= this.config.downThreshold + h;
  }

  private emaSmooth(angle: number): number {
    const alpha = 0.3;
    this.emaAngle = this.emaAngle === null ? angle : alpha * angle + (1 - alpha) * this.emaAngle;
    return this.emaAngle;
  }
}
```

**Formula angle:** `acos(dot(u,v) / (|u|×|v|))` dalam radian → konversi derajat.

---

## 7. UI/UX KONSEPTUAL (7 SCREEN — IDENTIK)

```
┌──────────┐    ┌──────────┐    ┌─────────────────┐    ┌────────────────┐
│  Home    │───▶│ Exercise │───▶│ Workout Camera  │───▶│ Workout        │
│  + Reminder│   │  Picker  │    │ + Rep Counter   │    │ Summary        │
└────┬─────┘    └──────────┘    └────────────────┘    └────────────────┘
     │
     ├──▶ Schedule ──┐
     ├──▶ History  ──┼──▶ Stats
     └──▶ Stats    ──┘
```

### 1. Home Screen (+ Pengingat Baru)
- Header: greeting + streak badge
- **Kartu Pengingat (BARU):** "Latihan hari ini: Jam 19:00 · Push-Up" + tombol Mulai
- Quick Start: tombol besar "Mulai Latihan Cepat"
- Bottom nav: Home | Jadwal | Riwayat | Statistik

### 2. Exercise Picker Screen
- Kartu per olahraga: Push-Up (3×10), Sit-Up (3×15)
- Expandable: atur target set/reps
- Guidan: "Pastikan seluruh badan terlihat dalam frame kamera"

### 3. Schedule Screen
- Tab 7 hari, toggle on/off, FAB tambah jadwal

### 4. Workout Camera Screen (CORE)
- Preview kamera + Canvas overlay (garis skeletal + sudut)
- Rep counter besar, state indicator, set progress, timer
- Tombol Pause / Stop / Next Set / Tes Bunyi + badge status audio (🔊/🔇)
- **Feedback rep: SUARA saja (tanpa getar)** — bunyi beep pendek tiap rep
  terdeteksi via Web Audio API (`OscillatorNode`). Tidak memakai
  `navigator.vibrate` sama sekali.
- **Unlock audio (Revisi 4):** dialog izin kamera bisa menggugurkan gesture
  tap "Mulai", sehingga `AudioContext` macet `suspended` dan semua beep
  bungkam. Obat: tombol Tes Bunyi (Home + Workout) yang me-`resume()`
  di dalam gesture + badge 🔊/🔇 di HUD sebagai indikator jujur.

### 5. History Screen
- Daftar sesi, filter per olahraga

### 6. Stats Screen
- Streak card, weekly bar chart, breakdown per olahraga

### 7. Workout Summary Screen
- Animasi pencapaian, ringkasan reps/sets/durasi

### Design Token (IDENTIK)
- Primary: `#0D9488` (teal) · Accent: `#F97316` (orange)
- Cards: radius 16px, subtle shadow
- Font: system / Inter

---

## 8. DEPENDENCIES (npm)

```json
{
  "devDependencies": {
    "typescript": "^5.6.0",
    "vite": "^6.0.0",
    "vitest": "^2.1.0",
    "@types/dom-mediacapture-transform": "^0.1.7"
  },
  "dependencies": {
    "@mediapipe/tasks-vision": "^0.10.0",
    "dexie": "^4.0.0",
    "workbox-window": "^7.0.0"
  }
}
```

---

## 9. KEY IMPLEMENTATION NOTES

| Aspek | Detail |
|---|---|
| **MediaPipe Worker** | Inferensi di Web Worker `{type:'module'}` agar UI tidak freeze |
| **Frame loop** | `video.requestVideoFrameCallback` (fallback: `requestAnimationFrame`) |
| **Timestamp** | Harus monoton naik; gunakan `performance.now()` |
| **Angle smoothing** | EMA `α=0.3` — wajib untuk stabil |
| **Confidence filter** | Tolak frame jika landmark kunci `visibility < 0.5` |
| **Auto-side** | `AUTO` → pilih sisi dengan rata-rata visibility tertinggi |
| **COOP/COEP** | Header ini diperlukan untuk WASM SIMD+threads; tanpa itu jalan single-thread (lebih lambat) |
| **Model hosting** | Host model & WASM **lokal** di `public/`, bukan CDN agar Service Worker bisa cache dan offline |
| **Offline** | Service Worker cache: app shell, model, WASM |
| **Sync** | Background Sync API; fallback ke sync manual saat app ditutup |
| **Kalibrasi** | Threshold harus diuji di 2–3 tipe HP; kemungkinan ±5–10° |
| **Audio feedback** | Web Audio API: `AudioContext` di-resume pada interaksi user pertama (kebijakan autoplay browser). Bunyi rep = oscillator 880 Hz, 80 ms, gain 0.15. **Tidak memakai `navigator.vibrate`** (getar dihapus sesuai permintaan user) |
| **Bunyi set selesai** | Nada berbeda (mis. 1320 Hz, 200 ms) saat target set tercapai |

---

## 10. PETA DEVIASI DARI BLUEPRINT ASLI

Transparan — apa yang berubah dan kenapa.

| §Asli | Status | Deviasi | Alasan |
|---|---|---|---|
| §1 Kotlin | 🔴 DIGANTI | TypeScript | Request user: ganti toolchain ke PWA |
| §1 Compose+M3 | 🔴 DIGANTI | Web Components + CSS token | PWA tidak bisa pakai Compose |
| §1 Hilt | 🟡 ADAPTASI | Factory + Container | Lebih ringan, cukup untuk DI sederhana |
| §1 Room | 🟡 ADAPTASI | Dexie (IndexedDB) | Setara type-safe NoSQL |
| §1 DataStore | 🟡 ADAPTASI | localStorage | Persistensi preferensi |
| §1 CameraX | 🔴 DIGANTI | getUserMedia + video element | Standar web |
| §1 AlarmManager | 🔴 DIHAPUS | Tidak ada | Opsi B: in-app reminder |
| §1 Foreground Service | 🔴 DIHAPUS | Tidak perlu | Workout aktif = tab terbuka |
| §1 BootReceiver | 🔴 DIHAPUS | Tidak ada | Tidak ada alarm sistem |
| §1 MediaPipe tasks | ✅ DIJAGA | WASM di Web Worker | Konsep identik |
| §2 Arsitektur 3-layer | ✅ DIJAGA | Struktur sama | Konsep inti dipertahankan |
| §3 UML | 🟡 ADAPTASI | Komponen native → web | Ganti class, ganti nama |
| §4 Database | 🟡 ADAPTASI | Dexie + kolom sync | Skema inti sama |
| §5 Scheduler | 🔴 DIHAPUS | In-app reminder | Opsi B, jujur dicatat |
| §6 PoseConfig | 🟡 DIKALIBRASI | Sit-Up 95°/150° → 70°/105° (Revisi 3) | Gaya lutut ditekuk; push-up tetap identik |
| §6 State machine | 🟡 DIPERBAIKI | Direction-aware | Fix bug pseudocode native |
| §7 UI/UX | ✅ DIJAGA | 7 screen identik | Desain tidak berubah |
| §7 Haptic vibration | 🔴 DIGANTI | Bunyi beep (Web Audio API) | Permintaan user: getar → suara saja |
| §8 Dependencies | 🔴 DIGANTI | npm | Runtime berbeda |
| §9 Notes | 🟡 ADAPTASI | Executor → Worker | Konsep sama |

**Ringkasan:** 8 bagian inti algoritma & desain (PoseConfig, state machine,
UI/UX, arsitektur, skema DB, MediaPipe, flexibelitas scope) **DIJAGA**. Yang
diganti hanya **platform-layer** (bahasa/build/runtime) dan **scheduler**.

### Yang Ditanggung (Trade-off Jujur)
1. **Alarm tidak berbunyi** saat HP terkunci/app ditutup — pengingat hanya
   saat app dibuka.
2. **Tidak ada push** dari server (Opsi A ditolak).
3. **Tidak bisa masuk Play Store** (PWA murni tanpa TWA).
4. **Performa inferensi** sedikit lebih lambat dari native WASM CPU.
5. **Kalibrasi threshold** tetap wajib (identik dengan native).
6. **Tidak ada getar (haptic)** — konfirmasi rep hanya lewat bunyi + visual,
   sesuai permintaan user. Pengguna yang memakai mode senyap akan kehilangan
   feedback audio tersebut.

---
*Blueprint PWA — disetujui user — siap implementasi*
*Revisi 2: feedback rep diubah dari getar (vibration) menjadi bunyi (Web Audio API);*
*kartu pengingat di Home tetap dipertahankan.*
*Revisi 3: threshold Sit-Up dikalibrasi untuk gaya lutut ditekuk (UP 95°→70°,*
*DOWN 150°→105°); crunch dangkal di zona netral 82–93° tidak dihitung.*
*Revisi 4: unlock audio diperkeras (tombol Tes Bunyi Home+Workout, badge 🔊/🔇,*
*gain rep 0.15→0.25) karena dialog izin kamera bisa menggugurkan gesture unlock.*
*Revisi 5 (bugfix): layar Jadwal crash karena `orderBy('hour')` tanpa index Dexie*
*→ diganti `toArray()` + sort memori; `getPendingSync()` selalu kosong karena*
*boolean bukan key index valid → diganti `filter()`; tambah error boundary layar.*
*Revisi 6: modernisasi UI "Energetic Fitness" (brand teal/orange dipertahankan) —*
*token v2 (gradien, kartu 20px, tipografi display, chip kaca, animasi terpusat),*
*bottom-nav berikon SVG, hero streak, HUD workout chip + animasi pop per rep,*
*tab pil, bar chart gradien, layar summary perayaan. Nol perubahan logika.*
