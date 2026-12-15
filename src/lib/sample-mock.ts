"use client"

import type { JobPosting, ResumeData } from "@/types"
import { buildExclusionTerms, extractDistinctKeywords } from "@/lib/keywords"

const KNOWN_ACRONYM_CASE: Record<string, string> = {
  sql: "SQL",
  api: "API",
  "rest api": "REST API",
  "restful api": "RESTful API",
  "ci/cd": "CI/CD",
  "ui/ux": "UI/UX",
  ui: "UI",
  ux: "UX",
  qa: "QA",
  qc: "QC",
  ai: "AI",
  ml: "ML",
  bi: "BI",
  "power bi": "Power BI",
  hr: "HR",
  pr: "PR",
  k3: "K3",
  "5s": "5S",
  it: "IT",
  aws: "AWS",
  gcp: "GCP",
  sap: "SAP",
  erp: "ERP",
  crm: "CRM",
  seo: "SEO",
  sem: "SEM",
  html: "HTML",
  css: "CSS",
  js: "JavaScript",
  ts: "TypeScript",
  go: "Go",
  "c++": "C++",
  "c#": "C#",
  ".net": ".NET",
  "node.js": "Node.js",
  "next.js": "Next.js",
  "vue.js": "Vue.js",
  "react.js": "React.js",
  "asp.net": "ASP.NET",
  fastapi: "FastAPI",
  postgresql: "PostgreSQL",
  mysql: "MySQL",
  mongodb: "MongoDB",
  "microsoft excel": "Microsoft Excel",
  "microsoft word": "Microsoft Word",
  "microsoft powerpoint": "Microsoft PowerPoint",
  "microsoft office": "Microsoft Office",
  "google workspace": "Google Workspace",
  "google analytics": "Google Analytics",
  "google ads": "Google Ads",
  "meta ads": "Meta Ads",
  "tailwind css": "Tailwind CSS",
}

