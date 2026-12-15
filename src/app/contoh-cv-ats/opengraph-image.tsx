import { renderOgImage } from "@/components/seo/og-image"

export const runtime = "edge"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "Contoh CV ATS-Friendly per Profesi Siap Salin dari LolosCV"

export default function Image() {
  return renderOgImage({
    title: "Contoh CV ATS-Friendly",
    subtitle: "Admin, Fresh Graduate, Logistics, dan Marketing. Siap salin beserta penjelasan struktur.",
    badge: "4 Profesi · Siap Salin",
  })
}
