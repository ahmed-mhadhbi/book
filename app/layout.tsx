import type { Metadata } from 'next';
import { site } from '@/lib/site';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@fontsource/instrument-serif/400-italic.css';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: site.url ? new URL(site.url) : process.env.VERCEL_PROJECT_PRODUCTION_URL ? new URL('https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL) : new URL('http://localhost:3000'),
  title: site.title,
  description: site.description,
  openGraph: { title: site.title, description: site.description, type: 'website', siteName: site.name,
    images: [{ url:'/flight/social.jpg',width:1200,height:630,alt:'KairoDev with a private jet flying above the clouds' }] },
  twitter: { card: 'summary_large_image', title: site.title, description: site.description, images:['/flight/social.jpg'] },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
