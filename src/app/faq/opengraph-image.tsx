import { renderOgImage } from "@/components/seo/og-image"

export const runtime = "edge"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "FAQ LolosCV: Harga, Privasi, AI Opsional, dan Cara Pakai"

export default function Image() {
  return renderOgImage({
    title: "FAQ LolosCV",
    subtitle: "Jawaban soal biaya Rp 0, keamanan data di browser, mode demo, dan pindah perangkat.",
    badge: "12 Pertanyaan Umum",
  })
}
