"use client"

import type { ExtractedDocument, ExtractedLine, SpatialSpan } from "./cv-parser"
import { hasLeadingBullet, repairPdfArtifacts } from "./cv-normalizer"
import { repairFragmentedWords } from "./text-repair"

export type { ExtractedDocument, ExtractedLine, SpatialSpan }

export interface ExtractionProgress {
  phase: string
  percent: number
  detail?: string
}

export type ExtractionProgressCallback = (progress: ExtractionProgress) => void

const MAX_FILE_BYTES = 15 * 1024 * 1024 // 15 MB
const MAX_PDF_PAGES = 12
const SCANNED_MIN_TOTAL_CHARS = 80
const SCANNED_MIN_CHARS_PER_PAGE = 60

const PRINT_CHROME_EDGE_RE =
  /^(?:\d+\s*\/\s*\d+|https?:\/\/(?:www\.)?loloscv[\w.-]*\/\S*|\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?:\s*[AP]M)?|about:blank|loloscv\s*[-—].*)$/i

// ---------------------------------------------------------------------------
// Singleton PDF.js Engine (zero re-init overhead across uploads)
// ---------------------------------------------------------------------------

type PdfJsModule = typeof import("pdfjs-dist")

let pdfJsPromise: Promise<PdfJsModule> | null = null

export function preloadPdfEngine(): Promise<PdfJsModule> | null {
  if (typeof window === "undefined") return null
  if (!pdfJsPromise) {
    pdfJsPromise = import("pdfjs-dist")
      .then((mod) => {
        mod.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"
        return mod
      })
      .catch((err) => {
        pdfJsPromise = null
        throw err
      })
  }
  return pdfJsPromise
}

async function getPdfJs(): Promise<PdfJsModule> {
  const p = preloadPdfEngine()
  if (!p) throw new Error("Ekstraksi PDF hanya tersedia di browser.")
  return p
}

// ---------------------------------------------------------------------------
// Spatial Line Reconstruction & Raw Text Formatting
// ---------------------------------------------------------------------------

interface InternalSpan extends SpatialSpan {
  yTop: number
}

interface LinkBox {
  url: string
  x1: number
  y1: number
  x2: number
  y2: number
}

function matchLinkForSpan(
  tx: number,
  ty: number,
  width: number,
  fontSize: number,
  linkBoxes: LinkBox[]
): string | undefined {
  if (linkBoxes.length === 0) return undefined
  const ix1 = tx
  const ix2 = tx + Math.max(width, fontSize * 0.5)
  const iy1 = ty - fontSize * 0.25
  const iy2 = ty + fontSize * 0.95
  const itemW = Math.max(1, ix2 - ix1)

  for (const box of linkBoxes) {
    const pad = 2.5
    const ox = Math.min(ix2, box.x2 + pad) - Math.max(ix1, box.x1 - pad)
    if (ox <= 0) continue
    const oy = Math.min(iy2, box.y2 + pad) - Math.max(iy1, box.y1 - pad)
    if (oy <= 0) continue
    const boxW = Math.max(1, box.x2 - box.x1)
    if (ox / Math.min(itemW, boxW) >= 0.35) {
      return box.url
    }
  }
  return undefined
}

function joinSideSpans(spans: InternalSpan[]): {
  text: string
  links: Array<{ text: string; url: string }>
} {
  if (spans.length === 0) return { text: "", links: [] }

  let text = ""
  const links: Array<{ text: string; url: string }> = []
  let activeLink: { text: string; url: string } | null = null

  for (let i = 0; i < spans.length; i++) {
    const cur = spans[i]
    const piece = repairPdfArtifacts(cur.text)
    if (!piece) continue

    let needSpace = false
    if (i > 0 && text.length > 0) {
      const prev = spans[i - 1]
      const gap = cur.x - (prev.x + prev.width)
      const refSize = Math.max(6, Math.min(prev.fontSize, cur.fontSize))
      if (
        !text.endsWith(" ") &&
        !piece.startsWith(" ") &&
        gap > Math.max(1.2, refSize * 0.22)
      ) {
        needSpace = true
      }
    }

    if (needSpace) text += " "
    text += piece

    if (cur.linkUrl) {
      if (activeLink && activeLink.url === cur.linkUrl) {
        activeLink.text = `${activeLink.text}${needSpace ? " " : ""}${piece}`
      } else {
        if (activeLink) links.push(activeLink)
        activeLink = { text: piece.trim(), url: cur.linkUrl }
      }
    } else if (activeLink) {
      links.push(activeLink)
      activeLink = null
    }
  }

  if (activeLink) links.push(activeLink)

  const cleanedLinks = links
    .map((l) => ({ text: l.text.trim(), url: l.url.trim() }))
    .filter((l) => l.url)

  return {
    text: repairFragmentedWords(text.replace(/\s{2,}/g, " ").trim()),
    links: cleanedLinks,
  }
}

