import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ClerkProvider } from "@clerk/nextjs";
import { AIWorkspaceProvider } from "@/components/theme-provider";
import CommandPalette from "@/components/command-palette";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AI Suite 2.0 — Multimodal AI Workspace",
  description:
    "Multi-provider multimodal AI workspace with SSE streaming, Doc RAG, Live Code Sandbox, Agent Workflows, and Model Arena.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="en" className="dark" suppressHydrationWarning>
        <body
          className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
        >
          <AIWorkspaceProvider>
            {children}
            <CommandPalette />
          </AIWorkspaceProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
