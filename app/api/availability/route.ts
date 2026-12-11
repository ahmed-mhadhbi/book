import { availableSlots } from '@/lib/calendar';
import { bookingReady, databaseReady, rateLimit } from '@/lib/db';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control':'no-store' };

export async function GET(request: Request) {
  if(!databaseReady) return Response.json({mode:'offline',error:'Online inquiries are unavailable right now. Contact KairoDev on Instagram.'},{headers,status:503});
  try {
    if(!(await rateLimit(request,'availability',40,60))) return Response.json({mode:'offline',error:'Too many requests. Try again in a minute.'},{headers,status:429});
  } catch {
    return Response.json({mode:'offline',error:'Online inquiries are temporarily unavailable. Please try again shortly.'},{headers,status:503});
  }
  if(!bookingReady) return Response.json({mode:'inquiry',slots:[]},{headers});
  try {
    return Response.json({mode:'booking',slots:await availableSlots()},{headers});
  } catch {
    return Response.json({mode:'inquiry',slots:[],error:'The calendar is temporarily unavailable. You can still send an inquiry.'},{headers});
  }
}

