"use client"

import { useState, useEffect, useCallback } from "react"
import { Check, Heart, Trophy } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { DonationCard } from "@/components/features/donation-card"
import { Reveal } from "@/components/ui/reveal"

const freeFeatures = [
  "Semua template CV (ATS Classic, ATS + Foto, Creative, Modern Minimal)",
  "Analisis lowongan tanpa kuota harian",
  "Penulisan dan optimasi konten",
  "Cek kecocokan kata kunci",
  "Unduh PDF tanpa watermark",
  "Tidak ada masa percobaan",
]

interface Donor {
  rank: number
  name: string
  amount: number
}

export function Pricing() {
  const [donors, setDonors] = useState<Donor[]>([])
  const [totalDonation, setTotalDonation] = useState(0)
  const [loadingDonors, setLoadingDonors] = useState(true)

  const loadDonors = useCallback(async () => {
    try {
      const res = await fetch("/api/donations")
      const data = await res.json()
      if (res.ok) {
        setDonors(data.donors || [])
        setTotalDonation(data.total || 0)
      }
    } catch {} finally {
      setLoadingDonors(false)
    }
  }, [])

  useEffect(() => {
    loadDonors()
  }, [loadDonors])

  return (
    <section id="pricing" className="border-y border-border bg-canvas py-20 md:py-28">
      <div className="container max-w-5xl">
        <Reveal>
          <div className="border-t border-border pt-4 max-w-3xl">
            <div className="flex items-baseline gap-3">
              <span className="font-display text-sm font-semibold tabular-nums text-[#1565C0]">09</span>
              <h2 className="font-display text-3xl md:text-4xl font-bold tracking-[-0.02em] text-balance">
                Gratis untuk Semua
              </h2>
            </div>
            <p className="mt-3 max-w-[60ch] text-[17px] leading-relaxed text-ink-secondary">
              Semua fitur utama terbuka, tanpa langganan atau masa percobaan.
            </p>
          </div>
        </Reveal>

        <div className="mt-12 grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* KIRI: Gratis + Donasi Saweria */}
          <div className="space-y-6">
            <Reveal>
              <Card className="border-primary overflow-hidden">
                <CardHeader className="pt-6">
                  <div>
                    <Badge variant="secondary" className="gap-1.5 px-2.5 py-1">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Semua Fitur Terbuka
                    </Badge>
                  </div>
                  <div className="pt-2">
                    <span className="font-display text-4xl font-bold tabular-nums tracking-[-0.02em]">Rp 0</span>
                    <span className="text-muted-foreground text-sm ml-2">selamanya, tanpa syarat</span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5 max-w-md pb-6">
                  {freeFeatures.map((feature) => (
                    <div key={feature} className="flex items-start gap-3">
                      <Check className="w-4 h-4 mt-1 text-primary shrink-0" aria-hidden="true" />
                      <span className="text-sm leading-relaxed">{feature}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </Reveal>

            <Reveal delay={60}>
              <Card>
                <CardContent className="pt-6 space-y-4">
                  <h3 className="font-display text-lg font-semibold leading-snug tracking-[-0.01em]">
                    Gratis. Bukan trial.{" "}
                    <span className="text-primary">Bukan freemium jebakan.</span>
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Banyak builder CV mengunci unduhan PDF-mu di balik trial berbayar yang auto-perpanjang. Di sini tidak ada itu.
                  </p>
                  <ul className="space-y-2.5">
                    {[
                      "Semua fitur utama terbuka: builder, 4 template, unduh PDF tanpa watermark, cek kecocokan kata kunci.",
                      "Tidak perlu kartu kredit atau akun, dan tidak ada masa percobaan.",
                      "Data CV-mu tersimpan di browser-mu sendiri. Bukan di server kami, tidak dijual, tidak dipakai iklan.",
                      "Kalau terbantu dan mau mendukung pengembangnya, traktir kopi via Saweria. Donasi sepenuhnya opsional, dan namamu tampil di leaderboard donatur.",
                    ].map((point) => (
                      <li key={point} className="flex items-start gap-3">
                        <Check className="w-4 h-4 mt-1 text-primary shrink-0" aria-hidden="true" />
                        <span className="text-sm leading-relaxed">{point}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Satu-satunya hal yang bisa berbiaya: kalau kamu mengaktifkan fitur AI dengan kunci API milikmu sendiri, dan itu dibayar langsung ke penyedia AI-nya, bukan ke kami. Belum punya kunci? Panduan kunci gratis ada di dalam, atau pakai mode demo dulu.
                  </p>
                </CardContent>
              </Card>
            </Reveal>

            <Reveal delay={120}>
              <Card>
                <CardContent className="pt-6">
                  <div className="flex items-start gap-3 mb-5">
                    <div className="p-2 rounded-lg bg-secondary text-primary shrink-0">
                      <Heart className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-sm flex items-center gap-2">
                        Dukung Pengembangan
                        <Badge variant="secondary">Opsional</Badge>
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        Kalau aplikasi ini membantumu, donasi sekecil apa pun berarti untuk biaya server dan pengembangan.
                      </p>
                    </div>
                  </div>

                  <DonationCard />
                </CardContent>
              </Card>
            </Reveal>
          </div>

          {/* KANAN: Leaderboard Top Donatur */}
          <Reveal delay={80} className="h-fit lg:sticky lg:top-24">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-secondary text-primary shrink-0">
                    <Trophy className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <CardTitle className="text-lg">Top Donatur</CardTitle>
                    <CardDescription>Terupdate otomatis dari Saweria</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {totalDonation > 0 && (
                  <div className="mb-4 p-4 rounded-xl bg-secondary border border-border text-center">
                    <p className="font-display text-2xl font-bold tabular-nums text-primary">
                      {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(totalDonation)}
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5">total donasi terkumpul</p>
                  </div>
                )}

                {loadingDonors ? (
                  <div className="space-y-2">
                    {[...Array(4)].map((_, i) => (
                      <div key={i} className="h-10 rounded-lg bg-muted animate-pulse" />
                    ))}
                  </div>
                ) : donors.length === 0 ? (
                  <div className="text-center py-8">
                    <Trophy className="w-10 h-10 text-muted-foreground mx-auto mb-2" aria-hidden="true" />
                    <p className="text-sm text-muted-foreground">Belum ada donatur.</p>
                    <p className="text-xs text-muted-foreground mt-1">Jadilah yang pertama.</p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {donors.map((d) => (
                      <li
                        key={d.rank}
                        className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                          d.rank === 1 ? "bg-secondary border-[#90CAF9]" : "bg-white border-border"
                        }`}
                      >
                        <span
                          className={`w-7 h-7 flex items-center justify-center rounded-md font-display text-sm font-bold tabular-nums shrink-0 ${
                            d.rank === 1 ? "bg-white text-primary border border-border" : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {d.rank}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm truncate ${d.rank <= 3 ? "font-display font-bold" : "font-semibold"}`}>
                            {d.name}
                          </p>
                        </div>
                        {d.amount > 0 && (
                          <span className="text-xs font-semibold tabular-nums text-primary shrink-0">
                            {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(d.amount)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                <p className="mt-4 text-xs text-muted-foreground text-center">
                  Berapa pun nilainya, sangat berharga. Terima kasih sudah ikut membangun LolosCV.
                </p>
              </CardContent>
            </Card>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