function formatSkillTag(raw: string): string {
  const lower = raw.trim().toLowerCase()
  if (KNOWN_ACRONYM_CASE[lower]) return KNOWN_ACRONYM_CASE[lower]
  return lower
    .split(/\s+/)
    .map((w) => (KNOWN_ACRONYM_CASE[w] ? KNOWN_ACRONYM_CASE[w] : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ")
}

// Extracts short, clean skill tags from structured job requirements instead of
// pasting entire requirement sentences into skill pills.
function extractShortJobSkills(job: JobPosting | null, limit = 6): string[] {
  if (!job) return []
  let host = ""
  try { host = job.url ? new URL(job.url).hostname : "" } catch {}
  const exclude = buildExclusionTerms(job.companyName, job.location, host)

  const rawItems = [
    ...(Array.isArray(job.keyRequirements) ? job.keyRequirements : []),
    ...(Array.isArray(job.preferredQualifications) ? job.preferredQualifications : []),
  ]
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter(Boolean)

  if (rawItems.length === 0) return []

  const seen = new Set<string>()
  const out: string[] = []

  // First keep genuinely short skill items (1-3 words) verbatim, then extract
  // clean keyword tags from longer requirement sentences.
  for (const item of rawItems) {
    const words = item.split(/\s+/).filter(Boolean)
    if (words.length >= 1 && words.length <= 3 && item.length <= 32 && !/[.!?]$/.test(item)) {
      const k = item.toLowerCase()
      if (!exclude.has(k) && !seen.has(k)) {
        seen.add(k)
        out.push(item)
        if (out.length >= limit) return out
      }
    }
  }

  const extracted = extractDistinctKeywords(rawItems.join(" "), exclude, limit * 2)
  for (const kw of extracted) {
    const formatted = formatSkillTag(kw)
    const k = formatted.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(formatted)
    if (out.length >= limit) break
  }

  return out
}

const DEFAULT_GROUPS_ID = [
  {
    id: "sg_1",
    title: "Perangkat Lunak Kantor",
    items: ["Microsoft Excel", "Microsoft Word", "Microsoft PowerPoint", "Google Workspace"],
  },
  {
    id: "sg_2",
    title: "Administrasi Perkantoran",
    items: ["Pengarsipan Dokumen", "Input & Rekap Data", "Penyusunan Surat-Menyurat", "Verifikasi Faktur"],
  },
  {
    id: "sg_3",
    title: "Pengelolaan Dokumen & Operasional",
    items: ["Rekonsiliasi Data", "Penjadwalan & Notulen Rapat", "Koordinasi Vendor", "Laporan Mingguan"],
  },
]

const DEFAULT_GROUPS_EN = [
  {
    id: "sg_1",
    title: "Office Software",
    items: ["Microsoft Excel", "Microsoft Word", "Microsoft PowerPoint", "Google Workspace"],
  },
  {
    id: "sg_2",
    title: "Office Administration",
    items: ["Document Archiving", "Data Entry & Recap", "Business Correspondence", "Invoice Verification"],
  },
  {
    id: "sg_3",
    title: "Document & Operations Management",
    items: ["Data Reconciliation", "Meeting Scheduling & Minutes", "Vendor Coordination", "Weekly Reporting"],
  },
]

// Deterministic offline sample CV without API. Uses clear placeholder employer
// and university names so sample fields never slip into a real application, and
// NEVER inserts the target job's companyName as a past employer.
export function buildMockSampleResume(
  job: JobPosting | null,
  lang: "id" | "en" = "id",
): ResumeData {
  const isEn = lang === "en"
  const location = job?.location?.trim() || "Jakarta, Indonesia"
  const jobSkills = extractShortJobSkills(job, 6)
  const defaultGroups = isEn ? DEFAULT_GROUPS_EN : DEFAULT_GROUPS_ID

  const skillGroups = jobSkills.length > 0
    ? [
        {
          id: "sg_1",
          title: isEn ? "Job-Relevant Skills" : "Keahlian yang Relevan",
          items: jobSkills.slice(0, 5),
        },
        ...defaultGroups.slice(0, 2).map((g, i) => ({
          id: `sg_${i + 2}`,
          title: g.title,
          items: [...g.items],
        })),
      ]
    : defaultGroups.map((g) => ({ ...g, items: [...g.items] }))

  const flatNames = skillGroups.flatMap((g) => g.items).slice(0, 10)
  const levels = [
    "advanced", "intermediate", "intermediate", "advanced", "intermediate",
    "beginner", "intermediate", "beginner", "advanced", "intermediate",
  ] as const
  const skills = flatNames.map((name, i) => ({
    id: `sk_${i + 1}`,
    name,
    level: levels[i % levels.length],
  }))

  if (isEn) {
    return {
      personalInfo: {
        fullName: "Rina Putri",
        headline: "Office Administration Fresh Graduate",
        email: "",
        phone: "+62 812-3456-7890",
        location,
        linkedin: "",
        portfolio: "",
        photo: "",
      },
      summary:
        "Associate degree graduate in Office Administration with administrative internship experience and student association secretarial duties. Experienced in organizing vendor archives, preparing formal correspondence, and compiling weekly operational data in Microsoft Excel.",
      experiences: [
        {
          id: "exp_1",
          company: "[Previous Company]",
          position: "Administrative Staff Intern",
          location,
          startDate: "2024-07",
          endDate: "2024-12",
          current: false,
          description: [
            "Organized and indexed 200+ monthly vendor documents in a digital numbering system, cutting retrieval time from 15 minutes to 2 minutes",
            "Compiled weekly purchasing records across 3 branches in Microsoft Excel and verified entries prior to internal audits",
            "Drafted, logged, and routed 40+ incoming and outgoing letters per week according to department filing schedules",
          ].join("\n"),
        },
      ],
      organizations: [
        {
          id: "org_1",
          organization: "Administration Student Association",
          position: "Secretary",
          location,
          startDate: "2023-01",
          endDate: "2024-12",
          current: false,
          description: [
            "Recorded and archived minutes for 24 annual organization meetings so action items stayed traceable across committees",
            "Managed registration spreadsheets and attendance lists for an annual campus event with 150+ participants and 12 committee members",
          ].join("\n"),
        },
      ],
      education: [
        {
          id: "edu_1",
          institution: "[University Name]",
          degree: "D3 (Associate Degree)",
          field: "Office Administration",
          startDate: "2022-08",
          endDate: "2025-07",
          gpa: "3.45",
          level: "univ",
          thesisTitle: "",
          thesisDescription: "",
          researchTitle: "",
          researchDescription: "",
        },
      ],
      research: [],
      skills,
      skillGroups,
      projects: [],
      certifications: ["Microsoft Office & Office Administration Training Certificate"],
      achievements: [],
      awards: [],
      languages: ["Indonesian (native)", "English (intermediate)"],
    }
  }

  return {
    personalInfo: {
      fullName: "Rina Putri",
      headline: "Fresh Graduate Administrasi Perkantoran",
      email: "",
      phone: "+62 812-3456-7890",
      location,
      linkedin: "",
      portfolio: "",
      photo: "",
    },
    summary:
      "Lulusan D3 Administrasi dengan pengalaman magang staf administrasi dan tugas sekretaris di himpunan mahasiswa. Terbiasa mengelola arsip dokumen vendor, menyusun surat-menyurat kantor, serta merekap data operasional mingguan menggunakan Microsoft Excel.",
    experiences: [
      {
        id: "exp_1",
        company: "[Nama Perusahaan Sebelumnya]",
        position: "Magang Staf Administrasi",
        location,
        startDate: "2024-07",
        endDate: "2024-12",
        current: false,
        description: [
          "Mengelola dan menomori 200+ dokumen vendor per bulan pada sistem arsip digital sehingga waktu pencarian berkurang dari 15 menit menjadi 2 menit",
          "Merekap data pembelian 3 cabang ke Microsoft Excel setiap minggu dan memeriksa kelengkapan dokumen sebelum audit internal",
          "Menyusun, mencatat, dan mendistribusikan 40+ surat masuk dan keluar per minggu sesuai jadwal divisi",
        ].join("\n"),
      },
    ],
    organizations: [
      {
        id: "org_1",
        organization: "Himpunan Mahasiswa Administrasi",
        position: "Sekretaris",
        location,
        startDate: "2023-01",
        endDate: "2024-12",
        current: false,
        description: [
          "Menyusun notulen dan mengarsipkan catatan dari 24 rapat organisasi per tahun agar tindak lanjut panitia mudah ditelusuri",
          "Mengelola pendaftaran dan rekap kehadiran acara tahunan dengan 150+ peserta bersama 12 anggota panitia",
        ].join("\n"),
      },
    ],
    education: [
      {
        id: "edu_1",
        institution: "[Nama Universitas]",
        degree: "D3",
        field: "Administrasi Perkantoran",
        startDate: "2022-08",
        endDate: "2025-07",
        gpa: "3.45",
        level: "univ",
        thesisTitle: "",
        thesisDescription: "",
        researchTitle: "",
        researchDescription: "",
      },
    ],
    research: [],
    skills,
    skillGroups,
    projects: [],
    certifications: ["Sertifikat Pelatihan Microsoft Office & Administrasi Perkantoran"],
    achievements: [],
    awards: [],
    languages: ["Bahasa Indonesia (bahasa ibu)", "Bahasa Inggris (menengah)"],
  }
}
