import type { ApiProvider, ATSAnalysis, JobPosting, JobStream, ProviderModel, ResumeData, ResumeEducation, ResumeResearch, ProviderConfig, ReasoningEffort } from "@/types"
import { PROVIDERS } from "@/types"
import {
  buildExclusionTerms,
  extractDistinctKeywords,
  extractMeaningfulTokens,
  sanitizeKeywordList,
  sanitizeSuggestions,
} from "@/lib/keywords"
import {
  buildAtsAnalysisPrompt,
  buildCoverLetterPrompt,
  buildCvExtractionPrompt,
  buildJobExtractionPrompt,
  buildKeyPointsPrompt,
  buildOptimizeResumePrompt,
  buildSampleResumePrompt,
  buildSectionContentPrompt,
  buildSummaryPrompt,
  buildTranslateResumePrompt,
} from "@/lib/prompts"
import {
  cleanPlainTextLLMOutput,
  flattenJobText,
  flattenResumeText,
  preserveOriginalFacts,
  preserveTranslationImmutableFields,
  scrubSlopFormatting,
  verifyAtsAnalysisAgainstSource,
} from "@/lib/guardrails"

export { preserveOriginalFacts }

// Kontrak lintas-agent: pesan error saat API belum diset. JANGAN ubah prefix
// "API belum dikonfigurasi" — UI Builder mendeteksinya untuk menampilkan
// panduan onboarding (atur API key atau pakai mode demo).
export const API_NOT_CONFIGURED_ERROR =
  "API belum dikonfigurasi. Atur API Key di bagian Konfigurasi API, atau pakai mode demo (Generate Sample CV) tanpa API Key."

export interface ApiConfig {
  apiKey: string
  model: string
  provider: ApiProvider
  baseUrl: string
  reasoningEffort?: ReasoningEffort
}

export function safeLocalGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

const warnedLocalSetKeys = new Set<string>()

// Return true = tersimpan, false = gagal (mis. QuotaExceededError saat kuota
// localStorage penuh). Tetap tidak melempar agar pemanggil lama yang
// mengabaikan return tetap aman — tapi kegagalan tidak lagi ditelan senyap.
export function safeLocalSet(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch (e) {
    // Warn sekali per key: autosave menulis tiap ketikan, jangan banjir console.
    if (!warnedLocalSetKeys.has(key)) {
      warnedLocalSetKeys.add(key)
      console.warn(
        `[localStorage] Gagal menyimpan "${key}" (${(e as Error)?.name || "Error"}): ` +
        `kemungkinan kuota penyimpanan browser penuh. Data terbaru TIDAK tersimpan.`,
        e,
      )
    }
    return false
  }
}

export function safeLocalRemove(key: string): void {
  try {
    window.localStorage.removeItem(key)
  } catch {}
}

export function getApiConfig(): ApiConfig | null {
  if (typeof window === "undefined") return null
  const stored = safeLocalGet("api_config")
  if (!stored) return null
  try {
    return JSON.parse(stored)
  } catch {
    return null
  }
}

export function getActiveProvider(): ProviderConfig | null {
  const config = getApiConfig()
  if (!config) return null
  return PROVIDERS.find((p) => p.id === config.provider) || null
}

export interface DetectionResult {
  provider: ProviderConfig | null
  ambiguous: boolean
  candidates: ProviderConfig[]
}

export function detectProvider(apiKey: string): ProviderConfig | null {
  const result = detectProviderWithCandidates(apiKey)
  return result.provider
}

export function detectProviderWithCandidates(apiKey: string): DetectionResult {
  if (!apiKey.trim()) return { provider: null, ambiguous: false, candidates: [] }

  const key = apiKey.trim()
  const candidates: ProviderConfig[] = []

  // Pass 1: Check providers with unique/unambiguous prefixes
  for (const provider of PROVIDERS) {
    if (!provider.enabled) continue
    if (provider.id === "deepseek" || provider.id === "opencode" || provider.id === "opencode-zen") continue
    if (provider.apiKeyPattern.test(key)) {
      candidates.push(provider)
    }
  }

  // Pass 2: For bare sk- keys, check length-based heuristics
  if (/^sk-/.test(key) && !candidates.some((c) => c.id === "openai")) {
    const suffix = key.slice(3)

    // Check if it matches OpenAI's old pattern (no sub-prefix)
    // Legacy OpenAI keys are no longer issued, so prefer others
    if (suffix.length >= 16) {
      const ds = PROVIDERS.find((p) => p.id === "deepseek")
      if (ds?.enabled) candidates.push(ds)
    }
    if (suffix.length >= 32) {
      const oc = PROVIDERS.find((p) => p.id === "opencode")
      if (oc?.enabled) candidates.push(oc)
    }
    if (suffix.length >= 16) {
      const oz = PROVIDERS.find((p) => p.id === "opencode-zen")
      if (oz?.enabled) candidates.push(oz)
    }
  }

  // Selalu sediakan Custom sebagai jalan keluar untuk key agregator multi-model
  // (OpenRouter, OpenAgentic, dsb.) yang formatnya tidak cocok dengan provider manapun.
  const custom = PROVIDERS.find((p) => p.id === "custom")
  if (candidates.length > 1) {
    return { provider: candidates[0], ambiguous: true, candidates: custom ? [...candidates, custom] : candidates }
  }
  if (candidates.length === 1) return { provider: candidates[0], ambiguous: false, candidates }
  if (key.length >= 8 && custom) {
    return { provider: null, ambiguous: true, candidates: [custom] }
  }
  return { provider: null, ambiguous: false, candidates: [] }
}

export function getModelsForProvider(providerId: ApiProvider): ProviderModel[] {
  const provider = PROVIDERS.find((p) => p.id === providerId)
  return provider?.models || []
}

export function getDefaultModel(providerId: ApiProvider): string {
  const models = getModelsForProvider(providerId)
  return models[0]?.id || ""
}

// Effort hanya dikirim jika MODEL terpilih memang mendukung reasoning.
// Model yang tidak dikenal (hasil fetch live) konservatif: tidak ada effort,
// agar tidak memicu 400 "unsupported parameter" saat tes koneksi maupun generate.
export function getReasoningEffortsForModel(providerId: ApiProvider, model?: string): ReasoningEffort[] {
  const provider = PROVIDERS.find((p) => p.id === providerId)
  if (!provider || !model) return []
  const known = provider.models.find((m) => m.id === model)
  if (known) return known.efforts || []
  return []
}

const MODEL_ID_SKIP = /embed|tts|whisper|dall-e|moderation|rerank|audio|speech|realtime|transcribe/i

export async function fetchAvailableModels(config: ApiConfig): Promise<ProviderModel[]> {
  let url: string
  const headers: Record<string, string> = {}

  if (config.provider === "google") {
    url = `${config.baseUrl}/models`
    headers["x-goog-api-key"] = config.apiKey
  } else if (config.provider === "anthropic") {
    url = `${config.baseUrl}/models?limit=1000`
    headers["x-api-key"] = config.apiKey
    headers["anthropic-version"] = "2023-06-01"
    headers["anthropic-dangerous-direct-browser-access"] = "true"
  } else {
    url = `${config.baseUrl}/models`
    if (config.apiKey) headers["Authorization"] = `Bearer ${config.apiKey}`
  }

  let data: any
  // Target localhost (Ollama / 9Router / LM Studio) → ambil langsung dari
  // browser dulu (satu mesin dengan server lokal). Fallback ke proxy bila
  // browser terblokir (server mati/CORS).
  if (typeof window !== "undefined" && isLoopbackUrl(url)) {
    try {
      data = await directFetchJson(url, headers, null, "GET", config.provider)
    } catch (directErr: any) {
      if (typeof directErr?.httpStatus === "number") throw directErr
      // Browser terblokir (server mati/CORS) → coba proxy (berhasil bila
      // dev server jalan di mesin yang sama). Kalau proxy ikut gagal,
      // sampaikan diagnosis lokal, bukan "Proxy error" generik.
      try {
        const proxyRes = await fetch("/api/proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url, headers, body: null, method: "GET" }),
          signal: AbortSignal.timeout(30_000),
        })
        if (!proxyRes.ok) throw new Error(`Proxy error: ${proxyRes.status}`)
        const result = await proxyRes.json()
        if (result.status >= 400) throw new Error(`API Error (${config.provider}): ${result.status} - ${JSON.stringify(result.data)}`)
        data = result.data
      } catch {
        throw localUnreachableError(url)
      }
    }
  }
  if (data === undefined) {
    // All browser calls routed through server proxy to bypass CORS restrictions.
    // POST so auth headers stay in the body, never in the URL.
    const proxyRes = await fetch("/api/proxy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, headers, body: null, method: "GET" }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!proxyRes.ok) throw new Error(`Proxy error: ${proxyRes.status}`)
    const result = await proxyRes.json()
    if (result.status >= 400) throw new Error(`API Error (${config.provider}): ${result.status} - ${JSON.stringify(result.data)}`)
    data = result.data
  }

  if (config.provider === "google") {
    return (data.models || [])
      .filter((m: any) => m.supportedGenerationMethods?.includes("generateContent"))
      .map((m: any) => ({
        id: String(m.name || "").replace(/^models\//, ""),
        name: m.displayName || m.name || "",
        description: (m.description || "").slice(0, 140),
        maxTokens: m.inputTokenLimit || 8192,
        free: true,
      }))
      .filter((m: ProviderModel) => m.id)
  }

  // OpenAI-compatible + Anthropic both return { data: [{ id, display_name?, ... }] }
  return (data.data || [])
    .filter((m: any) => m.id && !MODEL_ID_SKIP.test(m.id))
    .map((m: any) => ({
      id: m.id,
      name: m.display_name || m.id,
      description: m.owned_by ? `Owner: ${m.owned_by}` : "Model live dari API",
      maxTokens: m.context_length || 8192,
      free: false,
    }))
}

// 50s: ≤ platform Vercel (maxDuration=60 di /api/proxy) & upstream 45s — 180s hanya menggantung sampai dipenggal platform.
const LLM_TIMEOUT_MS = 50_000

function friendlyFetchError(err: unknown): unknown {
  const name = (err as any)?.name
  if (name === "TimeoutError" || name === "AbortError") {
    return new Error(
      "Waktu tunggu AI habis (timeout). Model merespons terlalu lama untuk permintaan ini. Coba lagi, atau gunakan model yang lebih cepat/konten resume yang lebih ringkas."
    )
  }
  return err
}

async function parseResponseJson(res: Response): Promise<any> {
  const raw = await res.text()
  const trimmed = raw.replace(/\s*data:\s*\[DONE\]\s*$/i, "").trim()
  try {
    return JSON.parse(trimmed)
  } catch {}
  const last = trimmed.lastIndexOf("}")
  if (last > 0) {
    try {
      return JSON.parse(trimmed.slice(0, last + 1))
    } catch {}
  }
  throw new Error(`Respons bukan JSON valid: ${raw.slice(0, 200)}`)
}

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase()
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h.endsWith(".localhost")
  } catch {
    return false
  }
}

