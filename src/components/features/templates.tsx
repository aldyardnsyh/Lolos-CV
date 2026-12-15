"use client"

import Link from "next/link"
import { Check, FileText, Palette, Layout, Type } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

const templates = [
  {
    name: "ATS Classic",
    key: "corporate",
    description: "Satu kolom, bersih, dan mudah dibaca mesin ATS. Paling aman untuk melamar ke perusahaan besar.",
    color: "bg-blue-600",
    borderColor: "border-blue-500/30",
    accent: "bg-blue-50 dark:bg-blue-950/30",
    features: ["Ramah ATS", "Satu Kolom", "Teks Bersih"],
  },
  {
    name: "ATS + Foto",
    key: "professional",
    description: "Tata letak satu kolom yang tetap ramah ATS, dilengkapi slot pas foto di pojok kiri atas.",
    color: "bg-slate-700",
    borderColor: "border-slate-500/30",
    accent: "bg-slate-50 dark:bg-slate-950/30",
    features: ["Ramah ATS", "Slot Pas Foto", "Formal"],
  },
  {
    name: "Creative",
    key: "creative",
    description: "Blok warna tegas dan tag keahlian yang menonjol untuk industri kreatif seperti desain dan media.",
    color: "bg-purple-600",
    borderColor: "border-purple-500/30",
    accent: "bg-purple-50 dark:bg-purple-950/30",
    features: ["Blok Warna", "Tag Keahlian", "Tegas"],
  },
  {
    name: "Modern Minimal",
    key: "modern",
    description: "Pengalaman kerja bergaya linimasa dengan tipografi bersih. Cocok untuk startup dan perusahaan teknologi.",
    color: "bg-emerald-600",
    borderColor: "border-emerald-500/30",
    accent: "bg-emerald-50 dark:bg-emerald-950/30",
    features: ["Linimasa", "Tipografi Rapi", "Minimalis"],
  },
]

export function Templates() {
  const scrollTo = (id: string) => {
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: "smooth" })
  }

  return (
    <section id="templates" className="py-24">
      <div className="container">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-3xl md:text-4xl font-bold font-display mb-4">
            Pilih{" "}
            <span className="text-primary">
              Template
            </span>{" "}
            Favoritmu
          </h2>
          <p className="text-muted-foreground text-lg">
            Semua template terbaca ATS, tinggal pilih yang paling pas dengan profilmu.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {templates.map((template) => (
            <Card
              key={template.name}
              className={`group relative overflow-hidden cursor-default ${template.accent} ${template.borderColor} hover:shadow-xl transition-all duration-300`}
            >
              <div className={`h-3 w-full ${template.color}`} />

              <CardHeader>
                <div className="flex items-center gap-3 mb-2">
                  <div className={`p-2.5 rounded-xl ${template.color} text-white shadow-lg`}>
                    <Palette className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-xl">{template.name}</CardTitle>
                </div>
                <CardDescription className="text-sm leading-relaxed">
                  {template.description}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {template.features.map((feat) => (
                    <Badge key={feat} variant="secondary" className="gap-1">
                      <Check className="w-3 h-3" aria-hidden="true" />
                      {feat}
                    </Badge>
                  ))}
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <div className="flex -space-x-2" aria-hidden="true">
                    {[Layout, FileText, Type].map((Icon, i) => (
                      <div
                        key={i}
                        className={`p-1.5 rounded-lg ${template.color} text-white shadow-md`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                    ))}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Urutan bagian bisa diatur
                  </span>
                </div>

                <Button
                  variant="outline"
                  className="w-full mt-2"
                  onClick={() => {
                    // Terapkan template ke builder lewat event, lalu scroll.
                    window.dispatchEvent(new CustomEvent("use_template", { detail: { template: template.key } }))
                    scrollTo("builder")
                  }}
                >
                  Gunakan Template
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="mt-10 text-center">
          <p className="text-sm text-muted-foreground">
            Masih bingung memilih format yang paling cocok?{" "}
            <Link
              href="/template-cv-ats"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Bandingkan detail 4 template
            </Link>
          </p>
        </div>
      </div>
    </section>
  )
}
