import type {
  ResumeAward,
  ResumeData,
  ResumeEducation,
  ResumeExperience,
  ResumeOrganization,
  ResumePersonalInfo,
  ResumeProject,
  ResumeResearch,
  ResumeSkillGroup,
} from "@/types"
import {
  cleanBulletLine,
  cleanGpa,
  cleanPhone,
  detectResumeLanguage,
  hasLeadingBullet,
  isPlaceholderProjectUrl,
  isPresentToken,
  normalizeDateToYearMonth,
  normalizeDisplayUrl,
  normalizeProjectUrl,
  normalizeResumeFields,
  parseMonthYear,
  repairPdfArtifacts,
  repairTrackedText,
} from "./cv-normalizer"
import { repairFragmentedWords } from "./text-repair"

// ---------------------------------------------------------------------------
// Shared Extraction Document Types (pure TS, zero DOM dependencies)
// ---------------------------------------------------------------------------

export interface SpatialSpan {
  text: string
  x: number
  y: number
  width: number
  fontSize: number
  isBold?: boolean
  isItalic?: boolean
  linkUrl?: string
}

export interface ExtractedLine {
  page: number
  y: number
  leftText: string
  rightText: string
  text: string
  fontSize: number
  isBold: boolean
  isItalic: boolean
  isBullet: boolean
  links: Array<{ text: string; url: string }>
  xStart: number
}

export interface ExtractedDocument {
  lines: ExtractedLine[]
  rawText: string
  pageCount: number
  method: "pdf-text" | "pdf-ocr" | "image-ocr" | "docx" | "text"
  durationMs: number
}

export type SectionId =
  | "summary"
  | "experiences"
  | "organizations"
  | "projects"
  | "education"
  | "research"
  | "skills"
  | "awards"
  | "languages"

export interface ParsedCvResult {
  data: ResumeData
  detectedLang: "en" | "id"
  confidence: number
  sectionHits: SectionId[]
  warnings: string[]
}

// ---------------------------------------------------------------------------
// Section Classification Dictionary (EN + ID + LolosCV + External Aliases)
// ---------------------------------------------------------------------------

const SECTION_ALIASES: Record<SectionId, string[]> = {
  summary: [
    "summary",
    "professional summary",
    "executive summary",
    "career summary",
    "profile",
    "professional profile",
    "personal profile",
    "about",
    "about me",
    "objective",
    "career objective",
    "ringkasan",
    "ringkasan profesional",
    "profil",
    "profil singkat",
    "profil profesional",
    "tentang saya",
  ],
  experiences: [
    "professional experience",
    "work experience",
    "experience",
    "experiences",
    "employment history",
    "employment",
    "career history",
    "work history",
    "relevant experience",
    "internship experience",
    "industry experience",
    "pengalaman profesional",
    "pengalaman kerja",
    "pengalaman",
    "riwayat pekerjaan",
    "riwayat karir",
    "riwayat karier",
  ],
  organizations: [
    "organizations",
    "organization",
    "organizational experience",
    "organization experience",
    "leadership",
    "leadership experience",
    "leadership & activities",
    "volunteering",
    "volunteer experience",
    "extracurricular",
    "extracurricular activities",
    "campus involvement",
    "activities",
    "organisasi",
    "pengalaman organisasi",
    "kepemimpinan",
    "kegiatan organisasi",
    "relawan",
  ],
  projects: [
    "selected projects",
    "projects",
    "key projects",
    "notable projects",
    "personal projects",
    "academic projects",
    "technical projects",
    "project experience",
    "portfolio",
    "proyek pilihan",
    "proyek",
    "daftar proyek",
    "pengalaman proyek",
    "portofolio",
  ],
  education: [
    "education",
    "academic background",
    "educational background",
    "academic qualifications",
    "pendidikan",
    "riwayat pendidikan",
    "latar belakang pendidikan",
  ],
  research: [
    "research",
    "research experience",
    "publications",
    "research & publications",
    "academic research",
    "penelitian",
    "pengalaman penelitian",
    "riset",
    "publikasi",
    "riset & publikasi",
  ],
  skills: [
    "skills",
    "technical skills",
    "core competencies",
    "competencies",
    "tech stack",
    "technical stack",
    "technologies",
    "skills & tools",
    "skills & technologies",
    "expertise",
    "areas of expertise",
    "keahlian",
    "keterampilan",
    "kemampuan",
    "keahlian teknis",
    "kompetensi",
  ],
  awards: [
    "awards & certifications",
    "awards and certifications",
    "awards & honors",
    "awards and honors",
    "honors & awards",
    "honors and awards",
    "awards",
    "honors",
    "achievements",
    "honors & achievements",
    "awards & achievements",
    "certifications",
    "certificates",
    "licenses & certifications",
    "licenses and certifications",
    "certifications & awards",
    "courses & certifications",
    "penghargaan & sertifikasi",
    "penghargaan dan sertifikasi",
    "penghargaan",
    "sertifikasi",
    "prestasi",
    "prestasi & penghargaan",
    "lisensi & sertifikasi",
  ],
  languages: [
    "languages",
    "language",
    "language proficiency",
    "language skills",
    "bahasa",
    "kemampuan bahasa",
    "penguasaan bahasa",
  ],
}

const HEADING_LOOKUP = new Map<string, SectionId>()
for (const [section, aliases] of Object.entries(SECTION_ALIASES) as Array<
  [SectionId, string[]]
>) {
  for (const alias of aliases) {
    HEADING_LOOKUP.set(alias, section)
  }
}

const CERT_ONLY_HEADINGS = new Set([
  "certifications",
  "certificates",
  "licenses & certifications",
  "licenses and certifications",
  "courses & certifications",
  "sertifikasi",
  "lisensi & sertifikasi",
])

function normalizeHeadingKey(raw: string): string {
  return repairTrackedText(raw)
    .toLowerCase()
    .replace(/^[•●▪▸‣◦·\-–—|:\s]+/, "")
    .replace(/[:\-–—|\s]+$/, "")
    .replace(/\s+/g, " ")
    .trim()
}

function classifySectionHeading(
  line: ExtractedLine
): { section: SectionId; certOnly: boolean } | null {
  if (line.isBullet) return null
  // Lines with a colon followed by content (e.g. "Languages: Python, Go") are NOT headings
  const trimmed = line.text.trim()
  if (!trimmed || trimmed.length > 64) return null
  if (/:\s+\S/.test(trimmed)) return null

  const key = normalizeHeadingKey(trimmed)
  if (!key || key.split(" ").length > 6) return null

  const hit = HEADING_LOOKUP.get(key)
  if (hit) {
    return { section: hit, certOnly: CERT_ONLY_HEADINGS.has(key) }
  }
  return null
}

// ---------------------------------------------------------------------------
// Date & Noise Regex Helpers
// ---------------------------------------------------------------------------

const MONTH_TOKEN_PATTERN =
  "(?:Jan(?:uary|uari)?|Feb(?:ruary|ruari)?|Peb(?:ruari)?|Mar(?:ch|et)?|Apr(?:il)?|May|Mei|Jun(?:e|i)?|Jul(?:y|i)?|Aug(?:ust)?|Agu(?:st|stus)?|Sep(?:t|tember)?|Oct(?:ober)?|Okt(?:ober)?|Nov(?:ember)?|Nop(?:ember)?|Dec(?:ember)?|Des(?:ember)?)"

const SINGLE_DATE_TOKEN_PATTERN = `(?:${MONTH_TOKEN_PATTERN}\\.?,?\\s+(?:19|20)\\d{2}|(?:0?[1-9]|1[0-2])[-/.](?:19|20)\\d{2}|(?:19|20)\\d{2}[-/.](?:0?[1-9]|1[0-2])|(?:19|20)\\d{2})`

const END_DATE_TOKEN_PATTERN = `(?:${SINGLE_DATE_TOKEN_PATTERN}|Present|Now|Current|Currently|Ongoing|To\\s+Date|Sekarang|Saat\\s+ini|Kini)`

const DATE_RANGE_RE = new RegExp(
  `(${SINGLE_DATE_TOKEN_PATTERN})\\s*(?:[-–—~]|\\bto\\b|\\bs\\/?d\\b|\\bsampai\\b)\\s*(${END_DATE_TOKEN_PATTERN})(?:\\s*\\((?:expected|diharapkan)\\))?`,
  "i"
)