function isLocalAppHost(): boolean {
  if (typeof window === "undefined") return true
  const h = window.location.hostname.toLowerCase()
  return h === "localhost" || h === "127.0.0.1" || h === "::1"
}

// Browser sengaja tidak membedakan "server mati" vs "diblokir CORS"
// (keduanya TypeError generik). Pesan ini memberi tes diskriminan yang
// bisa dilakukan user dalam 10 detik: buka origin server langsung di
// address bar (tidak kena CORS) — tampil = server hidup = masalahnya CORS,
// tidak tampil = servernya memang belum jalan.
function localUnreachableError(url: string): Error {
  let origin = ""
  try { origin = new URL(url).origin } catch {}
  return new Error(
    "Server lokal tidak terjangkau dari browser." +
    (origin ? ` Tes cepat: buka ${origin} langsung di address bar. Kalau tidak tampil, servernya belum jalan.` : "") +
    " Kalau terbuka tapi app tetap gagal, berarti browser diblokir CORS: aktifkan CORS di 9Router/Ollama" +
    (!isLocalAppHost() ? " (wajib aktif karena app dibuka dari versi deploy, bukan localhost)" : "") + "."
  )
}

const hostOf = (u: string) => { try { return new URL(u).host } catch { return u } }
const authHint = (url: string, status: number) =>
  status === 401
    ? ` | Key ditolak oleh ${hostOf(url)}. Pastikan API key dan Base URL berasal dari layanan yang sama, lalu klik Simpan Konfigurasi.`
    : ""

// Panggil LLM langsung dari browser (tanpa proxy). Dipakai untuk target
// localhost (Ollama / 9Router / LM Studio): request keluar dari browser user
// yang satu mesin dengan server lokalnya — jadi tetap bekerja walau app
// dibuka dari deploy (Vercel). Syarat: server lokal mengizinkan CORS.
async function directFetchJson(
  url: string,
  headers: Record<string, string>,
  body: any,
  method: "GET" | "POST",
  provider: ApiProvider,
): Promise<any> {
  const response = await fetch(url, {
    method,
    headers,
    body: method === "GET" ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
  })
  if (!response.ok) {
    const error = await response.text()
    const e = new Error(`API Error (${provider} @ ${hostOf(url)}): ${response.status} - ${error.slice(0, 300)}${authHint(url, response.status)}`)
    ;(e as any).httpStatus = response.status
    throw e
  }
  return parseResponseJson(response)
}

// Timeout di level platform (Vercel menggal serverless function): status 504
// dari gateway, status 502 dari /api/proxy, atau body FUNCTION_INVOCATION_TIMEOUT.
// Ini BUKAN error transient — jangan di-retry: retry hanya menggantung browser
// 3x lipat lebih lama + biaya invocation 3x tanpa peluang sukses. Retry tetap
// dipertahankan untuk error sementara lainnya (429, 5xx umum dari provider,
// network error).
function isPlatformTimeoutFailure(status: number, bodyText: string): boolean {
  if (status === 504 || status === 502) return true
  return bodyText.includes("FUNCTION_INVOCATION_TIMEOUT")
}

// Jalur proxy (/api/proxy) dengan retry+backoff untuk error sementara.
// Dipakai untuk endpoint publik (hindari CORS) dan sebagai fallback
// localhost saat dev server jalan di mesin yang sama.
async function proxyFetch(
  url: string,
  headers: Record<string, string>,
  body: any,
  provider: ApiProvider,
): Promise<any> {
  // Retry dengan backoff untuk error sementara (429/5xx/proxy 500). Satu
  // transient failure tidak boleh langsung jadi error user-visible.
  // KECUALI timeout platform (lihat isPlatformTimeoutFailure) — itu tidak
  // transient, jadi langsung gagal tanpa retry.
  const maxRetries = 2
  let lastError: Error | null = null
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 800 * attempt * attempt + Math.random() * 400))
    }
    try {
      const proxyRes = await fetch("/api/proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, headers, body }),
        signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
      })
      if (!proxyRes.ok) {
        const bodyText = await proxyRes.text().catch(() => "")
        if (isPlatformTimeoutFailure(proxyRes.status, bodyText)) {
          throw new Error(
            `Proxy error: ${proxyRes.status}. Server terpotong batas waktu platform (bukan error sementara). ` +
            `Coba sekali lagi manual, atau ringkas konten / pakai model yang lebih cepat.`
          )
        }
        const retryable = proxyRes.status === 429 || proxyRes.status >= 500
        const e = new Error(`Proxy error: ${proxyRes.status}`)
        ;(e as any).retryable = retryable
        if (!retryable) throw e
        lastError = e
        continue
      }
      const result = await proxyRes.json()
      const upstreamStatus = Number(result?.status ?? 0)
      if (upstreamStatus >= 400) {
        const errDetail = typeof result.data === "object" ? JSON.stringify(result.data) : String(result.data)
        const e = new Error(`API Error (${provider} @ ${hostOf(url)}): ${upstreamStatus} - ${errDetail}${authHint(url, upstreamStatus)}`)
        // 5xx dari provider umumnya transient (boleh retry), kecuali body-nya
        // menandakan timeout platform — itu percuma di-retry.
        ;(e as any).retryable =
          (upstreamStatus === 429 || upstreamStatus >= 500) &&
          !errDetail.includes("FUNCTION_INVOCATION_TIMEOUT")
        throw e
      }
      // Kalau proxy mengembalikan string (mis. hasil gabungan chunk SSE),
      // bungkus jadi objek supaya callLLM bisa membaca .content
      if (typeof result.data === "string") {
        return { content: result.data }
      }
      return result.data
    } catch (e: any) {
      lastError = e
      if (!e?.retryable) throw e
    }
  }
  throw lastError || new Error("Gagal menghubungi API setelah beberapa percobaan.")
}

async function fetchAIResponse(
  url: string,
  headers: Record<string, string>,
  body: any,
  provider: ApiProvider,
): Promise<any> {

  // Route all requests through backend proxy in browser environments to avoid CORS issues
  const isBrowser = typeof window !== "undefined"
  try {
    // Target localhost (Ollama / 9Router / LM Studio) → coba langsung dari
    // browser dulu (satu mesin dengan server lokal). Kalau browser terblokir
    // (server mati/CORS), fallback ke proxy yang berhasil bila dev server
    // jalan di mesin yang sama.
    if (isBrowser && isLoopbackUrl(url)) {
      try {
        return await directFetchJson(url, headers, body, "POST", provider)
      } catch (directErr: any) {
        // Server sempat menjawab (4xx/5xx) → sampaikan apa adanya, jangan
        // ditimpa pesan "tidak terjangkau".
        if (typeof directErr?.httpStatus === "number") throw directErr
        try {
          return await proxyFetch(url, headers, body, provider)
        } catch {
          throw localUnreachableError(url)
        }
      }
    }
    if (isBrowser) {
      return await proxyFetch(url, headers, body, provider)
    }

    const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(LLM_TIMEOUT_MS) })
    if (!response.ok) {
      const error = await response.text()
      throw new Error(`API Error (${provider} @ ${hostOf(url)}): ${response.status} - ${error.slice(0, 300)}${authHint(url, response.status)}`)
    }
    return parseResponseJson(response)
  } catch (err: any) {
    throw friendlyFetchError(err)
  }
}

