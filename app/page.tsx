import Flight from '@/components/flight';
import Booking from '@/components/booking';
import { site } from '@/lib/site';
import { Instagram, ArrowUpRight, Send } from 'lucide-react';
import { getCountries, getCountryCallingCode } from 'libphonenumber-js/min';
import Link from 'next/link';

const names = new Intl.DisplayNames(['en'],{type:'region'});
const countries = getCountries().map(code=>({
  code,dial:getCountryCallingCode(code),name:names.of(code) ?? code,
})).sort((a,b)=>a.name.localeCompare(b.name,'en'));

export default function Home() {
  return <>
    <a className="skip" href="#booking">Skip to booking</a>
    <Flight><Booking countries={countries} /></Flight>
    <footer className="footer">
      <div className="footer-inner">
        <div><a className="wordmark" href="#top"><Send size={18} /> <b>KAIRODEV<span>.</span></b></a><p>Gen Z Developers | Full Stack</p><p>Based in Tunisia. Building worldwide.</p></div>
        <div className="footer-links">
          <a href={site.instagram}><Instagram size={17} /> @kairodev4 <ArrowUpRight size={14}/></a>
          <a href="#booking">Book a call <ArrowUpRight size={14}/></a>
          {site.email && <a href={'mailto:' + site.email}>{site.email}</a>}
          {site.whatsapp && <a href={'https://wa.me/' + site.whatsapp.replace(/\D/g, '')}>WhatsApp <ArrowUpRight size={14}/></a>}
        </div>
      </div>
      <div className="footer-end"><span>© 2026 KairoDev</span><Link href="/credits">Credits</Link></div>
    </footer>
  </>;
}