const STANDALONE_MONTH_YEAR_RE = new RegExp(
  `^\\(?(${MONTH_TOKEN_PATTERN}\\.?,?\\s+(?:19|20)\\d{2}|(?:0?[1-9]|1[0-2])[-/.](?:19|20)\\d{2}|(?:19|20)\\d{2}[-/.](?:0?[1-9]|1[0-2]))\\)?$`,
  "i"
)

const STANDALONE_YEAR_RE = /^\(?((?:19|20)\d{2})\)?$/

const PRINT_CHROME_RE =
  /^(?:\d+\s*\/\s*\d+|https?:\/\/(?:www\.)?loloscv[\w.-]*\/\S*|\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?:\s*[AP]M)?|about:blank)$/i

interface DateRangeMatch {
  startDate: string
  endDate: string
  current: boolean
  matchedText: string
  remainder: string
}

function extractDateRange(raw: string): DateRangeMatch | null {
  const s = repairPdfArtifacts(raw).trim()
  if (!s) return null
  const m = s.match(DATE_RANGE_RE)
  if (!m) return null
  const startRaw = m[1]
  const endRaw = m[2]
  const current = isPresentToken(endRaw)
  const startDate = normalizeDateToYearMonth(startRaw)
  const endDate = current ? "" : normalizeDateToYearMonth(endRaw)
  const before = s.slice(0, m.index ?? 0).trim()
  const after = s.slice((m.index ?? 0) + m[0].length).trim()
  const remainder = [before, after]
    .filter(Boolean)
    .join(" ")
    .replace(/^[\s|•·\-–—,]+|[\s|•·\-–—,]+$/g, "")
    .trim()
  return {
    startDate,
    endDate,
    current,
    matchedText: m[0],
    remainder,
  }
}

function isStandaloneDateLine(line: ExtractedLine): string | null {
  const txt = repairPdfArtifacts(line.text).trim()
  if (!txt || line.isBullet) return null
  if (DATE_RANGE_RE.test(txt)) return null
  if (STANDALONE_MONTH_YEAR_RE.test(txt) || STANDALONE_YEAR_RE.test(txt)) {
    return txt.replace(/^[(\[]+|[)\]]+$/g, "").trim()
  }
  return null
}

// ---------------------------------------------------------------------------
// Text-to-ExtractedLine Adapter (for raw / OCR / plain-text input)
// ---------------------------------------------------------------------------

const INLINE_LINK_RE = /\s*\[link:\s*(https?:\/\/[^\]\s]+)\]/gi

function stringToExtractedLines(rawText: string): ExtractedLine[] {
  const rawLines = rawText.replace(/\r\n?/g, "\n").split("\n")
  const out: ExtractedLine[] = []
  let y = 0

  for (const raw of rawLines) {
    const cleaned = repairPdfArtifacts(raw)
    if (!cleaned.trim()) {
      y += 8
      continue
    }

    const links: Array<{ text: string; url: string }> = []
    const withoutInlineLinks = cleaned.replace(INLINE_LINK_RE, (_, url: string) => {
      links.push({ text: "", url: url.trim() })
      return ""
    })

    // Extract markdown links [label](https://...)
    const withoutMdLinks = withoutInlineLinks.replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      (_, label: string, url: string) => {
        links.push({ text: label.trim(), url: url.trim() })
        return label
      }
    )

    const trimmed = repairFragmentedWords(withoutMdLinks.trim())
    if (!trimmed || PRINT_CHROME_RE.test(trimmed)) {
      y += 12
      continue
    }

    const bullet = hasLeadingBullet(trimmed)
    let leftText = trimmed
    let rightText = ""

    // Split wide tab or multi-space columns (common in layout-preserved rawText)
    const tabSplit = trimmed.split(/\t+|\s{3,}/)
    if (tabSplit.length >= 2) {
      const candidateRight = tabSplit[tabSplit.length - 1].trim()
      const candidateLeft = tabSplit.slice(0, -1).join(" ").trim()
      if (
        candidateLeft &&
        candidateRight &&
        (DATE_RANGE_RE.test(candidateRight) ||
          STANDALONE_MONTH_YEAR_RE.test(candidateRight) ||
          STANDALONE_YEAR_RE.test(candidateRight) ||
          looksLikeLocation(candidateRight))
      ) {
        leftText = candidateLeft
        rightText = candidateRight
      }
    }

    out.push({
      page: 1,
      y,
      leftText,
      rightText,
      text: rightText ? `${leftText} ${rightText}` : leftText,
      fontSize: 10,
      isBold: false,
      isItalic: false,
      isBullet: bullet,
      links,
      xStart: bullet ? 24 : 12,
    })
    y += 14
  }
  return out
}

// ---------------------------------------------------------------------------
// Linguistic & Structural Heuristics (Location, Company, Role, Action Verbs)
// ---------------------------------------------------------------------------

const LOCATION_CUES_RE =
  /\b(?:indonesia|south\s+korea|korea|singapore|malaysia|japan|united\s+states|usa|uk|united\s+kingdom|germany|australia|netherlands|canada|india|china|taiwan|vietnam|thailand|philippines|jakarta|bandung|yogyakarta|jogja|surabaya|semarang|malang|medan|makassar|bali|denpasar|tangerang|bekasi|depok|bogor|solo|surakarta|palembang|balikpapan|jawa\s+(?:barat|tengah|timur)|dki\s+jakarta|diy|remote|on-?site|hybrid|contract|wfo|wfh)\b/i

const KNOWN_TRAILING_LOCATION_RE =
  /\s+((?:South\s+Korea|Indonesia|Singapore|Malaysia|Japan|United\s+States|USA|UK|Germany|Australia|Netherlands|Jakarta(?:\s+(?:Selatan|Pusat|Barat|Timur|Utara))?|Bandung|Yogyakarta|Jogja|Surabaya|Semarang|Malang|Medan|Bali|Tangerang|Bekasi|Depok|Bogor|Remote|Hybrid|On-?site)(?:,\s*[A-Za-z.-]+(?:\s+[A-Za-z.-]+){0,2})?(?:\s*\((?:Remote|On-?site|Onsite|Hybrid|Contract|Full-?time|Part-?time|Freelance|Intern(?:ship)?|WFO|WFH)\))?)$/

const GENERIC_TRAILING_LOCATION_RE =
  /\s+([A-Z][a-z]+,\s*(?:Indonesia|Singapore|Malaysia|South\s+Korea|USA|UK|Japan|Australia|Germany|Netherlands|Jawa\s+\w+|DKI\s+Jakarta|DIY)(?:\s*\([^)]{2,20}\))?)$/

const COMPANY_CUES_RE =
  /\b(?:pt\.?\s+|cv\.?\s+|co\.,?\s*ltd\.?|ltd\.?|inc\.?|corp\.?|llc|pte\.?\s*ltd\.?|tbk\.?|sdn\.?\s*bhd\.?|gmbh|b\.v\.|studio|labs?|solutions|systems|technologies|technology|teknologi|digital|agency|consulting|group|bank|data\s+unit|foundation|yayasan|kementerian|ministry|university|universitas|institute|institut|academy|center|centre)\b/i

const ROLE_CUES_RE =
  /\b(?:engineer|developer|intern(?:ship)?|specialist|manager|lead|leader|analyst|scientist|architect|designer|consultant|director|coordinator|officer|staff|head|president|vice\s+president|chair(?:man|person)?|secretary|treasurer|member|volunteer|mentor|instructor|assistant|researcher|fellow|founder|co-founder|cto|ceo|vp|full[\s-]?stack|back[\s-]?end|front[\s-]?end|devops|mlops|qa|product|software|machine\s+learning|data|mobile|cloud|security|ui\/ux)\b/i

const ABBREV_END_RE =
  /(?:\b(?:co|ltd|inc|corp|pte|tbk|dr|mr|ms|mrs|prof|jr|sr|st|jl|no|vs|e\.g|i\.e))\.$/i