const REASONING_MODEL_RE =
  /^(?:o1|o3|o4|deepseek-reasoner|deepseek-r1|deepseek-v4-pro|qwen-qwq|gemini-2\.5-pro)|\/(?:deepseek-v4-pro|deepseek-reasoner|deepseek-r1|qwen-qwq)/i

export interface CallLLMOptions {
  temperature?: number
  jsonMode?: boolean
  maxTokens?: number
}

function isProviderEnvelope(data: Record<string, unknown>): boolean {
  if (Array.isArray(data.choices)) return true
  if (Array.isArray(data.candidates)) return true
  if (
    Array.isArray(data.content) &&
    data.content.some((c: any) => c && typeof c === "object" && typeof c.type === "string")
  ) {
    return true
  }
  if (
    typeof data.text === "string" &&
    ("generation_id" in data || "meta" in data || "response_id" in data)
  ) {
    return true
  }
  if (typeof data.response === "string" && ("model" in data || "done" in data)) return true
  if (typeof data.output_text === "string" && ("id" in data || "model" in data)) return true
  if (typeof data.content === "string" && Object.keys(data).length === 1) return true
  return false
}

const OPENAI_JSON_MODE_PROVIDERS = new Set<ApiProvider>([
  "openai",
  "deepseek",
  "groq",
  "mistral",
  "together",
])

export async function testConnection(config: ApiConfig): Promise<boolean> {
  try {
    const provider = PROVIDERS.find((p) => p.id === config.provider)
    if (!provider) return false

    let url: string
    let headers: Record<string, string> = { "Content-Type": "application/json" }
    let body: any

    const isReasoningModel = REASONING_MODEL_RE.test(config.model)

    if (config.provider === "google") {
      url = `${config.baseUrl}/models/${config.model}:generateContent`
      headers["x-goog-api-key"] = config.apiKey
      body = { contents: [{ role: "user", parts: [{ text: "test" }] }], generationConfig: { maxOutputTokens: 20 } }
    } else if (config.provider === "anthropic") {
      url = `${config.baseUrl}/messages`
      headers["x-api-key"] = config.apiKey
      headers["anthropic-version"] = "2023-06-01"
      headers["anthropic-dangerous-direct-browser-access"] = "true"
      body = { model: config.model, max_tokens: 20, messages: [{ role: "user", content: "test" }] }
    } else {
      url = `${config.baseUrl}/chat/completions`
      if (config.apiKey) headers["Authorization"] = `Bearer ${config.apiKey}`
      const useEffort = !!config.reasoningEffort && getReasoningEffortsForModel(config.provider, config.model).includes(config.reasoningEffort)
      const thinking = isReasoningModel || useEffort
      body = {
        model: config.model,
        messages: [{ role: "user", content: "test" }],
      }
      if (isReasoningModel && config.provider === "openai") {
        body.max_completion_tokens = thinking ? 512 : 20
      } else {
        body.max_tokens = thinking ? 512 : 20
      }
      if (!thinking) {
        body.temperature = 0.2
      }
      if (useEffort && ["openai", "opencode", "opencode-zen"].includes(config.provider)) {
        body.reasoning_effort = config.reasoningEffort
      }
    }

    await fetchAIResponse(url, headers, body, config.provider)
    return true
  } catch {
    return false
  }
}

async function callLLM(
  prompt: string,
  systemPrompt: string,
  config: ApiConfig,
  options?: CallLLMOptions,
): Promise<string> {
  const provider = PROVIDERS.find((p) => p.id === config.provider)
  if (!provider) throw new Error(`Unknown provider: ${config.provider}`)
  if (!config.baseUrl) throw new Error("Base URL belum diatur. Buka Konfigurasi API > Advanced Settings.")

  let url: string
  let body: any
  let headers: Record<string, string> = { "Content-Type": "application/json" }

  const isReasoningModel = REASONING_MODEL_RE.test(config.model)
  const temperature = options?.temperature ?? 0.3
  const maxTokens = options?.maxTokens ?? 8192
  const jsonMode = options?.jsonMode === true

  if (config.provider === "anthropic") {
    url = `${config.baseUrl}/messages`
    headers["x-api-key"] = config.apiKey
    headers["anthropic-version"] = "2023-06-01"
    headers["anthropic-dangerous-direct-browser-access"] = "true"
    body = {
      model: config.model,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: "user", content: prompt }],
    }
    if (!isReasoningModel) {
      body.temperature = temperature
    }
  } else if (config.provider === "google") {
    url = `${config.baseUrl}/models/${config.model}:generateContent`
    headers["x-goog-api-key"] = config.apiKey
    body = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        maxOutputTokens: maxTokens,
        temperature,
        ...(jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    }
  } else if (config.provider === "cohere") {
    url = `${config.baseUrl}/chat`
    headers["Authorization"] = `Bearer ${config.apiKey}`
    body = {
      model: config.model,
      message: prompt,
      preamble: systemPrompt,
      max_tokens: maxTokens,
      temperature,
    }
  } else {
    url = `${config.baseUrl}/chat/completions`
    if (config.apiKey) headers["Authorization"] = `Bearer ${config.apiKey}`
    body = {
      model: config.model,
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: prompt }],
    }

    if (isReasoningModel && config.provider === "openai") {
      body.max_completion_tokens = maxTokens
    } else {
      body.max_tokens = maxTokens
      if (!isReasoningModel) {
        body.temperature = temperature
      }
    }

    if (jsonMode && !isReasoningModel && OPENAI_JSON_MODE_PROVIDERS.has(config.provider)) {
      body.response_format = { type: "json_object" }
    }

    if (config.reasoningEffort && getReasoningEffortsForModel(config.provider, config.model).includes(config.reasoningEffort)) {
      if (config.provider === "openai" || config.provider === "opencode" || config.provider === "opencode-zen") {
        body.reasoning_effort = config.reasoningEffort
      }
    }
  }

  const data = await fetchAIResponse(url, headers, body, config.provider)
  let text = ""
  if (typeof data === "string") {
    text = data
  } else if (data && typeof data === "object" && !Array.isArray(data)) {
    // Proxy-wrapped string from SSE assembly ({ content: string } as sole key)
    if (typeof data.content === "string" && Object.keys(data).length === 1) {
      text = data.content
    } else if (Array.isArray(data.content)) {
      // Anthropic Messages API shape
      text = data.content
        .filter((b: any) => b?.type === "text" && typeof b?.text === "string")
        .map((b: any) => b.text)
        .join("")
    } else if (Array.isArray(data.candidates)) {
      // Google Gemini shape (skip internal thinking parts when present)
      const parts = data.candidates?.[0]?.content?.parts
      if (Array.isArray(parts)) {
        text = parts
          .filter((p: any) => !p?.thought && typeof p?.text === "string")
          .map((p: any) => p.text)
          .join("")
      }
    } else if (
      typeof data.text === "string" &&
      ("generation_id" in data || "meta" in data || "response_id" in data)
    ) {
      // Cohere Chat shape
      text = data.text
    } else if (Array.isArray(data.choices)) {
      // OpenAI-compatible Chat Completions shape.
      // NEVER leak raw reasoning_content directly as final plain-text prose.
      const choice = data.choices?.[0]?.message
      if (typeof choice?.content === "string" && choice.content.trim()) {
        text = choice.content
      } else if (Array.isArray(choice?.content)) {
        text = choice.content
          .map((x: any) => (typeof x === "string" ? x : x?.type === "text" || !x?.type ? x?.text || "" : ""))
          .join("")
      } else if (jsonMode && typeof choice?.reasoning_content === "string") {
        // Only salvage an explicitly fenced JSON block when jsonMode is requested
        const fenced = choice.reasoning_content.match(/```json\s*([\s\S]*?)```/i)
        if (fenced) text = fenced[1].trim()
      }
    } else if (typeof data.response === "string" && ("model" in data || "done" in data)) {
      text = data.response
    } else if (typeof data.output_text === "string" && ("id" in data || "model" in data)) {
      text = data.output_text
    } else if (typeof data.message?.content === "string" && ("model" in data || "done" in data)) {
      text = data.message.content
    } else if (config.provider === "cohere" && typeof data.message?.content?.[0]?.text === "string") {
      text = data.message.content[0].text
    }
  }

  // Fallback for gateways that already unwrapped final LLM JSON directly
  // (only when the object does NOT match a real provider envelope shape).
  if ((!text || !text.trim()) && data && typeof data === "object" && !Array.isArray(data)) {
    if (!isProviderEnvelope(data as Record<string, unknown>)) {
      try { text = JSON.stringify(data) } catch {}
    }
  }

  if (typeof text !== "string" || !text.trim()) {
    const rawHint = typeof data === "string"
      ? `(string, ${data.length} chars: ${data.slice(0, 80)})`
      : `(object, keys: ${Object.keys(data || {}).slice(0, 8).join(", ")})`
    throw new Error(`LLM mengembalikan respons kosong ${rawHint}. Coba ganti model, atau pastikan provider mendukung chat completions.`)
  }
  return text.slice(0, MAX_LLM_RESULT_CHARS)
}

