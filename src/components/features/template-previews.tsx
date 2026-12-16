"use client"

import type { ReactNode } from "react"
import { buildMockSampleResume } from "@/lib/sample-mock"
import { formatResumeDate } from "@/lib/utils"
import type { ResumeTemplate } from "@/types"

const SAMPLE = buildMockSampleResume(null, "id")
const EXPERIENCE = SAMPLE.experiences[0]
const EDUCATION = SAMPLE.education[0]
const SKILLS = (SAMPLE.skillGroups ?? []).flatMap((group) => group.items).slice(0, 6)
const EXPERIENCE_POINTS = String(EXPERIENCE.description ?? "")
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean)
  .slice(0, 2)
const EXPERIENCE_DATE = `${formatResumeDate(EXPERIENCE.startDate)} - ${formatResumeDate(EXPERIENCE.endDate)}`
const EDUCATION_DATE = `${formatResumeDate(EDUCATION.startDate)} - ${formatResumeDate(EDUCATION.endDate)}`
const EDUCATION_META = [EDUCATION.degree, EDUCATION.field].filter(Boolean).join(" ")
const CONTACT = [SAMPLE.personalInfo.location, SAMPLE.personalInfo.phone].filter(Boolean).join(" | ")
const ACCENT = "#059669"
const ACCENT_SOFT = "#ECFDF5"
const ACCENT_BORDER = "#A7F3D0"

function PreviewFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative aspect-[210/297] w-full overflow-hidden rounded-[3px] border border-border bg-white shadow-[0_18px_40px_-24px_rgba(15,30,54,0.42)] transition-colors duration-200 group-hover:border-[#90CAF9]">
      <div aria-hidden="true" className="absolute inset-0 flex flex-col font-sans">
        {children}
      </div>
    </div>
  )
}

function ClassicBody() {
  return (
    <div className="flex flex-1 flex-col px-4 pb-4 text-[7px] leading-[1.45] text-[#374151]">
      <section className="mt-2">
        <h3 className="border-b-2 border-[#9CA3AF] pb-0.5 text-[7px] font-bold uppercase tracking-[0.06em] text-[#111827]">
          Ringkasan
        </h3>
        <p className="mt-1 line-clamp-3 text-justify">{SAMPLE.summary}</p>
      </section>

      <section className="mt-2">
        <h3 className="border-b-2 border-[#9CA3AF] pb-0.5 text-[7px] font-bold uppercase tracking-[0.06em] text-[#111827]">
          Pengalaman
        </h3>
        <div className="mt-1 flex items-start justify-between gap-2">
          <div>
            <p className="font-bold text-[#111827]">{EXPERIENCE.position}</p>
            <p className="italic text-[#6B7280]">{EXPERIENCE.company}</p>
          </div>
          <p className="shrink-0 text-[6px] italic text-[#6B7280]">{EXPERIENCE_DATE}</p>
        </div>
        <ul className="mt-0.5 list-disc space-y-0.5 pl-3">
          {EXPERIENCE_POINTS.map((point) => (
            <li key={point} className="line-clamp-1">{point}</li>
          ))}
        </ul>
      </section>

      <section className="mt-2">
        <h3 className="border-b-2 border-[#9CA3AF] pb-0.5 text-[7px] font-bold uppercase tracking-[0.06em] text-[#111827]">
          Pendidikan
        </h3>
        <div className="mt-1 flex items-start justify-between gap-2">
          <div>
            <p className="font-bold uppercase tracking-[0.04em] text-[#111827]">{EDUCATION.institution}</p>
            <p className="italic text-[#6B7280]">{EDUCATION_META}</p>
          </div>
          <p className="shrink-0 text-[6px] italic text-[#6B7280]">{EDUCATION_DATE}</p>
        </div>
      </section>

      <section className="mt-2">
        <h3 className="border-b-2 border-[#9CA3AF] pb-0.5 text-[7px] font-bold uppercase tracking-[0.06em] text-[#111827]">
          Keahlian
        </h3>
        <p className="mt-1 line-clamp-2">{SKILLS.join(", ")}</p>
      </section>
    </div>
  )
}

