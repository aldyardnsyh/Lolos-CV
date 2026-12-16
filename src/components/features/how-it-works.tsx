import Link from "next/link"
import { Reveal } from "@/components/ui/reveal"

export const HOW_IT_WORKS_STEPS = [
  {
    name: "Siapkan CV atau aktifkan AI opsional",
    description:
      "Mulai langsung pakai mode demo atau isi manual tanpa daftar akun. Hubungkan kunci API AI milikmu jika ingin bantuan analisis dan penulisan otomatis.",
  },
  {
    name: "Analisis lowongan target",
    description:
      "Tempel link lowongan dari LinkedIn, JobStreet, atau Glints, atau salin teks lowongannya agar persyaratan utama terurai otomatis.",
  },
  {
    name: "Susun dan rapikan isi CV",
    description:
      "Pilih salah satu dari 4 template satu kolom ramah ATS, lalu isi data diri, pengalaman, pendidikan, dan keahlian sesuai posisi yang dilamar.",
  },
  {
    name: "Cek kecocokan ATS dan unduh PDF",
    description:
      "Tinjau kecocokan kata kunci terhadap lowongan, lengkapi bagian yang kurang, lalu unduh CV dalam format PDF tanpa watermark.",
  },
] as const

export function HowItWorks() {
  return (
    <section id="how-it-works" className="bg-white py-20 md:py-28">
      <div className="container">
        <Reveal>
          <div className="border-t border-border pt-4 max-w-3xl">
            <div className="flex items-baseline gap-3">
              <span className="font-display text-sm font-semibold tabular-nums text-[#1565C0]">02</span>
              <h2 className="font-display text-3xl md:text-4xl font-bold tracking-[-0.02em] text-balance">
                Cara Kerjanya Sederhana
              </h2>
            </div>
            <p className="mt-3 max-w-[60ch] text-[17px] leading-relaxed text-ink-secondary">
              4 langkah, dari lowongan sampai CV siap kirim.
            </p>
          </div>
        </Reveal>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-4 gap-8 md:gap-6">
          {HOW_IT_WORKS_STEPS.map((step, index) => (
            <Reveal key={step.name} delay={index * 60}>
              <div className="border-t border-border pt-5">
                <p className="font-display text-3xl font-bold tabular-nums tracking-[-0.02em] text-primary">
                  {String(index + 1).padStart(2, "0")}
                </p>
                <h3 className="mt-4 font-display text-lg font-semibold leading-snug tracking-[-0.01em] text-ink">
                  {step.name}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {step.description}
                </p>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-12" delay={120}>
          <p className="border-t border-border pt-6 text-sm text-muted-foreground">
            Ingin lihat struktur jadinya dulu?{" "}
            <Link
              href="/contoh-cv-ats"
              className="font-semibold text-[#1565C0] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm"
            >
              Lihat contoh CV siap salin
            </Link>
          </p>
        </Reveal>
      </div>
    </section>
  )
}
