import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LolosCV - Pembuat CV ATS-Friendly Gratis",
    short_name: "LolosCV",
    description:
      "Buat CV ATS-friendly gratis Rp 0 tanpa akun dan unduh PDF tanpa watermark.",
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
