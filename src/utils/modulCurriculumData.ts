export type MapelOption =
  | 'Bahasa Inggris'
  | 'Ilmu Pengetahuan Alam (IPA)'
  | 'Matematika'
  | 'Bahasa Indonesia'
  | 'Ilmu Pengetahuan Sosial (IPS)'
  | 'Pendidikan Pancasila'
  | 'Informatika'
  | 'PJOK'
  | 'Seni Budaya'
  | 'Pendidikan Agama dan Budi Pekerti'
  | 'Bahasa Daerah / Muatan Lokal'
  | "Baca Tulis Al-Qur'an (BTA)";

export const MAPEL_OPTIONS: MapelOption[] = [
  'Bahasa Inggris',
  'Ilmu Pengetahuan Alam (IPA)',
  'Matematika',
  'Bahasa Indonesia',
  'Ilmu Pengetahuan Sosial (IPS)',
  'Pendidikan Pancasila',
  'Informatika',
  'PJOK',
  'Seni Budaya',
  'Pendidikan Agama dan Budi Pekerti',
  'Bahasa Daerah / Muatan Lokal',
  "Baca Tulis Al-Qur'an (BTA)",
];

export const KELAS_SEM_OPTIONS = [
  { value: 'Fase D / Kelas 7 / Semester Ganjil', label: 'Kelas 7 - Semester Ganjil' },
  { value: 'Fase D / Kelas 7 / Semester Genap', label: 'Kelas 7 - Semester Genap' },
  { value: 'Fase D / Kelas 8 / Semester Ganjil', label: 'Kelas 8 - Semester Ganjil' },
  { value: 'Fase D / Kelas 8 / Semester Genap', label: 'Kelas 8 - Semester Genap' },
  { value: 'Fase D / Kelas 9 / Semester Ganjil', label: 'Kelas 9 - Semester Ganjil' },
  { value: 'Fase D / Kelas 9 / Semester Genap', label: 'Kelas 9 - Semester Genap' },
] as const;

export const TARGET_SISWA_OPTIONS = [
  {
    value:
      'Peserta didik reguler/tipikal (dengan diferensiasi untuk siswa perlu bimbingan dan pencapaian tinggi)',
    label: 'Reguler / Tipikal (Umum)',
  },
  {
    value: 'Kelas heterogen dengan beragam gaya belajar (Visual, Auditori, Kinestetik)',
    label: 'Beragam Gaya Belajar (V-A-K)',
  },
  {
    value: 'Peserta didik dengan kesulitan belajar (membutuhkan scaffolding lebih detail)',
    label: 'Perlu Bimbingan Khusus',
  },
  {
    value: 'Peserta didik dengan pencapaian tinggi (kelas unggulan/akselerasi)',
    label: 'Pencapaian Tinggi',
  },
] as const;

export const METODE_OPTIONS = [
  'Problem Based Learning (PBL)',
  'Project Based Learning (PjBL)',
  'Discovery Learning',
  'Inquiry Learning',
  'Cooperative Learning tipe Jigsaw',
  'Cooperative Learning tipe STAD',
  'Gamifikasi (Game-Based Learning)',
  'Pembelajaran Berdiferensiasi',
] as const;

export const SSK_TEMA_OPTIONS = [
  {
    value: 'Otomatis pilih isu kependudukan yang paling relevan dengan materi pelajaran',
    label: 'Otomatis disesuaikan dengan materi oleh AI',
  },
  {
    value: 'Kualitas Penduduk, Pendidikan, dan Bonus Demografi',
    label: 'Kualitas Penduduk, Pendidikan & Bonus Demografi',
  },
  {
    value: 'Kesehatan Reproduksi Remaja, Gizi, dan Pencegahan Stunting',
    label: 'Kesehatan Reproduksi Remaja, Gizi & Pencegahan Stunting',
  },
  {
    value: 'Pendewasaan Usia Perkawinan (PUP) dan Perencanaan Masa Depan Remaja',
    label: 'Pendewasaan Usia Perkawinan (PUP) & Perencanaan Masa Depan',
  },
  {
    value: 'Dinamika Kependudukan, Migrasi, dan Pelestarian Lingkungan Hidup',
    label: 'Dinamika Kependudukan & Pelestarian Lingkungan Hidup',
  },
  {
    value: 'Kesetaraan Gender dan Ketahanan Keluarga',
    label: 'Kesetaraan Gender & Ketahanan Keluarga',
  },
] as const;

export const DPL_OPTIONS = [
  {
    value: 'Keimanan dan Ketakwaan terhadap Tuhan YME',
    label: 'Keimanan & Ketakwaan',
  },
  { value: 'Kewargaan', label: 'Kewargaan' },
  { value: 'Penalaran Kritis', label: 'Penalaran Kritis' },
  { value: 'Kreativitas', label: 'Kreativitas' },
  { value: 'Kolaborasi', label: 'Kolaborasi' },
  { value: 'Kemandirian', label: 'Kemandirian' },
  { value: 'Kesehatan', label: 'Kesehatan' },
  { value: 'Komunikasi', label: 'Komunikasi' },
] as const;

export const BENTUK_SOAL_OPTIONS = [
  {
    value: 'Campuran (Pilihan Ganda Kompleks, Studi Kasus, dan Uraian)',
    label: 'Campuran (PG Kompleks, Studi Kasus, Uraian)',
  },
  { value: 'Pilihan Ganda', label: 'Pilihan Ganda' },
  { value: 'Pilihan Ganda Kompleks', label: 'Pilihan Ganda Kompleks' },
  { value: 'Menjodohkan dan Isian Singkat', label: 'Menjodohkan & Isian Singkat' },
  { value: 'Uraian Analitis', label: 'Uraian Analitis' },
  { value: 'Studi Kasus Kontekstual', label: 'Studi Kasus Kontekstual' },
  { value: 'Lembar Kerja Proyek / Produk', label: 'Lembar Kerja Proyek / Produk' },
] as const;

export const LEVEL_C_OPTIONS = [
  {
    value: '30% C1-C2 (Pengetahuan & Pemahaman), 50% C3 (Aplikasi), 20% C4 (Analisis)',
    label: 'Dasar hingga Analisis (30% C1-C2, 50% C3, 20% C4)',
  },
  {
    value: '20% C2 (Pemahaman), 40% C3-C4 (Aplikasi & Analisis), 40% C5-C6 (Evaluasi & Kreasi)',
    label: 'Seimbang HOTS (20% C2, 40% C3-C4, 40% C5-C6)',
  },
  {
    value: '100% HOTS: 40% C4 (Analisis), 30% C5 (Evaluasi), 30% C6 (Kreasi)',
    label: 'Fokus HOTS Tinggi (C4 - C6)',
  },
  {
    value: 'Merata dari C1 sampai C6 sesuai urutan tingkat kesulitan',
    label: 'Merata C1 sampai C6',
  },
] as const;