function reconstructPageLines(
  spans: InternalSpan[],
  pageNum: number,
  pageWidth: number,
  pageHeight: number
): ExtractedLine[] {
  if (spans.length === 0) return []

  // Sort top-to-bottom, then left-to-right
  const sorted = [...spans].sort((a, b) => a.yTop - b.yTop || a.x - b.x)

  // Cluster spans onto horizontal lines using font-size-aware Y tolerance
  const clusters: Array<{ yAvg: number; fontSize: number; spans: InternalSpan[] }> = []

  for (const sp of sorted) {
    let matchedCluster: (typeof clusters)[number] | null = null
    let bestDiff = Infinity

    // Search only recent clusters since spans are sorted by yTop
    for (let c = clusters.length - 1; c >= Math.max(0, clusters.length - 6); c--) {
      const cl = clusters[c]
      const diff = Math.abs(sp.yTop - cl.yAvg)
      const tol = Math.max(2.5, Math.min(sp.fontSize, cl.fontSize) * 0.35)
      if (diff <= tol && diff < bestDiff) {
        bestDiff = diff
        matchedCluster = cl
      }
    }

    if (matchedCluster) {
      const n = matchedCluster.spans.length
      matchedCluster.spans.push(sp)
      matchedCluster.yAvg = (matchedCluster.yAvg * n + sp.yTop) / (n + 1)
      matchedCluster.fontSize = Math.max(matchedCluster.fontSize, sp.fontSize)
    } else {
      clusters.push({ yAvg: sp.yTop, fontSize: sp.fontSize, spans: [sp] })
    }
  }

  clusters.sort((a, b) => a.yAvg - b.yAvg)

  const rawLines: Array<ExtractedLine & { isRightOnly: boolean }> = []

  for (const cl of clusters) {
    cl.spans.sort((a, b) => a.x - b.x)
    const firstSpan = cl.spans[0]
    const lastSpan = cl.spans[cl.spans.length - 1]

    // Find widest intra-line gap to detect left/right split columns (e.g. Title <-> Date/Location)
    let splitIdx = -1
    let maxGap = 0
    for (let i = 1; i < cl.spans.length; i++) {
      const prev = cl.spans[i - 1]
      const cur = cl.spans[i]
      const gap = cur.x - (prev.x + prev.width)
      if (gap > maxGap) {
        maxGap = gap
        splitIdx = i
      }
    }

    const rightCandidate = splitIdx > 0 ? cl.spans[splitIdx] : null
    const rightEnd = lastSpan.x + lastSpan.width
    const shouldSplit =
      splitIdx > 0 &&
      rightCandidate !== null &&
      ((maxGap > Math.max(cl.fontSize * 3.2, pageWidth * 0.08) &&
        rightCandidate.x > pageWidth * 0.48 &&
        rightEnd > pageWidth * 0.65) ||
        maxGap > pageWidth * 0.14)

    let leftText = ""
    let rightText = ""
    let links: Array<{ text: string; url: string }> = []
    let isRightOnly = false

    if (shouldSplit) {
      const leftRes = joinSideSpans(cl.spans.slice(0, splitIdx))
      const rightRes = joinSideSpans(cl.spans.slice(splitIdx))
      leftText = leftRes.text
      rightText = rightRes.text
      links = [...leftRes.links, ...rightRes.links]
    } else {
      const allRes = joinSideSpans(cl.spans)
      // Detect right-only floating span (e.g. slightly offset right column date/location)
      const isShortRightFloat =
        firstSpan.x > pageWidth * 0.56 &&
        rightEnd > pageWidth * 0.72 &&
        allRes.text.length <= 45
      if (isShortRightFloat) {
        leftText = ""
        rightText = allRes.text
        isRightOnly = true
      } else {
        leftText = allRes.text
        rightText = ""
      }
      links = allRes.links
    }

    const fullText = [leftText, rightText].filter(Boolean).join(" ").trim()
    if (!fullText) continue

    // Filter browser print header/footer chrome at extreme vertical page margins
    if (
      (cl.yAvg < 22 || cl.yAvg > pageHeight - 22) &&
      PRINT_CHROME_EDGE_RE.test(fullText)
    ) {
      continue
    }

    const leftSpans = shouldSplit ? cl.spans.slice(0, splitIdx) : cl.spans
    const boldChars = leftSpans
      .filter((s) => s.isBold)
      .reduce((acc, s) => acc + s.text.trim().length, 0)
    const italicChars = leftSpans
      .filter((s) => s.isItalic)
      .reduce((acc, s) => acc + s.text.trim().length, 0)
    const totalChars = Math.max(
      1,
      leftSpans.reduce((acc, s) => acc + s.text.trim().length, 0)
    )

    rawLines.push({
      page: pageNum,
      y: Math.round(cl.yAvg * 10) / 10,
      leftText,
      rightText,
      text: fullText,
      fontSize: Math.round(cl.fontSize * 10) / 10,
      isBold: boldChars / totalChars >= 0.5,
      isItalic: italicChars / totalChars >= 0.5,
      isBullet: hasLeadingBullet(leftText),
      links,
      xStart: Math.round(firstSpan.x * 10) / 10,
      isRightOnly,
    })
  }

  // Merge slightly offset right-only lines (<= 7pt baseline delta) into adjacent left-only lines
  // (Handles Chromium flex rows where left 10px text and right 9px date differ by 3-5pt)
  const merged: ExtractedLine[] = []
  for (let i = 0; i < rawLines.length; i++) {
    const cur = rawLines[i]
    if (cur.isRightOnly && cur.rightText) {
      const prev = merged.length > 0 ? merged[merged.length - 1] : null
      const next = i + 1 < rawLines.length ? rawLines[i + 1] : null

      const prevDist =
        prev && prev.leftText && !prev.rightText ? Math.abs(cur.y - prev.y) : Infinity
      const nextDist =
        next && !next.isRightOnly && next.leftText && !next.rightText
          ? Math.abs(next.y - cur.y)
          : Infinity

      if (prevDist <= 7 && prevDist <= nextDist && prev) {
        prev.rightText = cur.rightText
        prev.text = `${prev.leftText} ${prev.rightText}`.trim()
        prev.links = [...prev.links, ...cur.links]
        continue
      }
      if (nextDist <= 7 && next) {
        next.rightText = cur.rightText
        next.text = `${next.leftText} ${next.rightText}`.trim()
        next.links = [...next.links, ...cur.links]
        continue
      }
    }

    const { isRightOnly: _drop, ...cleanLine } = cur
    merged.push(cleanLine)
  }

  return merged
}

