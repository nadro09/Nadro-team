import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { LOCALE_COOKIE } from "@/lib/auth";
import { dirFor, type Locale } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "CHWIX AI — Agency Operating System",
  description:
    "Agentic AI operating system for CHWIX Growth Agency: research, leads, CRM, outreach and reporting.",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const jar = await cookies();
  const locale: Locale = jar.get(LOCALE_COOKIE)?.value === "ar" ? "ar" : "en";
  return (
    <html lang={locale} dir={dirFor(locale)} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('chwix-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
