import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HURAI · 매장 인력 운영",
  description: "매출, 근무표, 결원을 관리하는 외식 매장 운영 도구",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" data-theme="light">
      <body>{children}</body>
    </html>
  );
}
