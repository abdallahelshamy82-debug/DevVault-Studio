import { ImageResponse } from "next/og";

export const runtime = "edge";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "DevVault Studio — API Runner, AES-256 Secrets Vault & Crypto Workbench";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          background:
            "radial-gradient(circle at 80% 20%, rgba(139, 92, 246, 0.28), transparent 45%), linear-gradient(135deg, #09090e 0%, #121024 60%, #0b0a14 100%)",
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div
              style={{
                width: "56px",
                height: "56px",
                borderRadius: "14px",
                background: "rgba(99, 102, 241, 0.16)",
                border: "2px solid rgba(129, 140, 248, 0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#f59e0b",
                fontSize: "28px",
                fontWeight: 800,
              }}
            >
              DV
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "30px", fontWeight: 800, letterSpacing: "-0.02em" }}>
                DevVault Studio
              </span>
              <span style={{ fontSize: "16px", color: "#94a3b8" }}>
                by Magixa • devvault.magixa.tech
              </span>
            </div>
          </div>

          <div
            style={{
              padding: "10px 20px",
              borderRadius: "999px",
              border: "1px solid rgba(245, 158, 11, 0.45)",
              background: "rgba(245, 158, 11, 0.14)",
              color: "#fbbf24",
              fontSize: "18px",
              fontWeight: 700,
            }}
          >
            v2.0.0 • Zero-Knowledge
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "980px" }}>
          <div style={{ fontSize: "54px", fontWeight: 800, lineHeight: 1.15 }}>
            API Runner, AES-256-GCM Vault &amp; Crypto Workbench
          </div>
          <div style={{ fontSize: "24px", color: "#cbd5e1", lineHeight: 1.4 }}>
            CORS-free HTTP proxy with SSRF &amp; DNS-rebinding guards, cURL &amp; Postman v2.1
            import, response assertions &amp; diff, 6-language codegen, and JWT RS256/HS256 lab.
          </div>
        </div>

        <div style={{ display: "flex", gap: "14px", flexWrap: "wrap" }}>
          {["AES-256-GCM", "cURL + Postman v2.1", "Diff + Assertions", "JWT RS256/ES256", "Windows .exe"].map(
            (badge) => (
              <div
                key={badge}
                style={{
                  padding: "10px 18px",
                  borderRadius: "10px",
                  background: "rgba(30, 41, 59, 0.72)",
                  border: "1px solid rgba(148, 163, 184, 0.25)",
                  fontSize: "17px",
                  color: "#e2e8f0",
                  fontWeight: 600,
                }}
              >
                {badge}
              </div>
            )
          )}
        </div>
      </div>
    ),
    size
  );
}
