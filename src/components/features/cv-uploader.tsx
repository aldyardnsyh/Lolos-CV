"use client"

import { useState, useRef, useEffect } from "react"
import {
  Upload,
  FileText,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Zap,
  ScanText,
  AlertTriangle,
  RefreshCw,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { extractResumeFromCvText, getApiConfig } from "@/lib/api"
import {
  extractDocument,
  preloadPdfEngine,
  type ExtractedDocument,
} from "@/lib/pdf-extractor"
import { parseResumeDocument, type ParsedCvResult } from "@/lib/cv-parser"
import { detectResumeLanguage, normalizeResumeFields } from "@/lib/cv-normalizer"
import type { ResumeData } from "@/types"

export interface CVUploaderApplyMeta {
  detectedLang?: "id" | "en"
  method?: ExtractedDocument["method"]
  confidence?: number
}

interface CVUploaderProps {
  onApply: (resume: ResumeData, meta?: CVUploaderApplyMeta) => void
  // Dipakai tombol "Isi Manual" untuk menutup panel uploader (kembali ke form).
  onClose?: () => void
}

const ACCEPTED_EXTENSIONS = ".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"

function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`
  return `${(ms / 1000).toFixed(1)} dtk`
}

function methodLabel(method: ExtractedDocument["method"], aiRefined: boolean): string {
  if (aiRefined) return "AI Refined"
  switch (method) {
    case "pdf-text":
      return "PDF Cepat"
    case "pdf-ocr":
      return "OCR Browser (PDF)"
    case "image-ocr":
      return "OCR Browser (Gambar)"
    case "docx":
      return "DOCX"
    case "text":
      return "Teks"
  }
}

function countTotalSkills(data: ResumeData): number {
  const fromGroups = (data.skillGroups ?? []).reduce(
    (sum, g) => sum + (g.items?.length ?? 0),
    0
  )
  return fromGroups > 0 ? fromGroups : (data.skills ?? []).length
}

function countPopulatedFields(data: ResumeData): number {
  let count = 0
  if (data.personalInfo.fullName) count++
  if (data.personalInfo.headline) count++
  if (data.personalInfo.email) count++
  if (data.personalInfo.phone) count++
  if (data.personalInfo.location) count++
  if (data.personalInfo.linkedin) count++
  if (data.personalInfo.portfolio) count++
  if (data.summary) count++
  count += data.experiences.length
  count += (data.organizations ?? []).length
  count += data.projects.length
  count += data.education.length
  count += (data.research ?? []).length
  count += (data.skillGroups ?? []).length || (data.skills ?? []).length
  count += (data.awards ?? []).length
  count += (data.certifications ?? []).length
  count += (data.languages ?? []).length
  return count
}

function mergeAiRefinement(local: ResumeData, aiRaw: ResumeData): ResumeData {
  const ai = normalizeResumeFields(aiRaw)

  // Preserve extracted PDF hyperlink URLs if the LLM dropped them
  const localUrlByName = new Map(
    local.projects
      .filter((p) => p.url)
      .map((p) => [p.name.trim().toLowerCase(), p.url])
  )

  const mergedProjects = (ai.projects.length > 0 ? ai.projects : local.projects).map(
    (p, idx) => {
      if (p.url) return p
      const matched =
        localUrlByName.get(p.name.trim().toLowerCase()) ||
        local.projects[idx]?.url ||
        ""
      return matched ? { ...p, url: matched } : p
    }
  )

  return normalizeResumeFields({
    personalInfo: {
      fullName: ai.personalInfo.fullName || local.personalInfo.fullName,
      headline: ai.personalInfo.headline || local.personalInfo.headline,
      email: ai.personalInfo.email || local.personalInfo.email,
      phone: ai.personalInfo.phone || local.personalInfo.phone,
      location: ai.personalInfo.location || local.personalInfo.location,
      linkedin: ai.personalInfo.linkedin || local.personalInfo.linkedin,
      portfolio: ai.personalInfo.portfolio || local.personalInfo.portfolio,
      ...(local.personalInfo.photo ? { photo: local.personalInfo.photo } : {}),
    },
    summary: ai.summary || local.summary,
    experiences: ai.experiences.length > 0 ? ai.experiences : local.experiences,
    organizations:
      ai.organizations.length > 0 ? ai.organizations : local.organizations,
    education: ai.education.length > 0 ? ai.education : local.education,
    research: ai.research.length > 0 ? ai.research : local.research,
    skills: ai.skills.length > 0 ? ai.skills : local.skills,
    skillGroups: ai.skillGroups.length > 0 ? ai.skillGroups : local.skillGroups,
    projects: mergedProjects,
    certifications:
      ai.certifications.length > 0 ? ai.certifications : local.certifications,
    achievements: ai.achievements.length > 0 ? ai.achievements : local.achievements,
    awards: ai.awards.length > 0 ? ai.awards : local.awards,
    languages: ai.languages.length > 0 ? ai.languages : local.languages,
  })
}

export function CVUploader({ onApply, onClose }: CVUploaderProps) {
  const [file, setFile] = useState<File | null>(null)
  const [extracting, setExtracting] = useState(false)
  const [progress, setProgress] = useState(0)
  const [statusPhase, setStatusPhase] = useState("")
  const [statusDetail, setStatusDetail] = useState<string | undefined>(undefined)

  const [extractedDoc, setExtractedDoc] = useState<ExtractedDocument | null>(null)
  const [parsedResult, setParsedResult] = useState<ParsedCvResult | null>(null)
  const [totalDurationMs, setTotalDurationMs] = useState(0)

  const [aiRefining, setAiRefining] = useState(false)
  const [aiRefined, setAiRefined] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [hasApiKey, setHasApiKey] = useState(false)

  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    preloadPdfEngine()
    setHasApiKey(Boolean(getApiConfig()))
  }, [])

  const handleFile = async (f: File) => {
    setFile(f)
    setExtractedDoc(null)
    setParsedResult(null)
    setError(null)
    setAiError(null)
    setAiRefined(false)
    setHasApiKey(Boolean(getApiConfig()))

    setExtracting(true)
    setProgress(5)
    setStatusPhase("Menyiapkan file...")
    setStatusDetail(f.name)

    const t0 = performance.now()
    try {
      const doc = await extractDocument(f, (p) => {
        setStatusPhase(p.phase)
        setStatusDetail(p.detail)
        setProgress(p.percent)
      })

      if (!doc.rawText.trim() && doc.lines.length === 0) {
        setError(
          "Tidak ditemukan teks yang dapat dibaca dari file ini. Pastikan dokumen tidak kosong atau terlalu buram."
        )
        return
      }

      setStatusPhase("Mencocokkan kolom CV...")
      setStatusDetail("Memetakan pengalaman, proyek, pendidikan, skill, dan penghargaan")
      setProgress(95)

      const parsed = parseResumeDocument(doc)
      const elapsed = Math.round(performance.now() - t0)

      setExtractedDoc(doc)
      setParsedResult(parsed)
      setTotalDurationMs(elapsed)
      setProgress(100)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal memproses file CV."
      setError(msg)
    } finally {
      setExtracting(false)
    }
  }

  const handleRefineWithAi = async () => {
    if (!extractedDoc || !parsedResult || aiRefining) return
    setAiRefining(true)
    setAiError(null)
    try {
      const aiData = await extractResumeFromCvText(extractedDoc.rawText)
      const merged = mergeAiRefinement(parsedResult.data, aiData)
      const detectedLang = detectResumeLanguage(extractedDoc.rawText || merged)
      setParsedResult({
        ...parsedResult,
        data: merged,
        detectedLang,
        confidence: Math.max(parsedResult.confidence, 92),
        warnings: [],
      })
      setAiRefined(true)
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal menyempurnakan dengan AI. Data lokal tetap bisa diterapkan."
      setAiError(msg)
    } finally {
      setAiRefining(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const f = e.dataTransfer.files[0]
    if (f) handleFile(f)
  }

  const data = parsedResult?.data ?? null
  const totalSkills = data ? countTotalSkills(data) : 0
  const lowConfidence = parsedResult !== null && parsedResult.confidence < 70

  return (
    <div className="space-y-4">
      <div
        onPointerEnter={() => preloadPdfEngine()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => !extracting && inputRef.current?.click()}
        className={cn(
          "relative cursor-pointer rounded-xl border-2 border-dashed p-6 sm:p-8 text-center transition-all",
          extracting && "pointer-events-none opacity-90",
          dragOver
            ? "border-primary bg-primary/5"
            : "border-border hover:border-primary/50 hover:bg-accent/50"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            // Reset input so re-uploading the same file triggers onChange
            e.target.value = ""
            if (f) handleFile(f)
          }}
        />
        {extracting ? (
          <div className="space-y-2.5">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
            <p className="text-sm font-medium">{statusPhase || "Membaca file..."}</p>
            {statusDetail && (
              <p className="text-xs text-muted-foreground">{statusDetail}</p>
            )}
            <Progress value={progress} className="h-1.5 max-w-xs mx-auto" />
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex justify-center">
              <div className="p-3 rounded-xl bg-primary/10 text-primary">
                <Upload className="w-6 h-6" />
              </div>
            </div>
            <p className="text-sm font-medium">
              {file ? file.name : "Upload CV (PDF, DOCX, TXT, atau Gambar Scan)"}
            </p>
            <p className="text-xs text-muted-foreground">
              Seret file ke sini atau klik untuk memilih — diproses instan di browser tanpa API key
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
              <Badge variant="outline" className="text-[10px] font-normal">
                <Zap className="w-3 h-3 mr-1 text-emerald-600" />
                PDF & DOCX &lt; 150ms
              </Badge>
              <Badge variant="outline" className="text-[10px] font-normal">
                <ScanText className="w-3 h-3 mr-1 text-blue-600" />
                Auto OCR Scan / Foto
              </Badge>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800">
          <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 space-y-2">
            <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            {onClose && (
              <Button variant="outline" size="sm" onClick={onClose}>
                Isi Manual di Builder
              </Button>
            )}
          </div>
        </div>
      )}

      {data && parsedResult && extractedDoc && (
        <Card className="border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20">
          <CardContent className="pt-4 space-y-3.5">
            {/* Header + Badges */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                    {aiRefined
                      ? "Data CV disempurnakan dengan AI"
                      : `Data berhasil dibaca dalam ${formatDuration(totalDurationMs)}`}
                  </p>
                  <p className="text-xs text-emerald-700/80 dark:text-emerald-300/80">
                    {countPopulatedFields(data)} entri & field terdeteksi ·{" "}
                    {extractedDoc.pageCount} halaman
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="text-[11px]">
                  {methodLabel(extractedDoc.method, aiRefined)}
                </Badge>
                <Badge variant="outline" className="text-[11px] uppercase">
                  {parsedResult.detectedLang}
                </Badge>
                <Badge
                  variant={
                    parsedResult.confidence >= 75
                      ? "success"
                      : parsedResult.confidence >= 50
                        ? "warning"
                        : "outline"
                  }
                  className="text-[11px]"
                >
                  Akurasi {parsedResult.confidence}%
                </Badge>
              </div>
            </div>

            {/* Personal Info Preview */}
            <div className="rounded-lg border border-border/60 bg-background/80 p-3 space-y-1 text-xs">
              {data.personalInfo.fullName && (
                <p className="font-semibold text-sm text-foreground">
                  {data.personalInfo.fullName}
                </p>
              )}
              {data.personalInfo.headline && (
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  {data.personalInfo.headline}
                </p>
              )}
              <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-muted-foreground">
                {data.personalInfo.location && (
                  <span>{data.personalInfo.location}</span>
                )}
                {data.personalInfo.phone && <span>{data.personalInfo.phone}</span>}
                {data.personalInfo.email && <span>{data.personalInfo.email}</span>}
                {data.personalInfo.linkedin && (
                  <span className="truncate max-w-[220px]">
                    {data.personalInfo.linkedin}
                  </span>
                )}
                {data.personalInfo.portfolio && (
                  <span className="truncate max-w-[180px]">
                    {data.personalInfo.portfolio}
                  </span>
                )}
              </div>
            </div>

            {/* Complete Section Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <StatChip label="Ringkasan" value={data.summary ? "Terisi" : "—"} active={Boolean(data.summary)} />
              <StatChip label="Pengalaman" value={`${data.experiences.length}`} active={data.experiences.length > 0} />
              <StatChip label="Proyek" value={`${data.projects.length}`} active={data.projects.length > 0} />
              <StatChip label="Pendidikan" value={`${data.education.length}`} active={data.education.length > 0} />
              <StatChip
                label="Skill"
                value={
                  data.skillGroups.length > 0
                    ? `${data.skillGroups.length} grup (${totalSkills})`
                    : `${totalSkills}`
                }
                active={totalSkills > 0}
              />
              <StatChip label="Penghargaan" value={`${data.awards.length}`} active={data.awards.length > 0} />
              <StatChip label="Sertifikasi" value={`${data.certifications.length}`} active={data.certifications.length > 0} />
              <StatChip label="Bahasa" value={`${data.languages.length}`} active={data.languages.length > 0} />
              {data.organizations.length > 0 && (
                <StatChip label="Organisasi" value={`${data.organizations.length}`} active />
              )}
              {data.research.length > 0 && (
                <StatChip label="Riset" value={`${data.research.length}`} active />
              )}
            </div>

            {/* Warnings / Low Confidence Notice */}
            {(parsedResult.warnings.length > 0 || lowConfidence) && !aiRefined && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div className="space-y-1">
                  {parsedResult.warnings.map((w, idx) => (
                    <p key={idx}>{w}</p>
                  ))}
                  <p className="text-amber-700/90 dark:text-amber-300/90">
                    {hasApiKey
                      ? "Kamu tetap bisa langsung terapkan sekarang, atau klik \"Sempurnakan dengan AI\" untuk merapikan layout kompleks."
                      : "Kamu tetap bisa langsung terapkan sekarang dan rapikan bagian yang kurang di form Builder."}
                  </p>
                </div>
              </div>
            )}

            {aiError && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                className="flex-1 gap-2"
                onClick={() =>
                  onApply(data, {
                    detectedLang: parsedResult.detectedLang,
                    method: extractedDoc.method,
                    confidence: parsedResult.confidence,
                  })
                }
              >
                <FileText className="w-4 h-4" />
                Terapkan Data ke Builder
              </Button>

              {hasApiKey && !aiRefined && (
                <Button
                  variant={lowConfidence ? "default" : "outline"}
                  className={cn(
                    "gap-2 sm:w-auto",
                    lowConfidence && "bg-blue-600 hover:bg-blue-700 text-white"
                  )}
                  onClick={handleRefineWithAi}
                  disabled={aiRefining}
                >
                  {aiRefining ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {aiRefining ? "Menyempurnakan..." : "Sempurnakan dengan AI"}
                </Button>
              )}

              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-xs sm:h-11"
                onClick={() => inputRef.current?.click()}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Ganti File
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function StatChip({
  label,
  value,
  active,
}: {
  label: string
  value: string
  active: boolean
}) {
  return (
    <div
      className={cn(
        "rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-1",
        active
          ? "border-emerald-200/80 dark:border-emerald-800/60 bg-background/90 text-foreground"
          : "border-border/40 bg-muted/30 text-muted-foreground"
      )}
    >
      <span className="truncate">{label}</span>
      <span className={cn("font-semibold shrink-0", active && "text-emerald-700 dark:text-emerald-400")}>
        {value}
      </span>
    </div>
  )
}
