const LEXICON_SOURCE = `
a about above across after again against all also an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself new no nor not now of off on once only or other our ours ourselves out over own per same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very via was we were what when where which while who whom why will with would you your yours yourself yourselves
academy accounting admin administration administrative advertising agile ai analytics android api app application applications architecture art artificial assistant associate audit automation automotive bachelor backend banking bd benchmark big biomedical blender branding business cfo chain chemical chief civil cloud coo communication communications compliance computer consulting content contract coordinator corporate crm css cto customer cyber cybersecurity dart dashboard data database deep degree design designer developer development devops digital director doctor docker economics education electrical electronics employee engineer engineering english erp etl evaluation excel executive experience facilities faculty finance financial flutter founder freelance front frontend full gcp git github gitlab golang google graphql hardware head high hr html human hybrid illustrator indonesia industrial informatics information infrastructure institute institut insurance integration intern internship investment ios iot java javascript junior kotlin kubernetes lab laboratories laboratory langchain laravel law lead leadership learning legal llm logistics machine management manager manufacturing marketing master mathematics matlab mechanical medicine mobile modeling mongodb monitoring mysql network neural nextjs nlp nodejs numpy nursing office officer on onsite opencv operations operator optimization organization organizer pandas payroll pharmacy php pipeline plc postgresql powerpoint president principal product professional production program programming project psychology public python pytorch qa quality rnd react recognition recruitment redis regression reinforcement research researcher resources rest retail risk robotics rust sales sap school science scikit scientist scrum security senior seo sem server service shipping simulink social software solutions specialist sql stack staff startup strategy student studio supervisor supply support swift system systems tailwind talent tax teacher technical technology telecommunications tensorflow testing training transformer transformers typescript ui unity university unreal ux vercel verilog vice video vision vocational warehouse web wfh wfo windows word work writer
adalah aktif akan alumni analis analisis aplikasi arsitek asuransi audit bahasa bakat balikpapan bandung bangun bank belajar bekerja bentuk berbasis berhasil bidang bisnis budaya buat buatan bunga bisnis dalam dan dapat dari data daya desain desainer digital dosen ekonomi fakultas guru hukum humaniora ilmiah ilmu ilmuwan indonesia industri informatika informasi institut investasi jaringan jasa jurusan keahlian kecerdasan kedokteran kerja keuangan kinerja komunikasi komputer konsultan kontrak kreatif kualitas kuliah laboratorium layanan lembaga logistik lunak mahasiswa maju manajemen manajer masyarakat media melalui membangun membuat mengevaluasi mengelola mengembangkan mengintegrasikan meningkatkan mengoptimalkan mengurangi menjalankan menyusun mesin metode mobile model multimedia operasi organisasi pada pajak pelanggan pelatihan pembelajaran pemasaran pemerintah pendidikan pengabdian pengalaman pengembang pengembangan penelitian penghargaan perangkat perusahaan produk profesional program proyek psikologi pusat rantai rekrutmen remote research resiko restoran risiko riset sarjana sekolah semarang sertifikasi sistem siswa sosial staf startup strategi sumber supervisor teknik teknologi telekomunikasi tentang tinggi training universitas untuk usaha utama wfh wfo yayasan yogyakarta jakarta surabaya malang medan makassar denpasar tangerang bekasi depok bogor solo surakarta palembang jogja
`

const SHORT_WORDS = new Set([
  "a",
  "i",
  "ai",
  "all",
  "an",
  "and",
  "any",
  "api",
  "app",
  "are",
  "art",
  "as",
  "at",
  "aws",
  "bd",
  "be",
  "by",
  "can",
  "css",
  "crm",
  "dev",
  "do",
  "elt",
  "end",
  "erp",
  "etl",
  "for",
  "gcp",
  "go",
  "has",
  "hr",
  "html",
  "if",
  "in",
  "ios",
  "iot",
  "is",
  "it",
  "its",
  "law",
  "llm",
  "me",
  "ml",
  "my",
  "new",
  "nlp",
  "no",
  "of",
  "on",
  "one",
  "ops",
  "or",
  "our",
  "out",
  "per",
  "php",
  "plc",
  "pr",
  "pro",
  "qa",
  "rd",
  "rnd",
  "seo",
  "sem",
  "so",
  "sql",
  "tax",
  "the",
  "to",
  "top",
  "ui",
  "up",
  "us",
  "ux",
  "via",
  "vp",
  "was",
  "we",
  "web",
  "you",
])

