import Image from "next/image"
import Link from "next/link"

const TOOL_LINKS = [
  { label: "Pembuat CV", href: "/#builder" },
  { label: "Analisis Lowongan", href: "/#job-analyzer" },
  { label: "Cek Skor ATS", href: "/#ats-optimizer" },
  { label: "Pembuat Surat Lamaran", href: "/#surat-lamaran" },
  { label: "Pilihan Template CV", href: "/#templates" },
] as const

const JOB_PORTAL_LINKS = [
  { name: "LinkedIn", url: "https://www.linkedin.com/jobs/" },
  { name: "JobStreet", url: "https://id.jobstreet.com/id/jobs" },
  { name: "Glints", url: "https://glints.com/id/lowongan-kerja" },
  { name: "Indeed Indonesia", url: "https://id.indeed.com/" },
  { name: "MagangHub Kemnaker", url: "https://maganghub.kemnaker.go.id/" },
  { name: "KarierHub Kemnaker", url: "https://karierhub.kemnaker.go.id/" },
] as const

const FOOTER_PAGE_LINKS = [
  { href: "/contoh-cv-ats", label: "Contoh CV ATS" },
  { href: "/template-cv-ats", label: "Template CV ATS" },
  { href: "/cv-ats-friendly", label: "Panduan ATS" },
  { href: "/contoh-surat-lamaran", label: "Contoh Surat Lamaran" },
  { href: "/faq", label: "FAQ" },
  { href: "/tentang", label: "Tentang" },
  { href: "/privacy", label: "Kebijakan Privasi" },
  { href: "/terms", label: "Ketentuan" },
] as const

export function Footer() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="container py-12 md:py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-2">
            <Link href="/" className="inline-flex items-center gap-2 mb-4">
              <div className="relative">
                <Image
                  src="/icon.png"
                  alt="Logo LolosCV"
                  width={36}
                  height={36}
                  sizes="36px"
                  className="h-9 w-9 rounded-xl"
                />
              </div>
              <span className="text-xl font-bold text-foreground">
                Lolos<span className="text-primary">CV</span>
              </span>
            </Link>
            <p className="text-muted-foreground text-sm leading-relaxed max-w-md">
              Pembuat CV ramah ATS gratis Rp 0, tanpa daftar akun dan tanpa watermark.
              Analisis persyaratan lowongan, cek kecocokan kata kunci, dan unduh PDF siap kirim.
            </p>
          </div>

          <div>
            <p className="font-semibold mb-4 text-sm uppercase tracking-wider text-foreground">
              Fitur Utama
            </p>
            <ul className="space-y-3">
              {TOOL_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="font-semibold mb-4 text-sm uppercase tracking-wider text-foreground">
              Sumber Lowongan
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed mb-4">
              Tempel link lowongan dari platform ini ke Job Analyzer. Paling andal dari halaman lowongan aslinya.
              Kalau satu platform memblokir akses otomatis, pakai tombol Tempel Teks.
            </p>
            <ul className="space-y-3">
              {JOB_PORTAL_LINKS.map((item) => (
                <li key={item.name}>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {item.name}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-border flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            &copy; {new Date().getFullYear()} PogungSoftwareHouseTeam (PSHT). Hak cipta dilindungi.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            {FOOTER_PAGE_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  )
}
