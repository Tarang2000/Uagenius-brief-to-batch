import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "UAgenius · Brief to test batch",
  description: "Prototype: an agent that turns a game UA brief into a test batch of video ads",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased bg-stone-50 text-stone-900">
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto max-w-6xl px-6 py-3 flex items-center gap-3">
            <Link href="/" className="font-semibold tracking-tight">UAgenius</Link>
            <span className="text-sm text-stone-500">Brief → test batch · prototype</span>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
