import { isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';
import { z } from 'zod';

export const services = ['Website development','Website redesign','E-commerce','3D interactive website','Business management software','Web application','AI integration','Something else'] as const;
export const currencies = ['TND','EUR','USD'] as const;
export const budgetRanges = {
  TND: ['Under 500 TND','500–1,000 TND','1,000–2,500 TND','2,500–5,000 TND','5,000+ TND',"Let's discuss"],
  EUR: ['Under €150','€150–€300','€300–€750','€750–€1,500','€1,500+',"Let's discuss"],
  USD: ['Under $175','$175–$350','$350–$850','$850–$1,700','$1,700+',"Let's discuss"],
} satisfies Record<(typeof currencies)[number], string[]>;
export const timelines = ['As soon as possible','Within 1 month','1–3 months','3–6 months','Flexible'] as const;
const budgets = ['0','1','2','3','4','5'] as const;
const listed = <T extends readonly [string,...string[]]>(options: T, message: string) => z.enum(options, { error: message });

export const details = z.object({
  name: z.string().trim().min(2,'Enter your full name.').max(100),
  email: z.email({error:'Enter a valid email address.'}).trim().max(254),
  phone: z.string().trim().min(5,'Enter a phone number.').max(32),
  country: z.string().refine((code): boolean => isSupportedCountry(code),'Choose a valid country.'),
  company: z.string().trim().max(120),
  profile: z.string().trim().max(200),
});
export const project = z.object({
  service: listed(services,'Choose a service.'),
  description: z.string().trim().min(15,'Tell us a little more about your project.').max(3000),
  currency: listed(currencies, 'Choose a currency.'),
  budget: listed(budgets, 'Choose a budget range.'),
  timeline: listed(timelines,'Choose a timeline.'),
});
export const validPhone = ({phone,country}: Pick<z.infer<typeof details>,'phone'|'country'>) =>
  parsePhoneNumberFromString(phone, country as CountryCode)?.isPossible() ?? false;
export const formSchema = details.extend(project.shape).extend({
  slot: z.union([z.literal(''), z.iso.datetime()]),
  trap: z.string().max(200),
}).refine(validPhone,{path:['phone'],message:'Enter a valid international phone number.'});
export const firstStepSchema = details.refine(validPhone,{path:['phone'],message:'Enter a valid international phone number.'});

export const utmKeys = ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','utm_id'] as const;
export const bookingSchema = z.object({
  brief: formSchema,
  requestId: z.uuid(),
  timezone: z.string().max(80).refine(value => {
    try { new Intl.DateTimeFormat('en',{timeZone:value}); return true; } catch { return false; }
  }),
  campaign: z.partialRecord(z.enum(utmKeys),z.string().max(200)),
});
export type Brief = z.infer<typeof formSchema>;
export type FlightMode = 'booking' | 'inquiry' | 'offline';
export type Confirmation = { kind: 'inquiry'; id: string } | { kind: 'booking'; id: string; time: string; meet: string; emailed: boolean };
