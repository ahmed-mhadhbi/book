'use server';

import { cookies,headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { adminAuth,adminReady,isAllowed,sessionCookie,statuses,verifiedAdmin } from '@/lib/admin';
import { bookingReady, db,rateLimit } from '@/lib/db';
import { meetingLink, readEvent } from '@/lib/calendar';
import { sendConfirmation } from '@/lib/confirmation';

export async function login(form:FormData) {
  if(!adminReady) redirect('/admin?error=configuration');
  const payload = z.object({ email:z.email().max(254), password:z.string().min(1).max(128) }).safeParse(Object.fromEntries(form));
  if(!payload.success) redirect('/admin?error=sign-in');
  let allowed = false;
  const request = new Request('https://kairo.invalid',{headers:await headers()});
  try { allowed = await rateLimit(request,'admin',8,900); } catch {}
  if(!allowed) redirect('/admin?error=sign-in');
  const {data,error} = await adminAuth().auth.signInWithPassword(payload.data);
  if(error || !data.session || !data.user || !isAllowed(data.user.id)) redirect('/admin?error=sign-in');
  (await cookies()).set(sessionCookie,data.session.access_token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge:Math.min(3600,data.session.expires_in)});
  redirect('/admin');
}

export async function logout() {
  (await cookies()).delete(sessionCookie);
  redirect('/admin');
}

async function guard() { if(!(await verifiedAdmin())) redirect('/admin'); }

export async function setStatus(form:FormData) {
  await guard();
  const value = z.object({id:z.uuid(),status:z.enum(statuses)}).safeParse(Object.fromEntries(form));
  if(!value.success) redirect('/admin?error=invalid');
  const {error} = await db().from('inquiries').update({lead_status:value.data.status}).eq('id',value.data.id);
  if(error) redirect('/admin?error=save');
  revalidatePath('/admin');
}

export async function setHours(form:FormData) {
  await guard();
  const weekday = Number(form.get('weekday'));
  if (!Number.isInteger(weekday) || weekday < 0 || weekday>6) redirect('/admin?error=invalid');
  if (form.get('closed')==='yes') {
    const {error} = await db().from('office_hours').delete().eq('weekday',weekday);
    if(error) redirect('/admin?error=save');
  } else {
    const toMinutes = (value:unknown) => {
      if(typeof value!=='string'||!/^([01]\d|2[0-3]):(00|30)$/.test(value)) return NaN;
      const [hour,minute] = value.split(':').map(Number);
      return hour*60 + minute;
    };
    const start = toMinutes(form.get('start')), end = toMinutes(form.get('end'));
    if (!Number.isFinite(start) || !(end>start)) redirect('/admin?error=invalid');
    const {error} = await db().from('office_hours').upsert({weekday,start_minute:start,end_minute:end});
    if(error) redirect('/admin?error=save');
  }
  revalidatePath('/admin');
}

export async function setDateBlock(form:FormData) {
  await guard();
  const day = z.iso.date().safeParse(form.get('day'));
  if(!day.success) redirect('/admin?error=invalid');
  const client = db();
  const {error} = form.get('remove')==='yes' ? await client.from('blocked_dates').delete().eq('day',day.data) :
    await client.from('blocked_dates').upsert({day:day.data});
  if(error) redirect('/admin?error=save');
  revalidatePath('/admin');
}

export async function reconcileMeeting(form:FormData) {
  await guard();
  const value = z.uuid().safeParse(form.get('id'));
  if(!value.success || !bookingReady) redirect('/admin?error=invalid');
  const client = db();
  const row = await client.from('inquiries').select('*').eq('id',value.data).single();
  if(row.error || !row.data || !['pending','confirmed'].includes(row.data.booking_state)) redirect('/admin?error=invalid');
  let event;
  try { event = await readEvent(value.data); } catch { redirect('/admin?error=calendar'); }
  const meet = event && meetingLink(event);
  if(!event || !meet) redirect('/admin?error=calendar');
  const {data,error} = await client.from('inquiries').update({booking_state:'confirmed',meet_url:meet,google_event_id:event.id}).eq('id',value.data).select('*').single();
  if(error || !(await sendConfirmation(data))) redirect('/admin?error=mail');
  revalidatePath('/admin');
}

