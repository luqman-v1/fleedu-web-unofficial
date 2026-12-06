# Fleedu Web (tidak resmi)

Versi web dari alur **login orang tua → daftar anak → feed aktivitas anak** pada aplikasi Fleedu Android `com.pahlawan.anak` v1.38.2.

Dibangun dengan **SvelteKit 2 + Svelte 5**, dijalankan dengan **Bun**. Token login disimpan di server (cookie `HttpOnly`), bukan di `localStorage`, dan semua panggilan API lewat proxy server sehingga tidak terkena CORS browser.

## Jalankan

```bash
bun install
bun run dev
```

Buka `http://localhost:5173`.

Produksi:

```bash
bun run build
PORT=3000 bun ./build/index.js
```

Buka `http://localhost:3000`.

## Mode pemilik

Untuk penggunaan pribadi, aplikasi bisa dibuka dengan satu kunci pemilik
alih-alih login OTP orang tua. Pada mode ini semua permintaan melewati
middleware yang memeriksa sesi pemilik, dan tautan berbagi menerbitkan sesi
yang sama, jadi **satu login berlaku untuk local, LAN, dan tunnel**.

```bash
ACCESS_MODE=owner \
OWNER_KEY="ganti-dengan-kunci-panjang" \
bun ./build/index.js
```

Alurnya:

1. Buka `/owner`, masukkan kunci pemilik dan nomor HP.
2. Kode OTP dikirim ke nomor itu. Sesi owner berlaku lama, default 365 hari
   dan digeser tiap kali dipakai.
3. Dari halaman `/owner` buat tautan berbagi. Tautan seperti
   `https://host/s/<token>` langsung membuka aplikasi tanpa login lagi,
   di host mana pun selama tokennya masih berlaku.

Kunci pemilik dicek dengan perbandingan waktu-tetap dan dikunci 15 menit
setelah 8 percobaan gagal.

## Variabel

| Variabel | Default | Keterangan |
|---|---|---|
| `ACCESS_MODE` | `otp` | `otp` untuk login orang tua biasa, `owner` untuk akses pribadi lewat kunci |
| `OWNER_KEY` | kosong | Kunci pemilik. Wajib bila `ACCESS_MODE=owner`, minimal 16 karakter |
| `OWNER_SESSION_DAYS` | `365` | Masa berlaku sesi owner dalam hari |
| `OWNER_IDLE_DAYS` | `30` | Jeda idle maksimum sesi owner dalam hari |
| `FLEEDU_BASE_URL` | `https://api.fleedu.com` | Base URL API Fleedu |
| `PORT` | `3000` | Port aplikasi di dalam container |
| `SESSION_DB_PATH` | `/data/sessions.sqlite` | Lokasi SQLite sesi |

## Docker

Image GHCR: `ghcr.io/luqman-v1/fleedu-web-unofficial` (`linux/amd64` dan `linux/arm64`). Tag yang tersedia: `latest`, `0.1.1`, `0.1`, `0`, dan `sha-<commit>`.

### Pakai image GHCR

```bash
docker pull ghcr.io/luqman-v1/fleedu-web-unofficial:0.1.1

docker run -d --name fleedu-web --restart unless-stopped \
  -p 3000:3000 \
  -v fleedu-data:/data \
  -e FLEEDU_BASE_URL=https://api.fleedu.com \
  ghcr.io/luqman-v1/fleedu-web-unofficial:0.1.1
```

Buka `http://localhost:3000`. Ganti tag `0.1.1` dengan `latest` bila ingin versi terbaru. Tag `0.1.0` lama hanya tersedia untuk amd64.

### Variabel

| Variabel | Default | Keterangan |
|---|---|---|
| `FLEEDU_BASE_URL` | `https://api.fleedu.com` | Base URL API Fleedu |
| `PORT` | `3000` | Port aplikasi di dalam container |
| `SESSION_DB_PATH` | `/data/sessions.sqlite` | Lokasi SQLite sesi |
| `COOKIE_SECURE` | `auto` | Atribut `Secure` pada cookie sesi. `auto` memakai `Secure` hanya bila request lewat proxy HTTPS (`X-Forwarded-Proto: https`) |

Volume `/data` menyimpan sesi. Menghapus volume `fleedu-data` akan menghapus semua sesi dan memaksa login ulang.