function CorporatePreview() {
  return (
    <PreviewFrame>
      <header className="border-b border-[#9CA3AF] px-4 pb-2 pt-4 text-center">
        <p className="text-[16px] font-bold leading-tight tracking-[-0.02em] text-[#111827]">
          {SAMPLE.personalInfo.fullName}
        </p>
        <p className="mt-1 text-[7px] font-semibold uppercase tracking-[0.08em] text-[#4B5563]">
          {SAMPLE.personalInfo.headline}
        </p>
        <p className="mt-1 text-[6px] text-[#6B7280]">{CONTACT}</p>
      </header>
      <ClassicBody />
    </PreviewFrame>
  )
}

function ProfessionalPreview() {
  return (
    <PreviewFrame>
      <header className="flex items-center gap-3 border-b border-[#9CA3AF] px-4 pb-2 pt-4">
        <div className="flex h-[54px] w-[36px] shrink-0 items-center justify-center border border-dashed border-[#9CA3AF] bg-[#F9FAFB] text-[6px] font-semibold text-[#9CA3AF]">
          FOTO
        </div>
        <div className="min-w-0">
          <p className="text-[16px] font-bold leading-tight tracking-[-0.02em] text-[#111827]">
            {SAMPLE.personalInfo.fullName}
          </p>
          <p className="mt-1 text-[7px] font-semibold text-[#374151]">
            {SAMPLE.personalInfo.headline}
          </p>
          <p className="mt-1 text-[6px] text-[#6B7280]">{CONTACT}</p>
        </div>
      </header>
      <ClassicBody />
    </PreviewFrame>
  )
}

