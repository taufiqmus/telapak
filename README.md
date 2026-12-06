# Telapak

Tenis meja di browser. Tanganmu yang memukul: kamera laptop membaca telapak tangan lewat MediaPipe Pose, lalu menggerakkan bat 3D. Bisa juga dimainkan dengan mouse atau layar sentuh.

Main langsung: https://taufiqmus.github.io/telapak/

## Mode

| Mode | Isi |
|---|---|
| Tutorial | 5 langkah: gerakkan bat, pukul bola, kembalikan 3 bola, topspin, pukulan keras |
| Latihan | Mesin bola melempar terus. Skor kiri = bola masuk, kanan = gagal |
| Lawan komputer | Tanding cepat, level Mudah/Sedang/Sulit |
| Karier | 5 lawan bergaya beda (tembok, pemutar, penyerang, cepat, juara), terbuka berurutan |
| Berdua, satu kamera | Dua orang di depan satu laptop, layar terbelah |
| Buat room / Gabung | Duel dua laptop lewat WebRTC (PeerJS) |

## Teknik pukulan

- **Arah**: posisi bat dan kemiringan telapak menentukan arah bola.
- **Forehand dan backhand**: bat di sisi tangan pemukul = forehand (karet merah ke net), bat menyilang ke sisi lain = backhand (karet hitam ke net, lengan menyilang badan). Pilihan "Tangan" di pengaturan menentukan sisi pemukul. `telapakLog()` mencatat `bh` per pukulan untuk menyetel backhand.
- **Kekuatan**: kecepatan ayun. Ayunan cepat = bola lebih dalam.
- **Servis**: pegang bola dengan tangan bebas di depan dada, lalu angkat cepat ke atas untuk melempar (minimal 16 cm; di setelan Realistis lemparan yang terlalu rendah = poin hilang). Pukul saat bola turun. Tanpa tangan bebas yang terlihat (mode mouse, berdua satu kamera, atau tangan di luar gambar 2,5 detik) bola dilempar otomatis. Servis harus memantul dulu di meja sendiri, lalu di meja lawan (bantuan pukulan mengarahkannya). Lemparan yang tidak terpukul dilempar ulang, kecuali di setelan Realistis (poin hilang).
- **Tanpa volley**: bola baru bisa dipukul setelah memantul di meja sendiri. Bola panjang yang belum memantul dibiarkan saja: kalau keluar, poin untukmu.
- **Bantuan pukulan** (pengaturan): Arkade = paling mudah, seperti versi awal (bola selalu masuk, servis bola diam langsung ke meja lawan tanpa lemparan, boleh volley); Penuh = bola selalu masuk dengan aturan servis asli; Normal (sekitar 1 dari 18 pukulan gagal) dan Realistis (sekitar 1 dari 9) = kontak di luar tengah bat, ayunan terlalu keras, arah terlalu ke pinggir, dan spin lawan yang tidak dilawan bisa membuat bola keluar, melebar, atau masuk net. Topspin lawan diredam dengan ayunan datar ke depan (atau bilah menutup), backspin diangkat dengan ayunan dari bawah ke atas. Pesan poin menyebut penyebabnya. Bola di bawah tengah bat jadi rendah (net atau meja sendiri), di atas jadi panjang (keluar), di samping jadi melebar. Ayunan keras pada bola yang tidak tinggi: bilah menutup ke net, membuka keluar. Galatnya tidak acak, jadi bisa dipelajari dan sama di kedua laptop duel. Tutorial selalu Penuh.
- **Lawan komputer** bermain seperti manusia: bereaksi terlambat, menebak arah bola dengan galat (makin besar untuk bola cepat dan berputar), bergerak dengan percepatan terbatas, kembali ke posisi siap, backhand lebih lemah, salah membaca spin, dan goyah di reli panjang atau poin penentu. Ia juga bisa salah pukul. Tiap lawan karier punya kelemahan yang ditampilkan saat kamu kalah. Keseimbangan dicek dengan simulasi pertandingan tanpa layar (`test/sim.js`).
- **Lob**: bat jauh di belakang lalu ayun ke atas, bola melambung tinggi dan dalam (lawan bisa smash). **Drop shot**: sentuhan sangat pelan dengan bat dekat meja, bola pendek dengan backspin.
- **Sidespin**: ayunan menyamping membuat bola membelok di udara dan menendang ke samping setelah memantul.
- **Fisika bola**: hambatan udara (bola cepat melambat di udara), gaya Magnus (topspin menukik, backspin melayang, sidespin membelok), dan pantulan bergesekan: bola datar kehilangan sebagian lajunya dan mendapat topspin, topspin berat melesat rendah, backspin tertahan dan memantul lebih tegak, bola yang jatuh keras (lob) memantul relatif lebih rendah. Bantuan pukulan mencari kecepatan awal dengan tembak-coba pada integrator yang sama, jadi bola berbantuan tetap mendarat di target.
- **Net dan tepi meja**: bola yang menyerempet pita net melambat lalu jatuh di sisi lawan, atau balik ke sisi pemukul bila serempetannya tebal. Servis yang menyerempet net lalu masuk = let (diulang tanpa poin). Bola yang mendarat di tepi meja sah dan memantul sangat rendah.
- **Grafis** (pengaturan, berlaku langsung): Rendah (tanpa bayangan, resolusi rendah), Sedang (bayangan lembut), Tinggi (bayangan tajam, resolusi penuh, kabut cahaya lampu), Ultra (ditambah ambient occlusion, bloom, MSAA). Semua tingkat memakai arena, pemain, dan pencahayaan yang sama. Tingkat tinggi berbagi GPU dengan model pose, jadi turunkan bila FPS pose turun.
- **Kalibrasi lengkap** (menu Jeda atau tombol L): game memandu 7 posisi bat (siap, kanan, kiri, atas, bawah, depan, belakang) lalu memetakan jangkauanmu sendiri ke seluruh meja. Tersimpan per tangan di laptop ini dan dipakai otomatis. Gerak yang terlalu sempit memakai rentang bawaan. Mode berdua selalu memakai bawaan.
- **Jarak kamera**: bingkai kamera orang pertama menyesuaikan bentuk layar. Layar tegak (HP potret) melebar sampai seluruh meja masuk; layar yang lebih lebar dari 16:9 tidak ikut melebar, dan di layar pendek (HP mendatar) meja diperbesar lagi; laptop 16:9 dan 4:3 tetap seperti semula. Slider "Jarak kamera" di pengaturan menggeser hasil otomatis itu lebih dekat atau lebih jauh, disimpan terpisah untuk layar tegak dan mendatar. Mata pemain tidak pindah (hanya sudut lensa dan geseran bingkai yang berubah), jadi penilaian kena, jangkauan bat ke bawah, dan duel jaringan tidak terpengaruh.
- **Sudut pandang ikut kepala** (pengaturan, aktif bawaan): condong kiri-kanan atau merunduk menggeser kamera orang pertama, dibaca dari hidung, mata, dan telinga dengan lebar bahu sebagai penggaris. Bat ikut bergeser bersama pandangan, jadi bola yang terlihat tertutup bat tetap dihitung kena.
- **Pitch bat** (pengaturan, eksperimental): condongkan jari ke arah layar untuk menutup bilah (bola rendah, pendek, topspin), tarik ke belakang untuk membuka (bola melambung, dalam, backspin). Dibaca dari telapak, jadi menjangkau ke depan tidak mengubah pitch. `telapakLog()` mencatat `p` per pukulan.
- **Spin**: ayun ke atas saat memukul = topspin (bola menukik, pantulan melesat, jejak merah). Ayun ke bawah = backspin (jejak biru).
- **Smash**: ayunan sangat cepat (di atas 3,2 m/s) ke bola yang tinggi.

