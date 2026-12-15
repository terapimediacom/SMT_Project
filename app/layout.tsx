import type { Metadata } from 'next'
import { Geist_Mono, Nunito } from 'next/font/google'
import './globals.css'

const nunito = Nunito({ variable: '--font-nunito', subsets: ['latin', 'latin-ext'] })
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'SMT — Patient Follow-up',
  description: 'Safe Medical Travel patient, visit and commission tracking',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${nunito.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  )
}
