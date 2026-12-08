import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Resonance — Make sound feel like somewhere",
  description:
    "A living browser music studio. Build a beat, choose your sound world, and let the night take shape.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
