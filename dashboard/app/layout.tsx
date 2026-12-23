import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Flood early warning — Sri Lanka",
  description: "Live flood predictions for six Sri Lankan river basins",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
