// Tokenization, phrase extraction, stopword filtering, and ATS keyword utilities.
// Kept free of runtime internal imports so it runs natively under both Next.js
// and `node --experimental-strip-types`.

// Valid 1-2 character technical, domain, and methodology tokens that must never
// be dropped by minimum-length filtering.
export const SHORT_SKILL_ALLOWLIST = new Set<string>([
  "c", "r", "go", "c#", "js", "ts", "ui", "ux", "qa", "ai", "ml", "bi",
  "hr", "pr", "k3", "5s", "ci", "cd", "db", "os", "it", "io", "ar", "vr", "cv",
])

// Technical slash terms kept intact as a single skill token.
const PRESERVED_SLASH_TERMS = new Set<string>([
  "ci/cd", "ui/ux", "qa/qc", "pl/sql", "tcp/ip", "html/css", "i/o", "b2b/b2c", "r&d",
])

// Curated multi-word domain & technical skill phrases (EN + ID) for phrase-level
// ATS matching alongside single-token matching.
export const CURATED_SKILL_PHRASES: readonly string[] = [
  // AI / Data / Engineering
  "machine learning",
  "deep learning",
  "computer vision",
  "natural language processing",
  "large language model",
  "prompt engineering",
  "object detection",
  "image segmentation",
  "semantic segmentation",
  "data science",
  "data analysis",
  "data analytics",
  "data pipeline",
  "data engineering",
  "data warehouse",
  "data visualization",
  "data entry",
  "data modeling",
  "vector database",
  "power bi",
  "looker studio",
  "sql server",
  "apache spark",
  "apache kafka",
  "rest api",
  "restful api",
  "microservices architecture",
  "system design",
  "cloud computing",
  "amazon web services",
  "google cloud",
  "microsoft azure",
  "spring boot",
  "react native",
  "tailwind css",
  "version control",
  "automated testing",
  "unit testing",
  "quality assurance",
  "quality control",
  "ui design",
  "ux design",
  "user research",
  "graphic design",
  "video editing",
  "cyber security",
  "information security",
  // Office / Operations / Business (EN)
  "microsoft excel",
  "microsoft word",
  "microsoft powerpoint",
  "microsoft office",
  "google workspace",
  "google sheets",
  "google analytics",
  "google ads",
  "meta ads",
  "digital marketing",
  "content marketing",
  "social media",
  "social media management",
  "search engine optimization",
  "supply chain",
  "inventory management",
  "project management",
  "product management",
  "public speaking",
  "public relations",
  "customer service",
  "business development",
  "account management",
  "human resources",
  "financial analysis",
  "financial modeling",
  "financial reporting",
  "general ledger",
  "tax reporting",
  "accounts payable",
  "accounts receivable",
  "event management",
  // Indonesian workplace & administrative phrases
  "administrasi perkantoran",
  "pengarsipan dokumen",
  "stok opname",
  "input data",
  "rekap data",
  "laporan keuangan",
  "pembukuan keuangan",
  "manajemen proyek",
  "manajemen inventaris",
  "pengadaan barang",
  "layanan pelanggan",
  "hubungan masyarakat",
  "pemasaran digital",
  "media sosial",
  "analisis data",
  "pengembangan bisnis",
  "rekonsiliasi data",
  "surat menyurat",
  "kontrol kualitas",
]

// Domain & platform terms that must NEVER be banned when building exclusion
// sets from a company name, location, or host (e.g. "PT Bank Digital Indonesia"
// must not exclude "bank" or "digital").
const PROTECTED_DOMAIN_TERMS = new Set<string>([
  "bank", "banking", "digital", "data", "tech", "technology", "cloud", "media",
  "finance", "financial", "fintech", "retail", "energy", "microsoft", "google",
  "amazon", "aws", "oracle", "sap", "meta", "apple", "adobe", "salesforce",
  "shopify", "stripe", "docker", "linux", "python", "java", "security", "cyber",
  "network", "telecom", "logistics", "supply", "chain", "health", "healthcare",
  "pharma", "biotech", "automotive", "manufacturing", "construction", "property",
  "insurance", "accounting", "audit", "tax", "legal", "marketing", "creative",
  "design", "studio", "product", "analytics", "engineering", "software",
  "systems", "system", "solutions", "consulting", "advisory", "operations",
  "capital", "ventures", "commerce", "ecommerce", "payment", "payments",
  "mobile", "web", "app", "apps", "platform", "services", "service", "credit",
  "investment", "research", "science", "education", "hospitality", "travel",
  "aviation", "mining", "oil", "gas", "agro", "food", "beverage", "consumer",
  "fashion", "beauty", "gaming", "entertainment", "news", "publishing",
  "ai", "ml", "ui", "ux", "qa", "bi", "hr", "pr", "it", "go", "io",
])

