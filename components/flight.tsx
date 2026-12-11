'use client';

import dynamic from 'next/dynamic';
import { ArrowDown, Send } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

const Scene = dynamic(() => import('./flight-scene'), { ssr: false });
const chapters = [
  { id: 'idea', label: 'Take off', title: <>It starts with <em>an idea.</em></>, body: "A stunning website. An online store. A powerful application. Whatever you're imagining, we'll find a way to build it." },
  { id: 'possibilities', label: 'The journey', title: <>Beyond <em>the ordinary.</em></>, body: 'We combine creative design, immersive 3D experiences and powerful full-stack technology to build digital products that stand out.' },
  { id: 'destination', label: "Let's build", title: <>Let&apos;s build something <em>extraordinary.</em></>, body: "Your next big project starts with a conversation. Tell us what you have in mind, and let's make it happen." },
];
const status = ['In the clouds', 'Climbing', 'At cruising altitude', 'Booking open'];
const displayAltitude = new Intl.NumberFormat('en-US');

export default function Flight({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const atmosphere = useRef<HTMLDivElement>(null);
  const altitude = useRef<HTMLElement>(null);
  const indicator = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const [chapter, setChapter] = useState(0);
  const [flightPhase, setFlightPhase] = useState(0);
  const [flightVisible, setFlightVisible] = useState(true);
  const [canRender, setCanRender] = useState(false);
  const [alive, setAlive] = useState(true);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(0);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lenis: Lenis | undefined;
    const tick = (seconds: number) => lenis?.raf(seconds * 1000);
    const stop = gsap.matchMedia();
    stop.add('(prefers-reduced-motion: no-preference)', () => {
      lenis = new Lenis({ anchors: { offset: -100 }, duration: 1.1, smoothWheel: true });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(tick);
      gsap.utils.toArray<HTMLElement>('.chapter-copy').forEach(copy => {
        gsap.fromTo(copy, { y: 30, opacity: 0.35, filter: 'blur(6px)' }, {
          y: 0, opacity: 1, filter: 'blur(0px)', ease: 'none',
          scrollTrigger: { trigger: copy, start: 'top 97%', end: 'top 71%', scrub: true },
        });
      });
      return () => { gsap.ticker.remove(tick); lenis?.destroy(); };
    });

    let active = -1;
    let phase = -1;
    let sceneVisible = true;
    const update = () => {
      const height = stage.current?.offsetHeight ?? 1;
      const current = window.scrollY;
      const p = Math.min(1, current / Math.max(1,height - innerHeight * .38));
      progress.current = p;
      let next = 0;
      const booking = document.getElementById('booking');
      const bookingTop = booking?.getBoundingClientRect().top ?? Infinity;
      chapters.forEach(({ id }, index) => {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= innerHeight * .48) next = index;
      });
      if (bookingTop <= innerHeight * .44) next = 3;
      if (next !== active) { active = next; setChapter(next); }
      const nextPhase = next === 3 ? 3 : p >= .85 ? 2 : p >= .145 ? 1 : 0;
      if (nextPhase !== phase) { phase = nextPhase; setFlightPhase(nextPhase); }
      if (sceneVisible !== (bookingTop > 0)) {
        sceneVisible = bookingTop > 0;
        setFlightVisible(sceneVisible);
      }
      indicator.current?.style.setProperty('--progress', String(p));
      if (altitude.current) altitude.current.textContent = displayAltitude.format(Math.round(3200 + 31800 * p * p * (3 - 2 * p)));
      atmosphere.current?.style.setProperty('--travel', media.matches ? '0px' : `${p * -50}px`);
    };
    let scheduled = 0;
    const onScroll = () => {
      if (scheduled) return;
      scheduled = requestAnimationFrame(() => { scheduled = 0; update(); });
    };
    const check = () => {
      const canvas = document.createElement('canvas');
      const supported = !media.matches && !!canvas.getContext('webgl2');
      setCanRender(supported);
      setReady(!supported);
      const gl = supported ? canvas.getContext('webgl2') : null;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    };
    check();
    update();
    media.addEventListener('change', check);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      stop.revert();
      cancelAnimationFrame(scheduled);
      media.removeEventListener('change', check);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  useEffect(() => {
    if (!canRender || ready) return;
    const timer = window.setTimeout(() => { setAlive(false); setReady(true); }, 12000);
    return () => clearTimeout(timer);
  }, [canRender, ready]);

  return <>
    <div className={'atmosphere' + (canRender && alive && ready ? ' rendered' : '')} ref={atmosphere} aria-hidden="true">
      <div className="sky"/>
      <div className="aircraft-poster"/>
      {canRender && alive && <Scene active={flightVisible || !ready} progress={progress} onProgress={setLoading} onReady={() => {setLoading(100);setReady(true);}} onFailure={() => {setAlive(false);setReady(true);}} />}
    </div>
    <div className={'preloader' + (canRender && !ready ? ' loading' : '')} aria-hidden={!(canRender && !ready)}>
      <div className="loader-logo"><Send size={25}/> KAIRODEV<span>.</span></div>
      <div className="loader-line"><div style={{ width: `${loading}%` }}/></div>
      <div className="loader-meta mono"><span>INITIALIZING EXPERIENCE</span><span>{loading}%</span></div>
    </div>
    <header className="site-header">
      <a className="wordmark" href="#top" aria-label="KairoDev home"><Send size={18} strokeWidth={2}/> <b>KAIRODEV<span>.</span></b></a>
      <a className="pill" href="#booking">Book a call <Send size={14}/></a>
    </header>
    <nav className={'flight-nav' + (chapter === 3 ? ' booking-active' : '')} ref={indicator} aria-label="Flight chapters">
      <div className="altitude"><span className="mono">ALTITUDE · FT</span><strong className="mono" ref={altitude}>3,200</strong></div>
      <div className="nav-track">
        {chapters.map(({id,label},index) => <a key={id} href={'#' + id} aria-label={label} aria-current={Math.min(chapter,2) === index ? 'location' : undefined}><span className="nav-label">{label}</span><span className="mono">0{index+1}</span><i/></a>)}
      </div>
      <div className="flight-progress" aria-hidden="true"><div/></div>
    </nav>
    <div className={'flight-status mono' + (flightPhase === 3 ? ' booking-active' : '')}><i/>{status[flightPhase]}</div>
    <main>
    <div className="flight-story" id="top" ref={stage}>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="mono eyebrow">KAIRODEV — CREATIVE FULL-STACK DEVELOPERS</p>
          <h1 id="hero-title">Every great idea<br/><em>deserves to take flight.</em></h1>
          <p className="hero-description">From ambitious ideas to unforgettable digital experiences. We build what others only imagine.</p>
        </div>
        <a href="#idea" className="scroll-cue mono"><span>SCROLL TO TAKE OFF</span><ArrowDown size={15}/></a>
      </section>
      {chapters.map(({id,title,body},index) => <section key={id} id={id} className={`chapter chapter-${index+1}`} aria-labelledby={id + '-title'}>
        <div className="chapter-copy">
          <span className="chapter-no mono">0{index+1}</span>
          <h2 id={id + '-title'}>{title}</h2><p>{body}</p>
          {index === 1 && <p className="technology mono">NEXT.JS / REACT / THREE.JS / NODE.JS / TYPESCRIPT</p>}
          {index === 2 && <a className="pill" href="#booking">Book a discovery call <Send size={14}/></a>}
        </div>
      </section>)}
    </div>
    {children}
    </main>
  </>;
}
