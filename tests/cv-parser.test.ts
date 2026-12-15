import { before, describe, it } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import moduleApi from "node:module"

// Register a tiny Node ESM hook so extensionless TypeScript imports (e.g. "./cv-normalizer")
// work identically under `node --experimental-strip-types --test` and Next.js bundler/tsc.
type ResolveHook = (
  specifier: string,
  context: { parentURL?: string },
  nextResolve: (specifier: string, context?: { parentURL?: string }) => unknown
) => unknown

const registerHooks = (
  moduleApi as unknown as {
    registerHooks?: (hooks: { resolve: ResolveHook }) => void
  }
).registerHooks

if (registerHooks) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith("@/")) {
        const candidate = path.join(repoRoot, "src", `${specifier.slice(2)}.ts`)
        if (fs.existsSync(candidate)) {
          return nextResolve(pathToFileURL(candidate).href, context)
        }
      }
      if (
        (specifier.startsWith("./") || specifier.startsWith("../")) &&
        !path.extname(specifier) &&
        context.parentURL
      ) {
        const parentDir = path.dirname(fileURLToPath(context.parentURL))
        const candidate = path.resolve(parentDir, `${specifier}.ts`)
        if (fs.existsSync(candidate)) {
          return nextResolve(pathToFileURL(candidate).href, context)
        }
      }
      return nextResolve(specifier, context)
    },
  })
}

type NormalizerModule = typeof import("../src/lib/cv-normalizer")
type ParserModule = typeof import("../src/lib/cv-parser")
import type { ExtractedDocument, ExtractedLine } from "../src/lib/cv-parser"

let normalizer!: NormalizerModule
let parser!: ParserModule

before(async () => {
  normalizer = await import("../src/lib/cv-normalizer")
  parser = await import("../src/lib/cv-parser")
})

// Helper to create concise 2D spatial ExtractedLine fixtures
function makeLine(
  leftText: string,
  opts: Partial<Omit<ExtractedLine, "leftText" | "text">> = {}
): ExtractedLine {
  const rightText = opts.rightText ?? ""
  return {
    page: opts.page ?? 1,
    y: opts.y ?? 100,
    leftText,
    rightText,
    text: rightText ? `${leftText} ${rightText}` : leftText,
    fontSize: opts.fontSize ?? 10,
    isBold: opts.isBold ?? false,
    isItalic: opts.isItalic ?? false,
    isBullet: opts.isBullet ?? /^[•●▪▸‣◦·]\s*|^[-*]\s+/.test(leftText),
    links: opts.links ?? [],
    xStart: opts.xStart ?? 36,
  }
}

// ===========================================================================
// 1. Normalizer Unit Tests
// ===========================================================================

describe("cv-normalizer helpers", () => {
  it("normalizes EN & ID dates into YYYY-MM format", () => {
    assert.equal(normalizer.normalizeDateToYearMonth("Sep 2025"), "2025-09")
    assert.equal(normalizer.normalizeDateToYearMonth("September 2025"), "2025-09")
    assert.equal(normalizer.normalizeDateToYearMonth("Okt 2025"), "2025-10")
    assert.equal(normalizer.normalizeDateToYearMonth("Agu 2024"), "2024-08")
    assert.equal(normalizer.normalizeDateToYearMonth("Des 2024"), "2024-12")
    assert.equal(normalizer.normalizeDateToYearMonth("09/2025"), "2025-09")
    assert.equal(normalizer.normalizeDateToYearMonth("2025/9"), "2025-09")
    assert.equal(normalizer.normalizeDateToYearMonth("2025-9"), "2025-09")
    assert.equal(normalizer.normalizeDateToYearMonth("2024"), "2024")
    assert.equal(normalizer.normalizeDateToYearMonth("Present"), "")
    assert.equal(normalizer.normalizeDateToYearMonth("Sekarang"), "")
    assert.equal(normalizer.isPresentToken("Sekarang"), true)
    assert.equal(normalizer.isPresentToken("Saat ini"), true)
    assert.equal(normalizer.isPresentToken("Present"), true)
  })

  it("normalizes award months & month-year pairs", () => {
    assert.equal(normalizer.normalizeAwardMonth("Oct"), "10")
    assert.equal(normalizer.normalizeAwardMonth("Okt"), "10")
    assert.equal(normalizer.normalizeAwardMonth("Oktober"), "10")
    assert.equal(normalizer.normalizeAwardMonth("1"), "01")
    assert.deepEqual(normalizer.parseMonthYear("Oct 2025"), { month: "10", year: "2025" })
    assert.deepEqual(normalizer.parseMonthYear("2025-06"), { month: "06", year: "2025" })
    assert.deepEqual(normalizer.parseMonthYear("2024"), { month: "", year: "2024" })
  })

  it("cleans phone prefixes, GPA labels, bullets, ligatures & replacement chars", () => {
    assert.equal(normalizer.cleanPhone("P: +6282130139816"), "+6282130139816")
    assert.equal(normalizer.cleanPhone("Telp: 0812-3456-7890"), "0812-3456-7890")
    assert.equal(normalizer.cleanPhone("HP: +62 812 3456 7890"), "+62 812 3456 7890")

    assert.equal(normalizer.cleanGpa("GPA: 3.80"), "3.80")
    assert.equal(normalizer.cleanGpa("IPK: 3.75"), "3.75")
    assert.equal(normalizer.cleanGpa("GPA: 3.80/4.00"), "3.80/4.00")

    assert.equal(
      normalizer.cleanBulletLine("• Built a perspective\uFFFDcorrected work\uFB02ow"),
      "Built a perspective-corrected workflow"
    )
  })

  it("repairs Chromium tracking-widest splits without corrupting normal text", () => {
    assert.equal(
      normalizer.repairTrackedText("F ULLSTACK MACHINE LEARNING ENGINEER | AI PRODUCT SPECIALIST"),
      "FULLSTACK MACHINE LEARNING ENGINEER | AI PRODUCT SPECIALIST"
    )
    assert.equal(normalizer.repairTrackedText("S U M M A R Y"), "SUMMARY")
    assert.equal(normalizer.repairTrackedText("E D U C A T I O N"), "EDUCATION")
    assert.equal(normalizer.repairTrackedText("A WARDS & CERTIFICATIONS"), "AWARDS & CERTIFICATIONS")
    // Must not corrupt normal prose or valid single-letter words
    assert.equal(normalizer.repairTrackedText("A list of tools I built"), "A list of tools I built")
    assert.equal(normalizer.repairTrackedText("A GOOD SYSTEM"), "A GOOD SYSTEM")
    assert.equal(normalizer.repairTrackedText("C PROGRAMMING"), "C PROGRAMMING")
  })
})

// ===========================================================================
// 2. Ground Truth Fixture A: Aldy Ardiansyah Spatial 2D PDF (Pages 1 & 2)
// ===========================================================================

