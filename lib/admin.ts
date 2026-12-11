import 'server-only';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { databaseReady } from './db';

export const sessionCookie = 'kairo_admin_session';
export const statuses = ['new','contacted','qualified','won','closed'] as const;
export const adminReady = databaseReady && !!(process.env.SUPABASE_ANON_KEY && process.env.ADMIN_USER_IDS);

export function adminAuth() {
  return createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_ANON_KEY!,{ auth:{persistSession:false,autoRefreshToken:false} });
}

export function isAllowed(id:string) {
  return (process.env.ADMIN_USER_IDS ?? '').split(',').map(s=>s.trim()).includes(id);
}

export async function verifiedAdmin() {
  if(!adminReady) return null;
  const token = (await cookies()).get(sessionCookie)?.value;
  if(!token) return null;
  const { data,error } = await adminAuth().auth.getUser(token);
  return !error && data.user && isAllowed(data.user.id) ? data.user : null;
}