function CreativePreview() {
  return (
    <PreviewFrame>
      <header className="px-4 py-3 text-center text-white" style={{ backgroundColor: ACCENT }}>
        <p className="text-[16px] font-bold leading-tight">{SAMPLE.personalInfo.fullName}</p>
        <p className="mt-1 text-[7px] font-semibold opacity-95">{SAMPLE.personalInfo.headline}</p>
        <p className="mt-1 text-[6px] opacity-80">{CONTACT}</p>
      </header>
      <div className="flex flex-1 flex-col px-4 pb-4 text-[7px] leading-[1.45] text-[#374151]">
        <div className="mt-3 rounded-[4px] p-2" style={{ backgroundColor: ACCENT_SOFT }}>
          <p className="line-clamp-3">{SAMPLE.summary}</p>
        </div>

        <section className="mt-2">
          <h3 className="inline-block rounded-[3px] px-1.5 py-0.5 text-[6px] font-bold text-white" style={{ backgroundColor: ACCENT }}>
            Pengalaman
          </h3>
          <div className="mt-1.5 rounded-[4px] border p-2" style={{ borderColor: ACCENT_BORDER, backgroundColor: ACCENT_SOFT }}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-[#111827]">{EXPERIENCE.position}</p>
                <p className="text-[6px] text-[#6B7280]">{EXPERIENCE.company}</p>
              </div>
              <p className="shrink-0 text-[6px] text-[#6B7280]">{EXPERIENCE_DATE}</p>
            </div>
            <ul className="mt-1 list-disc space-y-0.5 pl-3">
              {EXPERIENCE_POINTS.map((point) => (
                <li key={point} className="line-clamp-1">{point}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mt-2">
          <h3 className="inline-block rounded-[3px] px-1.5 py-0.5 text-[6px] font-bold text-white" style={{ backgroundColor: ACCENT }}>
            Pendidikan
          </h3>
          <div className="mt-1.5 rounded-[4px] border border-border p-2">
            <p className="font-bold text-[#111827]">{EDUCATION.institution}</p>
            <p className="text-[6px] text-[#6B7280]">{EDUCATION_META}</p>
            <p className="text-[6px] text-[#6B7280]">{EDUCATION_DATE}</p>
          </div>
        </section>

        <section className="mt-2">
          <h3 className="inline-block rounded-[3px] px-1.5 py-0.5 text-[6px] font-bold text-white" style={{ backgroundColor: ACCENT }}>
            Keahlian
          </h3>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {SKILLS.map((skill) => (
              <span
                key={skill}
                className="rounded-full border px-1.5 py-0.5 text-[5.5px] font-medium"
                style={{ borderColor: ACCENT_BORDER, backgroundColor: ACCENT_SOFT }}
              >
                {skill}
              </span>
            ))}
          </div>
        </section>
      </div>
    </PreviewFrame>
  )
}

function ModernPreview() {
  return (
    <PreviewFrame>
      <header className="border-b-2 px-4 pb-2 pt-4" style={{ borderBottomColor: ACCENT }}>
        <p className="text-[16px] font-light leading-tight tracking-[-0.02em] text-[#111827]">
          {SAMPLE.personalInfo.fullName}
        </p>
        <p className="mt-1 text-[7px] font-semibold tracking-[0.04em]" style={{ color: ACCENT }}>
          {SAMPLE.personalInfo.headline}
        </p>
        <p className="mt-1 text-[6px] text-[#6B7280]">{CONTACT}</p>
      </header>
      <div className="flex flex-1 flex-col px-4 pb-4 text-[7px] leading-[1.45] text-[#374151]">
        <section className="mt-3">
          <h3 className="text-[6.5px] font-bold uppercase tracking-[0.18em]" style={{ color: ACCENT }}>
            Tentang Saya
          </h3>
          <p className="mt-1 line-clamp-2 text-justify">{SAMPLE.summary}</p>
        </section>

        <section className="mt-2">
          <h3 className="text-[6.5px] font-bold uppercase tracking-[0.18em]" style={{ color: ACCENT }}>
            Pengalaman
          </h3>
          <div className="relative mt-1.5 pl-3">
            <span className="absolute bottom-1 left-[2px] top-1 w-px" style={{ backgroundColor: ACCENT_BORDER }} aria-hidden="true" />
            <span className="absolute left-0 top-1 h-1.5 w-1.5 rounded-full border border-white" style={{ backgroundColor: ACCENT }} aria-hidden="true" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-[#111827]">{EXPERIENCE.position}</p>
                <p className="text-[6px] text-[#6B7280]">{EXPERIENCE.company}</p>
              </div>
              <p className="shrink-0 text-[6px] text-[#6B7280]">{EXPERIENCE_DATE}</p>
            </div>
            <p className="mt-1 line-clamp-2">{EXPERIENCE_POINTS[0]}</p>
          </div>
        </section>

        <section className="mt-2">
          <h3 className="text-[6.5px] font-bold uppercase tracking-[0.18em]" style={{ color: ACCENT }}>
            Pendidikan
          </h3>
          <div className="mt-1.5 flex items-start justify-between gap-2 border-b border-[#E5E7EB] pb-1.5">
            <div>
              <p className="font-semibold text-[#111827]">{EDUCATION.institution}</p>
              <p className="text-[6px] text-[#6B7280]">{EDUCATION_META}</p>
            </div>
            <p className="shrink-0 text-[6px] text-[#6B7280]">{EDUCATION_DATE}</p>
          </div>
        </section>

        <section className="mt-2">
          <h3 className="text-[6.5px] font-bold uppercase tracking-[0.18em]" style={{ color: ACCENT }}>
            Keahlian
          </h3>
          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1">
            {SKILLS.map((skill) => (
              <span key={skill} className="flex items-center gap-1 text-[6px]">
                <span className="inline-block h-0.5 w-0.5 rounded-full" style={{ backgroundColor: ACCENT }} aria-hidden="true" />
                {skill}
              </span>
            ))}
          </div>
        </section>
      </div>
    </PreviewFrame>
  )
}

export function TemplatePreview({ variant }: { variant: ResumeTemplate }) {
  if (variant === "professional") return <ProfessionalPreview />
  if (variant === "creative") return <CreativePreview />
  if (variant === "modern") return <ModernPreview />
  return <CorporatePreview />
}