const MAX_LLM_RESULT_CHARS = 200_000

function fixJsonString(str: string): string {
  return str
    .replace(/,\s*}/g, "}")
    .replace(/,\s*\]/g, "]")
    .replace(/([{,]\s*)(\w+)(\s*:)/g, '$1"$2"$3')
    .replace(/:\s*'([^']*?)'\s*([,}\]])/g, ': "$1"$2')
    .replace(/:\s*'([^']*?)'\s*$/g, ': "$1"')
    .trim()
}

// Scanner-based repair: single-pass fix of the corruptions reasoning models
// introduce in JSON. Escapes real newlines/tabs inside string values, drops
// trailing commas, and handles formatting issues.
function repairJsonText(str: string): string {
  const out: string[] = []
  let inDoubleStr = false
  let esc = false

  const popTrailingComma = () => {
    let idx = out.length - 1
    while (idx >= 0 && (out[idx] === " " || out[idx] === "\t")) idx--
    if (idx >= 0 && out[idx] === ",") out.length = idx
  }

  for (let i = 0; i < str.length; i++) {
    const c = str[i]
    if (inDoubleStr) {
      if (esc) {
        out.push("\\", c)
        esc = false
      } else if (c === "\\") {
        esc = true
      } else if (c === '"') {
        inDoubleStr = false
        out.push('"')
      } else if (c === "\n" || c === "\r" || c === "\t") {
        out.push(c === "\t" ? "\\t" : "\\n")
      } else {
        out.push(c)
      }
      continue
    }

    if (c === '"') {
      inDoubleStr = true
      out.push('"')
    } else if (c === "}" || c === "]") {
      popTrailingComma()
      out.push(c)
    } else {
      out.push(c)
    }
  }
  return out.join("")
}

function tryParseJson<T>(str: string): T | null {
  const attempts = [
    (s: string) => JSON.parse(s),
    (s: string) => JSON.parse(fixJsonString(s)),
    (s: string) => JSON.parse(repairJsonText(s)),
    (s: string) => JSON.parse(repairJsonText(fixJsonString(s))),
  ]
  for (const attempt of attempts) {
    try {
      return attempt(str) as T
    } catch {}
  }
  return null
}

function normalizeJobStreams(streams: JobStream[] | undefined): JobStream[] {
  return toArray<any>(streams).map((s) => {
    if (typeof s === "string") {
      return { name: s, description: "", preferredBackgrounds: [] }
    }
    return {
      name: String(s?.name || ""),
      description: String(s?.description || ""),
      preferredBackgrounds: Array.isArray(s?.preferredBackgrounds) ? s.preferredBackgrounds.map(String) : [],
    }
  }).filter((s) => s.name)
}

const toArray = <T,>(v: unknown): T[] => {
  if (Array.isArray(v)) return v as T[]
  if (typeof v === "string" && v.trim()) return [v.trim()] as unknown as T[]
  return []
}
const toNum = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)

function normalizeAtsAnalysis(a: any, exclude?: Set<string>): ATSAnalysis {
  return {
    overallScore: toNum(a?.overallScore),
    keywordMatch: toNum(a?.keywordMatch),
    formatScore: toNum(a?.formatScore),
    sectionScore: toNum(a?.sectionScore),
    lengthScore: toNum(a?.lengthScore),
    keyPoints: toArray<any>(a?.keyPoints).map((k) => ({
      text: String(k?.text ?? (typeof k === "string" ? k : "")),
      importance: k?.importance === "critical" || k?.importance === "nice-to-have" ? k.importance : "important",
      matched: !!k?.matched,
      matchScore: toNum(k?.matchScore),
    })).filter((k) => k.text),
    suggestions: sanitizeSuggestions(a?.suggestions, 8),
    missingKeywords: sanitizeKeywordList(a?.missingKeywords, exclude, 12),
    matchedKeywords: sanitizeKeywordList(a?.matchedKeywords, exclude, 12),
  }
}

const MONTH_NAME_MAP: Record<string, string> = {
  jan: "01", january: "01", januari: "01",
  feb: "02", february: "02", februari: "02", peb: "02", pebruari: "02",
  mar: "03", march: "03", maret: "03",
  apr: "04", april: "04",
  may: "05", mei: "05",
  jun: "06", june: "06", juni: "06",
  jul: "07", july: "07", juli: "07",
  aug: "08", august: "08", agu: "08", agst: "08", agustus: "08",
  sep: "09", sept: "09", september: "09",
  oct: "10", october: "10", okt: "10", oktober: "10",
  nov: "11", november: "11", nop: "11", nopember: "11",
  dec: "12", december: "12", des: "12", desember: "12",
}

const CURRENT_DATE_RE = /^(?:present|current|now|ongoing|sekarang|saat ini|hingga kini|masih aktif)$/i

function normalizeMonthNumber(raw: unknown): string {
  const s = String(raw ?? "").trim().toLowerCase().replace(/\.$/, "")
  if (!s) return ""
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s)
    if (n >= 1 && n <= 12) return String(n).padStart(2, "0")
  }
  return MONTH_NAME_MAP[s] || ""
}

function normalizeDateField(raw: unknown): { value: string; isCurrent: boolean } {
  const s = String(raw ?? "").trim()
  if (!s) return { value: "", isCurrent: false }
  if (CURRENT_DATE_RE.test(s)) return { value: "", isCurrent: true }

  // YYYY-M, YYYY-MM, YYYY/M, YYYY.MM
  const ym = s.match(/^((?:19|20)\d{2})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/)
  if (ym) {
    const m = normalizeMonthNumber(ym[2])
    return { value: m ? `${ym[1]}-${m}` : ym[1], isCurrent: false }
  }

  // MM/YYYY or M-YYYY
  const my = s.match(/^(\d{1,2})[-/.]((?:19|20)\d{2})$/)
  if (my) {
    const m = normalizeMonthNumber(my[1])
    return { value: m ? `${my[2]}-${m}` : my[2], isCurrent: false }
  }

  // "Sep 2025", "Okt 2025", "September 2025", "15 Okt 2025"
  const named = s.match(/(?:\b\d{1,2}\s+)?([a-zA-Z]+)\.?\s*,?\s*((?:19|20)\d{2})\b/)
  if (named) {
    const m = normalizeMonthNumber(named[1])
    if (m) return { value: `${named[2]}-${m}`, isCurrent: false }
  }

  // "2025 Sep"
  const revNamed = s.match(/\b((?:19|20)\d{2})\s+([a-zA-Z]+)\.?\b/)
  if (revNamed) {
    const m = normalizeMonthNumber(revNamed[2])
    if (m) return { value: `${revNamed[1]}-${m}`, isCurrent: false }
  }

  // Plain 4-digit year
  const y = s.match(/^((?:19|20)\d{2})$/)
  if (y) return { value: y[1], isCurrent: false }

  return { value: s, isCurrent: false }
}

function parseAwardMonthYear(a: any): { month: string; year: string } {
  let month = normalizeMonthNumber(a?.month)
  let year = String(a?.year ?? "").trim()
  const yearMatch = year.match(/\b((?:19|20)\d{2})\b/)
  year = yearMatch ? yearMatch[1] : ""

  if ((!month || !year) && a?.date) {
    const parsed = normalizeDateField(a.date).value
    const ym = parsed.match(/^((?:19|20)\d{2})-(\d{2})$/)
    if (ym) {
      year = year || ym[1]
      month = month || ym[2]
    } else if (/^(?:19|20)\d{2}$/.test(parsed)) {
      year = year || parsed
    }
  }
  return { month, year }
}

function cleanPhoneField(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .replace(/^(?:p|ph|phone|tel|telp|telepon|hp|wa|whatsapp|mobile)\s*[:.-]?\s*/i, "")
    .trim()
}

function cleanGpaField(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .replace(/^(?:gpa|ipk)\s*[:=-]?\s*/i, "")
    .trim()
}

function cleanBulletDescription(raw: unknown): string {
  const joined = Array.isArray(raw)
    ? raw.map((x) => String(x ?? "")).join("\n")
    : raw
      ? String(raw)
      : ""
  if (!joined.trim()) return ""
  return joined
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim().replace(/^[•●▪▸►\-*–—]\s+/, "").replace(/^[•●▪▸►]\s*/, "").trim())
    .filter(Boolean)
    .join("\n")
}

function normalizeTechnologies(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .flatMap((x) => String(x ?? "").split(/[,;]+/))
      .map((s) => s.trim())
      .filter(Boolean)
  }
  if (typeof raw === "string") {
    return raw
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return []
}

const PLACEHOLDER_URL_RE =
  /^(?:portfolio\s*link|link\s*portofolio|project\s*link|link\s*proyek|github\s*link|linkedin\s*link|live\s*demo|demo\s*link|url|link|website|n\/a|none|-|—)$/i