describe("Ground Truth: Aldy Ardiansyah Spatial 2D PDF", () => {
  const aldySpatialDoc: ExtractedDocument = {
    pageCount: 2,
    method: "pdf-text",
    durationMs: 42,
    rawText: "",
    lines: [
      // Page 1 Header
      makeLine("Aldy Ardiansyah", { fontSize: 22, isBold: true, y: 36 }),
      makeLine("F ULLSTACK MACHINE LEARNING ENGINEER | AI PRODUCT SPECIALIST", {
        fontSize: 11,
        isBold: true,
        y: 56,
      }),
      makeLine("Bandung, Jawa Barat, Indonesia | P: +6282130139816 | aldyardnsyh17@gmail.com", {
        fontSize: 10,
        y: 72,
      }),
      makeLine("linkedin.com/in/aldyardiansyah17 | aldyardnsyh.my.id", {
        fontSize: 9,
        y: 86,
        links: [
          {
            text: "linkedin.com/in/aldyardiansyah17",
            url: "https://linkedin.com/in/aldyardiansyah17",
          },
          { text: "aldyardnsyh.my.id", url: "https://aldyardnsyh.my.id" },
        ],
      }),

      // Summary
      makeLine("SUMMARY", { fontSize: 11, isBold: true, y: 110 }),
      makeLine(
        "AI Product Specialist with a Full-Stack Machine Learning Engineering background and hands-on experience taking Computer Vision,",
        { y: 126 }
      ),
      makeLine(
        "OCR, and RAG systems from research to production. Experienced across model training, optimization (ONNX, quantization),",
        { y: 138 }
      ),
      makeLine(
        "backend APIs, and full-stack product delivery, with 7 competition awards (1 international, 6 national).",
        { y: 150 }
      ),

      // Professional Experience
      makeLine("PROFESSIONAL EXPERIENCE", { fontSize: 11, isBold: true, y: 174 }),

      // Exp 1
      makeLine("Machine Learning Engineer Internship", {
        rightText: "South Korea (Remote)",
        isBold: true,
        fontSize: 11,
        y: 192,
      }),
      makeLine("Advisor Lauren Co., Ltd.", {
        rightText: "Sep 2025 - Jan 2026",
        isItalic: true,
        y: 206,
      }),
      makeLine(
        "• Built an automated 3D shoe reconstruction pipeline integrating SAM segmentation, multi-view pose",
        { y: 220 }
      ),
      makeLine("alignment, and 3DGS texture reconstruction for e-commerce visualization.", {
        y: 232,
      }),
      makeLine(
        "• Engineered an automated visual inspection workflow to evaluate geometric and texture quality",
        { y: 246 }
      ),
      makeLine("across multi-view footwear renders.", { y: 258 }),
      makeLine(
        "• Researched, validated, and integrated 3D reconstruction workflows for reproducible production",
        { y: 272 }
      ),
      makeLine("execution end-to-end.", { y: 284 }),

      // Exp 2
      makeLine("Full Stack Machine Learning Engineer", {
        rightText: "Yogyakarta, Indonesia (Contract)",
        isBold: true,
        fontSize: 11,
        y: 306,
      }),
      makeLine("PT Parama Data Unit", {
        rightText: "Jan 2025 - Jul 2025",
        isItalic: true,
        y: 320,
      }),
      makeLine(
        "• Architected and deployed real-time shale shaker drill cuttings segmentation services using",
        { y: 334 }
      ),
      makeLine("MobileViT-UNet, BiSeNet v2, ONNX Runtime, and FastAPI.", { y: 346 }),
      makeLine(
        "• Developed live WebSocket monitoring dashboards and SQLite telemetry pipelines packaged in Docker",
        { y: 360 }
      ),
      makeLine("for field rig deployment.", { y: 372 }),
      makeLine(
        "• Reduced model inference latency via FP32/INT8 optimization while preserving segmentation accuracy",
        { y: 386 }
      ),
      makeLine("on noisy industrial CCTV streams.", { y: 398 }),

      // Exp 3
      makeLine("Machine Learning Engineer Internship", {
        rightText: "Yogyakarta, Indonesia (On-site)",
        isBold: true,
        fontSize: 11,
        y: 420,
      }),
      makeLine("PT Parama Data Unit", {
        rightText: "Sep 2024 - Jan 2025",
        isItalic: true,
        y: 434,
      }),
      makeLine(
        "• Curated and annotated industrial CCTV drill cuttings datasets in CVAT for semantic segmentation",
        { y: 448 }
      ),
      makeLine("training and validation.", { y: 460 }),
      makeLine(
        "• Trained and benchmarked lightweight segmentation architectures including MobileViT-UNet and",
        { y: 474 }
      ),
      makeLine("BiSeNet v2 across varying lighting conditions.", { y: 486 }),
      makeLine(
        "• Built reproducible PyTorch training and evaluation scripts to track mIoU and FPS metrics across",
        { y: 500 }
      ),
      makeLine("experiment iterations.", { y: 512 }),

      // Selected Projects (spanning Page 1 & Page 2!)
      makeLine("SELECTED PROJECTS", { fontSize: 11, isBold: true, y: 538 }),

      // Project 1 (Page 1, with wrapped header + PDF link annotation + \uFFFD repair!)
      makeLine(
        "Shale Shaker Cutting Monitoring | MobileViT-UNet, BiSeNet v2, ONNX Runtime, FastAPI, WebSocket,",
        { isBold: true, fontSize: 11, y: 556 }
      ),
      makeLine("SQLite, Docker | Portfolio Link", {
        y: 568,
        links: [
          {
            text: "Portfolio Link",
            url: "https://aldyardnsyh.my.id/projects/shale-shaker-cutting-monitoring",
          },
        ],
      }),
      makeLine(
        "• Built a real-time CCTV drill cuttings segmentation and volumetric telemetry platform running on",
        { y: 582 }
      ),
      makeLine("ONNX Runtime and FastAPI WebSockets.", { y: 594 }),
      makeLine(
        "• Implemented a perspective\uFFFDcorrected calibration pipeline and containerized deployment with",
        { y: 608 }
      ),
      makeLine("SQLite persistence for field operations.", { y: 620 }),

      // Project 2 (Page 1)
      makeLine(
        "Intelligent Document Assistant (RAG) | FastAPI, ChromaDB, SQLite, Next.js, RAGAS, GitHub Actions | Portfolio Link",
        {
          isBold: true,
          fontSize: 11,
          y: 642,
          links: [
            {
              text: "Portfolio Link",
              url: "https://aldyardnsyh.my.id/projects/intelligent-document-assistant",
            },
          ],
        }
      ),
      makeLine(
        "• Developed an end-to-end citation-grounded RAG assistant with ChromaDB retrieval and FastAPI",
        { y: 656 }
      ),
      makeLine("streaming endpoints.", { y: 668 }),
      makeLine(
        "• Automated faithfulness and answer-relevancy evaluation using RAGAS inside GitHub Actions CI.",
        { y: 682 }
      ),

      // Project 3 (Page 2)
      makeLine(
        "Smart Document Scanner & OCR Service | RapidOCR (PP-OCRv6), ONNX Runtime, Docker, C++17 | Portfolio Link",
        {
          page: 2,
          isBold: true,
          fontSize: 11,
          y: 42,
          links: [
            {
              text: "Portfolio Link",
              url: "https://aldyardnsyh.my.id/projects/smart-document-scanner",
            },
          ],
        }
      ),
      makeLine(
        "• Built a high-throughput document corner detection, perspective correction, and RapidOCR service",
        { page: 2, y: 56 }
      ),
      makeLine("in C++17 and ONNX Runtime.", { page: 2, y: 68 }),
      makeLine(
        "• Packaged inference workloads into minimal Docker containers for deterministic structured field",
        { page: 2, y: 82 }
      ),
      makeLine("extraction.", { page: 2, y: 94 }),

      // Project 4 (Page 2)
      makeLine(
        "ShelfOps Retail Operations Platform | Next.js, Go, gRPC, PostgreSQL 16 (pgvector), Caddy, Docker | Portfolio Link",
        {
          page: 2,
          isBold: true,
          fontSize: 11,
          y: 116,
          links: [
            {
              text: "Portfolio Link",
              url: "https://aldyardnsyh.my.id/projects/shelfops",
            },
          ],
        }
      ),
      makeLine(
        "• Engineered a retail inventory and shelf analytics platform backed by Go gRPC microservices and",
        { page: 2, y: 130 }
      ),
      makeLine("PostgreSQL 16 with pgvector.", { page: 2, y: 142 }),
      makeLine(
        "• Deployed Next.js web dashboards behind Caddy reverse proxy and Docker Compose.",
        { page: 2, y: 156 }
      ),

      // Project 5 (Page 2)
      makeLine(
        "DataLoom Data Operator Workspace | Data Pipelines, Data Quality Gates, Quarantine Reconciliation | Portfolio Link",
        {
          page: 2,
          isBold: true,
          fontSize: 11,
          y: 178,
          links: [
            {
              text: "Portfolio Link",
              url: "https://aldyardnsyh.my.id/projects/dataloom",
            },
          ],
        }
      ),
      makeLine(
        "• Designed an operator workspace for monitoring data pipelines with automated schema and quality",
        { page: 2, y: 192 }
      ),
      makeLine("gates.", { page: 2, y: 204 }),
      makeLine(
        "• Built quarantine reconciliation queues enabling operators to inspect and replay failed records.",
        { page: 2, y: 218 }
      ),

      // Project 6 (Page 2)
      makeLine(
        "Visit Bantaragung Tourism Platform | Next.js 16, React 19, BM25 Retrieval, Reranking, Git-based CMS | Portfolio Link",
        {
          page: 2,
          isBold: true,
          fontSize: 11,
          y: 240,
          links: [
            {
              text: "Portfolio Link",
              url: "https://aldyardnsyh.my.id/projects/visit-bantaragung",
            },
          ],
        }
      ),
      makeLine(
        "• Built a tourism discovery web application with Next.js 16, React 19, and a Git-based CMS.",
        { page: 2, y: 254 }
      ),
      makeLine(
        "• Implemented hybrid BM25 retrieval and reranking for fast destination search without external",
        { page: 2, y: 268 }
      ),
      makeLine("vector infrastructure.", { page: 2, y: 280 }),

      // Education (Page 2)
      makeLine("EDUCATION", { page: 2, fontSize: 11, isBold: true, y: 306 }),
      makeLine("UNIVERSITAS GADJAH MADA", {
        page: 2,
        rightText: "Aug 2022 - Oct 2026",
        isBold: true,
        fontSize: 11,
        y: 322,
      }),
      makeLine("D4 - Software Engineering Technology (GPA: 3.80)", {
        page: 2,
        isItalic: true,
        y: 336,
      }),
      makeLine(
        "Thesis: Drill Cuttings Detection System Based on Semantic Segmentation Using MobileViT-UNet and BiSeNet v2",
        { page: 2, y: 350 }
      ),
      makeLine("Models at PT Parama Data Unit", { page: 2, y: 362 }),
      makeLine(
        "• Built a semantic segmentation system for drill cuttings on shale shaker CCTV footage using",
        { page: 2, y: 376 }
      ),
      makeLine("MobileViT-UNet and BiSeNet v2 with real-time ONNX inference.", {
        page: 2,
        y: 388,
      }),

      // Skills (Page 2, 9 groups, Computer Vision wraps onto 2 lines!)
      makeLine("SKILLS", { page: 2, fontSize: 11, isBold: true, y: 412 }),
      makeLine("Programming Languages: Python, TypeScript, JavaScript, SQL, C++, Go", {
        page: 2,
        y: 428,
      }),
      makeLine(
        "Computer Vision: Object Detection, Instance & Semantic Segmentation, Image Classification, Data Annotation,",
        { page: 2, y: 442 }
      ),
      makeLine(
        "Dataset Curation, YOLOv8, Mask R-CNN, Re-DETR, RetinaNet, MobileViT-UNet, BiSeNet v2, Detectron2, OpenCV",
        { page: 2, y: 454 }
      ),
      makeLine(
        "OCR & Document AI: RapidOCR (PP-OCRv6), PaddleOCR, Tesseract, document detection & perspective correction, structured field extraction",
        { page: 2, y: 468 }
      ),
      makeLine(
        "LLM & RAG: ChromaDB, BM25, Groq, Ollama, RAGAS evaluation, citation grounding, embeddings, reranking, guardrails",
        { page: 2, y: 482 }
      ),
      makeLine(
        "ML Frameworks & Libraries: PyTorch, TensorFlow, Keras, Scikit-learn, NumPy, Pandas, Matplotlib",
        { page: 2, y: 496 }
      ),
      makeLine(
        "Model Optimization & Deployment: ONNX / ONNX Runtime, TensorFlow Lite, FP32 & INT8 quantization, structured pruning, Docker, MLOps",
        { page: 2, y: 510 }
      ),
      makeLine(
        "Backend & Web: FastAPI, Flask, Next.js, React, Node.js, Go, gRPC, WebSockets / Socket.IO, REST APIs, Electron",
        { page: 2, y: 524 }
      ),
      makeLine("Databases: PostgreSQL, MySQL, MongoDB, SQLite, pgvector", {
        page: 2,
        y: 538,
      }),
      makeLine(
        "Tools & QA: Git, Linux, CVAT, LabelImg, Roboflow, Hugging Face, PyQt5, Vitest, Playwright",
        { page: 2, y: 552 }
      ),

      // Awards & Certifications (Page 2)
      makeLine("AWARDS & CERTIFICATIONS", { page: 2, fontSize: 11, isBold: true, y: 576 }),
      makeLine(
        "• Overall Champion Kontes Robot Terbang Indonesia 2025 | Puspresnas, Universitas Andalas, Gamaforce UGM",
        { page: 2, rightText: "Oct 2025", y: 592 }
      ),
      makeLine(
        "• 2nd Place Hackathon elevAIte Indonesia 2025 | Komdigi, Microsoft, elevAIte Hub UGM",
        { page: 2, rightText: "Jun 2025", y: 606 }
      ),
      makeLine("• Finalist ProtoTech Contest 2.0 | Sandbox IEEE ITB", {
        page: 2,
        rightText: "Apr 2025",
        y: 620,
      }),
      makeLine(
        "• 1st Place, Kontes Robot Terbang Indonesia 2024 (Technology Development Division) | Pusat Prestasi Nasional,",
        { page: 2, rightText: "Dec 2024", y: 634 }
      ),
      makeLine("Gamaforce UGM", { page: 2, y: 646 }),
      makeLine(
        "• 2nd Place, Samsung Innovation Campus Batch 5 | Samsung Electronics Indonesia",
        { page: 2, rightText: "Sep 2024", y: 660 }
      ),
      makeLine(
        "• People's Choice Award, Samsung Innovation Campus Batch 5 | Samsung Electronics Indonesia",
        { page: 2, rightText: "Sep 2024", y: 674 }
      ),
      makeLine(
        "• Global Top 100 GDSC Solution Challenge 2024 (International) | Google for Developers",
        { page: 2, rightText: "Aug 2024", y: 688 }
      ),
      // Trailing certifications paragraph wrapped across 2 lines
      makeLine(
        "Course for Azure AI Fundamentals AI-900 (Microsoft) | Machine Learning untuk Pemula (Dicoding",
        { page: 2, y: 704 }
      ),
      makeLine("Indonesia) | Dasar Visualisasi Data (Dicoding Indonesia)", {
        page: 2,
        y: 716,
      }),

      // Languages (Page 2)
      makeLine("LANGUAGES", { page: 2, fontSize: 11, isBold: true, y: 740 }),
      makeLine("• Indonesian (Native)", { page: 2, y: 756 }),
      makeLine("• English | B2 Upper Intermediate (EF SET) | TEVocS: 60", {
        page: 2,
        y: 770,
      }),
    ],
  }

  it("matches 100% of every ground-truth field and runs in < 20ms", () => {
    // Warm up JIT once, then measure realistic steady-state parse latency
    parser.parseResumeDocument(aldySpatialDoc)
    const t0 = performance.now()
    const res = parser.parseResumeDocument(aldySpatialDoc)
    const elapsed = performance.now() - t0
    const d = res.data

    assert.ok(elapsed < 20, `Expected parser < 20ms, got ${elapsed.toFixed(2)}ms`)
    assert.equal(res.detectedLang, "en")
    assert.ok(res.confidence >= 95, `Expected confidence >= 95, got ${res.confidence}`)

    // Personal Info
    assert.equal(d.personalInfo.fullName, "Aldy Ardiansyah")
    assert.equal(
      d.personalInfo.headline,
      "FULLSTACK MACHINE LEARNING ENGINEER | AI PRODUCT SPECIALIST"
    )
    assert.equal(d.personalInfo.location, "Bandung, Jawa Barat, Indonesia")
    assert.equal(d.personalInfo.phone, "+6282130139816")
    assert.equal(d.personalInfo.email, "aldyardnsyh17@gmail.com")
    assert.equal(d.personalInfo.linkedin, "linkedin.com/in/aldyardiansyah17")
    assert.equal(d.personalInfo.portfolio, "aldyardnsyh.my.id")

    // Summary (single joined paragraph, no mid-sentence newlines)
    assert.ok(!d.summary.includes("\n"))
    assert.ok(
      d.summary.startsWith(
        "AI Product Specialist with a Full-Stack Machine Learning Engineering background"
      )
    )
    assert.ok(d.summary.endsWith("with 7 competition awards (1 international, 6 national)."))

    // Experiences (3 items, exact dates, 3 clean bullets each)
    assert.equal(d.experiences.length, 3)

    assert.equal(d.experiences[0].position, "Machine Learning Engineer Internship")
    assert.equal(d.experiences[0].company, "Advisor Lauren Co., Ltd.")
    assert.equal(d.experiences[0].location, "South Korea (Remote)")
    assert.equal(d.experiences[0].startDate, "2025-09")
    assert.equal(d.experiences[0].endDate, "2026-01")
    assert.equal(d.experiences[0].current, false)
    assert.equal(d.experiences[0].description.split("\n").length, 3)
    assert.ok(!d.experiences[0].description.includes("•"))

    assert.equal(d.experiences[1].position, "Full Stack Machine Learning Engineer")
    assert.equal(d.experiences[1].company, "PT Parama Data Unit")
    assert.equal(d.experiences[1].location, "Yogyakarta, Indonesia (Contract)")
    assert.equal(d.experiences[1].startDate, "2025-01")
    assert.equal(d.experiences[1].endDate, "2025-07")
    assert.equal(d.experiences[1].current, false)
    assert.equal(d.experiences[1].description.split("\n").length, 3)

    assert.equal(d.experiences[2].position, "Machine Learning Engineer Internship")
    assert.equal(d.experiences[2].company, "PT Parama Data Unit")
    assert.equal(d.experiences[2].location, "Yogyakarta, Indonesia (On-site)")
    assert.equal(d.experiences[2].startDate, "2024-09")
    assert.equal(d.experiences[2].endDate, "2025-01")
    assert.equal(d.experiences[2].current, false)
    assert.equal(d.experiences[2].description.split("\n").length, 3)

    // Projects (6 items across pages 1 & 2 with real PDF annotation URLs!)
    assert.equal(d.projects.length, 6)

    assert.equal(d.projects[0].name, "Shale Shaker Cutting Monitoring")
    assert.deepEqual(d.projects[0].technologies, [
      "MobileViT-UNet",
      "BiSeNet v2",
      "ONNX Runtime",
      "FastAPI",
      "WebSocket",
      "SQLite",
      "Docker",
    ])
    assert.equal(
      d.projects[0].url,
      "https://aldyardnsyh.my.id/projects/shale-shaker-cutting-monitoring"
    )
    assert.equal(d.projects[0].description.split("\n").length, 2)
    assert.ok(d.projects[0].description.includes("perspective-corrected"))

    assert.equal(d.projects[1].name, "Intelligent Document Assistant (RAG)")
    assert.deepEqual(d.projects[1].technologies, [
      "FastAPI",
      "ChromaDB",
      "SQLite",
      "Next.js",
      "RAGAS",
      "GitHub Actions",
    ])
    assert.equal(d.projects[1].description.split("\n").length, 2)

    assert.equal(d.projects[2].name, "Smart Document Scanner & OCR Service")
    assert.deepEqual(d.projects[2].technologies, [
      "RapidOCR (PP-OCRv6)",
      "ONNX Runtime",
      "Docker",
      "C++17",
    ])
    assert.equal(d.projects[2].description.split("\n").length, 2)

    assert.equal(d.projects[3].name, "ShelfOps Retail Operations Platform")
    assert.deepEqual(d.projects[3].technologies, [
      "Next.js",
      "Go",
      "gRPC",
      "PostgreSQL 16 (pgvector)",
      "Caddy",
      "Docker",
    ])
    assert.equal(d.projects[3].description.split("\n").length, 2)

    assert.equal(d.projects[4].name, "DataLoom Data Operator Workspace")
    assert.deepEqual(d.projects[4].technologies, [
      "Data Pipelines",
      "Data Quality Gates",
      "Quarantine Reconciliation",
    ])
    assert.equal(d.projects[4].description.split("\n").length, 2)

    assert.equal(d.projects[5].name, "Visit Bantaragung Tourism Platform")
    assert.deepEqual(d.projects[5].technologies, [
      "Next.js 16",
      "React 19",
      "BM25 Retrieval",
      "Reranking",
      "Git-based CMS",
    ])
    assert.equal(d.projects[5].description.split("\n").length, 2)

    for (const p of d.projects) {
      assert.ok(p.url.startsWith("https://"), `Expected real URL on ${p.name}, got "${p.url}"`)
      assert.notEqual(p.url, "Portfolio Link")
    }

    // Education
    assert.equal(d.education.length, 1)
    assert.equal(d.education[0].institution, "UNIVERSITAS GADJAH MADA")
    assert.equal(d.education[0].degree, "D4")
    assert.equal(d.education[0].field, "Software Engineering Technology")
    assert.equal(d.education[0].startDate, "2022-08")
    assert.equal(d.education[0].endDate, "2026-10")
    assert.equal(d.education[0].gpa, "3.80")
    assert.equal(d.education[0].level, "univ")
    assert.equal(
      d.education[0].thesisTitle,
      "Drill Cuttings Detection System Based on Semantic Segmentation Using MobileViT-UNet and BiSeNet v2 Models at PT Parama Data Unit"
    )
    assert.ok(
      d.education[0].thesisDescription?.startsWith(
        "Built a semantic segmentation system for drill cuttings on shale shaker CCTV footage"
      )
    )
    assert.equal(d.education[0].thesisDescription?.split("\n").length, 1)

    // Skill Groups (9 groups, NOT dumped into flat skills[])
    assert.equal(d.skills.length, 0)
    assert.equal(d.skillGroups.length, 9)
    assert.equal(d.skillGroups[0].title, "Programming Languages")
    assert.deepEqual(d.skillGroups[0].items, [
      "Python",
      "TypeScript",
      "JavaScript",
      "SQL",
      "C++",
      "Go",
    ])
    assert.equal(d.skillGroups[1].title, "Computer Vision")
    assert.deepEqual(d.skillGroups[1].items, [
      "Object Detection",
      "Instance & Semantic Segmentation",
      "Image Classification",
      "Data Annotation",
      "Dataset Curation",
      "YOLOv8",
      "Mask R-CNN",
      "Re-DETR",
      "RetinaNet",
      "MobileViT-UNet",
      "BiSeNet v2",
      "Detectron2",
      "OpenCV",
    ])
    assert.equal(d.skillGroups[2].title, "OCR & Document AI")
    assert.deepEqual(d.skillGroups[2].items, [
      "RapidOCR (PP-OCRv6)",
      "PaddleOCR",
      "Tesseract",
      "document detection & perspective correction",
      "structured field extraction",
    ])
    assert.equal(d.skillGroups[3].title, "LLM & RAG")
    assert.equal(d.skillGroups[4].title, "ML Frameworks & Libraries")
    assert.equal(d.skillGroups[5].title, "Model Optimization & Deployment")
    assert.equal(d.skillGroups[6].title, "Backend & Web")
    assert.equal(d.skillGroups[7].title, "Databases")
    assert.equal(d.skillGroups[8].title, "Tools & QA")
    assert.deepEqual(d.skillGroups[8].items, [
      "Git",
      "Linux",
      "CVAT",
      "LabelImg",
      "Roboflow",
      "Hugging Face",
      "PyQt5",
      "Vitest",
      "Playwright",
    ])

    // Awards (7 items with exact months & years)
    assert.equal(d.awards.length, 7)
    const expectedAwards = [
      {
        title: "Overall Champion Kontes Robot Terbang Indonesia 2025",
        organizer: "Puspresnas, Universitas Andalas, Gamaforce UGM",
        month: "10",
        year: "2025",
      },
      {
        title: "2nd Place Hackathon elevAIte Indonesia 2025",
        organizer: "Komdigi, Microsoft, elevAIte Hub UGM",
        month: "06",
        year: "2025",
      },
      {
        title: "Finalist ProtoTech Contest 2.0",
        organizer: "Sandbox IEEE ITB",
        month: "04",
        year: "2025",
      },
      {
        title:
          "1st Place, Kontes Robot Terbang Indonesia 2024 (Technology Development Division)",
        organizer: "Pusat Prestasi Nasional, Gamaforce UGM",
        month: "12",
        year: "2024",
      },
      {
        title: "2nd Place, Samsung Innovation Campus Batch 5",
        organizer: "Samsung Electronics Indonesia",
        month: "09",
        year: "2024",
      },
      {
        title: "People's Choice Award, Samsung Innovation Campus Batch 5",
        organizer: "Samsung Electronics Indonesia",
        month: "09",
        year: "2024",
      },
      {
        title: "Global Top 100 GDSC Solution Challenge 2024 (International)",
        organizer: "Google for Developers",
        month: "08",
        year: "2024",
      },
    ]
    for (let i = 0; i < expectedAwards.length; i++) {
      assert.equal(d.awards[i].title, expectedAwards[i].title)
      assert.equal(d.awards[i].organizer, expectedAwards[i].organizer)
      assert.equal(d.awards[i].month, expectedAwards[i].month)
      assert.equal(d.awards[i].year, expectedAwards[i].year)
    }

    // Certifications (3 items)
    assert.deepEqual(d.certifications, [
      "Course for Azure AI Fundamentals AI-900 (Microsoft)",
      "Machine Learning untuk Pemula (Dicoding Indonesia)",
      "Dasar Visualisasi Data (Dicoding Indonesia)",
    ])

    // Languages (2 items — English NOT split on "|")
    assert.deepEqual(d.languages, [
      "Indonesian (Native)",
      "English | B2 Upper Intermediate (EF SET) | TEVocS: 60",
    ])
  })
})

