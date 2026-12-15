import assert from "node:assert/strict"
import { before, describe, it } from "node:test"
import type { ATSAnalysis, JobPosting, ResumeData } from "../src/types"
import type * as KeywordsMod from "../src/lib/keywords"
import type * as GuardrailsMod from "../src/lib/guardrails"
import type * as PromptsMod from "../src/lib/prompts"

let keywords: typeof KeywordsMod
let guardrails: typeof GuardrailsMod
let prompts: typeof PromptsMod

before(async () => {
  keywords = (await import(new URL("../src/lib/keywords.ts", import.meta.url).href)) as typeof KeywordsMod
  guardrails = (await import(new URL("../src/lib/guardrails.ts", import.meta.url).href)) as typeof GuardrailsMod
  prompts = (await import(new URL("../src/lib/prompts.ts", import.meta.url).href)) as typeof PromptsMod
})

function makeSampleResume(): ResumeData {
  return {
    personalInfo: {
      fullName: "Nadia Kusuma",
      headline: "Backend Software Engineer",
      email: "nadia@example.com",
      phone: "+62 812-3456-7890",
      location: "Jakarta, Indonesia",
      linkedin: "linkedin.com/in/nadia",
      portfolio: "github.com/nadia",
      photo: "data:image/jpeg;base64," + "A".repeat(2000),
    },
    summary: "Backend engineer with 3 years of experience building Go and PostgreSQL APIs.",
    experiences: [
      {
        id: "exp_1",
        company: "PT Nusantara Tech",
        position: "Backend Engineer",
        location: "Jakarta",
        startDate: "2022-03",
        endDate: "2025-02",
        current: false,
        description: [
          "Built payment reconciliation service in Go handling 20,000 daily transactions",
          "Maintained PostgreSQL schemas and automated CI/CD pipelines on GitHub Actions",
        ].join("\n"),
      },
    ],
    organizations: [
      {
        id: "org_1",
        organization: "Jakarta Go Community",
        position: "Coordinator",
        location: "Jakarta",
        startDate: "2023-01",
        endDate: "",
        current: true,
        description: "Organized monthly technical talks for 60 attendees",
      },
    ],
    education: [
      {
        id: "edu_1",
        institution: "Universitas Indonesia",
        degree: "S1",
        field: "Ilmu Komputer",
        startDate: "2018-08",
        endDate: "2022-07",
        gpa: "3.80",
        level: "univ",
        thesisTitle: "Semantic Search with pgvector",
        thesisDescription: "Benchmarked query latency across 50,000 indexed documents",
        researchTitle: "",
        researchDescription: "",
      },
    ],
    research: [],
    skills: [
      { id: "sk_1", name: "Go", level: "advanced" },
      { id: "sk_2", name: "PostgreSQL", level: "advanced" },
      { id: "sk_3", name: "Docker", level: "intermediate" },
    ],
    skillGroups: [
      { id: "sg_1", title: "Languages & Backend", items: ["Go", "Node.js", "PostgreSQL"] },
      { id: "sg_2", title: "DevOps", items: ["Docker", "CI/CD"] },
    ],
    projects: [
      {
        id: "proj_1",
        name: "Invoice Tracker",
        description: "Built REST API with FastAPI and PostgreSQL for vendor billing",
        url: "https://github.com/nadia/invoice-tracker",
        technologies: ["FastAPI", "PostgreSQL"],
      },
    ],
    certifications: ["AWS Certified Cloud Practitioner", "HashiCorp Terraform Associate"],
    achievements: [],
    awards: [
      { id: "aw_1", title: "Finalist National Hackathon", organizer: "Komdigi", month: "10", year: "2024" },
      { id: "aw_2", title: "Cum Laude Graduate", organizer: "Universitas Indonesia", month: "07", year: "2022" },
    ],
    languages: ["Bahasa Indonesia (native)", "English (professional)"],
  }
}

