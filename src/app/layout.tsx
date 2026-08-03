import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Energy Transition Map",
  description: "Interactive asset map for energy sector investing case study",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
