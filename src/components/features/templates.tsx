"use client"

import Link from "next/link"
import { Reveal } from "@/components/ui/reveal"
import { TemplatePreview } from "@/components/features/template-previews"

const templates = [
  {
    name: "ATS Classic",
    key: "corporate",
    description: "Satu kolom hitam putih dengan gaya korporat klasik. Paling aman untuk perusahaan besar dan portal lamaran.",
  },
  {
    name: "ATS + Foto",
    key: "professional",
    description: "Struktur satu kolom yang sama, dengan slot pas foto 2x3 di kiri atas untuk lowongan yang memintanya.",
  },
  {
    name: "Creative",
    key: "creative",
    description: "Blok warna dan tag keahlian untuk industri kreatif, media, dan agensi yang menilai kepribadian visual.",
  },
  {
    name: "Modern Minimal",
    key: "modern",
    description: "Pengalaman kerja bergaya linimasa dengan tipografi ringan, cocok untuk startup dan perusahaan teknologi.",
  },
] as const

export function Templates() {
  const applyTemplate = (key: string) => {
    window.dispatchEvent(new CustomEvent("use_template", { detail: { template: key } }))
  }

  return (
    <section id="templates" className="bg-white py-20 md:py-28">
      <div className="container">
        <Reveal>
          <div className="grid gap-6 border-t border-border pt-4 lg:grid-cols-12 lg:items-end lg:gap-10">
            <div className="lg:col-span-7">
              <div className="flex items-baseline gap-3">
                <span className="font-display text-sm font-semibold tabular-nums text-[#1565C0]">03</span>
                <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-balance md:text-4xl">
                  Empat template CV ATS, satu urutan baca
                </h2>
              </div>
            </div>

            <div className="lg:col-span-5">
              <p className="max-w-[46ch] text-[17px] leading-relaxed text-ink-secondary lg:ml-auto">
                Tampilan boleh beda, urutan bacanya tetap satu kolom. Klik pratinjau untuk membuka builder
                dengan template itu.
              </p>
              <p className="mt-3 text-sm lg:text-right">
                <Link
                  href="/template-cv-ats"
                  className="rounded-sm font-semibold text-[#1565C0] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  Bandingkan detail 4 template
                </Link>
              </p>
            </div>
          </div>
        </Reveal>

        <div className="mt-12 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {templates.map((template, index) => (
            <Reveal key={template.key} delay={index * 60}>
              <Link
                href={`/?template=${template.key}#builder`}
                onClick={() => applyTemplate(template.key)}
                aria-label={`Pakai template ${template.name}`}
                className="group block rounded-sm border-t border-border pt-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <div className="mx-auto w-full max-w-[15rem] sm:mx-0 sm:max-w-none">
                  <TemplatePreview variant={template.key} />
                </div>

                <div className="mt-4 flex items-baseline gap-2">
                  <span className="font-display text-xs font-semibold tabular-nums text-[#1565C0]">
                    0{index + 1}
                  </span>
                  <h3 className="font-display text-xl font-bold tracking-[-0.01em] text-ink">
                    {template.name}
                  </h3>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                  {template.description}
                </p>
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