const WORD_SET = new Set([
  ...LEXICON_SOURCE.trim().split(/\s+/),
  ...Array.from(SHORT_WORDS),
])

const MAX_WORD_LENGTH = Math.max(...Array.from(WORD_SET, (word) => word.length))

const SEGMENT_SEPARATOR_RE = /(\s*[|•·;—–,()/]\s*)/

const SHORT_TOKEN_OK = new Set([
  "a",
  "ai",
  "as",
  "at",
  "bd",
  "be",
  "by",
  "do",
  "go",
  "he",
  "hr",
  "i",
  "if",
  "in",
  "is",
  "it",
  "me",
  "ml",
  "my",
  "no",
  "of",
  "on",
  "or",
  "pr",
  "qa",
  "rd",
  "rnd",
  "so",
  "to",
  "ui",
  "up",
  "us",
  "ux",
  "vp",
  "we",
])

interface Segmentation {
  words: string[]
  score: number
}

function isLetterToken(token: string): boolean {
  return /^[A-Za-z]+$/.test(token)
}

function isAllUpper(value: string): boolean {
  return value === value.toUpperCase() && /[A-Z]/.test(value)
}

function matchCase(source: string, word: string): string {
  if (source === source.toUpperCase()) return word.toUpperCase()
  if (source === source.toLowerCase()) return word.toLowerCase()
  return word.charAt(0).toUpperCase() + word.slice(1)
}

function segmentCompact(compact: string): Segmentation | null {
  const lower = compact.toLowerCase()
  const best: Array<Segmentation | null> = new Array(lower.length + 1).fill(null)
  best[0] = { words: [], score: 0 }

  for (let start = 0; start < lower.length; start++) {
    const current = best[start]
    if (!current) continue

    const maxEnd = Math.min(lower.length, start + MAX_WORD_LENGTH)
    for (let end = start + 1; end <= maxEnd; end++) {
      const piece = lower.slice(start, end)
      if (!WORD_SET.has(piece)) continue
      if (piece.length < 4 && !SHORT_WORDS.has(piece)) continue

      const nextScore = current.score + piece.length * piece.length
      const next = best[end]
      if (!next || nextScore > next.score) {
        best[end] = { words: [...current.words, piece], score: nextScore }
      }
    }
  }

  return best[lower.length]
}

function repairSegment(segment: string): string {
  const leading = segment.match(/^\s*/)?.[0] ?? ""
  const trailing = segment.match(/\s*$/)?.[0] ?? ""
  const core = segment.slice(leading.length, segment.length - trailing.length)
  if (!core) return segment

  const tokens = core.split(/\s+/)
  if (tokens.length < 2) return segment
  if (!tokens.every(isLetterToken)) return segment

  const compact = tokens.join("")
  if (compact.length < 4) return segment

  const allUpper = isAllUpper(core)
  const unknown = tokens.reduce(
    (count, token) => count + (WORD_SET.has(token.toLowerCase()) ? 0 : 1),
    0
  )
  const averageLength = compact.length / tokens.length
  const hasTinyFragment = tokens.some(
    (token) => token.length <= 2 && !SHORT_TOKEN_OK.has(token.toLowerCase())
  )
  const suspicious = allUpper
    ? unknown > 0 || averageLength <= 2.5 || hasTinyFragment
    : (unknown / tokens.length >= 0.5 || hasTinyFragment) && averageLength <= 4.5

  if (!suspicious) return segment

  const segmentation = segmentCompact(compact)
  if (!segmentation) return segment

  const rebuilt = segmentation.words.map((word) => matchCase(core, word)).join(" ")
  if (rebuilt === core) return segment

  return `${leading}${rebuilt}${trailing}`
}

function repairLine(line: string): string {
  return line
    .split(SEGMENT_SEPARATOR_RE)
    .map((part, index) => (index % 2 === 0 ? repairSegment(part) : part))
    .join("")
}

export function repairFragmentedWords(raw: string): string {
  const value = String(raw ?? "")
  if (!value.trim()) return value
  return value.split(/\r?\n/).map(repairLine).join("\n")
}