const ACTION_VERB_START_RE =
  /^(?:Built|Engineered|Researched|Developed|Designed|Implemented|Created|Architected|Deployed|Led|Managed|Optimized|Reduced|Improved|Increased|Automated|Integrated|Trained|Evaluated|Collaborated|Maintained|Migrated|Refactored|Delivered|Launched|Established|Conducted|Analyzed|Streamlined|Spearheaded|Mentored|Coordinated|Containerized|Productionized|Benchmarked|Fine-tuned|Processed|Constructed|Formulated|Authored|Published|Configured|Monitored|Validated|Verified|Tested|Shipped|Scaled|Operated|Orchestrated|Extracted|Parsed|Trained|Curated|Annotated|Achieved|Drove|Owned|Supported|Assisted|Executed|Produced|Prepared|Presented|Directed|Supervised|Oversaw|Facilitated|Membangun|Mengembangkan|Merancang|Mengimplementasikan|Mengelola|Memimpin|Meningkatkan|Mengoptimalkan|Mengurangi|Membuat|Menyusun|Mengintegrasikan|Melakukan|Menganalisis|Mendukung|Membantu|Menjalankan|Mengotomatisasi|Melatih|Mengevaluasi|Berhasil|Mencapai)\b/

const CONTINUATION_DETERMINER_RE =
  /^(?:The|This|That|These|Those|It|Its|They|Their|Additionally|Furthermore|Moreover|However|Meanwhile|Also|In\s+addition|As\s+a\s+result|Hal\s+ini|Selain\s+itu)\b/

function looksLikeLocation(text: string): boolean {
  const s = text.trim()
  if (!s || s.length > 70) return false
  if (LOCATION_CUES_RE.test(s)) return true
  if (/\((?:remote|on-?site|hybrid|contract|full-?time|part-?time)\)$/i.test(s)) {
    return true
  }
  return false
}

function looksLikeCompany(text: string): boolean {
  const s = text.trim()
  if (!s || s.length > 90) return false
  return COMPANY_CUES_RE.test(s)
}

function looksLikeRole(text: string): boolean {
  const s = text.trim()
  if (!s || s.length > 100) return false
  return ROLE_CUES_RE.test(s)
}

function endsWithSentencePeriod(text: string): boolean {
  const s = text.trim()
  if (!s) return false
  if (ABBREV_END_RE.test(s)) return false
  return /[.!?]$/.test(s)
}

function splitTrailingLocation(text: string): { main: string; location: string } {
  // Never split a line that is already a standalone location (e.g. "Yogyakarta, Indonesia")
  if (looksLikeLocation(text) && !looksLikeRole(text) && !looksLikeCompany(text)) {
    return { main: text.trim(), location: "" }
  }
  const known = text.match(KNOWN_TRAILING_LOCATION_RE)
  if (known && known.index && known.index > 3) {
    const main = text.slice(0, known.index).trim()
    if (!main.endsWith(",")) {
      return { main, location: known[1].trim() }
    }
  }
  const generic = text.match(GENERIC_TRAILING_LOCATION_RE)
  if (generic && generic.index && generic.index > 3) {
    const main = text.slice(0, generic.index).trim()
    if (!main.endsWith(",")) {
      return { main, location: generic[1].trim() }
    }
  }
  return { main: text.trim(), location: "" }
}

// ---------------------------------------------------------------------------
// Bullet Merging Engine (Spatial Explicit Bullets + Raw OCR Continuation)
// ---------------------------------------------------------------------------

function joinWrappedBullets(lines: ExtractedLine[]): string {
  if (lines.length === 0) return ""
  const hasExplicitBullets = lines.some((l) => l.isBullet)
  const maxLen = Math.max(...lines.map((l) => l.text.trim().length), 40)

  const bullets: string[] = []
  let prevRawLen = 0
  let prevRawText = ""

  for (const line of lines) {
    const raw = line.text.trim()
    if (!raw) continue
    const cleaned = cleanBulletLine(raw)
    if (!cleaned) continue

    if (hasExplicitBullets) {
      if (line.isBullet || bullets.length === 0) {
        bullets.push(cleaned)
      } else {
        bullets[bullets.length - 1] = mergeWrappedText(
          bullets[bullets.length - 1],
          cleaned
        )
      }
    } else {
      // Raw OCR without bullet glyphs: detect sentence boundaries & action verbs
      if (bullets.length === 0) {
        bullets.push(cleaned)
      } else {
        const prevEnded = endsWithSentencePeriod(prevRawText)
        const startsUpper = /^[A-Z]/.test(cleaned)
        const isActionStart = ACTION_VERB_START_RE.test(cleaned)
        const isContinuationDet = CONTINUATION_DETERMINER_RE.test(cleaned)
        const prevWasShort = prevRawLen < maxLen * 0.9

        if (
          prevEnded &&
          startsUpper &&
          !isContinuationDet &&
          (isActionStart || prevWasShort)
        ) {
          bullets.push(cleaned)
        } else {
          bullets[bullets.length - 1] = mergeWrappedText(
            bullets[bullets.length - 1],
            cleaned
          )
        }
      }
    }

    prevRawLen = raw.length
    prevRawText = raw
  }

  return bullets.join("\n")
}

function mergeWrappedText(prev: string, next: string): string {
  if (!prev) return next
  if (!next) return prev
  // Keep normal spacing; do not blindly drop hyphens in compounds like "Full-Stack"
  return `${prev} ${next}`.replace(/\s{2,}/g, " ").trim()
}

// ---------------------------------------------------------------------------
// 1. Personal Info / Header Parser
// ---------------------------------------------------------------------------

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
const LINKEDIN_RE =
  /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9._%-]+/i
const LABELED_PHONE_RE =
  /(?:(?:no\.?\s*)?(?:hp|telp|telepon|tel|phone|ph|mobile|mob|wa|whatsapp|p))\s*[:.\-]?\s*(\+?[\d][\d\s().-]{7,}\d)/i
const STANDALONE_PHONE_RE =
  /(?:\+\d{1,3}[\s.-]?|0\d{2,3}[\s.-]?)(?:\(?\d{2,4}\)?[\s.-]?){2,}\d{2,}/
const URL_DOMAIN_RE =
  /(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:my\.id|web\.id|co\.id|ac\.id|or\.id|sch\.id|id|com|dev|io|app|me|org|net|ai|tech|site|xyz|co|gg|page|cloud|vercel\.app|netlify\.app)(?:\/[^\s|,;)]*)?/i