function makeSampleJob(): JobPosting {
  return {
    url: "https://careers.bankdigital.co.id/jobs/backend-engineer",
    source: "company",
    companyName: "PT Bank Digital Indonesia",
    position: "Senior Backend Engineer",
    location: "Jakarta, Indonesia",
    description: "Build scalable digital banking microservices in Go, Node.js, PostgreSQL, and Kubernetes with CI/CD automation.",
    keyRequirements: [
      "Strong production experience in Go and Node.js",
      "Hands-on PostgreSQL query optimization and Redis caching",
      "Experience with Docker, Kubernetes, and CI/CD pipelines",
    ],
    preferredQualifications: ["Familiarity with Apache Kafka and Machine Learning pipelines"],
    responsibilities: ["Design and maintain core banking REST API services"],
    benefits: ["BPJS Kesehatan", "Tunjangan makan siang"],
    jobStreams: [],
    educationRequirements: ["S1 Teknik Informatika atau Ilmu Komputer"],
  }
}

describe("keywords.ts", () => {
  it("preserves short 1-2 char skills and dotted/slashed/plus/hash technical terms", () => {
    const text =
      "Required: Go, AI, ML, QA, UI, UX, C++, C#, Node.js, Next.js, CI/CD, K3, 5S, ASP.NET, scikit-learn, BiSeNet, pgvector, FastAPI, YOLOv8."
    const tokens = new Set(keywords.extractMeaningfulTokens(text))

    for (const expected of [
      "go",
      "ai",
      "ml",
      "qa",
      "ui",
      "ux",
      "c++",
      "c#",
      "node.js",
      "next.js",
      "ci/cd",
      "k3",
      "5s",
      "asp.net",
      "scikit-learn",
      "bisenet",
      "pgvector",
      "fastapi",
      "yolov8",
    ]) {
      assert.ok(tokens.has(expected), `Expected token "${expected}" to be preserved`)
    }
  })

  it("extracts multi-word curated skill phrases in EN and ID", () => {
    const text =
      "Berpengalaman dalam administrasi perkantoran, stok opname, Microsoft Excel, Machine Learning, dan REST API."
    const tokens = new Set(keywords.extractMeaningfulTokens(text))
    assert.ok(tokens.has("administrasi perkantoran"))
    assert.ok(tokens.has("stok opname"))
    assert.ok(tokens.has("microsoft excel"))
    assert.ok(tokens.has("machine learning"))
    assert.ok(tokens.has("rest api"))
  })

  it("filters Indonesian and English HR boilerplate fluff", () => {
    const text =
      "Kandidat berdedikasi tinggi, jujur, teliti, disiplin, mampu bekerja di bawah tekanan, passionate, motivated, hardworking, fast learner, team player."
    const tokens = keywords.extractMeaningfulTokens(text)
    for (const fluff of [
      "berdedikasi",
      "tekanan",
      "passionate",
      "motivated",
      "jujur",
      "teliti",
      "disiplin",
      "hardworking",
      "team",
      "player",
    ]) {
      assert.ok(!tokens.includes(fluff), `Expected HR fluff "${fluff}" to be filtered`)
    }
  })

  it("buildExclusionTerms for 'PT Bank Digital Indonesia' does NOT ban 'bank' or 'digital'", () => {
    const exclude = keywords.buildExclusionTerms("PT Bank Digital Indonesia", "Jakarta", "bankdigital.co.id")
    assert.equal(exclude.has("bank"), false, "'bank' must not be excluded")
    assert.equal(exclude.has("digital"), false, "'digital' must not be excluded")
    assert.equal(exclude.has("indonesia"), true, "'indonesia' should be excluded")
    assert.equal(exclude.has("jakarta"), true, "'jakarta' should be excluded")
  })

  it("sanitizeSuggestions preserves full sentences and removes boilerplate slop", () => {
    const result = keywords.sanitizeSuggestions([
      "- Tambahkan contoh optimasi query **PostgreSQL** — sesuai kebutuhan posisi.",
      "Pastikan format konsisten (font, spacing, bullet points)",
      "ok",
      "Tambahkan contoh optimasi query PostgreSQL, sesuai kebutuhan posisi.",
    ])
    assert.equal(result.length, 1)
    assert.equal(result[0], "Tambahkan contoh optimasi query PostgreSQL, sesuai kebutuhan posisi.")
  })
})

