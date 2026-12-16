import { renderOgImage } from "@/components/seo/og-image"

export const runtime = "edge"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "Tentang LolosCV dan Misi Pembuat CV Gratis"

export default function Image() {
  return renderOgImage({
    title: "Tentang LolosCV",
    subtitle: "Dikembangkan PogungSoftwareHouseTeam agar membuat CV ramah ATS tidak perlu biaya.",
    badge: "Independen",
  })
}
