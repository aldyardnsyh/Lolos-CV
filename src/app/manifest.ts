import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LolosCV - Buat CV ATS Gratis",
    short_name: "LolosCV",
    description:
      "Buat CV ATS gratis yang sesuai lowongan. Tempel link lowongan, cek kata kunci, lalu unduh PDF tanpa watermark.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f172a",
    lang: "id",
    icons: [
      {
        src: "/icon.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/apple-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  }
}
