import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DeGolyer ES Game Studio | Dallas ISD",
  description: "Play Sudoku, Dots & Boxes, and Connect Four. Earn coins, customize your block buddy, and discover your next classroom challenge.",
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
