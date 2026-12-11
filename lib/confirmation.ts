import 'server-only';
import { Resend } from 'resend';
import { db } from './db';

export async function sendConfirmation(row:{id:string;email:string;name:string;timezone:string;starts_at:string;meet_url:string;emailed_at?:string|null}) {
  if (row.emailed_at) return true;
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) return false;
  try {
    const date = new Intl.DateTimeFormat('en',{timeZone:row.timezone,dateStyle:'full',timeStyle:'long'}).format(new Date(row.starts_at));
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from:process.env.MAIL_FROM, to:row.email, subject:'Your KairoDev discovery call is confirmed',
      text:`Hi ${row.name},\n\nYou’re cleared for takeoff. Your free 30-minute KairoDev discovery call is confirmed.\n\n${date} (${row.timezone})\nGoogle Meet: ${row.meet_url}\n\nWe look forward to talking about your project.\nKairoDev`,
    },{idempotencyKey:'kairo-discovery-'+row.id});
    if (error) return false;
    await db().from('inquiries').update({emailed_at:new Date().toISOString()}).eq('id',row.id);
    return true;
  } catch { return false; }
}