function parsePersonalInfo(headerLines: ExtractedLine[]): ResumePersonalInfo {
  const info: ResumePersonalInfo = {
    fullName: "",
    headline: "",
    email: "",
    phone: "",
    location: "",
    linkedin: "",
    portfolio: "",
    github: "",
  }

  if (headerLines.length === 0) return info

  // First harvest explicit PDF link annotations from header lines
  for (const line of headerLines) {
    for (const lnk of line.links) {
      const url = lnk.url.trim()
      if (!url) continue
      if (/^mailto:/i.test(url)) {
        if (!info.email) info.email = url.replace(/^mailto:/i, "").trim()
      } else if (/^tel:/i.test(url)) {
        if (!info.phone) info.phone = cleanPhone(url.replace(/^tel:/i, ""))
      } else if (/linkedin\.com\//i.test(url)) {
        if (!info.linkedin) info.linkedin = normalizeDisplayUrl(url)
      } else if (/github\.com\//i.test(url)) {
        if (!info.github) info.github = normalizeDisplayUrl(url)
      } else if (/^https?:\/\//i.test(url)) {
        if (!info.portfolio) info.portfolio = normalizeDisplayUrl(url)
      }
    }
  }

  const remainingLines: ExtractedLine[] = []

  for (let i = 0; i < headerLines.length; i++) {
    const line = headerLines[i]
    const raw = repairPdfArtifacts(line.text).trim()
    if (!raw) continue

    // First prominent line without email/url/phone is fullName
    if (
      !info.fullName &&
      !EMAIL_RE.test(raw) &&
      !LINKEDIN_RE.test(raw) &&
      !LABELED_PHONE_RE.test(raw) &&
      !URL_DOMAIN_RE.test(raw)
    ) {
      info.fullName = repairTrackedText(raw)
      continue
    }

    remainingLines.push(line)
  }

  // Inspect remaining header lines for contacts, headline, and location
  const headlineCandidates: string[] = []
  const locationCandidates: string[] = []

  for (const line of remainingLines) {
    const raw = repairPdfArtifacts(line.text).trim()
    const hasContactToken =
      EMAIL_RE.test(raw) ||
      LINKEDIN_RE.test(raw) ||
      LABELED_PHONE_RE.test(raw) ||
      STANDALONE_PHONE_RE.test(raw) ||
      URL_DOMAIN_RE.test(raw)

    if (!hasContactToken) {
      const repaired = repairTrackedText(raw)
      if (
        !info.headline &&
        (looksLikeRole(repaired) ||
          repaired.includes("|") ||
          repaired === repaired.toUpperCase())
      ) {
        if (!looksLikeLocation(repaired) || looksLikeRole(repaired)) {
          headlineCandidates.push(repaired)
          continue
        }
      }
      if (looksLikeLocation(repaired)) {
        locationCandidates.push(repaired)
      } else if (!info.headline && headlineCandidates.length === 0) {
        headlineCandidates.push(repaired)
      }
      continue
    }

    // Split contact line into segments by |, •, ·, or ;
    const segments = raw
      .split(/\s*[|•·;]\s*/)
      .map((s) => s.trim())
      .filter(Boolean)

    for (const seg of segments) {
      const emailM = seg.match(EMAIL_RE)
      if (emailM) {
        if (!info.email) info.email = emailM[0].trim()
        const rest = seg.replace(emailM[0], "").trim()
        if (rest && !LABELED_PHONE_RE.test(rest) && looksLikeLocation(rest)) {
          locationCandidates.push(rest)
        }
        continue
      }

      const liM = seg.match(LINKEDIN_RE)
      if (liM) {
        if (!info.linkedin) info.linkedin = normalizeDisplayUrl(liM[0])
        continue
      }

      const labeledPhoneM = seg.match(LABELED_PHONE_RE)
      if (labeledPhoneM) {
        if (!info.phone) info.phone = cleanPhone(labeledPhoneM[0])
        continue
      }

      const rawPhoneM = seg.match(STANDALONE_PHONE_RE)
      if (rawPhoneM && rawPhoneM[0].replace(/\D/g, "").length >= 8) {
        if (!info.phone) info.phone = cleanPhone(rawPhoneM[0])
        continue
      }

      const urlM = seg.match(URL_DOMAIN_RE)
      if (urlM && !seg.includes("@")) {
        const cleanedUrl = normalizeDisplayUrl(urlM[0])
        if (/linkedin\.com/i.test(cleanedUrl)) {
          if (!info.linkedin) info.linkedin = cleanedUrl
        } else if (/github\.com/i.test(cleanedUrl)) {
          if (!info.github) info.github = cleanedUrl
        } else if (!info.portfolio) {
          info.portfolio = cleanedUrl
        }
        continue
      }

      // Leftover non-contact segment on a contact line -> almost always Location!
      const cleanedSeg = seg.replace(/^(?:location|lokasi|alamat)\s*:\s*/i, "").trim()
      if (cleanedSeg && cleanedSeg.length <= 75) {
        locationCandidates.push(cleanedSeg)
      }
    }
  }

  if (headlineCandidates.length > 0) {
    info.headline = headlineCandidates.join(" | ")
  }
  if (locationCandidates.length > 0) {
    info.location = locationCandidates[0]
  }

  return info
}

// ---------------------------------------------------------------------------
// 2. Work Experience / Organizations / Research Parser
// ---------------------------------------------------------------------------

interface TimelineBlock {
  headerLines: ExtractedLine[]
  bodyLines: ExtractedLine[]
  dateMatch: DateRangeMatch
}

function isHeaderCandidateLine(line: ExtractedLine): boolean {
  if (line.isBullet) return false
  const txt = line.text.trim()
  if (!txt || txt.length > 135) return false
  if (endsWithSentencePeriod(txt)) return false
  if (ACTION_VERB_START_RE.test(txt) && txt.split(/\s+/).length >= 6) return false
  return true
}

function segmentTimelineEntries(lines: ExtractedLine[]): TimelineBlock[] {
  if (lines.length === 0) return []

  // Locate every line carrying a date range (prefer rightText, fallback text)
  const anchors: Array<{ idx: number; match: DateRangeMatch; pureDateLine: boolean }> = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.isBullet) continue

    const rightMatch = line.rightText ? extractDateRange(line.rightText) : null
    const fullMatch = rightMatch ?? extractDateRange(line.text)
    if (!fullMatch) continue

    // Ignore date ranges buried in long narrative sentences
    if (!rightMatch && line.text.length > 135 && endsWithSentencePeriod(line.text)) {
      continue
    }

    const pureDateLine =
      !line.leftText ||
      (!rightMatch && fullMatch.remainder.length === 0) ||
      (rightMatch !== null && line.leftText.trim().length === 0)

    anchors.push({ idx: i, match: fullMatch, pureDateLine })
  }

  if (anchors.length === 0) return []

  // Determine header line span [headerStart..headerEnd] for each anchor
  const ranges: Array<{
    headerStart: number
    headerEnd: number
    dateMatch: DateRangeMatch
  }> = []

  for (let a = 0; a < anchors.length; a++) {
    const { idx, match, pureDateLine } = anchors[a]
    const prevAnchorEnd = a > 0 ? ranges[a - 1].headerEnd : -1

    let headerStart = idx
    let headerEnd = idx

    // Look backwards for preceding header line(s):
    // - Spatial 2-row header: 1 line above (Position | Location above Company | Date)
    // - Stacked OCR 4-row header: up to 3 lines above (Position, Location, Company above Date)
    const maxLookback = pureDateLine ? 3 : 1
    let steps = 0
    while (
      steps < maxLookback &&
      headerStart - 1 > prevAnchorEnd &&
      isHeaderCandidateLine(lines[headerStart - 1])
    ) {
      // Stop if line above clearly belongs to a previous entry's wrapped bullet
      const cand = lines[headerStart - 1]
      const prevLine = headerStart - 2 > prevAnchorEnd ? lines[headerStart - 2] : null
      if (
        prevLine &&
        prevLine.isBullet &&
        !cand.rightText &&
        !cand.isBold &&
        !looksLikeRole(cand.text) &&
        !looksLikeCompany(cand.text) &&
        !looksLikeLocation(cand.text) &&
        /^[a-z]/.test(cand.text.trim())
      ) {
        break
      }
      headerStart--
      steps++
    }

    // If anchor had NO preceding header line (e.g. Date was on Row 1: "Position | 01/2023 - Present"),
    // check if next line is a short Company/Location subheader!
    const nextAnchorIdx = a + 1 < anchors.length ? anchors[a + 1].idx : lines.length
    if (
      headerStart === idx &&
      headerEnd + 1 < nextAnchorIdx &&
      isHeaderCandidateLine(lines[headerEnd + 1]) &&
      !lines[headerEnd + 1].isBullet &&
      lines[headerEnd + 1].text.length <= 95 &&
      !ACTION_VERB_START_RE.test(lines[headerEnd + 1].text.trim())
    ) {
      // Only absorb if row 1 didn't already have both role and company separated by | or at
      const r1Text = lines[idx].leftText || match.remainder
      const hasBothOnRow1 = /\s[|—–]\s|\s+at\s+/i.test(r1Text)
      if (!hasBothOnRow1 || looksLikeLocation(lines[headerEnd + 1].text)) {
        headerEnd++
      }
    }

    ranges.push({ headerStart, headerEnd, dateMatch: match })
  }

  return ranges.map((r, i) => {
    const bodyStart = r.headerEnd + 1
    const bodyEnd = i + 1 < ranges.length ? ranges[i + 1].headerStart : lines.length
    return {
      headerLines: lines.slice(r.headerStart, r.headerEnd + 1),
      bodyLines: lines.slice(bodyStart, Math.max(bodyStart, bodyEnd)),
      dateMatch: r.dateMatch,
    }
  })
}