// ===========================================================================
// 3. Ground Truth Fixture B: Aldy Ardiansyah Raw OCR Text
//    (tracked "F ULLSTACK", U+FFFD, missing bullets, detached float-right dates!)
// ===========================================================================

describe("Ground Truth: Aldy Ardiansyah Raw OCR Text", () => {
  const aldyRawOcr = `
Aldy Ardiansyah
F ULLSTACK MACHINE LEARNING ENGINEER | AI PRODUCT SPECIALIST
Bandung, Jawa Barat, Indonesia | P: +6282130139816 | aldyardnsyh17@gmail.com
linkedin.com/in/aldyardiansyah17 | aldyardnsyh.my.id

SUMMARY
AI Product Specialist with a Full-Stack Machine Learning Engineering background and hands-on experience taking Computer Vision,
OCR, and RAG systems from research to production. Experienced across model training, optimization (ONNX, quantization),
backend APIs, and full-stack product delivery, with 7 competition awards (1 international, 6 national).

PROFESSIONAL EXPERIENCE
Machine Learning Engineer Internship South Korea (Remote)
Advisor Lauren Co., Ltd. Sep 2025 - Jan 2026
Built an automated 3D shoe reconstruction pipeline integrating SAM segmentation, multi-view pose
alignment, and 3DGS texture reconstruction for e-commerce visualization.
Engineered an automated visual inspection workflow to evaluate geometric and texture quality
across multi-view footwear renders.
Researched, validated, and integrated 3D reconstruction workflows for reproducible production
execution end-to-end.

Full Stack Machine Learning Engineer Yogyakarta, Indonesia (Contract)
PT Parama Data Unit Jan 2025 - Jul 2025
Architected and deployed real-time shale shaker drill cuttings segmentation services using
MobileViT-UNet, BiSeNet v2, ONNX Runtime, and FastAPI.
Developed live WebSocket monitoring dashboards and SQLite telemetry pipelines packaged in Docker
for field rig deployment.
Reduced model inference latency via FP32/INT8 optimization while preserving segmentation accuracy
on noisy industrial CCTV streams.

Machine Learning Engineer Internship Yogyakarta, Indonesia (On-site)
PT Parama Data Unit Sep 2024 - Jan 2025
Curated and annotated industrial CCTV drill cuttings datasets in CVAT for semantic segmentation
training and validation.
Trained and benchmarked lightweight segmentation architectures including MobileViT-UNet and
BiSeNet v2 across varying lighting conditions.
Built reproducible PyTorch training and evaluation scripts to track mIoU and FPS metrics across
experiment iterations.

SELECTED PROJECTS
Shale Shaker Cutting Monitoring | MobileViT-UNet, BiSeNet v2, ONNX Runtime, FastAPI, WebSocket, SQLite, Docker | Portfolio Link
Built a real-time CCTV drill cuttings segmentation and volumetric telemetry platform running on
ONNX Runtime and FastAPI WebSockets.
Implemented a perspective\uFFFDcorrected calibration pipeline and containerized deployment with
SQLite persistence for field operations.
Intelligent Document Assistant (RAG) | FastAPI, ChromaDB, SQLite, Next.js, RAGAS, GitHub Actions | Portfolio Link
Developed an end-to-end citation-grounded RAG assistant with ChromaDB retrieval and FastAPI
streaming endpoints.
Automated faithfulness and answer-relevancy evaluation using RAGAS inside GitHub Actions CI.
1/2
Smart Document Scanner & OCR Service | RapidOCR (PP-OCRv6), ONNX Runtime, Docker, C++17 | Portfolio Link
Built a high-throughput document corner detection, perspective correction, and RapidOCR service
in C++17 and ONNX Runtime.
Packaged inference workloads into minimal Docker containers for deterministic structured field
extraction.
ShelfOps Retail Operations Platform | Next.js, Go, gRPC, PostgreSQL 16 (pgvector), Caddy, Docker | Portfolio Link
Engineered a retail inventory and shelf analytics platform backed by Go gRPC microservices and
PostgreSQL 16 with pgvector.
Deployed Next.js web dashboards behind Caddy reverse proxy and Docker Compose.
DataLoom Data Operator Workspace | Data Pipelines, Data Quality Gates, Quarantine Reconciliation | Portfolio Link
Designed an operator workspace for monitoring data pipelines with automated schema and quality
gates.
Built quarantine reconciliation queues enabling operators to inspect and replay failed records.
Visit Bantaragung Tourism Platform | Next.js 16, React 19, BM25 Retrieval, Reranking, Git-based CMS | Portfolio Link
Built a tourism discovery web application with Next.js 16, React 19, and a Git-based CMS.
Implemented hybrid BM25 retrieval and reranking for fast destination search without external
vector infrastructure.

EDUCATION
UNIVERSITAS GADJAH MADA Aug 2022 - Oct 2026
D4 - Software Engineering Technology (GPA: 3.80)
Thesis: Drill Cuttings Detection System Based on Semantic Segmentation Using MobileViT-UNet and BiSeNet v2
Models at PT Parama Data Unit
Built a semantic segmentation system for drill cuttings on shale shaker CCTV footage using
MobileViT-UNet and BiSeNet v2 with real-time ONNX inference.

SKILLS
Programming Languages: Python, TypeScript, JavaScript, SQL, C++, Go
Computer Vision: Object Detection, Instance & Semantic Segmentation, Image Classification, Data Annotation,
Dataset Curation, YOLOv8, Mask R-CNN, Re-DETR, RetinaNet, MobileViT-UNet, BiSeNet v2, Detectron2, OpenCV
OCR & Document AI: RapidOCR (PP-OCRv6), PaddleOCR, Tesseract, document detection & perspective correction, structured field extraction
LLM & RAG: ChromaDB, BM25, Groq, Ollama, RAGAS evaluation, citation grounding, embeddings, reranking, guardrails
ML Frameworks & Libraries: PyTorch, TensorFlow, Keras, Scikit-learn, NumPy, Pandas, Matplotlib
Model Optimization & Deployment: ONNX / ONNX Runtime, TensorFlow Lite, FP32 & INT8 quantization, structured pruning, Docker, MLOps
Backend & Web: FastAPI, Flask, Next.js, React, Node.js, Go, gRPC, WebSockets / Socket.IO, REST APIs, Electron
Databases: PostgreSQL, MySQL, MongoDB, SQLite, pgvector
Tools & QA: Git, Linux, CVAT, LabelImg, Roboflow, Hugging Face, PyQt5, Vitest, Playwright
Oct 2025
Jun 2025
Apr 2025
Dec 2024
Sep 2024
Sep 2024
Aug 2024
AWARDS & CERTIFICATIONS
Overall Champion Kontes Robot Terbang Indonesia 2025 | Puspresnas, Universitas Andalas, Gamaforce UGM
2nd Place Hackathon elevAIte Indonesia 2025 | Komdigi, Microsoft, elevAIte Hub UGM
Finalist ProtoTech Contest 2.0 | Sandbox IEEE ITB
1st Place, Kontes Robot Terbang Indonesia 2024 (Technology Development Division) | Pusat Prestasi Nasional, Gamaforce UGM
2nd Place, Samsung Innovation Campus Batch 5 | Samsung Electronics Indonesia
People's Choice Award, Samsung Innovation Campus Batch 5 | Samsung Electronics Indonesia
Global Top 100 GDSC Solution Challenge 2024 (International) | Google for Developers
Course for Azure AI Fundamentals AI-900 (Microsoft) | Machine Learning untuk Pemula (Dicoding Indonesia) | Dasar Visualisasi Data (Dicoding Indonesia)

LANGUAGES
Indonesian (Native)
English | B2 Upper Intermediate (EF SET) | TEVocS: 60
2/2
`

  it("recovers ALL sections, detached award dates, missing bullets, and OCR artifacts", () => {
    const res = parser.parseResumeDocument(aldyRawOcr)
    const d = res.data

    assert.equal(res.detectedLang, "en")
    assert.equal(d.personalInfo.fullName, "Aldy Ardiansyah")
    assert.equal(
      d.personalInfo.headline,
      "FULLSTACK MACHINE LEARNING ENGINEER | AI PRODUCT SPECIALIST"
    )
    assert.equal(d.personalInfo.location, "Bandung, Jawa Barat, Indonesia")
    assert.equal(d.personalInfo.phone, "+6282130139816")
    assert.equal(d.personalInfo.email, "aldyardnsyh17@gmail.com")
    assert.equal(d.personalInfo.linkedin, "linkedin.com/in/aldyardiansyah17")
    assert.equal(d.personalInfo.portfolio, "aldyardnsyh.my.id")

    // Summary
    assert.ok(d.summary.includes("7 competition awards (1 international, 6 national)."))

    // 3 Experiences with exact metadata and 3 cleanly joined bullets each
    assert.equal(d.experiences.length, 3)
    assert.equal(d.experiences[0].position, "Machine Learning Engineer Internship")
    assert.equal(d.experiences[0].company, "Advisor Lauren Co., Ltd.")
    assert.equal(d.experiences[0].location, "South Korea (Remote)")
    assert.equal(d.experiences[0].startDate, "2025-09")
    assert.equal(d.experiences[0].endDate, "2026-01")
    assert.equal(d.experiences[0].description.split("\n").length, 3)

    assert.equal(d.experiences[1].position, "Full Stack Machine Learning Engineer")
    assert.equal(d.experiences[1].company, "PT Parama Data Unit")
    assert.equal(d.experiences[1].location, "Yogyakarta, Indonesia (Contract)")
    assert.equal(d.experiences[1].startDate, "2025-01")
    assert.equal(d.experiences[1].endDate, "2025-07")
    assert.equal(d.experiences[1].description.split("\n").length, 3)

    assert.equal(d.experiences[2].position, "Machine Learning Engineer Internship")
    assert.equal(d.experiences[2].company, "PT Parama Data Unit")
    assert.equal(d.experiences[2].location, "Yogyakarta, Indonesia (On-site)")
    assert.equal(d.experiences[2].startDate, "2024-09")
    assert.equal(d.experiences[2].endDate, "2025-01")
    assert.equal(d.experiences[2].description.split("\n").length, 3)

    // 6 Projects with repaired perspective-corrected and NO fake Portfolio Link URL
    assert.equal(d.projects.length, 6)
    assert.equal(d.projects[0].name, "Shale Shaker Cutting Monitoring")
    assert.equal(d.projects[0].url, "")
    assert.equal(d.projects[0].description.split("\n").length, 2)
    assert.ok(d.projects[0].description.includes("perspective-corrected"))
    for (const p of d.projects) {
      assert.equal(p.description.split("\n").length, 2, `Project ${p.name} should have 2 bullets`)
      assert.notEqual(p.url, "Portfolio Link")
    }

    // Education + Thesis
    assert.equal(d.education.length, 1)
    assert.equal(d.education[0].institution, "UNIVERSITAS GADJAH MADA")
    assert.equal(d.education[0].degree, "D4")
    assert.equal(d.education[0].field, "Software Engineering Technology")
    assert.equal(d.education[0].startDate, "2022-08")
    assert.equal(d.education[0].endDate, "2026-10")
    assert.equal(d.education[0].gpa, "3.80")
    assert.equal(
      d.education[0].thesisTitle,
      "Drill Cuttings Detection System Based on Semantic Segmentation Using MobileViT-UNet and BiSeNet v2 Models at PT Parama Data Unit"
    )
    assert.equal(d.education[0].thesisDescription?.split("\n").length, 1)

    // 9 Skill Groups (detached dates MUST NOT pollute Tools & QA!)
    assert.equal(d.skillGroups.length, 9)
    assert.equal(d.skillGroups[1].title, "Computer Vision")
    assert.equal(d.skillGroups[1].items.length, 13)
    assert.equal(d.skillGroups[8].title, "Tools & QA")
    assert.deepEqual(d.skillGroups[8].items, [
      "Git",
      "Linux",
      "CVAT",
      "LabelImg",
      "Roboflow",
      "Hugging Face",
      "PyQt5",
      "Vitest",
      "Playwright",
    ])

    // 7 Awards WITH re-attached detached float-right dates!
    assert.equal(d.awards.length, 7)
    assert.deepEqual(
      d.awards.map((a) => `${a.year}-${a.month}`),
      ["2025-10", "2025-06", "2025-04", "2024-12", "2024-09", "2024-09", "2024-08"]
    )
    assert.equal(d.awards[0].title, "Overall Champion Kontes Robot Terbang Indonesia 2025")
    assert.equal(d.awards[0].organizer, "Puspresnas, Universitas Andalas, Gamaforce UGM")
    assert.equal(d.awards[6].title, "Global Top 100 GDSC Solution Challenge 2024 (International)")
    assert.equal(d.awards[6].organizer, "Google for Developers")

    // 3 Certifications
    assert.deepEqual(d.certifications, [
      "Course for Azure AI Fundamentals AI-900 (Microsoft)",
      "Machine Learning untuk Pemula (Dicoding Indonesia)",
      "Dasar Visualisasi Data (Dicoding Indonesia)",
    ])

    // 2 Languages (intact!)
    assert.deepEqual(d.languages, [
      "Indonesian (Native)",
      "English | B2 Upper Intermediate (EF SET) | TEVocS: 60",
    ])
  })
})

