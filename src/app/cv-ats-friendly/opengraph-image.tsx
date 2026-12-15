import { renderOgImage } from "@/components/seo/og-image"

export const runtime = "edge"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "Panduan CV ATS-Friendly: Cara Kerja, Checklist, dan Do & Don't"

export default function Image() {
  return renderOgImage({
    title: "Panduan CV ATS-Friendly",
    subtitle: "Cara kerja mesin ATS, checklist 10 poin, tabel Do & Don't, dan fakta skor CV.",
    badge: "Panduan Bahasa Awam",
  })
}