function resolveTimelineHeader(
  headerLines: ExtractedLine[],
  dateMatch: DateRangeMatch
): { primary: string; secondary: string; location: string; status: string } {
  let primary = ""
  let secondary = ""
  let location = ""
  let status = ""

  // Collect clean left & right pieces across header lines (stripping the matched date range)
  const leftParts: string[] = []
  const rightParts: string[] = []

  for (const line of headerLines) {
    let left = line.leftText.trim()
    let right = line.rightText.trim()

    if (right) {
      const rm = extractDateRange(right)
      if (rm) right = rm.remainder
      if (right) rightParts.push(right)
    }

    if (left) {
      const lm = extractDateRange(left)
      if (lm) left = lm.remainder
      if (left) {
        // If OCR collapsed left + trailing location onto one line (no rightText)
        if (!line.rightText && rightParts.length === 0) {
          const split = splitTrailingLocation(left)
          if (split.location) {
            leftParts.push(split.main)
            rightParts.push(split.location)
            continue
          }
        }
        leftParts.push(left)
      }
    }
  }

  if (rightParts.length > 0) {
    location = rightParts.join(", ")
  }

  if (leftParts.length === 1) {
    const single = leftParts[0]
    // Check inline "Position | Company" or "Position — Company" or "Position at Company"
    const sepMatch = single.match(/^(.+?)\s*(?:\||—|–|\bat\b)\s*(.+)$/)
    if (sepMatch) {
      primary = sepMatch[1].trim()
      secondary = sepMatch[2].trim()
    } else {
      primary = single
    }
  } else if (leftParts.length === 2) {
    // Standard 2-row LolosCV layout: [Position, Company] (unless one is clearly a stacked location)
    const [a, b] = leftParts
    if (!location && looksLikeLocation(b) && !looksLikeCompany(b)) {
      primary = a
      location = b
    } else if (looksLikeCompany(a) && looksLikeRole(b) && !looksLikeRole(a)) {
      primary = b
      secondary = a
    } else {
      primary = a
      secondary = b
    }
  } else if (leftParts.length >= 3) {
    // Stacked OCR: [Position, Location, Company] OR [Position, Company, Location]
    const unassigned: string[] = []
    for (const part of leftParts) {
      if (!location && looksLikeLocation(part) && !looksLikeCompany(part) && !looksLikeRole(part)) {
        location = part
      } else {
        unassigned.push(part)
      }
    }
    if (unassigned.length >= 2) {
      primary = unassigned[0]
      secondary = unassigned[1]
      if (!location && unassigned.length >= 3) {
        location = unassigned[2]
      }
    } else if (unassigned.length === 1) {
      primary = unassigned[0]
    }
  }

  // Extract optional status from research titles like "Title | Under Review"
  if (primary.includes("|")) {
    const [t, st] = primary.split("|").map((x) => x.trim())
    if (t && st) {
      primary = t
      status = st
    }
  }

  // Guard: ensure date string didn't leak into secondary/location
  if (secondary === dateMatch.matchedText) secondary = ""
  if (location === dateMatch.matchedText) location = ""

  return { primary, secondary, location, status }
}

function parseExperiencesSection(lines: ExtractedLine[]): ResumeExperience[] {
  const blocks = segmentTimelineEntries(lines)
  return blocks.map((block, idx) => {
    const hdr = resolveTimelineHeader(block.headerLines, block.dateMatch)
    return {
      id: `exp_${idx + 1}`,
      position: hdr.primary,
      company: hdr.secondary,
      location: hdr.location,
      startDate: block.dateMatch.startDate,
      endDate: block.dateMatch.endDate,
      current: block.dateMatch.current,
      description: joinWrappedBullets(block.bodyLines),
    }
  })
}

function parseOrganizationsSection(lines: ExtractedLine[]): ResumeOrganization[] {
  const blocks = segmentTimelineEntries(lines)
  return blocks.map((block, idx) => {
    const hdr = resolveTimelineHeader(block.headerLines, block.dateMatch)
    return {
      id: `org_${idx + 1}`,
      position: hdr.primary,
      organization: hdr.secondary,
      location: hdr.location,
      startDate: block.dateMatch.startDate,
      endDate: block.dateMatch.endDate,
      current: block.dateMatch.current,
      description: joinWrappedBullets(block.bodyLines),
    }
  })
}

function parseResearchSection(lines: ExtractedLine[]): ResumeResearch[] {
  const blocks = segmentTimelineEntries(lines)
  return blocks.map((block, idx) => {
    const hdr = resolveTimelineHeader(block.headerLines, block.dateMatch)
    return {
      id: `rs_${idx + 1}`,
      title: hdr.primary,
      status: hdr.status,
      organization: hdr.secondary,
      location: hdr.location,
      startDate: block.dateMatch.startDate,
      endDate: block.dateMatch.endDate,
      current: block.dateMatch.current,
      description: joinWrappedBullets(block.bodyLines),
    }
  })
}

// ---------------------------------------------------------------------------
// 3. Selected Projects Parser (supports wrapped headers + PDF link annotations)
// ---------------------------------------------------------------------------

function splitOutsideParens(raw: string, delimiter = ","): string[] {
  const out: string[] = []
  let depth = 0
  let buf = ""
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (ch === "(" || ch === "[") depth++
    else if ((ch === ")" || ch === "]") && depth > 0) depth--
    if (ch === delimiter && depth === 0) {
      const trimmed = buf.trim()
      if (trimmed) out.push(trimmed)
      buf = ""
    } else {
      buf += ch
    }
  }
  const last = buf.trim()
  if (last) out.push(last)
  return out
}

function isProjectHeaderLine(line: ExtractedLine): boolean {
  if (line.isBullet) return false
  const txt = line.text.trim()
  if (!txt || txt.length > 220) return false
  if (txt.includes("|")) {
    // Reject narrative prose sentences that merely contain a pipe
    if (endsWithSentencePeriod(txt) && ACTION_VERB_START_RE.test(txt)) return false
    return true
  }
  if (
    line.isBold &&
    !endsWithSentencePeriod(txt) &&
    !ACTION_VERB_START_RE.test(txt) &&
    txt.length <= 120
  ) {
    return true
  }
  return false
}

function isWrappedProjectHeaderContinuation(
  prevHeaderText: string,
  nextLine: ExtractedLine
): boolean {
  if (nextLine.isBullet) return false
  const txt = nextLine.text.trim()
  if (!txt || txt.length > 140) return false
  if (ACTION_VERB_START_RE.test(txt) && endsWithSentencePeriod(txt)) return false
  if (/[,|]\s*$/.test(prevHeaderText.trim())) return true
  if (/(?:portfolio\s*link|link\s*portofolio)/i.test(txt)) return true
  if (/^\|\s*/.test(txt)) return true
  return false
}

function parseProjectsSection(lines: ExtractedLine[]): ResumeProject[] {
  if (lines.length === 0) return []

  const projects: ResumeProject[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (!isProjectHeaderLine(line) && projects.length > 0) {
      // Stray line before first header shouldn't happen; otherwise handled below
      i++
      continue
    }

    let headerText = line.text.trim()
    const headerLinks = [...line.links]
    i++

    // Merge wrapped 2nd header line (e.g. long tech list + "| Portfolio Link")
    if (i < lines.length && isWrappedProjectHeaderContinuation(headerText, lines[i])) {
      const next = lines[i]
      headerText = `${headerText} ${next.text.trim()}`.replace(/\s{2,}/g, " ")
      headerLinks.push(...next.links)
      i++
    }

    // Gather body bullet lines until next project header
    const bodyLines: ExtractedLine[] = []
    while (i < lines.length && !isProjectHeaderLine(lines[i])) {
      bodyLines.push(lines[i])
      i++
    }

    // Parse header segments: "Project Name | Tech1, Tech2, ... | Portfolio Link"
    const segments = headerText
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean)

    let name = segments[0] ?? headerText
    let url = ""
    const technologies: string[] = []

    // External CV fallback: "Project Name (React, Go)" without pipes
    if (segments.length === 1) {
      const parenMatch = name.match(/^(.+?)\s*\(([^)]{3,})\)$/)
      if (parenMatch && parenMatch[2].includes(",")) {
        name = parenMatch[1].trim()
        technologies.push(...splitOutsideParens(parenMatch[2], ","))
      }
    } else {
      for (let s = 1; s < segments.length; s++) {
        const seg = segments[s]
        if (isPlaceholderProjectUrl(seg)) {
          // Placeholder text like "Portfolio Link" / "Link Portofolio" -> never store as URL or tech
          continue
        }
        if (
          !seg.includes(",") &&
          !/\s/.test(seg) &&
          (/^https?:\/\//i.test(seg) ||
            /^github\.com\//i.test(seg) ||
            (URL_DOMAIN_RE.test(seg) && !/\.(?:js|ts|py|io)$/i.test(seg)))
        ) {
          if (!url) url = seg
          continue
        }
        technologies.push(...splitOutsideParens(seg, ","))
      }
    }

    // Resolve real URL from PDF link annotations on header line(s)
    if (!url && headerLinks.length > 0) {
      const preferred =
        headerLinks.find((l) => /portfolio|portofolio|demo|github|project/i.test(l.text)) ??
        headerLinks.find((l) => /^https?:\/\//i.test(l.url))
      if (preferred) {
        url = normalizeProjectUrl(preferred.url)
      }
    }

    projects.push({
      id: `proj_${projects.length + 1}`,
      name,
      technologies: technologies.filter((t) => t && !isPlaceholderProjectUrl(t)),
      url: normalizeProjectUrl(url),
      description: joinWrappedBullets(bodyLines),
    })
  }

  return projects
}

