import type { Metadata, Viewport } from "next"
import { Archivo, Source_Sans_3 } from "next/font/google"
import { SITE_URL } from "@/lib/site"
import { DEFAULT_OG_IMAGE, getSeoPage } from "@/lib/seo/pages"
import "./globals.css"

const LANDING = getSeoPage("/")

const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
})

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source-sans",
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
      image: {
        "@type": "ImageObject",
        url: DEFAULT_OG_IMAGE.url,
        width: DEFAULT_OG_IMAGE.width,
        height: DEFAULT_OG_IMAGE.height,
      },
      description:
        "Pembuat CV ATS-friendly dari PogungSoftwareHouseTeam. Susun CV, cek kecocokan kata kunci, dan unduh PDF tanpa watermark.",
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: "LolosCV",
      alternateName: "LolosCV ATS",
      url: SITE_URL,
      inLanguage: "id-ID",
      image: {
        "@type": "ImageObject",
        url: DEFAULT_OG_IMAGE.url,
        width: DEFAULT_OG_IMAGE.width,
        height: DEFAULT_OG_IMAGE.height,
      },
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ],
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
  themeColor: "#FFFFFF",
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
      <head />
      <body className={`${archivo.variable} ${sourceSans.variable} min-h-screen`}>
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