export const KURIKULUM_DATA: Record<string, Record<string, Record<string, string[]>>> = {
  'Bahasa Inggris': {
    '7_Ganjil': {
      'Chapter 1: About Me (Greetings, Introducing Self & Others, Hobbies)': [
        'Peserta didik mampu mengidentifikasi fungsi sosial dan informasi rinci terkait identitas diri (nama, asal, usia, hobi) dalam teks perkenalan.',
        'Peserta didik mampu membedakan penggunaan ungkapan sapaan (greetings), subject pronouns (I, He, She), dan possessive adjectives (My, His, Her).',
        'Peserta didik mampu menyusun dan mempresentasikan teks perkenalan diri maupun orang lain secara lisan dan tulis dengan struktur yang tepat.',
      ],
      'Chapter 2: Culinary and Me (Favorite Food, Drink & Procedure Text)': [
        'Peserta didik mampu mendeskripsikan rasa, tekstur, dan bahan makanan atau minuman favorit menggunakan kosakata yang tepat.',
        'Peserta didik mampu menganalisis struktur dan ciri kebahasaan (imperative sentences) dalam teks prosedur resep sederhana.',
        'Peserta didik mampu menyusun dan mempresentasikan teks prosedur sederhana terkait resep makanan atau minuman.',
      ],
      'Chapter 3: Home Sweet Home (Rooms, Household Chores & Cleaning Tips)': [
        'Peserta didik mampu mengidentifikasi nama ruangan, benda-benda di rumah, dan kegiatan membersihkan rumah dalam teks deskriptif.',
        'Peserta didik mampu menggunakan preposisi tempat (in, on, under, beside) dan Simple Present Tense untuk mendeskripsikan ruangan.',
        'Peserta didik mampu menyusun teks deskriptif dan tips menjaga kebersihan rumah secara tertulis maupun lisan.',
      ],
    },
    '7_Genap': {
      'Chapter 4: My School Activities (Class Schedule & Study Habits)': [
        'Peserta didik mampu mengidentifikasi informasi rinci terkait jadwal pelajaran, waktu, dan kebiasaan belajar dalam teks.',
        'Peserta didik mampu menggunakan keterangan frekuensi (always, usually, sometimes, never) dan Simple Present Tense untuk menceritakan rutinitas belajar.',
        'Peserta didik mampu mempresentasikan jadwal pelajaran serta tips belajar efektif secara komunikatif.',
      ],
      'Chapter 5: This is My School (School Buildings, Extracurricular & Festival)': [
        'Peserta didik mampu mendeskripsikan lokasi ruang sekolah dan kegiatan ekstrakurikuler menggunakan ungkapan penunjuk arah sederhana.',
        'Peserta didik mampu mengidentifikasi informasi spesifik dalam teks deskriptif tentang festival atau acara sekolah.',
        'Peserta didik mampu menyusun teks deskriptif singkat mengenai fasilitas dan kegiatan unggulan di sekolahnya.',
      ],
    },
    '8_Ganjil': {
      'Chapter 1: Celebrating Independence Day (Recount Text - Past Events)': [
        'Peserta didik mampu mengidentifikasi rangkaian peristiwa lampau dan penggunaan kata kerja bentuk kedua (Simple Past Tense) dalam teks recount.',
        'Peserta didik mampu menganalisis struktur teks recount (orientation, events, reorientation) bertema perayaan kemerdekaan.',
        'Peserta didik mampu menulis dan menceritakan pengalaman mengikuti lomba atau upacara secara runtut.',
      ],
      'Chapter 2: Kindness Begins with Me (Narrative Text - Fables)': [
        'Peserta didik mampu menganalisis tokoh, latar, alur, dan pesan moral dalam teks naratif berbentuk fabel.',
        'Peserta didik mampu mengidentifikasi unsur kebahasaan teks naratif (past tense, time connectives, direct speech).',
        'Peserta didik mampu menceritakan kembali atau memodifikasi akhir cerita fabel secara kreatif.',
      ],
      'Chapter 3: Love Our World (Imperative Sentences, Environment Care & Posters)': [
        'Peserta didik mampu mengidentifikasi kalimat perintah, larangan, dan saran terkait pelestarian lingkungan.',
        'Peserta didik mampu menanyakan dan memberikan pendapat sederhana mengenai kebersihan lingkungan sekolah.',
        'Peserta didik mampu merancang poster kampanye peduli lingkungan berbahasa Inggris dengan pesan persuasif.',
      ],
    },
    '8_Genap': {
      'Chapter 4: No Littering (Recount Text - Environmental Incidents)': [
        'Peserta didik mampu mengidentifikasi kejadian lampau terkait pencemaran lingkungan dalam teks recount.',
        'Peserta didik mampu menggunakan kombinasi Simple Past Tense dan Past Continuous Tense untuk menceritakan kejadian secara faktual.',
        'Peserta didik mampu menyusun laporan cerita singkat tentang aksi nyata menjaga kebersihan lingkungan sekitar.',
      ],
      'Chapter 5: Embrace Yourself (Asking & Giving Opinions, Self-Confidence)': [
        'Peserta didik mampu menggunakan ungkapan meminta dan memberikan pendapat serta pujian secara santun.',
        'Peserta didik mampu menganalisis pesan penerimaan diri dan kepercayaan diri dalam teks naratif remaja.',
        'Peserta didik mampu menyusun dialog atau cerita pendek bertema saling menghargai dan percaya diri.',
      ],
    },
    '9_Ganjil': {
      'Chapter 1: Exploring Fauna of Indonesia (Report Text & Passive Voice)': [
        'Peserta didik mampu menganalisis struktur umum (general classification & description) dan ciri kebahasaan teks laporan (Report Text).',
        'Peserta didik mampu mengidentifikasi dan menggunakan kalimat pasif (Passive Voice) serta noun groups untuk mendeskripsikan satwa khas Indonesia.',
        'Peserta didik mampu menyusun laporan faktual mengenai habitat, ciri fisik, dan upaya pelestarian satwa endemik.',
      ],
      'Chapter 2: Taking Trips (Recount Text - Holiday & Field Trip)': [
        'Peserta didik mampu menguraikan kronologi perjalanan wisata atau studi wisata beserta kesan pribadi dalam teks recount.',
        'Peserta didik mampu menggunakan penghubung waktu (when, while, after, before) secara tepat dalam cerita perjalanan.',
        'Peserta didik mampu menulis dan mempresentasikan pengalaman perjalanan secara runtut dan komunikatif.',
      ],
      'Chapter 3: Journey to Fantasy Worlds (Narrative Text - Fantasy Stories)': [
        'Peserta didik mampu menganalisis unsur intrinsik dan konflik dalam teks naratif bergenre fantasi.',
        'Peserta didik mampu mengidentifikasi penggunaan indirect speech dan kata sifat deskriptif dalam cerita fantasi.',
        'Peserta didik mampu menulis draf cerita fantasi pendek dengan alur yang imajinatif dan struktur yang tepat.',
      ],
    },
    '9_Genap': {
      'Chapter 4: Upcycling Used Materials (Procedure & Descriptive of Recycled Goods)': [
        'Peserta didik mampu menganalisis langkah-langkah pengolahan barang bekas menjadi produk bernilai guna dalam teks prosedur.',
        'Peserta didik mampu mendeskripsikan bahan, fungsi, dan harga produk daur ulang menggunakan urutan kata sifat yang tepat.',
        'Peserta didik mampu mendemonstrasikan prosedur pembuatan karya daur ulang secara lisan atau tertulis.',
      ],
      'Chapter 5: Digital Life (Procedure Text - Digital Literacy & Online Safety)': [
        'Peserta didik mampu mengidentifikasi langkah-langkah penggunaan media digital yang aman dan etis dalam teks prosedur.',
        'Peserta didik mampu mengevaluasi informasi digital untuk membedakan berita faktual dan hoaks berbahasa Inggris.',
        'Peserta didik mampu menyusun panduan singkat (tips) keamanan berinternet bagi pelajar SMP.',
      ],
    },
  },
  'Ilmu Pengetahuan Alam (IPA)': {
    '7_Ganjil': {
      'Bab 1: Hakikat Ilmu Sains dan Metode Ilmiah': [
        'Peserta didik mampu mengidentifikasi cabang-cabang ilmu sains serta alat-alat laboratorium beserta fungsinya.',
        'Peserta didik mampu merancang percobaan sederhana dengan menentukan variabel bebas, terikat, dan kontrol.',
        'Peserta didik mampu melakukan pengukuran besaran pokok dan turunan menggunakan alat ukur baku dengan teliti.',
      ],
      'Bab 2: Zat dan Perubahannya': [
        'Peserta didik mampu membedakan karakteristik wujud zat padat, cair, dan gas berdasarkan model partikel.',
        'Peserta didik mampu menganalisis perbedaan perubahan fisika dan perubahan kimia dalam kehidupan sehari-hari.',
        'Peserta didik mampu menghitung massa jenis suatu benda dan mengaitkannya dengan peristiwa terapung serta tenggelam.',
      ],
      'Bab 3: Suhu, Kalor, dan Pemuaian': [
        'Peserta didik mampu mengonversi skala suhu termometer dan menjelaskan prinsip perpindahan kalor (konduksi, konveksi, radiasi).',
        'Peserta didik mampu menghitung besar kalor yang diperlukan untuk menaikkan suhu atau mengubah wujud zat.',
        'Peserta didik mampu menganalisis penerapan konsep pemuaian dan isolator/konduktor dalam teknologi sehari-hari.',
      ],
      'Bab 4: Gerak dan Gaya': [
        'Peserta didik mampu menghitung kelajuan, kecepatan, dan percepatan benda pada gerak lurus.',
        'Peserta didik mampu menganalisis pengaruh gaya terhadap gerak benda berdasarkan Hukum I, II, dan III Newton.',
        'Peserta didik mampu menerapkan konsep gaya gesek dan resultan gaya dalam permasalahan sehari-hari.',
      ],
    },
    '7_Genap': {
      'Bab 5: Klasifikasi Makhluk Hidup': [
        'Peserta didik mampu membedakan makhluk hidup dan benda tak hidup berdasarkan karakteristik utamanya.',
        'Peserta didik mampu menggunakan kunci dikotomi dan kunci determinasi untuk mengidentifikasi makhluk hidup.',
        'Peserta didik mampu mengelompokkan keanekaragaman makhluk hidup ke dalam sistem lima kingdom.',
      ],
      'Bab 6: Ekologi dan Keanekaragaman Hayati Indonesia': [
        'Peserta didik mampu menganalisis interaksi antara komponen biotik dan abiotik serta rantai makanan dalam ekosistem.',
        'Peserta didik mampu mengidentifikasi keanekaragaman flora dan fauna khas Indonesia serta ancaman kepunahannya.',
        'Peserta didik mampu merancang aksi nyata pelestarian lingkungan dan konservasi keanekaragaman hayati.',
      ],
      'Bab 7: Bumi dan Tata Surya': [
        'Peserta didik mampu membandingkan karakteristik planet dan benda langit lain dalam sistem tata surya.',
        'Peserta didik mampu menganalisis dampak rotasi dan revolusi Bumi serta Bulan (pergantian siang-malam, musim, gerhana).',
        'Peserta didik mampu menjelaskan peran Matahari dan gravitasi dalam menjaga kestabilan sistem tata surya.',
      ],
    },
    '8_Ganjil': {
      'Bab 1: Pengenalan Sel dan Mikroskop': [
        'Peserta didik mampu menggunakan mikroskop untuk mengamati struktur sel hewan dan sel tumbuhan.',
        'Peserta didik mampu membandingkan fungsi organel utama pada sel hewan dan sel tumbuhan.',
        'Peserta didik mampu menjelaskan spesialisasi sel dan hierarki organisasi kehidupan (sel, jaringan, organ, sistem organ).',
      ],
      'Bab 2: Struktur dan Fungsi Tubuh Makhluk Hidup (Pencernaan, Peredaran Darah, Pernapasan, Ekskresi)': [
        'Peserta didik mampu menguji kandungan nutrisi makanan dan menganalisis proses pencernaan mekanis serta kimiawi.',
        'Peserta didik mampu menganalisis mekanisme kerja sistem peredaran darah, pernapasan, dan ekskresi pada manusia.',
        'Peserta didik mampu merancang pola hidup sehat untuk mencegah gangguan pada organ tubuh manusia.',
      ],
      'Bab 3: Usaha, Energi, dan Pesawat Sederhana': [
        'Peserta didik mampu menghitung besar usaha, daya, serta perubahan energi kinetik dan potensial pada suatu benda.',
        'Peserta didik mampu menganalisis prinsip kerja dan keuntungan mekanis tuas, katrol, bidang miring, serta roda berporos.',
        'Peserta didik mampu merancang pemanfaatan pesawat sederhana untuk mempermudah pekerjaan sehari-hari.',
      ],
    },
    '8_Genap': {
      'Bab 4: Getaran, Gelombang, dan Cahaya': [
        'Peserta didik mampu menghitung frekuensi, periode, panjang gelombang, dan cepat rambat gelombang.',
        'Peserta didik mampu menganalisis sifat bunyi serta mekanisme pendengaran manusia dan teknologi sonar.',
        'Peserta didik mampu menganalisis sifat cahaya, pembentukan bayangan pada cermin/lensa, serta cara kerja alat optik.',
      ],
      'Bab 5: Unsur, Senyawa, dan Campuran': [
        'Peserta didik mampu membedakan sifat unsur logam dan nonlogam serta menuliskan lambang unsur sederhana.',
        'Peserta didik mampu membedakan karakteristik senyawa dan campuran (homogen dan heterogen) dalam kehidupan sehari-hari.',
        'Peserta didik mampu memilih metode pemisahan campuran yang tepat (filtrasi, destilasi, kromatografi, sublimasi).',
      ],
      'Bab 6: Struktur Bumi dan Perkembangannya': [
        'Peserta didik mampu mendeskripsikan lapisan-lapisan penyusun Bumi beserta karakteristiknya.',
        'Peserta didik mampu menganalisis teori tektonik lempeng kaitannya dengan fenomena gempa bumi dan gunung berapi.',
        'Peserta didik mampu merancang langkah mitigasi bencana gempa bumi dan erupsi gunung berapi di lingkungan sekolah.',
      ],
    },
    '9_Ganjil': {
      'Bab 1: Pertumbuhan dan Perkembangan Makhluk Hidup': [
        'Peserta didik mampu membedakan konsep pertumbuhan dan perkembangan pada manusia, hewan, dan tumbuhan.',
        'Peserta didik mampu menganalisis faktor internal dan eksternal yang memengaruhi pertumbuhan tumbuhan melalui percobaan.',
        'Peserta didik mampu menjelaskan tahapan metamorfosis hewan serta perkembangan manusia dari bayi hingga dewasa.',
      ],
      'Bab 2: Sistem Koordinasi, Reproduksi, dan Homeostasis Manusia': [
        'Peserta didik mampu menganalisis cara kerja sistem saraf, alat indra, dan hormon dalam mengatur respons tubuh.',
        'Peserta didik mampu menjelaskan struktur dan fungsi sistem reproduksi manusia serta pentingnya menjaga kesehatan reproduksi.',
        'Peserta didik mampu menganalisis mekanisme homeostasis tubuh dalam menjaga kestabilan suhu dan kadar cairan.',
      ],
      'Bab 3: Tekanan (Zat Padat, Cair, dan Gas)': [
        'Peserta didik mampu menghitung besar tekanan pada zat padat serta menganalisis penerapannya dalam kehidupan sehari-hari.',
        'Peserta didik mampu menerapkan konsep tekanan hidrostatis, Hukum Pascal, dan Hukum Archimedes pada fenomena fluida.',
        'Peserta didik mampu menjelaskan prinsip tekanan gas dan penerapannya pada sistem pernapasan serta transportasi tumbuhan.',
      ],
      'Bab 4: Listrik, Magnet, dan Sumber Energi Alternatif': [
        'Peserta didik mampu menganalisis gejala listrik statis serta rangkaian listrik dinamis (seri dan paralel) berdasarkan Hukum Ohm.',
        'Peserta didik mampu menghitung besar daya dan biaya pemakaian energi listrik rumah tangga.',
        'Peserta didik mampu menyelidiki sifat kemagnetan, induksi elektromagnetik, serta pemanfaatan energi alternatif ramah lingkungan.',
      ],
    },
    '9_Genap': {
      'Bab 5: Reaksi-Reaksi Kimia dan Dinamikanya (Asam, Basa, Garam)': [
        'Peserta didik mampu mengidentifikasi ciri-ciri reaksi kimia dan menuliskan persamaan reaksi kimia sederhana.',
        'Peserta didik mampu membedakan sifat larutan asam, basa, dan netral menggunakan indikator alami maupun buatan.',
        'Peserta didik mampu menganalisis faktor-faktor yang memengaruhi laju reaksi kimia dalam kehidupan sehari-hari.',
      ],
      'Bab 6: Pewarisan Sifat dan Bioteknologi': [
        'Peserta didik mampu menjelaskan peran kromosom, DNA, dan gen dalam pewarisan sifat makhluk hidup.',
        'Peserta didik mampu menerapkan hukum pewarisan sifat Mendel pada persilangan monohibrid dan dihibrid.',
        'Peserta didik mampu mengevaluasi penerapan bioteknologi konvensional dan modern dalam bidang pangan dan kesehatan.',
      ],
      'Bab 7: Isu-Isu Lingkungan (Pemanasan Global & Krisis Energi)': [
        'Peserta didik mampu menganalisis penyebab dan dampak pencemaran lingkungan, pemanasan global, serta krisis ketersediaan pangan.',
        'Peserta didik mampu mengevaluasi keterkaitan pertumbuhan penduduk dengan peningkatan jejak karbon dan limbah.',
        'Peserta didik mampu merancang solusi inovatif dan kampanye pelestarian lingkungan berkelanjutan di sekolah.',
      ],
    },
  },
  Matematika: {
    '7_Ganjil': {
      'Bab 1: Bilangan Bulat': [
        'Peserta didik mampu membandingkan dan mengurutkan bilangan bulat positif dan negatif pada garis bilangan.',
        'Peserta didik mampu menyelesaikan operasi hitung campuran bilangan bulat beserta sifat-sifatnya.',
        'Peserta didik mampu memecahkan masalah kontekstual menggunakan konsep faktor, kelipatan, FPB, dan KPK.',
      ],
      'Bab 2: Bilangan Rasional (Pecahan dan Desimal)': [
        'Peserta didik mampu mengidentifikasi bilangan rasional dan menyatakan bentuk ekuivalen antara pecahan, desimal, dan persen.',
        'Peserta didik mampu melakukan operasi penjumlahan, pengurangan, perkalian, dan pembagian bilangan rasional.',
        'Peserta didik mampu menyelesaikan masalah sehari-hari yang melibatkan estimasi dan operasi bilangan rasional.',
      ],
      'Bab 3: Rasio dan Proporsi (Skala & Laju Perubahan)': [
        'Peserta didik mampu menjelaskan konsep rasio dan menentukan rasio ekuivalen dari dua besaran.',
        'Peserta didik mampu menyelesaikan permasalahan perbandingan senilai, skala peta, dan laju perubahan satuan.',
        'Peserta didik mampu menerapkan konsep proporsi untuk pengambilan keputusan dalam situasi jual beli atau resep.',
      ],
    },
    '7_Genap': {
      'Bab 4: Bentuk Aljabar dan Sifat-Sifatnya': [
        'Peserta didik mampu mengidentifikasi unsur-unsur bentuk aljabar (variabel, koefisien, konstanta, suku sejenis).',
        'Peserta didik mampu menyederhanakan dan melakukan operasi hitung bentuk aljabar menggunakan sifat komutatif, asosiatif, dan distributif.',
        'Peserta didik mampu memodelkan pola bilangan atau permasalahan kontekstual ke dalam bentuk aljabar.',
      ],
      'Bab 5: Kesebangunan (Hubungan Antarsudut & Segitiga Sebangun)': [
        'Peserta didik mampu menentukan besar sudut menggunakan hubungan antarsudut pada dua garis sejajar yang dipotong transversal.',
        'Peserta didik mampu mengidentifikasi syarat kesebangunan pada bangun datar dan segitiga.',
        'Peserta didik mampu menggunakan konsep kesebangunan untuk menghitung panjang sisi atau tinggi objek secara tidak langsung.',
      ],
      'Bab 6: Data dan Diagram (Investigasi Statistika)': [
        'Peserta didik mampu merumuskan pertanyaan investigasi statistika serta membedakan data numerik dan kategorik.',
        'Peserta didik mampu menyajikan data ke dalam diagram batang, diagram garis, dan diagram lingkaran secara akurat.',
        'Peserta didik mampu menafsirkan dan membandingkan informasi dari berbagai bentuk diagram statistika.',
      ],
    },
    '8_Ganjil': {
      'Bab 1: Bilangan Berpangkat dan Bentuk Akar': [
        'Peserta didik mampu menggunakan sifat-sifat bilangan berpangkat bulat positif, nol, dan negatif dalam perhitungan.',
        'Peserta didik mampu menyederhanakan dan melakukan operasi hitung bilangan bentuk akar.',
        'Peserta didik mampu menuliskan bilangan sangat besar atau sangat kecil dalam bentuk baku (notasi ilmiah).',
      ],
      'Bab 2: Teorema Pythagoras': [
        'Peserta didik mampu membuktikan kebenaran Teorema Pythagoras dan menentukan panjang sisi segitiga siku-siku.',
        'Peserta didik mampu mengidentifikasi jenis segitiga dan bilangan tripel Pythagoras.',
        'Peserta didik mampu menyelesaikan masalah nyata terkait jarak dan tinggi menggunakan Teorema Pythagoras.',
      ],
      'Bab 3: Persamaan dan Pertidaksamaan Linear Satu Variabel (PLSV & PtLSV)': [
        'Peserta didik mampu membedakan kalimat terbuka, pernyataan, serta memodelkan masalah ke dalam PLSV atau PtLSV.',
        'Peserta didik mampu menentukan himpunan penyelesaian PLSV dan PtLSV beserta grafiknya pada garis bilangan.',
        'Peserta didik mampu memecahkan permasalahan kontekstual menggunakan model PLSV dan PtLSV.',
      ],
    },
    '8_Genap': {
      'Bab 4: Relasi dan Fungsi': [
        'Peserta didik mampu menyajikan relasi dan fungsi dalam bentuk diagram panah, himpunan pasangan berurutan, dan grafik Kartesius.',
        'Peserta didik mampu membedakan fungsi dan bukan fungsi serta menentukan domain, kodomain, dan range.',
        'Peserta didik mampu menentukan nilai fungsi linear dan korespondensi satu-satu dalam masalah kontekstual.',
      ],
      'Bab 5: Persamaan Garis Lurus (Gradien & Grafik)': [
        'Peserta didik mampu menentukan kemiringan (gradien) garis lurus dari grafik, dua titik, maupun persamaan garis.',
        'Peserta didik mampu menyusun persamaan garis lurus yang sejajar atau tegak lurus dengan garis lain.',
        'Peserta didik mampu menyelesaikan masalah laju perubahan linear menggunakan grafik persamaan garis lurus.',
      ],
      'Bab 6: Statistika (Pemusatan & Penyebaran Data)': [
        'Peserta didik mampu menentukan ukuran pemusatan data (mean, median, modus) dari kumpulan data tunggal.',
        'Peserta didik mampu menentukan ukuran penyebaran data (jangkauan, kuartil, simpangan kuartil).',
        'Peserta didik mampu menganalisis dan menarik kesimpulan perbandingan dua kelompok data berdasarkan ukuran pemusatan.',
      ],
    },
    '9_Ganjil': {
      'Bab 1: Sistem Persamaan Linear Dua Variabel (SPLDV)': [
        'Peserta didik mampu memodelkan permasalahan sehari-hari ke dalam Sistem Persamaan Linear Dua Variabel (SPLDV).',
        'Peserta didik mampu menyelesaikan SPLDV menggunakan metode grafik, substitusi, eliminasi, dan campuran.',
        'Peserta didik mampu memecahkan masalah kontekstual jual beli, tarif, dan perbandingan umur menggunakan SPLDV.',
      ],
      'Bab 2: Bangun Ruang (Sisi Datar dan Sisi Lengkung)': [
        'Peserta didik mampu mengidentifikasi unsur dan jaring-jaring bangun ruang sisi datar (prisma, limas) dan sisi lengkung (tabung, kerucut, bola).',
        'Peserta didik mampu menghitung luas permukaan dan volume bangun ruang tunggal maupun gabungan.',
        'Peserta didik mampu menyelesaikan masalah desain kemasan atau kapasitas wadah berbentuk bangun ruang.',
      ],
    },
    '9_Genap': {
      'Bab 3: Transformasi Geometri (Translasi, Refleksi, Rotasi, Dilatasi)': [
        'Peserta didik mampu menentukan koordinat bayangan titik dan bangun datar hasil translasi dan refleksi.',
        'Peserta didik mampu menentukan hasil rotasi dan dilatasi bangun datar pada bidang koordinat Kartesius.',
        'Peserta didik mampu menerapkan konsep kekongruenan dan transformasi geometri pada pola seni atau desain.',
      ],
      'Bab 4: Peluang dan Pemilihan Sampel': [
        'Peserta didik mampu menentukan ruang sampel, peluang empirik, dan peluang teoretik suatu kejadian.',
        'Peserta didik mampu menghitung frekuensi harapan dari suatu percobaan acak.',
        'Peserta didik mampu mengevaluasi teknik pemilihan sampel yang representatif untuk survei sederhana.',
      ],
    },
  },
  'Bahasa Indonesia': {
    '7_Ganjil': {
      'Bab 1: Jelajah Nusantara (Teks Deskripsi)': [
        'Peserta didik mampu mengidentifikasi informasi penting, objek, dan majas personifikasi dalam teks deskripsi wisata Nusantara.',
        'Peserta didik mampu menganalisis struktur dan penggunaan kalimat perincian serta ejaan dalam teks deskripsi.',
        'Peserta didik mampu menulis dan menyajikan teks deskripsi tentang objek budaya atau tempat menarik di daerah sekitar.',
      ],
      'Bab 2: Berkelana di Dunia Imajinasi (Puisi Rakyat & Cerita Fantasi)': [
        'Peserta didik mampu membedakan ciri dan tujuan puisi rakyat (pantun, syair, gurindam) serta unsur intrinsik cerita fantasi.',
        'Peserta didik mampu mengidentifikasi alur cerita dan penokohan dalam teks naratif fantasi.',
        'Peserta didik mampu mencipta puisi rakyat dan menulis cerita fantasi sederhana secara kreatif.',
      ],
      'Bab 3: Hal yang Baik bagi Tubuh (Teks Prosedur)': [
        'Peserta didik mampu menganalisis struktur dan ciri kebahasaan (kalimat perintah, larangan, konjungsi urutan) dalam teks prosedur.',
        'Peserta didik mampu membedakan teks prosedur berbentuk tulisan dan infografik.',
        'Peserta didik mampu menyusun dan menyajikan teks prosedur bertema gaya hidup sehat secara lisan maupun visual.',
      ],
    },
    '7_Genap': {
      'Bab 4: Aksi Nyata Para Pelindung Bumi (Teks Berita)': [
        'Peserta didik mampu mengidentifikasi unsur berita (ADIKSIMBA) serta struktur piramida terbalik dalam teks berita.',
        'Peserta didik mampu membedakan berita faktual dan berita palsu (hoaks) dari media cetak maupun daring.',
        'Peserta didik mampu menulis dan membacakan teks berita singkat bertema lingkungan dengan bahasa baku.',
      ],
      'Bab 5: Membuka Gerbang Dunia (Buku Fiksi dan Nonfiksi / Teks Tanggapan)': [
        'Peserta didik mampu membandingkan bagian-bagian buku fiksi dan buku nonfiksi secara sistematis.',
        'Peserta didik mampu merangkum isi buku menggunakan peta pikiran (mind map).',
        'Peserta didik mampu menulis teks tanggapan santun terhadap isi buku yang dibaca.',
      ],
      'Bab 6: Sampaikan Melalui Surat (Surat Pribadi dan Surat Resmi)': [
        'Peserta didik mampu membedakan struktur, bahasa, dan tujuan surat pribadi dengan surat resmi.',
        'Peserta didik mampu mengidentifikasi kesalahan ejaan dan bahasa tidak baku pada surat resmi.',
        'Peserta didik mampu menulis surat pribadi dan surat resmi/pesan daring yang santun sesuai kaidah.',
      ],
    },
    '8_Ganjil': {
      'Bab 1: Menulis Teks Laporan Hasil Observasi': [
        'Peserta didik mampu membedakan informasi yang bersifat fakta dan opini dalam teks laporan hasil observasi.',
        'Peserta didik mampu menganalisis struktur (definisi umum, deskripsi bagian, simpulan) dan paragraf deskripsi/eksposisi.',
        'Peserta didik mampu menyusun teks laporan hasil observasi berdasarkan pengamatan langsung di lingkungan sekolah.',
      ],
      'Bab 2: Membuat Iklan, Slogan, dan Poster': [
        'Peserta didik mampu menganalisis pesan persuasif serta perbedaan unsur iklan, slogan, dan poster.',
        'Peserta didik mampu mengevaluasi efektivitas kalimat imperatif dan persuasif dalam iklan komersial maupun layanan masyarakat.',
        'Peserta didik mampu merancang iklan, slogan, atau poster yang komunikatif dan menarik.',
      ],
      'Bab 3: Menulis Artikel Ilmiah Populer': [
        'Peserta didik mampu mengidentifikasi ciri-ciri artikel ilmiah populer serta membedakan fakta dan opini penulis.',
        'Peserta didik mampu mengumpulkan data melalui wawancara atau kuesioner singkat sebagai bahan tulisan.',
        'Peserta didik mampu menulis artikel ilmiah populer dengan bahasa komunikatif dan data pendukung yang valid.',
      ],
    },
    '8_Genap': {
      'Bab 4: Mengulas Karya Fiksi (Resensi/Ulasan)': [
        'Peserta didik mampu menemukan informasi unsur intrinsik dan penilaian kelebihan/kekurangan dalam karya fiksi.',
        'Peserta didik mampu menganalisis diksi denotasi dan konotasi dalam ulasan karya sastra.',
        'Peserta didik mampu menulis teks ulasan (resensi) buku cerita atau cerpen secara objektif dan runtut.',
      ],
      'Bab 5: Menciptakan Puisi (Puisi Diafan dan Prismatis)': [
        'Peserta didik mampu membedakan karakteristik puisi diafan dan puisi prismatis serta menemukan pesan puisi.',
        'Peserta didik mampu menganalisis penggunaan majas metafora, simile, dan repetisi dalam puisi.',
        'Peserta didik mampu menulis puisi orisinal dan mendeklamasikannya dengan ekspresi serta intonasi yang tepat.',
      ],
      'Bab 6: Menulis Teks Pidato': [
        'Peserta didik mampu mengidentifikasi struktur teks pidato (salam pembuka, isi, penutup) dan teknik persuasi.',
        'Peserta didik mampu menemukan fakta, data, dan kata ilmiah yang memperkuat argumen dalam pidato.',
        'Peserta didik mampu menulis dan membawakan pidato persuasif di depan kelas dengan percaya diri.',
      ],
    },
    '9_Ganjil': {
      'Bab 1: Demi Keluarga (Teks Deskripsi & Infografik)': [
        'Peserta didik mampu menganalisis ide pokok dan sudut pandang penulis dalam teks deskripsi bertema keluarga.',
        'Peserta didik mampu menggunakan konjungsi dan kosakata serapan secara tepat dalam tulisan deskriptif.',
        'Peserta didik mampu menyajikan teks deskripsi atau infografik tentang tokoh inspiratif dalam keluarga.',
      ],
      'Bab 2: Buku-Buku Berbicara (Teks Prosedur & Esai)': [
        'Peserta didik mampu mengubah petikan cerpen menjadi teks prosedur yang sistematis dan operasional.',
        'Peserta didik mampu mengidentifikasi gagasan utama dalam esai literasi dan poster kegiatan membaca.',
        'Peserta didik mampu menyusun teks prosedur atau esai singkat bertema gerakan literasi sekolah.',
      ],
      'Bab 3: Komunikasi Ujung Jari (Teks Rekon / Pengalaman)': [
        'Peserta didik mampu membedakan fakta, opini, dan asumsi dalam teks rekon (pengalaman) bertema komunikasi digital.',
        'Peserta didik mampu menganalisis struktur teks rekon pribadi dan faktual.',
        'Peserta didik mampu menulis teks rekon tentang pengalaman berkesan menggunakan teknologi secara bijak.',
      ],
    },
    '9_Genap': {
      'Bab 4: Dari Hobi Menjadi Pundi-Pundi (Teks Eksplanasi & Kewirausahaan)': [
        'Peserta didik mampu menganalisis hubungan sebab-akibat dan struktur teks eksplanasi.',
        'Peserta didik mampu mengevaluasi kejelasan informasi pada teks eksplanasi dan materi promosi usaha kreatif.',
        'Peserta didik mampu menyusun teks eksplanasi atau rancangan presentasi ide kewirausahaan remaja.',
      ],
      'Bab 5: Menuju Laut (Teks Laporan & Puisi Bahari)': [
        'Peserta didik mampu menganalisis informasi faktual dalam teks laporan bertema kemaritiman Indonesia.',
        'Peserta didik mampu menafsirkan makna dan keindahan diksi dalam puisi bertema laut.',
        'Peserta didik mampu menyusun laporan singkat hasil pengamatan atau kajian pustaka secara objektif.',
      ],
      'Bab 6: Merencanakan Masa Depan (Teks Argumentasi & Diskusi)': [
        'Peserta didik mampu mengidentifikasi argumen pro dan kontra beserta bukti pendukung dalam teks diskusi.',
        'Peserta didik mampu menyusun kalimat pengandaian dan argumentasi logis terkait cita-cita masa depan.',
        'Peserta didik mampu menyampaikan pendapat secara logis, santun, dan berbasis data dalam forum diskusi kelas.',
      ],
    },
  },
  'Ilmu Pengetahuan Sosial (IPS)': {
    '7_Ganjil': {
      'Tema 01: Keluarga Awal Kehidupan (Lokasi, Konektivitas & Sosialisasi)': [
        'Peserta didik mampu menjelaskan kondisi geografis Indonesia (letak astronomis, geografis, geologis) dan pengaruhnya terhadap konektivitas antarruang.',
        'Peserta didik mampu menganalisis peran keluarga dan lembaga sosial dalam proses sosialisasi nilai dan norma.',
        'Peserta didik mampu mengidentifikasi kebutuhan manusia dan skala prioritas dalam kehidupan sehari-hari.',
      ],
      'Tema 02: Keberagaman Lingkungan Sekitar (Pelestarian & Masa Praaksara)': [
        'Peserta didik mampu menganalisis dinamika interaksi manusia dengan lingkungan alam dan upaya pelestarian sumber daya.',
        'Peserta didik mampu menguraikan periodisasi kehidupan manusia pada masa praaksara di Indonesia beserta peninggalannya.',
        'Peserta didik mampu mengaitkan konsep pembangunan berkelanjutan dengan kebiasaan pelestarian lingkungan sekitar.',
      ],
    },
    '7_Genap': {
      'Tema 03: Potensi Ekonomi Lingkungan (SDA, Kegiatan Ekonomi & Pasar)': [
        'Peserta didik mampu mengidentifikasi potensi sumber daya alam (hutan, tambang, kemaritiman) di Indonesia.',
        'Peserta didik mampu menganalisis kegiatan produksi, distribusi, konsumsi serta mekanisme permintaan, penawaran, dan harga pasar.',
        'Peserta didik mampu menguraikan dinamika status, peran sosial, dan stratifikasi dalam masyarakat.',
      ],
      'Tema 04: Pemberdayaan Masyarakat (Keragaman Budaya & Literasi Keuangan)': [
        'Peserta didik mampu menganalisis faktor penyebab keragaman sosial budaya di Indonesia dan peran kearifan lokal.',
        'Peserta didik mampu mengidentifikasi permasalahan sosial budaya di lingkungan sekitar serta solusinya.',
        'Peserta didik mampu menerapkan prinsip pengelolaan keuangan pribadi dan pemberdayaan komunitas.',
      ],
    },
    '8_Ganjil': {
      'Tema 01: Kondisi Geografis dan Pelestarian Sumber Daya Alam': [
        'Peserta didik mampu menganalisis pengaruh proses geografis terhadap keragaman alam dan pemanfaatan sumber daya alam Indonesia.',
        'Peserta didik mampu mengevaluasi peran kualitas Sumber Daya Manusia (SDM) dan lembaga sosial dalam pelestarian SDA.',
        'Peserta didik mampu menjelaskan interaksi budaya dan perdagangan Nusantara pada masa kerajaan Hindu-Buddha dan Islam.',
      ],
      'Tema 02: Kemajemukan Masyarakat Indonesia (Ekonomi & Mobilitas Sosial)': [
        'Peserta didik mampu menganalisis pengaruh keragaman geografis terhadap aktivitas ekonomi dan perdagangan antarpulau.',
        'Peserta didik mampu menganalisis dinamika kependudukan, faktor pendorong/penghambat mobilitas sosial, dan konflik sosial.',
        'Peserta didik mampu merancang solusi penguatan integrasi sosial dalam masyarakat majemuk.',
      ],
    },
    '8_Genap': {
      'Tema 03: Nasionalisme dan Jati Diri Bangsa (Kolonialisme & Pergerakan)': [
        'Peserta didik mampu menganalisis latar belakang kedatangan bangsa Barat dan dampak kolonialisme bagi rakyat Indonesia.',
        'Peserta didik mampu menguraikan perlawanan daerah dan lahirnya organisasi pergerakan nasional Indonesia.',
        'Peserta didik mampu menganalisis upaya pemerataan pembangunan dan penyelesaian konflik demi persatuan bangsa.',
      ],
      'Tema 04: Pembangunan Perekonomian Indonesia (Kemerdekaan hingga Ekspor-Impor)': [
        'Peserta didik mampu membandingkan dinamika perekonomian Indonesia dari masa awal kemerdekaan, Orde Baru, hingga Reformasi.',
        'Peserta didik mampu menganalisis kegiatan perdagangan internasional (ekspor-impor) dan kerja sama ekonomi antarnegara.',
        'Peserta didik mampu mengevaluasi tantangan dinamika penduduk Indonesia terhadap pertumbuhan ekonomi nasional.',
      ],
    },
    '9_Ganjil': {
      'Tema 01: Manusia dan Perubahan (Perubahan Sosial, Modernisasi & Globalisasi)': [
        'Peserta didik mampu menganalisis bentuk, faktor penyebab, dan dampak perubahan sosial dalam masyarakat.',
        'Peserta didik mampu mengevaluasi dampak positif dan negatif modernisasi serta globalisasi bagi kehidupan remaja.',
        'Peserta didik mampu merancang upaya pelestarian kearifan lokal di tengah arus globalisasi.',
      ],
      'Tema 02: Perkembangan Ekonomi Digital & Literasi Keuangan': [
        'Peserta didik mampu menjelaskan sejarah uang serta fungsi bank dan lembaga keuangan bukan bank.',
        'Peserta didik mampu menganalisis perubahan sistem transaksi keuangan konvensional menuju ekonomi digital dan e-commerce.',
        'Peserta didik mampu menerapkan prinsip literasi finansial serta kewaspadaan terhadap risiko transaksi daring.',
      ],
    },
    '9_Genap': {
      'Tema 03: Tantangan Pembangunan Indonesia': [
        'Peserta didik mampu menganalisis tolok ukur kemajuan pembangunan (IPM, pertumbuhan ekonomi, pemerataan) di Indonesia.',
        'Peserta didik mampu mengevaluasi potensi dan tantangan Indonesia menuju negara maju (Indonesia Emas 2045).',
        'Peserta didik mampu menganalisis keterkaitan bonus demografi dengan kesiapan kualitas pendidikan dan kesehatan.',
      ],
      'Tema 04: Kerja Sama Dunia dan Tujuan Pembangunan Berkelanjutan (SDGs)': [
        'Peserta didik mampu membandingkan keragaman lingkungan alam dan masyarakat di berbagai benua di dunia.',
        'Peserta didik mampu menganalisis peran Indonesia dalam kerja sama bilateral, regional (ASEAN), dan multilateral (PBB).',
        'Peserta didik mampu merumuskan aksi sederhana pelajar dalam mendukung Tujuan Pembangunan Berkelanjutan (SDGs).',
      ],
    },
  },
  'Pendidikan Pancasila': {
    '7_Ganjil': {
      'Bab 1: Sejarah Kelahiran Pancasila': [
        'Peserta didik mampu menguraikan kronologi sejarah kelahiran Pancasila mulai dari sidang BPUPKI hingga penetapan 18 Agustus 1945.',
        'Peserta didik mampu membandingkan rumusan dasar negara dari Moh. Yamin, Soepomo, dan Ir. Soekarno.',
        'Peserta didik mampu meneladani semangat musyawarah, toleransi, dan kompromi para pendiri bangsa.',
      ],
      'Bab 2: Penerapan Nilai-Nilai Pancasila dalam Kehidupan Sehari-hari': [
        'Peserta didik mampu mengidentifikasi makna setiap sila Pancasila sebagai pedoman perilaku warga negara.',
        'Peserta didik mampu menganalisis contoh penerapan nilai Pancasila di lingkungan keluarga, sekolah, dan masyarakat.',
        'Peserta didik mampu merancang aksi pembiasaan sikap sesuai nilai-nilai Pancasila di kelas.',
      ],
      'Bab 3: Patuh Terhadap Norma': [
        'Peserta didik mampu membedakan macam-macam norma (agama, kesusilaan, kesopanan, hukum) beserta sanksinya.',
        'Peserta didik mampu menganalisis pentingnya kepatuhan terhadap norma dan tata tertib demi ketertiban bersama.',
        'Peserta didik mampu menunjukkan perilaku disiplin dan bertanggung jawab sesuai norma yang berlaku.',
      ],
    },
    '7_Genap': {
      'Bab 4: Keberagaman Bangsa Indonesia dalam Bingkai Bhinneka Tunggal Ika': [
        'Peserta didik mampu mengidentifikasi keberagaman suku, agama, ras, antargolongan, dan gender di Indonesia.',
        'Peserta didik mampu menganalisis makna semboyan Bhinneka Tunggal Ika dalam mencegah sikap intoleransi.',
        'Peserta didik mampu menampilkan sikap saling menghargai dalam keberagaman di lingkungan sekolah.',
      ],
      'Bab 5: Wilayah Negara Kesatuan Republik Indonesia': [
        'Peserta didik mampu menjelaskan batas-batas wilayah NKRI (darat, laut, udara) dan karakteristik daerah di Indonesia.',
        'Peserta didik mampu menganalisis pentingnya menjaga persatuan dan keutuhan wilayah NKRI.',
        'Peserta didik mampu mengidentifikasi peran daerah tempat tinggalnya dalam kerangka NKRI.',
      ],
      'Bab 6: Kerja Sama dan Gotong Royong': [
        'Peserta didik mampu menjelaskan makna kerja sama dan tradisi gotong royong di berbagai daerah di Indonesia.',
        'Peserta didik mampu menganalisis manfaat gotong royong dalam menyelesaikan persoalan bersama di sekolah dan masyarakat.',
        'Peserta didik mampu mempraktikkan kegiatan gotong royong secara nyata di lingkungan sekolah.',
      ],
    },
    '8_Ganjil': {
      'Bab 1: Pancasila dalam Kehidupan Bangsaku (Kedudukan & Fungsi Pancasila)': [
        'Peserta didik mampu menganalisis kedudukan Pancasila sebagai dasar negara, pandangan hidup bangsa, dan ideologi negara.',
        'Peserta didik mampu mengevaluasi tantangan penerapan nilai-nilai Pancasila pada era modern.',
        'Peserta didik mampu menunjukkan sikap konsisten mengamalkan nilai Pancasila dalam kehidupan berbangsa.',
      ],
      'Bab 2: Pedoman Negaraku (UUD NRI Tahun 1945)': [
        'Peserta didik mampu menjelaskan sejarah perumusan, pengesahan, serta sifat dan fungsi UUD NRI Tahun 1945.',
        'Peserta didik mampu menganalisis makna alinea-alinea dalam Pembukaan UUD NRI Tahun 1945.',
        'Peserta didik mampu menyimpulkan pentingnya konstitusi dalam menjamin hak dan kewajiban warga negara.',
      ],
      'Bab 3: Peraturan di Negaraku (Tata Urutan Peraturan Perundang-undangan)': [
        'Peserta didik mampu mengurutkan jenis dan hierarki peraturan perundang-undangan di Indonesia sesuai UU No. 12 Tahun 2011.',
        'Peserta didik mampu menganalisis asas pembentukan peraturan perundang-undangan yang baik.',
        'Peserta didik mampu menerapkan sikap sadar hukum dan patuh aturan dalam kehidupan sehari-hari.',
      ],
    },
    '8_Genap': {
      'Bab 4: Melestarikan Budaya Bangsaku (Kebudayaan Nasional)': [
        'Peserta didik mampu mengidentifikasi keragaman budaya lokal dan nasional sebagai identitas bangsa Indonesia.',
        'Peserta didik mampu menganalisis upaya pelestarian dan pemajuan kebudayaan nasional di tengah era globalisasi.',
        'Peserta didik mampu merancang proyek promosi budaya daerah yang menarik bagi generasi muda.',
      ],
      'Bab 5: Merawat Keutuhan Bangsa dan Negaraku (Wawasan Nusantara)': [
        'Peserta didik mampu menjelaskan konsep Wawasan Nusantara sebagai cara pandang bangsa Indonesia.',
        'Peserta didik mampu menganalisis ancaman terhadap keutuhan bangsa dan cara menghadapinya sebagai pelajar.',
        'Peserta didik mampu merumuskan komitmen nyata menjaga persatuan di lingkungan sekolah dan media sosial.',
      ],
    },
    '9_Ganjil': {
      'Bab 1: Hubungan Pancasila dengan UUD 1945, Bhinneka Tunggal Ika, dan NKRI': [
        'Peserta didik mampu menganalisis keterkaitan erat antara Pancasila sebagai dasar negara dengan UUD NRI Tahun 1945.',
        'Peserta didik mampu menguraikan peran Pancasila dalam menjaga harmoni Bhinneka Tunggal Ika dan keutuhan NKRI.',
        'Peserta didik mampu menyusun kajian kasus tentang penguatan empat konsensus kebangsaan.',
      ],
      'Bab 2: Hak dan Kewajiban Warga Negara': [
        'Peserta didik mampu mengidentifikasi hak dan kewajiban warga negara yang dijamin dalam UUD NRI Tahun 1945.',
        'Peserta didik mampu menganalisis pentingnya keseimbangan antara pelaksanaan hak dan kewajiban di sekolah dan masyarakat.',
        'Peserta didik mampu merancang aksi nyata pemenuhan kewajiban pelajar sebagai warga negara yang bertanggung jawab.',
      ],
    },
    '9_Genap': {
      'Bab 3: Kemerdekaan Berpendapat pada Era Keterbukaan Informasi': [
        'Peserta didik mampu menjelaskan landasan hukum dan batas-batas kemerdekaan menyampaikan pendapat di muka umum.',
        'Peserta didik mampu menganalisis etika berpendapat di ruang digital agar terhindar dari ujaran kebencian dan hoaks.',
        'Peserta didik mampu mempraktikkan penyampaian pendapat yang santun, kritis, dan bertanggung jawab dalam diskusi.',
      ],
      'Bab 4: Menjaga Tradisi, Kearifan Lokal, dan Budaya dalam Masyarakat Global': [
        'Peserta didik mampu mengidentifikasi nilai-nilai luhur dalam tradisi dan kearifan lokal masyarakat Indonesia.',
        'Peserta didik mampu menganalisis strategi mempertahankan jati diri bangsa di tengah interaksi budaya global.',
        'Peserta didik mampu menyajikan karya kampanye pelestarian kearifan lokal daerah.',
      ],
      'Bab 5: Menjaga Keutuhan Wilayah NKRI': [
        'Peserta didik mampu menganalisis komitmen kebangsaan dan bentuk bela negara yang relevan bagi peserta didik SMP.',
        'Peserta didik mampu mengevaluasi tantangan disintegrasi bangsa di era digital dan upaya pencegahannya.',
        'Peserta didik mampu merumuskan peran aktif pelajar dalam menjaga ketahanan dan keutuhan NKRI.',
      ],
    },
  },
  Informatika: {
    '7_Ganjil': {
      'Bab 1: Informatika dan Keterampilan Generik': [
        'Peserta didik mampu menjelaskan peran informatika dalam kehidupan sehari-hari dan profil pelajar di era digital.',
        'Peserta didik mampu menerapkan keterampilan generik kolaborasi dan komunikasi saat bekerja dalam tim.',
      ],
      'Bab 2: Berpikir Komputasional (Algoritma, Optimasi, Struktur Data)': [
        'Peserta didik mampu menerapkan konsep dekomposisi, pengenalan pola, abstraksi, dan algoritma untuk menyelesaikan masalah.',
        'Peserta didik mampu menyusun langkah penyelesaian persoalan optimasi penjadwalan dan struktur data daftar (list) secara logis.',
      ],
      'Bab 3: Teknologi Informasi dan Komunikasi (Peramban, Surel, Aplikasi Perkantoran)': [
        'Peserta didik mampu menggunakan peramban (browser) dan mesin pencari secara efektif untuk menelusuri informasi valid.',
        'Peserta didik mampu mengelola folder/file serta membuat dokumen dan presentasi sederhana menggunakan aplikasi perkantoran.',
      ],
      'Bab 4: Sistem Komputer (Perangkat Keras, Lunak, Bilangan Biner)': [
        'Peserta didik mampu mengidentifikasi komponen perangkat keras (input, proses, output, penyimpanan) dan perangkat lunak komputer.',
        'Peserta didik mampu menjelaskan cara kerja komputer dalam memproses data menggunakan sistem bilangan biner sederhana.',
      ],
    },
    '7_Genap': {
      'Bab 5: Jaringan Komputer dan Internet (Koneksi & Proteksi Data)': [
        'Peserta didik mampu menjelaskan konsep dasar jaringan lokal (LAN) dan internet serta cara menghubungkan perangkat dengan aman.',
        'Peserta didik mampu menerapkan teknik proteksi data pribadi dan enkripsi sederhana (sandi Caesar).',
      ],
      'Bab 6: Analisis Data (Pengolahan Data Dasar dengan Lembar Kerja)': [
        'Peserta didik mampu mengenal antarmuka aplikasi pengolah lembar kerja (spreadsheet) dan tipe data.',
        'Peserta didik mampu menggunakan fungsi dasar (SUM, AVERAGE, MIN, MAX, COUNT) serta pengurutan/penyaringan data.',
      ],
      'Bab 7: Algoritma dan Pemrograman (Pemrograman Visual Scratch)': [
        'Peserta didik mampu merancang animasi atau cerita interaktif sederhana menggunakan blok pemrograman visual Scratch.',
        'Peserta didik mampu menerapkan konsep kejadian (events), pergerakan, dan perulangan dasar dalam program visual.',
      ],
      'Bab 8: Dampak Sosial Informatika & Praktika Lintas Bidang': [
        'Peserta didik mampu menganalisis dampak positif dan negatif perkembangan teknologi informasi serta etika bermedia sosial.',
        'Peserta didik mampu berkolaborasi menyelesaikan proyek komputasi sederhana yang bermanfaat bagi lingkungan sekolah.',
      ],
    },
    '8_Ganjil': {
      'Bab 1: Informatika dan Pembelajarannya': [
        'Peserta didik mampu merefleksikan keterkaitan antarbidang pengetahuan informatika dan penerapannya di kelas VIII.',
        'Peserta didik mampu menyusun rencana kerja kolaboratif untuk proyek informatika.',
      ],
      'Bab 2: Berpikir Komputasional (Fungsi, Himpunan, Sistem Bilangan)': [
        'Peserta didik mampu memodelkan persoalan komputasi menggunakan konsep fungsi, himpunan, dan algoritma.',
        'Peserta didik mampu mengonversi sistem bilangan desimal, biner, dan oktal dengan tepat.',
      ],
      'Bab 3: Teknologi Informasi dan Komunikasi (Integrasi Konten Perkantoran)': [
        'Peserta didik mampu mengintegrasikan konten antaraplikasi perkantoran (pengolah kata, angka, dan presentasi).',
        'Peserta didik mampu merangkum informasi dari berbagai sumber digital ke dalam laporan terstruktur.',
      ],
      'Bab 4: Sistem Komputer (Pengalamatan Memori & Gerbang Logika)': [
        'Peserta didik mampu menjelaskan komponen pemrosesan utama (CPU, memori) dan sistem pengalamatan heksadesimal.',
        'Peserta didik mampu menganalisis cara kerja gerbang logika dasar (AND, OR, NOT) melalui tabel kebenaran.',
      ],
    },
    '8_Genap': {
      'Bab 5: Jaringan Komputer dan Internet (Jaringan Lokal & Routing)': [
        'Peserta didik mampu menjelaskan mekanisme pengiriman paket data dan konsep perutean (routing) pada jaringan komputer.',
        'Peserta didik mampu menganalisis kualitas koneksi jaringan serta keamanan komunikasi data melalui internet.',
      ],
      'Bab 6: Analisis Data (Pencarian, Visualisasi, dan Peringkasan Data)': [
        'Peserta didik mampu menggunakan fungsi pencarian referensi (VLOOKUP/HLOOKUP) dan logika (IF) pada lembar kerja.',
        'Peserta didik mampu membuat visualisasi grafik dan meringkas data menggunakan PivotTable sederhana.',
      ],
      'Bab 7: Algoritma dan Pemrograman (Scratch Lanjutan & Blockly)': [
        'Peserta didik mampu merancang program visual menggunakan variabel, percabangan (if-else), dan perulangan bersarang.',
        'Peserta didik mampu menguji dan memperbaiki kesalahan logika (debugging) pada proyek gim edukasi.',
      ],
      'Bab 8: Dampak Sosial Informatika (Media Sosial & Cyberbullying)': [
        'Peserta didik mampu menganalisis risiko perundungan siber (cyberbullying) dan penyebaran hoaks di media sosial.',
        'Peserta didik mampu merancang kampanye digital tentang etika berinternet yang aman dan bertanggung jawab.',
      ],
    },
    '9_Ganjil': {
      'Bab 1: Informatika SMP & Refleksi Pembelajaran': [
        'Peserta didik mampu mengintegrasikan pemahaman konsep informatika kelas VII–VIII untuk pemecahan masalah nyata.',
        'Peserta didik mampu mengomunikasikan artefak komputasional secara sistematis.',
      ],
      'Bab 2: Berpikir Komputasional (Struktur Data Graf & Pohon)': [
        'Peserta didik mampu merepresentasikan persoalan rute dan hierarki menggunakan struktur data graf (graph) dan pohon (tree).',
        'Peserta didik mampu mengevaluasi ekspresi logika majemuk dan algoritma pengenalan pola lanjutan.',
      ],
      'Bab 3: Teknologi Informasi dan Komunikasi (Integrasi Dokumen, Blog & Vlog)': [
        'Peserta didik mampu menganalisis fitur lanjutan aplikasi perkantoran untuk membuat dokumen profesional terintegrasi.',
        'Peserta didik mampu merancang dan memublikasikan konten kreatif edukatif dalam bentuk blog atau vlog secara etis.',
      ],
      'Bab 4: Sistem Komputer (Arsitektur & Mikrokontroler)': [
        'Peserta didik mampu menjelaskan integrasi perangkat keras, sistem operasi, dan aplikasi dalam sistem komputasi modern.',
        'Peserta didik mampu mengenal prinsip kerja perangkat mikrokontroler dan sensor sederhana.',
      ],
    },
    '9_Genap': {
      'Bab 5: Jaringan Komputer dan Internet (Keamanan Informasi)': [
        'Peserta didik mampu mengidentifikasi ancaman keamanan siber (phishing, malware, social engineering) serta cara pencegahannya.',
        'Peserta didik mampu menerapkan autentikasi kuat dan pengelolaan privasi akun digital.',
      ],
      'Bab 6: Analisis Data (Validasi & Pengolahan Data Lanjut)': [
        'Peserta didik mampu melakukan pembersihan, validasi, dan analisis dataset sederhana menggunakan aplikasi pengolah angka.',
        'Peserta didik mampu menarik kesimpulan berbasis data dan menyajikannya dalam bentuk dasbor visual sederhana.',
      ],
      'Bab 7: Algoritma dan Pemrograman (Modularisasi Program)': [
        'Peserta didik mampu memecah program besar menjadi subprogram/fungsi (modularisasi) untuk memudahkan pemeliharaan kode.',
        'Peserta didik mampu merancang aplikasi sederhana (misalnya konverter bilangan atau kuis interaktif) dengan alur logika yang efisien.',
      ],
      'Bab 8: Dampak Sosial Informatika & Praktika Lintas Bidang (IoT Sederhana)': [
        'Peserta didik mampu mengevaluasi dampak kecerdasan artifisial (AI) dan otomatisasi terhadap masyarakat serta dunia kerja.',
        'Peserta didik mampu merancang prototipe solusi berbasis informatika/IoT sederhana untuk permasalahan di sekolah.',
      ],
    },
  },
  PJOK: {
    '7_Ganjil': {
      'Unit 1: Aktivitas Permainan Invasi (Sepak Bola / Bola Basket)': [
        'Peserta didik mampu menjelaskan konsep gerak spesifik mengumpan, mengontrol, menggiring, dan menembak dalam permainan invasi.',
        'Peserta didik mampu mempraktikkan gerak spesifik permainan sepak bola atau bola basket dengan koordinasi dan sportivitas.',
      ],
      'Unit 2: Aktivitas Permainan Net (Bola Voli / Bulu Tangkis)': [
        'Peserta didik mampu menganalisis teknik dasar servis, passing bawah/atas, atau pukulan dasar bulu tangkis.',
        'Peserta didik mampu mempraktikkan variasi gerak spesifik permainan net dalam bentuk permainan sederhana.',
      ],
      'Unit 3: Aktivitas Permainan Lapangan (Kasti / Rounders)': [
        'Peserta didik mampu menjelaskan gerak spesifik melempar, menangkap, dan memukul bola dalam permainan lapangan.',
        'Peserta didik mampu mempraktikkan kerja sama tim dan sportivitas saat bermain kasti atau rounders.',
      ],
      'Unit 4: Aktivitas Bela Diri (Pencak Silat)': [
        'Peserta didik mampu menjelaskan sikap kuda-kuda, pola langkah, pukulan, tendangan, dan tangkisan dasar pencak silat.',
        'Peserta didik mampu mempraktikkan rangkaian gerak dasar bela diri pencak silat dengan disiplin dan pengendalian diri.',
      ],
    },
    '7_Genap': {
      'Unit 5: Aktivitas Atletik (Jalan Cepat, Lari, Lompat Jauh, Tolak Peluru)': [
        'Peserta didik mampu menganalisis tahapan teknik start, gerak inti, dan finis pada nomor atletik.',
        'Peserta didik mampu mempraktikkan gerak spesifik lari jarak pendek, lompat jauh, atau tolak peluru dengan aman.',
      ],
      'Unit 6: Aktivitas Senam Lantai & Gerak Berirama': [
        'Peserta didik mampu menjelaskan teknik keseimbangan, guling depan/belakang, serta langkah dasar gerak berirama.',
        'Peserta didik mampu mempraktikkan rangkaian gerak senam lantai sederhana dan senam irama sesuai ketukan musik.',
      ],
      'Unit 7: Aktivitas Kebugaran Jasmani (Terkait Kesehatan)': [
        'Peserta didik mampu menjelaskan komponen kebugaran jasmani (daya tahan, kekuatan, kelenturan, komposisi tubuh).',
        'Peserta didik mampu mempraktikkan bentuk latihan kebugaran jasmani dan mengukur denyut nadi secara mandiri.',
      ],
      'Unit 8: Pola Makan Sehat, Bergizi, Seimbang & Perkembangan Tubuh Remaja': [
        'Peserta didik mampu menganalisis hubungan asupan gizi seimbang dengan pertumbuhan dan kebugaran tubuh remaja.',
        'Peserta didik mampu merancang menu makan sehat harian serta memahami perubahan fisik dan psikis masa pubertas.',
      ],
    },
    '8_Ganjil': {
      'Unit 1: Variasi Gerak Spesifik Permainan Invasi (Sepak Bola / Bola Basket)': [
        'Peserta didik mampu menganalisis variasi teknik mengumpan, menggiring, dan menembak ke sasaran dalam permainan invasi.',
        'Peserta didik mampu menerapkan variasi gerak spesifik dalam simulasi pertandingan dengan menjunjung fair play.',
      ],
      'Unit 2: Variasi Gerak Spesifik Permainan Net (Bola Voli / Bulu Tangkis)': [
        'Peserta didik mampu menjelaskan variasi passing, servis, dan pukulan lob/smes sederhana dalam permainan net.',
        'Peserta didik mampu mempraktikkan variasi gerak spesifik permainan bola voli atau bulu tangkis secara berpasangan.',
      ],
      'Unit 3: Variasi Gerak Spesifik Permainan Lapangan (Softball / Kasti)': [
        'Peserta didik mampu menganalisis variasi lemparan, tangkapan bola melambung/mendatar, dan teknik memukul.',
        'Peserta didik mampu mempraktikkan strategi bertahan dan menyerang sederhana dalam permainan lapangan.',
      ],
      'Unit 4: Variasi Gerak Spesifik Bela Diri (Pencak Silat)': [
        'Peserta didik mampu memadukan variasi kuda-kuda, elakan, tangkisan, dan serangan dalam pencak silat.',
        'Peserta didik mampu mendemonstrasikan jurus tunggal sederhana dengan keseimbangan dan sikap hormat.',
      ],
    },
    '8_Genap': {
      'Unit 5: Variasi Gerak Spesifik Atletik (Lari Estafet, Lompat, Lempar)': [
        'Peserta didik mampu menganalisis teknik perpindahan tongkat estafet serta awalan dan tumpuan lompat jauh.',
        'Peserta didik mampu mempraktikkan variasi gerak atletik dengan koordinasi gerak yang efektif.',
      ],
      'Unit 6: Aktivitas Senam & Gerak Berirama (Rangkaian Gerak)': [
        'Peserta didik mampu merancang kombinasi gerak guling dan sikap lilin atau meroda dengan prosedur keselamatan.',
        'Peserta didik mampu menampilkan variasi langkah kaki dan ayunan lengan secara serasi dalam aktivitas gerak berirama.',
      ],
      'Unit 7: Aktivitas Kebugaran Jasmani (Latihan Sirkuit)': [
        'Peserta didik mampu mempraktikkan latihan kekuatan otot, kelincahan, dan daya tahan jantung-paru dalam format sirkuit.',
        'Peserta didik mampu menafsirkan hasil tes kebugaran jasmani pribadi untuk merencanakan perbaikan.',
      ],
      'Unit 8: Pencegahan Pergaulan Bebas dan Keselamatan di Jalan Raya': [
        'Peserta didik mampu menganalisis dampak negatif pergaulan bebas dan cara membentengi diri dengan aktivitas positif.',
        'Peserta didik mampu mengidentifikasi rambu lalu lintas dan menerapkan etika keselamatan berkendara/berjalan di jalan raya.',
      ],
    },
    '9_Ganjil': {
      'Unit 1: Variasi dan Kombinasi Permainan Invasi (Sepak Bola / Bola Basket)': [
        'Peserta didik mampu menganalisis taktik penyerangan dan pertahanan sederhana dalam permainan sepak bola atau bola basket.',
        'Peserta didik mampu menerapkan variasi dan kombinasi gerak spesifik secara efektif dalam permainan beregu.',
      ],
      'Unit 2: Variasi dan Kombinasi Permainan Net (Bola Voli / Bulu Tangkis)': [
        'Peserta didik mampu menganalisis kombinasi servis, passing, umpan, dan smes dalam permainan bola voli atau bulu tangkis.',
        'Peserta didik mampu memainkan pertandingan sederhana dengan menerapkan peraturan resmi dan sportivitas.',
      ],
      'Unit 3: Variasi dan Kombinasi Permainan Lapangan (Softball / Rounders)': [
        'Peserta didik mampu menganalisis kombinasi melempar, menangkap, memukul, dan berlari antartiang hinggap.',
        'Peserta didik mampu menerapkan kerja sama tim dalam situasi permainan lapangan yang dimodifikasi.',
      ],
      'Unit 4: Variasi dan Kombinasi Bela Diri (Pencak Silat)': [
        'Peserta didik mampu menganalisis kombinasi serangan dan pembelaan diri secara terkoordinasi.',
        'Peserta didik mampu menampilkan rangkaian jurus bela diri pencak silat dengan ketepatan gerak dan estetika.',
      ],
    },
    '9_Genap': {
      'Unit 5: Variasi dan Kombinasi Atletik (Lari, Lompat, Lempar)': [
        'Peserta didik mampu mengevaluasi efektivitas gerak kombinasi pada nomor lari, lompat jauh, atau lempar cakram/tolak peluru.',
        'Peserta didik mampu mempraktikkan perlombaan atletik sederhana dengan mematuhi aturan keselamatan.',
      ],
      'Unit 6: Rangkaian Senam Lantai & Aktivitas Gerak Berirama': [
        'Peserta didik mampu merangkai minimal tiga gerakan senam lantai secara berkesinambungan dengan aman.',
        'Peserta didik mampu menciptakan dan menampilkan koreografi senam irama kelompok secara kompak.',
      ],
      'Unit 7: Penyusunan Program Latihan Kebugaran Jasmani Mandiri': [
        'Peserta didik mampu menerapkan prinsip FITT (Frequency, Intensity, Time, Type) dalam merancang jadwal latihan kebugaran.',
        'Peserta didik mampu mempraktikkan dan mengevaluasi perkembangan kebugaran jasmani pribadi secara berkala.',
      ],
      'Unit 8: Pertolongan Pertama pada Kecelakaan (P3K) & Pencegahan Penyakit': [
        'Peserta didik mampu mengidentifikasi jenis cedera olahraga/ringan serta peralatan P3K dan fungsinya.',
        'Peserta didik mampu mendemonstrasikan tindakan P3K secara tenang dan menganalisis peran aktivitas fisik dalam mencegah penyakit.',
      ],
    },
  },
  'Seni Budaya': {
    '7_Ganjil': {
      'Seni Rupa: Menggambar Flora, Fauna, dan Alam Benda': [
        'Peserta didik mampu mengidentifikasi unsur rupa (titik, garis, bidang, gelap-terang) dan prinsip komposisi dalam menggambar bentuk.',
        'Peserta didik mampu menciptakan karya gambar flora, fauna, atau alam benda menggunakan teknik arsir atau warna.',
      ],
      'Seni Rupa: Mendesain Ragam Hias Nusantara & Tipografi': [
        'Peserta didik mampu menganalisis motif ragam hias tradisional daerah Indonesia dan prinsip tipografi dasar.',
        'Peserta didik mampu merancang pola ragam hias atau desain nama/logo kreatif secara manual maupun digital.',
      ],
      'Seni Musik: Bernyanyi Solo dan Unisono': [
        'Peserta didik mampu menerapkan teknik pernapasan diafragma, artikulasi, phrasering, dan intonasi dalam bernyanyi.',
        'Peserta didik mampu menyanyikan lagu daerah atau nasional secara unisono dengan penuh penghayatan.',
      ],
    },
    '7_Genap': {
      'Seni Musik: Bermain Alat Musik Sederhana (Ansambel)': [
        'Peserta didik mampu mengidentifikasi pengelompokan alat musik ritmis, melodis, dan harmonis.',
        'Peserta didik mampu memainkan lagu sederhana secara berkelompok dalam format ansambel campuran.',
      ],
      'Seni Tari: Sejarah, Fungsi, dan Gerak Tari Tradisional': [
        'Peserta didik mampu menjelaskan fungsi tari tradisi serta unsur ruang, waktu, dan tenaga dalam gerak tari.',
        'Peserta didik mampu mempraktikkan ragam gerak dasar tari tradisional daerah setempat sesuai iringan.',
      ],
      'Seni Teater: Dasar-Dasar Pemeranan (Olah Tubuh, Suara, Rasa)': [
        'Peserta didik mampu menerapkan latihan dasar olah tubuh, olah vokal, dan olah rasa dalam pemeranan.',
        'Peserta didik mampu memainkan adegan pendek sederhana secara ekspresif bersama kelompok.',
      ],
    },
    '8_Ganjil': {
      'Seni Rupa: Menggambar Perspektif, Skala Grid, dan Ilustrasi': [
        'Peserta didik mampu menerapkan hukum perspektif satu/dua titik hilang dan teknik skala grid dalam menggambar.',
        'Peserta didik mampu menciptakan gambar ilustrasi yang mendukung pesan cerita atau komik pendek.',
      ],
      'Seni Rupa: Membuat Poster & Ragam Hias Daerah': [
        'Peserta didik mampu menganalisis perpaduan visual, warna, dan tipografi pada karya poster yang komunikatif.',
        'Peserta didik mampu merancang poster bertema pendidikan, lingkungan, atau budaya lokal.',
      ],
      'Seni Musik: Apresiasi dan Bernyanyi Lagu Daerah serta Modern': [
        'Peserta didik mampu mengidentifikasi gaya dan keunikan lagu daerah Indonesia dibandingkan musik modern.',
        'Peserta didik mampu menyanyikan lagu daerah atau populer dengan teknik vokal dan gaya yang sesuai.',
      ],
    },
    '8_Genap': {
      'Seni Musik: Bermain Ansambel Musik Tradisional dan Modern': [
        'Peserta didik mampu membaca notasi angka/balok sederhana untuk mengiringi sebuah lagu.',
        'Peserta didik mampu menampilkan sajian ansambel musik secara harmonis dan kompak.',
      ],
      'Seni Tari: Nilai, Jenis, dan Eksplorasi Gerak Tari Tradisi': [
        'Peserta didik mampu menganalisis nilai filosofis dan pola lantai dalam tari tradisional Nusantara.',
        'Peserta didik mampu mengeksplorasi ragam gerak dan pola lantai tari tradisi secara berkelompok.',
      ],
      'Seni Teater: Pantomim dan Penulisan Naskah Lakon Sederhana': [
        'Peserta didik mampu merancang alur cerita dan konflik sederhana untuk pertunjukan pantomim atau teater.',
        'Peserta didik mampu menampilkan gerak ekspresif pantomim tanpa kata dengan imajinasi yang kuat.',
      ],
    },
    '9_Ganjil': {
      'Seni Rupa: Seni Lukis, Seni Patung, dan Seni Grafis': [
        'Peserta didik mampu membandingkan aliran, bahan, dan teknik berkarya seni lukis, patung, dan seni grafis (cetak tinggi/saring).',
        'Peserta didik mampu menciptakan satu karya seni rupa murni atau terapan dengan tema personal atau sosial.',
      ],
      'Seni Rupa: Perencanaan dan Pameran Karya Seni Rupa Sekolah': [
        'Peserta didik mampu menjelaskan tahapan perencanaan, kepanitiaan, dan penataan ruang pameran seni rupa.',
        'Peserta didik mampu memamerkan dan mempresentasikan konsep karya seni rupa yang telah dibuat.',
      ],
      'Seni Musik: Bernyanyi Vokal Grup & Aransemen Sederhana': [
        'Peserta didik mampu membedakan pembagian suara (sopran, alto, tenor, bas) dalam sajian vokal grup.',
        'Peserta didik mampu mengaransemen secara sederhana dan menampilkan lagu dalam format vokal grup.',
      ],
    },
    '9_Genap': {
      'Seni Musik: Pergelaran Musik Ansambel & Apresiasi Kritik Musik': [
        'Peserta didik mampu merancang dan menampilkan pergelaran musik sekolah secara kolaboratif.',
        'Peserta didik mampu menuliskan ulasan apresiasi terhadap pertunjukan musik berdasarkan unsur musikal.',
      ],
      'Seni Tari: Penciptaan dan Penyajian Tari Kreasi Baru': [
        'Peserta didik mampu mengeksplorasi gerak tari tradisi menjadi pola gerak tari kreasi baru yang orisinal.',
        'Peserta didik mampu menampilkan karya tari kreasi lengkap dengan pola lantai, properti, dan iringan musik.',
      ],
      'Seni Teater: Pementasan Teater Modern / Fragmen': [
        'Peserta didik mampu merancang produksi pementasan fragmen (sutradara, aktor, tata artistik, tata suara).',
        'Peserta didik mampu mementaskan drama pendek secara kolaboratif dengan penghayatan peran yang baik.',
      ],
    },
  },
  'Pendidikan Agama dan Budi Pekerti': {
    '7_Ganjil': {
      'Bab 1: Alam Semesta sebagai Tanda Kekuasaan Tuhan': [
        'Peserta didik mampu menguraikan bukti kebesaran Tuhan melalui keteraturan penciptaan alam semesta.',
        'Peserta didik mampu menunjukkan sikap syukur dan kepedulian menjaga kelestarian lingkungan sekolah.',
      ],
      'Bab 2: Meneladani Sifat-Sifat Mulia Tuhan dalam Kehidupan': [
        'Peserta didik mampu menjelaskan makna sifat-sifat mulia Tuhan dan relevansinya bagi perilaku manusia.',
        'Peserta didik mampu mempraktikkan sikap kasih sayang, adil, dan teliti dalam pergaulan sehari-hari.',
      ],
      'Bab 3: Menghadirkan Ibadah yang Khusyuk dan Disiplin': [
        'Peserta didik mampu menjelaskan tata cara serta hikmah pelaksanaan ibadah yang benar dan teratur.',
        'Peserta didik mampu mengaitkan kedisiplinan beribadah dengan pengendalian diri dari perbuatan tercela.',
      ],
      'Bab 4: Menjadi Pribadi Jujur, Amanah, dan Istiqamah': [
        'Peserta didik mampu menjelaskan makna perilaku jujur, amanah, dan istiqamah berdasarkan ajaran agama.',
        'Peserta didik mampu menganalisis hikmah perilaku terpuji dan menerapkannya dalam kehidupan di sekolah.',
      ],
    },
    '7_Genap': {
      'Bab 5: Meneladani Semangat Literasi dan Ilmu Pengetahuan dalam Sejarah': [
        'Peserta didik mampu menguraikan kontribusi tokoh-tokoh peradaban agama dalam pengembangan ilmu pengetahuan.',
        'Peserta didik mampu meneladani semangat membaca, meneliti, dan berkarya sebagai pelajar.',
      ],
      'Bab 6: Menjauhi Gibah dan Melaksanakan Tabayun (Etika Komunikasi)': [
        'Peserta didik mampu menjelaskan bahaya perilaku menggunjing (gibah) dan menyebarkan berita bohong.',
        'Peserta didik mampu mempraktikkan sikap klarifikasi (tabayun) sebelum membagikan informasi di media sosial.',
      ],
      'Bab 7: Kemudahan dalam Beribadah dan Kepedulian Sosial': [
        'Peserta didik mampu menjelaskan bentuk-bentuk kemudahan dalam beribadah pada kondisi tertentu.',
        'Peserta didik mampu menunjukkan kepedulian sosial melalui kegiatan berbagi kepada sesama yang membutuhkan.',
      ],
      'Bab 8: Moderasi Beragama dan Toleransi dalam Keberagaman': [
        'Peserta didik mampu menjelaskan prinsip sikap moderat, adil, dan menghormati perbedaan keyakinan.',
        'Peserta didik mampu merancang perilaku rukun dan toleran di lingkungan sekolah dan masyarakat.',
      ],
    },
    '8_Ganjil': {
      'Bab 1: Melestarikan Alam dan Menjaga Kehidupan sebagai Amanah Tuhan': [
        'Peserta didik mampu menganalisis ajaran agama tentang tanggung jawab manusia menjaga keseimbangan alam.',
        'Peserta didik mampu merancang aksi nyata hemat energi dan pengelolaan sampah di lingkungan sekolah.',
      ],
      'Bab 2: Meyakini Kitab-Kitab Suci dan Menjadi Generasi Toleran': [
        'Peserta didik mampu menjelaskan fungsi kitab suci sebagai pedoman hidup manusia.',
        'Peserta didik mampu menumbuhkan sikap menghargai sesama umat beragama dalam kehidupan bermasyarakat.',
      ],
      'Bab 3: Menjadi Pribadi Berintegritas dengan Sifat Amanah dan Jujur': [
        'Peserta didik mampu menganalisis pentingnya integritas (jujur dan amanah) dalam mencegah perilaku curang.',
        'Peserta didik mampu mempraktikkan sikap jujur saat ujian dan amanah saat menjalankan tugas kelompok.',
      ],
      'Bab 4: Ibadah dengan Disiplin dan Penuh Harap kepada Tuhan': [
        'Peserta didik mampu menjelaskan ketentuan dan keutamaan ibadah sosial maupun spiritual.',
        'Peserta didik mampu merefleksikan dampak ketenangan batin dari kebiasaan berdoa dan beribadah.',
      ],
    },
    '8_Genap': {
      'Bab 5: Meneladani Produktivitas Berkarya dan Semangat Keilmuan': [
        'Peserta didik mampu mengidentifikasi nilai keteladanan etos kerja dan kreativitas dari sejarah tokoh agama.',
        'Peserta didik mampu menyusun target belajar dan karya positif sebagai bentuk pengabdian pelajar.',
      ],
      'Bab 6: Inspirasi Nilai-Nilai Keteladanan Tokoh Agama dan Rasul': [
        'Peserta didik mampu menganalisis sifat keteladanan (siddiq, amanah, tabligh, fatanah) dalam kepemimpinan.',
        'Peserta didik mampu menerapkan nilai keteladanan tersebut dalam organisasi siswa atau kelas.',
      ],
      'Bab 7: Menghindari Perilaku Tercela (Narkoba, Judi, Pertengkaran)': [
        'Peserta didik mampu menganalisis bahaya penyalahgunaan zat adiktif, judi daring, dan kekerasan bagi masa depan remaja.',
        'Peserta didik mampu merancang strategi pergaulan sehat untuk menjauhi perilaku merusak diri.',
      ],
      'Bab 8: Mengembangkan Jiwa Toleransi dalam Masyarakat Majemuk': [
        'Peserta didik mampu mengevaluasi pentingnya dialog dan kerja sama sosial antarumat beragama.',
        'Peserta didik mampu menampilkan sikap empati dan saling membantu tanpa membeda-bedakan latar belakang.',
      ],
    },
    '9_Ganjil': {
      'Bab 1: Semangat Mencari Ilmu dan Pengembangan IPTEK': [
        'Peserta didik mampu menganalisis dorongan ajaran agama terhadap penguasaan ilmu pengetahuan dan teknologi.',
        'Peserta didik mampu menggunakan teknologi digital secara produktif untuk mendukung prestasi belajar.',
      ],
      'Bab 2: Meyakini Hari Akhir dan Kesadaran Bertanggung Jawab': [
        'Peserta didik mampu menjelaskan makna keimanan kepada kehidupan setelah mati dan pertanggungjawaban amal.',
        'Peserta didik mampu menunjukkan sikap mawas diri, jujur, dan berhati-hati dalam bertindak.',
      ],
      'Bab 3: Etika Pergaulan, Komunikasi Santun, dan Media Sosial': [
        'Peserta didik mampu mengidentifikasi prinsip etika pergaulan remaja yang bermartabat sesuai nilai agama.',
        'Peserta didik mampu mempraktikkan komunikasi yang santun kepada orang tua, guru, dan teman di dunia nyata maupun maya.',
      ],
      'Bab 4: Solidaritas Sosial, Kepedulian, dan Berbagi kepada Sesama': [
        'Peserta didik mampu menjelaskan konsep kepedulian sosial dan keadilan ekonomi dalam ajaran agama.',
        'Peserta didik mampu menginisiasi aksi sosial sederhana untuk membantu teman atau warga sekitar.',
      ],
    },
    '9_Genap': {
      'Bab 5: Mengapresiasi Peradaban dan Warisan Budaya Keagamaan': [
        'Peserta didik mampu menguraikan perkembangan warisan seni, arsitektur, dan tradisi keagamaan di Nusantara.',
        'Peserta didik mampu menunjukkan sikap menghargai situs sejarah dan tradisi lokal yang bernilai luhur.',
      ],
      'Bab 6: Menumbuhkan Sikap Optimis, Ikhtiar, dan Tawakal': [
        'Peserta didik mampu menjelaskan hubungan antara usaha sungguh-sungguh (ikhtiar), doa, dan berserah diri (tawakal).',
        'Peserta didik mampu mengelola rasa cemas dan membangun sikap optimis dalam menghadapi ujian dan masa depan.',
      ],
      'Bab 7: Menjadi Remaja Tangguh yang Menjauhi Penyimpangan Sosial': [
        'Peserta didik mampu menganalisis cara menjaga kehormatan diri dan kesehatan mental remaja sesuai nilai agama.',
        'Peserta didik mampu menyusun rencana pengembangan diri positif menjelang jenjang pendidikan berikutnya.',
      ],
      'Bab 8: Merawat Tradisi Lokal yang Selaras dengan Nilai-Nilai Agama': [
        'Peserta didik mampu mengidentifikasi tradisi kearifan lokal yang mengandung nilai persaudaraan dan gotong royong.',
        'Peserta didik mampu mempresentasikan harmoni antara nilai agama dan budaya lokal di daerahnya.',
      ],
    },
  },
  'Bahasa Daerah / Muatan Lokal': {
    '7_Ganjil': {
      'Bab 1: Teks Tanggapan Deskriptif (Budaya dan Wisata Daerah)': [
        'Peserta didik mampu mengidentifikasi struktur dan kosakata khas dalam teks deskriptif berbahasa daerah.',
        'Peserta didik mampu menyusun teks deskriptif singkat tentang objek wisata atau tradisi daerah setempat.',
      ],
      'Bab 2: Teks Profil Tokoh Daerah / Pahlawan Lokal': [
        'Peserta didik mampu menemukan keteladanan dan informasi penting dari teks profil tokoh daerah.',
        'Peserta didik mampu menceritakan kembali kisah inspiratif tokoh lokal menggunakan bahasa daerah yang runtut.',
      ],
      'Bab 3: Unggah-Ungguh / Tata Krama Berbahasa Daerah': [
        'Peserta didik mampu membedakan ragam tingkat tutur bahasa daerah (ragam akrab/ngoko dan ragam hormat/krama).',
        'Peserta didik mampu mempraktikkan percakapan berbahasa daerah secara santun kepada orang tua dan guru.',
      ],
    },
    '7_Genap': {
      'Bab 4: Cerita Rakyat / Legenda Daerah Setempat': [
        'Peserta didik mampu mengidentifikasi unsur intrinsik dan pesan moral dalam cerita rakyat setempat.',
        'Peserta didik mampu menceritakan kembali isi legenda daerah dengan pelafalan dan ekspresi yang tepat.',
      ],
      'Bab 5: Tembang Dolanan / Tembang Macapat Dasar': [
        'Peserta didik mampu mengidentifikasi paugeran/aturan metrum dan isi pesan dalam tembang daerah.',
        'Peserta didik mampu melagukan tembang tradisional daerah secara individu maupun berkelompok.',
      ],
      'Bab 6: Mengenal dan Menulis Aksara Daerah Dasar': [
        'Peserta didik mampu membaca kata dan kalimat sederhana yang ditulis menggunakan aksara daerah dasar.',
        'Peserta didik mampu menyalin kalimat sederhana berbahasa daerah ke dalam tulisan aksara daerah dengan tepat.',
      ],
    },
    '8_Ganjil': {
      'Bab 1: Teks Cerita Cekak (Cerkak) / Cerpen Berbahasa Daerah': [
        'Peserta didik mampu menganalisis tokoh, latar, konflik, dan amanat dalam cerita pendek berbahasa daerah.',
        'Peserta didik mampu menulis ringkasan atau tanggapan terhadap cerkak menggunakan ragam bahasa yang sesuai.',
      ],
      'Bab 2: Basa Rinengga / Gaya Bahasa Sastra Daerah': [
        'Peserta didik mampu mengidentifikasi jenis-jenis gaya bahasa daerah (peribahasa, paribasan, saloka, pepindhan).',
        'Peserta didik mampu menggunakan ungkapan bahasa indah tersebut dalam kalimat percakapan atau tulisan kreatif.',
      ],
      'Bab 3: Teks Wawancara Berbahasa Daerah': [
        'Peserta didik mampu menyusun daftar pertanyaan wawancara menggunakan tingkat tutur bahasa daerah yang santun.',
        'Peserta didik mampu mempraktikkan wawancara sederhana dengan narasumber dan menuliskan laporannya.',
      ],
    },
    '8_Genap': {
      'Bab 4: Teks Iklan dan Reklame Berbahasa Daerah': [
        'Peserta didik mampu menganalisis pesan persuasif dan pilihan kata pada iklan layanan masyarakat berbahasa daerah.',
        'Peserta didik mampu merancang poster atau iklan produk unggulan lokal menggunakan bahasa daerah yang menarik.',
      ],
      'Bab 5: Tembang Tradisional / Puisi Daerah (Geguritan)': [
        'Peserta didik mampu menafsirkan makna kias dan pesan moral dalam geguritan atau puisi daerah.',
        'Peserta didik mampu menulis dan membacakan puisi daerah dengan penghayatan, lafal, dan intonasi yang tepat.',
      ],
      'Bab 6: Membaca dan Menulis Kalimat Beraksara Daerah (Pasangan/Sandhangan)': [
        'Peserta didik mampu menerapkan tanda baca dan pasangan/sandhangan aksara daerah pada kalimat.',
        'Peserta didik mampu mengalihaksarakan kalimat pendek dari huruf Latin ke aksara daerah dan sebaliknya.',
      ],
    },
    '9_Ganjil': {
      'Bab 1: Teks Laporan Hasil Observasi Budaya Lokal': [
        'Peserta didik mampu mengidentifikasi struktur dan kebahasaan teks laporan hasil observasi berbahasa daerah.',
        'Peserta didik mampu menyusun laporan pengamatan kegiatan budaya atau lingkungan sekitar dalam bahasa daerah.',
      ],
      'Bab 2: Teks Drama Tradisional (Ludruk / Ketoprak / Wayang)': [
        'Peserta didik mampu menganalisis unsur cerita, watak tokoh, dan nilai moral dalam lakon drama tradisional.',
        'Peserta didik mampu memerankan cuplikan dialog drama tradisional daerah secara berkelompok.',
      ],
      'Bab 3: Teks Pidato (Sesorah) Acara Resmi / Adat Daerah': [
        'Peserta didik mampu mengidentifikasi struktur teks pidato berbahasa daerah (pambuka, surasa, panutup).',
        'Peserta didik mampu menyusun dan membawakan pidato singkat berbahasa daerah ragam hormat dengan percaya diri.',
      ],
    },
    '9_Genap': {
      'Bab 4: Teks Artikel Budaya dan Kearifan Lokal': [
        'Peserta didik mampu menganalisis gagasan utama dan nilai kearifan lokal dalam artikel berbahasa daerah.',
        'Peserta didik mampu menulis artikel singkat tentang pelestarian tradisi daerah di era modern.',
      ],
      'Bab 5: Tembang Macapat Lanjutan & Nilai Filosofisnya': [
        'Peserta didik mampu menganalisis nilai filosofis kehidupan yang terkandung dalam tembang tradisional lanjutan.',
        'Peserta didik mampu mencipta satu bait tembang sederhana sesuai aturan metrum dan melantunkannya.',
      ],
      'Bab 6: Penulisan Paragraf Beraksara Daerah': [
        'Peserta didik mampu membaca paragraf pendek beraksara daerah yang memuat angka atau aksara khusus.',
        'Peserta didik mampu menulis satu paragraf singkat tentang identitas daerah menggunakan aksara daerah dengan benar.',
      ],
    },
  },
  "Baca Tulis Al-Qur'an (BTA)": {
    '7_Ganjil': {
      'Bab 1: Pengenalan Huruf Hijaiyah, Harakat, dan Bentuk Sambung': [
        'Peserta didik mampu mengidentifikasi bentuk huruf hijaiyah tunggal serta perubahannya di awal, tengah, dan akhir kata.',
        'Peserta didik mampu membaca dan menyalin huruf hijaiyah berharakat fathah, kasrah, dammah, tanwin, sukun, dan tasydid dengan tepat.',
        "Peserta didik mampu merangkai huruf hijaiyah terpisah menjadi kata atau kalimat pendek Al-Qur'an secara rapi dan benar.",
      ],
      'Bab 2: Makharijul Huruf (Tempat Keluarnya Huruf Hijaiyah)': [
        'Peserta didik mampu menjelaskan lima tempat keluarnya huruf hijaiyah (Al-Jauf, Al-Halq, Al-Lisan, Asy-Syafatan, Al-Khaisyum).',
        'Peserta didik mampu membedakan pelafalan huruf-huruf yang mirip bunyinya berdasarkan makhraj yang benar.',
        "Peserta didik mampu mempraktikkan bacaan ayat-ayat pendek Al-Qur'an dengan ketepatan makharijul huruf.",
      ],
      'Bab 3: Hukum Bacaan Al-Qamariyah, Al-Syamsiyah, dan Qalqalah': [
        "Peserta didik mampu membedakan huruf dan cara membaca hukum Alif Lam Qamariyah dan Alif Lam Syamsiyah dalam Al-Qur'an.",
        'Peserta didik mampu mengidentifikasi dan mempraktikkan bacaan Qalqalah Sugra dan Qalqalah Kubra dengan pantulan suara yang tepat.',
        "Peserta didik mampu menuliskan contoh ayat Al-Qur'an yang mengandung hukum Al-Qamariyah, Al-Syamsiyah, dan Qalqalah.",
      ],
    },
    '7_Genap': {
      'Bab 4: Hukum Bacaan Nun Sukun dan Tanwin (Izhar, Idgam, Iqlab, Ikhfa)': [
        "Peserta didik mampu mengidentifikasi hukum bacaan Izhar Halqi, Idgam Bigunnah, Idgam Bilagunnah, Iqlab, dan Ikhfa Haqiqi pada ayat Al-Qur'an.",
        'Peserta didik mampu menerapkan kaidah bacaan Nun Sukun dan Tanwin saat membaca surah-surah pendek Juz 30.',
        'Peserta didik mampu menyalin ayat-ayat pilihan dan menandai hukum bacaan Nun Sukun/Tanwin secara sistematis.',
      ],
      'Bab 5: Hukum Bacaan Mim Sukun (Ikhfa Syafawi, Idgam Mimi, Izhar Syafawi) & Gunnah': [
        'Peserta didik mampu membedakan kaidah Ikhfa Syafawi, Idgam Mimi, Izhar Syafawi, serta bacaan Gunnah Musyaddadah.',
        'Peserta didik mampu mempraktikkan bacaan Mim Sukun dan Gunnah dengan dengung dan ketukan yang tepat.',
        "Peserta didik mampu menganalisis penerapan hukum Mim Sukun dalam surah-surah pendek Al-Qur'an.",
      ],
      "Bab 6: Keterampilan Menulis (Imla') dan Hafalan Surah Pendek Pilihan (An-Nas s.d. Ad-Duha)": [
        "Peserta didik mampu menulis ayat-ayat pendek Al-Qur'an secara imla' (dikte) sesuai kaidah penulisan Khat Naskhi dasar.",
        'Peserta didik mampu membaca dan menghafalkan surah pendek pilihan (An-Nas s.d. Ad-Duha) dengan tajwid yang benar.',
      ],
    },
    '8_Ganjil': {
      "Bab 1: Hukum Bacaan Mad Thabi'i (Mad Asli)": [
        "Peserta didik mampu menjelaskan pengertian, huruf, dan panjang harakat (2 harakat) pada bacaan Mad Thabi'i.",
        "Peserta didik mampu mengidentifikasi dan mempraktikkan bacaan Mad Thabi'i secara konsisten dalam tilawah Al-Qur'an.",
        "Peserta didik mampu menuliskan contoh kalimat Al-Qur'an yang mengandung hukum Mad Thabi'i dengan rapi.",
      ],
      "Bab 2: Hukum Bacaan Mad Far'i Bagian 1 (Mad Wajib Muttasil, Jaiz Munfasil, Arid Lissukun)": [
        'Peserta didik mampu membedakan syarat dan panjang harakat Mad Wajib Muttasil, Mad Jaiz Munfasil, dan Mad Arid Lissukun.',
        "Peserta didik mampu mempraktikkan bacaan cabang-cabang Mad Far'i tersebut dalam ayat Al-Qur'an secara tartil.",
        "Peserta didik mampu mengklasifikasikan contoh bacaan Mad Far'i dari petikan surah pilihan.",
      ],
      "Bab 3: Hukum Bacaan Ra' (Tafkhim, Tarqiq, dan Jawazul Wajhain)": [
        "Peserta didik mampu menganalisis syarat-syarat huruf Ra' dibaca tebal (Tafkhim), tipis (Tarqiq), atau boleh keduanya.",
        "Peserta didik mampu mempraktikkan pelafalan huruf Ra' secara tepat saat membaca Al-Qur'an.",
      ],
    },
    '8_Genap': {
      'Bab 4: Hukum Bacaan Lam Jalalah & Idgam (Mutamasilain, Mutajanisain, Mutaqaribain)': [
        'Peserta didik mampu membedakan cara membaca lafaz Allah (Lam Jalalah) secara tebal (Tafkhim) dan tipis (Tarqiq).',
        'Peserta didik mampu menjelaskan dan mempraktikkan bacaan Idgam Mutamasilain, Mutajanisain, dan Mutaqaribain secara tepat.',
      ],
      "Bab 5: Hukum Bacaan Mad Far'i Bagian 2 (Mad Iwad, Mad Layyin, Mad Badal, Mad Silah)": [
        'Peserta didik mampu mengidentifikasi ciri dan panjang harakat pada Mad Iwad, Mad Layyin, Mad Badal, serta Mad Silah Qasirah dan Tawilah.',
        "Peserta didik mampu menerapkan hukum bacaan Mad Far'i tersebut dalam membaca Al-Qur'an secara fasih.",
      ],
      "Bab 6: Kaidah Penulisan Khat Naskhi dan Hafalan Surah Pilihan (Al-Lail s.d. Al-A'la)": [
        "Peserta didik mampu menyalin ayat Al-Qur'an dengan proporsi huruf dan harakat sesuai kaidah dasar Khat Naskhi.",
        "Peserta didik mampu membaca dan menghafalkan surah pilihan Juz 30 (Al-Lail s.d. Al-A'la) sesuai kaidah tajwid.",
      ],
    },
    '9_Ganjil': {
      "Bab 1: Tanda Waqaf, Wasal, dan Teknik Ibtida' dalam Membaca Al-Qur'an": [
        "Peserta didik mampu mengidentifikasi macam-macam tanda waqaf (Lazim, Jaiz, Mu'anaqah, Laa Waqfa, dll.) beserta maknanya.",
        "Peserta didik mampu mempraktikkan cara berhenti (waqaf) dan memulai kembali bacaan (ibtida') dengan benar agar tidak merusak makna ayat.",
      ],
      'Bab 2: Hukum Bacaan Mad Lazim (Kilmi dan Harfi) & Fawatihus Suwar': [
        'Peserta didik mampu membedakan bacaan Mad Lazim Mutsaqqal/Mukhaffaf Kilmi dan Harfi serta panjang bacaannya (6 harakat).',
        'Peserta didik mampu mempraktikkan pembacaan huruf-huruf pembuka surah (Fawatihus Suwar) secara fasih dan tartil.',
      ],
      'Bab 3: Sifatul Huruf (Sifat-Sifat Huruf Hijaiyah) untuk Penyempurnaan Tilawah': [
        "Peserta didik mampu mengenal sifat-sifat huruf hijaiyah utama (Hams, Jahr, Syiddah, Rakhawah, Isti'la, Istifal, Safir).",
        'Peserta didik mampu menerapkan sifatul huruf untuk meningkatkan kefasihan dan kejelasan pelafalan saat tilawah.',
      ],
    },
    '9_Genap': {
      'Bab 4: Bacaan Gharib dan Musykilat (Saktah, Imalah, Isymam, Tashil, Naql)': [
        'Peserta didik mampu menjelaskan pengertian dan lokasi ayat-ayat Gharib (Saktah, Imalah, Isymam, Tashil, Naql, Nun Wiqayah) dalam riwayat Hafs.',
        'Peserta didik mampu mempraktikkan pelafalan bacaan Gharib dengan benar sesuai kaidah ilmu tajwid.',
      ],
      "Bab 5: Praktik Tartil, Seni Membaca Al-Qur'an, dan Kaligrafi Sederhana": [
        "Peserta didik mampu membaca ayat-ayat Al-Qur'an pilihan secara tartil dengan memperhatikan makhraj, tajwid, dan waqaf.",
        "Peserta didik mampu membuat karya tulisan indah (kaligrafi sederhana) dari ayat pendek Al-Qur'an sesuai kaidah Khat Naskhi.",
      ],
      "Bab 6: Penguatan Tahfiz Juz 30 (At-Tariq s.d. An-Naba') dan Adab Membaca Al-Qur'an": [
        'Peserta didik mampu menghafalkan surah pilihan Juz 30 (At-Tariq s.d. An-Naba\') dengan lancar dan bertajwid.',
        "Peserta didik mampu menerapkan adab-adab membaca, menulis, dan memuliakan Al-Qur'an dalam kehidupan sehari-hari.",
      ],
    },
  },
};