function cleanUrlField(raw: unknown): string {
  const s = String(raw ?? "").trim()
  if (!s || PLACEHOLDER_URL_RE.test(s)) return ""
  // Reject multi-word label strings with no URL/domain characters
  if (/\s/.test(s) && !/^https?:\/\//i.test(s)) return ""
  return s
}

export function normalizeResumeData(r: any): ResumeData {
  const p = r?.personalInfo || {}
  const legacyCerts: string[] = toArray<any>(r?.certifications).map((c) => typeof c === "string" ? c.trim() : String(c?.name || c?.title || "").trim()).filter(Boolean)
  const legacyAch: string[] = toArray<any>(r?.achievements).map((a) => typeof a === "string" ? a.trim() : String(a?.name || a?.title || a?.description || "").trim()).filter(Boolean)
  const toAward = (a: any) => {
    if (typeof a === "string") {
      return { id: `aw_${Math.random().toString(36).slice(2, 8)}`, title: a.trim(), organizer: "", month: "", year: "" }
    }
    const { month, year } = parseAwardMonthYear(a)
    return {
      id: a?.id || `aw_${Math.random().toString(36).slice(2, 8)}`,
      title: String(a?.title || a?.name || "").trim(),
      organizer: String(a?.organizer || a?.issuer || "").trim(),
      year,
      month,
    }
  }
  const rawAwards = toArray<any>(r?.awards)
  let awards: Array<{ id: string; title: string; organizer: string; month: string; year: string }>
  if (rawAwards.some((a) => typeof a === "object" && (a?.title || a?.name))) {
    awards = rawAwards.map(toAward).filter((a) => a.title)
  } else {
    // Migrasi format lama (string gabungan sertifikasi+pencapaian): yang sama
    // persis dengan daftar sertifikasi dikembalikan ke certifications.
    const certSet = new Set(legacyCerts.map((c) => c.trim().toLowerCase()))
    const strings = rawAwards.map((a) => typeof a === "string" ? a : String(a?.name || a?.title || "")).map((s) => s.trim()).filter(Boolean)
    const source = strings.length > 0 ? strings : legacyAch
    awards = source.filter((s) => !certSet.has(s.trim().toLowerCase())).map((s) => toAward(s))
  }
  const legacySkills = toArray(r?.skills).map((s: any) => {
    if (typeof s === "string") {
      return {
        id: `sk_${Math.random().toString(36).slice(2, 8)}`,
        name: s.trim(),
        level: "intermediate" as const,
      }
    }
    return {
      id: s?.id || `sk_${Math.random().toString(36).slice(2, 8)}`,
      name: String(s?.name || "").trim(),
      level: ["beginner", "intermediate", "advanced", "expert"].includes(s?.level) ? s.level : "intermediate",
    }
  }).filter((s) => s.name)
  const groupsRaw = toArray<any>(r?.skillGroups)
  const skillGroups = groupsRaw.map((g: any) => {
    if (typeof g === "string") {
      return { id: `sg_${Math.random().toString(36).slice(2, 8)}`, title: "", items: [g.trim()].filter(Boolean) }
    }
    const items = Array.isArray(g?.items)
      ? g.items.map((x: any) => String(x ?? "").trim()).filter(Boolean)
      : typeof g?.items === "string"
        ? String(g.items).split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)
        : []
    return {
      id: g?.id || `sg_${Math.random().toString(36).slice(2, 8)}`,
      title: String(g?.title || g?.category || g?.name || "").trim(),
      items,
    }
  }).filter((g) => g.title || g.items.length > 0)
  const skillGroupsFinal = skillGroups.length > 0
    ? skillGroups
    : legacySkills.length > 0
      ? [{ id: `sg_${Math.random().toString(36).slice(2, 8)}`, title: "", items: legacySkills.map((s) => s.name) }]
      : []
  const education: ResumeEducation[] = toArray(r?.education).map((e: any) => ({
    id: e?.id || `edu_${Math.random().toString(36).slice(2, 8)}`,
    institution: String(e?.institution || "").trim(),
    degree: String(e?.degree || "").trim(),
    field: String(e?.field || "").trim(),
    startDate: normalizeDateField(e?.startDate).value,
    endDate: normalizeDateField(e?.endDate).value,
    gpa: cleanGpaField(e?.gpa),
    level: e?.level === "school" ? "school" : e?.level === "univ" ? "univ" : undefined,
    thesisTitle: String(e?.thesisTitle || "").trim(),
    thesisDescription: cleanBulletDescription(e?.thesisDescription),
    researchTitle: String(e?.researchTitle || "").trim(),
    researchDescription: cleanBulletDescription(e?.researchDescription),
  }))
  const research: ResumeResearch[] = toArray(r?.research).map((e: any) => {
    const startNorm = normalizeDateField(e?.startDate)
    const endNorm = normalizeDateField(e?.endDate)
    return {
      id: e?.id || `rs_${Math.random().toString(36).slice(2, 8)}`,
      title: String(e?.title || e?.name || "").trim(),
      status: String(e?.status || "").trim(),
      organization: String(e?.organization || e?.institution || e?.lab || "").trim(),
      location: String(e?.location || "").trim(),
      startDate: startNorm.value,
      endDate: endNorm.value,
      current: Boolean(e?.current) || endNorm.isCurrent,
      description: cleanBulletDescription(e?.description),
    }
  })
  // Migrasi sekali jalan: riset lama yang masih nempel di education dipindah
  // ke section research mandiri lalu dikosongkan, agar tidak tampil ganda.
  // Persist-nya ikut saat state yang sudah dinormalisasi disimpan kembali.
  if (research.length === 0) {
    for (const e of education) {
      if ((e.researchTitle ?? "").trim() || (e.researchDescription ?? "").trim()) {
        research.push({
          id: `rs_${Math.random().toString(36).slice(2, 8)}`,
          title: (e.researchTitle ?? "").trim() || "Research",
          status: "",
          organization: e.institution,
          location: "",
          startDate: e.startDate,
          endDate: e.endDate,
          current: false,
          description: e.researchDescription ?? "",
        })
        e.researchTitle = ""
        e.researchDescription = ""
      }
    }
  }
  return {
    personalInfo: {
      fullName: String(p.fullName || r?.fullName || "").trim(),
      headline: String(p.headline || r?.headline || "").trim(),
      email: String(p.email || r?.email || "").trim(),
      phone: cleanPhoneField(p.phone || r?.phone),
      location: String(p.location || r?.location || "").trim(),
      linkedin: cleanUrlField(p.linkedin || r?.linkedin),
      portfolio: cleanUrlField(p.portfolio || r?.portfolio),
      github: cleanUrlField(p.github || r?.github),
      photo: p.photo ? String(p.photo) : undefined,
    },
    summary: typeof r?.summary === "string" ? r.summary.trim() : (Array.isArray(r?.summary) ? r.summary.join("\n").trim() : ""),
    experiences: toArray(r?.experiences).map((e: any) => {
      const startNorm = normalizeDateField(e?.startDate)
      const endNorm = normalizeDateField(e?.endDate)
      return {
        id: e?.id || `exp_${Math.random().toString(36).slice(2, 8)}`,
        company: String(e?.company || e?.organization || "").trim(),
        position: String(e?.position || e?.role || "").trim(),
        location: String(e?.location || "").trim(),
        startDate: startNorm.value,
        endDate: endNorm.value,
        current: Boolean(e?.current) || endNorm.isCurrent,
        description: cleanBulletDescription(e?.description),
      }
    }),
    organizations: toArray(r?.organizations).map((e: any) => {
      const startNorm = normalizeDateField(e?.startDate)
      const endNorm = normalizeDateField(e?.endDate)
      return {
        id: e?.id || `org_${Math.random().toString(36).slice(2, 8)}`,
        organization: String(e?.organization || e?.company || "").trim(),
        position: String(e?.position || e?.role || "").trim(),
        location: String(e?.location || "").trim(),
        startDate: startNorm.value,
        endDate: endNorm.value,
        current: Boolean(e?.current) || endNorm.isCurrent,
        description: cleanBulletDescription(e?.description),
      }
    }),
    education,
    research,
    skills: legacySkills,
    skillGroups: skillGroupsFinal,
    projects: toArray(r?.projects).map((p: any) => {
      if (typeof p === "string") {
        return {
          id: `proj_${Math.random().toString(36).slice(2, 8)}`,
          name: p.trim(),
          description: "",
          url: "",
          technologies: [],
        }
      }
      return {
        id: p?.id || `proj_${Math.random().toString(36).slice(2, 8)}`,
        name: String(p?.name || "").trim(),
        description: cleanBulletDescription(p?.description),
        url: cleanUrlField(p?.url),
        technologies: normalizeTechnologies(p?.technologies),
      }
    }),
    certifications: legacyCerts,
    achievements: legacyAch,
    awards,
    languages: toArray<any>(r?.languages).map((l) => typeof l === "string" ? l.trim() : String(l?.name || l?.language || "").trim()).filter(Boolean),
  }
}