describe("guardrails.ts", () => {
  it("cleanPlainTextLLMOutput strips reasoning tags, code fences, markdown, em-dashes, and conversational intros", () => {
    const raw = `<think>Let me craft an answer.</think>
Berikut adalah poin pengalaman untuk CV Anda:

\`\`\`markdown
- **Built** payment API — reducing latency
• Maintained **PostgreSQL** schemas
3. Automated CI/CD deployment pipeline
\`\`\`

Semoga membantu!`

    const cleaned = guardrails.cleanPlainTextLLMOutput(raw, { bulletLines: true })
    assert.ok(!cleaned.includes("<think>"))
    assert.ok(!cleaned.includes("Berikut adalah"))
    assert.ok(!cleaned.includes("```"))
    assert.ok(!cleaned.includes("**"))
    assert.ok(!cleaned.includes("—"))
    assert.ok(!cleaned.includes("Semoga membantu"))
    assert.deepEqual(cleaned.split("\n"), [
      "Built payment API, reducing latency",
      "Maintained PostgreSQL schemas",
      "Automated CI/CD deployment pipeline",
    ])
  })

  it("detectSlopIssues flags banned EN & ID clichés and em-dashes", () => {
    const enIssues = guardrails.detectSlopIssues(
      "Spearheaded cloud migration — leveraged cutting-edge tools, not only fast, but also robust.",
      "en",
    )
    assert.ok(enIssues.some((x) => x.includes("—")))
    assert.ok(enIssues.includes("spearheaded"))
    assert.ok(enIssues.includes("leveraged"))
    assert.ok(enIssues.includes("cutting-edge"))
    assert.ok(enIssues.includes("robust"))
    assert.ok(enIssues.some((x) => x.includes("not only")))

    const idIssues = guardrails.detectSlopIssues(
      "Kandidat berdedikasi tinggi — pekerja keras, siap berkontribusi untuk tim Anda.",
      "id",
    )
    assert.ok(idIssues.some((x) => x.includes("—")))
    assert.ok(idIssues.includes("berdedikasi tinggi"))
    assert.ok(idIssues.includes("pekerja keras"))
    assert.ok(idIssues.includes("siap berkontribusi untuk tim anda"))
  })

  it("findUngroundedNumbers catches invented percentages/metrics while allowing grounded numbers", () => {
    const source =
      "2022-03 to 2025-02. Built service handling 20,000 daily transactions with GPA 3.80 using YOLOv8 and K3."
    const generatedGood =
      "Since 2022, built Go service processing 20.000 transactions per day (GPA 3,80) with YOLOv8 and K3 compliance."
    assert.deepEqual(guardrails.findUngroundedNumbers(source, generatedGood), [])

    const generatedBad =
      "Improved system throughput by 40% and led 100+ deployments achieving 2x faster releases."
    const ungrounded = guardrails.findUngroundedNumbers(source, generatedBad)
    assert.ok(ungrounded.includes("40%"), "Must catch fabricated 40%")
    assert.ok(ungrounded.includes("100+"), "Must catch fabricated 100+")
    assert.ok(ungrounded.includes("2x"), "Must catch fabricated 2x")
  })
})

