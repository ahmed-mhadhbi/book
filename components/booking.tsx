'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useForm, useWatch, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, Globe2, ShieldCheck, Video } from 'lucide-react';
import { budgetRanges, currencies, firstStepSchema, formSchema, project, services, timelines, utmKeys, type Brief, type Confirmation, type FlightMode } from '@/lib/brief';
import { site } from '@/lib/site';

const labels = ['Your details','Your project','Pick a time'];
const captions = ['Tell us who we’ll be talking to.','Give us a sense of what you want to build.','Choose a 30-minute slot in your own time zone.'];
const noUpdates = () => () => {};
const currentZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverZone = () => 'UTC';

function HostProfile({ className, children }: { className: string; children: ReactNode }) {
  return <div className={className}>
    <Image className="host-photo" src="/ahmed-mhadhbi.webp" alt="" width={48} height={48} unoptimized />
    <div>
      <p className="host-label">Discovery call with</p>
      <strong>Ahmed Mhadhbi</strong>
      {children}
    </div>
  </div>;
}
const dateKey = (iso:string, timeZone:string) => new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(iso));

function SlotPicker({ slots, zone, value, change }: {slots:string[];zone:string;value:string;change:(slot:string)=>void}) {
  const grouped = new Map<string,string[]>();
  slots.forEach(slot => {
    const day = dateKey(slot,zone);
    grouped.set(day,[...(grouped.get(day) ?? []),slot]);
  });
  const dates = [...grouped.keys()].sort();
  const months = [...new Set(dates.map(day=>day.slice(0,7)))];
  const [monthIndex,setMonthIndex] = useState(0);
  const [selection,setSelection] = useState(value ? dateKey(value,zone) : '');
  if (!slots.length) return <p className="notice">There are no open appointments in the next four weeks. You can still send your project inquiry below.</p>;
  const month = months[Math.min(monthIndex,months.length-1)];
  const day = selection.startsWith(month) && grouped.has(selection) ? selection : dates.find(entry=>entry.startsWith(month))!;
  const firstDay = new Date(month+'-01T12:00:00Z');
  const firstColumn = (firstDay.getUTCDay()+6)%7;
  const dayCount = new Date(Date.UTC(firstDay.getUTCFullYear(),firstDay.getUTCMonth()+1,0)).getUTCDate();
  const timeLabel = new Intl.DateTimeFormat('en',{timeZone:zone,hour:'numeric',minute:'2-digit'});

  return <div className="slot-picker">
    <div className="month-bar"><button className="icon-button" type="button" aria-label="Previous month" disabled={monthIndex===0} onClick={()=>{setMonthIndex(monthIndex-1);change('');}}><ChevronLeft size={18}/></button><strong>{new Intl.DateTimeFormat('en',{timeZone:'UTC',month:'long',year:'numeric'}).format(firstDay)}</strong><button className="icon-button" type="button" aria-label="Next month" disabled={monthIndex>=months.length-1} onClick={()=>{setMonthIndex(monthIndex+1);change('');}}><ChevronRight size={18}/></button></div>
    <div className="calendar-grid">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(label=><span className="mono" key={label}>{label}</span>)}
      {Array.from({length:firstColumn},(_,index)=><span key={'pad'+index}/>)}
      {Array.from({length:dayCount},(_,index)=>{
        const number = index+1;
        const key = month+'-'+String(number).padStart(2,'0');
        return <button type="button" key={key} disabled={!grouped.has(key)} aria-pressed={day===key} aria-label={key} onClick={()=>{setSelection(key);change('');}}>{number}</button>;
      })}
    </div>
    <p className="time-zone"><Globe2 size={15}/> {zone.replaceAll('_',' ')}</p>
    <div className="time-grid" aria-label="Available times">
      {grouped.get(day)?.map(slot=><button key={slot} type="button" className="option" aria-pressed={value===slot} onClick={()=>change(slot)}>{timeLabel.format(new Date(slot))}</button>)}
    </div>
  </div>;
}

function Field({label, optional, error, children}:{label:string;optional?:boolean;error?:string;children:ReactNode}) {
  return <label className="field"><span>{label}{optional && <small className="mono"> OPTIONAL</small>}</span>{children}{error && <span className="field-error">{error}</span>}</label>;
}

