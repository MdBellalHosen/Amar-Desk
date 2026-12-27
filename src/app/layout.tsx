import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/noto-sans-bengali/index.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { ClientSetup } from "@/features/shell/client-setup";
import { asTheme, THEME_COOKIE } from "@/lib/theme";

export const metadata: Metadata = {
  title: { default: "Amar Desk", template: "%s | Amar Desk" },
  description: "ব্যক্তিগত admin software",
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192" }],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "Amar Desk", statusBarStyle: "default" },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f1f5f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1b17" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = asTheme((await cookies()).get(THEME_COOKIE)?.value);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="bn" data-theme={theme}>
      <body className="min-h-dvh antialiased">
        <ClientSetup nonce={nonce} />
        {children}
      </body>
    </html>
  );
}
