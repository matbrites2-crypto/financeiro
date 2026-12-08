import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NEXO FINANCE AI",
  description: "Sua inteligência financeira pessoal.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
