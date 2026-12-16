// Deterministic anti-slop, output sanitization, numeric grounding verification,
// fact preservation, translation locking, and ATS source-verification guardrails.
// Kept free of runtime internal imports so it runs natively under both Next.js
// and `node --experimental-strip-types`.

import type { ATSAnalysis, JobPosting, ResumeAward, ResumeData, ResumeSkillGroup } from "@/types"

// ---------- Anti-Slop Dictionaries ----------

export const BANNED_SLOP_PHRASES_EN: readonly string[] = [
  "spearheaded",
  "orchestrated",
  "leveraged",
  "pioneered",
  "revolutionized",
  "synergized",
  "championed",
  "fostered",
  "navigated",
  "utilizing",
  "seamlessly",
  "effectively",
  "proactively",
  "holistically",
  "robust",
  "cutting-edge",
  "world-class",
  "proven track record",
  "results-driven",
  "detail-oriented",
  "self-motivated",
  "passionate",
  "dynamic",
  "visionary",
  "go-getter",
  "team player",
  "hardworking",
  "fast learner",
  "hit the ground running",
  "responsible for",
  "duties included",
]

export const BANNED_SLOP_PHRASES_ID: readonly string[] = [
  "berdedikasi tinggi",
  "profesional berpengalaman",
  "pekerja keras",
  "ulet",
  "disiplin",
  "jujur",
  "teliti dan terorganisir",
  "mudah beradaptasi",
  "cepat belajar",
  "mampu bekerja di bawah tekanan",
  "memiliki motivasi tinggi",
  "antusiasme tinggi",
  "siap berkontribusi untuk tim anda",
  "siap berkontribusi untuk perusahaan anda",
  "berorientasi pada hasil",
  "dinamis",
  "visioner",
  "komprehensif",
  "holistik",
  "secara optimal",
  "secara signifikan",
  "maksimal",
  "sinergi",
  "mengakselerasi",
  "mengorkestrasi",
  "rekam jejak terbukti",
  "bertanggung jawab untuk",
  "bertugas untuk",
  "di mana",
]

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

// ---------- Plain-Text Cleanup & Slop Scrubbing ----------