function buildLayoutRawText(lines: ExtractedLine[]): string {
  return lines
    .map((line) => {
      const base = line.rightText
        ? `${line.leftText}    ${line.rightText}`.trim()
        : line.leftText || line.text
      const extraLinks = line.links
        .filter((l) => {
          const u = l.url.trim()
          if (!u || /^mailto:|^tel:/i.test(u)) return false
          // Skip if the URL is already visibly printed in the line text
          const cleanDisplay = u.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/\/+$/, "")
          return !base.toLowerCase().includes(cleanDisplay.toLowerCase())
        })
        .map((l) => `[link: ${l.url}]`)
      return extraLinks.length > 0 ? `${base} ${extraLinks.join(" ")}` : base
    })
    .join("\n")
}

// ---------------------------------------------------------------------------
// Canvas Preprocessing & Tesseract v7 OCR Output Conversion
// ---------------------------------------------------------------------------

function preprocessCanvasForOcr(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx || canvas.width === 0 || canvas.height === 0) return

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = img.data

  // Pass 1: convert to luminance grayscale & compute dynamic range
  let minL = 255
  let maxL = 0
  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8
    data[i] = lum
    if (lum < minL) minL = lum
    if (lum > maxL) maxL = lum
  }

  // Pass 2: gentle contrast stretch to sharpen gray/anti-aliased text on light backgrounds
  const range = Math.max(1, maxL - minL)
  const stretch = range < 230 && range > 20
  for (let i = 0; i < data.length; i += 4) {
    let v = data[i]
    if (stretch) {
      v = Math.max(0, Math.min(255, Math.round(((v - minL) * 255) / range)))
    }
    // Slight S-curve boost for cleaner text edges without destroying thin strokes
    if (v > 215) v = 255
    else if (v < 70) v = Math.max(0, v - 15)
    data[i] = v
    data[i + 1] = v
    data[i + 2] = v
  }

  ctx.putImageData(img, 0, 0)
}

interface TesseractWordLike {
  text?: string
  bbox?: { x0: number; y0: number; x1: number; y1: number }
}

interface TesseractLineLike {
  text?: string
  words?: TesseractWordLike[]
  bbox?: { x0: number; y0: number; x1: number; y1: number }
}

interface TesseractParagraphLike {
  lines?: TesseractLineLike[]
}

interface TesseractBlockLike {
  paragraphs?: TesseractParagraphLike[]
}