const STOPWORDS = new Set<string>([
  // Indonesian functional & grammar words
  "adalah", "ialah", "yaitu", "yakni", "bahwa", "yang", "untuk", "dengan", "pada",
  "dalam", "dari", "dan", "atau", "ini", "itu", "kami", "kita", "saya", "anda",
  "akan", "telah", "sudah", "belum", "dapat", "bisa", "harus", "juga", "lebih",
  "kurang", "sangat", "paling", "agar", "karena", "jika", "maka", "saat", "ketika",
  "secara", "oleh", "bagi", "antara", "terhadap", "tentang", "hingga", "sampai",
  "sejak", "selama", "semua", "setiap", "beberapa", "banyak", "sedikit", "ada",
  "tidak", "bukan", "jangan", "apakah", "bagaimana", "dimana", "kapan", "siapa",
  "mengapa", "para", "serta", "punya", "memiliki", "mempunyai", "berikut", "lain",
  "lainnya", "seperti", "contoh", "khususnya", "utamanya", "terutama", "sebagai",
  // Indonesian HR boilerplate & job-ad fluff
  "minimal", "maksimal", "tahun", "bulan", "hari", "jam", "orang", "perusahaan",
  "lowongan", "posisi", "jabatan", "gaji", "upah", "upahan", "tunjangan",
  "benefit", "benefits", "kualifikasi", "persyaratan", "syarat", "deskripsi",
  "melamar", "lamaran", "pelamar", "kandidat", "wawancara", "interview",
  "urgent", "segera", "tayang", "diperbarui", "lokasi", "alamat", "kontak",
  "berdiri", "bergerak", "bidang", "kebutuhan", "usaha", "visi", "misi",
  "pilihan", "utama", "dinamis", "karyawan", "anak", "pt", "tbk", "persero",
  "group", "grup", "holding", "usia", "jurusan", "menggunakan", "pria", "wanita",
  "domisili", "mampu", "bekerja", "sama", "tim", "tekanan", "bertanggung",
  "jawab", "jujur", "teliti", "disiplin", "komunikatif", "bersedia", "penempatan",
  "diutamakan", "menguasai", "memahami", "terbiasa", "lulusan", "sarjana", "ipk",
  "target", "berdedikasi", "ulet", "pekerja", "keras", "adaptif", "mudah",
  "beradaptasi", "cepat", "belajar", "motivasi", "antusias", "antusiasme", "siap",
  "berkontribusi", "hasil", "visioner", "komprehensif", "holistik", "optimal",
  "signifikan", "sinergi", "terbukti", "bertugas", "membantu", "menjaga",
  "melakukan", "membuat", "memberikan", "memastikan", "mencari", "dibutuhkan",
  "terbuka", "kesempatan", "bergabung", "diperlukan", "kriteria", "nilai",
  "tambah", "baik", "tinggi", "aktif", "kreatif", "inovatif", "mandiri",
  "inisiatif", "profesional", "pengalaman", "berpengalaman", "pendidikan",
  "terakhir", "freshgraduate", "maks", "min", "laki", "perempuan", "bawah",
  "tingkat", "terorganisir", "berorientasi",
  // English functional words & HR boilerplate
  "inc", "ltd", "llc", "corp", "the", "and", "for", "with", "from", "that",
  "this", "will", "shall", "must", "have", "has", "had", "are", "was", "were",
  "been", "being", "our", "your", "their", "its", "all", "any", "more", "most",
  "less", "least", "very", "also", "into", "over", "about", "after", "before",
  "between", "both", "each", "other", "some", "such", "only", "same", "than",
  "then", "them", "they", "there", "these", "those", "who", "whom", "whose",
  "what", "when", "where", "why", "how", "not", "nor", "but", "yet", "because",
  "while", "during", "through", "against", "without", "within", "along", "across",
  "etc", "job", "jobs", "work", "working", "candidate", "candidates", "applicant",
  "applicants", "company", "location", "address", "salary", "responsibilities",
  "responsibility", "requirement", "requirements", "qualification", "qualifications",
  "description", "position", "role", "apply", "application", "minimum", "maximum",
  "years", "year", "months", "month", "able", "good", "great", "strong", "skill",
  "skills", "having", "including", "include", "includes", "based", "full", "time",
  "part", "remote", "onsite", "hybrid", "fresh", "graduate", "graduates",
  "experienced", "experience", "tools", "tool", "passionate", "motivated", "team",
  "player", "proficient", "familiar", "proven", "track", "record", "preferred",
  "required", "bachelor", "master", "degree", "fluent", "excellent", "ability",
  "detail", "oriented", "results", "driven", "dynamic", "visionary", "hardworking",
  "fast", "learner", "self", "starter", "proactive", "proactively", "seamless",
  "seamlessly", "effectively", "robust", "cutting", "edge", "world", "class",
  "responsible", "duties", "included", "spearheaded", "orchestrated", "leveraged",
  "pioneered", "revolutionized", "synergized", "championed", "fostered",
  "navigated", "utilizing", "holistically", "seeking", "looking", "join", "ideal",
  "plus", "bonus", "related", "field", "equivalent", "knowledge", "understanding",
  "written", "verbal", "interpersonal", "collaborate", "collaborative",
  "environment", "deadline", "deadlines", "independently", "under", "pressure",
  "demonstrated", "solid", "deep", "high", "level", "various", "multiple",
  "ensure", "support", "assist", "help", "manage", "develop", "maintain",
  "teamwork", "you", "we", "they", "can", "may", "should", "would", "could",
])

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function normalizeTokenEdge(raw: string): string {
  let t = raw.toLowerCase().trim()
  // Preserve leading dot only for .net
  t = t.replace(/^[^a-z0-9.]+|[^a-z0-9+#]+$/g, "")
  if (t.startsWith(".") && t !== ".net") {
    t = t.replace(/^\.+/, "")
  }
  return t
}

export function isJunkToken(token: string, exclude?: Set<string>): boolean {
  const t = normalizeTokenEdge(token)
  if (!t) return true
  if (exclude?.has(t)) return true
  if (SHORT_SKILL_ALLOWLIST.has(t) || PRESERVED_SLASH_TERMS.has(t) || t === ".net") {
    return false
  }
  if (t.length < 3) return true
  if (!/[a-z]/.test(t)) return true
  if (/^[\d.,\-/\s]+$/.test(t)) return true
  if (STOPWORDS.has(t)) return true
  return false
}

export function buildExclusionTerms(...sources: Array<string | null | undefined>): Set<string> {
  const out = new Set<string>()
  for (const src of sources) {
    if (!src) continue
    const cleanedFull = String(src).toLowerCase().replace(/\s+/g, " ").trim()
    if (cleanedFull.length >= 3 && !PROTECTED_DOMAIN_TERMS.has(cleanedFull)) {
      out.add(cleanedFull)
    }
    for (const part of cleanedFull.split(/[^a-z0-9]+/)) {
      const t = part.trim()
      if (t.length < 2) continue
      if (PROTECTED_DOMAIN_TERMS.has(t) || SHORT_SKILL_ALLOWLIST.has(t)) continue
      out.add(t)
    }
  }
  return out
}

export function extractMeaningfulPhrases(text: string, exclude?: Set<string>): string[] {
  const lower = String(text || "").toLowerCase().replace(/\s+/g, " ")
  if (!lower.trim()) return []
  const found: string[] = []
  const seen = new Set<string>()
  for (const phrase of CURATED_SKILL_PHRASES) {
    if (exclude?.has(phrase)) continue
    const re = new RegExp(`(?<![a-z0-9])${escapeRegex(phrase)}(?![a-z0-9])`, "i")
    if (re.test(lower) && !seen.has(phrase)) {
      seen.add(phrase)
      found.push(phrase)
    }
  }
  return found
}

export function extractMeaningfulTokens(text: string, exclude?: Set<string>): string[] {
  const raw = String(text || "")
  if (!raw.trim()) return []

  const seen = new Set<string>()
  const add = (tok: string) => {
    const clean = normalizeTokenEdge(tok)
    if (!clean) return
    if (isJunkToken(clean, exclude)) return
    seen.add(clean)
  }

  // 1) Curated multi-word skill phrases
  for (const phrase of extractMeaningfulPhrases(raw, exclude)) {
    seen.add(phrase)
  }

  // 2) Preserved slashed tech terms (e.g. CI/CD, UI/UX, QA/QC, PL/SQL)
  const lower = raw.toLowerCase()
  Array.from(PRESERVED_SLASH_TERMS).forEach((slashed) => {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegex(slashed)}(?![a-z0-9])`, "i")
    if (re.test(lower) && !exclude?.has(slashed)) {
      seen.add(slashed)
    }
  })

  // 3) Dotted tech names (Node.js, Next.js, Vue.js, React.js, ASP.NET, Socket.io, .NET)
  const dottedMatches = lower.match(/(?<![a-z0-9])(?:\.net|[a-z0-9+#-]+\.(?:js|ts|net|io|py|rs|go|css|sql|db|ml|ai))(?![a-z0-9])/gi) || []
  for (const m of dottedMatches) {
    add(m)
  }

  // 4) Special C++/C# tokens & hyphenated/standard tokens
  // Strip already-captured dotted extensions from splitting noise only by splitting cleanly:
  const tokenPattern = /c\+\+|c#|(?<![a-z0-9])\.net(?![a-z0-9])|[a-z0-9]+(?:-[a-z0-9]+)+|[a-z0-9+#]+/gi
  const matches = lower.match(tokenPattern) || []
  for (const m of matches) {
    // Skip standalone "js"/"net" noise? No — "js" is in SHORT_SKILL_ALLOWLIST and valid on its own too.
    add(m)
  }

  return Array.from(seen)
}

// Extracts deduplicated keywords suitable for display (prefers full curated
// phrases like "machine learning" over redundant fragments "machine", "learning",
// and prefers "node.js" over separate "node" + "js" when "node.js" is present).
export function extractDistinctKeywords(text: string, exclude?: Set<string>, limit = 24): string[] {
  const tokens = extractMeaningfulTokens(text, exclude)
  const phrases = tokens.filter((t) => t.includes(" "))
  const dotted = tokens.filter((t) => t.includes(".") && t !== ".net")
  const slashed = tokens.filter((t) => t.includes("/"))

  const suppressed = new Set<string>()
  for (const p of phrases) {
    for (const part of p.split(/\s+/)) suppressed.add(part)
  }
  for (const d of dotted) {
    for (const part of d.split(".")) suppressed.add(part)
  }
  for (const s of slashed) {
    for (const part of s.split("/")) suppressed.add(part)
  }

  const ordered = [
    ...phrases,
    ...dotted,
    ...slashed,
    ...tokens.filter((t) => !t.includes(" ") && !t.includes(".") && !t.includes("/") && !suppressed.has(t)),
  ]

  const out: string[] = []
  const seen = new Set<string>()
  for (const item of ordered) {
    const k = item.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(item)
    if (out.length >= limit) break
  }
  return out
}

export function sanitizeKeywordList(value: unknown, exclude?: Set<string>, limit = 12): string[] {
  const arr = Array.isArray(value) ? value : value ? [value] : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of arr) {
    const s = (typeof item === "string"
      ? item
      : String((item as any)?.name ?? (item as any)?.text ?? item ?? "")
    ).replace(/\s+/g, " ").trim()
    if (!s) continue
    // Reject overly long sentences masquerading as keywords
    if (s.split(/\s+/).length > 6) continue
    const lower = s.toLowerCase()
    if (exclude?.has(lower)) continue
    const meaningful = extractMeaningfulTokens(s, exclude)
    if (meaningful.length === 0) continue
    if (seen.has(lower)) continue
    seen.add(lower)
    out.push(s)
    if (out.length >= limit) break
  }
  return out
}

const GENERIC_SLOP_SUGGESTION_RE =
  /^(?:pastikan format konsisten|make sure (?:your )?format(?:ting)? is consistent|use a clean layout|gunakan font yang konsisten|check for typos and grammar)/i

// Dedicated sanitizer for full-sentence ATS suggestions (never filtered through
// single-token keyword rules!).
export function sanitizeSuggestions(value: unknown, limit = 8): string[] {
  const arr = Array.isArray(value) ? value : value ? [value] : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of arr) {
    const raw = typeof item === "string"
      ? item
      : String((item as any)?.text ?? (item as any)?.suggestion ?? (item as any)?.message ?? "")
    const cleaned = raw
      .replace(/^[-*•▪▸–—]\s*/, "")
      .replace(/^\d+[.)]\s+/, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\s*—\s*/g, ", ")
      .replace(/\s+/g, " ")
      .trim()
    if (cleaned.length < 12) continue
    if (GENERIC_SLOP_SUGGESTION_RE.test(cleaned)) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(cleaned)
    if (out.length >= limit) break
  }
  return out
}
