import 'server-only';
import { db } from './db';

const duration = 30 * 60_000;
type Busy = { start: string; end: string };
export type CalendarEvent = { id: string; status?: string; hangoutLink?: string; conferenceData?: { createRequest?: { status?: {statusCode?:string} }; entryPoints?: {entryPointType:string;uri:string}[] }; };
type CalendarToken = { token: string; expires: number };
let cached: CalendarToken | undefined;

async function credentials() {
  if (cached && cached.expires > Date.now()) return cached.token;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', cache:'no-store', signal:AbortSignal.timeout(7000),
    body:new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID!,client_secret:process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token:process.env.GOOGLE_REFRESH_TOKEN!,grant_type:'refresh_token'}),
  });
  if (!response.ok) throw new Error('Google Calendar authorization failed');
  const data = await response.json() as {access_token:string;expires_in:number};
  cached = {token:data.access_token,expires:Date.now()+Math.max(0,data.expires_in-60)*1000};
  return cached.token;
}
async function google(path: string, init?: RequestInit) {
  return fetch('https://www.googleapis.com/calendar/v3/' + path,{
    ...init,cache:'no-store',signal:AbortSignal.timeout(7000),
    headers:{authorization:'Bearer '+await credentials(),'content-type':'application/json'},
  });
}
const eventPath = () => 'calendars/' + encodeURIComponent(process.env.GOOGLE_CALENDAR_ID!) + '/events';
const eventId = (id:string) => 'kairo' + id.replaceAll('-','');
const overlaps = (start:number, end:number, busy:Busy) => Date.parse(busy.start) < end && Date.parse(busy.end) > start;

export async function freeBusy(start: string, end: string) {
  const ids = [process.env.GOOGLE_CALENDAR_ID!, ...(process.env.GOOGLE_BUSY_CALENDARS ?? '').split(',').map(s=>s.trim()).filter(Boolean)];
  const response = await google('freeBusy', {method:'POST',body:JSON.stringify({timeMin:start,timeMax:end,items:[...new Set(ids)].map(id=>({id}))})});
  if (!response.ok) throw new Error('Google Calendar availability failed');
  const {calendars} = await response.json() as {calendars:Record<string,{busy?:Busy[];errors?:unknown[]}>};
  return ids.flatMap(id => {
    const calendar = calendars[id];
    if (!calendar?.busy || calendar.errors?.length) throw new Error('One of the configured calendars is unavailable');
    return calendar.busy;
  });
}

function dateInTunis(value: number) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Tunis',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
}

type Window = { weekday:number; start_minute:number; end_minute:number };
export async function availableSlots(start = Date.now(), days = 29) {
  const today = dateInTunis(start);
  const base = Date.parse(today + 'T00:00:00+01:00');
  const threshold = Date.now() + 2*3600_000;
  const end = new Date(base + days*86400_000).toISOString();
  const from = new Date(base).toISOString();
  const client = db();
  const [busy, windows, blocked, reserved] = await Promise.all([
    freeBusy(from,end),
    client.from('office_hours').select('weekday,start_minute,end_minute'),
    client.from('blocked_dates').select('day').gte('day',today).lte('day',dateInTunis(Date.parse(end))),
    client.from('inquiries').select('starts_at').in('booking_state',['pending','confirmed']).gte('starts_at',from).lt('starts_at',end),
  ]);
  if (windows.error || blocked.error || reserved.error) throw new Error('Office availability failed');
  const out:string[] = [];
  const excluded = new Set(blocked.data.map(({day})=>day));
  const held = new Set(reserved.data.map(({starts_at})=>Date.parse(starts_at)));
  for (let day=0;day<days;day++){
    const date = base + day*86400_000;
    if (excluded.has(dateInTunis(date))) continue;
    const weekday = new Date(date+3600_000).getUTCDay();
    for (const window of (windows.data as Window[]).filter(item=>item.weekday===weekday)){
      for(let minute=window.start_minute;minute<=window.end_minute-30;minute+=30){
        const time = date+minute*60_000;
        if(time < threshold || held.has(time) || busy.some(block=>overlaps(time,time+duration,block))) continue;
        out.push(new Date(time).toISOString());
      }
    }
  }
  return [...new Set(out)].sort();
}

export async function readEvent(id: string) {
  const response = await google(eventPath() + '/' + eventId(id));
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error('Google Calendar event lookup failed');
  return await response.json() as CalendarEvent;
}

export async function ensureEvent(id:string, starts:string, email:string) {
  const existing = await readEvent(id);
  if (existing) return existing;
  const ends = new Date(Date.parse(starts)+duration).toISOString();
  if ((await freeBusy(starts,ends)).some(block=>overlaps(Date.parse(starts),Date.parse(ends),block))) return null;
  const response = await google(eventPath() + '?conferenceDataVersion=1&sendUpdates=all',{
    method:'POST',
    body: JSON.stringify({id:eventId(id),summary:'KairoDev discovery call',start:{dateTime:starts},end:{dateTime:ends},
      attendees:[{email}],conferenceData:{createRequest:{requestId:id,conferenceSolutionKey:{type:'hangoutsMeet'}}},
      description:'A 30-minute discovery call with KairoDev.'}),
  });
  if(response.status === 409){
    const prior = await readEvent(id);
    if (!prior) throw new Error('Google Calendar event may still be processing');
    return prior;
  }
  if(!response.ok) throw new Error('Google Calendar event creation failed');
  return await response.json() as CalendarEvent;
}

export function meetingLink(event: CalendarEvent) {
  const link = event.hangoutLink ?? event.conferenceData?.entryPoints?.find(point=>point.entryPointType==='video')?.uri;
  return event.status !== 'cancelled' && link && /^https:\/\/meet\.google\.com\//.test(link) ? link : null;
}