export interface ModulGeneratorFormInput {
  sekolah: string;
  tglBuat: string;
  namaKepsek: string;
  nipKepsek: string;
  namaGuru: string;
  nipGuru: string;
  mapel: string;
  kelasSem: string;
  materi: string;
  jmlPertemuan: number;
  jpPertemuan: string;
  targetSiswa: string;
  diferensiasi: string;
  autoAiTp: boolean;
  tpInput: string;
  metode: string;
  useSSK: boolean;
  sskTema: string;
  dplList: string[];
  bentukSoal: string;
  jmlSoal: number;
  levelC: string;
}

export interface GeneratedFullModulAjar {
  identitas: ModulGeneratorFormInput;
  informasiUmum: {
    kompetensiAwal: string;
    dimensiProfilLulusan: Array<{ dimensi: string; indikator: string }>;
    saranaPrasarana: string;
    targetPesertaDidik: string;
  };
  komponenInti: {
    tujuanPembelajaran: string[];
    kktp: string[];
    pemahamanBermakna: string;
    pertanyaanPemantik: string[];
    pertemuan: Array<{
      pertemuanKe: number;
      alokasiWaktu: string;
      pendahuluan: string;
      kegiatanInti: string;
      penutup: string;
    }>;
    refleksiPesertaDidik: string;
    refleksiPendidik: string;
  };
  lampiran: {
    lampiran1BahanBacaan: string;
    lampiran2Lkpd: {
      judul: string;
      tujuan: string;
      petunjuk: string;
      daftarSoal: Array<{
        nomor: number;
        levelKognitif: string;
        pertanyaan: string;
        kunciJawaban: string;
      }>;
    };
    lampiran3Asesmen: {
      asesmenDiagnostik: string;
      asesmenFormatifRubrik: Array<{
        aspekDpl: string;
        skor4SangatBaik: string;
        skor3Baik: string;
        skor2Cukup: string;
        skor1PerluBimbingan: string;
      }>;
      asesmenSumatifPenskoran: string;
    };
    lampiran4PengayaanRemedial: {
      pengayaan: string;
      remedial: string;
    };
    lampiran5GlosariumDaftarPustaka: {
      glosarium: Array<{ istilah: string; definisi: string }>;
      daftarPustaka: string[];
    };
  };
}