Saat bola lolos, layar memberi tahu sebabnya: bat terlalu kiri/kanan/tinggi/rendah, bola nyangkut net, atau keluar meja.

## Menjalankan di laptop sendiri

ES module tidak jalan dari `file://`, jadi buka lewat server lokal:

```sh
npm run dev        # http://127.0.0.1:8080
npm test           # tes fisika, aturan skor, dan penyimpanan
```

Kamera hanya jalan di `localhost` atau HTTPS.

## Struktur

| Berkas | Isi |
|---|---|
| `js/physics.js` | Fisika bola, spin, aturan skor, pemetaan tangan ke bat. Murni, diuji di `test/` |
| `js/pose.js` | Kamera, MediaPipe Pose, One Euro filter, kalibrasi per pemain |
| `js/cpu.js` | Lawan komputer dan profil karier |
| `js/scene.js` | Three.js: merangkai arena, peralatan, dan tokoh; efek, layar terbelah, kamera orang pertama, siaran, dan menu |
| `js/arena.js` | Aula turnamen: lapangan, papan LED, tribun penonton, rangka lampu, layar skor, peta lingkungan |
| `js/alat.js` | Meja, net, bola, dan bat dengan ukuran asli |
| `js/tokoh.js` | Pemuat tokoh manusia (mesh berkulit) dan rangkanya |
| `js/gerak.js` | Gerak tokoh tiap frame dari posisi bat: IK lengan dan genggaman, langkah kaki, putaran badan, tatapan, servis, reaksi poin |
| `js/genggam.js` | Genggaman bat: jari ditutup sampai menyentuh bat, dihitung dari bentuk tangan dan bentuk bat |
| `assets/tokoh/` | Data tokoh hasil `tools/tokoh/buat.py` |
| `js/net.js` | Room PeerJS |
| `js/main.js` | Menu, mode, loop utama, netcode tamu, tutorial, statistik |
| `js/audio.js` | Suara sintetis: pukulan, pantulan, penonton, gema aula |
| `js/store.js` | Statistik, pencapaian, kemajuan karier (localStorage) |
| `sw.js` | Service worker: offline setelah sekali dimuat |

