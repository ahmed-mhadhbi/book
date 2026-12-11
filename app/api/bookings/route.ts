import { bookingSchema } from '@/lib/brief';
import { bookingReady, databaseReady, db, rateLimit } from '@/lib/db';
import { availableSlots, ensureEvent, meetingLink, readEvent } from '@/lib/calendar';
import { sendConfirmation } from '@/lib/confirmation';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';

export const maxDuration = 45;
const reply = (body:object,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const unavailable = () => reply({code:'slot_unavailable',error:'That appointment is no longer available. Choose another time.'},409);
const processing = () => reply({code:'pending',error:'We’re still securing your Google Meet link. Try confirming again in a moment.'},503);

async function requestBody(request:Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let bytes = 0;
  let output = '';
  while (true) {
    const {value,done} = await reader.read();
    if(done) break;
    bytes += value.byteLength;
    if(bytes > 24_000){ await reader.cancel();return null; }
    output += decoder.decode(value,{stream:true});
  }
  try { return JSON.parse(output + decoder.decode()); } catch {return null;}
}

export async function POST(request:Request) {
  const origin = request.headers.get('origin');
  const originUrl = origin ? URL.parse(origin) : null;
  const allowedHosts = new Set([new URL(request.url).host,request.headers.get('host'),process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL).host : null]);
  if(process.env.VERCEL) allowedHosts.add(request.headers.get('x-forwarded-host'));
  const foreignOrigin = origin && (!originUrl || !['http:','https:'].includes(originUrl.protocol) || !allowedHosts.has(originUrl.host));
  if(request.headers.get('sec-fetch-site') === 'cross-site' || foreignOrigin) {
    return reply({error:'Submit the form from the KairoDev website.'},403);
  }
  if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return reply({error:'Expected JSON.'},415);
  const parsed = bookingSchema.safeParse(await requestBody(request));
  if(!parsed.success || parsed.data.brief.trap) return reply({error:'Check your form details and try again.'},400);
  if(!databaseReady) return reply({error:'Online inquiries are unavailable right now. Contact KairoDev on Instagram.'},503);

  const {brief,requestId,timezone,campaign} = parsed.data;
  const email = brief.email.toLowerCase();
  const slot = brief.slot ? new Date(brief.slot).toISOString() : null;
  let received = false;
  let lock: string | undefined;
  try {
    if(!(await rateLimit(request,'booking',12,600))) return reply({error:'Too many requests. Try again in ten minutes.'},429);
    if(slot && !bookingReady) return reply({error:'Appointments are temporarily unavailable. Refresh the booking form to send an inquiry.'},503);

    const client = db();
    const find = () => client.from('inquiries').select('*').eq('id',requestId).maybeSingle();
    const prior = await find();
    if(prior.error) throw prior.error;
    let record = prior.data;
    if(!record){
      if(slot && !(await availableSlots()).includes(slot)) return unavailable();
      const insertion = await client.from('inquiries').insert({
        id:requestId, name:brief.name, email,
        phone:parsePhoneNumberFromString(brief.phone,brief.country as CountryCode)!.number,
        company:brief.company,profile:brief.profile,service:brief.service,description:brief.description,currency:brief.currency,
        budget:brief.budget,timeline:brief.timeline,starts_at:slot,timezone,campaign,booking_state:slot ? 'pending' : 'inquiry',
      }).select('*').single();
      if(insertion.error?.code==='23505'){
        const concurrent = await find();
        if(concurrent.error) throw concurrent.error;
        record = concurrent.data;
        if(!record) return unavailable();
      } else {
        if(insertion.error) throw insertion.error;
        record = insertion.data;
      }
    }
    if(!record || record.email!==email || (record.starts_at ? new Date(record.starts_at).toISOString() : null)!==slot) return reply({error:'This request was already used for different details. Reload the form to start a new request.'},409);
    if(record.booking_state==='inquiry') return reply({kind:'inquiry',id:requestId});
    if(record.booking_state==='unavailable') return unavailable();
    received = true;

    if(record.booking_state==='pending'){
      const now = new Date();
      const expires = new Date(now.getTime()+60_000).toISOString();
      const claim = await client.from('inquiries').update({processing_until:expires})
        .eq('id',requestId).eq('booking_state','pending')
        .or('processing_until.is.null,processing_until.lt.'+now.toISOString()).select('id').maybeSingle();
      if(claim.error || !claim.data) return processing();
      lock = expires;
      const event = await ensureEvent(requestId,slot!,email);
      if(!event){
        const concurrent = await readEvent(requestId);
        if (concurrent) return processing();
        const failure = await client.from('inquiries').update({booking_state:'unavailable'}).eq('id',requestId).eq('booking_state','pending').is('google_event_id',null).select('id');
        if(failure.error || !failure.data?.length) return processing();
        return unavailable();
      }
      const meet = meetingLink(event);
      if(!meet) {
        await client.from('inquiries').update({google_event_id:event.id}).eq('id',requestId).eq('booking_state','pending');
        return processing();
      }
      const {data,error} = await client.from('inquiries')
        .update({booking_state:'confirmed',meet_url:meet,google_event_id:event.id}).eq('id',requestId).eq('booking_state','pending').select('*').maybeSingle();
      if(error) throw error;
      if (data) record = data;
      else {
        const refreshed = await find();
        if (refreshed.error || refreshed.data?.booking_state!=='confirmed') return processing();
        record = refreshed.data;
      }
    }
    const emailed = await sendConfirmation(record);
    return reply({kind:'booking',id:requestId,time:slot,meet:record.meet_url,emailed});
  } catch {
    return received ? processing() : reply({error:'We couldn’t save your request. Please try again shortly.'},503);
  } finally {
    if(lock) {
      await db().from('inquiries').update({processing_until:null}).eq('id',requestId).eq('processing_until',lock);
    }
  }
}

