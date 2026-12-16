"use client"

import { useState } from "react"
import Link from "next/link"
import { TemplatePreview } from "@/components/features/template-previews"
import type { ResumeTemplate } from "@/types"

const FAN_TEMPLATES: ReadonlyArray<{ key: ResumeTemplate; name: string }> = [
  { key: "corporate", name: "ATS Classic" },
  { key: "professional", name: "ATS + Foto" },
  { key: "creative", name: "Creative" },
  { key: "modern", name: "Modern Minimal" },
]

const FAN_POSES = [
  { x: -42, y: 8, rotate: -11, scale: 0.88, z: 10 },
  { x: -14, y: 2, rotate: -4, scale: 0.95, z: 20 },
  { x: 14, y: 2, rotate: 4, scale: 0.95, z: 20 },
  { x: 42, y: 8, rotate: 11, scale: 0.88, z: 10 },
] as const

function poseTransform(index: number, active: boolean) {
  const pose = FAN_POSES[index]

  if (active) {
    return `translate3d(${pose.x}%, ${pose.y - 4}%, 0) rotate(0deg) scale(1.05)`
  }

  return `translate3d(${pose.x}%, ${pose.y}%, 0) rotate(${pose.rotate}deg) scale(${pose.scale})`
}

export function TemplateFan() {
  const [active, setActive] = useState<number | null>(null)

  return (
    <div className="w-full">
      <div
        className="relative mx-auto aspect-[100/104] w-full max-w-[34rem]"
        role="group"
        aria-label="Pratinjau empat template CV"
        onPointerLeave={() => setActive(null)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setActive(null)
          }
        }}
      >
        {FAN_TEMPLATES.map((template, index) => {
          const isActive = index === active
          const pose = FAN_POSES[index]

          return (
            <div
              key={template.key}
              className="absolute left-[21%] top-[7%] w-[58%] origin-bottom transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
              style={{
                transform: poseTransform(index, isActive),
                zIndex: isActive ? 40 : pose.z,
              }}
            >
              <Link
                href={`/?template=${template.key}#builder`}
                onClick={() => {
                  window.dispatchEvent(
                    new CustomEvent("use_template", { detail: { template: template.key } })
                  )
                }}
                onPointerEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                aria-label={`Pakai template ${template.name}`}
                className="group block rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <TemplatePreview variant={template.key} />
              </Link>
            </div>
          )
        })}
      </div>

      <p className="mt-4 text-center text-xs text-muted-foreground">
        <span className="sm:hidden">Ketuk kartu untuk memakai template.</span>
        <span className="hidden sm:inline">Arahkan kursor ke kartu untuk melihat template lain.</span>
      </p>
    </div>
  )
}
