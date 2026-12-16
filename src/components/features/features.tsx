import {
  FileText, Search, BarChart3, FilePenLine, Shield, Layers, Link2, Brain,
} from "lucide-react"
import { Reveal } from "@/components/ui/reveal"

const features = [
  {
    icon: FileText,
    title: "Pembuat CV",
    description: "Pilih template, isi data, dapatkan CV yang siap dikirim. Hasilnya bukan copy-paste, tiap bagian disesuaikan dengan lowongan yang kamu pilih.",
  },
  {
    icon: Link2,
    title: "Analisis Link Lowongan",
    description: "Tempel URL lowongan dari LinkedIn, JobStreet, atau Glints. Persyaratan dan kualifikasinya terurai otomatis.",
  },
  {
    icon: Brain,
    title: "Pencocokan Poin Kunci",
    description: "CV kamu dibandingkan dengan tiap poin penting di lowongan. Tahu persis bagian mana yang kurang dan perlu diperkuat.",
  },
  {
    icon: BarChart3,
    title: "Cek Kecocokan ATS",
    description: "Estimasi skor dan rekomendasi konkret, bukan tebakan. Sarannya bisa langsung diterapkan di CV.",
  },
  {
    icon: Search,
    title: "Deteksi Kata Kunci",
    description: "Kata kunci yang dicari HRD teridentifikasi otomatis. CV kamu tetap terbaca natural, bukan sekadar tempel kata kunci.",
  },
  {
    icon: Layers,
    title: "Empat Template",
    description: "Dari yang paling formal sampai kreatif. Semuanya tetap satu kolom dan terbaca mesin ATS.",
  },
  {
    icon: FilePenLine,
    title: "Konten Teroptimasi",
    description: "Kalau mentok cari kata, deskripsi pengalaman dan ringkasan profesional bisa ditulis ulang agar lebih berdampak.",
  },
  {
    icon: Shield,
    title: "Privasi Terjaga",
    description: "API key dan data CV kamu disimpan hanya di browser. Permintaan AI diteruskan lewat server kami ke penyedia AI pilihanmu, tidak disimpan dan tidak dicatat.",
  },
]

export function Features() {
  return (
    <section id="features" className="border-y border-border bg-canvas py-20 md:py-28">
      <div className="container">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-14">
          <Reveal className="lg:col-span-4">
            <div className="border-t border-border pt-4">
              <div className="flex items-baseline gap-3">
                <span className="font-display text-sm font-semibold tabular-nums text-[#1565C0]">01</span>
                <h2 className="font-display text-3xl md:text-4xl font-bold tracking-[-0.02em] text-balance">
                  Dari link lowongan sampai PDF
                </h2>
              </div>
              <p className="mt-3 max-w-[60ch] text-[17px] leading-relaxed text-ink-secondary">
                Tempel lowongan, susun isi CV, lalu cek bagian yang belum cocok sebelum mengunduh.
              </p>
            </div>
          </Reveal>

          <div className="lg:col-span-8 grid sm:grid-cols-2 gap-x-8 gap-y-8">
            {features.map((feature, index) => (
              <Reveal key={feature.title} delay={(index % 4) * 60}>
                <div className="border-t border-border pt-4">
                  <div className="flex items-center gap-2.5">
                    <feature.icon className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
                    <h3 className="font-display text-lg font-semibold tracking-[-0.01em] text-ink">
                      {feature.title}
                    </h3>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