async function extractJsonFromLLM<T>(
  prompt: string,
  systemPrompt: string,
  config: ApiConfig,
  options?: CallLLMOptions,
): Promise<T> {
  const rawResult = await callLLM(prompt, systemPrompt, config, {
    ...options,
    jsonMode: options?.jsonMode ?? true,
  })

  // Strip reasoning / thought tags from reasoning models (e.g. DeepSeek R1, QwQ, etc.)
  const result = rawResult.replace(/<think>[\s\S]*?<\/think>/gi, "").trim()

  const strategies: string[] = []

  // Strategy 1: Find markdown code block with json or anything inside
  const codeBlock = result.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (codeBlock) strategies.push(codeBlock[1].trim())

  // Strategy 2: Find outermost balanced { ... } block
  let depth = 0
  let start = -1
  for (let i = 0; i < result.length; i++) {
    if (result[i] === "{") {
      if (depth === 0) start = i
      depth++
    } else if (result[i] === "}") {
      depth--
      if (depth === 0 && start >= 0) {
        strategies.push(result.slice(start, i + 1).trim())
        break
      }
    }
  }

  // Strategy 3: Find any greedy { ... }
  const outerBrace = result.match(/(\{[\s\S]*\})/)
  if (outerBrace) strategies.push(outerBrace[1].trim())

  // Strategy 4: Use the whole cleaned response
  strategies.push(result.trim())

  // Try each strategy
  for (const s of strategies) {
    if (!s) continue
    const parsed = tryParseJson<T>(s)
    if (parsed) return parsed
  }

  throw new Error(`Gagal parse JSON dari respons AI. Coba generate ulang.\n\nResponse: ${result.slice(0, 200)}`)
}

function parseJobFromUrl(url: string, title: string): { companyName: string; position: string } {
  let companyName = ""
  let position = ""

  // Try title first: "Officer Development Program 2026 | PT Bank Mandiri (Persero), Tbk."
  if (title) {
    const parts = title.split("|").map((s) => s.trim())
    if (parts.length >= 2) {
      position = parts[0].trim()
      companyName = parts[1].trim()
    } else {
      position = title
    }
  }

  // Fallback: parse URL path
  if (!companyName || !position) {
    try {
      const path = new URL(url).pathname.replace(/\/$/, "").split("/").filter(Boolean)
      // Remove known prefixes like "jobs", "career", "position", etc.
      const segments = path.filter((s) => !/^(jobs|career|careers|position|job|apply|id)$/i.test(s))
      if (segments.length >= 2) {
        const companySeg = segments[0]
        const positionSeg = segments[1]
        companyName = companyName || companySeg
          .split("-")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ")
          .replace(/Pt /i, "PT ")
          .replace(/Tbk\b/i, "(Persero) Tbk")
        position = position || positionSeg
          .split("-")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ")
      }
    } catch {}
  }

  return { companyName, position }
}

const STRONG_JOB_SECTION_RE =
  /(?:kualifikasi|persyaratan|tanggung\s+jawab|deskripsi\s+pekerjaan|key\s+requirements?|qualifications?|responsibilities|job\s+description|what\s+you(?:'ll|\s+will)\s+do|who\s+you\s+are|skills?\s+required|pengalaman\s+(?:kerja|minimal)|pendidikan\s+minimal)/gi

const SECONDARY_JOB_SIGNAL_RE =
  /(?:experience\s+(?:with|in)|proficient\s+in|bachelor|diploma|full[- ]time|contract|internship|magang|penempatan|salary|gaji|keterampilan|kemampuan|menguasai)/gi

function hasRealJobContent(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed.length < 250) return false
  const strongMatches = new Set(
    (trimmed.match(STRONG_JOB_SECTION_RE) || []).map((m) => m.toLowerCase().trim()),
  )
  if (strongMatches.size >= 2) return true
  const secondaryMatches = new Set(
    (trimmed.match(SECONDARY_JOB_SIGNAL_RE) || []).map((m) => m.toLowerCase().trim()),
  )
  return (strongMatches.size >= 1 && trimmed.length >= 350) || (strongMatches.size >= 1 && secondaryMatches.size >= 2)
}

export async function analyzeJobPosting(url: string): Promise<JobPosting & { rawText: string }> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  let pageText = ""
  let jsonLd: any = null
  let pageTitle = ""
  let lastError = ""
  let blockedFromCrawl = false

  // Step 1: Fetch URL content via multi-strategy crawler
  try {
    const proxyRes = await fetch("/api/fetch-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(75_000),
    })
    if (!proxyRes.ok) {
      const errData = await proxyRes.json().catch(() => ({}))
      throw new Error(errData.error || `Fetch failed: ${proxyRes.status}`)
    }
    const data = await proxyRes.json()
    pageText = data.text || ""
    jsonLd = data.jsonLd
    pageTitle = data.title || ""
    blockedFromCrawl = data.blocked === true
  } catch (e: any) {
    lastError = e?.message || "fetch-url gagal"
  }

  if (!jsonLd && (blockedFromCrawl || pageText.trim().length < 200)) {
    const host = (() => { try { return new URL(url).hostname } catch { return url } })()
    throw new Error(
      `Gagal mengambil isi lowongan dari ${host}${lastError ? ` (${lastError})` : ""}. ` +
      `Situs ini memakai proteksi Cloudflare/bot atau merender konten lewat JavaScript. ` +
      `Solusi pasti: buka lowongannya di browser, salin deskripsinya, lalu gunakan tab "Tempel Teks".`,
    )
  }

  // Step 2: If JSON-LD found, use it directly
  if (jsonLd) {
    const job = jsonLd["@type"] === "JobPosting" ? jsonLd : jsonLd["@graph"]?.find((g: any) => g["@type"] === "JobPosting")
    if (job) {
      const extractArray = (val: any): string[] => {
        if (!val) return []
        if (typeof val === "string") return [val]
        if (Array.isArray(val)) return val.map((v) => typeof v === "string" ? v : v.name || v.description || "").filter(Boolean)
        if (typeof val === "object") return [val.name || val.description || ""].filter(Boolean)
        return []
      }
      const desc = job.description || ""
      const descText = desc.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()

      const extractBenefits = (val: any): string[] => {
        if (!val) return []
        if (typeof val === "string") return val.split(",").map((s: string) => s.trim()).filter(Boolean)
        if (Array.isArray(val)) return val.map((v: any) => typeof v === "string" ? v : v.name || v.description || "").filter(Boolean)
        return []
      }

      return {
        url,
        source: detectJobSource(url),
        companyName: job.hiringOrganization?.name || "Unknown Company",
        position: job.title || "Unknown Position",
        location: job.jobLocation?.address?.addressLocality
          ? `${job.jobLocation.address.addressLocality}, ${job.jobLocation.address?.addressCountry || ""}`
          : (typeof job.jobLocation === "string" ? job.jobLocation : ""),
        description: descText.slice(0, 5000),
        keyRequirements: extractArray(job.qualifications),
        preferredQualifications: extractArray(job.educationRequirements),
        responsibilities: extractArray(job.responsibilities),
        benefits: extractBenefits(job.jobBenefits || job.benefits),
        jobStreams: [],
        educationRequirements: extractArray(job.educationRequirements),
        rawText: pageText.slice(0, 5000),
      }
    }
  }

  // Step 3: Extract structured fields via AI ONLY when page text actually contains real job content
  const { companyName: urlCompany, position: urlPosition } = parseJobFromUrl(url, pageTitle)
  let aiError: string | null = null

  if (hasRealJobContent(pageText)) {
    const { systemPrompt, prompt } = buildJobExtractionPrompt({
      rawText: pageText,
      url,
      pageTitle,
    })

    try {
      const parsed = await extractJsonFromLLM<Partial<JobPosting>>(prompt, systemPrompt, config, {
        temperature: 0.05,
        jsonMode: true,
      })
      return {
        url,
        source: detectJobSource(url),
        companyName: parsed.companyName || urlCompany || "Unknown Company",
        position: parsed.position || urlPosition || "Unknown Position",
        location: parsed.location || "",
        description: parsed.description || "",
        keyRequirements: toArray<string>(parsed.keyRequirements).map(String).filter(Boolean),
        preferredQualifications: toArray<string>(parsed.preferredQualifications).map(String).filter(Boolean),
        responsibilities: toArray<string>(parsed.responsibilities).map(String).filter(Boolean),
        benefits: toArray<string>(parsed.benefits).map(String).filter(Boolean),
        jobStreams: normalizeJobStreams(parsed.jobStreams),
        educationRequirements: toArray<string>(parsed.educationRequirements).map(String).filter(Boolean),
        rawText: pageText.slice(0, 20000),
      }
    } catch (err: any) {
      aiError = err?.message || "AI extraction failed"
    }
  }

  // Deterministic URL/title fallback WITHOUT LLM fabrication: never invent
  // requirements or responsibilities when the crawled page lacks real JD text.
  if (aiError && !urlCompany && !urlPosition) {
    throw new Error(`Gagal mengekstrak data lowongan via AI (${aiError}). Pastikan API Key aktif atau gunakan tab "Tempel Teks".`)
  }

  return {
    url,
    source: detectJobSource(url),
    companyName: urlCompany || "Unknown Company",
    position: urlPosition || "Unknown Position",
    location: "",
    description: "",
    keyRequirements: [],
    preferredQualifications: [],
    responsibilities: [],
    benefits: [],
    jobStreams: [],
    educationRequirements: [],
    rawText: pageText.slice(0, 20000),
  }
}

