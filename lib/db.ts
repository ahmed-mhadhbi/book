import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { createHmac } from 'node:crypto';

export const databaseReady = !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.RATE_LIMIT_SECRET);
export const bookingReady = databaseReady && !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN && process.env.GOOGLE_CALENDAR_ID && process.env.RESEND_API_KEY && process.env.MAIL_FROM);

export function db() {
  if (!databaseReady) throw new Error('Database unavailable');
  return createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
}

export async function rateLimit(request: Request, action: string, limit: number, seconds: number) {
  const ip = (request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-real-ip') || 'local').split(',')[0].trim();
  const hash = createHmac('sha256',process.env.RATE_LIMIT_SECRET!).update(action + ':' + ip).digest('hex');
  const { data,error } = await db().rpc('hit_rate_limit',{rate_key:hash,period:seconds,allowed:limit});
  if (error) throw error;
  return data === true;
}