describe("preserveOriginalFacts", () => {
  it("locks location, recovers renumbered IDs, union-preserves skills/certs/awards/languages, and reverts hallucinated percentages", () => {
    const original = makeSampleResume()
    const optimized: ResumeData = {
      ...original,
      personalInfo: {
        ...original.personalInfo,
        fullName: "Hacked Name",
        headline: "VP of Engineering",
        location: "Singapore",
        photo: "",
      },
      summary: "Backend engineer who increased revenue by 65% across regional teams.",
      experiences: [
        {
          // LLM renumbered the ID and tampered with company + hallucinated 40% on line 2
          id: "rewritten_99",
          company: "PT Nusantara Tech",
          position: "Backend Engineer",
          location: "Singapore",
          startDate: "2020-01",
          endDate: "2025-12",
          current: true,
          description: [
            "Developed Go payment reconciliation service handling 20,000 daily transactions — cleanly structured",
            "Maintained PostgreSQL schemas — boosted query performance by 40%",
          ].join("\n"),
        },
      ],
      skillGroups: [
        // LLM dropped PostgreSQL, Docker, CI/CD and tried to smuggle Kubernetes
        { id: "sg_new", title: "Core Stack", items: ["Go", "Kubernetes"] },
      ],
      skills: [{ id: "sk_x", name: "Go", level: "expert" }],
      certifications: ["AWS Certified Cloud Practitioner", "Invented Cert 2026"],
      awards: [
        { id: "renamed_aw", title: "Finalist National Hackathon", organizer: "Fake Org", month: "01", year: "2099" },
      ],
      languages: ["English (professional)", "Japanese (fluent)"],
    }

    const { resume, guardedWarnings } = guardrails.preserveOriginalFacts(original, optimized)

    // Locked immutable personalInfo fields (including location & photo & non-empty headline)
    assert.equal(resume.personalInfo.fullName, "Nadia Kusuma")
    assert.equal(resume.personalInfo.location, "Jakarta, Indonesia")
    assert.equal(resume.personalInfo.headline, "Backend Software Engineer")
    assert.equal(resume.personalInfo.photo, original.personalInfo.photo)

    // Summary hallucinated 65% -> reverted to original summary
    assert.equal(resume.summary, original.summary)
    assert.ok(guardedWarnings.some((w) => w.includes("65%")))

    // Experience recovered despite renumbered ID; immutable fields locked
    assert.equal(resume.experiences.length, 1)
    assert.equal(resume.experiences[0].id, "exp_1")
    assert.equal(resume.experiences[0].location, "Jakarta")
    assert.equal(resume.experiences[0].startDate, "2022-03")
    assert.equal(resume.experiences[0].current, false)

    // Line 1 edit preserved & em-dash scrubbed; Line 2 with fabricated 40% reverted!
    const expLines = resume.experiences[0].description.split("\n")
    assert.equal(
      expLines[0],
      "Developed Go payment reconciliation service handling 20,000 daily transactions, cleanly structured",
    )
    assert.equal(
      expLines[1],
      "Maintained PostgreSQL schemas and automated CI/CD pipelines on GitHub Actions",
    )
    assert.ok(guardedWarnings.some((w) => w.includes("40%")))

    // Union-preserved skillGroups: blocked Kubernetes, restored Node.js, PostgreSQL, Docker, CI/CD
    const allGroupSkills = resume.skillGroups.flatMap((g) => g.items)
    assert.ok(!allGroupSkills.includes("Kubernetes"), "Invented skill must be blocked")
    for (const s of ["Go", "Node.js", "PostgreSQL", "Docker", "CI/CD"]) {
      assert.ok(allGroupSkills.includes(s), `Original skill "${s}" must be restored`)
    }

    // Union-preserved flat skills, certifications, awards, languages
    assert.equal(resume.skills.length, 3)
    assert.deepEqual(resume.certifications, [
      "AWS Certified Cloud Practitioner",
      "HashiCorp Terraform Associate",
    ])
    assert.equal(resume.awards.length, 2)
    assert.equal(resume.awards[0].organizer, "Komdigi")
    assert.equal(resume.awards[0].year, "2024")
    assert.deepEqual(resume.languages, ["English (professional)", "Bahasa Indonesia (native)"])
  })
})

describe("preserveTranslationImmutableFields", () => {
  it("locks immutable dates, identifiers, GPA, company, institution, and blocks hallucinated metrics", () => {
    const original = makeSampleResume()
    const translated: ResumeData = {
      ...original,
      personalInfo: {
        ...original.personalInfo,
        fullName: "Translated Name",
        email: "wrong@example.com",
        photo: "",
      },
      experiences: [
        {
          id: "changed_exp",
          company: "Nusantara Tech Ltd",
          position: "Software Engineer",
          location: "Jakarta",
          startDate: "2021-01",
          endDate: "2026-01",
          current: true,
          description: "Membangun layanan pembayaran Go menangani 20,000 transaksi harian\nMeningkatkan kecepatan 50%",
        },
      ],
      education: [
        {
          ...original.education[0],
          id: "changed_edu",
          institution: "University of Indonesia",
          gpa: "4.00",
        },
      ],
      awards: [
        { id: "changed_aw", title: "Finalis Hackathon Nasional", organizer: "Komdigi", month: "12", year: "2025" },
      ],
    }

    const safe = guardrails.preserveTranslationImmutableFields(original, translated)
    assert.equal(safe.personalInfo.fullName, original.personalInfo.fullName)
    assert.equal(safe.personalInfo.email, original.personalInfo.email)
    assert.equal(safe.personalInfo.photo, original.personalInfo.photo)
    assert.equal(safe.experiences[0].id, "exp_1")
    assert.equal(safe.experiences[0].company, "PT Nusantara Tech")
    assert.equal(safe.experiences[0].startDate, "2022-03")
    assert.equal(safe.experiences[0].current, false)
    // Line 2 hallucinated 50% -> reverted
    assert.ok(!safe.experiences[0].description.includes("50%"))
    assert.equal(safe.education[0].institution, "Universitas Indonesia")
    assert.equal(safe.education[0].gpa, "3.80")
    assert.equal(safe.awards[0].month, "10")
    assert.equal(safe.awards[0].year, "2024")
  })
})

