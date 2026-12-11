import { verifiedAdmin } from '@/lib/admin';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

const columns = 'id,created_at,name,email,phone,company,profile,service,description,currency,budget,timeline,timezone,starts_at,booking_state,lead_status,campaign'.split(',');
function cell(value:unknown) {
  let text = value == null ? '' : typeof value==='object' ? JSON.stringify(value) : String(value);
  if(/^[\t\r\n]|^\s*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"','""') + '"';
}

export async function GET() {
  if(!(await verifiedAdmin())) return new Response('Unauthorized',{status:401,headers:{'Cache-Control':'private, no-store'}});
  const client = db();
  const rows = [columns.join(',')];
  let last = '';
  for (;;) {
    const base = client.from('inquiries').select(columns.join(',')).order('id').limit(500);
    const {data,error} = await (last ? base.gt('id',last) : base);
    if(error) return new Response('Export unavailable',{status:503,headers:{'Cache-Control':'private, no-store'}});
    const batch = data as unknown as Record<string,unknown>[];
    rows.push(...batch.map(row=>columns.map(name=>cell(row[name])).join(',')));
    if(batch.length<500) break;
    last = String(batch.at(-1)?.id);
  }
  return new Response('\ufeff'+rows.join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename=kairodev-inquiries.csv','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