function ocrPageToExtractedLines(
  data: { text?: string; blocks?: TesseractBlockLike[] | null },
  pageNum: number,
  canvasWidth: number,
  canvasHeight: number
): ExtractedLine[] {
  const spans: InternalSpan[] = []

  if (Array.isArray(data.blocks) && data.blocks.length > 0) {
    for (const block of data.blocks) {
      for (const para of block.paragraphs ?? []) {
        for (const line of para.lines ?? []) {
          const words = line.words ?? []
          if (words.length > 0) {
            for (const w of words) {
              const txt = (w.text ?? "").trim()
              if (!txt || !w.bbox) continue
              const height = Math.max(8, w.bbox.y1 - w.bbox.y0)
              spans.push({
                text: txt,
                x: w.bbox.x0,
                y: canvasHeight - w.bbox.y1,
                yTop: (w.bbox.y0 + w.bbox.y1) / 2,
                width: Math.max(1, w.bbox.x1 - w.bbox.x0),
                fontSize: height * 0.85,
              })
            }
          } else if (line.text?.trim() && line.bbox) {
            const height = Math.max(8, line.bbox.y1 - line.bbox.y0)
            spans.push({
              text: line.text.trim(),
              x: line.bbox.x0,
              y: canvasHeight - line.bbox.y1,
              yTop: (line.bbox.y0 + line.bbox.y1) / 2,
              width: Math.max(1, line.bbox.x1 - line.bbox.x0),
              fontSize: height * 0.85,
            })
          }
        }
      }
    }
  }

  if (spans.length > 0) {
    return reconstructPageLines(spans, pageNum, canvasWidth, canvasHeight)
  }

  // Fallback to plain OCR text lines when blocks are unavailable
  const fallbackLines: ExtractedLine[] = []
  let y = 0
  for (const raw of String(data.text ?? "").split(/\r?\n/)) {
    const cleaned = repairFragmentedWords(repairPdfArtifacts(raw).trim())
    if (!cleaned) {
      y += 8
      continue
    }
    fallbackLines.push({
      page: pageNum,
      y,
      leftText: cleaned,
      rightText: "",
      text: cleaned,
      fontSize: 10,
      isBold: false,
      isItalic: false,
      isBullet: hasLeadingBullet(cleaned),
      links: [],
      xStart: 12,
    })
    y += 14
  }
  return fallbackLines
}

// ---------------------------------------------------------------------------
// 1. PDF Extractor (Fast Spatial Text + Lazy Tesseract OCR Fallback)
// ---------------------------------------------------------------------------

