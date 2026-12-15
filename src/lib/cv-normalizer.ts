import type {
  ResumeAward,
  ResumeData,
  ResumeEducation,
  ResumeExperience,
  ResumeOrganization,
  ResumePersonalInfo,
  ResumeProject,
  ResumeResearch,
  ResumeSkill,
  ResumeSkillGroup,
} from "@/types"

// ---------------------------------------------------------------------------
// Month & Date Normalization (EN + ID)
// ---------------------------------------------------------------------------

const MONTH_LOOKUP: Record<string, string> = {
  // English
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
  // Indonesian
  januari: "01",
  februari: "02",
  peb: "02",
  pebruari: "02",
  maret: "03",
  mei: "05",
  juni: "06",
  juli: "07",
  agu: "08",
  agust: "08",
  agustus: "08",
  okt: "10",
  oktober: "10",
  nop: "11",
  nopember: "11",
  des: "12",
  desember: "12",
}

const PRESENT_RE =
  /^(?:present|now|current|currently|ongoing|till\s+now|to\s+date|today|sekarang|saat\s+ini|kini|masih\s+bekerja|masih\s+aktif|aktif)$/i

export function isPresentToken(raw: string): boolean {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/^[(\[]+|[)\]]+$/g, "")
    .trim()
  return PRESENT_RE.test(cleaned)
}

function padMonth(n: number): string {
  if (!Number.isFinite(n) || n < 1 || n > 12) return ""
  return String(n).padStart(2, "0")
}

export function normalizeAwardMonth(raw: string): string {
  const s = String(raw ?? "")
    .trim()
    .replace(/\.$/, "")
    .toLowerCase()
  if (!s) return ""

  if (s in MONTH_LOOKUP) return MONTH_LOOKUP[s]

  const numMatch = s.match(/^0?([1-9]|1[0-2])$/)
  if (numMatch) return padMonth(parseInt(numMatch[1], 10))

  // First word might be a month name followed by punctuation
  const firstWord = s.split(/[\s,/-]+/)[0]
  if (firstWord && firstWord in MONTH_LOOKUP) return MONTH_LOOKUP[firstWord]

  return ""
}

export function normalizeDateToYearMonth(raw: string): string {
  const cleaned = repairPdfArtifacts(String(raw ?? ""))
    .replace(/\((?:expected|est\.?|anticipated|diharapkan|perkiraan)\)/gi, "")
    .replace(/\b(?:expected|diharapkan)\b/gi, "")
    .trim()
    .replace(/^[,;.\-–—]+|[,;.\-–—]+$/g, "")
    .trim()

  if (!cleaned || isPresentToken(cleaned)) return ""

  // YYYY-MM / YYYY/M / YYYY.MM
  const ym = cleaned.match(/^((?:19|20)\d{2})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/)
  if (ym) {
    const m = padMonth(parseInt(ym[2], 10))
    return m ? `${ym[1]}-${m}` : ym[1]
  }

  // MM/YYYY / M-YYYY / MM.YYYY
  const my = cleaned.match(/^(\d{1,2})[-/.]((?:19|20)\d{2})$/)
  if (my) {
    const m = padMonth(parseInt(my[1], 10))
    return m ? `${my[2]}-${m}` : my[2]
  }

  // DD/MM/YYYY -> YYYY-MM
  const dmy = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.]((?:19|20)\d{2})$/)
  if (dmy) {
    const m = padMonth(parseInt(dmy[2], 10))
    return m ? `${dmy[3]}-${m}` : dmy[3]
  }

  // [DD] Month[,] YYYY  (e.g., "Sep 2025", "September 2025", "Okt 2024", "15 Agu 2024")
  const textMy = cleaned.match(
    /^(?:\d{1,2}\s+)?([A-Za-z]+)\.?,?\s+((?:19|20)\d{2})$/
  )
  if (textMy) {
    const m = normalizeAwardMonth(textMy[1])
    if (m) return `${textMy[2]}-${m}`
  }

  // YYYY Month (e.g., "2025 Sep")
  const textYm = cleaned.match(/^((?:19|20)\d{2})\s+([A-Za-z]+)\.?$/)
  if (textYm) {
    const m = normalizeAwardMonth(textYm[2])
    if (m) return `${textYm[1]}-${m}`
  }

  // Bare 4-digit year
  const y = cleaned.match(/^((?:19|20)\d{2})$/)
  if (y) return y[1]

  return cleaned
}

