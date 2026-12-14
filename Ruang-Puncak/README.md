# Ruang Puncak

Website katalog dan pemesanan vila berbahasa Indonesia. Tampilan publik dapat dibuka tanpa akun. Pemilik mengelola properti, harga harian, dan blokir kalender lewat panel terpisah.

Paket ini berisi source code dan satu vila ilustrasi. Backend berjalan di Cloudflare Workers dan menyimpan data di Cloudflare D1. GitHub menyimpan source code proyek. Gunakan **Cloudflare Workers** untuk menjalankan situs dan API agar panel dan kalender berfungsi.

## Unggah ke GitHub

1. Ekstrak ZIP, lalu buat repositori baru di GitHub.
2. Unggah **isi** folder `Ruang-Puncak` ke root repositori. Pastikan `package.json`, `wrangler.jsonc`, `worker.js`, `auth.js`, `public/`, dan `migrations/` tampil di root.
3. Sertakan `.gitignore` dan `.dev.vars.example`. Jika memakai Finder, tekan **Cmd + Shift + .** untuk melihat file tersembunyi. Simpan kunci akses hanya sebagai secret Cloudflare atau di `.dev.vars` lokal yang diabaikan Git.

## Jalankan di Mac

Perlu Node.js 22.13 ke atas. Buka Terminal di folder proyek, lalu jalankan

```sh
npm ci
npm test
cp .dev.vars.example .dev.vars
```

Gunakan perintah berikut untuk membuat nilai acak. Tempel hasilnya sebagai nilai `ADMIN_SECRET` di file `.dev.vars`.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

```sh
npm run db:local
npm run dev
```

Buka alamat lokal yang dicetak Wrangler. Pilih **Panel pemilik** di bagian bawah halaman lalu masukkan kunci yang baru dibuat. Database lokal terpisah dari database produksi.

## Deploy di Cloudflare

1. Masuk ke akun Cloudflare dari Terminal dan buat database.

   ```sh
   npx wrangler login
   npx wrangler d1 create ruang-puncak
   ```

2. Salin ID database yang dikembalikan ke `database_id` dalam `wrangler.jsonc`. Nama default database adalah `ruang-puncak`. Jika memakai nama lain, ubah juga perintah database di `package.json`.
3. Buat kunci akses produksi baru dengan perintah generator di atas. Jalankan perintah berikut secara berurutan. Saat diminta, masukkan kunci produksi pada langkah `secret put`. Wrangler dapat menawarkan pembuatan Worker jika belum ada.

   ```sh
   npm run db:remote
   npx wrangler secret put ADMIN_SECRET
   npm run deploy
   ```

4. Buka alamat Worker yang dikembalikan. Sebelum menyebarkan alamat, siapkan data asli dan coba alur pengunjung serta pemilik. Gunakan database Cloudflare yang sama saat deploy ulang agar data tersimpan tetap tersedia.

Dokumentasi [konfigurasi Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/) dan [migrasi D1](https://developers.cloudflare.com/d1/reference/migrations/).

## Atur vila dan alur booking

1. Buka **Panel pemilik**. Isi identitas website dan nomor WhatsApp dengan format internasional, contoh `6281234567890` tanpa tanda tambah.
2. Edit **Vila Arunika** atau sembunyikan dan tambahkan vila asli. Foto sampul dan galeri menerima tautan HTTPS. Jika mengedit properti contoh, hapus blokir ilustrasi dan atur ulang tarif khusus contoh yang tampak di panel.
3. Atur tarif standar, tarif malam Jumat dan Sabtu, serta tarif khusus per tanggal. Tarif khusus diprioritaskan. Tanggal akhir rentang tarif khusus termasuk dalam perubahan.
4. Tamu memilih check-in, check-out, dan jumlah tamu. Sistem menjumlahkan harga per malam, memeriksa ulang ketersediaan saat tombol pemesanan ditekan, dan membuka WhatsApp dengan pesan siap kirim. Jika nomor masih kosong, tombol menampilkan contoh pesannya.
5. Setelah reservasi disepakati lewat WhatsApp, catat **Booking dikonfirmasi** di panel. Tamu akan melihat malam terisi dalam warna abu-abu. Tanggal check-out tidak ikut diblokir. Gunakan **Blokir manual** untuk penutupan lain dan **Buka tanggal** saat ada pembatalan.

Sistem memakai zona waktu Asia/Jakarta. Pembayaran dan konfirmasi dilakukan melalui WhatsApp. Situs tidak tersinkron dengan OTA dan tidak membaca percakapan WhatsApp. Kunci akses dapat diganti dengan menjalankan kembali `wrangler secret put ADMIN_SECRET`, yang juga membatalkan sesi lama.

Foto contoh berasal dari Unsplash dengan ID `1613490493576-7fde63acd811`, `1600607687939-ce8a6c25118c`, dan `1600566753086-00f18fb6b3ea`. Gunakan foto properti asli sebelum promosi.