export async function extractFromPdf(
  file: File,
  onProgress?: ExtractionProgressCallback
): Promise<ExtractedDocument> {
  const t0 = performance.now()

  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Ukuran file PDF maksimal 15 MB.")
  }

  onProgress?.({ phase: "Memuat mesin PDF...", percent: 10 })
  const [pdfjsLib, arrayBuffer] = await Promise.all([getPdfJs(), file.arrayBuffer()])

  onProgress?.({ phase: "Membuka dokumen PDF...", percent: 25 })
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    disableFontFace: true,
    useSystemFonts: false,
    disableRange: true,
    disableStream: true,
    disableAutoFetch: true,
  })

  const pdf = await loadingTask.promise

  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new Error(`PDF maksimal ${MAX_PDF_PAGES} halaman (terdeteksi ${pdf.numPages} halaman).`)
    }

    onProgress?.({
      phase: "Mengekstrak teks & tautan...",
      percent: 45,
      detail: `Membaca ${pdf.numPages} halaman secara paralel`,
    })

    // Extract all pages in parallel for < 100ms digital PDF speed
    const pageNumbers = Array.from({ length: pdf.numPages }, (_, i) => i + 1)
    const perPageLines = await Promise.all(
      pageNumbers.map(async (pageNum) => {
        const page = await pdf.getPage(pageNum)
        try {
          const viewport = page.getViewport({ scale: 1 })
          const [textContent, annotations] = await Promise.all([
            page.getTextContent(),
            page.getAnnotations().catch(() => []),
          ])

          const linkBoxes: LinkBox[] = []
          for (const annot of annotations as Array<Record<string, unknown>>) {
            if (annot?.subtype !== "Link") continue
            const url = String(annot.url ?? annot.unsafeUrl ?? "").trim()
            const rect = annot.rect
            if (!url || !Array.isArray(rect) || rect.length < 4) continue
            const [x1, y1, x2, y2] = rect.map(Number)
            linkBoxes.push({
              url,
              x1: Math.min(x1, x2),
              y1: Math.min(y1, y2),
              x2: Math.max(x1, x2),
              y2: Math.max(y1, y2),
            })
          }

          const styles = textContent.styles ?? {}
          const spans: InternalSpan[] = []

          for (const rawItem of textContent.items) {
            if (!("str" in rawItem)) continue
            const str = rawItem.str
            if (!str || !str.trim()) continue

            const tr = rawItem.transform
            const tx = Number(tr[4] ?? 0)
            const ty = Number(tr[5] ?? 0)
            const fontSize = Math.max(
              6,
              Math.hypot(Number(tr[0] ?? 0), Number(tr[1] ?? 0)) ||
                Math.abs(Number(tr[3] ?? 0)) ||
                Number(rawItem.height ?? 10)
            )
            const width = Number(rawItem.width ?? 0)
            const fontName = String(rawItem.fontName ?? "")
            const styleFamily = String(styles[fontName]?.fontFamily ?? "")
            const fontHint = `${fontName} ${styleFamily}`

            spans.push({
              text: str,
              x: tx,
              y: ty,
              yTop: viewport.height - ty,
              width,
              fontSize,
              isBold: /(?:bold|semibold|demi|heavy|black|medi|-b\b|_b\b|700|600)/i.test(
                fontHint
              ),
              isItalic: /(?:italic|oblique|-i\b|_i\b)/i.test(fontHint),
              linkUrl: matchLinkForSpan(tx, ty, width, fontSize, linkBoxes),
            })
          }

          return reconstructPageLines(spans, pageNum, viewport.width, viewport.height)
        } finally {
          page.cleanup()
        }
      })
    )

    const allLines = perPageLines.flat()
    const totalNonWsChars = allLines.reduce(
      (sum, l) => sum + l.text.replace(/\s+/g, "").length,
      0
    )

    const isScanned =
      totalNonWsChars < SCANNED_MIN_TOTAL_CHARS ||
      totalNonWsChars / Math.max(1, pdf.numPages) < SCANNED_MIN_CHARS_PER_PAGE

    if (!isScanned) {
      onProgress?.({ phase: "Selesai membaca PDF", percent: 90 })
      return {
        lines: allLines,
        rawText: buildLayoutRawText(allLines),
        pageCount: pdf.numPages,
        method: "pdf-text",
        durationMs: Math.round(performance.now() - t0),
      }
    }

    // Scanned PDF fallback -> Lazy-loaded Browser OCR (Tesseract.js)
    onProgress?.({
      phase: "PDF hasil scan terdeteksi — memuat OCR Browser...",
      percent: 20,
      detail: "Mengunduh model OCR (eng+ind) pertama kali...",
    })

    const TesseractMod = await import("tesseract.js")
    const Tesseract =
      (TesseractMod as unknown as { default?: typeof TesseractMod }).default ??
      TesseractMod

    let activePageForLog = 1
    const worker = await Tesseract.createWorker("eng+ind", 1, {
      logger: (msg) => {
        if (msg.status === "recognizing text" && typeof msg.progress === "number") {
          const pagePct = Math.round(msg.progress * 100)
          const overall = Math.round(
            25 + ((activePageForLog - 1 + msg.progress) / pdf.numPages) * 68
          )
          onProgress?.({
            phase: `OCR Halaman ${activePageForLog}/${pdf.numPages} (${pagePct}%)`,
            percent: overall,
            detail: `Membaca teks dari gambar halaman ${activePageForLog}...`,
          })
        }
      },
    })

    const ocrLines: ExtractedLine[] = []
    try {
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        activePageForLog = pageNum
        onProgress?.({
          phase: `OCR Halaman ${pageNum}/${pdf.numPages} (0%)`,
          percent: Math.round(25 + ((pageNum - 1) / pdf.numPages) * 68),
        })

        const page = await pdf.getPage(pageNum)
        const canvas = document.createElement("canvas")
        try {
          const baseVp = page.getViewport({ scale: 1 })
          const scale = Math.min(2.0, Math.max(1.3, 1500 / Math.max(1, baseVp.width)))
          const viewport = page.getViewport({ scale })
          canvas.width = Math.round(viewport.width)
          canvas.height = Math.round(viewport.height)

          await page.render({ canvas, viewport }).promise
          preprocessCanvasForOcr(canvas)

          const res = await worker.recognize(canvas, {}, { text: true, blocks: true })
          const pageLines = ocrPageToExtractedLines(
            res.data,
            pageNum,
            canvas.width,
            canvas.height
          )
          ocrLines.push(...pageLines)
        } finally {
          canvas.width = 0
          canvas.height = 0
          page.cleanup()
        }
      }
    } finally {
      await worker.terminate()
    }

    onProgress?.({ phase: "OCR selesai", percent: 95 })
    return {
      lines: ocrLines,
      rawText: buildLayoutRawText(ocrLines),
      pageCount: pdf.numPages,
      method: "pdf-ocr",
      durationMs: Math.round(performance.now() - t0),
    }
  } finally {
    await pdf.cleanup().catch(() => {})
    await loadingTask.destroy().catch(() => {})
  }
}

// ---------------------------------------------------------------------------
// 2. Image OCR Extractor (PNG / JPG / JPEG / WEBP -> Lazy Tesseract.js)
// ---------------------------------------------------------------------------