export function parseMonthYear(raw: string): { month: string; year: string } {
  const cleaned = repairPdfArtifacts(String(raw ?? ""))
    .trim()
    .replace(/^[(\[]+|[)\]]+$/g, "")
    .trim()
  if (!cleaned) return { month: "", year: "" }

  const normalized = normalizeDateToYearMonth(cleaned)
  const ym = normalized.match(/^((?:19|20)\d{2})-(\d{2})$/)
  if (ym) return { month: ym[2], year: ym[1] }

  const yOnly = normalized.match(/^((?:19|20)\d{2})$/)
  if (yOnly) return { month: "", year: yOnly[1] }

  // Fallback: extract month and year loosely
  const yearMatch = cleaned.match(/\b((?:19|20)\d{2})\b/)
  const tokens = cleaned.split(/[\s,/-]+/)
  let month = ""
  for (const tok of tokens) {
    const candidate = normalizeAwardMonth(tok)
    if (candidate) {
      month = candidate
      break
    }
  }
  return { month, year: yearMatch ? yearMatch[1] : "" }
}

// ---------------------------------------------------------------------------
// Text, PDF Artifact & Field Cleaning
// ---------------------------------------------------------------------------

export function repairPdfArtifacts(raw: string): string {
  return String(raw ?? "")
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl")
    .replace(/\u00A0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    // Soft hyphen between word chars (common in PDF hyphenation / non-breaking hyphen)
    .replace(/([A-Za-z0-9])\u00AD([A-Za-z0-9])/g, "$1-$2")
    .replace(/\u00AD/g, "")
    // Replacement character (U+FFFD) often replaces non-breaking hyphen U+2011 in PDF/OCR
    .replace(/([A-Za-z0-9])\uFFFD([A-Za-z0-9])/g, "$1-$2")
    .replace(/\s+\uFFFD\s+/g, " - ")
    .replace(/\uFFFD/g, "")
    // Normalize weird unicode dashes inside words only when clearly a hyphen (U+2010/U+2011)
    .replace(/[\u2010\u2011]/g, "-")
}

// Combined single-pass regex for A/I leading-letter splits caused by CSS tracking-widest
const TRACKED_AI_HEADINGS_RE =
  /\b(A)\s+(WARDS|BOUT|CHIEVEMENTS|CADEMIC|CTIVITIES|NALYST|RCHITECT|SSISTANT|PPLIED|RTIFICIAL)\b|\b(I)\s+(NFORMATION|NTELLIGENCE|NTERNSHIP|NTERN|NFRASTRUCTURE|NDONESIA|NTERNATIONAL|NDUSTRIAL|NSTITUTE)\b/g

const HAS_TRACKED_UPPER_RE = /[A-Z]\s+[A-Z]/

const STANDALONE_PREV_WORDS = new Set([
  "BATCH",
  "LEVEL",
  "GRADE",
  "TIER",
  "PHASE",
  "PART",
  "TYPE",
  "CLASS",
  "MODEL",
  "SERIES",
  "VERSION",
  "STAGE",
  "TRACK",
  "GROUP",
  "SECTION",
  "PLAN",
  "OPTION",
  "SYSTEM",
  "CATEGORY",
])

const LETTER_LANG_NEXT = new Set([
  "PROGRAMMING",
  "LANGUAGE",
  "SHARP",
  "STUDIO",
  "CODE",
  "DEVELOPER",
  "ENGINEER",
  "SCRIPT",
  "SHINY",
])

/**
 * Repairs letter-spacing splits introduced by Chromium CSS `tracking-widest` / `tracking-wider`
 * (e.g., "F ULLSTACK MACHINE LEARNING ENGINEER" -> "FULLSTACK MACHINE LEARNING ENGINEER",
 * "S U M M A R Y" -> "SUMMARY") without corrupting normal prose like "A list" or "I built".
 */
export function repairTrackedText(raw: string): string {
  let s = repairPdfArtifacts(raw)
  if (!s.trim()) return ""
  if (!HAS_TRACKED_UPPER_RE.test(s)) return s.replace(/\s{2,}/g, " ").trim()

  // 1. Fully letter-spaced runs of >= 3 single uppercase letters:
  //    e.g. "S U M M A R Y" or "E D U C A T I O N" or "W O R K   E X P E R I E N C E"
  s = s.replace(
    /(?<![A-Za-z])([A-Z](?: [A-Z]){2,})(?![A-Za-z])/g,
    (match) => match.replace(/ /g, "")
  )

  // 2. Targeted A/I leading-letter tracking splits (e.g., "A WARDS", "I NTERNSHIP")
  s = s.replace(TRACKED_AI_HEADINGS_RE, (_, a, aRest, i, iRest) =>
    a ? `${a}${aRest}` : `${i}${iRest}`
  )

  // 3. Leading single uppercase letter split from rest of ALL-CAPS word:
  //    e.g. "F ULLSTACK" -> "FULLSTACK", "P ROFESSIONAL" -> "PROFESSIONAL"
  //    Excludes standalone English words "A" and "I", and guards against "C PROGRAMMING", "BATCH V".
  s = s.replace(
    /(^|[\s|/(\[-])([B-HJ-Z])\s+([A-Z]{2,})(?=$|[\s|/),.\]:;-])/g,
    (full, prefix: string, first: string, rest: string, offset: number, source: string) => {
      // Check previous word to avoid merging "BATCH V ..." or "GRADE B ..."
      const before = source.slice(0, offset).trim()
      const prevWord = before.split(/\s+/).pop()?.toUpperCase() ?? ""
      if (STANDALONE_PREV_WORDS.has(prevWord)) return full
      // Guard "C PROGRAMMING", "R STUDIO", "X RAY"
      if ((first === "C" || first === "R") && LETTER_LANG_NEXT.has(rest)) return full
      if (first === "X" && (rest === "RAY" || rest === "RAYS")) return full
      if (first === "E" && (rest === "COMMERCE" || rest === "LEARNING" || rest === "MAIL")) return full
      return `${prefix}${first}${rest}`
    }
  )

  return s.replace(/\s{2,}/g, " ").trim()
}

export function cleanPhone(raw: string): string {
  let s = repairPdfArtifacts(String(raw ?? "")).trim()
  // Strip leading icons/emojis (ES5-safe surrogate pairs) and non-phone symbols
  s = s.replace(/^(?:[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF•●▪▸‣◦·|\s])+/g, "")
  // Strip common labels: P:, Phone:, Tel:, Telp:, HP:, WA:, Mobile:, No. HP:
  s = s.replace(
    /^(?:(?:no\.?\s*)?(?:hp|telp|telepon|tel|phone|ph|mobile|mob|wa|whatsapp|p))\s*[:.\-]?\s*/i,
    ""
  )
  // Strip trailing separators
  s = s.replace(/[\s|,;•·]+$/g, "").trim()
  // Collapse excessive spaces inside phone number
  s = s.replace(/\s{2,}/g, " ")
  return s
}

export function cleanGpa(raw: string): string {
  let s = repairPdfArtifacts(String(raw ?? "")).trim()
  if (!s) return ""
  // Strip outer parentheses if wrapping the entire value
  if (s.startsWith("(") && s.endsWith(")")) {
    s = s.slice(1, -1).trim()
  }
  // Strip only the GPA / IPK / CGPA label prefix
  s = s.replace(
    /^(?:c?gpa|ipk|indeks\s+prestasi(?:\s+kumulatif)?)\s*[:=\-]?\s*/i,
    ""
  )
  // Normalize spaces around slash in "3.80 / 4.00"
  s = s.replace(/\s*\/\s*/g, "/")
  // Convert Indonesian decimal comma like "3,80" -> "3.80"
  s = s.replace(/^(\d),(\d{1,2})(\/\d[.,]\d{1,2})?$/, (_, a, b, scale) => {
    const cleanScale = scale ? scale.replace(",", ".") : ""
    return `${a}.${b}${cleanScale}`
  })
  return s.trim()
}

const LEADING_BULLET_RE =
  /^(?:[•●▪■▫▸▹‣◦○❖➢➤·]\s*|[-*–—+]\s+)/

export function hasLeadingBullet(raw: string): boolean {
  return LEADING_BULLET_RE.test(String(raw ?? "").trimStart())
}

export function cleanBulletLine(raw: string): string {
  let s = repairPdfArtifacts(String(raw ?? "")).trim()
  // Strip repeated bullet prefixes if OCR doubled them
  while (LEADING_BULLET_RE.test(s)) {
    s = s.replace(LEADING_BULLET_RE, "").trimStart()
  }
  return s.replace(/\s{2,}/g, " ").trim()
}

const PLACEHOLDER_PROJECT_LINK_RE =
  /^(?:portfolio\s*link|link\s*portofolio|project\s*link|link\s*proyek|demo\s*link|live\s*demo|view\s*project|github\s*link|repo(?:sitory)?\s*link|link|tautan(?:\s*portofolio)?|lihat\s*proyek)$/i

export function isPlaceholderProjectUrl(raw: string): boolean {
  const s = String(raw ?? "").trim()
  if (!s) return false
  return PLACEHOLDER_PROJECT_LINK_RE.test(s)
}

export function normalizeDisplayUrl(raw: string): string {
  const s = repairPdfArtifacts(String(raw ?? ""))
    .trim()
    .replace(/^[(\[<]+|[)\]>.,;]+$/g, "")
    .trim()
  if (!s) return ""
  return s
    .replace(/^https?:\/\/(?:www\.)?/i, "")
    .replace(/^www\./i, "")
    .replace(/\/+$/, "")
}

export function normalizeProjectUrl(raw: string): string {
  const s = repairPdfArtifacts(String(raw ?? ""))
    .trim()
    .replace(/^[(\[<]+|[)\]>.,;]+$/g, "")
    .trim()
  if (!s || isPlaceholderProjectUrl(s)) return ""
  // Real project URLs must contain a scheme or a valid domain with a dot
  if (!/^https?:\/\//i.test(s) && !/[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(s)) {
    return ""
  }
  return s
}

// ---------------------------------------------------------------------------
// Language Detection ("en" | "id")
// ---------------------------------------------------------------------------

const EN_HEADING_SIGNALS = [
  "professional experience",
  "work experience",
  "selected projects",
  "awards & certifications",
  "technical skills",
  "portfolio link",
  "education",
  "languages",
  "summary",
]

const ID_HEADING_SIGNALS = [
  "pengalaman profesional",
  "pengalaman kerja",
  "proyek pilihan",
  "penghargaan & sertifikasi",
  "penghargaan dan sertifikasi",
  "link portofolio",
  "ringkasan",
  "pendidikan",
  "keahlian",
  "keterampilan",
  "bahasa",
  "skripsi:",
  "tugas akhir:",
]

const EN_WORD_RE =
  /\b(?:built|designed|developed|engineered|implemented|deployed|managed|reduced|improved|increased|automated|integrated|trained|evaluated|collaborated|maintained|delivered|launched|led|researched|validated|production|pipeline|with|using|across|from|and|for|the|present|thesis|gpa|native|intermediate|fluent)\b/gi

const ID_WORD_RE =
  /\b(?:membangun|mengembangkan|merancang|mengimplementasikan|mengelola|memimpin|meningkatkan|mengoptimalkan|mengurangi|membuat|menyusun|mengintegrasikan|melakukan|menganalisis|berbasis|menggunakan|sebagai|untuk|dengan|pada|dari|dalam|yang|dan|atau|sekarang|saat\s+ini|skripsi|ipk|penghargaan|sertifikasi|pendidikan|pengalaman|keahlian|juara|tingkat|nasional|mahasiswa)\b/gi

function serializeResumeForLang(data: ResumeData): string {
  const parts: string[] = [
    data.personalInfo?.headline ?? "",
    data.summary ?? "",
    ...(data.experiences ?? []).flatMap((e) => [e.position, e.location, e.description]),
    ...(data.organizations ?? []).flatMap((o) => [o.position, o.description]),
    ...(data.projects ?? []).flatMap((p) => [p.name, p.description]),
    ...(data.education ?? []).flatMap((e) => [
      e.degree,
      e.field,
      e.thesisTitle ?? "",
      e.thesisDescription ?? "",
    ]),
    ...(data.research ?? []).flatMap((r) => [r.title, r.status, r.description]),
    ...(data.skillGroups ?? []).map((g) => g.title),
    ...(data.awards ?? []).map((a) => `${a.title} ${a.organizer}`),
    ...(data.languages ?? []),
  ]
  return parts.filter(Boolean).join("\n")
}

export function detectResumeLanguage(dataOrText: ResumeData | string): "en" | "id" {
  const text =
    typeof dataOrText === "string"
      ? dataOrText
      : serializeResumeForLang(dataOrText)

  const lower = text.toLowerCase()
  let enScore = 0
  let idScore = 0

  for (const sig of EN_HEADING_SIGNALS) {
    if (lower.includes(sig)) enScore += 4
  }
  for (const sig of ID_HEADING_SIGNALS) {
    if (lower.includes(sig)) idScore += 5
  }

  const enMatches = lower.match(EN_WORD_RE)
  const idMatches = lower.match(ID_WORD_RE)
  enScore += enMatches ? enMatches.length : 0
  idScore += idMatches ? idMatches.length * 1.35 : 0

  return idScore > enScore ? "id" : "en"
}

// ---------------------------------------------------------------------------
// Full ResumeData Normalizer
// ---------------------------------------------------------------------------

const SCHOOL_LEVEL_RE =
  /\b(?:sma|smk|sman|smkn|man\s+\d+|ma\s+[a-z]|madrasah\s+aliyah|high\s+school|senior\s+high|sekolah\s+menengah)\b/i

function cleanBulletsText(raw: string): string {
  return String(raw ?? "")
    .split("\n")
    .map((line) => cleanBulletLine(line))
    .filter(Boolean)
    .join("\n")
}

function normalizeStartEnd(
  startRaw: string,
  endRaw: string,
  currentFlag?: boolean
): { startDate: string; endDate: string; current: boolean } {
  const isEndPresent = isPresentToken(endRaw)
  const current = Boolean(currentFlag || isEndPresent)
  const startDate = normalizeDateToYearMonth(startRaw)
  const endDate = current ? "" : normalizeDateToYearMonth(endRaw)
  return { startDate, endDate, current }
}

function dedupeStrings(list: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const cleaned = cleanBulletLine(raw)
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(cleaned)
  }
  return out
}