export function parseKelasSemKey(kelasSem: string): string {
  let tingkat = '7';
  if (kelasSem.includes('Kelas 8')) tingkat = '8';
  if (kelasSem.includes('Kelas 9')) tingkat = '9';
  const semester = kelasSem.includes('Genap') ? 'Genap' : 'Ganjil';
  return `${tingkat}_${semester}`;
}

export function getMateriOptionsFor(mapel: string, kelasSem: string): string[] {
  const key = parseKelasSemKey(kelasSem);
  const topikObj = KURIKULUM_DATA[mapel]?.[key] ?? {};
  return Object.keys(topikObj);
}

export function getTpOptionsFor(
  mapel: string,
  kelasSem: string,
  materiSelect: string,
  materiCustom: string,
): string[] {
  const key = parseKelasSemKey(kelasSem);
  if (materiSelect !== 'CUSTOM' && KURIKULUM_DATA[mapel]?.[key]?.[materiSelect]) {
    return KURIKULUM_DATA[mapel][key][materiSelect];
  }
  const topikManual = materiCustom.trim() || 'materi yang dipelajari';
  return [
    `Peserta didik mampu memahami dan menganalisis konsep esensial pada topik ${topikManual}.`,
    `Peserta didik mampu menerapkan pemahaman tentang ${topikManual} dalam pemecahan masalah sehari-hari.`,
    `Peserta didik mampu menyusun dan mempresentasikan hasil karya/analisis terkait ${topikManual} secara komunikatif.`,
  ];
}

