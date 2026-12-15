"use client"

import type { MouseEvent } from "react"
import Link from "next/link"
import { ArrowRight, Play, FileText, Target, TrendingUp } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export function Hero() {
  const scrollTo = (id: string) => {
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: "smooth" })
  }

  const handleBuilderClick = (e: MouseEvent<HTMLAnchorElement>) => {
    const el = document.getElementById("builder")
    if (el) {
      e.preventDefault()
      el.scrollIntoView({ behavior: "smooth" })
      window.history.replaceState(null, "", "/#builder")
    }
  }

  return (
    <section id="hero" className="relative min-h-screen flex items-center pt-20 pb-12 overflow-hidden">
      <div className="absolute inset-0 bg-primary/5 pointer-events-none" />
      <div className="absolute top-1/4 -left-32 w-96 h-96 bg-primary/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-32 w-96 h-96 bg-primary/10 rounded-full blur-3xl pointer-events-none" />

      <div className="container relative">
        <div className="max-w-4xl mx-auto text-center">
          <div className="flex justify-center mb-6">
            <Badge variant="secondary" className="px-4 py-1.5 text-sm">
              Gratis Rp 0 · Tanpa Akun · Tanpa Watermark
            </Badge>
          </div>

          <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold font-display leading-tight mb-6">
            CV Ramah ATS,{" "}
            <span className="block text-primary">
              Siap Kirim, Gratis Rp 0
            </span>
          </h1>

          <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto mb-8 leading-relaxed">
            Tempel link lowongan dari LinkedIn, JobStreet, atau Glints, lalu susun CV yang menjawab persyaratannya.
            Pilih template satu kolom, cek kecocokan kata kunci, dan unduh PDF tanpa watermark.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-5">
            <Link
              href="/#builder"
              onClick={handleBuilderClick}
              className={cn(buttonVariants({ size: "xl" }), "w-full sm:w-auto gap-2 text-base")}
            >
              Buat CV Gratis Sekarang
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </Link>
            <Button
              size="xl"
              variant="outline"
              className="w-full sm:w-auto gap-2 text-base"
              onClick={() => {
                scrollTo("builder")
                window.dispatchEvent(new CustomEvent("demo_generate"))
              }}
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              Coba Mode Demo
            </Button>
          </div>

          <p className="text-sm text-muted-foreground mb-2">
            Tanpa daftar akun. Fitur AI opsional, atau langsung coba mode demo gratis.
          </p>
          <p className="text-sm text-muted-foreground mb-12">
            Butuh referensi isi?{" "}
            <Link
              href="/contoh-cv-ats"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Lihat contoh CV siap salin
            </Link>
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-2xl mx-auto">
            {[
              { icon: FileText, label: "CV Sesuai Lowongan", desc: "Bukan template kosong" },
              { icon: Target, label: "Analisis Otomatis", desc: "Poin penting terdeteksi" },
              { icon: TrendingUp, label: "Cek Kecocokan", desc: "Fokus pada yang diminta HRD" },
            ].map((item) => (
              <div key={item.label} className="flex items-start gap-3 p-4 rounded-2xl bg-card/50 backdrop-blur-sm border border-border/50">
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                  <item.icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="text-left">
                  <p className="font-semibold text-sm">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
