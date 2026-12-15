import { renderOgImage } from "@/components/seo/og-image"

export const runtime = "edge"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "Contoh Surat Lamaran Kerja Format Indonesia Siap Salin dari LolosCV"

export default function Image() {
  return renderOgImage({
    title: "Contoh Surat Lamaran Kerja",
    subtitle: "Struktur 6 bagian dan 2 contoh siap salin format Indonesia untuk fresh graduate dan berpengalaman.",
    badge: "Format Indonesia · Gratis",
  })
}