## Tokoh 3D

Sembilan tokoh (pemain, tamu, lawan tanding cepat, pelatih mesin bola, dan lima lawan karier) adalah manusia utuh: badan, wajah, rambut, kaus, celana, dan sepatu, dengan rangka 72 tulang. Tidak ada klip animasi. `js/gerak.js` menghitung pose tiap frame dari posisi bat:

- **Anatomi dulu, bat belakangan**: permainan hanya menentukan pusat bilah dan ke mana muka bilah menghadap. Ke mana ujung bilah menunjuk dan di mana siku berada dicari tiap frame di antara semua sikap yang mungkin (`raih()` di `js/gerak.js`): yang dipilih adalah sikap yang semua sendinya ada dalam batas gerak manusia dan paling dekat ke posisi santainya. Jadi bat selalu dipegang dengan cara yang bisa dilakukan lengan sungguhan, dan posisi pusat bilah tetap persis yang dinilai fisika.
- **Batas sendi** (`SENDI`): pergelangan menekuk 49 derajat ke punggung tangan dan 40 derajat ke telapak, miring 34 derajat ke kelingking dan 17 derajat ke jempol; lengan bawah berputar 80 derajat (pronasi) dan 83 derajat (supinasi); lengan atas berputar 66 derajat ke luar dan 74 derajat ke dalam; siku tidak pernah lurus terkunci; siku tidak naik di atas bahu, tidak jauh ke belakang punggung, dan tidak menembus badan.
- **Gerak tanpa lompatan**: sikap mengikuti sasaran dengan laju putar terbatas dan enggan berpindah di antara dua sikap yang setara, jadi lengan tidak berkedip atau tersentak.
- **Forehand ke backhand**: bilah berputar mengelilingi sumbu tegak lewat posisi jabat tangan (bilah menyamping), seperti pemain memutar lengan bawahnya. Di tokoh utuh putaran itu mengikuti letak bat terhadap badan: di samping badan forehand, di depan perut backhand.
- **Genggaman shakehand yang dihitung**: sudut jari tidak ditulis tangan. Gagang melintang miring di telapak (dari pangkal telunjuk ke tumit telapak sisi kelingking), lalu tiap jari ditutup ruas demi ruas sampai kulitnya menyentuh bat (`js/genggam.js`, memakai bentuk bat dari `jarakBat()` di `js/alat.js`): telunjuk rebah di tepi bawah karet backhand, tiga jari melingkari gagang sampai ujungnya menekan sisi forehand, jempol menempel di sisi forehand dekat leher. Karena yang menghentikan jari adalah sentuhan itu, jari tidak menembus bilah atau gagang, untuk kesembilan tokoh dan kedua ukuran bat. Tangan ditaruh persis di titik genggaman. Bat di tangan tokoh digambar hampir ukuran asli (1,15 kali) supaya pas di genggaman.
- **Badan**: kuda-kuda atletis, telapak kaki menapak dan melangkah bila badan bergeser, pinggang dan bahu memutar ke arah bat, gelang bahu ikut terangkat saat lengan diangkat, kepala dan mata mengikuti bola. Tangan bebas memegang dan melempar bola servis, dan mengepal saat menang poin.
- **Ayunan lawan komputer dimulai dari badan**: pinggang memutar ke belakang saat ancang-ancang lalu membuka saat memukul, berat badan pindah, lutut menekuk; arah ujung bilah selama ayunan muncul sendiri dari lengan (hanya tampilan; saat kontak bat menyambut bola di titik yang dinilai fisika).
- **Orang pertama**: kedua lengan pemain sendiri dengan pemecah yang sama. Bahu ada di bawah tepi layar; siku di bawah-tengah dan lengan bawah menyapu ke kanan untuk forehand, ke kiri untuk backhand. Bola yang tertutup bat atau lengan sendiri tetap terlihat samar.