const LEADING_PREAMBLE_PATTERNS: readonly RegExp[] = [
  /^(?:tentu|baik|oke|siap)(?:[,.!\s]+(?:berikut(?:\s+adalah|\s+ini)?|ini\s+adalah))?[^\n:]{0,120}:\s*\n+/i,
  /^(?:berikut(?:\s+adalah|\s+ini)?|ini\s+adalah|silakan)[^\n:]{0,120}:\s*\n+/i,
  /^(?:tentu(?:,\s*)?)?(?:berikut(?:\s+adalah|\s+ini)?|ini\s+adalah)[^\n:]{0,100}:\s*/i,
  /^(?:sure|certainly|of course)(?:[,.!\s]+(?:here(?:'s| is| are)|below is))?[^\n:]{0,120}:\s*\n+/i,
  /^(?:here(?:'s| is| are)|below is)[^\n:]{0,120}:\s*\n+/i,
  /^(?:sure,\s*)?(?:here(?:'s| is| are)|below is)[^\n:]{0,100}:\s*/i,
]

const TRAILING_CHATTER_RE =
  /\n{2,}(?:semoga membantu|silakan sesuaikan|jika (?:ada|ingin)[^\n]*|hope this helps|feel free to[^\n]*|let me know if[^\n]*)[\s\S]{0,220}$/i

export function scrubSlopFormatting(text: string): string {
  if (!text) return ""
  let out = String(text)
    .replace(/\r\n/g, "\n")
    // Remove markdown bold/italic wrappers
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    // Replace em-dashes with commas (cleanly avoiding double punctuation)
    .replace(/\s*—\s*/g, ", ")
    // Replace spaced clause en-dashes (while preserving date ranges like 2022–2024)
    .replace(/(?<!\d)\s+–\s+(?!\d)/g, ", ")
    // Clean punctuation collisions introduced by dash replacement
    .replace(/,\s*,+/g, ", ")
    .replace(/([.:;!?])\s*,/g, "$1")

  // Strip weak opening filler per line when cleanly replaceable
  out = out
    .split("\n")
    .map((line) => {
      let l = line.replace(/[ \t]{2,}/g, " ").trim()
      const weakOpeners = [
        /^bertanggung jawab untuk\s+/i,
        /^bertugas untuk\s+/i,
        /^responsible for\s+/i,
        /^duties included\s+/i,
      ]
      for (const re of weakOpeners) {
        if (re.test(l)) {
          const rest = l.replace(re, "").trim()
          if (rest.length >= 3) {
            l = rest.charAt(0).toUpperCase() + rest.slice(1)
          }
          break
        }
      }
      return l
    })
    .join("\n")

  return out.replace(/\n{3,}/g, "\n\n").trim()
}

export function cleanPlainTextLLMOutput(
  raw: string,
  opts?: { bulletLines?: boolean },
): string {
  if (!raw) return ""
  let out = String(raw)
    // Strip reasoning / thought blocks
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/\r\n/g, "\n")
    .trim()

  // Strip leading conversational preambles before checking code fences
  const stripLeadingPreamble = (s: string): string => {
    for (const re of LEADING_PREAMBLE_PATTERNS) {
      if (re.test(s)) {
        return s.replace(re, "").trim()
      }
    }
    return s
  }

  out = stripLeadingPreamble(out)

  // Strip trailing conversational chatter before checking closing code fences
  out = out.replace(TRAILING_CHATTER_RE, "").trim()

  // Unwrap markdown fenced code blocks (whole output or fence lines inside)
  const fullFence = out.match(/^```[a-z0-9_-]*\s*\n?([\s\S]*?)\n?```\s*$/i)
  if (fullFence) {
    out = fullFence[1].trim()
  } else {
    out = out
      .replace(/^```[a-z0-9_-]*\s*$/gim, "")
      .replace(/^```[a-z0-9_-]*\s*\n?/i, "")
      .replace(/\n?```\s*$/i, "")
      .trim()
  }

  // Re-check preamble in case it lived inside a fenced block
  out = stripLeadingPreamble(out)

  // Strip markdown headings, single-backtick inline code, bold/italic
  out = out
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/(?<!`)`([^`\n]+)`(?!`)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")

  if (opts?.bulletLines) {
    const lines = out
      .split("\n")
      .map((line) =>
        line
          .trim()
          .replace(/^[-*•●▪▸►–—]\s*/, "")
          .replace(/^\d+[.)]\s+/, "")
          .replace(/^\*([^*\n]+)\*$/, "$1")
          .replace(/^["“]|["”]$/g, "")
          .trim(),
      )
      .filter(Boolean)
    out = lines.join("\n")
  } else {
    // Strip single-asterisk italics without touching bullets in normal prose
    out = out.replace(/(?<!\w)\*([^*\n]+)\*(?!\w)/g, "$1")
  }

  // Strip surrounding quotation marks if the entire output was wrapped in quotes
  if (/^["“][\s\S]+["”]$/.test(out) && !out.slice(1, -1).includes('"')) {
    out = out.slice(1, -1).trim()
  }

  return scrubSlopFormatting(out)
}

export function detectSlopIssues(text: string, lang: "id" | "en"): string[] {
  if (!text) return []
  const issues: string[] = []
  const seen = new Set<string>()
  const add = (label: string) => {
    const k = label.toLowerCase()
    if (!seen.has(k)) {
      seen.add(k)
      issues.push(label)
    }
  }

  if (text.includes("—")) {
    add("em-dash (—)")
  }

  if (lang === "en") {
    if (/\bnot only\b[^.\n]{1,120}\bbut also\b/i.test(text)) {
      add("not only ... but also")
    }
    if (/\bnot just\b[^.\n]{1,80}\bit(?:'s| is)\b/i.test(text)) {
      add("not just ... it's")
    }
  }

  const dict = lang === "en" ? BANNED_SLOP_PHRASES_EN : BANNED_SLOP_PHRASES_ID
  for (const phrase of dict) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegex(phrase)}(?![a-z0-9])`, "i")
    if (re.test(text)) {
      add(phrase)
    }
  }

  return issues
}

// ---------- Numeric Grounding Verification ----------

type NumericUnit = "percent" | "multiplier" | "plus" | "plain"

interface ParsedNumber {
  raw: string
  unit: NumericUnit
  value: number
}

// Matches standalone numeric tokens (including percentages, multipliers, 100+,
// abbreviated scales like 50k, thousands-grouped numbers like 20,000 / 20.000,
// and decimals like 3.80) while skipping digits glued inside identifiers such as
// YOLOv8, HTML5, K3, 5S, S1, D3, B2B, or ordinals like 1st/2nd/3rd.
const NUMBER_TOKEN_RE =
  /(?<![a-z0-9])(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)(%|x(?![a-z0-9])|\+|k(?![a-z0-9])|m(?![a-z0-9])|b(?![a-z0-9])|rb(?![a-z0-9])|jt(?![a-z0-9]))?(?![a-z0-9])/gi

function parseNumericValue(numStr: string, suffix: string): number {
  let normalized = numStr
  // Thousands-grouped format: 20,000 or 1,200,000 or 20.000
  if (/^\d{1,3}(?:,\d{3})+$/.test(normalized)) {
    normalized = normalized.replace(/,/g, "")
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(normalized)) {
    normalized = normalized.replace(/\./g, "")
  } else if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(normalized)) {
    normalized = normalized.replace(/,/g, "")
  } else if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(normalized)) {
    normalized = normalized.replace(/\./g, "").replace(",", ".")
  } else {
    normalized = normalized.replace(",", ".")
  }

  let val = Number.parseFloat(normalized)
  if (!Number.isFinite(val)) return Number.NaN

  const s = suffix.toLowerCase()
  if (s === "k" || s === "rb") val *= 1_000
  else if (s === "m" || s === "jt") val *= 1_000_000
  else if (s === "b") val *= 1_000_000_000
  return val
}

function parseNumbers(text: string): ParsedNumber[] {
  const results: ParsedNumber[] = []
  const str = String(text || "")
  // Ignore URLs and email addresses so IDs in links don't pollute numeric checks
  const cleaned = str
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, " ")

  let match: RegExpExecArray | null
  NUMBER_TOKEN_RE.lastIndex = 0
  while ((match = NUMBER_TOKEN_RE.exec(cleaned)) !== null) {
    const digits = match[1]
    const suffix = match[2] || ""
    const raw = `${digits}${suffix}`
    const value = parseNumericValue(digits, suffix)
    if (!Number.isFinite(value)) continue

    let unit: NumericUnit = "plain"
    if (suffix === "%") unit = "percent"
    else if (suffix.toLowerCase() === "x") unit = "multiplier"
    else if (suffix === "+") unit = "plus"

    results.push({ raw, unit, value })
  }
  return results
}

export function extractNumbers(text: string): Set<string> {
  const out = new Set<string>()
  for (const p of parseNumbers(text)) {
    out.add(p.raw)
  }
  return out
}

export function findUngroundedNumbers(sourceText: string, generatedText: string): string[] {
  const srcParsed = parseNumbers(sourceText)
  const genParsed = parseNumbers(generatedText)
  if (genParsed.length === 0) return []

  const srcPercent = new Set<number>()
  const srcMultiplier = new Set<number>()
  const srcPlus = new Set<number>()
  const srcPlain = new Set<number>()

  for (const p of srcParsed) {
    if (p.unit === "percent") {
      srcPercent.add(p.value)
      srcPlain.add(p.value)
    } else if (p.unit === "multiplier") {
      srcMultiplier.add(p.value)
      srcPlain.add(p.value)
    } else if (p.unit === "plus") {
      srcPlus.add(p.value)
      srcPlain.add(p.value)
    } else {
      srcPlain.add(p.value)
    }
  }

  // Also capture spelled-out percent in source (e.g. "40 persen" / "40 percent")
  const percentWordRe = /(\d+(?:[.,]\d+)?)\s*(?:persen|percent)\b/gi
  let m: RegExpExecArray | null
  while ((m = percentWordRe.exec(sourceText)) !== null) {
    const val = parseNumericValue(m[1], "")
    if (Number.isFinite(val)) srcPercent.add(val)
  }

  // Also capture spelled-out scale words in source (e.g. "20 ribu", "5 juta")
  const scaleWordRe = /(\d+(?:[.,]\d+)?)\s*(ribu|juta|miliar|thousand|million)\b/gi
  while ((m = scaleWordRe.exec(sourceText)) !== null) {
    const base = parseNumericValue(m[1], "")
    const word = m[2].toLowerCase()
    if (!Number.isFinite(base)) continue
    if (word === "ribu" || word === "thousand") srcPlain.add(base * 1_000)
    else if (word === "juta" || word === "million") srcPlain.add(base * 1_000_000)
    else if (word === "miliar") srcPlain.add(base * 1_000_000_000)
  }

  // Extract 4-digit years and months from ISO dates in source (e.g. 2024-07)
  const isoDateRe = /\b((?:19|20)\d{2})-(\d{2})\b/g
  while ((m = isoDateRe.exec(sourceText)) !== null) {
    srcPlain.add(Number(m[1]))
    srcPlain.add(Number(m[2]))
  }

  const ungrounded: string[] = []
  const seen = new Set<string>()

  for (const g of genParsed) {
    let grounded = false
    if (g.unit === "percent") {
      grounded = srcPercent.has(g.value)
    } else if (g.unit === "multiplier") {
      grounded = srcMultiplier.has(g.value)
    } else if (g.unit === "plus") {
      grounded = srcPlus.has(g.value) || srcPlain.has(g.value)
    } else {
      grounded = srcPlain.has(g.value)
    }

    if (!grounded && !seen.has(g.raw)) {
      seen.add(g.raw)
      ungrounded.push(g.raw)
    }
  }

  return ungrounded
}

// ---------- Resume Text Flattening ----------

export function flattenResumeText(resume: ResumeData): string {
  const safeArr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
  const p = resume?.personalInfo || ({} as ResumeData["personalInfo"])
  return [
    p.fullName ?? "",
    p.headline ?? "",
    p.location ?? "",
    resume?.summary ?? "",
    ...safeArr<any>(resume?.experiences).map(
      (e) => `${e?.position ?? ""} ${e?.company ?? ""} ${e?.location ?? ""} ${e?.startDate ?? ""} ${e?.endDate ?? ""} ${e?.description ?? ""}`,
    ),
    ...safeArr<any>(resume?.organizations).map(
      (o) => `${o?.position ?? ""} ${o?.organization ?? ""} ${o?.location ?? ""} ${o?.startDate ?? ""} ${o?.endDate ?? ""} ${o?.description ?? ""}`,
    ),
    ...safeArr<any>(resume?.education).map(
      (e) =>
        `${e?.degree ?? ""} ${e?.field ?? ""} ${e?.institution ?? ""} ${e?.startDate ?? ""} ${e?.endDate ?? ""} ${e?.gpa ?? ""} ${e?.thesisTitle ?? ""} ${e?.thesisDescription ?? ""} ${e?.researchTitle ?? ""} ${e?.researchDescription ?? ""}`,
    ),
    ...safeArr<any>(resume?.research).map(
      (r) => `${r?.title ?? ""} ${r?.status ?? ""} ${r?.organization ?? ""} ${r?.location ?? ""} ${r?.startDate ?? ""} ${r?.endDate ?? ""} ${r?.description ?? ""}`,
    ),
    ...safeArr<any>(resume?.skills).map((s) => `${s?.name ?? ""}`),
    ...safeArr<any>(resume?.skillGroups).flatMap((g) => [g?.title ?? "", ...safeArr<string>(g?.items)]),
    ...safeArr<any>(resume?.projects).map(
      (pr) => `${pr?.name ?? ""} ${pr?.description ?? ""} ${safeArr<string>(pr?.technologies).join(" ")}`,
    ),
    ...safeArr<string>(resume?.certifications),
    ...safeArr<string>(resume?.achievements),
    ...safeArr<any>(resume?.awards).map((a) =>
      typeof a === "string" ? a : `${a?.title ?? ""} ${a?.organizer ?? ""} ${a?.month ?? ""} ${a?.year ?? ""}`,
    ),
    ...safeArr<string>(resume?.languages),
  ]
    .filter(Boolean)
    .join("\n")
}

export function flattenJobText(job: JobPosting): string {
  const safeArr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
  return [
    job?.position ?? "",
    job?.description ?? "",
    ...safeArr<string>(job?.keyRequirements),
    ...safeArr<string>(job?.preferredQualifications),
    ...safeArr<string>(job?.responsibilities),
    ...safeArr<string>(job?.educationRequirements),
    ...safeArr<any>(job?.jobStreams).map(
      (s) => `${s?.name ?? ""} ${s?.description ?? ""} ${safeArr<string>(s?.preferredBackgrounds).join(" ")}`,
    ),
  ]
    .filter(Boolean)
    .join("\n")
}

// ---------- Hardened Fact Preservation (Optimizer) ----------

function normKey(s: unknown): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

function splitCleanBullets(desc: string): string[] {
  return scrubSlopFormatting(desc)
    .split("\n")
    .map((l) => l.trim().replace(/^[-*•●▪▸►–—]\s*/, "").trim())
    .filter(Boolean)
}

function tokenOverlapScore(a: string, b: string): number {
  const tokA = new Set(normKey(a).split(" ").filter((w) => w.length >= 3))
  const tokB = new Set(normKey(b).split(" ").filter((w) => w.length >= 3))
  if (tokA.size === 0 || tokB.size === 0) return 0
  let hits = 0
  tokA.forEach((t) => {
    if (tokB.has(t)) hits++
  })
  return hits / Math.max(tokA.size, tokB.size)
}

function guardDescriptionLines(
  originalDesc: string,
  optimizedDesc: string,
  fullOriginalText: string,
  fieldLabel: string,
  warnings: string[],
): string {
  const origLines = splitCleanBullets(originalDesc)
  const optLines = splitCleanBullets(optimizedDesc)

  if (optLines.length === 0) return originalDesc
  if (origLines.length === 0) {
    // Original had no description; reject any lines introducing ungrounded numbers
    const bad = findUngroundedNumbers(fullOriginalText, optLines.join("\n"))
    if (bad.length > 0) {
      warnings.push(`${fieldLabel}: ungrounded numbers blocked (${bad.join(", ")})`)
      return originalDesc
    }
    return optLines.join("\n")
  }

  if (optLines.length === origLines.length) {
    const safeLines = optLines.map((line, i) => {
      const bad = findUngroundedNumbers(fullOriginalText, line)
      if (bad.length > 0) {
        warnings.push(`${fieldLabel} line ${i + 1}: reverted ungrounded numbers (${bad.join(", ")})`)
        return origLines[i]
      }
      return line
    })
    return safeLines.join("\n")
  }

  // Different line count: verify every line; revert offending lines to best matching original line
  const usedOrig = new Set<number>()
  let revertedAll = false
  const safeLines: string[] = []
  for (let i = 0; i < optLines.length; i++) {
    const line = optLines[i]
    const bad = findUngroundedNumbers(fullOriginalText, line)
    if (bad.length === 0) {
      safeLines.push(line)
      continue
    }
    warnings.push(`${fieldLabel} line ${i + 1}: reverted ungrounded numbers (${bad.join(", ")})`)
    let bestIdx = -1
    let bestScore = -1
    for (let j = 0; j < origLines.length; j++) {
      if (usedOrig.has(j)) continue
      const score = tokenOverlapScore(line, origLines[j])
      if (score > bestScore) {
        bestScore = score
        bestIdx = j
      }
    }
    if (bestIdx >= 0 && bestScore > 0) {
      usedOrig.add(bestIdx)
      safeLines.push(origLines[bestIdx])
    } else {
      revertedAll = true
      break
    }
  }
  return revertedAll ? origLines.join("\n") : safeLines.join("\n")
}

// Generic matcher: matches optimized items to original items by:
// 1) exact id
// 2) normalized composite key(s)
// 3) index fallback when counts match (recovers LLM ID renumbering without dropping edits)
function matchItems<T extends { id: string }>(
  originals: T[],
  optimized: T[],
  getKeys: (item: T) => string[],
): Array<{ orig: T; opt: T | null }> {
  const consumedOrig = new Set<number>()
  const matchedPairs: Array<{ orig: T; opt: T | null }> = []
  const origIdMap = new Map<string, number>()
  originals.forEach((item, idx) => {
    if (item.id) origIdMap.set(item.id, idx)
  })

  const findByKeys = (optItem: T): number => {
    const optKeys = getKeys(optItem).filter(Boolean)
    for (const ok of optKeys) {
      for (let i = 0; i < originals.length; i++) {
        if (consumedOrig.has(i)) continue
        const origKeys = getKeys(originals[i]).filter(Boolean)
        if (origKeys.includes(ok)) return i
      }
    }
    return -1
  }

  const unmatchedOptIndices: number[] = []
  const resolvedByOptIdx = new Map<number, number>()

  // Pass 1: exact id
  optimized.forEach((optItem, optIdx) => {
    const oi = optItem.id ? origIdMap.get(optItem.id) : undefined
    if (oi !== undefined && !consumedOrig.has(oi)) {
      consumedOrig.add(oi)
      resolvedByOptIdx.set(optIdx, oi)
    } else {
      unmatchedOptIndices.push(optIdx)
    }
  })

  // Pass 2: normalized semantic keys
  const stillUnmatchedOpt: number[] = []
  for (const optIdx of unmatchedOptIndices) {
    const oi = findByKeys(optimized[optIdx])
    if (oi >= 0) {
      consumedOrig.add(oi)
      resolvedByOptIdx.set(optIdx, oi)
    } else {
      stillUnmatchedOpt.push(optIdx)
    }
  }

  // Pass 3: index fallback when remaining unmatched counts match
  const remainingOrigIndices: number[] = []
  originals.forEach((_, i) => {
    if (!consumedOrig.has(i)) remainingOrigIndices.push(i)
  })
  if (
    stillUnmatchedOpt.length > 0 &&
    stillUnmatchedOpt.length === remainingOrigIndices.length
  ) {
    for (let k = 0; k < stillUnmatchedOpt.length; k++) {
      const optIdx = stillUnmatchedOpt[k]
      const oi = remainingOrigIndices[k]
      consumedOrig.add(oi)
      resolvedByOptIdx.set(optIdx, oi)
    }
  }

  // Emit in LLM's reordered sequence
  optimized.forEach((optItem, optIdx) => {
    const oi = resolvedByOptIdx.get(optIdx)
    if (oi !== undefined) {
      matchedPairs.push({ orig: originals[oi], opt: optItem })
    }
  })

  // Append any original items dropped by LLM
  originals.forEach((origItem, idx) => {
    if (!consumedOrig.has(idx)) {
      matchedPairs.push({ orig: origItem, opt: null })
    }
  })

  return matchedPairs
}

export function preserveOriginalFacts(
  original: ResumeData,
  optimized: ResumeData,
): { resume: ResumeData; guardedWarnings: string[] } {
  const guardedWarnings: string[] = []
  const fullOriginalText = flattenResumeText(original)

  // 1) Experiences
  const experiences = matchItems(
    original.experiences || [],
    optimized.experiences || [],
    (e) => [
      `${normKey(e.company)}|${normKey(e.position)}`,
      normKey(e.company),
      normKey(e.position),
    ],
  ).map(({ orig, opt }, i) => ({
    ...orig,
    description: opt
      ? guardDescriptionLines(
          orig.description,
          opt.description,
          fullOriginalText,
          `experiences[${i}] (${orig.company || orig.position || orig.id})`,
          guardedWarnings,
        )
      : orig.description,
  }))

  // 2) Organizations
  const organizations = matchItems(
    original.organizations || [],
    optimized.organizations || [],
    (o) => [
      `${normKey(o.organization)}|${normKey(o.position)}`,
      normKey(o.organization),
    ],
  ).map(({ orig, opt }, i) => ({
    ...orig,
    description: opt
      ? guardDescriptionLines(
          orig.description,
          opt.description,
          fullOriginalText,
          `organizations[${i}] (${orig.organization || orig.id})`,
          guardedWarnings,
        )
      : orig.description,
  }))

  // 3) Research
  const research = matchItems(
    original.research || [],
    optimized.research || [],
    (r) => [normKey(r.title), `${normKey(r.organization)}|${normKey(r.startDate)}`],
  ).map(({ orig, opt }, i) => ({
    ...orig,
    description: opt
      ? guardDescriptionLines(
          orig.description,
          opt.description,
          fullOriginalText,
          `research[${i}] (${orig.title || orig.id})`,
          guardedWarnings,
        )
      : orig.description,
  }))

  // 4) Education
  const education = matchItems(
    original.education || [],
    optimized.education || [],
    (e) => [
      `${normKey(e.institution)}|${normKey(e.degree)}|${normKey(e.field)}`,
      `${normKey(e.institution)}|${normKey(e.degree)}`,
      normKey(e.institution),
    ],
  ).map(({ orig, opt }, i) => ({
    ...orig,
    thesisDescription:
      opt && typeof opt.thesisDescription === "string" && (orig.thesisDescription || "").trim()
        ? guardDescriptionLines(
            orig.thesisDescription || "",
            opt.thesisDescription,
            fullOriginalText,
            `education[${i}].thesisDescription`,
            guardedWarnings,
          )
        : orig.thesisDescription,
  }))

  // 5) Projects
  const projects = matchItems(
    original.projects || [],
    optimized.projects || [],
    (p) => [normKey(p.name), normKey(p.url)],
  ).map(({ orig, opt }, i) => ({
    ...orig,
    description: opt
      ? guardDescriptionLines(
          orig.description,
          opt.description,
          fullOriginalText,
          `projects[${i}] (${orig.name || orig.id})`,
          guardedWarnings,
        )
      : orig.description,
  }))

  // 6) Union-preserve skills & skillGroups (blocks invented skills AND restores partial deletions)
  const canonicalSkillMap = new Map<string, string>()
  for (const g of original.skillGroups || []) {
    for (const item of g.items || []) {
      const k = item.trim().toLowerCase()
      if (k && !canonicalSkillMap.has(k)) canonicalSkillMap.set(k, item.trim())
    }
  }
  for (const s of original.skills || []) {
    const k = s.name.trim().toLowerCase()
    if (k && !canonicalSkillMap.has(k)) canonicalSkillMap.set(k, s.name.trim())
  }

  const keptSkillKeys = new Set<string>()
  const keptGroups: ResumeSkillGroup[] = []
  for (const g of optimized.skillGroups || []) {
    const items: string[] = []
    for (const rawItem of g.items || []) {
      const k = String(rawItem ?? "").trim().toLowerCase()
      if (!k || !canonicalSkillMap.has(k) || keptSkillKeys.has(k)) continue
      keptSkillKeys.add(k)
      items.push(canonicalSkillMap.get(k)!)
    }
    if (items.length > 0) {
      keptGroups.push({
        id: g.id || `sg_${keptGroups.length + 1}`,
        title: scrubSlopFormatting(g.title || ""),
        items,
      })
    }
  }

  // Restore any original skillGroups items dropped by LLM
  for (const origGroup of original.skillGroups || []) {
    const missingItems = (origGroup.items || [])
      .map((x) => x.trim())
      .filter((x) => x && !keptSkillKeys.has(x.toLowerCase()))
    if (missingItems.length === 0) continue

    const origItemSet = new Set((origGroup.items || []).map((x) => x.trim().toLowerCase()))
    const targetGroup =
      keptGroups.find((g) => g.id === origGroup.id) ||
      keptGroups.find((g) => normKey(g.title) && normKey(g.title) === normKey(origGroup.title)) ||
      keptGroups.find((g) => g.items.some((it) => origItemSet.has(it.toLowerCase())))

    if (targetGroup) {
      for (const item of missingItems) {
        keptSkillKeys.add(item.toLowerCase())
        targetGroup.items.push(item)
      }
    } else {
      for (const item of missingItems) keptSkillKeys.add(item.toLowerCase())
      keptGroups.push({
        id: origGroup.id,
        title: origGroup.title,
        items: missingItems,
      })
    }
  }

  // Restore any legacy original.skills not yet covered in keptGroups
  const finalSkillGroups =
    keptGroups.length > 0 ? keptGroups : (original.skillGroups || [])

  // Union-preserve flat skills[]
  const origSkillByKey = new Map(
    (original.skills || []).map((s) => [s.name.trim().toLowerCase(), s]),
  )
  const keptSkillsSeen = new Set<string>()
  const keptSkills = (optimized.skills || [])
    .map((s) => {
      const k = s.name.trim().toLowerCase()
      const orig = origSkillByKey.get(k)
      if (!orig || keptSkillsSeen.has(k)) return null
      keptSkillsSeen.add(k)
      return orig
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
  for (const orig of original.skills || []) {
    const k = orig.name.trim().toLowerCase()
    if (!keptSkillsSeen.has(k)) {
      keptSkillsSeen.add(k)
      keptSkills.push(orig)
    }
  }

  // 7) Union-preserve certifications
  const origCertMap = new Map(
    (original.certifications || []).map((c) => [c.trim().toLowerCase(), c]),
  )
  const seenCerts = new Set<string>()
  const certifications: string[] = []
  for (const c of optimized.certifications || []) {
    const k = String(c ?? "").trim().toLowerCase()
    if (origCertMap.has(k) && !seenCerts.has(k)) {
      seenCerts.add(k)
      certifications.push(origCertMap.get(k)!)
    }
  }
  for (const c of original.certifications || []) {
    const k = c.trim().toLowerCase()
    if (k && !seenCerts.has(k)) {
      seenCerts.add(k)
      certifications.push(c)
    }
  }

  // 8) Union-preserve awards (match by id OR normalized title, lock original fields)
  const awards: ResumeAward[] = matchItems(
    original.awards || [],
    (optimized.awards || []).map((a: any) =>
      typeof a === "string"
        ? { id: "", title: a.trim(), organizer: "", month: "", year: "" }
        : {
            id: String(a?.id ?? ""),
            title: String(a?.title ?? a?.name ?? "").trim(),
            organizer: String(a?.organizer ?? "").trim(),
            month: String(a?.month ?? "").trim(),
            year: String(a?.year ?? "").trim(),
          },
    ),
    (a) => [normKey(a.title)],
  ).map(({ orig }) => orig)

  // 9) Union-preserve languages
  const origLangMap = new Map(
    (original.languages || []).map((l) => [l.trim().toLowerCase(), l]),
  )
  const seenLangs = new Set<string>()
  const languages: string[] = []
  for (const l of optimized.languages || []) {
    const k = String(l ?? "").trim().toLowerCase()
    if (origLangMap.has(k) && !seenLangs.has(k)) {
      seenLangs.add(k)
      languages.push(origLangMap.get(k)!)
    }
  }
  for (const l of original.languages || []) {
    const k = l.trim().toLowerCase()
    if (k && !seenLangs.has(k)) {
      seenLangs.add(k)
      languages.push(l)
    }
  }

  // 10) Guard summary (scrub slop + reject ungrounded numbers)
  let summary = scrubSlopFormatting(optimized.summary || "")
  if (!summary) {
    summary = original.summary
  } else {
    const badSummaryNums = findUngroundedNumbers(fullOriginalText, summary)
    if (badSummaryNums.length > 0) {
      guardedWarnings.push(`summary: reverted ungrounded numbers (${badSummaryNums.join(", ")})`)
      summary = original.summary
    }
  }

  // 11) Lock immutable personalInfo (including location!) + guard headline
  const origHeadline = (original.personalInfo.headline || "").trim()
  const optHeadline = scrubSlopFormatting(optimized.personalInfo?.headline || "")
  let safeHeadline = origHeadline
  if (!origHeadline && optHeadline) {
    const badHeadNums = findUngroundedNumbers(fullOriginalText, optHeadline)
    safeHeadline = badHeadNums.length === 0 ? optHeadline : ""
  }

  return {
    resume: {
      personalInfo: {
        fullName: original.personalInfo.fullName,
        headline: safeHeadline,
        email: original.personalInfo.email,
        phone: original.personalInfo.phone,
        location: original.personalInfo.location,
        linkedin: original.personalInfo.linkedin,
        portfolio: original.personalInfo.portfolio,
        github: original.personalInfo.github,
        photo: original.personalInfo.photo,
      },
      summary,
      experiences,
      organizations,
      education,
      research,
      skills: keptSkills,
      skillGroups: finalSkillGroups,
      projects,
      certifications,
      achievements: original.achievements,
      awards,
      languages,
    },
    guardedWarnings,
  }
}

// ---------- Translation Guardrail ----------

export function preserveTranslationImmutableFields(
  original: ResumeData,
  translated: ResumeData,
): ResumeData {
  const fullOriginalText = flattenResumeText(original)
  const dummyWarnings: string[] = []

  const experiences = matchItems(
    original.experiences || [],
    translated.experiences || [],
    (e) => [normKey(e.company), `${normKey(e.startDate)}|${normKey(e.endDate)}`],
  ).map(({ orig, opt }) =>
    opt
      ? {
          ...opt,
          id: orig.id,
          company: orig.company,
          startDate: orig.startDate,
          endDate: orig.endDate,
          current: orig.current,
          description: guardDescriptionLines(
            orig.description,
            opt.description,
            fullOriginalText,
            `translate.experiences`,
            dummyWarnings,
          ),
        }
      : orig,
  )

  const organizations = matchItems(
    original.organizations || [],
    translated.organizations || [],
    (o) => [normKey(o.organization), `${normKey(o.startDate)}|${normKey(o.endDate)}`],
  ).map(({ orig, opt }) =>
    opt
      ? {
          ...opt,
          id: orig.id,
          startDate: orig.startDate,
          endDate: orig.endDate,
          current: orig.current,
          description: guardDescriptionLines(
            orig.description,
            opt.description,
            fullOriginalText,
            `translate.organizations`,
            dummyWarnings,
          ),
        }
      : orig,
  )

  const research = matchItems(
    original.research || [],
    translated.research || [],
    (r) => [normKey(r.organization), `${normKey(r.startDate)}|${normKey(r.endDate)}`],
  ).map(({ orig, opt }) =>
    opt
      ? {
          ...opt,
          id: orig.id,
          startDate: orig.startDate,
          endDate: orig.endDate,
          current: orig.current,
          description: guardDescriptionLines(
            orig.description,
            opt.description,
            fullOriginalText,
            `translate.research`,
            dummyWarnings,
          ),
        }
      : orig,
  )

  const education = matchItems(
    original.education || [],
    translated.education || [],
    (e) => [normKey(e.institution), `${normKey(e.startDate)}|${normKey(e.endDate)}`],
  ).map(({ orig, opt }) =>
    opt
      ? {
          ...opt,
          id: orig.id,
          institution: orig.institution,
          startDate: orig.startDate,
          endDate: orig.endDate,
          gpa: orig.gpa,
          level: orig.level,
          thesisDescription: (orig.thesisDescription || "").trim()
            ? guardDescriptionLines(
                orig.thesisDescription || "",
                opt.thesisDescription || "",
                fullOriginalText,
                `translate.education.thesis`,
                dummyWarnings,
              )
            : "",
        }
      : orig,
  )

  const projects = matchItems(
    original.projects || [],
    translated.projects || [],
    (p) => [normKey(p.name), normKey(p.url)],
  ).map(({ orig, opt }) =>
    opt
      ? {
          ...opt,
          id: orig.id,
          url: orig.url,
          description: guardDescriptionLines(
            orig.description,
            opt.description,
            fullOriginalText,
            `translate.projects`,
            dummyWarnings,
          ),
        }
      : orig,
  )

  const awards = matchItems(
    original.awards || [],
    translated.awards || [],
    (a) => [normKey(a.organizer), `${a.year}|${a.month}`],
  ).map(({ orig, opt }) =>
    opt
      ? {
          ...opt,
          id: orig.id,
          month: orig.month,
          year: orig.year,
        }
      : orig,
  )

  let summary = scrubSlopFormatting(translated.summary || "")
  if (!summary || findUngroundedNumbers(fullOriginalText, summary).length > 0) {
    summary = original.summary
  }

  return {
    personalInfo: {
      fullName: original.personalInfo.fullName,
      headline: scrubSlopFormatting(translated.personalInfo?.headline || original.personalInfo.headline || ""),
      email: original.personalInfo.email,
      phone: original.personalInfo.phone,
      location: translated.personalInfo?.location || original.personalInfo.location,
      linkedin: original.personalInfo.linkedin,
      portfolio: original.personalInfo.portfolio,
      github: original.personalInfo.github,
      photo: original.personalInfo.photo,
    },
    summary,
    experiences,
    organizations,
    education,
    research,
    skills: translated.skills?.length ? translated.skills : original.skills,
    skillGroups: translated.skillGroups?.length
      ? translated.skillGroups.map((g, i) => ({
          ...g,
          id: original.skillGroups?.[i]?.id || g.id,
          title: scrubSlopFormatting(g.title || ""),
        }))
      : original.skillGroups,
    projects,
    certifications: translated.certifications?.length ? translated.certifications : original.certifications,
    achievements: translated.achievements?.length ? translated.achievements : original.achievements,
    awards,
    languages: translated.languages?.length ? translated.languages : original.languages,
  }
}

// ---------- ATS Source Verification ----------

const PUNCT_ALIASES: Record<string, string[]> = {
  "node.js": ["nodejs", "node js"],
  "nodejs": ["node.js", "node js"],
  "next.js": ["nextjs", "next js"],
  "nextjs": ["next.js", "next js"],
  "vue.js": ["vuejs", "vue js"],
  "vuejs": ["vue.js", "vue js"],
  "react.js": ["reactjs", "react js", "react"],
  "reactjs": ["react.js", "react js", "react"],
  "ci/cd": ["ci-cd", "cicd", "ci cd"],
  "ui/ux": ["ui ux", "ui-ux"],
}

function termAppearsInText(term: string, text: string): boolean {
  const cleanTerm = String(term || "").trim().toLowerCase().replace(/\s+/g, " ")
  if (!cleanTerm) return false
  const haystack = String(text || "").toLowerCase().replace(/\s+/g, " ")
  const candidates = [cleanTerm, ...(PUNCT_ALIASES[cleanTerm] || [])]
  for (const cand of candidates) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegex(cand)}(?![a-z0-9])`, "i")
    if (re.test(haystack)) return true
  }
  return false
}

function clampScore(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0
  return Math.max(0, Math.min(100, Math.round(n)))
}

const GENERIC_ATS_SUGGESTION_RE =
  /^(?:pastikan format konsisten|make sure (?:your )?format(?:ting)? is consistent|gunakan font yang konsisten|check for typos)/i

export function verifyAtsAnalysisAgainstSource(
  analysis: ATSAnalysis,
  resume: ResumeData,
  job: JobPosting,
): ATSAnalysis {
  const resumeText = flattenResumeText(resume)
  const jobText = flattenJobText(job)

  const verifiedMatched: string[] = []
  const matchedSeen = new Set<string>()
  const movedToMissing: string[] = []

  for (const kw of analysis.matchedKeywords || []) {
    const s = String(kw || "").trim()
    if (!s) continue
    const key = s.toLowerCase()
    if (termAppearsInText(s, resumeText)) {
      if (!matchedSeen.has(key)) {
        matchedSeen.add(key)
        verifiedMatched.push(s)
      }
    } else if (termAppearsInText(s, jobText)) {
      movedToMissing.push(s)
    }
  }

  const verifiedMissing: string[] = []
  const missingSeen = new Set<string>()
  for (const kw of [...(analysis.missingKeywords || []), ...movedToMissing]) {
    const s = String(kw || "").trim()
    if (!s) continue
    const key = s.toLowerCase()
    if (missingSeen.has(key) || matchedSeen.has(key)) continue
    if (termAppearsInText(s, jobText) && !termAppearsInText(s, resumeText)) {
      missingSeen.add(key)
      verifiedMissing.push(s)
    }
  }

  const keywordMatch = clampScore(analysis.keywordMatch)
  const sectionScore = clampScore(analysis.sectionScore)
  const formatScore = clampScore(analysis.formatScore)
  const lengthScore = clampScore(analysis.lengthScore)
  let overallScore = clampScore(analysis.overallScore)

  const expectedOverall = clampScore(
    0.45 * keywordMatch + 0.25 * sectionScore + 0.20 * formatScore + 0.10 * lengthScore,
  )
  if (
    Math.abs(overallScore - expectedOverall) > 15 ||
    (overallScore === 0 && expectedOverall > 0)
  ) {
    overallScore = expectedOverall
  }

  const seenSug = new Set<string>()
  const suggestions: string[] = []
  for (const s of analysis.suggestions || []) {
    const clean = scrubSlopFormatting(String(s || ""))
      .replace(/^[-*•●▪▸►–—]\s*/, "")
      .replace(/^\d+[.)]\s+/, "")
      .trim()
    if (clean.length < 12) continue
    if (GENERIC_ATS_SUGGESTION_RE.test(clean)) continue
    const k = clean.toLowerCase()
    if (seenSug.has(k)) continue
    seenSug.add(k)
    suggestions.push(clean)
    if (suggestions.length >= 8) break
  }

  const keyPoints = (analysis.keyPoints || [])
    .map((kp) => ({
      text: scrubSlopFormatting(String(kp?.text || "")).trim(),
      importance:
        kp?.importance === "critical" || kp?.importance === "nice-to-have"
          ? kp.importance
          : ("important" as const),
      matched: Boolean(kp?.matched),
      matchScore: clampScore(kp?.matchScore),
    }))
    .filter((kp) => kp.text.length > 0)

  return {
    overallScore,
    keywordMatch,
    formatScore,
    sectionScore,
    lengthScore,
    keyPoints,
    suggestions,
    missingKeywords: verifiedMissing.slice(0, 12),
    matchedKeywords: verifiedMatched.slice(0, 12),
  }
}
