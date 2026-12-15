import Link from "next/link"
import { Search, Settings, FileText, BarChart3, ArrowDown } from "lucide-react"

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

const STEP_ICONS = [Settings, Search, FileText, BarChart3]

export function HowItWorks() {
  return (
    <section id="how-it-works" className="py-24 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[800px] bg-primary/5 rounded-full pointer-events-none" />

      <div className="container relative">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <h2 className="text-3xl md:text-4xl font-bold font-display mb-4">
            Cara Kerjanya{" "}
            <span className="text-primary">
              Sederhana
            </span>
          </h2>
          <p className="text-muted-foreground text-lg">
            4 langkah, dari lowongan sampai CV siap kirim.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 relative">
          {HOW_IT_WORKS_STEPS.map((step, index) => {
            const StepIcon = STEP_ICONS[index]
            return (
              <div key={step.name} className="relative">
                <div className="flex flex-col items-center text-center">
                  <div className="p-4 rounded-2xl bg-primary text-primary-foreground shadow-xl mb-6 relative z-10">
                    <StepIcon className="w-8 h-8" aria-hidden="true" />
                  </div>

                  {index < HOW_IT_WORKS_STEPS.length - 1 && (
                    <div className="hidden md:block absolute top-8 left-[60%] w-[calc(100%-1rem)]" aria-hidden="true">
                      <div className="border-t-2 border-dashed border-primary/30" />
                      <ArrowDown className="w-4 h-4 text-primary/30 -mt-2.5 ml-auto rotate-[-90deg]" />
                    </div>
                  )}

                  <h3 className="text-lg font-bold mb-2">
                    {index + 1}. {step.name}
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed max-w-xs">
                    {step.description}
                  </p>
                </div>
              </div>
            )
          })}
        </div>

        <div className="mt-12 text-center">
          <p className="text-sm text-muted-foreground">
            Ingin lihat struktur jadinya dulu?{" "}
            <Link
              href="/contoh-cv-ats"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Lihat contoh CV siap salin
            </Link>
          </p>
        </div>
      </div>
    </section>
  )
}
