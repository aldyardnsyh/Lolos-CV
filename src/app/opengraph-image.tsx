import { renderOgImage } from "@/components/seo/og-image"

export const runtime = "edge"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "LolosCV, pembuat CV ATS-friendly gratis"

export default function Image() {
  return renderOgImage({
    title: "LolosCV",
    subtitle: "Buat CV ATS-friendly tanpa daftar akun, lalu unduh PDF tanpa watermark.",
    badge: "Gratis",
  })
}
