import type { Metadata } from "next"
import { Navbar } from "@/components/layout/navbar"
import { Footer } from "@/components/layout/footer"
import { Hero } from "@/components/features/hero"
import { Features } from "@/components/features/features"
import { HowItWorks, HOW_IT_WORKS_STEPS } from "@/components/features/how-it-works"
import { SITE_URL } from "@/lib/site"
import { buildPageMetadata, DEFAULT_OG_IMAGE, getSeoPage } from "@/lib/seo/pages"
import dynamic from "next/dynamic"
import { cn } from "@/lib/utils"

export const metadata: Metadata = buildPageMetadata("/")

const LANDING = getSeoPage("/")

const homeJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#software`,
      name: "LolosCV",
      url: SITE_URL,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      isAccessibleForFree: true,
      inLanguage: ["id", "en"],
      description: LANDING.description,
      image: {
        "@type": "ImageObject",
        url: DEFAULT_OG_IMAGE.url,
        width: DEFAULT_OG_IMAGE.width,
        height: DEFAULT_OG_IMAGE.height,
      },
      screenshot: {
        "@type": "ImageObject",
        url: DEFAULT_OG_IMAGE.url,
        width: DEFAULT_OG_IMAGE.width,
        height: DEFAULT_OG_IMAGE.height,
      },
      featureList: [
        "4 template CV satu kolom ramah ATS (ATS Classic, ATS + Foto, Creative, Modern Minimal)",
        "Analisis persyaratan dari link lowongan LinkedIn, JobStreet, dan Glints",
        "Cek kecocokan kata kunci ATS beserta rekomendasi perbaikan",
        "Penyusunan draf surat lamaran kerja otomatis dari data CV",
        "Unduh PDF berbasis teks tanpa watermark dan tanpa daftar akun",
        "Dukungan CV bahasa Indonesia dan Inggris",
      ],
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "IDR",
      },
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    {
      "@type": "HowTo",
      "@id": `${SITE_URL}/#howto`,
      name: "Cara Membuat CV ATS-Friendly Gratis di LolosCV",
      description:
        "4 langkah membuat CV ramah ATS yang disesuaikan dengan lowongan target hingga unduh PDF tanpa watermark.",
      inLanguage: "id-ID",
      step: HOW_IT_WORKS_STEPS.map((step, index) => ({
        "@type": "HowToStep",
        position: index + 1,
        name: step.name,
        text: step.description,
      })),
    },
  ],
}

// Skeleton CWV: tampil selama chunk section dimuat agar layout tidak lompat
// (CLS) dan konten utama tetap prioritas render (docs/seo-plan-2026-11.md S2).
function SectionSkeleton({ height = "h-72" }: { height?: string }) {
  return (
    <div className="py-20 md:py-28" aria-hidden="true">
      <div className="container">
        <div className="max-w-3xl border-t border-border pt-4">
          <div className="h-4 w-10 animate-pulse rounded bg-muted" />
          <div className="mt-4 h-9 w-72 animate-pulse rounded-lg bg-muted" />
          <div className="mt-4 h-4 w-full max-w-xl animate-pulse rounded bg-muted" />
        </div>
        <div className={cn("mt-10 w-full animate-pulse rounded-xl border border-border bg-muted", height)} />
      </div>
    </div>
  )
}

const Templates = dynamic(() => import("@/components/features/templates").then(m => ({ default: m.Templates })), { loading: () => <SectionSkeleton height="h-56" /> })
const JobAnalyzer = dynamic(() => import("@/components/features/job-analyzer").then(m => ({ default: m.JobAnalyzer })), { loading: () => <SectionSkeleton height="h-64" /> })
const ApiSettings = dynamic(() => import("@/components/features/api-settings").then(m => ({ default: m.ApiSettings })), { loading: () => <SectionSkeleton height="h-48" /> })
const ResumeBuilder = dynamic(() => import("@/components/features/resume-builder").then(m => ({ default: m.ResumeBuilder })), { loading: () => <SectionSkeleton height="h-96" /> })
const AtsOptimizer = dynamic(() => import("@/components/features/ats-optimizer").then(m => ({ default: m.AtsOptimizer })), { loading: () => <SectionSkeleton height="h-72" /> })
const CoverLetter = dynamic(() => import("@/components/features/cover-letter").then(m => ({ default: m.CoverLetter })), { loading: () => <SectionSkeleton height="h-72" /> })
const Pricing = dynamic(() => import("@/components/features/pricing").then(m => ({ default: m.Pricing })), { loading: () => <SectionSkeleton height="h-64" /> })

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd) }}
      />
      <Navbar />
      <main id="main">
        <Hero />
        <Features />
        <HowItWorks />
        <Templates />
        <ApiSettings />
        <JobAnalyzer />
        <ResumeBuilder />
        <AtsOptimizer />
        <CoverLetter />
        <Pricing />
      </main>
      <Footer />
    </>
  )
}
