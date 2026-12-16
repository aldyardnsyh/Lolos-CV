import type { Metadata } from "next"
import Link from "next/link"
import { Navbar } from "@/components/layout/navbar"
import { Footer } from "@/components/layout/footer"
import { TemplatePreview } from "@/components/features/template-previews"
import { buttonVariants } from "@/components/ui/button"
import type { ResumeTemplate } from "@/types"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SITE_URL } from "@/lib/site"
import { buildPageMetadata, getSeoPage } from "@/lib/seo/pages"
import { cn } from "@/lib/utils"

export const metadata: Metadata = buildPageMetadata("/template-cv-ats")

const PAGE = getSeoPage("/template-cv-ats")
const PAGE_URL = `${SITE_URL}/template-cv-ats`

interface TemplateGuide {
  slug: string
  key: ResumeTemplate
  name: string
  desc: string
  kapan: string
  kelebihan: string[]
  catatan: string
}

const templates: TemplateGuide[] = [
  {
    slug: "ats-classic",
    key: "corporate",
    name: "ATS Classic",
    desc: "Satu kolom hitam putih bersih dengan gaya korporat klasik. Template default LolosCV.",
    kapan:
      "Melamar di korporat besar, BUMN, bank, atau instansi yang proses seleksinya ketat dan formal. Juga pilihan teraman kalau kamu ragu mau pilih yang mana.",
    kelebihan: [
      "Format paling aman di mata ATS karena tidak ada elemen visual yang bisa mengacaukan pembacaan teks.",
      "Nada formal dan bersih, pas dengan budaya lamaran korporat Indonesia.",
      "Urutan section bisa digeser dan section tertentu bisa disembunyikan sesuai kebutuhan lamaran.",
    ],
    catatan:
      "Kalau lowongan tidak menyebut permintaan khusus apa pun, gunakan template ini. Untuk BUMN dan bank, tetap pakai ATS Classic walau bidangmu kreatif.",
  },
  {
    slug: "ats-foto",
    key: "professional",
    name: "ATS + Foto",
    desc: "Satu kolom ramah ATS dengan slot pas foto 3x4 di pojok kiri atas.",
    kapan:
      "Banyak perusahaan dan instansi di Indonesia meminta pas foto di CV. Kalau lowongannya menyebut foto, pakai template ini tanpa mengorbankan keterbacaan mesin.",
    kelebihan: [
      "Foto berada di area terpisah, teks inti CV tetap satu kolom penuh dan rapi dibaca mesin.",
      "Tetap ramah ATS seperti ATS Classic karena struktur teksnya sama.",
      "Sekali upload foto, langsung tampil di preview dan PDF akhir.",
    ],
    catatan:
      "Gunakan foto formal berlatar polos dengan pakaian sopan. Kalau lowongan tidak minta foto, ATS Classic saja sudah cukup.",
  },
  {
    slug: "creative",
    key: "creative",
    name: "Creative",
    desc: "Blok warna, tag skill, dan tampilan berani untuk dunia kreatif.",
    kapan:
      "Industri kreatif seperti desain, konten, social media, dan agensi. Tempat yang lebih menghargai kepribadian visual daripada format klasik.",
    kelebihan: [
      "Tag skill membuat keahlian utamamu terlihat sekali lirik oleh reviewer manusia.",
      "Blok warna membantu struktur CV terbaca cepat tanpa jadi tabel yang membingungkan mesin.",
      "Info inti tetap mengalir satu kolom sehingga tidak kacau saat di-parse.",
    ],
    catatan:
      "Jangan pakai untuk korporasi besar dan BUMN yang hampir selalu memakai ATS ketat, kembali ke ATS Classic untuk mereka. Tetap kirim portofolio atau link karya terpisah bila diminta.",
  },
  {
    slug: "modern-minimal",
    key: "modern",
    name: "Modern Minimal",
    desc: "Gaya linimasa yang bersih dengan tipografi modern.",
    kapan:
      "Startup dan perusahaan teknologi yang budayanya modern tapi tetap memakai ATS atau portal pelamar untuk saringan awal.",
    kelebihan: [
      "Tampilan linimasa membuat progres karier mudah diikuti dari atas ke bawah.",
      "Terasa modern tanpa mengorbankan struktur teks satu kolom.",
      "Cocok dipadukan dengan kata kunci teknologi yang kamu angkat dari lowongan.",
    ],
    catatan:
      "Tetap satu kolom sehingga aman dibaca mesin. Tapi untuk BUMN dan institusi formal, ATS Classic tetap pilihan yang lebih pas.",
  },
]

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Beranda", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Template CV ATS", item: PAGE_URL },
      ],
    },
    {
      "@type": "CollectionPage",
      "@id": `${PAGE_URL}#webpage`,
      url: PAGE_URL,
      name: PAGE.title,
      description: PAGE.description,
      inLanguage: "id-ID",
      isPartOf: { "@id": `${SITE_URL}/#website` },
      mainEntity: { "@id": `${PAGE_URL}#list` },
    },
    {
      "@type": "ItemList",
      "@id": `${PAGE_URL}#list`,
      name: "4 Template CV ATS-Friendly Gratis LolosCV",
      numberOfItems: templates.length,
      itemListElement: templates.map((t, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: t.name,
        description: t.desc,
        url: `${PAGE_URL}#${t.slug}`,
      })),
    },
  ],
}

