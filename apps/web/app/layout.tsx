import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "IT Helpdesk",
  description: "IT ticket management"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