// ===========================================================================
// 4. Indonesian LolosCV Export Fixture
// ===========================================================================

describe("Indonesian LolosCV Export Fixture", () => {
  const idDoc: ExtractedDocument = {
    pageCount: 1,
    method: "pdf-text",
    durationMs: 28,
    rawText: "",
    lines: [
      makeLine("Rina Kusuma Putri", { fontSize: 22, isBold: true }),
      makeLine("B ACKEND SOFTWARE ENGINEER | CLOUD INFRASTRUCTURE", {
        fontSize: 11,
        isBold: true,
      }),
      makeLine("Jakarta Selatan, Indonesia | P: +6281298765432 | rina.putri@email.id"),
      makeLine("linkedin.com/in/rinakusuma | rinakusuma.dev"),

      makeLine("RINGKASAN", { isBold: true }),
      makeLine(
        "Insinyur perangkat lunak backend berpengalaman 3 tahun dalam merancang sistem terdistribusi,",
      ),
      makeLine(
        "API berkinerja tinggi, dan optimasi basis data untuk layanan finansial di Indonesia."
      ),

      makeLine("PENGALAMAN PROFESIONAL", { isBold: true }),
      makeLine("Backend Engineer", {
        rightText: "Jakarta, Indonesia (Hybrid)",
        isBold: true,
      }),
      makeLine("PT Nusantara Teknologi Digital", {
        rightText: "Okt 2024 - Sekarang",
        isItalic: true,
      }),
      makeLine(
        "• Merancang layanan pembayaran berbasis Go dan gRPC yang memproses 120 ribu transaksi per hari."
      ),
      makeLine(
        "• Mengoptimalkan query PostgreSQL sehingga waktu respons p95 turun sebesar 48%."
      ),

      makeLine("PROYEK PILIHAN", { isBold: true }),
      makeLine("Sistem Monitoring Tagihan | Go, PostgreSQL, Redis, Docker | Link Portofolio", {
        isBold: true,
        links: [
          {
            text: "Link Portofolio",
            url: "https://github.com/rinakusuma/billing-monitor",
          },
        ],
      }),
      makeLine(
        "• Membangun dashboard pelacakan tagihan real-time dengan peringatan otomatis melalui webhook."
      ),

      makeLine("PENDIDIKAN", { isBold: true }),
      makeLine("INSTITUT TEKNOLOGI BANDUNG", {
        rightText: "Agu 2020 - Jul 2024",
        isBold: true,
      }),
      makeLine("S1 - Teknik Informatika (IPK: 3.75)", { isItalic: true }),
      makeLine("Skripsi: Optimasi Penjadwalan Microservices Berbasis Reinforcement Learning"),
      makeLine(
        "• Mengembangkan prototipe scheduler pada Kubernetes yang menurunkan konsumsi CPU sebesar 22%."
      ),

      makeLine("KEAHLIAN", { isBold: true }),
      makeLine("Bahasa Pemrograman: Go, TypeScript, Python, SQL"),
      makeLine("Infrastruktur: Docker, Kubernetes, PostgreSQL, Redis"),

      makeLine("PENGHARGAAN & SERTIFIKASI", { isBold: true }),
      makeLine("• Juara 1 Kompetisi Inovasi Digital Nasional | Kemkominfo", {
        rightText: "Okt 2024",
      }),
      makeLine("• Finalis GEMASTIK XVI Bidang Pengembangan Perangkat Lunak | Puspresnas", {
        rightText: "Agu 2023",
      }),
      makeLine(
        "AWS Certified Cloud Practitioner (AWS) | Belajar Membuat Aplikasi Back-End (Dicoding Indonesia)"
      ),

      makeLine("BAHASA", { isBold: true }),
      makeLine("• Bahasa Indonesia (Penutur Asli)"),
      makeLine("• Bahasa Inggris | TOEFL ITP: 580"),
    ],
  }

  it("detects Indonesian language and normalizes all Indonesian dates, IPK, and links", () => {
    const res = parser.parseResumeDocument(idDoc)
    const d = res.data

    assert.equal(res.detectedLang, "id")
    assert.equal(d.personalInfo.fullName, "Rina Kusuma Putri")
    assert.equal(
      d.personalInfo.headline,
      "BACKEND SOFTWARE ENGINEER | CLOUD INFRASTRUCTURE"
    )
    assert.equal(d.personalInfo.phone, "+6281298765432")
    assert.equal(d.personalInfo.email, "rina.putri@email.id")

    assert.equal(d.experiences.length, 1)
    assert.equal(d.experiences[0].startDate, "2024-10")
    assert.equal(d.experiences[0].endDate, "")
    assert.equal(d.experiences[0].current, true)
    assert.equal(d.experiences[0].location, "Jakarta, Indonesia (Hybrid)")

    assert.equal(d.projects.length, 1)
    assert.equal(d.projects[0].name, "Sistem Monitoring Tagihan")
    assert.equal(d.projects[0].url, "https://github.com/rinakusuma/billing-monitor")
    assert.deepEqual(d.projects[0].technologies, ["Go", "PostgreSQL", "Redis", "Docker"])

    assert.equal(d.education.length, 1)
    assert.equal(d.education[0].institution, "INSTITUT TEKNOLOGI BANDUNG")
    assert.equal(d.education[0].degree, "S1")
    assert.equal(d.education[0].field, "Teknik Informatika")
    assert.equal(d.education[0].startDate, "2020-08")
    assert.equal(d.education[0].endDate, "2024-07")
    assert.equal(d.education[0].gpa, "3.75")
    assert.equal(
      d.education[0].thesisTitle,
      "Optimasi Penjadwalan Microservices Berbasis Reinforcement Learning"
    )
    assert.ok(d.education[0].thesisDescription?.includes("Kubernetes"))

    assert.equal(d.skillGroups.length, 2)
    assert.equal(d.awards.length, 2)
    assert.equal(d.awards[0].month, "10")
    assert.equal(d.awards[0].year, "2024")
    assert.equal(d.awards[1].month, "08")
    assert.equal(d.awards[1].year, "2023")

    assert.deepEqual(d.certifications, [
      "AWS Certified Cloud Practitioner (AWS)",
      "Belajar Membuat Aplikasi Back-End (Dicoding Indonesia)",
    ])
    assert.deepEqual(d.languages, [
      "Bahasa Indonesia (Penutur Asli)",
      "Bahasa Inggris | TOEFL ITP: 580",
    ])
  })
})