const quickPick = [
  { situasi: "Lamar ke BUMN, bank, atau korporat besar", pilih: "ATS Classic" },
  { situasi: "Lowongan minta pas foto 3x4", pilih: "ATS + Foto" },
  { situasi: "Agensi kreatif atau portofolio visual", pilih: "Creative" },
  { situasi: "Startup dan perusahaan teknologi", pilih: "Modern Minimal" },
]

export default function TemplateCvAtsPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <Navbar />
      <main id="main">
        <article className="mx-auto max-w-3xl px-4 pt-24 pb-16 md:pt-28 md:pb-20">
          <nav aria-label="Breadcrumb" className="mb-6 text-sm text-ink-secondary">
            <Link href="/" className="hover:text-ink">
              Beranda
            </Link>
            <span className="mx-2" aria-hidden="true">
              /
            </span>
            <span className="text-ink">Template CV ATS</span>
          </nav>

          <h1 className="mb-4 font-display text-balance text-3xl font-bold tracking-[-0.02em] sm:text-4xl md:text-5xl">
            4 Template CV ATS-Friendly
          </h1>
          <p className="text-lg leading-relaxed text-ink-secondary">
            ATS Classic, ATS + Foto, Creative, dan Modern Minimal. Semua satu kolom berbasis teks,
            dan langsung bisa dipakai di builder tanpa akun.
          </p>

          <div className="mt-8 space-y-4 leading-relaxed text-ink-secondary">
            <h2 className="font-display text-2xl font-bold text-ink md:text-3xl">
              Kenapa format satu kolom text-based menang di ATS
            </h2>
            <p>
              ATS membaca lamaranmu sebagai teks, bukan sebagai gambar. Sistem ini mencari heading,
              tanggal, dan isi CV untuk dipetakan ke kolom profil kandidat. Artinya keputusan
              template-mu bukan soal selera, tapi soal apakah teks CV-mu bisa dibaca dengan urutan
              yang benar.
            </p>
            <p>
              Template berkolom ganda, text box, ikon di info inti, dan grafis dekoratif sering
              membuat urutan teks kacau saat dibaca mesin: nama bisa tercampur dengan tanggal, skill
              terpotong, atau bagian penting tidak terbaca sama sekali. Keindahan desain tidak
              ditanyakan oleh mesin, keterbacaan yang dinilai.
            </p>
            <p>
              Keempat template LolosCV dibuat satu kolom dan berbasis teks sejak awal, jadi urutan
              bacanya selalu rapi di mata ATS. Bedanya hanya tingkat gaya: dari formal klasik sampai
              modern dengan sentuhan visual.
            </p>
          </div>

          <h2 className="mt-14 mb-2 border-t border-border pt-8 font-display text-balance text-2xl font-bold tracking-[-0.01em] md:text-3xl">
            Kenalan dengan 4 template-nya
          </h2>
          <div className="mt-6 space-y-6">
            {templates.map((t) => (
              <Card key={t.name} id={t.slug} className="scroll-mt-24">
                <CardHeader>
                  <CardTitle className="font-display text-xl">{t.name}</CardTitle>
                  <CardDescription>{t.desc}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-6 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:items-start">
                    <div className="mx-auto w-full max-w-[12rem] sm:mx-0">
                      <TemplatePreview variant={t.key} />
                    </div>
                    <div className="space-y-4">
                      <div>
                        <p className="mb-1.5 text-sm font-semibold text-ink">Kapan pakai</p>
                        <p className="text-sm leading-relaxed text-ink-secondary">{t.kapan}</p>
                      </div>
                      <div>
                        <p className="mb-1.5 text-sm font-semibold text-ink">Kelebihan</p>
                        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-secondary">
                          {t.kelebihan.map((k) => (
                            <li key={k}>{k}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="mb-1.5 text-sm font-semibold text-ink">Catatan ATS</p>
                        <p className="text-sm leading-relaxed text-ink-secondary">{t.catatan}</p>
                      </div>
                      <Link
                        href={`/?template=${t.key}#builder`}
                        className={cn(buttonVariants({ size: "sm" }), "w-full sm:w-auto")}
                      >
                        Pakai {t.name}
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <h2 className="mt-14 mb-4 border-t border-border pt-8 font-display text-balance text-2xl font-bold tracking-[-0.01em] md:text-3xl">
            Cara cepat memilih dalam 10 detik
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="py-3 pr-4 text-left font-semibold text-ink">
                    Situasimu
                  </th>
                  <th className="py-3 text-left font-semibold text-ink">Pilih template</th>
                </tr>
              </thead>
              <tbody className="text-ink-secondary">
                {quickPick.map((row) => (
                  <tr key={row.situasi} className="border-b border-border/60">
                    <td className="py-3 pr-4 leading-relaxed">{row.situasi}</td>
                    <td className="py-3 font-medium text-ink">{row.pilih}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="mt-14 mb-4 border-t border-border pt-8 font-display text-balance text-2xl font-bold tracking-[-0.01em] md:text-3xl">
            Fitur builder yang menjaga keterbacaan ATS
          </h2>
          <div className="space-y-4 leading-relaxed text-ink-secondary">
            <p>
              Pemilihan template hanya separuh cerita. Di dalam builder LolosCV ada beberapa fitur
              yang membantu CV-mu tetap rapi di mata mesin, apa pun template yang kamu pilih:
            </p>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong className="font-semibold text-ink">Urutan section bisa digeser.</strong>{" "}
                Kalau lowongan lebih mengutamakan skill daripada pendidikan, pindahkan skill ke atas
                tanpa merusak struktur heading-nya.
              </li>
              <li>
                <strong className="font-semibold text-ink">Section bisa disembunyikan.</strong>{" "}
                Fresh graduate tanpa pengalaman profesional bisa menyembunyikan bagian itu dan
                mengandalkan organisasi serta proyek.
              </li>
              <li>
                <strong className="font-semibold text-ink">Dua bahasa sekali klik.</strong>{" "}
                Seluruh CV dan label section tersedia dalam bahasa Indonesia dan Inggris, tinggal
                mengikuti bahasa lowongan.
              </li>
              <li>
                <strong className="font-semibold text-ink">Preview langsung saat mengedit.</strong>{" "}
                Perubahan terlihat seketika, jadi kamu bisa mengecek panjang CV sebelum mengunduh
                PDF tanpa watermark.
              </li>
            </ul>
            <p>
              Kombinasi template satu kolom dan kontrol ini membuat CV-mu konsisten ramah ATS dari
              struktur sampai hasil akhirnya.
            </p>
          </div>
        </article>

        <section className="border-t border-border bg-canvas">
          <div className="mx-auto max-w-3xl px-4 py-14">
            <h2 className="mb-3 font-display text-balance text-2xl font-bold tracking-[-0.01em] md:text-3xl">
              Pilih template, langsung isi CV-nya
            </h2>
            <p className="mb-6 max-w-xl leading-relaxed text-ink-secondary">
              Semua template di atas bisa dipakai gratis di builder LolosCV, tanpa akun dan tanpa
              watermark saat mengunduh PDF.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href="/#builder" className={cn(buttonVariants({ size: "lg" }))}>
                Buka Builder CV
              </Link>
              <Link
                href="/contoh-cv-ats"
                className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
              >
                Lihat contoh per profesi
              </Link>
            </div>
            <p className="mt-5 text-sm text-ink-secondary">
              Belum paham cara kerja mesin penyaring lamaran? Baca{" "}
              <Link href="/cv-ats-friendly" className="font-medium text-[#1565C0] hover:underline">
                panduan CV ATS-friendly
              </Link>
              , siapkan{" "}
              <Link href="/contoh-surat-lamaran" className="font-medium text-[#1565C0] hover:underline">
                contoh surat lamaran kerja
              </Link>
              , atau buka{" "}
              <Link href="/" className="font-medium text-[#1565C0] hover:underline">
                pembuat CV ATS LolosCV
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
