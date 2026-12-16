"use client"

import type { MouseEvent } from "react"
import Link from "next/link"
import { ArrowRight, Play } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { TemplateFan } from "@/components/features/template-fan"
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
    <section id="hero" className="overflow-hidden bg-white pt-28 pb-20 md:pt-32 md:pb-24">
      <div className="container">
        <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-7">
            <h1 className="hero-in hero-in-1 font-display text-[clamp(2.5rem,4.8vw,3.75rem)] font-extrabold leading-[1.04] tracking-[-0.035em] text-balance">
              Buat CV ATS Gratis,{" "}
              <span className="block text-primary">Sesuai Lowongan.</span>
            </h1>

            <p className="hero-in hero-in-2 mt-6 max-w-[54ch] text-lg leading-relaxed text-ink-secondary">
              Tempel link lowongan dari LinkedIn, JobStreet, atau Glints. LolosCV membaca persyaratannya,
              menandai kata kunci yang belum ada, lalu menyusun CV satu kolom yang terbaca mesin ATS.
            </p>

            <div className="hero-in hero-in-3 mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/#builder"
                onClick={handleBuilderClick}
                className={cn(buttonVariants({ size: "xl" }), "w-full gap-2 text-base sm:w-auto")}
              >
                Buat CV ATS Gratis
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
              <Button
                size="xl"
                variant="outline"
                className="w-full gap-2 text-base sm:w-auto"
                onClick={() => {
                  scrollTo("builder")
                  window.dispatchEvent(new CustomEvent("demo_generate"))
                }}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Coba Mode Demo
              </Button>
            </div>

            <p className="hero-in hero-in-4 mt-6 max-w-[52ch] text-sm text-muted-foreground">
              Tanpa daftar akun. AI opsional.{" "}
              <Link
                href="/contoh-cv-ats"
                className="rounded-sm font-semibold text-[#1565C0] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                Lihat contoh CV siap salin
              </Link>
            </p>
          </div>

          <div className="hero-in hero-in-4 lg:col-span-5">
            <TemplateFan />
          </div>
        </div>
      </div>
    </section>
  )
}