async function loadImageToCanvas(file: File): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas 2D tidak tersedia di browser ini.")

  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file)
    try {
      let scale = 1
      if (bitmap.width > 1800) scale = 1800 / bitmap.width
      else if (bitmap.width < 900 && bitmap.width > 0) {
        scale = Math.min(2, 1200 / bitmap.width)
      }
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      return canvas
    } finally {
      bitmap.close()
    }
  }

  // Fallback via HTMLImageElement
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("Gagal memuat gambar CV."))
      el.src = url
    })
    let scale = 1
    if (img.naturalWidth > 1800) scale = 1800 / img.naturalWidth
    else if (img.naturalWidth < 900 && img.naturalWidth > 0) {
      scale = Math.min(2, 1200 / img.naturalWidth)
    }
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function extractFromImage(
  file: File,
  onProgress?: ExtractionProgressCallback
): Promise<ExtractedDocument> {
  const t0 = performance.now()
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Ukuran gambar maksimal 15 MB.")
  }

  onProgress?.({ phase: "Menyiapkan gambar untuk OCR...", percent: 15 })
  const canvas = await loadImageToCanvas(file)
  preprocessCanvasForOcr(canvas)

  onProgress?.({
    phase: "Memuat mesin OCR Browser (eng+ind)...",
    percent: 25,
  })
  const TesseractMod = await import("tesseract.js")
  const Tesseract =
    (TesseractMod as unknown as { default?: typeof TesseractMod }).default ??
    TesseractMod

  const worker = await Tesseract.createWorker("eng+ind", 1, {
    logger: (msg) => {
      if (msg.status === "recognizing text" && typeof msg.progress === "number") {
        const pct = Math.round(msg.progress * 100)
        onProgress?.({
          phase: `OCR Gambar (${pct}%)`,
          percent: Math.round(30 + msg.progress * 62),
        })
      }
    },
  })

  try {
    const res = await worker.recognize(canvas, {}, { text: true, blocks: true })
    const lines = ocrPageToExtractedLines(res.data, 1, canvas.width, canvas.height)
    onProgress?.({ phase: "OCR Gambar selesai", percent: 95 })
    return {
      lines,
      rawText: buildLayoutRawText(lines),
      pageCount: 1,
      method: "image-ocr",
      durationMs: Math.round(performance.now() - t0),
    }
  } finally {
    canvas.width = 0
    canvas.height = 0
    await worker.terminate()
  }
}

// ---------------------------------------------------------------------------
// 3. Zero-Dependency Browser DOCX Extractor (ZIP + DecompressionStream)
// ---------------------------------------------------------------------------

async function inflateRawBytes(compressed: Uint8Array): Promise<string> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("Browser belum mendukung DecompressionStream untuk membaca DOCX.")
  }
  // Copy into a standalone ArrayBuffer so Blob accepts it cleanly in strict TS
  const copy = new Uint8Array(compressed.byteLength)
  copy.set(compressed)
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate-raw"))
  return new Response(stream).text()
}

async function readZipTextEntries(
  buffer: ArrayBuffer,
  wantedNames: Set<string>
): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const decoder = new TextDecoder("utf-8")

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from tail
  const minOffset = Math.max(0, bytes.length - 65557)
  let eocdOffset = -1
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) {
    throw new Error("File DOCX tidak valid (struktur ZIP rusak).")
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)

  const results = new Map<string, string>()
  let cursor = cdOffset

  for (let i = 0; i < totalEntries && cursor + 46 <= bytes.length; i++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break

    const method = view.getUint16(cursor + 10, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const nameLen = view.getUint16(cursor + 28, true)
    const extraLen = view.getUint16(cursor + 30, true)
    const commentLen = view.getUint16(cursor + 32, true)
    const localHeaderOffset = view.getUint32(cursor + 42, true)

    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen))
    cursor += 46 + nameLen + extraLen + commentLen

    if (!wantedNames.has(name)) continue
    if (localHeaderOffset + 30 > bytes.length) continue
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue

    const localNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    const dataEnd = dataStart + compressedSize
    if (dataEnd > bytes.length) continue

    const slice = bytes.subarray(dataStart, dataEnd)
    if (method === 0) {
      results.set(name, decoder.decode(slice))
    } else if (method === 8) {
      results.set(name, await inflateRawBytes(slice))
    }

    if (results.size === wantedNames.size) break
  }

  return results
}