// ---------------------------------------------------------------------------
// 4. Education Parser (with GPA, Degree/Field, Wrapped Thesis + Description)
// ---------------------------------------------------------------------------

const INSTITUTION_CUE_RE =
  /\b(?:universitas|university|institut|institute|politeknik|polytechnic|sekolah\s+tinggi|stmik|stie|akademi|academy|college|sma\b|smk\b|sman\b|smkn\b|high\s+school|school\s+of)\b/i

const THESIS_PREFIX_RE =
  /^(?:thesis|skripsi|tugas\s+akhir|final\s+project|capstone(?:\s+project)?|dissertation)\s*:\s*(.*)$/i

const GPA_INLINE_RE =
  /(?:\(\s*)?(?:c?gpa|ipk|indeks\s+prestasi(?:\s+kumulatif)?)\s*[:=\-]?\s*([0-9]+[.,][0-9]+(?:\s*\/\s*[0-9]+(?:[.,][0-9]+)?)?)\s*\)?/i

const DEGREE_PREFIX_RE =
  /^(D[1-4]|S[1-3]|S\.?[A-Za-z.]+|B\.?\s*(?:Sc|Eng|A|Tech|Comp|CS|S)\.?|M\.?\s*(?:Sc|Eng|A|B\.?A|Tech|S)\.?|Ph\.?\s*D\.?|Bachelor(?:\s+of\s+[A-Za-z\s]+)?|Master(?:\s+of\s+[A-Za-z\s]+)?|Associate(?:\s+of\s+[A-Za-z\s]+)?|Diploma(?:\s+[IVX0-9]+)?|Sarjana(?:\s+[A-Za-z]+)?|Magister(?:\s+[A-Za-z]+)?)\s*(?:[-–—|,:]|\bin\b|\s)\s*(.+)$/i

function parseDegreeMeta(
  raw: string,
  isSchool: boolean
): { degree: string; field: string; gpa: string } {
  let s = repairPdfArtifacts(raw).trim()
  let gpa = ""

  const gpaM = s.match(GPA_INLINE_RE)
  if (gpaM) {
    gpa = cleanGpa(gpaM[1])
    s = (s.slice(0, gpaM.index ?? 0) + " " + s.slice((gpaM.index ?? 0) + gpaM[0].length))
      .replace(/[,;|—–-]+\s*$/, "")
      .replace(/\s{2,}/g, " ")
      .trim()
  }

  if (isSchool) {
    return { degree: "", field: s, gpa }
  }

  // Pattern 1: "D4 - Software Engineering Technology" / "S1 - Teknik Informatika"
  const dashSplit = s.match(/^([^—–|-]{1,40}?)\s*[-–—|]\s*(.+)$/)
  if (dashSplit) {
    return {
      degree: dashSplit[1].trim(),
      field: dashSplit[2].trim(),
      gpa,
    }
  }

  // Pattern 2: "Bachelor of Science in Computer Science" / "S1 Teknik Informatika"
  const degPrefix = s.match(DEGREE_PREFIX_RE)
  if (degPrefix) {
    return {
      degree: degPrefix[1].trim(),
      field: degPrefix[2].trim(),
      gpa,
    }
  }

  return { degree: "", field: s, gpa }
}

function parseEducationSection(lines: ExtractedLine[]): ResumeEducation[] {
  if (lines.length === 0) return []

  const entries: ResumeEducation[] = []
  let current: ResumeEducation | null = null
  let state: "header" | "thesisTitle" | "thesisDesc" = "header"
  let thesisDescLines: ExtractedLine[] = []

  const flushCurrent = () => {
    if (!current) return
    if (thesisDescLines.length > 0) {
      current.thesisDescription = joinWrappedBullets(thesisDescLines)
    }
    entries.push(current)
    current = null
    thesisDescLines = []
    state = "header"
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const raw = line.text.trim()
    if (!raw) continue

    // Check thesis label first
    const thesisM = raw.match(THESIS_PREFIX_RE)
    if (thesisM && current) {
      state = "thesisTitle"
      current.thesisTitle = thesisM[1].trim()
      continue
    }

    // Check date range on this line
    const rightDate = line.rightText ? extractDateRange(line.rightText) : null
    const fullDate = rightDate ?? (!line.isBullet ? extractDateRange(raw) : null)

    // Detect start of a new education entry
    const looksLikeNewInstitution =
      !line.isBullet &&
      (INSTITUTION_CUE_RE.test(line.leftText || raw) ||
        (fullDate !== null &&
          (line.leftText.trim().length > 0 || fullDate.remainder.length > 0) &&
          (!current || Boolean(current.startDate) || Boolean(current.degree))))

    if (looksLikeNewInstitution && (!current || state !== "header" || current.institution)) {
      // Avoid splitting if current entry has institution but NO dates yet and this line is just the degree+date
      const isMetaWithDate =
        current !== null &&
        !current.startDate &&
        !current.degree &&
        !INSTITUTION_CUE_RE.test(line.leftText || raw)

      if (!isMetaWithDate) {
        flushCurrent()
        let inst = line.leftText.trim()
        if (!rightDate && fullDate) inst = fullDate.remainder
        const isSchool = /\b(?:sma|smk|sman|smkn|man|high\s+school|sekolah\s+menengah)\b/i.test(inst)
        current = {
          id: `edu_${entries.length + 1}`,
          institution: inst,
          degree: "",
          field: "",
          startDate: fullDate?.startDate ?? "",
          endDate: fullDate?.endDate ?? "",
          gpa: "",
          level: isSchool ? "school" : "univ",
          thesisTitle: "",
          thesisDescription: "",
          researchTitle: "",
          researchDescription: "",
        }
        state = "header"
        continue
      }
    }

    if (!current) {
      // First line didn't match institution keyword (e.g. acronym "ITB" / "MIT")
      let inst = line.leftText.trim()
      if (!rightDate && fullDate) inst = fullDate.remainder
      current = {
        id: `edu_${entries.length + 1}`,
        institution: inst || raw,
        degree: "",
        field: "",
        startDate: fullDate?.startDate ?? "",
        endDate: fullDate?.endDate ?? "",
        gpa: "",
        level: "univ",
        thesisTitle: "",
        thesisDescription: "",
        researchTitle: "",
        researchDescription: "",
      }
      state = "header"
      continue
    }

    // Inside thesis section
    if (state === "thesisTitle") {
      if (line.isBullet || ACTION_VERB_START_RE.test(raw)) {
        state = "thesisDesc"
        thesisDescLines.push(line)
      } else {
        current.thesisTitle = mergeWrappedText(current.thesisTitle ?? "", raw)
      }
      continue
    }

    if (state === "thesisDesc") {
      thesisDescLines.push(line)
      continue
    }

    // Header state: populate date, degree/field/GPA, or fallback notes
    if (fullDate && !current.startDate) {
      current.startDate = fullDate.startDate
      current.endDate = fullDate.endDate
      const rem = rightDate ? line.leftText.trim() : fullDate.remainder
      if (rem && !current.degree && !current.field) {
        const meta = parseDegreeMeta(rem, current.level === "school")
        current.degree = meta.degree
        current.field = meta.field
        if (meta.gpa) current.gpa = meta.gpa
      }
      continue
    }

    if (!current.degree && !current.field && !line.isBullet) {
      const meta = parseDegreeMeta(raw, current.level === "school")
      current.degree = meta.degree
      current.field = meta.field
      if (meta.gpa) current.gpa = meta.gpa
      continue
    }

    // GPA on its own line
    if (!current.gpa && GPA_INLINE_RE.test(raw)) {
      const gpaM = raw.match(GPA_INLINE_RE)
      if (gpaM) current.gpa = cleanGpa(gpaM[1])
      continue
    }

    // Extra bullet lines under education (treat as thesisDescription if thesis exists, else append)
    if (line.isBullet || thesisDescLines.length > 0) {
      state = "thesisDesc"
      thesisDescLines.push(line)
    }
  }

  flushCurrent()
  return entries
}

// ---------------------------------------------------------------------------
// 5. Skills Parser (Categorized SkillGroups + Wrapped Continuations + Flat Fallback)
// ---------------------------------------------------------------------------

const SKILL_CATEGORY_RE = /^([^:,;|]{2,60}):\s*(.*)$/