export async function analyzeJobText(text: string): Promise<JobPosting & { rawText: string }> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  if (!text || text.trim().length < 10) {
    throw new Error("Teks terlalu pendek.")
  }

  const { systemPrompt, prompt } = buildJobExtractionPrompt({ rawText: text })
  const parsed = await extractJsonFromLLM<Partial<JobPosting>>(prompt, systemPrompt, config, {
    temperature: 0.05,
    jsonMode: true,
  })
  return {
    url: "",
    source: "other" as const,
    companyName: parsed.companyName || "Unknown Company",
    position: parsed.position || "Unknown Position",
    location: parsed.location || "",
    description: parsed.description || text.slice(0, 1500),
    keyRequirements: toArray<string>(parsed.keyRequirements).map(String).filter(Boolean),
    preferredQualifications: toArray<string>(parsed.preferredQualifications).map(String).filter(Boolean),
    responsibilities: toArray<string>(parsed.responsibilities).map(String).filter(Boolean),
    benefits: toArray<string>(parsed.benefits).map(String).filter(Boolean),
    jobStreams: normalizeJobStreams(parsed.jobStreams),
    educationRequirements: toArray<string>(parsed.educationRequirements).map(String).filter(Boolean),
    rawText: text.slice(0, 20000),
  }
}

export async function extractKeyPoints(jobPosting: JobPosting): Promise<{ critical: string[]; important: string[]; niceToHave: string[] }> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  const { systemPrompt, prompt } = buildKeyPointsPrompt(jobPosting)
  const result = await extractJsonFromLLM<{ critical?: string[]; important?: string[]; niceToHave?: string[] }>(
    prompt,
    systemPrompt,
    config,
    { temperature: 0.05, jsonMode: true },
  )
  return {
    critical: toArray<string>(result?.critical).map(String).filter(Boolean),
    important: toArray<string>(result?.important).map(String).filter(Boolean),
    niceToHave: toArray<string>(result?.niceToHave).map(String).filter(Boolean),
  }
}

export async function analyzeATS(resume: ResumeData, jobPosting: JobPosting, lang: "id" | "en" = "id"): Promise<ATSAnalysis> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  const exclude = excludeTerms(jobPosting)
  const baseline = computeDeterministicAts(resume, jobPosting, lang)
  const { systemPrompt, prompt } = buildAtsAnalysisPrompt(resume, jobPosting, lang, baseline)

  let parsed: any = null
  try {
    parsed = await extractJsonFromLLM<Partial<ATSAnalysis>>(prompt, systemPrompt, config, {
      temperature: 0.1,
      jsonMode: true,
    })
  } catch {
    return verifyAtsAnalysisAgainstSource(baseline, resume, jobPosting)
  }

  const unwrapped =
    parsed?.analysis && typeof parsed.analysis === "object"
      ? parsed.analysis
      : parsed?.result && typeof parsed.result === "object"
        ? parsed.result
        : parsed?.data && typeof parsed.data === "object"
          ? parsed.data
          : parsed

  const normalized = normalizeAtsAnalysis(unwrapped, exclude)
  const verified = verifyAtsAnalysisAgainstSource(normalized, resume, jobPosting)
  return blendWithDeterministic(verified, baseline, resume, jobPosting)
}

// ---------- Deterministic ATS baseline (tanpa LLM) ----------

function excludeTerms(jobPosting: JobPosting): Set<string> {
  let host = ""
  try { host = jobPosting.url ? new URL(jobPosting.url).hostname : "" } catch {}
  return buildExclusionTerms(jobPosting.companyName, jobPosting.location, host)
}

function clampScore(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0
  return Math.max(0, Math.min(100, Math.round(n)))
}

function computeDeterministicAts(resume: ResumeData, jobPosting: JobPosting, lang: "id" | "en" = "id"): ATSAnalysis {
  const exclude = excludeTerms(jobPosting)
  const resumeText = flattenResumeText(resume)
  const jobText = flattenJobText(jobPosting)

  const resumeTokenSet = new Set(extractMeaningfulTokens(resumeText))
  const jobKeywords = extractDistinctKeywords(jobText, exclude, 30)

  const matchedKeywords = jobKeywords.filter((kw) => resumeTokenSet.has(kw))
  const missingKeywords = jobKeywords.filter((kw) => !resumeTokenSet.has(kw))
  const keywordMatch =
    jobKeywords.length > 0
      ? clampScore((matchedKeywords.length / jobKeywords.length) * 100)
      : 0

  const hasSkills =
    (resume.skills?.length || 0) > 0 ||
    (resume.skillGroups || []).some((g) => (g.items?.length || 0) > 0)
  const sections = [
    !!resume.personalInfo.fullName?.trim() && !!resume.personalInfo.email?.trim(),
    !!resume.summary?.trim(),
    (resume.experiences?.length || 0) > 0 || (resume.projects?.length || 0) > 0,
    (resume.education?.length || 0) > 0,
    hasSkills,
  ]
  const sectionScore = clampScore((sections.filter(Boolean).length / sections.length) * 100)

  const expFields = (resume.experiences || []).flatMap((e) => [
    !!e.position?.trim(),
    !!e.company?.trim(),
    !!(e.startDate?.trim() || e.current),
    !!e.description?.trim(),
  ])
  const formatScore = expFields.length > 0
    ? clampScore((expFields.filter(Boolean).length / expFields.length) * 100)
    : 55

  const wordCount = resumeText.split(/\s+/).filter(Boolean).length
  const lengthScore =
    wordCount === 0
      ? 0
      : wordCount < 200
        ? clampScore((wordCount / 200) * 75)
        : wordCount <= 800
          ? 100
          : clampScore(Math.max(45, 100 - (wordCount - 800) / 18))

  const overallScore = clampScore(
    keywordMatch * 0.45 + sectionScore * 0.25 + formatScore * 0.20 + lengthScore * 0.10,
  )

  const hasMetrics = /\d+(?:[.,]\d+)?\s*(?:%|x|\+|k\b|m\b|rb|ribu|jt|juta|jam|hari|menit|minggu|bulan|orang|klien|cabang|dokumen|proyek|users|clients)/i.test(
    [
      ...(resume.experiences || []).map((e) => e.description),
      ...(resume.projects || []).map((p) => p.description),
    ].join(" "),
  )

  const suggestions: string[] = []
  if (missingKeywords.length > 0) {
    suggestions.push(
      lang === "en"
        ? `Surface matching skills already in your background from these job terms: ${missingKeywords.slice(0, 5).join(", ")}.`
        : `Tampilkan kata kunci lowongan berikut hanya jika memang sesuai pengalaman aslimu: ${missingKeywords.slice(0, 5).join(", ")}.`,
    )
  }
  if (!resume.summary?.trim()) {
    suggestions.push(
      lang === "en"
        ? "Add a concise 2-3 sentence summary stating your actual role background and core tools."
        : "Tambahkan ringkasan profil 2-3 kalimat yang menyebut latar belakang nyata dan keahlian utama.",
    )
  }
  if (!hasMetrics && (resume.experiences?.length || 0) > 0) {
    suggestions.push(
      lang === "en"
        ? "Add real scope, volume, or measurable outcomes to experience bullets where available."
        : "Lengkapi poin pengalaman dengan skala kerja, volume, atau hasil nyata yang bisa dipertanggungjawabkan.",
    )
  }
  if (wordCount > 0 && wordCount < 200) {
    suggestions.push(
      lang === "en"
        ? "Your CV is currently brief; expand concrete responsibilities and tools used in your main roles."
        : "Isi CV masih terlalu singkat; jabarkan tugas konkret dan alat kerja yang dipakai pada pengalaman utama.",
    )
  } else if (wordCount > 900) {
    suggestions.push(
      lang === "en"
        ? "Trim older or less relevant bullets so recruiters can scan your key fit within 1-2 pages."
        : "Ringkas poin yang kurang relevan dengan lowongan agar CV tetap padat dalam 1-2 halaman.",
    )
  }

  const keyPoints = toArray<string>(jobPosting.keyRequirements).slice(0, 8).map((req, i) => {
    const reqTokens = extractMeaningfulTokens(req, exclude)
    const hits = reqTokens.filter((t) => resumeTokenSet.has(t)).length
    const score = reqTokens.length > 0 ? clampScore((hits / reqTokens.length) * 100) : 0
    return {
      text: req,
      importance: (i < 3 ? "critical" : i % 2 === 1 ? "important" : "nice-to-have") as "critical" | "important" | "nice-to-have",
      matched: score >= 50,
      matchScore: score,
    }
  })

  return {
    overallScore,
    keywordMatch,
    formatScore,
    sectionScore,
    lengthScore,
    keyPoints,
    suggestions,
    matchedKeywords: matchedKeywords.slice(0, 12),
    missingKeywords: missingKeywords.slice(0, 12),
  }
}

