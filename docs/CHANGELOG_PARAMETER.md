# Perubahan parameter

Revisi 18 November 2026 berdasarkan evaluasi pengguna terhadap gulir yang terlalu cepat. Angka merupakan prototipe; belum menggantikan pengujian perangkat fisik.

| Parameter | Awal | Sekarang | Verifikasi |
|---|---|---|---|
| MAX_SPEED_VH | 70 | 40 vh/detik | Unit 60/120/144 Hz dan batas dua arah |
| CHASE | 8 | 4,5 | Pendekatan eksponensial berbasis dt |
| LENGTHS_VH | 2240 total | 4480 total (setiap segmen ×2) | STARTS dan rasio keyframe tetap |
| Wheel | native | normalisasi deltaMode, ×0,55; satu event maksimum 0,4 viewport sebelum gain | Regresi input wheel besar |
| Sentuh | native | ×0,8 | Pergerakan mengikuti jarak jari |
| Antrean pointer | tidak dibatasi | ±0,9 viewport dari shown | Regresi burst tanpa frame tambahan |
| GAIN loop | 1/1400 | 1/1400 | Gestur loop tetap terpisah dari wheel cerita |
| REST_DELAY loop | 90 ms | 350 ms | Jeda antar-input lebih toleran; tarikan penuh diproses sebelum decay |
| DECAY loop | 0,12 | 0,12 per 60 Hz, dinormalisasi dt | Unit loop gesture |

Tidak memakai ScrollTrigger kedua: engine dan seluruh tampilan tetap berbagi satu shown dan ticker GSAP. Input pointer Home sengaja non-passive agar sentakan dinormalisasi; scroll/resize dan mode statis tetap mengikuti perilaku browser. Pengukuran mouse/trackpad dan HP fisik masih diperlukan untuk penyetelan lanjutan.

## Koreksi gerak dan bahan

B3–B5 menggunakan fase gelombang berbasis waktu, terpisah dari progres gulir. B3/B4 memakai redaman kritis posisi dan slerp dengan batas kemiringan ±5°; B5 menghapus getaran berfrekuensi tinggi. Pengujian mencakup scrub maju-mundur, reset, dt=0, serta sampling CPU dan shader air.

Pakaian memakai shell kain bervolume dengan bahu/lengan jatuh, lipatan gravitasi, kelim melengkung, dan flutter maksimum 0,004 unit. Tas memakai sag; kayu, keramik, dan metal tetap rigid. Normal kain diperkecil menjadi 0,14–0,20 dan anyaman diperkecil skalanya agar tidak tampak seperti permukaan plastik timbul.

Reset loop juga menahan sisa momentum pointer sampai tidak ada masukan selama 350 ms, sehingga akhir satu gestur tidak langsung menggerakkan hero kembali. Keyboard dan gestur baru setelah jeda tetap diterima. Bab 7 memakai offset proyeksi kamera desktop untuk memisahkan tiga tempat sampah dari kolom narasi tanpa mengubah koordinat aksi tangan dan botol.

## Respons gulir Home · 21 Desember 2026

| Parameter atau perilaku | Sebelum | Sesudah | Alasan dan verifikasi |
|---|---|---|---|
| `CHASE` | 4,5/detik | 12/detik | Gerak awal lebih jelas dan `shown` lebih cepat mendekati target untuk impuls kecil. Untuk roda 120 px pada 60 Hz, langkah pertama bertambah dari 4,77 ke 6,67 px ekuivalen gulir. |
| Pembacaan `target` untuk gulir terkontrol | Menunggu event `scroll` | Sesudah `scrollBy`, dari `scrollY` aktual | Roda, sentuh, dan keyboard dapat bergerak pada tick berikutnya walau event `scroll` tertunda. Listener pasif tetap menangani gulir dari browser. |

Playwright/Chromium, viewport 1.000 px, satu impuls roda, waktu dihitung dari input ke `shown`. Simulasi menempatkan event `scroll` setelah tick pertama. Posisi target sama pada kedua versi.

| Impuls roda | Frekuensi | Gerak pertama (ms) | 50% target (ms) | 90% target (ms) | Laju ratchet berkelanjutan (vh/detik) |
|---|---|---|---|---|---|
| 20 px | 60 Hz | 33 → 17 | 183 → 67 | 533 → 200 | 40 → 40 |
| 120 px | 60 Hz | 33 → 17 | 183 → 83 | 533 → 217 | 40 → 40 |
| 120 px | 120 Hz | 17 → 8 | 167 → 83 | 525 → 217 | 40 → 40 |
| 120 px | 144 Hz | 14 → 7 | 167 → 83 | 521 → 222 | 40 → 40 |
| 400 px | 60 Hz | 33 → 17 | 300 → 283 | 667 → 517 | 40 → 40 |

Pada ticker Chromium normal (~60 Hz, median lima impuls roda 120 px), awal gerak tetap 17 ms, 50% tercapai dalam 167 → 83 ms, dan 90% dalam 517 → 217 ms. Panjang 4.480 vh, jendela baca, gain roda/sentuh, batas antrean, dan jeda momentum loop 350 ms dipertahankan. Rasa gerak perlu dicek dengan roda mouse, trackpad, dan sentuh pada perangkat fisik.