export function matchMapelOptionFromSubjectName(subjectName: string): MapelOption {
  const low = subjectName.toLowerCase();
  if (low.includes('inggris')) return 'Bahasa Inggris';
  if (low.includes('ipa') || low.includes('pengetahuan alam')) return 'Ilmu Pengetahuan Alam (IPA)';
  if (low.includes('matematika') || low === 'mtk') return 'Matematika';
  if (low.includes('indonesia')) return 'Bahasa Indonesia';
  if (low.includes('ips') || low.includes('pengetahuan sosial')) return 'Ilmu Pengetahuan Sosial (IPS)';
  if (low.includes('pancasila') || low.includes('ppkn') || low.includes('pkn')) return 'Pendidikan Pancasila';
  if (low.includes('informatika') || low.includes('tik')) return 'Informatika';
  if (low.includes('pjok') || low.includes('jasmani') || low.includes('olahraga')) return 'PJOK';
  if (low.includes('seni')) return 'Seni Budaya';
  if (low.includes('agama') || low.includes('pai') || low.includes('budi pekerti')) {
    return 'Pendidikan Agama dan Budi Pekerti';
  }
  if (low.includes('daerah') || low.includes('jawa') || low.includes('mulok') || low.includes('muatan lokal')) {
    return 'Bahasa Daerah / Muatan Lokal';
  }
  if (low.includes('bta') || low.includes('qur') || low.includes('tahfiz')) {
    return "Baca Tulis Al-Qur'an (BTA)";
  }
  return 'Bahasa Inggris';
}

