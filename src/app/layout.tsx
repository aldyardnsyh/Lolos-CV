import type { Metadata, Viewport } from "next"
import { Plus_Jakarta_Sans, Poppins } from "next/font/google"
import { SITE_URL } from "@/lib/site"
import { getSeoPage } from "@/lib/seo/pages"
import "./globals.css"

const LANDING = getSeoPage("/")

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
})

// Poppins hanya dipakai di class font-display (heading) dengan weight 600
// (font-semibold, termasuk default CardTitle) dan 700 (font-bold). Weight lain
// dihapus agar tidak membebani load font (CWV, docs/seo-plan-2026-11.md S2).
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-poppins",
  display: "swap",
})

// Structured data global: hanya entitas Organization dan WebSite.
// Schema spesifik halaman (SoftwareApplication, FAQPage, Article, dll.)
// dipasang di masing-masing halaman agar akurat dan tidak duplikat.
const siteGraphJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "LolosCV",
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/icon.png`,
        width: 192,
        height: 192,
      },
      description:
        "Pembuat CV ATS-friendly gratis Rp 0 dari PogungSoftwareHouseTeam, tanpa daftar akun dan unduh PDF tanpa watermark.",
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: "LolosCV",
      alternateName: "LolosCV ATS",
      url: SITE_URL,
      inLanguage: "id-ID",
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ],
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1120" },
  ],
}

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: LANDING.title,
    template: "%s | LolosCV",
  },
  description: LANDING.description,
  applicationName: "LolosCV",
  category: "Business",
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  authors: [{ name: "PogungSoftwareHouseTeam (PSHT)" }],
  creator: "PogungSoftwareHouseTeam (PSHT)",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  verification: {
    google: "Ai-p-D3AGFVyuCGUzkaR4lWV0eHq0a3bjJEgnlJIG5Y",
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="id" className="scroll-smooth" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}`,
          }}
        />
      </head>
      <body className={`${jakarta.variable} ${poppins.variable} min-h-screen`}>
        <a href="#main" className="skip-link">Langsung ke konten utama</a>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteGraphJsonLd) }}
        />
        {children}
      </body>
    </html>
  )
}