Kulit yang tertutup kaus dan celana dibuang saat tokoh dimuat (`saringKulit` di `js/tokoh.js`), jadi tidak menembus pakaian saat sendi menekuk.

Datanya dibuat dari data MakeHuman oleh `tools/tokoh/buat.py` (butuh `numpy` dan `Pillow`), yang mengerjakan ulang morf makro, rangka, dan pemasangan pakaian MakeHuman tanpa Blender:

```sh
git clone https://github.com/makehumancommunity/mpfb2
git clone https://github.com/makehuman-js/makehuman-data
python3 tools/tokoh/buat.py --mpfb mpfb2 --data makehuman-data
```

Semua tokoh berbagi satu topologi (`aset.bin`); tiap tokoh hanya menyimpan posisi titiknya (sekitar 160 KB) dan teksturnya. Untuk menambah atau mengubah tokoh, sunting daftar `TOKOH` di skrip itu, lalu tambahkan seragamnya di `SERAGAM` (`js/scene.js`).

Sumber dan lisensi: mesh dasar, target morf, dan rangka dari [MPFB2](https://github.com/makehumancommunity/mpfb2) (aset CC0). Kulit, rambut, alis, mata, pakaian, dan sepatu adalah aset resmi MakeHuman, yang dirilis CC0 oleh proyek MakeHuman (`LICENSE.ASSETS.md` di [makehumancommunity/makehuman](https://github.com/makehumancommunity/makehuman)); berkasnya diambil dari cermin `makehuman-data`, yang README-nya masih menyebut lisensi lama MakeHuman. Lihat `assets/tokoh/README.md`.

## Duel dua laptop

Host menghitung fisika dan skor. Tamu memprediksi bola sendiri dan menilai pukulannya sendiri, lalu host memvalidasinya (pemukul diuntungkan, supaya lag tidak membuat tamu "tembus"). Halaman versi lama tidak bisa masuk ke room versi ini: awalan id room dan versi protokol berbeda.

## Menyetel hitbox dari data nyata

Setiap pukulan kena dan meleset dicatat (jarak bola ke bat) di laptop pemain. Setelah beberapa sesi bermain dengan kamera, buka konsol browser dan ketik `telapakLog()` untuk mengekspor datanya. Data ini dipakai untuk menyetel `HIT` dan jendela waktu di `js/physics.js`.

## Uji otomatis

`?debug` di URL membuka `window.__telapak` (keadaan permainan) untuk skrip uji di browser.

## Rilis

GitHub Pages menyajikan cabang `main`. Saat mengubah daftar file di `sw.js`, naikkan nama `CACHE`.
