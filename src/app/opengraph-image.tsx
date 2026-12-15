import { renderOgImage } from "@/components/seo/og-image"

export const runtime = "edge"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "LolosCV - Pembuat CV ATS-Friendly Gratis, Tanpa Akun dan Watermark"

export default function Image() {
  return renderOgImage({
    title: "LolosCV",
    subtitle: "Buat CV ATS-friendly gratis Rp 0, tanpa daftar akun, dan unduh PDF tanpa watermark.",
    badge: "Gratis Rp 0",
  })
}