Kalau aplikasi diakses lewat HTTP biasa, misalnya melalui IP LAN tanpa reverse proxy HTTPS, browser menolak cookie sesi yang punya atribut `Secure`, dan halaman selalu kembali ke halaman login. Nilai `auto` sudah menangani ini: `Secure` dipakai hanya bila request datang melalui proxy HTTPS. Setel `COOKIE_SECURE=false` bila seluruh akses memang tanpa TLS, atau `true` bila aplikasi hanya boleh diakses via HTTPS.

### Docker Compose

Simpan sebagai `compose.yaml`:

```yaml
services:
  web:
    image: ghcr.io/luqman-v1/fleedu-web-unofficial:latest
    restart: unless-stopped
    ports: ["3000:3000"]
    environment:
      FLEEDU_BASE_URL: https://api.fleedu.com
    volumes: ["fleedu-data:/data"]

volumes:
  fleedu-data:
```

Jalankan:

```bash
docker compose up -d
docker compose logs -f web
```

Update:

```bash
docker compose pull
docker compose up -d
```

### Build lokal

```bash
docker build -t fleedu-web:local .
docker run --rm -p 3000:3000 -v fleedu-data:/data \
  -e FLEEDU_BASE_URL=https://api.fleedu.com \
  fleedu-web:local
```

Workflow `.github/workflows/docker.yml` membangun image setiap tag `v*` baru dengan dua job native: `linux/amd64` di `ubuntu-latest` dan `linux/arm64` di `ubuntu-24.04-arm`. Keduanya didorong by digest lalu digabung menjadi satu manifest. Tag `v0.1.1` menghasilkan `0.1.1`, `0.1`, `0`, `latest`, dan `sha-<commit>`. Menjalankan workflow manual hanya menghasilkan tag `sha-<commit>`.

Untuk ARM64, gunakan `0.1.1` atau `latest`. Jangan memakai QEMU untuk build rutin; runner ARM native jauh lebih cepat.

Untuk deployment nyata, taruh di belakang reverse proxy HTTPS dan baca [SECURITY.md](SECURITY.md).

## UI

- **Header anak**: nama lengkap anak aktif dengan chevron untuk membuka sheet pilih anak, plus tombol cari dan avatar akun. Tidak ada bottom navigation; aksi utama ada di header.
- **Kartu ala aplikasi Android**: badge tipe aktivitas, judul tipe, tanggal panjang (`December 04, 2026 at 18:01`), menu tiga titik untuk bagikan/salin tautan, tombol heart untuk menyimpan di perangkat, bar porsi makan, nama guru, dan `program • room`.
- **Filter berikon**: chip `Semua`, Food, Image, Nap, dan Video dengan ikon lingkaran; chip aktif berwarna ungu penuh.
- **Default anak**: feed awal dimuat untuk anak pertama, bukan semua anak. Pilihan `Semua anak` tetap tersedia di sheet.
- **Infinite scroll** memakai `IntersectionObserver`; halaman berikutnya dimuat otomatis saat sentinel masuk viewport. Bila pencarian aktif, pemuatan otomatis berhenti dan tombol manual ditampilkan.
- **Carousel media** bisa digeser dengan sentuhan (scroll-snap) maupun drag mouse di desktop. Titik navigasi tetap tersedia untuk lompat langsung.
- **Video** memakai rasio 4:5 seperti feed Instagram: autoplay saat 60% terlihat, tap untuk pause, tombol mute, tombol kecepatan `1x`/`1.5x`/`2x`, dan progress bar yang bisa diklik atau digeser untuk seek. Audio dinyalakan saat video diputar manual; autoplay tanpa interaksi akan jatuh ke mode senyap bila browser memblokir suara.
- **Satu video aktif**: video otomatis pause saat kartu keluar viewport, dan memulai video lain menghentikan video sebelumnya.
- **Teks caption** memformat penanda `*teks*` dan `**teks**` menjadi tebal tanpa menampilkan tanda bintang.
- **Pencarian** mencakup item yang sudah dimuat di browser, bukan seluruh riwayat di server.

## Mode mock (tanpa OTP asli)

Terminal 1:

```bash
bun run mock
```

Terminal 2:

```bash
FLEEDU_BASE_URL=http://127.0.0.1:4999 bun run dev
```

Nomor HP bebas, kode OTP `123456`. Mock menyajikan 3 aktivitas contoh dan sengaja membalas 401 pada token pertama untuk menguji alur refresh.

## Alur yang diimplementasikan

1. **Login nomor HP** → `POST /parents/get-otp` (`phone_number`).
2. **Verifikasi OTP** → `POST /app/parents/submit-otp` (`phone_number`, `otp`, `device_token` kosong) → server menyimpan `access_token`/`refresh_token` di sesi.
3. **Muat profil** → `GET /parents/profile/info` → daftar `students` (id, nama, nickname, foto).
4. **Feed aktivitas** → `GET /parents/v2/activity/list` dengan `page`, `limit`, `sort_by`, `sort_type`, plus filter `student_id` / `activity_type_id`.
5. **Filter jenis aktivitas** → `GET /parents/dropdown/activity/type/list`.
6. **Refresh token otomatis** saat API membalas 401 → `POST /app/parents/refresh-token`, lalu request diulang sekali.
7. **Logout** → `POST /app/parents/logout` + hapus sesi lokal.

Endpoint yang dipakai:

| Metode | Path | Keterangan |
| --- | --- | --- |
| POST | `/parents/get-otp` | Kirim OTP |
| POST | `/app/parents/submit-otp` | Verifikasi OTP → token |
| POST | `/app/parents/refresh-token` | Perpanjang sesi |
| POST | `/app/parents/logout` | Logout |
| GET | `/parents/profile/info` | Profil + daftar anak |
| GET | `/parents/v2/activity/list` | Feed aktivitas anak |
| GET | `/parents/dropdown/activity/type/list` | Jenis aktivitas untuk filter |

Header yang dikirim ke API: `fleedu-app-version: 1.38.2`, `fleedu-app-os: android`, `x-bundle-id: com.pahlawan.anak`, `Authorization: Bearer <access_token>`.

## Struktur

```
src/
  lib/server/fleedu.ts    # client API + refresh token + pemetaan error
  lib/server/session.ts   # sesi SQLite + cookie HttpOnly
  lib/server/normalize.ts # normalisasi respons API -> tipe UI
  lib/server/json.ts      # helper parsing JSON unknown
  lib/guards.ts           # guard respons internal
  lib/components/         # Avatar, ActivityCard, Icon, Sheet, VideoPlayer
  routes/
    login/                # halaman login (HP + OTP)
    +page.server.ts       # load profil + feed awal
    +page.svelte          # dashboard + filter + infinite scroll
    api/                  # proxy + endpoint sesi
scripts/mock-api.ts      # mock API untuk development
```

Sesi disimpan di **SQLite** (`data/sessions.sqlite`, bisa diubah lewat `SESSION_DB_PATH`). Token tetap tidak pernah menyentuh browser: cookie hanya berisi ID sesi `HttpOnly`. Restart server tidak menghapus sesi; hapus file database untuk reset total.

## Konfigurasi

Salin `.env.example` menjadi `.env` bila perlu:

```
FLEEDU_BASE_URL=https://api.fleedu.com
PORT=3000
SESSION_DB_PATH=data/sessions.sqlite
```

`FLEEDU_BASE_URL` bisa diarahkan ke mock server untuk testing tanpa memanggil API asli.

## Catatan dan batasan

- **Bukan aplikasi resmi Fleedu.** Hanya untuk eksperimen pribadi.
- OTP dikirim oleh server Fleedu ke nomor yang terdaftar. Jangan mencoba nomor acak.
- `device_token` dikirim kosong karena web tidak punya Firebase Cloud Messaging. Bila server menolak, perlu penyesuaian di `submitOtp`.
- Waktu aktivitas ditampilkan dalam **WIB (Asia/Jakarta)**.
- Cakupan sengaja dibatasi sampai daftar aktivitas: belum ada detail aktivitas, komentar, chat, atau halaman lain.
- Respons API dinormalisasi defensif karena bentuk JSON tidak terdokumentasi; beberapa field (mis. jumlah komentar) hanya tampil bila dikirim server.
- Sebelum dipakai dengan akun nyata, baca [SECURITY.md](SECURITY.md).
