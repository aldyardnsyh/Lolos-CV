import { renderOgImage } from "@/components/seo/og-image"

export const runtime = "edge"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "4 Template CV ATS-Friendly Gratis Tanpa Watermark dari LolosCV"

export default function Image() {
  return renderOgImage({
    title: "4 Template CV ATS-Friendly",
    subtitle: "ATS Classic, ATS + Foto, Creative, dan Modern Minimal. Satu kolom bebas watermark.",
    badge: "Gratis Tanpa Watermark",
  })
}
