import { useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { currencies, options, studyError, useStudyQaFilters } from '../lib/studyqa';
import { Attribution, FilterStatus, InputField, SelectField, StudyCard, StudyDetails, useStudyDetails } from '../components/StudyQaUI';

function MultiChoice({ label, values, choices, max, onChange }) {
  return <div className="space-y-2">
    <SelectField label={label + ' (up to ' + max + ')'} value="" placeholder="Add an option" disabled={values.length >= max}
      choices={choices.filter(c => !values.includes(c.value))} onChange={v => { if (v) onChange([...values, v]); }} />
    <div className="flex flex-wrap gap-2">{values.map(value => <button key={value} type="button" onClick={() => onChange(values.filter(v => v !== value))} className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-900">
      {choices.find(c => c.value === value)?.label || value} ×
    </button>)}</div>
  </div>;
}
const initial = { level: '', directions: [], mode: 'any', destinations: [], budgetMode: 'unknown', budget: '', currency: 'AUD', languages: [], gpa: '', scale: '100', year: '', format: 'any', limit: '10' };

export default function EligibilityProfile() {
  const { filters, error: filterError, retry } = useStudyQaFilters();
  const [profile, setProfile] = useState(initial);
  const [step, setStep] = useState(0);
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const details = useStudyDetails();
  const update = (key, value) => setProfile(p => ({ ...p, [key]: value, ...(key === 'mode' ? { destinations: [] } : {}) }));
  const languageUpdate = (index, key, value) => update('languages', profile.languages.map((lang, i) => i === index ? { ...lang, [key]: value } : lang));
  async function submit(event) {
    event.preventDefault();
    if (step < 2) {
      if (step === 0 && ['countries', 'regions'].includes(profile.mode) && !profile.destinations.length) {
        setError('Select at least one destination.'); return;
      }
      setError(''); setStep(step + 1); return;
    }
    setError(''); setBusy(true); setResults(null);
    const destinations = { mode: profile.mode };
    if (profile.mode === 'countries' && profile.destinations.length) destinations.countries = profile.destinations;
    if (profile.mode === 'regions' && profile.destinations.length) destinations.regions = profile.destinations;
    if (['countries', 'regions'].includes(profile.mode) && !profile.destinations.length) {
      setError('Select at least one destination.'); setBusy(false); return;
    }
    const budget = { mode: profile.budgetMode };
    if (profile.budgetMode === 'amount' && profile.budget !== '') { budget.amount = Number(profile.budget); budget.currency = profile.currency; }
    const data = { target_level: profile.level, destinations, budget, format: profile.format };
    if (profile.directions.length) data.directions = profile.directions;
    if (profile.languages.length) data.languages = profile.languages.map(l => ({
      lang: l.lang, ...(l.level ? { level: l.level } : {}), ...(l.test !== 'none' ? { test: l.test } : {}),
      ...(l.test !== 'none' && l.score !== '' ? { score: Number(l.score) } : {})
    }));
    if (profile.gpa !== '') data.grades = { gpa: Number(profile.gpa), scale: profile.scale };
    if (profile.year) data.start_year = Number(profile.year);
    try { const r = await axios.post('/api/studyqa/match', { profile: data, limit: Number(profile.limit) }); setResults(r.data); }
    catch (e) { setError(studyError(e)); }
    finally { setBusy(false); }
  }
  if (!filters) return <FilterStatus error={filterError} retry={retry} />;
  return <section className="space-y-5">
    <form onSubmit={submit} className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
      <div><h2 className="text-lg font-bold text-slate-900">Study profile</h2><p className="text-sm text-slate-500">Enter study preferences to rank programmes with StudyQA. Results are indicative.</p></div>
      <ol className="flex flex-wrap gap-2 text-sm" aria-label="Study profile steps">{['Study preferences','Qualifications and budget','Review'].map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined} className={'rounded-full px-3 py-1.5 font-semibold ' + (step === index ? 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-600')}>{index + 1}. {label}</li>)}</ol>
      {step === 0 && <div className="grid gap-4 md:grid-cols-3">
        <SelectField label="Study level *" value={profile.level} onChange={v => update('level', v)} required choices={options(filters.levels).filter(o => o.value !== 'postdoc')} />
        <SelectField label="Destination preference" value={profile.mode} onChange={v => update('mode', v)} placeholder={null} choices={[{value:'any',label:'Any country'},{value:'countries',label:'Selected countries'},{value:'regions',label:'Selected regions'},{value:'cheap',label:'Cheapest destinations'}]} />
        <SelectField label="Study format" value={profile.format} onChange={v => update('format', v)} placeholder={null} choices={['any','on-campus','online']} />
        <MultiChoice label="Study fields" values={profile.directions} choices={options(filters.disciplines)} max={3} onChange={v => update('directions', v)} />
        {['countries','regions'].includes(profile.mode) && <MultiChoice label={profile.mode === 'countries' ? 'Countries' : 'Regions'} values={profile.destinations} choices={options(filters[profile.mode])} max={5} onChange={v => update('destinations', v)} />}
      </div>}
      {step === 1 && <><div className="grid gap-4 md:grid-cols-3">
        <SelectField label="Budget preference" value={profile.budgetMode} onChange={v => update('budgetMode', v)} placeholder={null} choices={[{value:'unknown',label:'Unknown'},{value:'amount',label:'Annual tuition budget'},{value:'scholarship_only',label:'Scholarship only'}]} />
        {profile.budgetMode === 'amount' && <>
          <InputField label="Annual tuition budget *" value={profile.budget} onChange={v => update('budget', v)} type="number" min="0" step="any" required />
          <SelectField label="Currency" value={profile.currency} onChange={v => update('currency', v)} choices={currencies} placeholder={null} />
        </>}
        <InputField label="GPA or academic percentage" value={profile.gpa} onChange={v => update('gpa', v)} type="number" min="0" max={profile.scale === 'de_inverted' ? 6 : Number(profile.scale)} step="any" />
        <SelectField label="Grade scale" value={profile.scale} onChange={v => update('scale', v)} placeholder={null} choices={['100','4','5','10','de_inverted']} />
        <InputField label="Preferred start year" value={profile.year} onChange={v => update('year', v)} type="number" min="2020" max="2100" />
        <InputField label="Number of suggestions" value={profile.limit} onChange={v => update('limit', v)} type="number" min="1" max="15" required />
      </div>
      <div className="space-y-3">
        <h3 className="font-semibold text-slate-800">Language qualifications</h3>
        {profile.languages.map((lang, index) => <div key={index} className="grid gap-3 rounded-lg bg-slate-50 p-3 md:grid-cols-4">
          <SelectField label="Language" value={lang.lang} onChange={v => languageUpdate(index,'lang',v)} choices={options(filters.languages)} required />
          <SelectField label="Language level" value={lang.level} onChange={v => languageUpdate(index,'level',v)} choices={['A1','A2','B1','B2','C1','C2','unknown']} />
          <SelectField label="Test" value={lang.test} onChange={v => languageUpdate(index,'test',v)} choices={['none','ielts','toefl']} placeholder={null} />
          {lang.test !== 'none' && <InputField label="Test score" value={lang.score} onChange={v => languageUpdate(index,'score',v)} type="number" min="0" max={lang.test === 'ielts' ? 9 : 120} step="any" />}
          <button type="button" onClick={() => update('languages', profile.languages.filter((_,i) => i !== index))} className="justify-self-start text-sm font-semibold text-rose-700">Remove language</button>
        </div>)}
        <button type="button" onClick={() => update('languages', [...profile.languages, { lang:'', level:'', test:'none', score:'' }])} className="text-sm font-semibold text-sky-700" >+ Add language</button>
      </div></>}
      {step === 2 && <div className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
        <h3 className="font-semibold">Review your profile</h3>
        <p>Level {profile.level} · Format {profile.format}</p>
        <p>Fields {profile.directions.map(v => options(filters.disciplines).find(o => o.value === v)?.label || v).join(', ') || 'Any'}</p>
        <p>Destination {profile.destinations.join(', ') || profile.mode}</p>
        <p>Budget {profile.budgetMode === 'amount' ? profile.currency + ' ' + profile.budget + ' per year' : profile.budgetMode}</p>
        <p>Grades {profile.gpa ? profile.gpa + ' / ' + profile.scale : 'Not provided'} · Start year {profile.year || 'Any'}</p>
        <p>Languages {profile.languages.map(l => l.lang + (l.test !== 'none' ? ' ' + l.test + ' ' + l.score : '')).join(', ') || 'Not provided'}</p>
      </div>}
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      <div className="flex gap-3">{step > 0 && <button type="button" onClick={() => { setStep(step - 1); setError(''); }} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold">Back</button>}
        <button type="submit" disabled={busy} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Matching programmes' : step < 2 ? 'Next' : 'Suggest colleges'}</button></div>
      <p className="text-sm text-slate-600">For a specific city or university, use <Link className="font-semibold text-sky-700 underline" to="/eligibility-check/course-finder">Course Finder</Link>.</p>
    </form>
    {results && <section className="space-y-3" aria-live="polite">
      <h2 className="text-lg font-bold text-slate-900">Recommended programmes</h2>
      <p className="text-sm text-slate-600">{results.meta?.note || 'Confirm entry requirements with the institution.'}</p>
      {results.data?.length ? <div className="grid gap-4 lg:grid-cols-2">{results.data.map((m,i) => <StudyCard key={m.program?.id || i} item={m.program || {}} match={m} onDetail={details.open} />)}</div> : <p>No matches found. Broaden your preferences and try again.</p>}
      {results.widen?.length > 0 && <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><h3 className="font-semibold">Ways to broaden the search</h3><ul className="list-disc pl-5">{results.widen.map(w => <li key={w.code}>{w.text}</li>)}</ul></div>}
    </section>}
    <Attribution /><StudyDetails detail={details.detail} close={details.close} />
  </section>;
}