function parseSkillsSection(
  lines: ExtractedLine[],
  lang: "en" | "id"
): ResumeSkillGroup[] {
  if (lines.length === 0) return []

  const rawGroups: Array<{ title: string; rawItems: string }> = []
  const flatLines: string[] = []

  for (const line of lines) {
    const cleaned = cleanBulletLine(line.text)
    if (!cleaned) continue

    const catM = cleaned.match(SKILL_CATEGORY_RE)
    const isUrl = /^https?:/i.test(cleaned)

    if (catM && !isUrl) {
      rawGroups.push({
        title: catM[1].trim(),
        rawItems: catM[2].trim(),
      })
    } else if (rawGroups.length > 0) {
      // Continuation line of previous skill category (e.g. wrapped "Computer Vision:" line!)
      const prev = rawGroups[rawGroups.length - 1]
      if (!prev.rawItems) {
        prev.rawItems = cleaned
      } else if (/[,;]\s*$/.test(prev.rawItems) || /^[,;]/.test(cleaned)) {
        prev.rawItems = `${prev.rawItems} ${cleaned}`
      } else {
        // Wrapped mid-phrase (e.g. "document detection & perspective" + "correction, ...")
        prev.rawItems = `${prev.rawItems} ${cleaned}`
      }
    } else {
      flatLines.push(cleaned)
    }
  }

  if (rawGroups.length > 0) {
    return rawGroups
      .map((g, idx) => {
        const items = splitOutsideParens(g.rawItems, ",")
          .flatMap((item) => item.split(/\s*[;•·]\s*/))
          .map((item) => item.trim())
          .filter(Boolean)
        return {
          id: `sg_${idx + 1}`,
          title: g.title,
          items,
        }
      })
      .filter((g) => g.title || g.items.length > 0)
  }

  // Flat / uncategorized skills fallback (common in external CVs)
  const flatItems = flatLines
    .flatMap((line) =>
      line
        .split(/\s*[•·|;]\s*/)
        .flatMap((seg) => splitOutsideParens(seg, ","))
    )
    .map((s) => s.trim())
    .filter(Boolean)

  if (flatItems.length === 0) return []

  return [
    {
      id: "sg_1",
      title: lang === "id" ? "Keahlian" : "Skills",
      items: flatItems,
    },
  ]
}

// ---------------------------------------------------------------------------
// 6. Awards & Certifications Parser (Spatial + Detached Float-Right Dates!)
// ---------------------------------------------------------------------------

const CERT_KEYWORDS_RE =
  /\b(?:course(?:\s+for)?|certif(?:icate|ication|ied)|sertifikat|sertifikasi|dicoding|coursera|udemy|edx|udacity|datacamp|aws\s+certified|azure\s+ai|fundamentals|ai-900|az-900|google\s+career|bnsp|brevet|bootcamp|specialization|dasar\s+visualisasi|untuk\s+pemula)\b/i