function parseDocxParagraph(
  pEl: Element,
  rels: Map<string, string>,
  y: number
): ExtractedLine | null {
  const numPr = pEl.getElementsByTagNameNS("*", "numPr")
  const hasNumPr = numPr.length > 0

  let leftText = ""
  let rightText = ""
  let inRight = false
  let boldChars = 0
  let italicChars = 0
  let totalChars = 0
  const links: Array<{ text: string; url: string }> = []

  const appendText = (txt: string, isBold: boolean, isItalic: boolean) => {
    if (!txt) return
    if (inRight) rightText += txt
    else leftText += txt
    const len = txt.trim().length
    totalChars += len
    if (isBold) boldChars += len
    if (isItalic) italicChars += len
  }

  const processRun = (runEl: Element, linkUrl?: string) => {
    const rPr = runEl.getElementsByTagNameNS("*", "rPr")[0]
    const isBold = Boolean(rPr && rPr.getElementsByTagNameNS("*", "b").length > 0)
    const isItalic = Boolean(rPr && rPr.getElementsByTagNameNS("*", "i").length > 0)

    let runText = ""
    for (const child of Array.from(runEl.childNodes)) {
      if (child.nodeType !== 1) continue
      const el = child as Element
      const local = el.localName
      if (local === "t") {
        runText += el.textContent ?? ""
      } else if (local === "tab") {
        if (runText) {
          appendText(runText, isBold, isItalic)
          runText = ""
        }
        inRight = true
      } else if (local === "br") {
        runText += " "
      }
    }

    if (runText) {
      appendText(runText, isBold, isItalic)
      if (linkUrl && runText.trim()) {
        links.push({ text: runText.trim(), url: linkUrl })
      }
    }
  }

  for (const child of Array.from(pEl.childNodes)) {
    if (child.nodeType !== 1) continue
    const el = child as Element
    if (el.localName === "r") {
      processRun(el)
    } else if (el.localName === "hyperlink") {
      const rId =
        el.getAttributeNS(
          "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
          "id"
        ) ||
        el.getAttribute("r:id") ||
        ""
      const targetUrl = rels.get(rId) ?? ""
      const runs = el.getElementsByTagNameNS("*", "r")
      for (const run of Array.from(runs)) {
        processRun(run, targetUrl || undefined)
      }
    }
  }

  leftText = repairFragmentedWords(
    repairPdfArtifacts(leftText).replace(/\s{2,}/g, " ").trim()
  )
  rightText = repairFragmentedWords(
    repairPdfArtifacts(rightText).replace(/\s{2,}/g, " ").trim()
  )
  const text = [leftText, rightText].filter(Boolean).join(" ").trim()
  if (!text) return null

  return {
    page: 1,
    y,
    leftText,
    rightText,
    text,
    fontSize: 10,
    isBold: totalChars > 0 && boldChars / totalChars >= 0.5,
    isItalic: totalChars > 0 && italicChars / totalChars >= 0.5,
    isBullet: hasNumPr || hasLeadingBullet(leftText),
    links,
    xStart: hasNumPr ? 24 : 12,
  }
}

export async function extractFromDocx(
  file: File,
  onProgress?: ExtractionProgressCallback
): Promise<ExtractedDocument> {
  const t0 = performance.now()
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Ukuran file DOCX maksimal 15 MB.")
  }

  onProgress?.({ phase: "Membaca struktur DOCX...", percent: 30 })
  const buffer = await file.arrayBuffer()
  const entries = await readZipTextEntries(
    buffer,
    new Set(["word/document.xml", "word/_rels/document.xml.rels"])
  )

  const docXml = entries.get("word/document.xml")
  if (!docXml) {
    throw new Error("Konten word/document.xml tidak ditemukan di dalam file DOCX.")
  }

  onProgress?.({ phase: "Mengekstrak teks & tautan DOCX...", percent: 65 })
  const parser = new DOMParser()

  // Parse relationship targets (hyperlinks)
  const rels = new Map<string, string>()
  const relsXml = entries.get("word/_rels/document.xml.rels")
  if (relsXml) {
    const relsDoc = parser.parseFromString(relsXml, "application/xml")
    const relEls = relsDoc.getElementsByTagNameNS("*", "Relationship")
    for (const rel of Array.from(relEls)) {
      const id = rel.getAttribute("Id") ?? ""
      const target = rel.getAttribute("Target") ?? ""
      if (id && target && /^https?:\/\/|^mailto:/i.test(target)) {
        rels.set(id, target)
      }
    }
  }

  const xmlDoc = parser.parseFromString(docXml, "application/xml")
  const body = xmlDoc.getElementsByTagNameNS("*", "body")[0]
  const lines: ExtractedLine[] = []
  let y = 0

  const walkContainer = (container: Element | undefined) => {
    if (!container) return
    for (const child of Array.from(container.childNodes)) {
      if (child.nodeType !== 1) continue
      const el = child as Element
      if (el.localName === "p") {
        const parsed = parseDocxParagraph(el, rels, y)
        if (parsed) {
          lines.push(parsed)
          y += 14
        }
      } else if (el.localName === "tbl") {
        // Handle 2-column borderless header tables commonly used in Word CVs
        const rows = Array.from(el.childNodes).filter(
          (n) => n.nodeType === 1 && (n as Element).localName === "tr"
        ) as Element[]
        for (const row of rows) {
          const cells = Array.from(row.childNodes).filter(
            (n) => n.nodeType === 1 && (n as Element).localName === "tc"
          ) as Element[]
          if (cells.length === 2) {
            const leftParas = Array.from(cells[0].getElementsByTagNameNS("*", "p"))
              .map((p) => parseDocxParagraph(p, rels, y))
              .filter((x): x is ExtractedLine => x !== null)
            const rightParas = Array.from(cells[1].getElementsByTagNameNS("*", "p"))
              .map((p) => parseDocxParagraph(p, rels, y))
              .filter((x): x is ExtractedLine => x !== null)

            const maxCount = Math.max(leftParas.length, rightParas.length)
            for (let k = 0; k < maxCount; k++) {
              const lp = leftParas[k]
              const rp = rightParas[k]
              const lt = lp?.text ?? ""
              const rt = rp?.text ?? ""
              const combined = [lt, rt].filter(Boolean).join(" ").trim()
              if (!combined) continue
              lines.push({
                page: 1,
                y,
                leftText: lt,
                rightText: rt,
                text: combined,
                fontSize: 10,
                isBold: Boolean(lp?.isBold),
                isItalic: Boolean(lp?.isItalic),
                isBullet: Boolean(lp?.isBullet),
                links: [...(lp?.links ?? []), ...(rp?.links ?? [])],
                xStart: lp?.xStart ?? 12,
              })
              y += 14
            }
          } else {
            for (const cell of cells) walkContainer(cell)
          }
        }
      }
    }
  }

  walkContainer(body)

  onProgress?.({ phase: "DOCX selesai dibaca", percent: 90 })
  return {
    lines,
    rawText: buildLayoutRawText(lines),
    pageCount: 1,
    method: "docx",
    durationMs: Math.round(performance.now() - t0),
  }
}

