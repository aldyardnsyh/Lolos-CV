import type { Metadata } from "next"
import type { ReactNode } from "react"
import Link from "next/link"
import { Navbar } from "@/components/layout/navbar"
import { Footer } from "@/components/layout/footer"
import { buttonVariants } from "@/components/ui/button"
import { SITE_URL } from "@/lib/site"
import { buildPageMetadata } from "@/lib/seo/pages"
import { cn } from "@/lib/utils"

export const metadata: Metadata = buildPageMetadata("/faq")

const PAGE_URL = `${SITE_URL}/faq`

interface FaqItem {
  q: string
  plainAnswer: string
  answer?: ReactNode
}

const faqs: FaqItem[] = [
  {
    q: "Apa itu CV ATS-friendly?",
    plainAnswer:
      "CV ATS-friendly adalah CV dengan struktur satu kolom, heading standar, dan kata kunci relevan yang bisa dibaca sistem Applicant Tracking System (ATS) perusahaan, sehingga tidak gugur sebelum dibaca HRD. Pelajari detailnya di panduan CV ATS-friendly kami.",
    answer: (
      <>
        CV ATS-friendly adalah CV dengan struktur satu kolom, heading standar, dan kata kunci
        relevan yang bisa dibaca sistem Applicant Tracking System (ATS) perusahaan, sehingga tidak
        gugur sebelum dibaca HRD. Pelajari detailnya di{" "}
        <Link href="/cv-ats-friendly" className="font-medium text-primary hover:underline">
          panduan CV ATS-friendly
        </Link>{" "}
        kami.
      </>
    ),
  },
  {
    q: "Apakah LolosCV benar-benar gratis?",
    plainAnswer:
      "Ya. Semua fitur utama LolosCV gratis Rp 0 tanpa batas, tanpa masa percobaan, tanpa watermark, dan tanpa kartu kredit. Kamu bisa membuat CV, mengecek kecocokan kata kunci ATS, dan mengunduh PDF sepuasnya. Jika merasa terbantu, donasi via Saweria atau QRIS sepenuhnya opsional.",
  },
  {
    q: "Apakah bisa bahasa Indonesia dan Inggris?",
    plainAnswer:
      "Bisa. LolosCV mendukung CV berbahasa Indonesia dan Inggris, termasuk label section otomatis yang disesuaikan dengan bahasa lowongan target.",
  },
  {
    q: "Bagaimana cara optimasi skor ATS?",
    plainAnswer:
      "Tempel link lowongan target (atau salin teks lowongannya), LolosCV menganalisis persyaratan lowongan lalu menyarankan kata kunci dan perbaikan struktur agar kecocokan CV meningkat. Baca juga checklist lengkapnya di panduan CV ATS-friendly.",
    answer: (
      <>
        Tempel link lowongan target (atau salin teks lowongannya), LolosCV menganalisis persyaratan
        lowongan lalu menyarankan kata kunci dan perbaikan struktur agar kecocokan CV meningkat.
        Baca juga checklist lengkapnya di{" "}
        <Link href="/cv-ats-friendly" className="font-medium text-primary hover:underline">
          panduan CV ATS-friendly
        </Link>
        .
      </>
    ),
  },
  {
    q: "Apakah CV bisa diunduh gratis sebagai PDF tanpa watermark?",
    plainAnswer:
      'Bisa. Hasil CV ATS-friendly dapat langsung diunduh ke format PDF berbasis teks tanpa watermark dan tanpa batas unduhan. Tips: pada dialog cetak browser yang muncul, pilih tujuan "Save as PDF / Simpan sebagai PDF".',
  },
  {
    q: "Apakah LolosCV bagian dari Kemnaker atau MagangHub?",
    plainAnswer:
      "Tidak. LolosCV independen dan tidak berafiliasi dengan Kemnaker maupun MagangHub. Untuk info resmi pendaftaran magang, selalu cek maganghub.kemnaker.go.id. LolosCV hanya membantu menyiapkan dokumen CV-nya.",
  },
  {
    q: "Apakah datanya aman?",
    plainAnswer:
      "CV-mu tersimpan di browser perangkatmu. Saat kamu pakai fitur AI opsional, isi CV diteruskan sekali lewat server kami ke penyedia AI pilihanmu, tidak disimpan, tidak dicatat. Rincian lengkap ada di halaman Kebijakan Privasi kami.",
    answer: (
      <>
        CV-mu tersimpan di browser perangkatmu. Saat kamu pakai fitur AI opsional, isi CV diteruskan
        sekali lewat server kami ke penyedia AI pilihanmu, tidak disimpan, tidak dicatat. Rincian
        lengkap ada di halaman{" "}
        <Link href="/privacy" className="font-medium text-primary hover:underline">
          Kebijakan Privasi
        </Link>{" "}
        kami.
      </>
    ),
  },
  {
    q: "Perlu akun?",
    plainAnswer:
      "Tidak perlu. Buka, isi, unduh. Data tersimpan otomatis di browser-mu (jangan bersihkan riwayat atau data situs di perangkat itu sebelum unduh atau simpan file proyek).",
  },
  {
    q: "Saya fresh graduate tanpa pengalaman kerja, cocok?",
    plainAnswer:
      "Cocok. Ada contoh CV khusus fresh graduate (organisasi, magang, proyek) yang bisa kamu salin, dan fitur analisis lowongan membantu menyesuaikan CV dengan persyaratan yang ditulis perusahaan.",
    answer: (
      <>
        Cocok. Ada{" "}
        <Link href="/contoh-cv-ats#fresh-graduate" className="font-medium text-primary hover:underline">
          contoh CV khusus fresh graduate
        </Link>{" "}
        (organisasi, magang, proyek) yang bisa kamu salin, dan fitur analisis lowongan membantu
        menyesuaikan CV dengan persyaratan yang ditulis perusahaan.
      </>
    ),
  },
  {
    q: "Bagaimana cara pindah CV ke perangkat lain?",
    plainAnswer:
      "Gunakan tombol simpan data ke file di builder, lalu di perangkat baru pilih muat dari file. Gratis dan tanpa akun. Datamu tidak pernah ada di server, jadi file ini adalah cara resmi memindahkannya.",
  },
  {
    q: "Apakah bisa dipakai di HP?",
    plainAnswer:
      "Ya. Builder dirancang untuk dipakai dari HP, dan tombol Cetak/Simpan PDF selalu tersedia di bagian bawah halaman. Untuk mengisi form yang panjang, laptop tetap lebih nyaman, tapi dari awal sampai unduh PDF bisa selesai di HP.",
  },
  {
    q: "Data saya hilang kalau ganti browser?",
    plainAnswer:
      "Ya. Data CV tersimpan di browser tempat kamu mengisinya, bukan di server. Kalau berpindah browser atau perangkat, simpan data ke file dulu dari browser lama, lalu muat dari file di tempat baru.",
  },
]

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Beranda", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "FAQ", item: PAGE_URL },
      ],
    },
    {
      "@type": "FAQPage",
      "@id": `${PAGE_URL}#faq`,
      url: PAGE_URL,
      inLanguage: "id-ID",
      mainEntity: faqs.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.plainAnswer,
        },
      })),
    },
  ],
}