export function buildModulPromptFromHtmlSpec(
  input: ModulGeneratorFormInput,
  options?: { forDirectJsonApi?: boolean },
): string {
  const sekolah = input.sekolah.trim() || '[Nama SMP]';
  const tglBuat = input.tglBuat.trim() || '[Tempat, Tanggal Pengesahan]';
  const namaKepsek = input.namaKepsek.trim() || '[Nama Kepala Sekolah]';
  const nipKepsek = input.nipKepsek.trim() || '-';
  const namaGuru = input.namaGuru.trim() || '[Nama Guru Mapel]';
  const nipGuru = input.nipGuru.trim() || '-';
  const mapel = input.mapel;
  const kelasSem = input.kelasSem;
  const materi = input.materi.trim() || '[Materi Pokok]';
  const jmlPertemuan = Math.max(1, Math.min(12, Number(input.jmlPertemuan) || 2));
  const jpPertemuan = input.jpPertemuan.trim() || '2 x 40 menit';
  const targetSiswa = input.targetSiswa;
  const diferensiasi = input.diferensiasi.trim() || '32 siswa | Diferensiasi Konten, Proses, dan Produk';
  const autoAi = Boolean(input.autoAiTp);
  const tpInput = input.tpInput.trim();
  const metode = input.metode;
  const useSSK = Boolean(input.useSSK);
  const sskTema = input.sskTema;
  const bentukSoal = input.bentukSoal;
  const jmlSoal = Math.max(1, Math.min(30, Number(input.jmlSoal) || 6));
  const levelC = input.levelC;

  const tpSection =
    autoAi || !tpInput
      ? `* **Tujuan Pembelajaran (TP):** Rumuskan secara otomatis 2–3 Tujuan Pembelajaran (TP) yang spesifik, operasional, dan terukur untuk mata pelajaran **${mapel}** (${kelasSem}) pada topik **${materi}** sesuai Capaian Pembelajaran (CP) Fase D Kurikulum Merdeka terbaru.`
      : `* **Tujuan Pembelajaran (TP) (Gunakan TP pilihan guru berikut ini secara persis sebagai dasar penyusunan KKTP, kegiatan inti, dan asesmen):**\n${tpInput}`;

  const sskDataLine = useSSK
    ? `* **Integrasi Sekolah Siaga Kependudukan (SSK):** YA – Integrasikan isu kependudukan dengan fokus: **${sskTema}** secara kontekstual dan alami ke dalam Pemahaman Bermakna, Kegiatan Pembelajaran (tandai dengan label **[Integrasi SSK]**), Bahan Bacaan, dan minimal 1 soal/konteks pada LKPD.\n`
    : '';

  const sskStructureLine = useSSK
    ? `     * Sisipkan integrasi materi **Sekolah Siaga Kependudukan (SSK)** sesuai fokus (${sskTema}) secara alami dan tandai dengan label **[Integrasi SSK]**.\n`
    : '';

  const dplText =
    input.dplList.length > 0
      ? input.dplList.join(', ')
      : 'Penalaran Kritis, Kolaborasi, Komunikasi';

  const exportStepLine = options?.forDirectJsonApi
    ? `5. **PENYAJIAN DATA TERSTRUKTUR**\n   * Isikan seluruh 1–4 di atas ke dalam properti JSON yang diminta secara lengkap, jelas, dan tidak disingkat agar langsung tampil di aplikasi serta siap diekspor menjadi dokumen Word (.docx) dan PDF.`
    : `5. **EKSPOR KE FILE MICROSOFT WORD (.DOCX) DAN PDF (.PDF)**\n   * Setelah menyusun seluruh Modul Ajar di atas secara lengkap tanpa disingkat, **buatkan dan sediakan tautan unduh (download) dalam DUA format sekaligus: dokumen Microsoft Word (.docx) dan dokumen PDF (.pdf)** dengan tata letak rapi, margin standar A4, tabel yang bersih, serta blok tanda tangan sejajar siap cetak.`;

  return (
    `Bertindaklah sebagai ahli kurikulum, pengembang perangkat ajar profesional, dan pakar pedagogi Kurikulum Merdeka jenjang SMP/MTs. Buatkan Modul Ajar lengkap, operasional, dan siap cetak berdasarkan spesifikasi berikut:\n\n` +
    `### A. DATA INPUT MODUL AJAR\n` +
    `* **Satuan Pendidikan:** ${sekolah}\n` +
    `* **Kepala Sekolah & NIP:** ${namaKepsek} / NIP. ${nipKepsek}\n` +
    `* **Guru Mata Pelajaran & NIP:** ${namaGuru} / NIP. ${nipGuru}\n` +
    `* **Tempat & Tanggal Pengesahan (Khusus Tanda Tangan Bawah):** ${tglBuat}\n` +
    `* **Mata Pelajaran:** ${mapel}\n` +
    `* **Fase / Kelas / Semester:** ${kelasSem}\n` +
    `* **Materi Pokok / Topik:** ${materi}\n` +
    `* **Alokasi Waktu:** ${jmlPertemuan} Pertemuan (${jpPertemuan} per pertemuan)\n` +
    `* **Target Peserta Didik:** ${targetSiswa} (${diferensiasi})\n` +
    `${tpSection}\n` +
    `* **Model / Metode Pembelajaran:** ${metode}\n` +
    `* **Pendekatan Pembelajaran Mendalam (Deep Learning):** Terapkan prinsip **Berkesadaran (Mindful)**, **Bermakna (Meaningful)**, dan **Menggembirakan (Joyful)** secara eksplisit di dalam langkah pembelajaran.\n` +
    sskDataLine +
    `* **Dimensi Profil Lulusan (DPL) yang Dinilai:** ${dplText}\n` +
    `* **Spesifikasi LKPD & Asesmen:**\n` +
    `  * **Bentuk Soal LKPD:** ${bentukSoal}\n` +
    `  * **Distribusi Level Kognitif (Taksonomi Bloom Revisi):** ${levelC}\n` +
    `  * **Jumlah Soal LKPD:** ${jmlSoal} soal\n\n` +
    `---\n\n` +
    `### B. INSTRUKSI STRUKTUR OUTPUT MODUL AJAR\n` +
    `Susun modul ajar dengan sistematika dan ketentuan berikut:\n\n` +
    `1. **INFORMASI UMUM**\n` +
    `   * **Identitas Modul:** Satuan Pendidikan, Nama Penyusun, Mata Pelajaran, Fase/Kelas/Semester, Materi Pokok, Alokasi Waktu, Model Pembelajaran, dan Pendekatan *(jangan cantumkan tempat dan tanggal pembuatan di bagian atas ini)*.\n` +
    `   * **Kompetensi Awal:** Pengetahuan/keterampilan prasyarat sebelum mempelajari materi ini.\n` +
    `   * **Dimensi Profil Lulusan (DPL):** Jabarkan indikator perilaku spesifik yang akan diamati/dinilai dari DPL yang dipilih di atas (${dplText}).\n` +
    `   * **Sarana dan Prasarana:** Media, alat, bahan, dan sumber belajar konkret.\n` +
    `   * **Target Peserta Didik:** Uraikan karakteristik, jumlah siswa, serta strategi diferensiasi konkret (${diferensiasi}) untuk mengakomodasi siswa yang perlu bimbingan, reguler, dan pencapaian tinggi.\n\n` +
    `2. **KOMPONEN INTI**\n` +
    `   * **Tujuan Pembelajaran (TP) & Kriteria Ketercapaian Tujuan Pembelajaran (KKTP):** Tampilkan TP beserta indikator ketercapaian yang terukur sesuai Capaian Pembelajaran (CP) Fase D Kurikulum Merdeka terbaru.\n` +
    `   * **Pemahaman Bermakna:** Manfaat kontekstual materi dalam kehidupan nyata siswa SMP.\n` +
    `   * **Pertanyaan Pemantik:** 2–3 pertanyaan terbuka yang memicu rasa ingin tahu dan nalar kritis.\n` +
    `   * **Kegiatan Pembelajaran (Dirinci per Pertemuan sebanyak ${jmlPertemuan} pertemuan):**\n` +
    `     * Setiap pertemuan wajib memuat **Pendahuluan, Kegiatan Inti, dan Penutup** lengkap dengan estimasi menit.\n` +
    `     * **Kegiatan Inti WAJIB mengikuti sintak resmi dari model ${metode}** (tuliskan nama tahapan sintak secara eksplisit pada setiap fase kegiatan).\n` +
    `     * Integrasikan dan tandai label **[Mindful]**, **[Meaningful]**, dan **[Joyful]** pada aktivitas yang mencerminkan Pembelajaran Mendalam (Deep Learning).\n` +
    sskStructureLine +
    `   * **Refleksi Peserta Didik dan Pendidik:** Pertanyaan reflektif untuk mengevaluasi proses dan pemahaman belajar.\n\n` +
    `3. **LAMPIRAN LENGKAP**\n` +
    `   * **Lampiran 1: Bahan Bacaan Guru dan Peserta Didik:** Susun ringkasan materi ajar esensial untuk topik **${materi}** (${mapel} ${kelasSem}) secara lengkap, sistematis, akurat, dan komunikatif sesuai kedalaman materi Kurikulum Merdeka terbaru untuk level SMP.\n` +
    `   * **Lampiran 2: Lembar Kerja Peserta Didik (LKPD):**\n` +
    `     * Judul, Identitas Siswa, Tujuan, Petunjuk Kerja yang jelas.\n` +
    `     * Buat ${jmlSoal} butir soal/tugas dengan bentuk **${bentukSoal}** dan distribusi level kognitif **${levelC}**. Cantumkan label level kognitif (misal: [C4]) di akhir setiap butir soal.\n` +
    `     * **Kunci Jawaban / Pembahasan Singkat.**\n` +
    `   * **Lampiran 3: Instrumen Asesmen & Rubrik Penilaian:**\n` +
    `     * **Asesmen Diagnostik (Awal):** Kesiapan belajar/kognitif singkat.\n` +
    `     * **Asesmen Formatif (Proses):** Rubrik observasi sikap/kinerja sesuai Dimensi Profil Lulusan (${dplText}) dengan skala 1–4 beserta deskriptornya.\n` +
    `     * **Asesmen Sumatif (Akhir):** Pedoman penskoran LKPD dan rumus konversi nilai akhir.\n` +
    `   * **Lampiran 4: Pengayaan dan Remedial:** Aktivitas tindak lanjut konkret.\n` +
    `   * **Lampiran 5: Glosarium dan Daftar Pustaka** *(cantumkan buku teks utama Kurikulum Merdeka Kemendikbudristek yang relevan)*.\n\n` +
    `4. **BLOK PENGESAHAN / TANDA TANGAN (Di Bagian Paling Bawah Modul)**\n` +
    `   * Tampilkan blok tanda tangan sejajar kiri-kanan menggunakan format tabel dengan tata letak persis sebagai berikut:\n` +
    `     * **Sisi Kiri:** Kata "Mengetahui,", diikuti jabatan Kepala ${sekolah}, ruang kosong 3 baris untuk tanda tangan, nama **<u>${namaKepsek}</u>**, diikuti baris NIP. ${nipKepsek}.\n` +
    `     * **Sisi Kanan:** ${tglBuat} di baris pertama, diikuti jabatan "Guru Mata Pelajaran", ruang kosong 3 baris untuk tanda tangan, nama **<u>${namaGuru}</u>**, diikuti baris NIP. ${nipGuru}.\n\n` +
    `${exportStepLine}\n\n` +
    `Pastikan bahasa yang digunakan profesional, instruksional, aplikatif bagi guru di kelas, serta tidak menyingkat bagian kegiatan inti maupun soal LKPD.`
  );
}