// ---------------------------------------------------------------------------
// 4. Plain Text / Markdown Extractor
// ---------------------------------------------------------------------------

export async function extractFromPlainText(
  file: File,
  onProgress?: ExtractionProgressCallback
): Promise<ExtractedDocument> {
  const t0 = performance.now()
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Ukuran file teks maksimal 15 MB.")
  }

  onProgress?.({ phase: "Membaca file teks...", percent: 50 })
  const text = await file.text()
  const lines: ExtractedLine[] = []
  let y = 0

  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const cleaned = repairFragmentedWords(repairPdfArtifacts(raw))
    if (!cleaned.trim()) {
      y += 8
      continue
    }
    const links: Array<{ text: string; url: string }> = []
    const withoutMd = cleaned
      .replace(/^#{1,4}\s+/, "")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label: string, url: string) => {
        links.push({ text: label.trim(), url: url.trim() })
        return label
      })
      .trim()

    if (!withoutMd) continue

    lines.push({
      page: 1,
      y,
      leftText: withoutMd,
      rightText: "",
      text: withoutMd,
      fontSize: 10,
      isBold: /^\*\*.+\*\*$/.test(cleaned.trim()),
      isItalic: false,
      isBullet: hasLeadingBullet(withoutMd),
      links,
      xStart: hasLeadingBullet(withoutMd) ? 24 : 12,
    })
    y += 14
  }

  onProgress?.({ phase: "Selesai membaca file teks", percent: 90 })
  return {
    lines,
    rawText: buildLayoutRawText(lines),
    pageCount: 1,
    method: "text",
    durationMs: Math.round(performance.now() - t0),
  }
}

// ---------------------------------------------------------------------------
// 5. Unified Entry Point
// ---------------------------------------------------------------------------

export async function extractDocument(
  file: File,
  onProgress?: ExtractionProgressCallback
): Promise<ExtractedDocument> {
  const name = file.name.toLowerCase()
  const mime = (file.type || "").toLowerCase()

  if (name.endsWith(".pdf") || mime === "application/pdf") {
    return extractFromPdf(file, onProgress)
  }

  if (
    name.endsWith(".docx") ||
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return extractFromDocx(file, onProgress)
  }

  if (
    name.endsWith(".txt") ||
    name.endsWith(".md") ||
    mime === "text/plain" ||
    mime === "text/markdown"
  ) {
    return extractFromPlainText(file, onProgress)
  }

  if (
    /\.(png|jpe?g|webp)$/.test(name) ||
    /^image\/(png|jpeg|jpg|webp)$/.test(mime)
  ) {
    return extractFromImage(file, onProgress)
  }

  throw new Error(
    "Format file tidak didukung. Gunakan PDF, DOCX, TXT/MD, atau gambar CV (PNG/JPG/WEBP)."
  )
}