export default function Booking({ countries }: { countries: { code:string; dial:string; name:string }[] }) {
  const form = useForm<Brief>({
    resolver: zodResolver(formSchema), mode:'onSubmit',
    defaultValues:{name:'',email:'',phone:'',country:'TN',company:'',profile:'',description:'',currency:'TND',slot:'',trap:''},
  });
  const {register, control, setValue, clearErrors, setError, getValues, formState:{errors}} = form;
  const [service,budget,currency,timeline,chosenSlot,country,name,company] = useWatch({
    control,name:['service','budget','currency','timeline','slot','country','name','company'],
  });
  const callingCode = countries.find(entry=>entry.code===country)?.dial;
  const [step,setStep] = useState(0);
  const zone = useSyncExternalStore(noUpdates,currentZone,serverZone);
  const [mode,setMode] = useState<FlightMode>('offline');
  const [availabilityChecked,setAvailabilityChecked] = useState(false);
  const [slots,setSlots] = useState<string[]>([]);
  const [loading,setLoading] = useState(false);
  const [retry,setRetry] = useState(0);
  const [saving,setSaving] = useState(false);
  const [pending,setPending] = useState(false);
  const [message,setMessage] = useState('');
  const [done,setDone] = useState<Confirmation|null>(null);
  const token = useRef<{ id:string; slot:string } | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(step!==2) return;
    const controller = new AbortController();
    fetch('/api/availability',{signal:controller.signal,cache:'no-store'}).then(async response=>{
      const data = await response.json() as {mode:FlightMode;slots?:string[];error?:string};
      setMode(data.mode);
      setSlots(data.slots ?? []);
      setAvailabilityChecked(true);
      if(data.error) setMessage(data.error);
    }).catch(()=>{
      if(!controller.signal.aborted) {setMessage('Availability could not be loaded. Please try again.');setMode('offline');}
    }).finally(()=>{if(!controller.signal.aborted) setLoading(false);});
    return ()=>controller.abort();
  },[step,retry]);

  useEffect(()=>{
    if (step === 0 && !done) return;
    const timer = window.setTimeout(()=>{
      const element = title.current;
      element?.focus({preventScroll:true});
      if (element && (element.getBoundingClientRect().top < 95 || element.getBoundingClientRect().top > window.innerHeight * .8)) {
        element.scrollIntoView({block:'start',behavior:'instant'});
      }
    },225);
    return ()=>clearTimeout(timer);
  },[step,done]);

  const startLoading = () => {setLoading(true);setAvailabilityChecked(false);};
  const refresh = () => {startLoading();setRetry(n=>n+1);};
  const changeStep = (next:number) => {
    if (step===next) return;
    if(next===2) startLoading();
    setMessage('');
    setStep(next);
  };
  const advance = () => {
    const validation = (step===0 ? firstStepSchema : project).safeParse(getValues());
    clearErrors();
    if (!validation.success) {
      const firstField = validation.error.issues[0].path[0] as FieldPath<Brief>;
      validation.error.issues.forEach(issue => setError(issue.path[0] as FieldPath<Brief>,{ message:issue.message }));
      form.setFocus(firstField);
      return;
    }
    changeStep(step+1);
  };
  const submit = async () => {
    if(saving) return;
    const parsed = formSchema.safeParse(getValues());
    if(!parsed.success) {setMessage('Please review your details and project brief before sending.');return;}
    const slot = mode==='booking' && slots.length ? parsed.data.slot : '';
    if (mode==='booking' && slots.length && !slot) {setMessage('Choose an available date and time.');return;}
    if(!token.current || token.current.slot !== slot) token.current = { id:crypto.randomUUID(), slot };
    setSaving(true);setMessage('');
    try {
      const params = new URLSearchParams(location.search);
      const campaign = Object.fromEntries(utmKeys.flatMap(key=>{
        const value = params.get(key);
        return value ? [[key,value.slice(0,200)]] : [];
      }));
      const response = await fetch('/api/bookings',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({brief:{...parsed.data,slot},requestId:token.current.id,timezone:zone,campaign})});
      const payload = await response.json() as Confirmation & {error?:string;code?:string};
      if(!response.ok){
        if(payload.code==='slot_unavailable'){
          token.current = null;
          setPending(false);
          setValue('slot','');
          refresh();
        }
        if(payload.code==='pending') setPending(true);
        setMessage(payload.error ?? 'We couldn’t complete your request. Please try again.');
        return;
      }
      if(payload.kind==='booking' || payload.kind==='inquiry') setDone(payload);
      else setMessage('We could not verify your submission. Please try again.');
    } catch {setPending(true);setMessage('The connection dropped. Try submitting again to check the same request.');}
    finally {setSaving(false);}
  };
  const selected = chosenSlot && new Intl.DateTimeFormat('en',{timeZone:zone,dateStyle:'full',timeStyle:'short'}).format(new Date(chosenSlot));
  const buttonCopy = mode === 'booking' && slots.length ? 'Confirm booking' : 'Send inquiry';
  const replaceSlot = (slot:string)=>{setValue('slot',slot);setMessage('');};
  const summary = [
    {label:'Contact',text:company ? [name,company].filter(Boolean).join(' · ') : name},
    {label:'Service',text:service},
    {label:'Budget',text:budget ? budgetRanges[currency][Number(budget)] : ''},
    {label:'Timeline',text:timeline},
    {label:'Selected time',text:selected},
  ];

  return <section className="booking" id="booking" aria-labelledby="booking-title">
    <header className="booking-heading">
      <p className="mono eyebrow">DISCOVERY CALL · 30 MIN · GOOGLE MEET</p>
      <h2 id="booking-title">Your next big thing <em>starts here.</em></h2>
      <p>Book a free discovery call with KairoDev. Tell us about your vision and let’s explore what we can create together.</p>
    </header>
    <div className="booking-shell">
      <div className="booking-content">
        <HostProfile className="mobile-host">
          <span><Clock3 size={13}/> 30 min <Video size={14}/> Google Meet</span>
          <span>Free · No commitment</span>
        </HostProfile>
        {!done && <div className="step-navigation">
          <ol>{labels.map((label,index)=><li key={label}><button type="button" disabled={index>step || saving || pending} onClick={()=>changeStep(index)} aria-label={label} aria-current={step===index?'step':undefined}><span>{index<step?<Check size={13}/>:index+1}</span><b>{label}</b></button></li>)}</ol>
          <div className="step-line"><div style={{width:`${(step+1)/3*100}%`}}/></div>
        </div>}
        <MotionConfig reducedMotion="user">
          <AnimatePresence mode="wait" initial={false}>
            {done ? <motion.div key="done" className="confirmation" initial={{opacity:0}} animate={{opacity:1}}>
              <span className="host-mark"><Check size={24}/></span>
              <h3 ref={title} tabIndex={-1}>{done.kind==='booking' ? 'You’re cleared for takeoff.' : 'Your inquiry is on its way.'}</h3>
              {done.kind==='booking' ? <><p>Your discovery call is confirmed. We look forward to building something extraordinary together.</p><p><strong>{new Intl.DateTimeFormat('en',{timeZone:zone,dateStyle:'full',timeStyle:'short'}).format(new Date(done.time))}</strong> · {zone}</p><a className="pill" href={done.meet}>Join Google Meet <Video size={16}/></a>{!done.emailed && <p className="notice">The call is confirmed. Save this link in case the confirmation email is delayed.</p>}</> :
              <p>We’ve received your project brief. We’ll use the email you provided to get back to you.</p>}
            </motion.div> :
              <motion.form key={step} initial={{ opacity:0, y:9 }} animate={{ opacity:1, y:0 }} exit={{opacity:0}} transition={{duration:.18}}
                onSubmit={event=>{event.preventDefault();if(step<2) advance();else void submit();}} noValidate>
                <p className="mono step-counter">STEP {step+1} OF 3</p>
                <h3 tabIndex={-1} ref={title}>{step===2 && availabilityChecked && (mode==='inquiry' || mode==='booking' && !slots.length) ? 'Send your inquiry' : labels[step]}</h3>
                <p className="step-caption">{step!==2 ? captions[step] : availabilityChecked && mode==='inquiry' ? 'Appointments are arranged by email. Send your brief and we’ll be in touch.' : captions[2]}</p>
                <div className="honeypot" aria-hidden="true"><label>Leave blank <input {...register('trap')} tabIndex={-1} autoComplete="off"/></label></div>
                {step===0 && <div className="fields">
                  <Field label="Full name" error={errors.name?.message}><input autoComplete="name" placeholder="Jane Cooper" maxLength={100} aria-invalid={!!errors.name} {...register('name')}/></Field>
                  <Field label="Email address" error={errors.email?.message}><input type="email" autoComplete="email" placeholder="jane@company.com" maxLength={254} aria-invalid={!!errors.email} {...register('email')}/></Field>
                  <div className="wide">
                    <label className="phone-label" htmlFor="phone">Phone / WhatsApp</label>
                    <div className="phone-input">
                      <div className="phone-code">
                        <span aria-hidden="true">{country} +{callingCode}<ChevronDown size={13}/></span>
                        <select aria-label="Country calling code" autoComplete="tel-country-code" defaultValue="TN" {...register('country')}>{countries.map(({code,dial,name})=><option key={code} value={code}>{name} (+{dial})</option>)}</select>
                      </div>
                      <input id="phone" type="tel" autoComplete="tel-national" placeholder="20 123 456" maxLength={32} aria-invalid={!!errors.phone} {...register('phone')}/>
                    </div>
                    {errors.phone && <span className="field-error">{errors.phone.message}</span>}
                  </div>
                  <Field label="Company / brand" optional error={errors.company?.message}><input autoComplete="organization" placeholder="Acme Studio" maxLength={120} {...register('company')}/></Field>
                  <Field label="Website or Instagram" optional error={errors.profile?.message}><input autoComplete="url" placeholder="acme.com or @acme" maxLength={200} {...register('profile')}/></Field>
                </div>}
                {step===1 && <div className="fields">
                  <fieldset className="wide"><legend>What are we building?</legend><div className="service-list">{services.map(service=><label className="option" key={service}><input type="radio" value={service} {...register('service')}/><span>{service}</span></label>)}</div>{errors.service && <span className="field-error">{errors.service.message}</span>}</fieldset>
                  <div className="wide"><Field label="Project description" error={errors.description?.message}><textarea rows={4} maxLength={3000} placeholder="Tell us about your idea, what you need, and what success looks like." {...register('description')}/></Field></div>
                  <Field label="Preferred currency"><select {...register('currency',{onChange:()=>setValue('budget','' as Brief['budget'])})}>{currencies.map(c=><option key={c}>{c}</option>)}</select></Field>
                  <Field label="Estimated budget" error={errors.budget?.message}><select {...register('budget')} defaultValue=""><option value="" disabled>Select a range</option>{budgetRanges[currency].map((range,index)=><option value={index} key={range}>{range}</option>)}</select></Field>
                  <Field label="Desired delivery timeline" error={errors.timeline?.message}><select {...register('timeline')} defaultValue=""><option value="" disabled>Select a timeline</option>{timelines.map(t=><option key={t}>{t}</option>)}</select></Field>
                </div>}
                {step===2 && <div className="availability">
                  {pending ? null : loading ? <p role="status" className="notice">Checking live availability…</p> :
                    mode==='booking' ? <SlotPicker slots={slots} zone={zone} value={chosenSlot} change={replaceSlot}/> :
                    mode==='offline' ? <div className="offline-actions"><button className="back-button" type="button" onClick={()=>{setMessage('');refresh();}}>Check availability again</button><a className="back-button" href={site.instagram}>Contact @kairodev4</a></div> :
                    <div className="notice"><CalendarDays size={17}/> We’ll follow up to arrange your free discovery call.</div>}
                  {selected && mode==='booking' && <p className="selection"><Check size={16}/> {selected} · {zone}</p>}
                </div>}
                {summary.some(item=>item.text) && <details className="mobile-summary"><summary>Your project summary</summary><dl>{summary.map(item=>item.text&&<div key={item.label}><dt>{item.label}</dt><dd>{item.text}</dd></div>)}</dl></details>}
                {message && <p className="form-error" role="alert">{message}</p>}
                <div className="form-actions">
                  {step>0 ? <button className="back-button" type="button" disabled={saving || pending} onClick={()=>changeStep(step-1)}><ArrowLeft size={16}/> Back</button> : <span>Takes about a minute.</span>}
                  <button className="pill submit" type="submit" disabled={saving || step===2 && (loading || mode==='offline')}>{saving ? 'Sending…' : step===2 ? buttonCopy : 'Continue'} <ArrowRight size={16}/></button>
                </div>
              </motion.form>}
          </AnimatePresence>
        </MotionConfig>
      </div>
      <aside className="booking-aside" aria-label="Discovery call and project summary">
        <HostProfile className="host"><span>Creative full-stack developer</span></HostProfile>
        <ul className="meeting-details"><li><Clock3 size={16}/> Free discovery call · 30 min</li><li><Video size={16}/> Google Meet</li><li><ShieldCheck size={16}/> No commitment</li></ul>
        <div className="brief-summary"><p className="mono">YOUR BRIEF</p>{summary.some(item=>item.text) ? <dl>{summary.map(item=>item.text&&<div key={item.label}><dt>{item.label}</dt><dd>{item.text}</dd></div>)}</dl> : <p>Fills in as you go.</p>}</div>
      </aside>
    </div>
  </section>;
}