const AWARD_KEYWORDS_RE =
  /\b(?:champion|winner|1st\s+place|2nd\s+place|3rd\s+place|\d+(?:st|nd|rd|th)\s+place|finalist|runner[\s-]?up|top\s+\d+|people'?s\s+choice|best\s+\w+|award|medal|gold|silver|bronze|juara|peringkat|medali|harapan|penghargaan|honoree)\b/i

const CERT_SUBHEADING_RE = /^(?:certifications?|certificates?|sertifikasi|lisensi)\s*:?\s*$/i

const TRAILING_AWARD_DATE_RE = new RegExp(
  `(?:\\s{2,}|\\s*[,(\\[]\\s*)(${MONTH_TOKEN_PATTERN}\\.?\\s+(?:19|20)\\d{2}|(?:19|20)\\d{2})\\s*[)\\]]?$`,
  "i"
)

function isCertificationLine(line: ExtractedLine): boolean {
  const txt = line.text.trim()
  if (!txt) return false
  // Right-aligned date belongs to an award item in LolosCV
  if (line.rightText && (STANDALONE_MONTH_YEAR_RE.test(line.rightText) || STANDALONE_YEAR_RE.test(line.rightText))) {
    return false
  }
  const pipeCount = (txt.match(/\|/g) || []).length
  // LolosCV renders certifications as an unbulleted bottom line joined by " | "
  if (!line.isBullet && pipeCount >= 2 && !AWARD_KEYWORDS_RE.test(txt)) {
    return true
  }
  if (CERT_KEYWORDS_RE.test(txt) && !AWARD_KEYWORDS_RE.test(txt)) {
    return true
  }
  return false
}

function parseAwardsAndCertsSection(
  lines: ExtractedLine[],
  detachedDatesBefore: string[],
  certOnlyHeading: boolean
): { awards: ResumeAward[]; certifications: string[] } {
  const awards: ResumeAward[] = []
  const certifications: string[] = []

  if (lines.length === 0) return { awards, certifications }

  // Harvest any standalone floating date lines inside the section too
  const detachedDates: string[] = [...detachedDatesBefore]
  const contentLines: ExtractedLine[] = []

  for (const line of lines) {
    const standaloneDate = isStandaloneDateLine(line)
    if (standaloneDate) {
      detachedDates.push(standaloneDate)
    } else {
      contentLines.push(line)
    }
  }

  if (certOnlyHeading) {
    // Pure Certifications section: each bullet or pipe-separated segment is a certification
    for (const line of contentLines) {
      const cleaned = cleanBulletLine(line.text)
      if (!cleaned) continue
      if (cleaned.includes("|") && !line.isBullet) {
        certifications.push(
          ...cleaned
            .split("|")
            .map((c) => c.trim())
            .filter(Boolean)
        )
      } else {
        certifications.push(cleaned)
      }
    }
    return { awards, certifications }
  }

  // Split contentLines into award entries and trailing certification block
  const hasExplicitBullets = contentLines.some((l) => l.isBullet)
  const rawAwardRows: Array<{ text: string; dateText: string }> = []
  const certChunks: string[] = []
  let inCertBlock = false

  for (const line of contentLines) {
    const left = line.leftText.trim()
    const right = line.rightText.trim()

    if (CERT_SUBHEADING_RE.test(line.text.trim())) {
      inCertBlock = true
      continue
    }

    if (inCertBlock) {
      certChunks.push(cleanBulletLine(line.text))
      continue
    }

    if (isCertificationLine(line)) {
      inCertBlock = true
      certChunks.push(cleanBulletLine(line.text))
      continue
    }

    // Award item or wrapped continuation of previous award item
    const cleanedLeft = cleanBulletLine(left)
    if (!cleanedLeft) continue

    const isNewAward =
      rawAwardRows.length === 0 ||
      line.isBullet ||
      (!hasExplicitBullets &&
        (cleanedLeft.includes("|") ||
          AWARD_KEYWORDS_RE.test(cleanedLeft) ||
          Boolean(right)))

    if (isNewAward) {
      rawAwardRows.push({ text: cleanedLeft, dateText: right })
    } else {
      const prev = rawAwardRows[rawAwardRows.length - 1]
      prev.text = mergeWrappedText(prev.text, cleanedLeft)
      if (!prev.dateText && right) prev.dateText = right
    }
  }

  // Parse each award row into { title, organizer, month, year }
  for (const row of rawAwardRows) {
    let body = row.text
    let dateStr = row.dateText

    if (!dateStr) {
      const trailM = body.match(TRAILING_AWARD_DATE_RE)
      if (trailM && trailM.index !== undefined) {
        dateStr = trailM[1].trim()
        body = body.slice(0, trailM.index).trim()
      }
    }

    let title = body
    let organizer = ""

    if (body.includes("|")) {
      const idx = body.indexOf("|")
      title = body.slice(0, idx).trim()
      organizer = body.slice(idx + 1).trim()
    } else {
      const dashM = body.match(/^(.+?)\s+[—–]\s+(.+)$/)
      if (dashM) {
        title = dashM[1].trim()
        organizer = dashM[2].trim()
      }
    }

    const { month, year } = parseMonthYear(dateStr)

    awards.push({
      id: `aw_${awards.length + 1}`,
      title,
      organizer,
      month,
      year,
    })
  }

  // Zip-attach detached float-right dates (from right above or inside section) to undated awards
  if (detachedDates.length > 0) {
    const undated = awards.filter((a) => !a.year)
    const count = Math.min(undated.length, detachedDates.length)
    for (let i = 0; i < count; i++) {
      const { month, year } = parseMonthYear(detachedDates[i])
      undated[i].month = month
      undated[i].year = year
    }
  }

  // Reconstruct certifications from joined wrapped lines split on "|"
  if (certChunks.length > 0) {
    const joined = certChunks.join(" ").replace(/\s{2,}/g, " ").trim()
    if (joined.includes("|")) {
      certifications.push(
        ...joined
          .split("|")
          .map((c) => c.trim())
          .filter(Boolean)
      )
    } else {
      certifications.push(...certChunks.filter(Boolean))
    }
  }

  return { awards, certifications }
}

// ---------------------------------------------------------------------------
// 7. Languages Parser (NEVER splits "English | B2 Upper Intermediate | TEVocS: 60" on "|")
// ---------------------------------------------------------------------------

const LANGUAGE_START_RE =
  /^(?:indonesian|bahasa\s+indonesia|english|bahasa\s+inggris|japanese|jepang|bahasa\s+jepang|mandarin|chinese|korean|korea|german|jerman|french|prancis|arabic|arab|spanish|spanyol|dutch|belanda|malay|melayu|javanese|jawa|sundanese|sunda|italian|portuguese|russian|thai|vietnamese)\b/i

function parseLanguagesSection(lines: ExtractedLine[]): string[] {
  if (lines.length === 0) return []

  const hasExplicitBullets = lines.some((l) => l.isBullet)
  const items: string[] = []

  // Single unbulleted comma-separated line (without "|") in external CVs
  if (
    lines.length === 1 &&
    !lines[0].isBullet &&
    !lines[0].text.includes("|") &&
    lines[0].text.includes(",")
  ) {
    return splitOutsideParens(cleanBulletLine(lines[0].text), ",")
      .map((s) => s.trim())
      .filter(Boolean)
  }

  for (const line of lines) {
    const cleaned = cleanBulletLine(line.text)
    if (!cleaned) continue

    const isNewEntry =
      items.length === 0 ||
      line.isBullet ||
      (!hasExplicitBullets && LANGUAGE_START_RE.test(cleaned))

    if (isNewEntry) {
      items.push(cleaned)
    } else {
      items[items.length - 1] = mergeWrappedText(items[items.length - 1], cleaned)
    }
  }

  return items
}

// ---------------------------------------------------------------------------
// 8. Confidence Scoring & Warnings
// ---------------------------------------------------------------------------

function computeConfidence(
  data: ResumeData,
  sectionHits: SectionId[],
  rawTextLength: number
): { confidence: number; warnings: string[] } {
  const warnings: string[] = []
  let score = 0

  if (data.personalInfo.fullName) {
    score += 18
  } else {
    warnings.push("Nama lengkap belum terdeteksi otomatis.")
  }

  if (data.personalInfo.email || data.personalInfo.phone) {
    score += 12
  } else {
    warnings.push("Kontak email/telepon belum terdeteksi.")
  }

  if (data.summary.length >= 30) score += 8

  if (data.experiences.length > 0) {
    score += 18
  } else if (data.projects.length > 0) {
    score += 14
  }

  if (data.education.length > 0) {
    score += 14
  }

  if (data.skillGroups.length > 0 || data.skills.length > 0) {
    score += 12
  }

  // Bonus for rich structured sections
  let richBonus = 0
  if (data.projects.length > 0) richBonus += 5
  if (data.awards.length > 0) richBonus += 5
  if (data.certifications.length > 0) richBonus += 3
  if (data.languages.length > 0) richBonus += 3
  if (data.organizations.length > 0) richBonus += 3
  if (data.research.length > 0) richBonus += 3
  score += Math.min(18, richBonus)

  // Penalties
  if (sectionHits.length < 2) {
    score -= 15
    warnings.push("Struktur bagian CV tidak standar; periksa kembali hasil di Builder.")
  }

  if (
    data.experiences.length > 0 &&
    data.experiences.every((e) => !e.startDate)
  ) {
    score -= 10
    warnings.push("Tanggal pengalaman kerja belum terbaca lengkap.")
  }

  const totalItems =
    (data.personalInfo.fullName ? 1 : 0) +
    (data.summary ? 1 : 0) +
    data.experiences.length +
    data.projects.length +
    data.education.length +
    data.skillGroups.length +
    data.awards.length +
    data.certifications.length +
    data.languages.length

  if (rawTextLength > 300 && totalItems < 4) {
    score -= 15
    warnings.push("Sebagian konten CV mungkin memakai layout multi-kolom kompleks.")
  }

  return {
    confidence: Math.max(0, Math.min(100, Math.round(score))),
    warnings,
  }
}

// ---------------------------------------------------------------------------
// Main Entry Point: parseResumeDocument
// ---------------------------------------------------------------------------

export function parseResumeDocument(
  input: Pick<ExtractedDocument, "lines" | "rawText"> | string
): ParsedCvResult {
  const lines: ExtractedLine[] =
    typeof input === "string"
      ? stringToExtractedLines(input)
      : input.lines.length > 0
        ? input.lines.filter((l) => l.text.trim() && !PRINT_CHROME_RE.test(l.text.trim()))
        : stringToExtractedLines(input.rawText)

  const rawText =
    typeof input === "string"
      ? input
      : input.rawText || lines.map((l) => l.text).join("\n")

  // Partition lines into header + ordered section buckets
  const headerLines: ExtractedLine[] = []
  const buckets = new Map<SectionId, ExtractedLine[]>()
  const sectionHits: SectionId[] = []
  let activeSection: SectionId | null = null
  let certOnlyAwards = false
  const detachedAwardDates: string[] = []

  for (const line of lines) {
    const heading = classifySectionHeading(line)
    if (heading) {
      // CRITICAL: Chromium `float-right` on award dates can dump standalone date lines
      // immediately BEFORE "AWARDS & CERTIFICATIONS" at the tail of the previous section!
      if (heading.section === "awards" && activeSection) {
        const prevBucket = buckets.get(activeSection)
        if (prevBucket && prevBucket.length > 0) {
          const popped: string[] = []
          while (prevBucket.length > 0) {
            const tailDate = isStandaloneDateLine(prevBucket[prevBucket.length - 1])
            if (!tailDate) break
            popped.unshift(tailDate)
            prevBucket.pop()
          }
          if (popped.length > 0) {
            detachedAwardDates.push(...popped)
          }
        }
      }

      activeSection = heading.section
      if (heading.section === "awards" && heading.certOnly && !buckets.has("awards")) {
        certOnlyAwards = true
      } else if (heading.section === "awards" && !heading.certOnly) {
        certOnlyAwards = false
      }
      if (!buckets.has(activeSection)) {
        buckets.set(activeSection, [])
        sectionHits.push(activeSection)
      }
      continue
    }

    if (!activeSection) {
      headerLines.push(line)
    } else {
      buckets.get(activeSection)!.push(line)
    }
  }

  const detectedLang = detectResumeLanguage(rawText)

  const personalInfo = parsePersonalInfo(headerLines)

  const summaryLines = buckets.get("summary") ?? []
  const summary = summaryLines
    .map((l) => repairPdfArtifacts(l.text).trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s{2,}/g, " ")
    .trim()

  const experiences = parseExperiencesSection(buckets.get("experiences") ?? [])
  const organizations = parseOrganizationsSection(buckets.get("organizations") ?? [])
  const research = parseResearchSection(buckets.get("research") ?? [])
  const projects = parseProjectsSection(buckets.get("projects") ?? [])
  const education = parseEducationSection(buckets.get("education") ?? [])
  const skillGroups = parseSkillsSection(buckets.get("skills") ?? [], detectedLang)
  const { awards, certifications } = parseAwardsAndCertsSection(
    buckets.get("awards") ?? [],
    detachedAwardDates,
    certOnlyAwards
  )
  const languages = parseLanguagesSection(buckets.get("languages") ?? [])

  const rawResume: ResumeData = {
    personalInfo,
    summary,
    experiences,
    organizations,
    education,
    research,
    skills: [],
    skillGroups,
    projects,
    certifications,
    achievements: [],
    awards,
    languages,
  }

  const normalized = normalizeResumeFields(rawResume)
  const finalLang = rawText ? detectedLang : detectResumeLanguage(normalized)
  const { confidence, warnings } = computeConfidence(
    normalized,
    sectionHits,
    rawText.length
  )

  return {
    data: normalized,
    detectedLang: finalLang,
    confidence,
    sectionHits,
    warnings,
  }
}
