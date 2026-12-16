import { ImageResponse } from "next/og"

export const OG_IMAGE_SIZE = { width: 1200, height: 630 }

export interface OgImageProps {
  title: string
  subtitle: string
  badge?: string
}

export function OgImageContent({ title, subtitle, badge }: OgImageProps) {
  const titleFontSize = title.length <= 14 ? 80 : title.length <= 26 ? 62 : 50

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        padding: "36px 44px",
        backgroundColor: "#F5F7FA",
        color: "#0F1E36",
        fontFamily: "Arial, Helvetica, sans-serif",
      }}
    >
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "34px 48px 30px",
          backgroundColor: "#FFFFFF",
          border: "1px solid #D6E2F0",
          borderRadius: 12,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            paddingBottom: 20,
            borderBottom: "1px solid #D6E2F0",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              fontSize: 30,
              fontWeight: 800,
              letterSpacing: -0.6,
            }}
          >
            <span style={{ color: "#0F1E36" }}>Lolos</span>
            <span style={{ color: "#1565C0" }}>CV</span>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 22,
              fontWeight: 600,
              color: "#5A6B82",
            }}
          >
            Pembuat CV ATS-Friendly
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            paddingTop: 20,
            paddingBottom: 20,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: titleFontSize,
              fontWeight: 800,
              letterSpacing: -1.8,
              lineHeight: 1.12,
              color: "#0F1E36",
            }}
          >
            {title}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 27,
              marginTop: 16,
              color: "#5A6B82",
              lineHeight: 1.38,
            }}
          >
            {subtitle}
          </div>
          {badge ? (
            <div
              style={{
                marginTop: 22,
                display: "flex",
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: 22,
                  fontWeight: 700,
                  backgroundColor: "#E3F2FD",
                  color: "#0D47A1",
                  border: "1px solid #90CAF9",
                  borderRadius: 6,
                  padding: "8px 18px",
                }}
              >
                {badge}
              </div>
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            borderTop: "1px solid #D6E2F0",
            paddingTop: 18,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 23,
              fontWeight: 700,
              color: "#1565C0",
            }}
          >
            loloscvats.web.id
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 21,
              color: "#5A6B82",
            }}
          >
            Dibuat dari data lowongan, bukan template kosong.
          </div>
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