describe("verifyAtsAnalysisAgainstSource", () => {
  it("drops hallucinated matchedKeywords not in resume and reconciles inconsistent overallScore", () => {
    const resume = makeSampleResume()
    const job = makeSampleJob()

    const badAnalysis: ATSAnalysis = {
      overallScore: 98, // wildly inconsistent with weighted average (0.45*50 + 0.25*80 + 0.20*80 + 0.10*80 = 67)
      keywordMatch: 50,
      sectionScore: 80,
      formatScore: 80,
      lengthScore: 80,
      keyPoints: [
        { text: "Strong production experience in Go", importance: "critical", matched: true, matchScore: 90 },
      ],
      suggestions: [
        "Pastikan format konsisten (font, spacing, bullet points)",
        "Tonjolkan pengalaman optimasi PostgreSQL pada poin pengalaman utama.",
        "Tonjolkan pengalaman optimasi PostgreSQL pada poin pengalaman utama.",
      ],
      matchedKeywords: ["Go", "PostgreSQL", "Kubernetes", "GraphQL"],
      missingKeywords: ["Redis", "Go", "Rust"],
    }

    const verified = guardrails.verifyAtsAnalysisAgainstSource(badAnalysis, resume, job)

    // Kubernetes & GraphQL are NOT in resume -> removed from matchedKeywords
    assert.deepEqual(verified.matchedKeywords, ["Go", "PostgreSQL"])
    // Kubernetes IS in job -> moved into missingKeywords; Go is in resume & Rust is not in job -> excluded
    assert.ok(verified.missingKeywords.includes("Redis"))
    assert.ok(verified.missingKeywords.includes("Kubernetes"))
    assert.ok(!verified.missingKeywords.includes("Go"))
    assert.ok(!verified.missingKeywords.includes("Rust"))
    // overallScore reconciled from 98 to weighted 67
    assert.equal(verified.overallScore, 67)
    // Boilerplate suggestion dropped, duplicates deduplicated
    assert.deepEqual(verified.suggestions, [
      "Tonjolkan pengalaman optimasi PostgreSQL pada poin pengalaman utama.",
    ])
  })
})

describe("prompts.ts serializers & date helpers", () => {
  it("serializeResumeForLLM strips photo, drops legacy skills when skillGroups exist, and omits empty arrays", () => {
    const resume = makeSampleResume()
    const serialized = prompts.serializeResumeForLLM(resume)
    const pi = serialized.personalInfo as Record<string, unknown>
    assert.equal("photo" in pi, false, "base64 photo must be stripped")
    assert.equal("skills" in serialized, false, "legacy skills[] must be dropped when skillGroups is populated")
    assert.equal("research" in serialized, false, "empty research[] should be omitted")
    assert.equal("achievements" in serialized, false, "empty achievements[] should be omitted")
    assert.ok(Array.isArray(serialized.skillGroups))
  })

  it("serializeJobForLLM strips rawText and excludes benefits by default", () => {
    const jobWithRaw = { ...makeSampleJob(), rawText: "X".repeat(25000) } as JobPosting & { rawText: string }
    const serializedDefault = prompts.serializeJobForLLM(jobWithRaw)
    assert.equal("rawText" in serializedDefault, false, "rawText must be stripped")
    assert.equal("benefits" in serializedDefault, false, "benefits must be excluded by default")
    assert.ok(Array.isArray(serializedDefault.keyRequirements))

    const serializedWithBenefits = prompts.serializeJobForLLM(jobWithRaw, { includeBenefits: true })
    assert.ok(Array.isArray(serializedWithBenefits.benefits))
  })

  it("formats Indonesian and English dates explicitly", () => {
    const d = new Date(2026, 11, 15) // Dec 15, 2026
    assert.equal(prompts.formatTanggalIndonesia(d), "15 Desember 2026")
    assert.equal(prompts.formatDateEnglish(d), "December 15, 2026")
  })
})
