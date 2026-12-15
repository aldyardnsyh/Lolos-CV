"use client"

import { useState, useCallback, useEffect } from "react"
import Link from "next/link"
import {
  BarChart3, Loader2, CheckCircle2, XCircle, Lightbulb, TrendingUp, AlertTriangle, CloudOff, Wand2, X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { analyzeATS, getApiConfig, normalizeResumeData, optimizeResumeContent, safeLocalGet, safeLocalSet } from "@/lib/api"
import { buildExclusionTerms, extractDistinctKeywords, extractMeaningfulTokens } from "@/lib/keywords"
import type { ResumeData, JobPosting, ATSAnalysis, KeyPoint } from "@/types"

function readResumeLang(): "id" | "en" {
  return safeLocalGet("resume_lang") === "en" ? "en" : "id"
}

// Keyword mode demo bila tidak ada lowongan tersimpan: administrasi umum
// untuk pasar lamaran lokal, bukan keyword IT lama (Docker, Kubernetes, dst).
const DEMO_ADMIN_KEYWORDS = ["Microsoft Excel", "Administrasi", "Komunikasi", "Microsoft Word", "Data Entry"]

function strList(v: unknown): string[] {
  return Array.isArray(v)
    ? v.map((x) => String(x ?? "").trim()).filter(Boolean)
    : []
}

// Lowongan tersimpan (ditulis job-analyzer saat analisis sukses) sebagai
// sumber keyword mode demo.
function readStoredJobAnalysis(): JobPosting | null {
  try {
    const raw = safeLocalGet("job_analysis")
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? (parsed as JobPosting) : null
  } catch {
    return null
  }
}

// Distribusi importance realistis (audit: jangan semua badge "WAJIB"):
// 3 pertama critical, sisanya bergantian important / nice-to-have.
function demoImportance(i: number): KeyPoint["importance"] {
  if (i < 3) return "critical"
  return i % 2 === 1 ? "important" : "nice-to-have"
}

// Skor demo mode tanpa API. Bukan hasil analisis CV user: keyword diambil dari
// lowongan tersimpan bila ada, kalau tidak dari keyword administrasi umum.
// Selalu ditampilkan bersama banner disclaimer yang jelas.
function buildDemoScores(job: JobPosting | null): ATSAnalysis {
  const jobKw = [
    ...strList(job?.keyRequirements),
    ...strList(job?.preferredQualifications),
  ]
  const keywords = Array.from(new Set(jobKw.length > 0 ? jobKw : DEMO_ADMIN_KEYWORDS)).slice(0, 8)
  const cut = Math.max(1, Math.min(5, Math.round(keywords.length * 0.6)))
  const matchedKeywords = keywords.slice(0, cut)
  const missingKeywords = keywords.slice(cut)
  return {
    overallScore: 68,
    keywordMatch: 64,
    formatScore: 85,
    sectionScore: 75,
    lengthScore: 60,
    matchedKeywords,
    missingKeywords,
    suggestions: [
      missingKeywords.length > 0
        ? `Cantumkan kata kunci lowongan berikut hanya jika sesuai pengalaman aslimu: ${missingKeywords.slice(0, 4).join(", ")}`
        : "Perkuat relevansi kata kunci lowongan di ringkasan dan deskripsi pengalaman",
      "Lengkapi poin pengalaman dengan skala pekerjaan atau hasil nyata bila tersedia",
      "Awali tiap poin pengalaman dengan kata kerja aktif konkret seperti Mengelola, Menyusun, atau Menganalisis",
    ],
    keyPoints: keywords.map((text, i) => {
      const matched = i % 3 !== 2
      return {
        text,
        importance: demoImportance(i),
        matched,
        matchScore: matched ? 72 + ((i * 7) % 21) : 10 + ((i * 11) % 15),
      }
    }),
  }
}

function generateMockAnalysis(resume: ResumeData, jobPosting: JobPosting): ATSAnalysis {
  let host = ""
  try { host = jobPosting.url ? new URL(jobPosting.url).hostname : "" } catch {}
  const exclude = buildExclusionTerms(jobPosting.companyName, jobPosting.location, host)

  const safeArr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
  const experiences = safeArr<any>(resume?.experiences)
  const projects = safeArr<any>(resume?.projects)
  const education = safeArr<any>(resume?.education)

  const resumeText = [
    resume?.personalInfo?.fullName ?? "",
    resume?.personalInfo?.headline ?? "",
    resume?.summary ?? "",
    ...experiences.map((e) => `${e?.position ?? ""} ${e?.company ?? ""} ${e?.description ?? ""}`),
    ...safeArr<any>(resume?.organizations).map((o: any) => `${o?.position ?? ""} ${o?.organization ?? ""} ${o?.description ?? ""}`),
    ...education.map(
      (e) => `${e?.degree ?? ""} ${e?.field ?? ""} ${e?.institution ?? ""} ${e?.thesisTitle ?? ""} ${e?.thesisDescription ?? ""}`,
    ),
    ...safeArr<any>(resume?.research).map((x) => `${x?.title ?? ""} ${x?.status ?? ""} ${x?.organization ?? ""} ${x?.description ?? ""}`),
    ...projects.map((p) => `${p?.name ?? ""} ${p?.description ?? ""} ${safeArr<string>(p?.technologies).join(" ")}`),
    ...safeArr<any>(resume?.skills).map((s) => `${s?.name ?? ""}`),
    ...safeArr<any>(resume?.skillGroups).flatMap((g: any) => [g?.title ?? "", ...safeArr<string>(g?.items)]),
    ...safeArr<string>(resume?.certifications),
    ...safeArr<string>(resume?.achievements),
    ...safeArr<any>(resume?.awards).map((a) => (typeof a === "string" ? a : `${a?.title ?? ""} ${a?.organizer ?? ""} ${a?.year ?? ""}`)),
    ...safeArr<string>(resume?.languages),
  ].join(" ")
  const resumeTokens = new Set(extractMeaningfulTokens(resumeText))

  const jobText = [
    jobPosting?.position ?? "",
    jobPosting?.description ?? "",
    ...safeArr<string>(jobPosting?.keyRequirements),
    ...safeArr<string>(jobPosting?.preferredQualifications),
    ...safeArr<string>(jobPosting?.responsibilities),
    ...safeArr<string>(jobPosting?.educationRequirements),
  ].join(" ")
  const jobKeywords = extractDistinctKeywords(jobText, exclude, 30)

  const matched = jobKeywords.filter((w) => resumeTokens.has(w))
  const missing = jobKeywords.filter((w) => !resumeTokens.has(w))

  const keywordMatch = jobKeywords.length > 0 ? Math.min(100, Math.round((matched.length / jobKeywords.length) * 100)) : 50

  const hasSkills =
    safeArr(resume?.skills).length > 0 ||
    safeArr<any>(resume?.skillGroups).some((g) => safeArr(g?.items).length > 0)
  const coreSections = [
    Boolean(resume?.personalInfo?.fullName?.trim() && resume?.personalInfo?.email?.trim()),
    Boolean(resume?.summary?.trim()),
    experiences.length > 0 || projects.length > 0,
    education.length > 0,
    hasSkills,
  ]
  const sectionScore = Math.round((coreSections.filter(Boolean).length / coreSections.length) * 100)

  const expFields = experiences.flatMap((e) => [
    Boolean(e?.position?.trim()),
    Boolean(e?.company?.trim()),
    Boolean(e?.startDate?.trim() || e?.current),
    Boolean(e?.description?.trim()),
  ])
  const formatScore = expFields.length > 0
    ? Math.round((expFields.filter(Boolean).length / expFields.length) * 100)
    : 55

  const wordCount = resumeText.trim().split(/\s+/).filter(Boolean).length
  const lengthScore =
    wordCount === 0
      ? 0
      : wordCount < 200
        ? Math.round((wordCount / 200) * 75)
        : wordCount <= 800
          ? 100
          : Math.max(45, Math.round(100 - (wordCount - 800) / 18))

  const overallScore = Math.round(
    0.45 * keywordMatch + 0.25 * sectionScore + 0.20 * formatScore + 0.10 * lengthScore,
  )

  const bodyForMetrics = [
    ...experiences.map((e) => String(e?.description ?? "")),
    ...projects.map((p) => String(p?.description ?? "")),
  ].join(" ")
  const hasConcreteMetrics =
    /\d+(?:[.,]\d+)?\s*(?:%|x|\+|k\b|m\b|rb|ribu|jt|juta|jam|hari|menit|minggu|bulan|orang|klien|cabang|dokumen|proyek|users|clients)/i.test(
      bodyForMetrics,
    )

  const suggestions: string[] = []
  if (missing.length > 0) {
    suggestions.push(
      `Tampilkan kata kunci lowongan berikut hanya jika sesuai pengalaman aslimu: ${missing.slice(0, 5).join(", ")}`,
    )
  } else {
    suggestions.push("Kata kunci utama lowongan sudah muncul di CV; pastikan contoh kerjanya tetap spesifik.")
  }
  if (!resume?.summary?.trim()) {
    suggestions.push("Tambahkan ringkasan profil 2-3 kalimat yang menyebut latar belakang nyata dan keahlian inti.")
  }
  if (!hasConcreteMetrics && (experiences.length > 0 || projects.length > 0)) {
    suggestions.push("Tambahkan skala pekerjaan, volume, atau hasil terukur pada poin pengalaman bila tersedia.")
  }
  if (wordCount > 0 && wordCount < 200) {
    suggestions.push("Isi CV masih singkat; uraikan tugas konkret dan alat kerja utama di bagian pengalaman atau proyek.")
  } else if (wordCount > 900) {
    suggestions.push("Isi CV melebihi 900 kata; ringkas poin lama yang kurang relevan dengan lowongan target.")
  }
  if (!hasSkills) {
    suggestions.push("Lengkapi bagian keahlian dengan alat, perangkat lunak, atau skill teknis yang kamu kuasai.")
  }

  const scoreRequirement = (req: string) => {
    const tokens = extractMeaningfulTokens(req, exclude)
    if (tokens.length === 0) return { hit: false, score: 0 }
    const hits = tokens.filter((t) => resumeTokens.has(t)).length
    const ratio = Math.round((hits / tokens.length) * 100)
    return { hit: ratio >= 50, score: ratio }
  }

  return {
    overallScore,
    keywordMatch,
    formatScore,
    sectionScore,
    lengthScore,
    matchedKeywords: matched.slice(0, 12),
    missingKeywords: missing.slice(0, 12),
    suggestions: suggestions.slice(0, 6),
    keyPoints: safeArr<string>(jobPosting?.keyRequirements).slice(0, 8).map((req, i) => {
      const { hit, score } = scoreRequirement(req)
      return {
        text: req,
        importance: demoImportance(i),
        matched: hit,
        matchScore: score,
      }
    }),
  }
}

// Pagar data-loss: cek raw string "resume_data" apakah benar-benar berisi CV
// (autosave builder selalu menulis object, jadi cek isinya, bukan keberadaannya).
function resumeRawHasContent(raw: string): boolean {
  try {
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

export function AtsOptimizer() {
  const [analyzing, setAnalyzing] = useState(false)
  const [result, setResult] = useState<ATSAnalysis | null>(null)
  const [isDemo, setIsDemo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasApiKey, setHasApiKey] = useState(false)
  const [optimizing, setOptimizing] = useState(false)
  const [optimized, setOptimized] = useState(false)
  const [changes, setChanges] = useState<string[]>([])
  const [showReplaceConfirm, setShowReplaceConfirm] = useState(false)

  useEffect(() => {
    const check = () => setHasApiKey(!!getApiConfig())
    check()
    window.addEventListener("api_config_changed", check)
    return () => window.removeEventListener("api_config_changed", check)
  }, [])

  // Optimasi bersifat destruktif bila CV user sudah terisi → minta konfirmasi
  // dulu (sama seperti jalur generate di dalam builder).
  const handleOptimize = async () => {
    const config = getApiConfig()
    if (!config) return

    const storedResume = safeLocalGet("resume_data")
    const storedJob = safeLocalGet("job_analysis")
    if (!storedResume || !storedJob) return

    if (resumeRawHasContent(storedResume)) {
      setShowReplaceConfirm(true)
      return
    }
    await performOptimize(storedResume, storedJob)
  }

  const performOptimize = async (storedResume: string, storedJob: string) => {
    setOptimizing(true)
    setShowReplaceConfirm(false)
    setError(null)
    try {
      const resume: ResumeData = normalizeResumeData(JSON.parse(storedResume))
      const job: JobPosting = JSON.parse(storedJob)
      const activeLang = readResumeLang()
      const jobKeyPoints = [
        ...strList(job.keyRequirements),
        ...(strList(job.keyRequirements).length === 0 ? strList(job.preferredQualifications) : []),
      ]
      const missingKw = result?.missingKeywords || []
      // Backup "sebelum" ditulis dulu ke key yang SAMA dengan tombol
      // "Urungkan generate terakhir" di builder; resume_data baru ditimpa
      // hanya jika optimasi sukses.
      safeLocalSet("resume_data_before_generate", storedResume)

      const { optimized: optimizedResume, changes: appliedChanges } = await optimizeResumeContent(
        resume,
        job,
        jobKeyPoints,
        activeLang,
        missingKw,
      )
      safeLocalSet("resume_data", JSON.stringify(optimizedResume))
      window.dispatchEvent(new CustomEvent("resume_data_updated", { detail: { resume: optimizedResume, lang: activeLang } }))
      setChanges(appliedChanges)

      try {
        const newAnalysis = await analyzeATS(optimizedResume, job, activeLang)
        setResult(newAnalysis)
      } catch {
        // Analisis ulang gagal: optimasi tetap sah, skor lama dipertahankan
      }
      setOptimized(true)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setOptimizing(false)
    }
  }

  const handleAnalyze = useCallback(async () => {
    setAnalyzing(true)
    setResult(null)
    setError(null)
    setIsDemo(false)
    setOptimized(false)
    setChanges([])

    const config = getApiConfig()
    if (!config) {
      setError("API belum dikonfigurasi. Menampilkan hasil demo.")
      setIsDemo(true)
      await new Promise((r) => setTimeout(r, 1500))
      setResult(buildDemoScores(readStoredJobAnalysis()))
      setAnalyzing(false)
      return
    }

    const storedResume = safeLocalGet("resume_data")
    const storedJob = safeLocalGet("job_analysis")

    if (storedResume && storedJob) {
      // Normalisasi dulu: data lama/tidak lengkap (array hilang, bentuk beda)
      // bikin mock-analysis throw → hasil blank. Dengan normalisasi, analisis
      // SELALU menghasilkan sesuatu (real atau deterministik lokal).
      let resume: ResumeData
      let job: JobPosting
      try {
        resume = normalizeResumeData(JSON.parse(storedResume))
        job = JSON.parse(storedJob)
      } catch (err: any) {
        setIsDemo(true)
        setError("Data tersimpan korup dan tidak bisa dibaca. Isi ulang resume/lowongan lalu coba lagi.")
        await new Promise((r) => setTimeout(r, 800))
        setResult(buildDemoScores(readStoredJobAnalysis()))
        setAnalyzing(false)
        return
      }
      try {
        const analysis = await analyzeATS(resume, job, readResumeLang())
        setResult(analysis)
      } catch (err: any) {
        setIsDemo(true)
        setError(err?.message || "Analisis gagal. Menampilkan hasil simulasi.")
        try {
          setResult(generateMockAnalysis(resume, job))
        } catch {
          setResult(buildDemoScores(readStoredJobAnalysis()))
        }
      }
    } else {
      setIsDemo(true)
      await new Promise((r) => setTimeout(r, 1500))
      setResult(buildDemoScores(readStoredJobAnalysis()))
    }

    setAnalyzing(false)
  }, [])

  const getScoreColor = (score: number) => {
    if (score >= 80) return "text-emerald-500"
    if (score >= 60) return "text-amber-500"
    return "text-red-500"
  }

  const getScoreVariant = (score: number) => {
    if (score >= 80) return "success" as const
    if (score >= 60) return "warning" as const
    return "danger" as const
  }

  const getScoreLabel = (score: number) => {
    if (score >= 80) return "Excellent"
    if (score >= 60) return "Good"
    if (score >= 40) return "Needs Work"
    return "Poor"
  }

  return (
    <section id="ats-optimizer" className="py-24">
      {showReplaceConfirm && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-[overlay-in_.2s_ease-out]"
          onClick={() => setShowReplaceConfirm(false)}
        >
          <div
            className="relative w-full max-w-md rounded-2xl bg-card border border-border shadow-2xl p-6 animate-[modal-in_.25s_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowReplaceConfirm(false)}
              className="absolute top-4 right-4 p-1.5 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              aria-label="Batal"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/40 text-amber-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold">Ganti isi CV kamu?</h3>
                <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
                  Optimasi akan mengganti isi CV dengan versi hasil optimasi. Data saat ini dibackup otomatis dan bisa diurungkan lewat tombol &quot;Urungkan generate terakhir&quot; di editor.
                </p>
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <Button variant="outline" className="flex-1" onClick={() => setShowReplaceConfirm(false)}>
                Batal
              </Button>
              <Button className="flex-1 gap-2" onClick={() => {
                const storedResume = safeLocalGet("resume_data")
                const storedJob = safeLocalGet("job_analysis")
                if (storedResume && storedJob) performOptimize(storedResume, storedJob)
              }} disabled={optimizing}>
                <Wand2 className="w-4 h-4" />
                Generate &amp; Ganti
              </Button>
            </div>
          </div>
        </div>
      )}
      <div className="container max-w-4xl">
        <div className="text-center mb-10">
          <div className="flex justify-center mb-4">
            <div className="p-4 rounded-2xl bg-primary text-white shadow-xl">
              <BarChart3 className="w-8 h-8" />
            </div>
          </div>
          <h2 className="text-3xl md:text-4xl font-bold font-display mb-4">
            Optimasi{" "}
            <span className="text-primary">
              Skor ATS
            </span>
          </h2>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Cek kecocokan kata kunci CV-mu dengan lowongan dan lihat bagian yang perlu diperkuat.
            {!hasApiKey && " (Contoh hasil, hubungkan API untuk skor real)"}
          </p>
          <p className="mt-2 text-sm">
            <Link
              href="/cv-ats-friendly"
              className="text-primary hover:underline underline-offset-4"
            >
              Pelajari cara kerja ATS
            </Link>
          </p>
        </div>

        <Card className="border-border/50 mb-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <TrendingUp className="w-5 h-5 text-primary" />
              Cek Kecocokan ATS
            </CardTitle>
            <CardDescription>
              {hasApiKey
                ? "Analisis memakai data CV dan lowongan yang sudah kamu buat"
                : "Sedang melihat contoh hasil. Hubungkan API untuk skor data kamu sendiri"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={handleAnalyze} disabled={analyzing} size="lg" className="gap-2">
              {analyzing ? (
                <><Loader2 className="w-5 h-5 animate-spin" /> Menganalisis...</>
              ) : (
                <><BarChart3 className="w-5 h-5" /> {result ? "Analisis Ulang" : "Analisis Skor ATS"}</>
              )}
            </Button>
          </CardContent>
        </Card>

        {error && (
          <Card role="alert" className="border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 mb-6">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <CloudOff className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-200">{error}</p>
                  <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                    Hasil di bawah adalah simulasi. Untuk hasil real, konfigurasi API key dan isi data resume + lowongan.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {isDemo && result && (
          <div
            role="note"
            className="mb-6 rounded-2xl border-2 border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 p-4 sm:p-5"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-amber-800 dark:text-amber-200">
                  Ini contoh hasil dengan data lain, bukan skor CV-mu.
                </p>
                <p className="text-sm text-amber-700 dark:text-amber-300 mt-0.5">
                  Hubungkan Mesin AI untuk skor sesuai lowonganmu.
                </p>
              </div>
            </div>
          </div>
        )}

        {result && (
          <div className="space-y-6">
            <Card className="border-border/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg"><Lightbulb className="w-5 h-5 text-amber-500" />Saran Optimasi</CardTitle>
              </CardHeader>
              <CardContent>
                {optimizing ? (
                  <div className="flex flex-col items-center justify-center py-8 space-y-3">
                    <Loader2 className="w-8 h-8 animate-spin text-primary" />
                    <p className="text-sm font-medium text-center">Mengoptimasi CV-mu...</p>
            <p className="text-xs text-muted-foreground text-center">Memperbaiki copywriting tanpa mengubah data aslimu</p>
                  </div>
                ) : (
                  <>
                    {optimized && changes.length > 0 ? (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span className="text-sm font-medium">Optimasi selesai. Perubahan yang diterapkan:</span>
                        </div>
                        <div className="space-y-2">
                          {changes.map((change, i) => (
                            <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-muted/40 border border-border/50">
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                              <span className="text-sm">{change}</span>
                            </div>
                          ))}
                        </div>
                        <p className="text-xs text-muted-foreground text-center pt-1">
                          Data pengalaman asli kamu dipertahankan. Skor ATS terbaru ada di atas.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {result.suggestions.map((suggestion, i) => (
                          <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30">
                            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                            <span className="text-sm">{suggestion}</span>
                          </div>
                        ))}
                      </div>
                    )}
                      {hasApiKey && !optimized && (
                        <div className="mt-4">
                          <Button onClick={handleOptimize} disabled={optimizing} className="w-full gap-2">
                            {optimizing ? (
                              <><Loader2 className="w-4 h-4 animate-spin" /> Mengoptimasi...</>
                            ) : (
                              <><TrendingUp className="w-4 h-4" /> Optimasi Resume</>
                            )}
                          </Button>
                        </div>
                      )}
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/50">
              <CardHeader>
                <CardTitle className="text-lg">Detail Key Point Matching</CardTitle>
                <CardDescription>Seberapa baik resumemu mencakup setiap key point yang dibutuhkan</CardDescription>
              </CardHeader>
              <CardContent>
                {optimizing ? (
                  <div className="flex flex-col items-center justify-center py-8 space-y-3">
                    <Loader2 className="w-8 h-8 animate-spin text-primary" />
                    <p className="text-sm font-medium text-center">Menganalisis ulang key points...</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {result.keyPoints.map((kp, i) => (
                      <div key={i} className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {kp.matched ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <XCircle className="w-4 h-4 text-red-500" />}
                            <span className="text-sm">{kp.text}</span>
                          </div>
                          <Badge variant={kp.importance === "critical" ? "destructive" : kp.importance === "important" ? "warning" : "secondary"} className="text-[10px] px-1.5 py-0">
                            {kp.importance === "critical" ? "WAJIB" : kp.importance === "important" ? "PENTING" : "NILAI TAMBAH"}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-3">
                          <Progress value={kp.matchScore} variant={getScoreVariant(kp.matchScore)} className="flex-1" />
                          <span className={cn("text-xs font-medium w-8 text-right", getScoreColor(kp.matchScore))}>{Math.round(kp.matchScore)}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="border-border/50">
                <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><CheckCircle2 className="w-4 h-4 text-emerald-500" />Keywords Terdeteksi</CardTitle></CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {result.matchedKeywords.map((kw) => (
                      <Badge key={kw} variant="success" className="gap-1"><CheckCircle2 className="w-3 h-3" />{kw}</Badge>
                    ))}
                    {result.matchedKeywords.length === 0 && <span className="text-sm text-muted-foreground">Belum ada keyword terdeteksi</span>}
                  </div>
                </CardContent>
              </Card>
              <Card className="border-border/50">
                <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><XCircle className="w-4 h-4 text-red-500" />Keywords Hilang</CardTitle></CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {result.missingKeywords.map((kw) => (
                      <Badge key={kw} variant="destructive" className="gap-1"><XCircle className="w-3 h-3" />{kw}</Badge>
                    ))}
                    {result.missingKeywords.length === 0 && <span className="text-sm text-muted-foreground">Semua keyword tercakup!</span>}
                  </div>
                </CardContent>
              </Card>
            </div>

          </div>
        )}
      </div>
    </section>
  )
}