function blendWithDeterministic(
  analysis: ATSAnalysis,
  baseline: ATSAnalysis,
  resume: ResumeData,
  jobPosting: JobPosting,
): ATSAnalysis {
  const scores = [
    analysis.overallScore,
    analysis.keywordMatch,
    analysis.formatScore,
    analysis.sectionScore,
    analysis.lengthScore,
  ]
  if (scores.every((s) => s === 0)) {
    return verifyAtsAnalysisAgainstSource(
      {
        ...analysis,
        overallScore: baseline.overallScore,
        keywordMatch: baseline.keywordMatch,
        formatScore: baseline.formatScore,
        sectionScore: baseline.sectionScore,
        lengthScore: baseline.lengthScore,
        matchedKeywords: analysis.matchedKeywords.length > 0 ? analysis.matchedKeywords : baseline.matchedKeywords,
        missingKeywords: analysis.missingKeywords.length > 0 ? analysis.missingKeywords : baseline.missingKeywords,
        suggestions: analysis.suggestions.length > 0 ? analysis.suggestions : baseline.suggestions,
        keyPoints: analysis.keyPoints.length > 0 ? analysis.keyPoints : baseline.keyPoints,
      },
      resume,
      jobPosting,
    )
  }

  // Repair individual impossible zero sub-scores when deterministic baseline is clearly positive
  const keywordMatch = analysis.keywordMatch === 0 && baseline.keywordMatch >= 20 ? baseline.keywordMatch : analysis.keywordMatch
  const sectionScore = analysis.sectionScore === 0 && baseline.sectionScore >= 20 ? baseline.sectionScore : analysis.sectionScore
  const formatScore = analysis.formatScore === 0 && baseline.formatScore >= 20 ? baseline.formatScore : analysis.formatScore
  const lengthScore = analysis.lengthScore === 0 && baseline.lengthScore >= 20 ? baseline.lengthScore : analysis.lengthScore

  const matchedKeywords = analysis.matchedKeywords.length > 0 ? analysis.matchedKeywords : baseline.matchedKeywords
  const missingKeywords = analysis.missingKeywords.length > 0 ? analysis.missingKeywords : baseline.missingKeywords
  const suggestions = analysis.suggestions.length > 0 ? analysis.suggestions : baseline.suggestions
  const keyPoints = analysis.keyPoints.length > 0 ? analysis.keyPoints : baseline.keyPoints

  const repaired: ATSAnalysis = {
    ...analysis,
    keywordMatch,
    sectionScore,
    formatScore,
    lengthScore,
    matchedKeywords,
    missingKeywords,
    suggestions,
    keyPoints,
  }
  return verifyAtsAnalysisAgainstSource(repaired, resume, jobPosting)
}

export async function translateResume(resume: ResumeData, targetLang: "id" | "en"): Promise<ResumeData> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  const { systemPrompt, prompt } = buildTranslateResumePrompt(resume, targetLang)
  const parsed = await extractJsonFromLLM<Partial<ResumeData>>(prompt, systemPrompt, config, {
    temperature: 0.15,
    jsonMode: true,
  })
  return preserveTranslationImmutableFields(resume, normalizeResumeData(parsed))
}

export async function optimizeResumeContent(
  resume: ResumeData,
  jobPosting: JobPosting,
  keyPoints: string[],
  lang: "id" | "en" = "id",
  gapKeywords?: string[],
): Promise<{ optimized: ResumeData; changes: string[] }> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  const { systemPrompt, prompt } = buildOptimizeResumePrompt(resume, jobPosting, keyPoints, lang, gapKeywords)
  const parsed = await extractJsonFromLLM<{ optimized?: any; changes?: string[] }>(prompt, systemPrompt, config, {
    temperature: 0.2,
    jsonMode: true,
  })
  const { resume: safeResume, guardedWarnings } = preserveOriginalFacts(
    resume,
    normalizeResumeData(parsed?.optimized),
  )
  if (guardedWarnings.length > 0) {
    console.info("[guardrails] Reverted ungrounded optimizer edits:", guardedWarnings)
  }
  return {
    optimized: safeResume,
    changes: toArray<string>(parsed?.changes)
      .map((c) => scrubSlopFormatting(String(c)))
      .filter(Boolean),
  }
}

export async function generateResumeContent(
  section: string,
  context: string,
  lang: "id" | "en" = "id",
  opts?: { existingText?: string; skills?: string[]; job?: JobPosting | null },
): Promise<string> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  const { systemPrompt, prompt } = buildSectionContentPrompt({
    section,
    context,
    lang,
    existingText: opts?.existingText,
    skills: opts?.skills,
    job: opts?.job,
  })
  const raw = await callLLM(prompt, systemPrompt, config, { temperature: 0.3, jsonMode: false })
  return cleanPlainTextLLMOutput(raw, { bulletLines: true })
}

export async function generateSummary(
  experiences: string,
  skills: string,
  targetRole: string,
  lang: "id" | "en" = "id",
  extraContext?: { resume?: ResumeData; job?: JobPosting | null },
): Promise<string> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  const { systemPrompt, prompt } = buildSummaryPrompt({
    experiences,
    skills,
    targetRole,
    lang,
    resume: extraContext?.resume,
    job: extraContext?.job,
  })
  const raw = await callLLM(prompt, systemPrompt, config, { temperature: 0.3, jsonMode: false })
  return cleanPlainTextLLMOutput(raw)
}

export async function generateCoverLetter(
  resume: ResumeData,
  jobPosting: JobPosting | string | null,
  lang: "id" | "en" = "id",
  existingDraft?: string,
): Promise<string> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  const isJobObj = jobPosting !== null && typeof jobPosting === "object"
  const { systemPrompt, prompt } = buildCoverLetterPrompt({
    resume,
    jobPosting: isJobObj ? jobPosting : null,
    jobContextFallback: typeof jobPosting === "string" ? jobPosting : "",
    lang,
    today: new Date(),
    existingDraft,
  })

  const raw = await callLLM(prompt, systemPrompt, config, { temperature: 0.35, jsonMode: false })
  return cleanPlainTextLLMOutput(raw)
}

export function detectJobSource(url: string): JobPosting["source"] {
  if (/linkedin\.com/i.test(url)) return "linkedin"
  if (/jobstreet\.com/i.test(url)) return "jobstreet"
  if (/glints\.com/i.test(url)) return "glints"
  if (/indeed\.com/i.test(url)) return "company"
  return "other"
}

export async function generateSampleResume(
  jobPosting: JobPosting,
  lang?: "id" | "en",
): Promise<ResumeData> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  const resolvedLang: "id" | "en" =
    lang ?? (typeof window !== "undefined" && safeLocalGet("resume_lang") === "en" ? "en" : "id")
  const { systemPrompt, prompt } = buildSampleResumePrompt(jobPosting, resolvedLang)
  const parsed = await extractJsonFromLLM<Partial<ResumeData>>(prompt, systemPrompt, config, {
    temperature: 0.45,
    jsonMode: true,
  })
  const normalized = normalizeResumeData(parsed)

  // Safety net: ensure sample CV never claims the user already worked at the hiring company
  const targetCompanyNorm = String(jobPosting.companyName || "").trim().toLowerCase()
  const fallbackCompany = resolvedLang === "en" ? "[Previous Company]" : "[Nama Perusahaan Sebelumnya]"

  return {
    ...normalized,
    personalInfo: {
      ...normalized.personalInfo,
      headline: scrubSlopFormatting(normalized.personalInfo.headline || ""),
      photo: "",
    },
    summary: scrubSlopFormatting(normalized.summary),
    experiences: normalized.experiences.map((e) => ({
      ...e,
      company:
        targetCompanyNorm &&
        targetCompanyNorm !== "unknown company" &&
        e.company.trim().toLowerCase() === targetCompanyNorm
          ? fallbackCompany
          : e.company,
      description: scrubSlopFormatting(e.description),
    })),
    organizations: normalized.organizations.map((o) => ({
      ...o,
      description: scrubSlopFormatting(o.description),
    })),
    research: normalized.research.map((r) => ({
      ...r,
      description: scrubSlopFormatting(r.description),
    })),
    projects: normalized.projects.map((p) => ({
      ...p,
      description: scrubSlopFormatting(p.description),
    })),
  }
}

export async function extractResumeFromCvText(cvText: string): Promise<ResumeData> {
  const config = getApiConfig()
  if (!config) throw new Error(API_NOT_CONFIGURED_ERROR)

  const { systemPrompt, prompt } = buildCvExtractionPrompt(cvText)
  const parsed = await extractJsonFromLLM<Partial<ResumeData>>(prompt, systemPrompt, config, {
    temperature: 0.05,
    jsonMode: true,
  })
  return normalizeResumeData(parsed)
}
