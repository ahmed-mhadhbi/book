import type { Metadata } from 'next';
import Link from 'next/link';
import { adminReady, statuses, verifiedAdmin } from '@/lib/admin';
import { db } from '@/lib/db';
import { budgetRanges } from '@/lib/brief';
import { login,logout,reconcileMeeting,setDateBlock,setHours,setStatus } from './actions';

export const metadata: Metadata = {title:'KairoDev admin',robots:{index:false,follow:false}};
export const dynamic = 'force-dynamic';
const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const formatTime = (minutes:number) => String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
const time = (start:string) => new Intl.DateTimeFormat('en',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Tunis'}).format(new Date(start));
const messages:Record<string,string> = {
  'configuration':'Admin access requires Supabase configuration.',
  'sign-in':'Sign-in was unsuccessful. Check your credentials or try again later.',
  'invalid':'Check the values and try again.',
  'save':'The change could not be saved.',
  'calendar':'Google Calendar has not returned a confirmed Meet link.',
  'mail':'The meeting is confirmed, but the email could not be sent.',
};

export default async function AdminPage({searchParams}:{searchParams:Promise<{error?:string;page?:string}>}) {
  const params = await searchParams;
  const error = params.error && messages[params.error];
  const user = await verifiedAdmin();
  if(!user) return <main className="admin-page"><div className="admin-login admin-panel">
    <Link href="/" className="wordmark">KAIRODEV<span>.</span></Link>
    <h1>Admin sign-in</h1>
    {error && <p role="alert" className="form-error">{error}</p>}
    {adminReady ? <form action={login} className="admin-form"><label>Email<input type="email" name="email" autoComplete="username" required/></label><label>Password<input type="password" name="password" autoComplete="current-password" required/></label><button className="pill" type="submit">Sign in</button></form> : <p>Connect Supabase and set the admin user IDs to enable private access.</p>}
  </div></main>;

  const client = db();
  const page = Math.max(1,Math.min(10000,Number(params.page) || 1));
  const [leads,meetings,windows,blocks] = await Promise.all([
    client.from('inquiries').select('*',{count:'exact'}).order('created_at',{ascending:false}).range((page-1)*50,page*50-1),
    client.from('inquiries').select('id,name,email,starts_at,booking_state,meet_url,emailed_at').in('booking_state',['confirmed','pending']).gte('starts_at',new Date().toISOString()).order('starts_at').limit(100),
    client.from('office_hours').select('*').order('weekday'),
    client.from('blocked_dates').select('*').gte('day',new Date().toISOString().slice(0,10)).order('day'),
  ]);
  return <main className="admin-page">
    <header className="admin-header"><div><Link href="/" className="wordmark">KAIRODEV<span>.</span></Link><h1>Flight desk</h1></div><form action={logout}><button className="pill">Sign out</button></form></header>
    {error && <p role="alert" className="form-error">{error}</p>}
    {[leads,meetings,windows,blocks].some(result=>result.error) && <p role="alert" className="form-error">Some admin data is unavailable. Check your Supabase configuration.</p>}
    <section className="admin-panel"><h2>Upcoming meetings</h2><p>All times shown in Africa/Tunis.</p>
      {meetings.data?.length ? <ul className="admin-list">{meetings.data.map(row=><li key={row.id}><div><strong>{row.name}</strong><p>{time(row.starts_at)} · {row.booking_state}</p></div><div>{row.meet_url && <a href={row.meet_url}>Open Google Meet</a>}{!row.emailed_at && <form action={reconcileMeeting}><input type="hidden" name="id" value={row.id}/><button className="text-button">{row.booking_state==='pending'?'Verify with Google Calendar':'Retry email'}</button></form>}</div></li>)}</ul> : <p>No upcoming meetings.</p>}
    </section>
    <section className="admin-panel"><h2>Appointment availability</h2><p>Weekly office hours in Tunisia. Date blocks and Google Calendar events also remove times from availability.</p>
      <div className="office-rows">{weekdays.map((day,weekday)=>{
        const entry = windows.data?.find(row=>row.weekday===weekday);
        return <form action={setHours} key={day}><input name="weekday" type="hidden" value={weekday}/><strong>{day}</strong><label>Start<input aria-label={day+' opening time'} name="start" type="time" step={1800} defaultValue={formatTime(entry?.start_minute ?? 600)}/></label><label>End<input aria-label={day+' closing time'} name="end" type="time" step={1800} defaultValue={formatTime(entry?.end_minute ?? 1020)}/></label><label className="closed"><input name="closed" type="checkbox" value="yes" defaultChecked={!entry}/> Closed</label><button className="text-button">Save</button></form>;
      })}</div>
      <form className="date-filter" action={setDateBlock}><label>Block a date<input name="day" type="date" required/></label><button className="pill">Block date</button></form>
      <ul className="blocked-list">{blocks.data?.map(({day})=><li key={day}><span>{day}</span><form action={setDateBlock}><input name="day" type="hidden" value={day}/><input name="remove" type="hidden" value="yes"/><button className="text-button">Remove block</button></form></li>)}</ul>
    </section>
    <section className="admin-panel"><div className="admin-section-head"><h2>Project inquiries</h2><a className="pill" href="/api/admin/export">Export CSV</a></div>
      {leads.data?.length ? <div className="lead-list">{leads.data.map(row=><details key={row.id}><summary><strong>{row.name}</strong> <span>{row.service} · {row.lead_status}</span></summary>
        <dl><div><dt>Email</dt><dd>{row.email}</dd></div><div><dt>Phone</dt><dd>{row.phone}</dd></div>{row.company && <div><dt>Company</dt><dd>{row.company}</dd></div>}{row.profile && <div><dt>Website or Instagram</dt><dd>{row.profile}</dd></div>}<div><dt>Budget</dt><dd>{budgetRanges[row.currency as keyof typeof budgetRanges]?.[Number(row.budget)]}</dd></div><div><dt>Timeline</dt><dd>{row.timeline}</dd></div></dl>
        <p className="lead-description">{row.description}</p>
        <form className="date-filter" action={setStatus}><input type="hidden" name="id" value={row.id}/><label>Lead status<select name="status" defaultValue={row.lead_status}>{statuses.map(status=><option key={status}>{status}</option>)}</select></label><button className="text-button">Update status</button></form>
      </details>)}</div> : <p>No inquiries on this page.</p>}
      <nav className="admin-pagination" aria-label="Inquiry pages">{page>1 && <Link href={'/admin?page='+(page-1)}>Previous page</Link>}{(leads.count ?? 0)>page*50 && <Link href={'/admin?page='+(page+1)}>Next page</Link>}</nav>
    </section>
  </main>;
}
