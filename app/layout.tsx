import type { Metadata } from "next";
import "govuk-frontend/dist/govuk/govuk-frontend.min.css";
import "@ministryofjustice/frontend/moj/moj-frontend.min.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Health Protection Workspace",
  description:
    "Coordinate health protection work, ownership and follow-up across your team.",
  robots: { index: false, follow: false },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
