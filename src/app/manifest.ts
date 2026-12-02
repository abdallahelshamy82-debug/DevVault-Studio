import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DevVault Studio",
    short_name: "DevVault",
    description:
      "Offline-first REST API runner, Zero-Knowledge AES-256-GCM .env vault, 6-language codegen & JWT/HMAC/RSA crypto workbench.",
    start_url: "/",
    display: "standalone",
    background_color: "#09090e",
    theme_color: "#6366f1",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