// ===========================================================================
// 5. Messy External CV Fixture
// ===========================================================================

describe("Messy External CV Fixture", () => {
  const externalCv = `
BUDI SANTOSO
Fullstack Web Developer
Surabaya, Indonesia • Tel: 0813-5555-9999 • budi.santoso@mail.com • github.com/budisantoso

ABOUT ME
Pragmatic web developer focused on TypeScript, React, and scalable Node.js APIs.

WORK HISTORY
Senior Frontend Developer | PT Maju Bersama
01/2023 - Present
- Led migration of legacy dashboard to Next.js App Router, improving LCP by 42%.
- Mentored 4 junior developers through weekly code reviews.

Junior Web Developer at Studio Kreatif Digital
2020 - 2022
- Built responsive company profile and e-commerce storefronts with React and Tailwind CSS.

ACADEMIC BACKGROUND
Universitas Airlangga    2016 - 2020
Bachelor of Computer Science in Informatics, GPA 3.62/4.00

TECHNICAL STACK
TypeScript, JavaScript, React, Next.js, Node.js, PostgreSQL, Docker, Git

HONORS
Best Capstone Project Award — Faculty of Science (2020)

LANGUAGES
Indonesian (Native), English (Professional Working Proficiency)
`

  it("parses non-standard headings, mixed dates, and flat skills cleanly with zero crashes", () => {
    const res = parser.parseResumeDocument(externalCv)
    const d = res.data

    assert.equal(d.personalInfo.fullName, "BUDI SANTOSO")
    assert.equal(d.personalInfo.headline, "Fullstack Web Developer")
    assert.equal(d.personalInfo.location, "Surabaya, Indonesia")
    assert.equal(d.personalInfo.phone, "0813-5555-9999")
    assert.equal(d.personalInfo.email, "budi.santoso@mail.com")
    assert.equal(d.personalInfo.portfolio, "github.com/budisantoso")

    assert.ok(d.summary.includes("Pragmatic web developer"))

    assert.equal(d.experiences.length, 2)
    assert.equal(d.experiences[0].position, "Senior Frontend Developer")
    assert.equal(d.experiences[0].company, "PT Maju Bersama")
    assert.equal(d.experiences[0].startDate, "2023-01")
    assert.equal(d.experiences[0].endDate, "")
    assert.equal(d.experiences[0].current, true)
    assert.equal(d.experiences[0].description.split("\n").length, 2)

    assert.equal(d.experiences[1].position, "Junior Web Developer")
    assert.equal(d.experiences[1].company, "Studio Kreatif Digital")
    assert.equal(d.experiences[1].startDate, "2020")
    assert.equal(d.experiences[1].endDate, "2022")
    assert.equal(d.experiences[1].current, false)

    assert.equal(d.education.length, 1)
    assert.equal(d.education[0].institution, "Universitas Airlangga")
    assert.equal(d.education[0].startDate, "2016")
    assert.equal(d.education[0].endDate, "2020")
    assert.equal(d.education[0].gpa, "3.62/4.00")

    // Flat comma skills grouped into a clean default ResumeSkillGroup
    assert.equal(d.skillGroups.length, 1)
    assert.equal(d.skillGroups[0].items.length, 8)
    assert.ok(d.skillGroups[0].items.includes("TypeScript"))
    assert.ok(d.skillGroups[0].items.includes("PostgreSQL"))

    assert.equal(d.awards.length, 1)
    assert.equal(d.awards[0].title, "Best Capstone Project Award")
    assert.equal(d.awards[0].organizer, "Faculty of Science")
    assert.equal(d.awards[0].year, "2020")

    assert.deepEqual(d.languages, [
      "Indonesian (Native)",
      "English (Professional Working Proficiency)",
    ])
  })
})

