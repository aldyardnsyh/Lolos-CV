import { renderOgImage } from "@/components/seo/og-image"

export const runtime = "edge"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "Tentang LolosCV dan Misi Pembuat CV Gratis Tanpa Batas"

export default function Image() {
  return renderOgImage({
    title: "Tentang LolosCV",
    subtitle: "Dikembangkan PogungSoftwareHouseTeam agar semua orang bisa membuat CV ramah ATS gratis Rp 0.",
    badge: "Independen · Rp 0",
  })
}
