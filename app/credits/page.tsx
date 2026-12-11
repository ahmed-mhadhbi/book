import type { Metadata } from 'next';
import Link from 'next/link';
import { site } from '@/lib/site';

export const metadata: Metadata = { title: 'Credits | KairoDev' };

export default function Credits() {
  return <main className="mx-auto max-w-xl space-y-6 px-6 py-20">
    <Link className="wordmark" href="/">KAIRODEV</Link>
    <h1 className="text-4xl font-semibold tracking-tight">Aircraft credits</h1>
    <p className="leading-relaxed">
      <a className="underline" href={site.aircraft}>Gulfstream G650ER by Luca Martina</a>, licensed under{' '}
      <a className="underline" href={site.license}>CC BY 4.0</a>. Simplified, relit, and optimized by Ahmed Mhadhbi
      .
    </p>
    <Link className="pill" href="/#booking">Back to booking</Link>
  </main>;
}