// ===========================================================================
// 6. Additional Edge Cases: Stacked OCR Headers, Post-Heading Detached Dates,
//    Organizations, Research, and High School Education Level
// ===========================================================================

describe("Additional CV Parser Edge Cases", () => {
  it("handles stacked 4-line OCR experience headers, post-heading detached award dates, organizations, research, and SMA level", () => {
    const edgeCv = `
Dian Pratama
AI Researcher & Software Engineer
Bandung, Indonesia | +62 811-2233-4455 | dian@lab.ac.id

EXPERIENCE
Machine Learning Engineer Internship
Advisor Lauren Co., Ltd.
South Korea (Remote)
Sep 2025 - Jan 2026
Built an automated 3D reconstruction pipeline for footwear scans.

ORGANIZATIONS
Head of AI Division
Gamaforce UGM
Yogyakarta, Indonesia
Jan 2024 - Dec 2024
• Led 14 engineers developing autonomous UAV vision modules.

RESEARCH
Real-Time Drill Cuttings Segmentation | Under Review
Computer Vision Lab, UGM
Yogyakarta, Indonesia
Mar 2025 - Present
• Evaluated MobileViT-UNet against BiSeNet v2 across 12,000 industrial frames.

EDUCATION
UNIVERSITAS GADJAH MADA
Aug 2022 - Oct 2026
D4 - Software Engineering Technology (GPA: 3.80)

SMA Negeri 3 Bandung
Jul 2019 - Jun 2022
Science

AWARDS & CERTIFICATIONS
Oct 2025
Jun 2025
Overall Champion Kontes Robot Terbang Indonesia 2025 | Puspresnas
2nd Place Hackathon elevAIte Indonesia 2025 | Komdigi, Microsoft
`

    const res = parser.parseResumeDocument(edgeCv)
    const d = res.data

    assert.equal(d.experiences.length, 1)
    assert.equal(d.experiences[0].position, "Machine Learning Engineer Internship")
    assert.equal(d.experiences[0].company, "Advisor Lauren Co., Ltd.")
    assert.equal(d.experiences[0].location, "South Korea (Remote)")
    assert.equal(d.experiences[0].startDate, "2025-09")
    assert.equal(d.experiences[0].endDate, "2026-01")

    assert.equal(d.organizations.length, 1)
    assert.equal(d.organizations[0].position, "Head of AI Division")
    assert.equal(d.organizations[0].organization, "Gamaforce UGM")
    assert.equal(d.organizations[0].location, "Yogyakarta, Indonesia")
    assert.equal(d.organizations[0].startDate, "2024-01")
    assert.equal(d.organizations[0].endDate, "2024-12")

    assert.equal(d.research.length, 1)
    assert.equal(d.research[0].title, "Real-Time Drill Cuttings Segmentation")
    assert.equal(d.research[0].status, "Under Review")
    assert.equal(d.research[0].organization, "Computer Vision Lab, UGM")
    assert.equal(d.research[0].startDate, "2025-03")
    assert.equal(d.research[0].current, true)

    assert.equal(d.education.length, 2)
    assert.equal(d.education[0].level, "univ")
    assert.equal(d.education[1].institution, "SMA Negeri 3 Bandung")
    assert.equal(d.education[1].level, "school")
    assert.equal(d.education[1].field, "Science")
    assert.equal(d.education[1].startDate, "2019-07")
    assert.equal(d.education[1].endDate, "2022-06")

    assert.equal(d.awards.length, 2)
    assert.equal(d.awards[0].month, "10")
    assert.equal(d.awards[0].year, "2025")
    assert.equal(d.awards[1].month, "06")
    assert.equal(d.awards[1].year, "2025")
  })

  it("does not leak duplicate multi-span LinkedIn PDF annotations into portfolio", () => {
    const res = parser.parseResumeDocument({
      lines: [
        {
          page: 1,
          y: 40,
          leftText: "Aldy Ardiansyah",
          rightText: "",
          text: "Aldy Ardiansyah",
          fontSize: 18,
          isBold: true,
          isItalic: false,
          isBullet: false,
          links: [],
          xStart: 50,
        },
        {
          page: 1,
          y: 65,
          leftText: "linkedin.com/in/aldyardiansyah17 | aldyardnsyh.my.id",
          rightText: "",
          text: "linkedin.com/in/aldyardiansyah17 | aldyardnsyh.my.id",
          fontSize: 9,
          isBold: false,
          isItalic: false,
          isBullet: false,
          links: [
            { text: "linkedin.com/in/", url: "https://linkedin.com/in/aldyardiansyah17" },
            { text: "aldyardiansyah17", url: "https://linkedin.com/in/aldyardiansyah17" },
            { text: "aldyardnsyh.my.id", url: "https://aldyardnsyh.my.id" },
          ],
          xStart: 50,
        },
      ],
      rawText: "Aldy Ardiansyah\nlinkedin.com/in/aldyardiansyah17 | aldyardnsyh.my.id",
    })
    assert.equal(res.data.personalInfo.linkedin, "linkedin.com/in/aldyardiansyah17")
    assert.equal(res.data.personalInfo.portfolio, "aldyardnsyh.my.id")
  })
})
