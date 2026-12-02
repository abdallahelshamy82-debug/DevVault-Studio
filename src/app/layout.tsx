import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic, JetBrains_Mono } from "next/font/google";
import { getSiteUrl } from "@/lib/site-url";
import "./globals.css";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-arabic",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "DevVault Studio — API Runner, AES-256 Secrets Vault & Crypto Workbench",
    template: "%s | DevVault Studio",
  },
  description:
    "Offline-first REST API runner with SSRF protection, cURL & Postman v2.1 import/export, response assertions & diff, Zero-Knowledge AES-256-GCM .env vault, 6-language codegen, and JWT/HMAC/RSA crypto lab.",
  keywords: [
    "REST API Runner",
    "cURL Importer",
    "Postman Alternative",
    "AES-256 Secrets Vault",
    "Zero-Knowledge env encryption",
    "JWT Decoder RS256 ES256 HS256",
    "HMAC SHA-256 Generator",
    "Response Diff Assertions",
    "Magixa DevVault",
    "devvault.magixa.tech",
    "تشفير متغيرات .env",
    "مختبر JWT",
  ],
  authors: [{ name: "Magixa", url: "https://magixa.tech" }],
  creator: "Magixa",
  publisher: "Magixa",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "DevVault Studio by Magixa",
    title: "DevVault Studio — API Runner, AES-256 Secrets Vault & Crypto Workbench",
    description:
      "Execute CORS-free REST APIs, run assertions & diffs, import cURL & Postman v2.1, encrypt .env secrets locally with AES-256-GCM, and verify JWTs.",
    locale: "en_US",
    alternateLocale: ["ar_EG"],
  },
  twitter: {
    card: "summary_large_image",
    title: "DevVault Studio — API Runner, AES-256 Vault & Crypto Lab",
    description:
      "Zero-Knowledge AES-256-GCM .env vault, CORS-free API workbench, cURL & Postman v2.1 import, and RS256/ES256/HS256 JWT inspector.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: "/icon.svg",
  },
};

const jsonLdSchema = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "DevVault Studio",
  url: siteUrl,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Web, Windows 10/11",
  inLanguage: ["en", "ar"],
  author: {
    "@type": "Organization",
    name: "Magixa",
    url: "https://magixa.tech",
  },
  description:
    "Offline-first REST API runner, Zero-Knowledge AES-256-GCM Secrets Vault, 6-language codegen, and JWT/HMAC/RSA crypto workbench.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
};

const initPrefsScript = `
(function() {
  try {
    var theme = localStorage.getItem('devvault_theme_v1');
    if (theme === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
    document.documentElement.dir = 'ltr';
    var lang = localStorage.getItem('devvault_lang_v1');
    if (lang === 'ar') {
      document.documentElement.lang = 'ar';
    } else {
      document.documentElement.lang = 'en';
    }
  } catch (e) {
    document.documentElement.classList.add('dark');
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      dir="ltr"
      className={`${ibmPlexArabic.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: initPrefsScript }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdSchema) }}
        />
      </head>
      <body className="font-sans antialiased overflow-hidden bg-canvas text-ink selection:bg-violet-500/25 selection:text-violet-300">
        {children}
      </body>
    </html>
  );
}
