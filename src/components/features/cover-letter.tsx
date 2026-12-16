"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  FileText, Printer, PenLine, KeyRound, Loader2, CheckCircle2, AlertCircle, X, AlertTriangle, ListChecks,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { generateCoverLetter, getApiConfig, normalizeResumeData, safeLocalGet } from "@/lib/api"
import { extractMeaningfulTokens } from "@/lib/keywords"
import { formatDateEnglish, formatTanggalIndonesia } from "@/lib/prompts"
import type { JobPosting, ResumeData } from "@/types"

// ---------- Helper deterministik (tanpa API) ----------

const SOURCE_LABELS_ID: Record<JobPosting["source"], string> = {
  linkedin: "LinkedIn",
  jobstreet: "JobStreet",
  glints: "Glints",
  company: "situs karier perusahaan",
  other: "",
}

const SOURCE_LABELS_EN: Record<JobPosting["source"], string> = {
  linkedin: "LinkedIn",
  jobstreet: "JobStreet",
  glints: "Glints",
  company: "your company careers page",
  other: "",
}

// Nama file PDF hasil print mengikuti document.title — buang karakter yang
// tidak boleh ada di nama file (pola sama dengan resume-builder).
function sanitizePdfTitle(raw: string): string {
  return raw.replace(/[/\\:*?"<>|]/g, " ").replace(/\s+/g, " ").trim()
}

// Pagar anti-surat-kosong: resume dianggap kosong bila tidak ada satu pun
// data nyata (nama, ringkasan, pengalaman, pendidikan, skill, dst).
function isResumeEmpty(r: ResumeData): boolean {
  return !(
    r.personalInfo.fullName.trim() ||
    r.summary.trim() ||
    r.experiences.length > 0 ||
    r.organizations.length > 0 ||
    r.education.length > 0 ||
    r.research.length > 0 ||
    r.skills.length > 0 ||
    r.skillGroups.length > 0 ||
    r.projects.length > 0 ||
    r.certifications.length > 0 ||
    r.achievements.length > 0 ||
    r.awards.length > 0
  )
}

function buildEffectiveJob(job: JobPosting | null, position: string, company: string): JobPosting {
  return {
    url: job?.url ?? "",
    source: job?.source ?? "other",
    companyName: company.trim() || job?.companyName || "",
    position: position.trim() || job?.position || "",
    location: job?.location ?? "",
    description: job?.description ?? "",
    keyRequirements: Array.isArray(job?.keyRequirements) ? job.keyRequirements : [],
    preferredQualifications: Array.isArray(job?.preferredQualifications) ? job.preferredQualifications : [],
    responsibilities: Array.isArray(job?.responsibilities) ? job.responsibilities : [],
    benefits: Array.isArray(job?.benefits) ? job.benefits : [],
    jobStreams: Array.isArray(job?.jobStreams) ? job.jobStreams : [],
    educationRequirements: Array.isArray(job?.educationRequirements) ? job.educationRequirements : [],
  }
}

// Turunkan huruf pertama agar kalimat menyambung natural setelah koma,
// tanpa merusak singkatan/istilah berkapital penuh (CI/CD, SQL, K3, dsb).
function lowerFirstSafe(s: string): string {
  return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s
}

function firstBulletLine(desc: string): string {
  return String(desc || "")
    .split("\n")
    .map((l) => l.trim().replace(/^[-*\u2022]\s*/, ""))
    .filter(Boolean)[0] || ""
}

function stripTrailingPeriod(s: string): string {
  return s.replace(/[.\s]+$/, "")
}

// Deteksi cepat apakah kalimat bullet ditulis dalam Bahasa Inggris (agar tidak
// menghasilkan sambungan janggal "saya Built REST API..." di surat Bahasa Indonesia).
function looksEnglishBullet(text: string): boolean {
  const englishSignals =
    /\b(?:built|developed|managed|designed|implemented|analyzed|automated|created|maintained|improved|reduced|led|coordinated|processed|verified|using|with|across|through|for|the|and)\b/gi
  const idSignals =
    /\b(?:mengelola|menyusun|membangun|membuat|menganalisis|memproses|mengkoordinasikan|mengembangkan|dengan|untuk|pada|dan|yang|dari|secara|menggunakan)\b/gi
  const enCount = (text.match(englishSignals) || []).length
  const idCount = (text.match(idSignals) || []).length
  return enCount >= 2 && enCount > idCount
}

function scoreRelevance(text: string, targetTokens: Set<string>): number {
  if (targetTokens.size === 0 || !text.trim()) return 0
  const itemTokens = extractMeaningfulTokens(text)
  let hits = 0
  for (const t of itemTokens) {
    if (targetTokens.has(t)) hits++
  }
  return hits
}

function rankByRelevance<T>(items: T[], toText: (item: T) => string, targetTokens: Set<string>): T[] {
  if (targetTokens.size === 0 || items.length <= 1) return items
  return items
    .map((item, idx) => ({ item, idx, score: scoreRelevance(toText(item), targetTokens) }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((x) => x.item)
}

function collectRankedSkills(resume: ResumeData, targetTokens: Set<string>, limit = 5): string[] {
  const raw = [
    ...(resume.skillGroups || []).flatMap((g) => g.items || []),
    ...(resume.skills || []).map((s) => s.name),
  ]
    .map((x) => x.trim())
    .filter(Boolean)
  const deduped: string[] = []
  const seen = new Set<string>()
  for (const s of raw) {
    const k = s.toLowerCase()
    if (!seen.has(k)) {
      seen.add(k)
      deduped.push(s)
    }
  }
  return rankByRelevance(deduped, (s) => s, targetTokens).slice(0, limit)
}

// Generator cover letter modern deterministik (gratis, tanpa API). Semua isi
// diambil dari data CV apa adanya, disusun dengan gaya cover letter yang
// hangat, profesional, dan mengalir (bukan gaya surat dinas kaku).
function buildManualLetter(
  resume: ResumeData,
  position: string,
  company: string,
  job: JobPosting | null,
  lang: "id" | "en",
): string {
  const pi = resume.personalInfo
  const city = pi.location ? pi.location.split(",")[0].trim() : ""
  const headline = (pi.headline ?? "").trim()
  const targetJobText = [
    position,
    ...(job?.keyRequirements || []),
    ...(job?.preferredQualifications || []),
    ...(job?.responsibilities || []),
  ].join(" ")
  const targetTokens = new Set(extractMeaningfulTokens(targetJobText))

  const rankedExperiences = rankByRelevance(
    resume.experiences,
    (e) => `${e.position} ${e.company} ${e.description}`,
    targetTokens,
  )
  const rankedOrgs = rankByRelevance(
    resume.organizations,
    (o) => `${o.position} ${o.organization} ${o.description}`,
    targetTokens,
  )
  const rankedProjects = rankByRelevance(
    resume.projects,
    (p) => `${p.name} ${p.description} ${(p.technologies || []).join(" ")}`,
    targetTokens,
  )
  const topSkills = collectRankedSkills(resume, targetTokens, 5)

  if (lang === "en") {
    const name = pi.fullName.trim() || "[Full Name from CV]"
    const role = position.trim() || "[Target Position]"
    const orgName = company.trim()
    const dateStr = formatDateEnglish(new Date())
    const sourceLabel = job?.source ? SOURCE_LABELS_EN[job.source] : ""

    const lines: string[] = []
    lines.push(city ? `${city}, ${dateStr}` : dateStr)
    lines.push("")
    lines.push(orgName ? `Dear ${orgName} Hiring Team,` : "Dear Hiring Team,")
    lines.push("")

    // Opening paragraph: warm, direct hook
    const openingParts: string[] = [
      `I am excited to apply for the ${role} position` +
        (orgName ? ` at ${orgName}` : "") +
        (sourceLabel ? `, which I came across on ${sourceLabel}` : "") +
        `.`,
    ]
    if (headline && topSkills.length > 0) {
      openingParts.push(
        `As a ${headline} with hands-on experience in ${topSkills.slice(0, 3).join(", ")}, I enjoy turning complex needs into practical results and would love to bring that focus to your team.`,
      )
    } else if (resume.summary.trim()) {
      openingParts.push(`${stripTrailingPeriod(resume.summary.trim())}.`)
    } else if (resume.education.length > 0) {
      const e = resume.education[0]
      const study = [e.degree, e.field].map((x) => x.trim()).filter(Boolean).join(" in ")
      openingParts.push(
        `With an academic background in ${study || "my field"}` +
          (e.institution ? ` from ${e.institution}` : "") +
          (topSkills.length > 0 ? ` and practical skills in ${topSkills.slice(0, 3).join(", ")}` : "") +
          `, I am eager to contribute meaningfully to this role.`,
      )
    }
    lines.push(openingParts.join(" "))
    lines.push("")

    // Body paragraph 1: concrete highlights with varied natural transitions
    const highlights: string[] = []
    for (const e of rankedExperiences) {
      if (highlights.length >= 2) break
      const detail = stripTrailingPeriod(firstBulletLine(e.description))
      const roleCtx = [e.position, e.company ? `at ${e.company}` : ""].filter(Boolean).join(" ")
      if (!roleCtx) continue
      const lead = highlights.length === 0 ? `In my role as ${roleCtx}` : `Previously as ${roleCtx}`
      if (detail) {
        highlights.push(`${lead}, I ${lowerFirstSafe(detail)}.`)
      } else {
        highlights.push(`${lead}, I took ownership of core day-to-day deliverables and team execution.`)
      }
    }
    for (const p of rankedProjects) {
      if (highlights.length >= 3) break
      const detail = stripTrailingPeriod(firstBulletLine(p.description))
      const projLabel = p.name.trim() ? `the ${p.name.trim()} project` : "a recent project"
      const lead = highlights.length === 0 ? `On ${projLabel}` : `Beyond that, on ${projLabel}`
      if (detail) {
        highlights.push(`${lead}, I ${lowerFirstSafe(detail)}.`)
      } else if (p.name.trim()) {
        const techs = (p.technologies || []).filter(Boolean)
        highlights.push(
          techs.length > 0
            ? `${lead}, I worked with ${techs.slice(0, 4).join(", ")} to deliver the solution.`
            : `${lead}, I contributed directly from planning through delivery.`,
        )
      }
    }
    for (const o of rankedOrgs) {
      if (highlights.length >= 3) break
      const detail = stripTrailingPeriod(firstBulletLine(o.description))
      const orgCtx = [o.position, o.organization ? `at ${o.organization}` : ""].filter(Boolean).join(" ")
      if (orgCtx && detail) {
        highlights.push(`Through my involvement as ${orgCtx}, I also ${lowerFirstSafe(detail)}.`)
      }
    }
    if (highlights.length > 0) {
      lines.push(highlights.join(" "))
      lines.push("")
    }

    // Body paragraph 2: skills & summary bridge
    const bridgeParts: string[] = []
    if (headline && resume.summary.trim()) {
      bridgeParts.push(`${stripTrailingPeriod(resume.summary.trim())}.`)
    }
    if (topSkills.length > 0) {
      bridgeParts.push(
        `Day to day, I work comfortably with ${topSkills.join(", ")}, and I am ready to adapt quickly to support ${orgName ? `${orgName}'s` : "your team's"} priorities.`,
      )
    }
    if (bridgeParts.length > 0) {
      lines.push(bridgeParts.join(" "))
      lines.push("")
    }

    lines.push(
      `I would welcome the chance to discuss how my background aligns with the ${role} role in an interview. Thank you for your time and consideration.`,
    )
    lines.push("")
    lines.push("Best regards,")
    lines.push("")
    lines.push(name)
    return lines.join("\n")
  }

  // Modern Indonesian cover letter (hangat, mengalir, profesional — bukan surat dinas kaku)
  const name = pi.fullName.trim() || "[Nama Lengkap sesuai CV]"
  const posisi = position.trim() || "[Posisi yang dilamar]"
  const perusahaan = company.trim()
  const tanggal = formatTanggalIndonesia(new Date())
  const sourceLabel = job?.source ? SOURCE_LABELS_ID[job.source] : ""

  const lines: string[] = []
  lines.push(city ? `${city}, ${tanggal}` : tanggal)
  lines.push("")
  lines.push(perusahaan ? `Yth. Tim Rekrutmen ${perusahaan},` : "Yth. Tim Rekrutmen,")
  lines.push("")

  // Paragraf 1: pembuka cover letter yang natural dan langsung ke nilai kandidat
  const sumberPhrase = sourceLabel ? ` yang saya temukan melalui ${sourceLabel}` : ""
  const pembukaParts: string[] = [
    `Saya tertarik melamar posisi ${posisi}` +
      (perusahaan ? ` di ${perusahaan}` : "") +
      `${sumberPhrase}.`,
  ]
  const rawSummary = resume.summary.trim()
  let usedSummaryInOpening = false

  if (headline && topSkills.length > 0) {
    pembukaParts.push(
      `Dengan latar belakang sebagai ${headline} serta pengalaman praktis menggunakan ${topSkills.slice(0, 3).join(", ")}, saya bersemangat untuk membawa kontribusi nyata bagi tim${perusahaan ? ` ${perusahaan}` : ""}.`,
    )
  } else if (rawSummary) {
    const cleanSummary = stripTrailingPeriod(rawSummary)
    pembukaParts.push(`${cleanSummary}.`)
    usedSummaryInOpening = true
  } else if (resume.education.length > 0) {
    const e = resume.education[0]
    const jurusan = [e.degree, e.field].map((x) => x.trim()).filter(Boolean).join(" ")
    pembukaParts.push(
      `Berbekal latar belakang ${jurusan || "pendidikan saya"}` +
        (e.institution ? ` dari ${e.institution}` : "") +
        (topSkills.length > 0 ? ` dan keahlian di bidang ${topSkills.slice(0, 3).join(", ")}` : "") +
        `, saya siap belajar cepat dan berkontribusi langsung pada target tim.`,
    )
  }
  lines.push(pembukaParts.join(" "))
  lines.push("")

  // Paragraf 2: highlight pengalaman, proyek, organisasi dengan transisi yang variatif & mengalir
  const cerita: string[] = []
  for (const e of rankedExperiences) {
    if (cerita.length >= 2) break
    const detail = stripTrailingPeriod(firstBulletLine(e.description))
    const roleLabel = e.position.trim() || "staf"
    const compLabel = e.company.trim()
    const roleCtx = compLabel ? `${roleLabel} di ${compLabel}` : roleLabel
    const lead = cerita.length === 0 ? `Dalam peran saya sebagai ${roleCtx}` : `Sebelumnya sebagai ${roleCtx}`
    if (!detail) {
      cerita.push(`${lead}, saya bertanggung jawab langsung atas kelancaran operasional dan target tim.`)
    } else if (looksEnglishBullet(detail)) {
      cerita.push(`${lead}, fokus utama saya meliputi ${detail}.`)
    } else {
      cerita.push(`${lead}, saya ${lowerFirstSafe(detail)}.`)
    }
  }
  for (const p of rankedProjects) {
    if (cerita.length >= 3) break
    const detail = stripTrailingPeriod(firstBulletLine(p.description))
    const projName = p.name.trim()
    if (!detail && !projName) continue
    const lead =
      cerita.length === 0
        ? projName ? `Pada proyek ${projName}` : "Pada proyek yang saya kerjakan"
        : projName ? `Selain itu, pada proyek ${projName}` : "Selain itu, pada salah satu proyek yang saya kerjakan"
    if (!detail) {
      const techs = (p.technologies || []).filter(Boolean)
      cerita.push(
        techs.length > 0
          ? `${lead}, saya memanfaatkan ${techs.slice(0, 4).join(", ")} untuk menyelesaikan kebutuhan proyek.`
          : `${lead}, saya terlibat aktif dari tahap perancangan hingga penyelesaian.`,
      )
    } else if (looksEnglishBullet(detail)) {
      cerita.push(`${lead}, saya turut menangani ${detail}.`)
    } else {
      cerita.push(`${lead}, saya juga ${lowerFirstSafe(detail)}.`)
    }
  }
  for (const o of rankedOrgs) {
    if (cerita.length >= 3) break
    const detail = stripTrailingPeriod(firstBulletLine(o.description))
    const roleLabel = o.position.trim() || "anggota"
    const orgLabel = o.organization.trim()
    const orgCtx = orgLabel ? `${roleLabel} di ${orgLabel}` : roleLabel
    if (!detail) continue
    if (looksEnglishBullet(detail)) {
      cerita.push(`Pengalaman kolaborasi tersebut juga saya perkuat sebagai ${orgCtx} dengan kontribusi pada ${detail}.`)
    } else {
      cerita.push(`Di luar itu, peran saya sebagai ${orgCtx} turut melatih saya untuk ${lowerFirstSafe(detail)}.`)
    }
  }
  if (cerita.length > 0) {
    lines.push(cerita.join(" "))
    lines.push("")
  }

  // Paragraf 3: keahlian & relevansi terhadap peran
  const penguat: string[] = []
  if (rawSummary && !usedSummaryInOpening) {
    penguat.push(`${stripTrailingPeriod(rawSummary)}.`)
  }
  if (topSkills.length > 0) {
    penguat.push(
      `Dalam keseharian kerja, saya terbiasa menggunakan ${topSkills.join(", ")}. Kombinasi pengalaman praktis dan keahlian ini membuat saya yakin dapat beradaptasi cepat serta memberi dampak positif bagi tim${perusahaan ? ` ${perusahaan}` : ""}.`,
    )
  }
  if (penguat.length > 0) {
    lines.push(penguat.join(" "))
    lines.push("")
  }

  // Penutup hangat & percaya diri
  lines.push(
    `Saya akan sangat senang jika berkesempatan berdiskusi lebih lanjut melalui wawancara mengenai bagaimana pengalaman saya dapat mendukung posisi ${posisi} ini. Terima kasih banyak atas waktu dan perhatian Bapak/Ibu.`,
  )
  lines.push("")
  lines.push("Salam hangat,")
  lines.push("")
  lines.push(name)

  return lines.join("\n")
}

// Kop surat otomatis dari header CV + info tujuan posisi & perusahaan
// (tampil di editor maupun saat dicetak ke PDF)
function CoverLetterHeader({
  resume,
  position,
  company,
  lang,
  forPrint = false,
}: {
  resume: ResumeData
  position: string
  company: string
  lang: "id" | "en"
  forPrint?: boolean
}) {
  const pi = resume.personalInfo
  const contacts = [pi.location, pi.phone && `P: ${pi.phone}`, pi.email].filter(Boolean).join(" | ")
  const links = [pi.linkedin, pi.portfolio, pi.github].filter(Boolean).join(" | ")
  const cleanPos = position.trim()
  const cleanComp = company.trim()
  if (!pi.fullName.trim() && !contacts && !links && !cleanPos && !cleanComp) return null

  return (
    <div
      className={cn(
        "cl-letterhead",
        forPrint
          ? "border-b border-gray-800 pb-2.5 mb-4"
          : "border-b border-border bg-muted/35 px-5 py-4",
      )}
    >
      <p className={cn("cl-letterhead-name font-bold tracking-tight text-gray-900", forPrint ? "text-[20px] leading-tight" : "text-lg leading-tight")}>
        {pi.fullName.trim() || "Nama Lengkap"}
      </p>
      {pi.headline?.trim() && (
        <p className={cn("cl-letterhead-headline font-semibold text-gray-700 mt-0.5", forPrint ? "text-[11px]" : "text-xs")}>
          {pi.headline.trim()}
        </p>
      )}
      {contacts && (
        <p className={cn("cl-letterhead-meta text-gray-600 mt-1", forPrint ? "text-[10px]" : "text-[11px]")}>
          {contacts}
        </p>
      )}
      {links && (
        <p className={cn("cl-letterhead-meta text-gray-500 mt-0.5", forPrint ? "text-[10px]" : "text-[11px]")}>
          {links}
        </p>
      )}
      {(cleanPos || cleanComp) && (
        <div
          className={cn(
            "cl-target-meta",
            forPrint
              ? "mt-2.5 pt-2 border-t border-gray-300 text-[10.5px] text-gray-800 space-y-0.5"
              : "mt-3 pt-2.5 border-t border-border/70 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink",
          )}
        >
          {cleanComp && (
            <p>
              <span className="font-semibold">{lang === "en" ? "To:" : "Tujuan:"}</span>{" "}
              {lang === "en" ? `${cleanComp} Hiring Team` : `Tim Rekrutmen ${cleanComp}`}
            </p>
          )}
          {cleanPos && (
            <p>
              <span className="font-semibold">{lang === "en" ? "Re:" : "Posisi:"}</span>{" "}
              {lang === "en" ? `Application for ${cleanPos}` : `Lamaran ${cleanPos}`}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

// ---------- Komponen ----------

export function CoverLetter() {
  const [resume, setResume] = useState<ResumeData | null>(null)
  const [job, setJob] = useState<JobPosting | null>(null)
  const [position, setPosition] = useState("")
  const [company, setCompany] = useState("")
  const [letterLang, setLetterLang] = useState<"id" | "en">("id")
  const [letter, setLetter] = useState("")
  const [loading, setLoading] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [needsApiHelp, setNeedsApiHelp] = useState(false)
  const [hasApiKey, setHasApiKey] = useState(false)
  const [showOverwriteConfirm, setShowOverwriteConfirm] = useState(false)
  const [toast, setToast] = useState<{ show: boolean; message: string; type: "success" | "error" }>({ show: false, message: "", type: "success" })
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const lastAutoLetterRef = useRef<string | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = (message: string, type: "success" | "error" = "success") => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ show: true, message, type })
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null
      setToast({ show: false, message: "", type: "success" })
    }, 3500)
  }

  useEffect(() => {
    // Muat CV + hasil analisis lowongan dari localStorage (sumber sama dengan builder).
    const loadResume = () => {
      const raw = safeLocalGet("resume_data")
      if (raw) {
        try { setResume(normalizeResumeData(JSON.parse(raw))) } catch {}
      } else {
        setResume(null)
      }
      const storedLang = safeLocalGet("resume_lang")
      if (storedLang === "id" || storedLang === "en") setLetterLang(storedLang)
    }
    const loadJob = () => {
      const jobRaw = safeLocalGet("job_analysis")
      if (jobRaw) {
        try {
          const parsed = JSON.parse(jobRaw) as JobPosting
          if (parsed && typeof parsed === "object") {
            setJob(parsed)
            if (parsed.position) setPosition((prev) => prev || parsed.position)
            if (parsed.companyName) setCompany((prev) => prev || parsed.companyName)
          }
        } catch {}
      } else {
        setJob(null)
      }
    }
    loadResume()
    loadJob()

    const checkApi = () => setHasApiKey(!!getApiConfig())
    checkApi()

    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === "resume_data" || e.key === "resume_lang") loadResume()
      if (!e.key || e.key === "job_analysis") loadJob()
      if (!e.key || e.key === "api_config") checkApi()
    }

    window.addEventListener("resume_data_updated", loadResume)
    window.addEventListener("resume_data_saved", loadResume)
    window.addEventListener("job_analysis_updated", loadJob)
    window.addEventListener("api_config_changed", checkApi)
    window.addEventListener("storage", onStorage)
    return () => {
      window.removeEventListener("resume_data_updated", loadResume)
      window.removeEventListener("resume_data_saved", loadResume)
      window.removeEventListener("job_analysis_updated", loadJob)
      window.removeEventListener("api_config_changed", checkApi)
      window.removeEventListener("storage", onStorage)
    }
  }, [])

  // Sinkronkan posisi, perusahaan, dan bahasa secara live bila isi surat masih
  // berupa draf otomatis (belum disunting manual) atau masih menyisakan placeholder.
  useEffect(() => {
    if (!resume || !letter.trim()) return
    if (lastAutoLetterRef.current !== null && letter === lastAutoLetterRef.current) {
      const updated = buildManualLetter(resume, position, company, job, letterLang)
      if (updated !== letter) {
        lastAutoLetterRef.current = updated
        setLetter(updated)
      }
      return
    }
    const cleanPos = position.trim()
    if (cleanPos && (letter.includes("[Posisi yang dilamar]") || letter.includes("[Target Position]"))) {
      setLetter((prev) =>
        prev
          .replace(/\[Posisi yang dilamar\]/g, cleanPos)
          .replace(/\[Target Position\]/g, cleanPos),
      )
    }
  }, [position, company, letterLang, resume, job, letter])

  // Auto-grow textarea mengikuti tinggi isi sampai batas nyaman, lalu scroll aktif.
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 320), 560)}px`
  }, [letter])

  const hasResume = !!resume && !isResumeEmpty(resume)
  const wordCount = letter.trim() ? letter.trim().split(/\s+/).filter(Boolean).length : 0

  const handleGenerateAi = async () => {
    setNeedsApiHelp(false)
    const config = getApiConfig()
    if (!config) {
      setNeedsApiHelp(true)
      return
    }
    if (!resume || isResumeEmpty(resume)) {
      showToast("Isi CV-mu dulu di builder, lalu surat lamaran bisa dibuat.", "error")
      return
    }
    setLoading(true)
    const isRewrite = letter.trim().length > 0
    try {
      const effectiveJob = buildEffectiveJob(job, position, company)
      const text = await generateCoverLetter(resume, effectiveJob, letterLang, isRewrite ? letter.trim() : undefined)
      lastAutoLetterRef.current = null
      setLetter(text)
      showToast(
        isRewrite
          ? "Surat lamaran berhasil ditulis ulang oleh AI agar lebih natural & meyakinkan."
          : "Surat lamaran berhasil dibuat AI. Periksa dan sesuaikan bila perlu."
      )
    } catch (err: any) {
      const msg = String(err?.message || "kesalahan tak diketahui")
      if (msg.startsWith("API belum dikonfigurasi")) setNeedsApiHelp(true)
      showToast(`Gagal: ${msg}`, "error")
    } finally {
      setLoading(false)
    }
  }

  const applyManualLetter = () => {
    setShowOverwriteConfirm(false)
    if (!resume || isResumeEmpty(resume)) {
      showToast("Isi CV-mu dulu di builder, lalu kerangka surat bisa dibuat.", "error")
      return
    }
    const generated = buildManualLetter(resume, position, company, job, letterLang)
    lastAutoLetterRef.current = generated
    setLetter(generated)
    showToast("Kerangka surat dibuat dari data CV. Silakan sesuaikan redaksinya.")
  }

  const handleManualLetter = () => {
    if (letter.trim().length > 0) {
      setShowOverwriteConfirm(true)
      return
    }
    applyManualLetter()
  }

  // Print mengikuti pola resume-builder: clone node surat yang dirender rapi
  // (#cover-letter-print), append ke body, ganti document.title, window.print().
  const handlePrint = () => {
    if (!letter.trim()) {
      showToast("Belum ada isi surat untuk dicetak.", "error")
      return
    }
    const source = document.getElementById("cover-letter-print")
    if (!source) return
    setPrinting(true)
    const prevTitle = document.title
    const htmlEl = document.documentElement
    const hadDarkClass = htmlEl.classList.contains("dark")
    try {
      const clone = source.cloneNode(true) as HTMLElement
      clone.id = "cover-letter-print"
      clone.removeAttribute("aria-hidden")
      clone.style.position = "absolute"
      clone.style.left = "0"
      clone.style.top = "0"
      clone.style.width = "100%"
      clone.style.background = "white"
      clone.style.zIndex = "99999"
      document.body.appendChild(clone)
      if (hadDarkClass) htmlEl.classList.remove("dark")

      const titleParts = [
        resume?.personalInfo.fullName?.trim() || "Cover Letter",
        letterLang === "en" ? "Cover Letter" : "Surat Lamaran",
        position.trim(),
        company.trim(),
      ].filter(Boolean)
      document.title = sanitizePdfTitle(titleParts.join(" - "))
      window.print()

      setTimeout(() => {
        if (clone.parentNode) clone.parentNode.removeChild(clone)
        setPrinting(false)
      }, 500)
    } catch (err) {
      showToast("Gagal mencetak: " + (err instanceof Error ? err.message : "kesalahan tak diketahui"), "error")
      setPrinting(false)
    } finally {
      document.title = prevTitle
      if (hadDarkClass) htmlEl.classList.add("dark")
    }
  }

  return (
    <section id="surat-lamaran" className="bg-white py-20 md:py-28">
      {toast.show && (
        <div
          role={toast.type === "error" ? "alert" : "status"}
          className="fixed top-20 right-4 z-[100] flex items-start gap-3 pl-3 pr-5 py-3 rounded-xl shadow-lift border border-border bg-white text-ink max-w-sm animate-[toast-in_220ms_ease-out]"
        >
          <div className={cn(
            "p-2 rounded-lg text-white shrink-0",
            toast.type === "success" ? "bg-success" : "bg-danger"
          )}>
            {toast.type === "success" ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : <AlertCircle className="w-4 h-4" aria-hidden="true" />}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink">
              {toast.type === "success" ? "Berhasil" : "Gagal"}
            </p>
            <p className="text-sm leading-snug mt-0.5 text-ink-secondary">{toast.message}</p>
          </div>
        </div>
      )}

      {showOverwriteConfirm && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0F1E36]/60 p-4 animate-[overlay-in_180ms_ease-out]"
          onClick={() => setShowOverwriteConfirm(false)}
        >
          <div
            className="relative w-full max-w-md rounded-xl bg-white border border-border shadow-lift p-6 animate-[modal-in_200ms_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowOverwriteConfirm(false)}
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
                <h3 className="font-display text-lg font-semibold text-ink">Tulis ulang kerangka? Isi sekarang akan diganti.</h3>
                <p className="text-sm text-ink-secondary mt-1">
                  Kerangka baru disusun ulang dari data CV terbaru. Isi surat yang kamu tulis sekarang tidak bisa dikembalikan.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 mt-5">
              <Button variant="outline" className="flex-1" onClick={() => setShowOverwriteConfirm(false)}>
                Batal
              </Button>
              <Button className="flex-1 gap-2" onClick={applyManualLetter}>
                <FileText className="w-4 h-4" aria-hidden="true" />
                Ya, Tulis Ulang
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="container max-w-4xl">
        <div className="border-t border-border pt-4 mb-10 max-w-3xl">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-sm font-semibold tabular-nums text-[#1565C0]">08</span>
            <h2 className="font-display text-3xl md:text-4xl font-bold tracking-[-0.02em] text-balance">
              Surat Lamaran
            </h2>
          </div>
          <p className="mt-3 max-w-[62ch] text-[17px] leading-relaxed text-ink-secondary">
            Lampiran wajib bersama CV. Isi otomatis dari CV dan lowongan kamu.
          </p>
          <p className="mt-3 text-sm">
            <Link
              href="/contoh-surat-lamaran"
              className="font-semibold text-[#1565C0] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm"
            >
              Lihat panduan &amp; contoh surat lamaran
            </Link>
          </p>
        </div>

        {!hasResume ? (
          <Card className="border-dashed bg-muted">
            <CardContent className="py-10 text-center space-y-4">
              <div className="flex justify-center">
                <div className="p-3 rounded-lg bg-white border border-border text-muted-foreground">
                  <FileText className="w-6 h-6" aria-hidden="true" />
                </div>
              </div>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Isi CV-mu dulu di builder di atas, lalu surat lamaran terisi otomatis.
              </p>
              <Button
                variant="outline"
                className="gap-2 bg-white"
                onClick={() => document.getElementById("builder")?.scrollIntoView({ behavior: "smooth" })}
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
                Isi CV Sekarang
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <FileText className="w-5 h-5 text-primary" aria-hidden="true" />
                  Surat Lamaran
                </CardTitle>
                <div className="inline-flex rounded-lg border border-border bg-muted p-1 text-xs" role="group" aria-label="Bahasa surat lamaran">
                  <button
                    type="button"
                    onClick={() => setLetterLang("id")}
                    aria-pressed={letterLang === "id"}
                    className={cn(
                      "px-2.5 py-1 rounded-md font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                      letterLang === "id"
                        ? "bg-white text-ink shadow-card"
                        : "text-ink-secondary hover:text-ink",
                    )}
                  >
                    Indonesia
                  </button>
                  <button
                    type="button"
                    onClick={() => setLetterLang("en")}
                    aria-pressed={letterLang === "en"}
                    className={cn(
                      "px-2.5 py-1 rounded-md font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                      letterLang === "en"
                        ? "bg-white text-ink shadow-card"
                        : "text-ink-secondary hover:text-ink",
                    )}
                  >
                    English
                  </button>
                </div>
              </div>
              <CardDescription>
                {job
                  ? "Menggunakan data CV kamu dan persyaratan dari analisis lowongan di atas."
                  : "Menggunakan data CV kamu. Analisis lowongan dulu agar surat menyesuaikan persyaratannya."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {needsApiHelp && (
                <div className="p-4 rounded-xl bg-secondary border border-border space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-lg bg-white border border-border text-primary shrink-0">
                      <PenLine className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        Surat dengan AI butuh Mesin AI
                      </p>
                      <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                        Atur di bagian Mesin AI (10 menit, ada panduan) atau buat kerangka manual gratis.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Button
                      variant="outline"
                      className="flex-1 gap-2 bg-white"
                      onClick={() => document.getElementById("api-settings")?.scrollIntoView({ behavior: "smooth" })}
                    >
                      <KeyRound className="w-4 h-4" aria-hidden="true" />
                      Atur Mesin AI
                    </Button>
                    <Button className="flex-1 gap-2" onClick={applyManualLetter}>
                      <FileText className="w-4 h-4" aria-hidden="true" />
                      Buat Kerangka Manual
                    </Button>
                  </div>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="cl-position">Posisi yang dilamar</Label>
                  <Input
                    id="cl-position"
                    placeholder="cth. Admin Marketing"
                    value={position}
                    onChange={(e) => setPosition(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cl-company">Nama perusahaan</Label>
                  <Input
                    id="cl-company"
                    placeholder="cth. PT Maju Jaya"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="cl-letter">Isi cover letter</Label>
                  <span className={cn(
                    "text-xs tabular-nums",
                    wordCount === 0 ? "text-muted-foreground" : wordCount < 180 ? "text-warning-text" : "text-success"
                  )}>
                    {wordCount > 0 ? `${wordCount} kata (ideal 220-320)` : "Belum ada isi"}
                  </span>
                </div>
                <div className="rounded-xl border border-input bg-white overflow-hidden focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
                  {resume && <CoverLetterHeader resume={resume} position={position} company={company} lang={letterLang} />}
                  <textarea
                    id="cl-letter"
                    ref={textareaRef}
                    value={letter}
                    onChange={(e) => setLetter(e.target.value)}
                    placeholder="Klik salah satu tombol di bawah untuk membuat cover letter, atau tulis sendiri di sini. Kop surat di atas otomatis ikut tercetak saat simpan PDF."
                    className="w-full min-h-[320px] max-h-[560px] bg-white px-5 py-4 text-sm leading-relaxed placeholder:text-muted-foreground focus-visible:outline-none resize-y overflow-y-auto"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <Button onClick={handleGenerateAi} disabled={loading} className="flex-1 gap-2">
                  {loading ? (
                    <><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> {letter.trim() ? "Menulis ulang..." : "Menulis surat..."}</>
                  ) : (
                    <><PenLine className="w-4 h-4" aria-hidden="true" /> {hasApiKey && letter.trim() ? "Tulis Ulang dengan AI" : "Tulis dengan AI"}</>
                  )}
                </Button>
                <Button onClick={handleManualLetter} variant="outline" disabled={loading} className="flex-1 gap-2">
                  <ListChecks className="w-4 h-4" aria-hidden="true" />
                  Buat Kerangka Manual
                </Button>
                <Button
                  onClick={handlePrint}
                  variant="outline"
                  disabled={printing || !letter.trim()}
                  className="flex-1 gap-2"
                >
                  {printing ? (
                    <><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Menyiapkan...</>
                  ) : (
                    <><Printer className="w-4 h-4" aria-hidden="true" /> Cetak / Simpan PDF</>
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {hasApiKey
                  ? "Mesin AI aktif. AI bisa menulis surat yang lebih natural & persuasif dari awal, atau menulis ulang kerangka manual agar redaksinya lebih rapi. Semua fakta tetap berasal dari CV kamu."
                  : "Semua fakta di surat diambil dari data CV kamu, tidak ada pengalaman yang dikarang. Aktifkan Mesin AI jika ingin redaksi ditulis ulang lebih natural menyesuaikan lowongan."}
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Node tersembunyi yang di-clone saat print: kop surat dari header CV +
          isi cover letter modern, hitam putih ATS-safe (styling di globals.css). */}
      <div id="cover-letter-print" className="hidden" aria-hidden="true">
        {resume && <CoverLetterHeader resume={resume} position={position} company={company} lang={letterLang} forPrint />}
        <div className="cl-letter-body" style={{ whiteSpace: "pre-wrap" }}>{letter}</div>
      </div>
    </section>
  )
}
