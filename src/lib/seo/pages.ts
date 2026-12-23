import type { Metadata } from "next"
import { SITE_URL } from "@/lib/site"

// Registry halaman SEO: satu sumber untuk sitemap, metadata, dan internal link.
// lastmod statis/manual (bukan new Date()) agar sitemap stabil antar build.
// Aturan copy: tanpa em dash, semua Bahasa Indonesia.
export const DEFAULT_OG_IMAGE = {
  url: `${SITE_URL}/og-image.jpg`,
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "LolosCV: Buat CV ATS gratis sesuai lowongan, tempel link lowongan, cek skor dan kata kunci, unduh PDF tanpa watermark.",
} as const
export interface SeoPageEntry {
  slug: string
  title: string
  description: string
  /** Tanggal modifikasi terakhir, format YYYY-MM-DD. */
  lastmod: string
  priority: number
  changeFrequency: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never"
}

export const SEO_PAGES: SeoPageEntry[] = [
  {
    slug: "/",
    title: "LolosCV: Buat CV ATS Gratis, Sesuai Lowongan",
    description:
      "Buat CV ATS gratis yang sesuai lowongan tanpa akun. Tempel link LinkedIn, JobStreet, atau Glints, cek kata kunci yang belum cocok, lalu unduh PDF tanpa watermark.",
    lastmod: "2026-12-16",
    priority: 1,
    changeFrequency: "weekly",
  },
  {
    slug: "/contoh-cv-ats",
    title: "Contoh CV ATS-Friendly per Profesi (Siap Salin)",
    description:
      "Empat contoh CV ATS-friendly siap salin untuk Admin, Fresh Graduate, Logistics, dan Marketing. Lengkap dengan penjelasan struktur yang terbaca mesin ATS.",
    lastmod: "2026-12-15",
    priority: 0.8,
    changeFrequency: "monthly",
  },
  {
    slug: "/template-cv-ats",
    title: "4 Template CV ATS-Friendly Gratis",
    description:
      "Bandingkan 4 template CV ATS-friendly gratis tanpa watermark: ATS Classic, ATS + Foto, Creative, dan Modern Minimal. Pilih format pas untuk lamaranmu.",
    lastmod: "2026-12-15",
    priority: 0.8,
    changeFrequency: "monthly",
  },
  {
    slug: "/cv-ats-friendly",
    title: "Panduan CV ATS-Friendly: Cara Kerja & Checklist",
    description:
      "Panduan CV ATS-friendly dalam bahasa awam: cara kerja mesin ATS, checklist 10 poin, tabel Do & Don't, serta fakta di balik estimasi skor kecocokan CV.",
    lastmod: "2026-12-15",
    priority: 0.8,
    changeFrequency: "monthly",
  },
  {
    slug: "/contoh-surat-lamaran",
    title: "Contoh Surat Lamaran Kerja Indonesia (Siap Salin)",
    description:
      "Pelajari 6 bagian struktur dan salin 2 contoh surat lamaran kerja format Indonesia untuk fresh graduate dan berpengalaman, plus draf otomatis dari CV.",
    lastmod: "2026-12-15",
    priority: 0.8,
    changeFrequency: "monthly",
  },
  {
    slug: "/faq",
    title: "FAQ: Harga, Privasi, & Cara Pakai",
    description:
      "Jawaban seputar biaya, keamanan data di browser, cara kerja AI opsional, mode demo, dan pindah CV antar perangkat.",
    lastmod: "2026-12-15",
    priority: 0.6,
    changeFrequency: "monthly",
  },
  {
    slug: "/tentang",
    title: "Tentang Kami & Misi CV Gratis Tanpa Batas",
    description:
      "Kenali PogungSoftwareHouseTeam di balik LolosCV, misi menyediakan pembuat CV ATS-friendly gratis, sumber dana donasi, dan privasi data.",
    lastmod: "2026-12-15",
    priority: 0.6,
    changeFrequency: "monthly",
  },
  {
    slug: "/privacy",
    title: "Kebijakan Privasi",
    description:
      "Kebijakan privasi LolosCV: data CV tersimpan lokal di browser tanpa akun, tanpa pelacakan, dan permintaan AI diteruskan sekali lewat tanpa disimpan.",
    lastmod: "2026-12-15",
    priority: 0.6,
    changeFrequency: "monthly",
  },
  {
    slug: "/terms",
    title: "Ketentuan Penggunaan",
    description:
      "Ketentuan penggunaan LolosCV: layanan gratis apa adanya, tanggung jawab kebenaran isi CV di pengguna, tanpa afiliasi, dan tanpa jaminan hasil.",
    lastmod: "2026-12-15",
    priority: 0.6,
    changeFrequency: "monthly",
  },
]

/** URL absolut kanonis dari slug registry (homepage tetap tanpa trailing slash). */
export function seoPageUrl(slug: string, siteUrl: string): string {
  const path = slug === "/" ? "" : slug
  return `${siteUrl}${path}`
}

/** Ambil satu entri SEO berdasarkan slug. */
export function getSeoPage(slug: string): SeoPageEntry {
  const entry = SEO_PAGES.find((page) => page.slug === slug)
  if (!entry) {
    throw new Error(`SEO page entry tidak ditemukan untuk slug: ${slug}`)
  }
  return entry
}

const ROUTES_WITH_CUSTOM_OG = new Set([
  "/contoh-cv-ats",
  "/template-cv-ats",
  "/cv-ats-friendly",
  "/contoh-surat-lamaran",
  "/faq",
  "/tentang",
])

/** Bangun Metadata lengkap per halaman dengan canonical, OG, dan Twitter mandiri. */
export function buildPageMetadata(
  slug: string,
  opts?: {
    ogType?: "website" | "article"
    publishedTime?: string
    modifiedTime?: string
  }
): Metadata {
  const page = getSeoPage(slug)
  const canonicalUrl = seoPageUrl(page.slug, SITE_URL)
  const fullTitle = page.slug === "/" ? page.title : `${page.title} | LolosCV`
  const ogType = opts?.ogType ?? "website"
  const fallbackOgImages = ROUTES_WITH_CUSTOM_OG.has(page.slug)
    ? undefined
    : [
        {
          url: DEFAULT_OG_IMAGE.url,
          width: DEFAULT_OG_IMAGE.width,
          height: DEFAULT_OG_IMAGE.height,
          type: DEFAULT_OG_IMAGE.type,
          alt: DEFAULT_OG_IMAGE.alt,
        },
      ]

  return {
    title: page.slug === "/" ? { absolute: page.title } : page.title,
    description: page.description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph:
      ogType === "article"
        ? {
            title: fullTitle,
            description: page.description,
            url: canonicalUrl,
            siteName: "LolosCV",
            locale: "id_ID",
            type: "article",
            ...(opts?.publishedTime ? { publishedTime: opts.publishedTime } : {}),
            modifiedTime: opts?.modifiedTime ?? page.lastmod,
            ...(fallbackOgImages ? { images: fallbackOgImages } : {}),
          }
        : {
            title: fullTitle,
            description: page.description,
            url: canonicalUrl,
            siteName: "LolosCV",
            locale: "id_ID",
            type: "website",
            ...(fallbackOgImages ? { images: fallbackOgImages } : {}),
          },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description: page.description,
      ...(fallbackOgImages
        ? {
            images: [
              {
                url: DEFAULT_OG_IMAGE.url,
                width: DEFAULT_OG_IMAGE.width,
                height: DEFAULT_OG_IMAGE.height,
                alt: DEFAULT_OG_IMAGE.alt,
              },
            ],
          }
        : {}),
    },
  }
}