export default function FaqPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <Navbar />
      <main id="main">
        <article className="mx-auto max-w-3xl px-4 pt-24 pb-16 md:pt-28 md:pb-20">
          <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted-foreground">
            <Link href="/" className="hover:text-foreground">
              Beranda
            </Link>
            <span className="mx-2" aria-hidden="true">
              /
            </span>
            <span className="text-foreground">FAQ</span>
          </nav>

          <span className="mb-4 inline-block rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary">
            {faqs.length} pertanyaan
          </span>
          <h1 className="mb-4 font-display text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
            Pertanyaan yang Sering Ditanyakan
          </h1>
          <p className="text-lg leading-relaxed text-muted-foreground">
            Jawaban singkat untuk hal yang paling sering ditanyakan soal LolosCV: soal harga,
            privasi, cara kerja fitur AI (termasuk mode demo tanpa kunci API), dan memindahkan CV
            antar perangkat.
          </p>

          <div className="mt-10 space-y-10">
            {faqs.map((item, index) => (
              <section key={item.q} id={`q-${index + 1}`} className="scroll-mt-24">
                <h2 className="mb-3 font-display text-xl font-bold md:text-2xl">{item.q}</h2>
                <p className="leading-relaxed text-muted-foreground">
                  {item.answer ?? item.plainAnswer}
                </p>
              </section>
            ))}
          </div>
        </article>

        <section className="border-t border-border bg-primary/5">
          <div className="mx-auto max-w-3xl px-4 py-14 text-center">
            <h2 className="mb-3 font-display text-2xl font-bold md:text-3xl">
              Coba langsung, gratis
            </h2>
            <p className="mx-auto mb-6 max-w-xl leading-relaxed text-muted-foreground">
              Masih ada yang mau ditanyakan? Cara paling cepat menjawabnya adalah mencoba sendiri.
              Buka builder, isi, unduh. Tanpa akun, tanpa kartu kredit.
            </p>
            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <Link href="/#builder" className={cn(buttonVariants({ size: "lg" }))}>
                Mulai buat CV sekarang
              </Link>
              <Link
                href="/contoh-cv-ats"
                className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
              >
                Lihat contoh CV siap salin
              </Link>
            </div>
            <p className="mt-5 text-sm text-muted-foreground">
              Lihat juga{" "}
              <Link href="/template-cv-ats" className="font-medium text-primary hover:underline">
                4 template CV ATS-friendly
              </Link>
              ,{" "}
              <Link href="/cv-ats-friendly" className="font-medium text-primary hover:underline">
                panduan ATS
              </Link>
              , atau{" "}
              <Link href="/contoh-surat-lamaran" className="font-medium text-primary hover:underline">
                contoh surat lamaran kerja
              </Link>
              .
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
