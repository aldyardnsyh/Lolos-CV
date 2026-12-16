"use client"

import { useState, useEffect } from "react"
import {
  Link2, Loader2, Building2, MapPin, Briefcase, ListChecks, Star, AlertCircle,
  Copy, CheckCircle2, ClipboardPaste, FilePlus2, AlertTriangle, X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { analyzeJobPosting, analyzeJobText, extractKeyPoints, generateSampleResume, getApiConfig, safeLocalGet, safeLocalSet } from "@/lib/api"
import { buildMockSampleResume } from "@/lib/sample-mock"
import { useSampleGenerating } from "@/lib/sample-generation"
import type { JobPosting } from "@/types"

const sourceNames: Record<string, string> = {
  linkedin: "LinkedIn",
  jobstreet: "JobStreet",
  glints: "Glints",
  company: "Company Website",
  other: "Other",
}

function isValidUrl(str: string): boolean {
  try {
    new URL(str)
    return true
  } catch {
    return false
  }
}

// Pagar data-loss: cek apakah localStorage sudah berisi CV (bukan resume kosong).
function storedResumeHasContent(): boolean {
  try {
    const raw = safeLocalGet("resume_data")
    if (!raw) return false
    const parsed = JSON.parse(raw)
    return !!(
      parsed?.personalInfo?.fullName ||
      parsed?.summary ||
      (Array.isArray(parsed?.experiences) && parsed.experiences.length > 0) ||
      (Array.isArray(parsed?.organizations) && parsed.organizations.length > 0) ||
      (Array.isArray(parsed?.education) && parsed.education.length > 0) ||
      (Array.isArray(parsed?.research) && parsed.research.length > 0) ||
      (Array.isArray(parsed?.skills) && parsed.skills.length > 0) ||
      (Array.isArray(parsed?.skillGroups) && parsed.skillGroups.length > 0) ||
      (Array.isArray(parsed?.projects) && parsed.projects.length > 0) ||
      (Array.isArray(parsed?.certifications) && parsed.certifications.length > 0)
    )
  } catch {
    return false
  }
}

// Semua varian pesan "API belum dikonfigurasi" (konstanta api.ts maupun pesan
// lokal di komponen ini) diawali kalimat yang sama — dipakai untuk menawarkan
// mode demo di kartu error.
const API_NOT_CONFIGURED_PREFIX = "API belum dikonfigurasi"

function asStrList(v: unknown): string[] {
  return Array.isArray(v)
    ? v.map((x) => String(x ?? "").trim()).filter(Boolean)
    : []
}

// Lowongan tersimpan (ditulis saat analisis sukses) untuk jalur mode demo
// bila kartu hasil belum ada di state.
function readStoredJob(): JobPosting | null {
  try {
    const raw = safeLocalGet("job_analysis")
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? (parsed as JobPosting) : null
  } catch {
    return null
  }
}

export function JobAnalyzer() {
  const [url, setUrl] = useState("")
  const [pasteText, setPasteText] = useState("")
  const [inputMode, setInputMode] = useState<"url" | "paste">("url")
  const [analyzing, setAnalyzing] = useState(false)
  const [result, setResult] = useState<JobPosting | null>(null)
  const [rawText, setRawText] = useState<string>("")
  const [showRawText, setShowRawText] = useState(false)
  const [keyPoints, setKeyPoints] = useState<{ critical: string[]; important: string[]; niceToHave: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [hasApiKey, setHasApiKey] = useState(false)
  const [generatingFromJob, setGeneratingFromJob] = useSampleGenerating()
  const [ctaMessage, setCtaMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)
  const [showReplaceConfirm, setShowReplaceConfirm] = useState(false)

  useEffect(() => {
    const check = () => setHasApiKey(!!getApiConfig())
    check()
    window.addEventListener("api_config_changed", check)
    return () => window.removeEventListener("api_config_changed", check)
  }, [])

  // Restorasi hasil analisis saat mount: sebelumnya kartu hasil tampak kosong
  // setelah refresh padahal "job_analysis" tersimpan. Input URL tidak
  // disimpan, jadi dibiarkan kosong.
  useEffect(() => {
    try {
      const raw = safeLocalGet("job_analysis")
      if (!raw) return
      const parsed = JSON.parse(raw) as (Partial<JobPosting> & { rawText?: unknown }) | null
      if (!parsed || typeof parsed !== "object") return
      if (!parsed.position && !parsed.companyName && !parsed.description) return
      setResult({
        url: String(parsed.url ?? ""),
        source: parsed.source ?? "other",
        companyName: String(parsed.companyName ?? ""),
        position: String(parsed.position ?? ""),
        location: String(parsed.location ?? ""),
        description: String(parsed.description ?? ""),
        keyRequirements: asStrList(parsed.keyRequirements),
        preferredQualifications: asStrList(parsed.preferredQualifications),
        responsibilities: asStrList(parsed.responsibilities),
        benefits: asStrList(parsed.benefits),
        jobStreams: Array.isArray(parsed.jobStreams) ? (parsed.jobStreams as JobPosting["jobStreams"]) : [],
        educationRequirements: asStrList(parsed.educationRequirements),
      })
      if (typeof parsed.rawText === "string") setRawText(parsed.rawText)
    } catch {}
  }, [])

  const handleAnalyze = async () => {
    const config = getApiConfig()
    if (!config) {
      setError("API belum dikonfigurasi. Silakan isi API Key di menu Konfigurasi API terlebih dahulu.")
      return
    }

    setAnalyzing(true)
    setError(null)
    setResult(null)
    setRawText("")
    setShowRawText(false)
    setKeyPoints(null)
    setCtaMessage(null)

    try {
      let jobData: JobPosting
      if (inputMode === "paste") {
        if (!pasteText.trim() || pasteText.trim().length < 10) {
          setError("Teks terlalu pendek. Minimal 10 karakter.")
          setAnalyzing(false)
          return
        }
        jobData = await analyzeJobText(pasteText.trim())
        setRawText(pasteText.trim())
      } else {
        if (!url.trim()) {
          setError("Masukkan URL lowongan kerja.")
          setAnalyzing(false)
          return
        }
        if (!isValidUrl(url.trim())) {
          setError("URL tidak valid. Masukkan URL lengkap (https://...)")
          setAnalyzing(false)
          return
        }
        const urlResult = await analyzeJobPosting(url.trim())
        jobData = urlResult
        setRawText(urlResult.rawText || "")
      }

      setResult(jobData)
      safeLocalSet("job_analysis", JSON.stringify(jobData))
      window.dispatchEvent(new Event("job_analysis_updated"))

      const hasStructuredContent =
        jobData.keyRequirements.length > 0 ||
        jobData.responsibilities.length > 0 ||
        jobData.description.trim().length >= 80
      if (hasStructuredContent) {
        try {
          const points = await extractKeyPoints(jobData)
          setKeyPoints(points)
        } catch {}
      }
    } catch (err: any) {
      setError(err.message || "Gagal menganalisis lowongan.")
    } finally {
      setAnalyzing(false)
    }
  }

  const handleCopyResult = () => {
    if (!result) return
    const reqText = result.keyRequirements.length > 0 ? `\nRequirements: ${result.keyRequirements.join(", ")}` : ""
    const benText = result.benefits.length > 0 ? `\nBenefits: ${result.benefits.join(", ")}` : ""
    const text = `Perusahaan: ${result.companyName}
Posisi: ${result.position}
Lokasi: ${result.location}
Deskripsi: ${result.description}${reqText}${benText}`
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // Generate bersifat destruktif bila CV user sudah terisi → minta konfirmasi
  // dulu (sama seperti jalur generate di dalam builder).
  const handleBuildResume = async () => {
    if (!result || generatingFromJob) return
    if (storedResumeHasContent()) {
      setShowReplaceConfirm(true)
      return
    }
    await performBuildResume()
  }

  // demoJob: diberikan lewat tombol "Coba Tanpa API Key (Mode Demo)" di kartu
  // error — boleh null (tanpa data lowongan) dan selalu memakai mock tanpa
  // API. Tanpa argumen = jalur biasa dari hasil analisis (pakai API bila ada).
  // Jalur destruktif yang sama: backup dulu, modal konfirmasi tetap jalan.
  const performBuildResume = async (demoJob?: JobPosting | null) => {
    const isDemo = demoJob !== undefined
    const job = isDemo ? demoJob : result
    if ((!job && !isDemo) || generatingFromJob) return
    setGeneratingFromJob(true)
    setShowReplaceConfirm(false)
    setCtaMessage(null)
    try {
      // Backup dulu ke key yang SAMA dengan tombol "Urungkan generate terakhir"
      // di builder, baru timpa via event.
      const previous = safeLocalGet("resume_data")
      if (previous) {
        try { safeLocalSet("resume_data_before_generate", previous) } catch {}
      }
      const hasApi = !!getApiConfig()
      const activeLang: "id" | "en" = safeLocalGet("resume_lang") === "en" ? "en" : "id"
      const sample = isDemo
        ? buildMockSampleResume(job, activeLang)
        : hasApi && job
          ? await generateSampleResume(job, activeLang)
          : buildMockSampleResume(job, activeLang)
      window.dispatchEvent(new CustomEvent("resume_data_updated", { detail: { resume: sample, lang: activeLang } }))
      setCtaMessage({
        type: "success",
        text: isDemo
          ? job
            ? "Contoh CV dibuat dari lowongan ini (mode demo, tanpa API). Kamu akan diarahkan ke editor."
            : "Contoh CV dibuat dengan data contoh (mode demo). Kamu akan diarahkan ke editor."
          : hasApi
            ? "CV berhasil dibuat! Kamu akan diarahkan ke editor."
            : "Contoh CV dibuat dari lowongan ini (tanpa API). Kamu akan diarahkan ke editor.",
      })
      setTimeout(() => document.getElementById("builder")?.scrollIntoView({ behavior: "smooth" }), 600)
    } catch (err: any) {
      setCtaMessage({ type: "error", text: `Gagal: ${err?.message || "coba lagi"}` })
    } finally {
      setGeneratingFromJob(false)
    }
  }

  // Tombol "Coba Tanpa API Key (Mode Demo)" di kartu error: bangun CV contoh
  // tanpa API dari data lowongan yang tersedia (hasil analisis di state,
  // lowongan tersimpan, atau null). Jalur destruktif yang sama: bila CV sudah
  // berisi, modal konfirmasi tetap muncul dulu.
  const handleDemoBuild = async () => {
    if (generatingFromJob) return
    if (storedResumeHasContent()) {
      setShowReplaceConfirm(true)
      return
    }
    await performBuildResume(result ?? readStoredJob())
  }

  return (
    <section id="job-analyzer" className="bg-white py-20 md:py-28">
      {showReplaceConfirm && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0F1E36]/60 p-4 animate-[overlay-in_180ms_ease-out]"
          onClick={() => setShowReplaceConfirm(false)}
        >
          <div
            className="relative w-full max-w-md rounded-xl bg-white border border-border shadow-lift p-6 animate-[modal-in_200ms_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowReplaceConfirm(false)}
              className="absolute top-4 right-4 p-2 rounded-lg text-muted-foreground hover:bg-muted hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Batal"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-warning-bg text-warning-text border border-warning-border shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-lg font-semibold text-ink">Ganti isi CV kamu?</h3>
                <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
                  Generate Sample CV akan menimpa semua data CV yang sudah kamu isi. Data saat ini dibackup otomatis dan bisa diurungkan lewat tombol &quot;Urungkan generate terakhir&quot; di editor.
                </p>
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <Button variant="outline" className="flex-1" onClick={() => setShowReplaceConfirm(false)}>
                Batal
              </Button>
              <Button className="flex-1 gap-2" onClick={() => (result ? performBuildResume() : performBuildResume(readStoredJob()))} disabled={generatingFromJob}>
                <FilePlus2 className="w-4 h-4" aria-hidden="true" />
                Generate &amp; Ganti
              </Button>
            </div>
          </div>
        </div>
      )}
      <div className="container max-w-4xl">
        <div className="border-t border-border pt-4 mb-10 max-w-3xl">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-sm font-semibold tabular-nums text-[#1565C0]">05</span>
            <h2 className="font-display text-3xl md:text-4xl font-bold tracking-[-0.02em] text-balance">
              Analisis Lowongan Kerja
            </h2>
          </div>
          <p className="mt-3 max-w-[62ch] text-[17px] leading-relaxed text-ink-secondary">
            Tempel URL lowongan dari LinkedIn, JobStreet, Glints, atau website perusahaan.
            Persyaratannya terurai otomatis, mulai dari syarat wajib, penting, sampai nilai tambah.
          </p>
        </div>

        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Link2 className="w-5 h-5 text-primary" />
              Input Lowongan
            </CardTitle>
            <div className="flex gap-2 mt-2">
              <button
                onClick={() => setInputMode("url")}
                className={cn(
                  "px-3 py-1.5 rounded-md border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  inputMode === "url"
                    ? "border-primary bg-secondary text-secondary-foreground"
                    : "border-border bg-white text-ink-secondary hover:border-[#90CAF9] hover:text-ink",
                )}
              >
                <Link2 className="w-3 h-3 inline mr-1" aria-hidden="true" />
                URL
              </button>
              <button
                type="button"
                onClick={() => setInputMode("paste")}
                className={cn(
                  "px-3 py-1.5 rounded-md border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  inputMode === "paste"
                    ? "border-primary bg-secondary text-secondary-foreground"
                    : "border-border bg-white text-ink-secondary hover:border-[#90CAF9] hover:text-ink",
                )}
              >
                <ClipboardPaste className="w-3 h-3 inline mr-1" aria-hidden="true" />
                Tempel Teks
              </button>
            </div>
          </CardHeader>
          <CardContent>
            {inputMode === "url" ? (
              <div className="flex gap-3">
                <div className="flex-1">
                  <Input
                    placeholder="https://linkedin.com/jobs/..."
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleAnalyze()}
                  />
                </div>
                <Button onClick={handleAnalyze} disabled={!url.trim() || analyzing} className="gap-2">
                  {analyzing ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Menganalisis...</>
                  ) : (
                    "Analisis"
                  )}
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <textarea
                  className="w-full min-h-[180px] rounded-lg border border-input bg-white p-3 text-sm resize-none placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-colors"
                  placeholder={"Copy-paste deskripsi lowongan kerja di sini...\n\nContoh:\nPosition: Software Engineer\nCompany: PT Maju Jaya\nLocation: Jakarta\n\nRequirements:\n- 3+ years experience in React\n- Familiar with TypeScript\n..."}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                />
                <Button onClick={handleAnalyze} disabled={!pasteText.trim() || pasteText.trim().length < 10 || analyzing} className="w-full gap-2">
                  {analyzing ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Menganalisis Teks...</>
                  ) : (
                    "Analisis Teks"
                  )}
                </Button>
              </div>
            )}
            {!hasApiKey ? (
              <p className="text-xs text-warning-text mt-2 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                API key belum dikonfigurasi. Isi di menu Konfigurasi API, lalu fitur ini otomatis siap dipakai.
              </p>
            ) : (
              <p className="text-xs text-success mt-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                API sudah dikonfigurasi. Fitur ini siap digunakan.
              </p>
            )}
          </CardContent>
        </Card>

        {error && (
          <Card role="alert" className="border-danger-border bg-danger-bg mb-8">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-danger shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-danger-text">{error}</p>
                  {error.startsWith(API_NOT_CONFIGURED_PREFIX) && (
                    <div className="mt-3 flex flex-col items-start gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleDemoBuild}
                        disabled={generatingFromJob}
                        className="gap-2 bg-white"
                      >
                        <FilePlus2 className="w-4 h-4" aria-hidden="true" />
                        Coba Tanpa API Key (Mode Demo)
                      </Button>
                      <p className="text-xs text-ink-secondary">Hasil demo pakai contoh data, gratis tanpa kunci.</p>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {result && (
          <Card className="mb-8">
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Building2 className="w-5 h-5 text-primary" aria-hidden="true" />
                    {result.companyName}
                  </CardTitle>
                  <CardDescription className="flex flex-wrap items-center gap-2 mt-1">
                    <Briefcase className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {result.position}
                    <span className="text-border" aria-hidden="true">|</span>
                    <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {result.location || "Tidak disebutkan"}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="secondary">
                    {sourceNames[result.source] || "Other"}
                  </Badge>
                  <Button type="button" variant="ghost" size="icon" onClick={handleCopyResult} title="Copy hasil" aria-label="Salin hasil analisis">
                    {copied ? <CheckCircle2 className="w-4 h-4 text-success" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {result.keyRequirements.length === 0 && result.responsibilities.length === 0 && (
                <div className="rounded-xl border border-warning-border bg-warning-bg p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-warning-text shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="text-xs leading-relaxed text-ink">
                      <p className="font-semibold">Persyaratan lowongan tidak terbaca otomatis dari halaman ini.</p>
                      <p className="mt-0.5 text-ink-secondary">
                        Kami sengaja tidak mengarang persyaratan dari judul atau URL saja. Buka lowongannya di browser, salin teks deskripsi lengkapnya, lalu gunakan tab &quot;Tempel Teks&quot; untuk hasil akurat.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setInputMode("paste")}
                    className="gap-1.5 shrink-0 bg-white"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
                    Pindah ke Tempel Teks
                  </Button>
                </div>
              )}
              <div className="rounded-xl border border-border bg-secondary p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                <div>
                  <p className="text-sm font-semibold text-ink flex items-center gap-2">
                    <FilePlus2 className="w-4 h-4 text-primary" aria-hidden="true" />
                    Langkah berikutnya
                  </p>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Buat resume contoh yang langsung match dengan lowongan ini.
                  </p>
                </div>
                <Button type="button" onClick={handleBuildResume} disabled={generatingFromJob} className="gap-2 shrink-0">
                  {generatingFromJob ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Membuat...</> : <><FilePlus2 className="w-4 h-4" aria-hidden="true" /> Generate Sample CV</>}
                </Button>
              </div>
              {ctaMessage && (
                <div className={cn("text-xs rounded-lg p-3 border", ctaMessage.type === "success" ? "text-success-text bg-success-bg border-success-border" : "text-danger-text bg-danger-bg border-danger-border")}>
                  {ctaMessage.text}
                </div>
              )}
              {result.description && (
                <div>
                  <h4 className="font-semibold text-sm mb-2">Deskripsi Pekerjaan</h4>
                  <p className="text-sm text-muted-foreground leading-relaxed">{result.description}</p>
                </div>
              )}

              {result.keyRequirements.length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                    <ListChecks className="w-4 h-4 text-primary" />
                    Key Requirements
                  </h4>
                  <ul className="space-y-2">
                    {result.keyRequirements.map((req, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                        {req}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.preferredQualifications.length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-3">Preferred Qualifications</h4>
                  <ul className="space-y-2">
                    {result.preferredQualifications.map((pq, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                        <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground mt-1.5 shrink-0" />
                        {pq}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.responsibilities.length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-3">Responsibilities</h4>
                  <ul className="space-y-2">
                    {result.responsibilities.map((resp, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                        <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground mt-1.5 shrink-0" />
                        {resp}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.educationRequirements.length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-3">Persyaratan Pendidikan</h4>
                  <ul className="space-y-2">
                    {result.educationRequirements.map((req, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                        {req}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.benefits.length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-3">Benefits & Tunjangan</h4>
                  <div className="flex flex-wrap gap-2">
                    {result.benefits.map((ben, i) => (
                      <Badge key={i} variant="secondary" className="text-xs">
                        {ben}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {result.jobStreams.length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-3">Program / Jalur Karir</h4>
                  <div className="space-y-3">
                    {result.jobStreams.map((stream, i) => (
                      <details key={i} className="text-sm">
                        <summary className="font-medium cursor-pointer hover:text-primary transition-colors">
                          {stream.name}
                        </summary>
                        <div className="mt-2 ml-4 space-y-2">
                          {stream.description && (
                            <p className="text-muted-foreground">{stream.description}</p>
                          )}
                          {stream.preferredBackgrounds.length > 0 && (
                            <div>
                              <span className="text-xs font-medium text-muted-foreground">Latar belakang diutamakan: </span>
                              <div className="flex flex-wrap gap-1 mt-1">
                                {stream.preferredBackgrounds.map((bg, j) => (
                                  <Badge key={j} variant="outline" className="text-[11px]">
                                    {bg}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </details>
                    ))}
                  </div>
                </div>
              )}

              <div className="bg-muted rounded-xl p-4">
                <p className="text-xs text-ink-secondary">
                  Hasil analisis tersimpan dan bisa digunakan di fitur ATS Optimizer. Data hanya disimpan di browser lokal.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {result && rawText && (
          <div className="mb-8">
            <button
              type="button"
              onClick={() => setShowRawText(!showRawText)}
              aria-expanded={showRawText}
              className="flex items-center gap-2 text-xs text-ink-secondary hover:text-ink transition-colors mb-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <svg className={`w-3 h-3 transition-transform ${showRawText ? "rotate-90" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
              {showRawText ? "Sembunyikan" : "Lihat"} teks sumber
              <span className="text-muted-foreground">{rawText.length} karakter</span>
            </button>
            {showRawText && (
              <pre className="text-xs text-ink-secondary leading-relaxed whitespace-pre-wrap bg-muted border border-border rounded-xl p-4 max-h-[400px] overflow-y-auto">{rawText}</pre>
            )}
          </div>
        )}

        {keyPoints && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Star className="w-5 h-5 text-primary" aria-hidden="true" />
                Key Points yang Dibutuhkan
              </CardTitle>
              <CardDescription>
                Sesuaikan resumemu agar match dengan key point berikut
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {keyPoints.critical.length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                    <Badge variant="destructive" className="text-[11px] px-1.5 py-0">WAJIB</Badge>
                    Critical Requirements
                  </h4>
                  <div className="space-y-3">
                    {keyPoints.critical.map((point, i) => (
                      <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-danger-bg border border-danger-border">
                        <Progress value={100} className="w-1 h-8" variant="danger" />
                        <span className="text-sm font-medium">{point}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {keyPoints.important.length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                    <Badge variant="warning" className="text-[11px] px-1.5 py-0">PENTING</Badge>
                    Important Requirements
                  </h4>
                  <div className="space-y-3">
                    {keyPoints.important.map((point, i) => (
                      <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-warning-bg border border-warning-border">
                        <Progress value={75} className="w-1 h-8" variant="warning" />
                        <span className="text-sm">{point}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {keyPoints.niceToHave.length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                    <Badge variant="secondary" className="text-[11px] px-1.5 py-0">NILAI TAMBAH</Badge>
                    Nice to Have
                  </h4>
                  <div className="space-y-3">
                    {keyPoints.niceToHave.map((point, i) => (
                      <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-muted border border-border">
                        <Progress value={40} className="w-1 h-8" />
                        <span className="text-sm text-ink-secondary">{point}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </section>
  )
}
