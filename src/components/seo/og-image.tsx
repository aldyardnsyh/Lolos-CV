import { ImageResponse } from "next/og"

export const OG_IMAGE_SIZE = { width: 1200, height: 630 }

export interface OgImageProps {
  title: string
  subtitle: string
  badge?: string
}

// Komponen bersama untuk OG image: dipakai opengraph-image.tsx root dan
// og-image per halaman konten. Semua container multi-child memakai display: flex
// agar aman di renderer Satori (next/og).
export function OgImageContent({ title, subtitle, badge }: OgImageProps) {
  const titleFontSize = title.length <= 14 ? 84 : title.length <= 26 ? 64 : 52

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "56px 72px",
        backgroundColor: "#172c4f",
        color: "#ffffff",
        fontFamily: "Arial, Helvetica, sans-serif",
      }}
    >
      {/* Brand header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            fontSize: 30,
            fontWeight: 800,
            letterSpacing: -0.5,
          }}
        >
          <span style={{ color: "#ffffff" }}>Lolos</span>
          <span style={{ color: "#93c5fd" }}>CV</span>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 22,
            fontWeight: 600,
            color: "#cbd5e1",
          }}
        >
          Pembuat CV ATS-Friendly
        </div>
      </div>

      {/* Main title, subtitle, and badge */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: titleFontSize,
            fontWeight: 800,
            letterSpacing: -1.5,
            lineHeight: 1.15,
            color: "#ffffff",
          }}
        >
          {title}
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 30,
            marginTop: 18,
            color: "#e2e8f0",
            lineHeight: 1.35,
          }}
        >
          {subtitle}
        </div>
        {badge ? (
          <div
            style={{
              marginTop: 28,
              display: "flex",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: 24,
                fontWeight: 700,
                backgroundColor: "#dcfce7",
                color: "#14532d",
                borderRadius: 999,
                padding: "10px 26px",
              }}
            >
              {badge}
            </div>
          </div>
        ) : null}
      </div>

      {/* Footer attribution */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          borderTop: "1px solid rgba(255, 255, 255, 0.18)",
          paddingTop: 22,
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 24,
            fontWeight: 700,
            color: "#cbd5e1",
          }}
        >
          loloscvats.web.id
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 22,
            color: "#cbd5e1",
          }}
        >
          Gratis Rp 0 · Tanpa Akun · Tanpa Watermark
        </div>
      </div>
    </div>
  )
}

export function renderOgImage(props: OgImageProps) {
  return new ImageResponse(<OgImageContent {...props} />, {
    ...OG_IMAGE_SIZE,
  })
}