export function normalizeResumeFields(data: ResumeData): ResumeData {
  const p = data.personalInfo ?? ({} as ResumePersonalInfo)
  const personalInfo: ResumePersonalInfo = {
    fullName: repairTrackedText(p.fullName ?? ""),
    headline: p.headline ? repairTrackedText(p.headline) : "",
    email: repairPdfArtifacts(p.email ?? "").trim(),
    phone: cleanPhone(p.phone ?? ""),
    location: repairPdfArtifacts(p.location ?? "").trim(),
    linkedin: normalizeDisplayUrl(p.linkedin ?? ""),
    portfolio: normalizeDisplayUrl(p.portfolio ?? ""),
    ...(p.photo ? { photo: p.photo } : {}),
  }

  const summary = repairPdfArtifacts(data.summary ?? "")
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()

  const experiences: ResumeExperience[] = (data.experiences ?? [])
    .map((exp, idx) => {
      const dates = normalizeStartEnd(exp.startDate, exp.endDate, exp.current)
      return {
        id: exp.id || `exp_${idx + 1}`,
        company: repairPdfArtifacts(exp.company ?? "").trim(),
        position: repairPdfArtifacts(exp.position ?? "").trim(),
        location: repairPdfArtifacts(exp.location ?? "").trim(),
        startDate: dates.startDate,
        endDate: dates.endDate,
        current: dates.current,
        description: cleanBulletsText(exp.description ?? ""),
      }
    })
    .filter((e) => e.company || e.position || e.description)

  const organizations: ResumeOrganization[] = (data.organizations ?? [])
    .map((org, idx) => {
      const dates = normalizeStartEnd(org.startDate, org.endDate, org.current)
      return {
        id: org.id || `org_${idx + 1}`,
        organization: repairPdfArtifacts(org.organization ?? "").trim(),
        position: repairPdfArtifacts(org.position ?? "").trim(),
        location: repairPdfArtifacts(org.location ?? "").trim(),
        startDate: dates.startDate,
        endDate: dates.endDate,
        current: dates.current,
        description: cleanBulletsText(org.description ?? ""),
      }
    })
    .filter((o) => o.organization || o.position || o.description)

  const research: ResumeResearch[] = (data.research ?? [])
    .map((rs, idx) => {
      const dates = normalizeStartEnd(rs.startDate, rs.endDate, rs.current)
      return {
        id: rs.id || `rs_${idx + 1}`,
        title: repairPdfArtifacts(rs.title ?? "").trim(),
        status: repairPdfArtifacts(rs.status ?? "").trim(),
        organization: repairPdfArtifacts(rs.organization ?? "").trim(),
        location: repairPdfArtifacts(rs.location ?? "").trim(),
        startDate: dates.startDate,
        endDate: dates.endDate,
        current: dates.current,
        description: cleanBulletsText(rs.description ?? ""),
      }
    })
    .filter((r) => r.title || r.organization || r.description)

  const projects: ResumeProject[] = (data.projects ?? [])
    .map((proj, idx) => {
      const techs = (proj.technologies ?? [])
        .map((t) => repairPdfArtifacts(String(t ?? "")).trim())
        .filter((t) => t && !isPlaceholderProjectUrl(t))
      return {
        id: proj.id || `proj_${idx + 1}`,
        name: repairPdfArtifacts(proj.name ?? "").trim(),
        description: cleanBulletsText(proj.description ?? ""),
        url: normalizeProjectUrl(proj.url ?? ""),
        technologies: techs,
      }
    })
    .filter((p) => p.name || p.description)

  const education: ResumeEducation[] = (data.education ?? [])
    .map((edu, idx) => {
      const institution = repairPdfArtifacts(edu.institution ?? "").trim()
      const degree = repairPdfArtifacts(edu.degree ?? "").trim()
      const field = repairPdfArtifacts(edu.field ?? "").trim()
      const inferredLevel: "univ" | "school" =
        edu.level === "school" || SCHOOL_LEVEL_RE.test(`${institution} ${degree}`)
          ? "school"
          : "univ"
      return {
        id: edu.id || `edu_${idx + 1}`,
        institution,
        degree,
        field,
        startDate: normalizeDateToYearMonth(edu.startDate ?? ""),
        endDate: normalizeDateToYearMonth(edu.endDate ?? ""),
        gpa: cleanGpa(edu.gpa ?? ""),
        level: inferredLevel,
        thesisTitle: repairPdfArtifacts(edu.thesisTitle ?? "")
          .replace(/\s*\n\s*/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim(),
        thesisDescription: cleanBulletsText(edu.thesisDescription ?? ""),
        researchTitle: repairPdfArtifacts(edu.researchTitle ?? "")
          .replace(/\s*\n\s*/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim(),
        researchDescription: cleanBulletsText(edu.researchDescription ?? ""),
      }
    })
    .filter((e) => e.institution || e.degree || e.field)

  const skillGroups: ResumeSkillGroup[] = (data.skillGroups ?? [])
    .map((g, idx) => ({
      id: g.id || `sg_${idx + 1}`,
      title: repairPdfArtifacts(g.title ?? "").replace(/:$/, "").trim(),
      items: dedupeStrings(
        (g.items ?? []).map((x) => repairPdfArtifacts(String(x ?? "")).trim())
      ),
    }))
    .filter((g) => g.title || g.items.length > 0)

  const skills: ResumeSkill[] = (data.skills ?? [])
    .map((s, idx) => ({
      id: s.id || `sk_${idx + 1}`,
      name: repairPdfArtifacts(s.name ?? "").trim(),
      level: s.level || "intermediate",
    }))
    .filter((s) => s.name)

  const awards: ResumeAward[] = (data.awards ?? [])
    .map((a, idx) => {
      let month = normalizeAwardMonth(a.month ?? "")
      let year = repairPdfArtifacts(a.year ?? "").trim()
      if (year && !/^\d{4}$/.test(year)) {
        const parsed = parseMonthYear(year)
        if (!month && parsed.month) month = parsed.month
        year = parsed.year || year
      }
      return {
        id: a.id || `aw_${idx + 1}`,
        title: cleanBulletLine(a.title ?? ""),
        organizer: repairPdfArtifacts(a.organizer ?? "").trim(),
        month,
        year,
      }
    })
    .filter((a) => a.title)

  const certifications = dedupeStrings(data.certifications ?? [])
  const achievements = dedupeStrings(data.achievements ?? [])
  const languages = dedupeStrings(data.languages ?? [])

  return {
    personalInfo,
    summary,
    experiences,
    organizations,
    education,
    research,
    skills,
    skillGroups,
    projects,
    certifications,
    achievements,
    awards,
    languages,
  }
}
