import type { Metadata, Viewport } from 'next';
import './globals.css';
import Navigation from '@/components/Navigation';
import Footer from '@/components/Footer';
import AIWidget from '@/components/AIWidget';

export const metadata: Metadata = {
  title: 'TechPortal - 个人技术门户与智能 AI 助手',
  description: '个人技术项目展示与博客平台，集成本地 Markdown 内容库、多供应商 AI 助手和页面级 RAG 问答。',
  keywords: ['个人门户', '项目展示', '技术博客', 'React', 'Next.js', 'AI', 'RAG'],
  authors: [{ name: 'TechPortal' }],
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

const themeInitScript = `
  (function () {
    try {
      var storedTheme = window.localStorage.getItem('theme');
      var theme = storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : 'dark';
      document.documentElement.setAttribute('data-theme', theme);
      document.documentElement.style.colorScheme = theme;
      document.cookie = 'theme=' + theme + '; Path=/; Max-Age=31536000; SameSite=Lax';
    } catch (error) {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.documentElement.style.colorScheme = 'dark';
    }
  })();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" data-theme="dark" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/favicon.ico" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <Navigation />
        <main style={{ minHeight: 'calc(100vh - 350px)', paddingTop: 'var(--header-height)' }}>
          {children}
        </main>
        <AIWidget />
        <Footer />
      </body>
    </html>
  );
}
