import './globals.css';
import Shell from '@/components/Shell';

export const metadata = { title: 'Ops', robots: { index: false, follow: false } };
export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-zinc-950 text-zinc-100 antialiased">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
