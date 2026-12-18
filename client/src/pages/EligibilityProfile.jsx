import { useState } from 'react';
import axios from 'axios';
import { australianCityStates, eligibilityLocations } from '../data/eligibilityLocations';

const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';
const button = 'rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50';
const initial = { country: 'Australia', city: '', age: '', education: 'none', ieltsListening: '', ieltsReading: '', ieltsWriting: '', ieltsSpeaking: '', overseasYears: '0', australianYears: '0' };

export default function EligibilityProfile() {
  const [profile, setProfile] = useState(initial);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const update = event => {
    const { name, value } = event.target;
    setProfile(current => ({ ...current, [name]: value, ...(name === 'country' ? { city: '' } : {}) }));
    setResult(null); setError('');
  };
  const input = (name, label, type = 'text', extra = {}) => <label className="block text-sm font-medium text-slate-700">{label}<input className={`${field} mt-1`} name={name} type={type} value={profile[name]} onChange={update} {...extra} /></label>;
  const submit = async event => {
    event.preventDefault();
    if (busy || profile.country !== 'Australia') return;
    setBusy(true); setError('');
    try {
      const scores = Object.fromEntries(['ieltsListening', 'ieltsReading', 'ieltsWriting', 'ieltsSpeaking'].map(key => [key, profile[key] === '' ? null : Number(profile[key])]));
      const payload = { country: profile.country, city: profile.city.trim(), age: Number(profile.age), education: profile.education, ...scores, overseasYears: Number(profile.overseasYears), australianYears: Number(profile.australianYears) };
      const { data } = await axios.post('/api/eligibility-check/screen', payload);
      setResult(data);
    } catch (err) { setError(typeof err.response?.data?.detail === 'string' ? err.response.data.detail : 'Could not calculate points. Please try again.'); }
    finally { setBusy(false); }
  };
  return <section className="space-y-4">
    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Indicative Australian skilled visa screening only. Points use self-reported information. Occupation lists, skills assessment, nomination, evidence and invitation requirements need professional review.</p>
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-bold text-slate-900">Eligibility profile</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="text-sm font-medium text-slate-700">Country<select className={`${field} mt-1`} name="country" value={profile.country} onChange={update}>{Object.keys(eligibilityLocations).map(country => <option key={country}>{country}</option>)}</select></label>
        <label className="text-sm font-medium text-slate-700">City<input className={`${field} mt-1`} name="city" list="eligibility-cities" value={profile.city} onChange={update} placeholder="Select or enter city" maxLength={100} /><datalist id="eligibility-cities">{eligibilityLocations[profile.country].map(city => <option key={city} value={city} />)}</datalist></label>
      </div>
      {profile.country !== 'Australia' && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Visa points rules for {profile.country} are not available. The calculator currently supports Australia only.</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {input('age', 'Age at assessment', 'number', { required: true, min: 18, max: 100, step: 1 })}
        <label className="text-sm font-medium text-slate-700">Recognised education<select className={`${field} mt-1`} name="education" value={profile.education} onChange={update}><option value="none">Other / not confirmed</option><option value="trade">Eligible Australian diploma or trade</option><option value="bachelor">Recognised bachelor or higher</option><option value="doctorate">Recognised doctorate</option></select></label>
      </div>
      <h3 className="font-semibold text-slate-900">IELTS bands</h3>
      <p className="text-xs text-slate-500">Enter each component from a valid test. Leave blank for review.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[['ieltsListening', 'Listening'], ['ieltsReading', 'Reading'], ['ieltsWriting', 'Writing'], ['ieltsSpeaking', 'Speaking']].map(([key, label]) => <div key={key}>{input(key, label, 'number', { min: 0, max: 9, step: 0.5 })}</div>)}</div>
      <h3 className="font-semibold text-slate-900">Qualifying skilled experience</h3>
      <p className="text-xs text-slate-500">Enter qualifying years within the last ten years. Verify duties, paid hours and Australian work conditions separately.</p>
      <div className="grid gap-4 md:grid-cols-2">{input('overseasYears', 'Overseas years', 'number', { min: 0, max: 10, step: 0.1 })}{input('australianYears', 'Australian years', 'number', { min: 0, max: 10, step: 0.1 })}</div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button type="submit" className={button} disabled={busy || profile.country !== 'Australia'}>{busy ? 'Calculating.' : 'Calculate points'}</button>
    </form>
    {result && <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5" role="status">
      <h2 className="font-bold text-slate-900">Australian skilled visa estimate</h2><p className="text-sm text-slate-600">Base {result.basePoints} points · English {result.englishLevel} · Rules {result.rulesVersion}</p>
      {profile.city.trim() && <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-900">Location · {profile.city.trim()}{australianCityStates[profile.city.trim()] ? `, ${australianCityStates[profile.city.trim()]}` : ''}, Australia. City alone does not add points. Check state nomination requirements and the postcode for regional eligibility before considering 190 or 491.</p>}
      <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
        <h3 className="font-semibold">Pathway suggestions</h3>
        {result.pathways.some(path => path.status === 'Indicative threshold met')
          ? <><p className="mt-1">These pathways meet the indicative points threshold using your entries.</p><ul className="mt-2 list-disc space-y-1 pl-5">{result.pathways.filter(path => path.status === 'Indicative threshold met').map(path => <li key={path.subclass}>{path.subclass} · {path.name} · {path.totalPoints} points{path.conditionalNominationPoints > 0 ? ' · nomination or sponsorship required' : ' · no nomination points included'}</li>)}</ul></>
          : <p className="mt-1">No pathway currently meets the indicative threshold, or the age or English requirements need review.</p>}
        <p className="mt-2 text-xs">Confirm occupation, skills assessment, English evidence and any state nomination or regional requirements before choosing a pathway.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">{Object.entries(result.categories).map(([name, points]) => <div key={name} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>{name}</span><b>{points}</b></div>)}</div>
      <div className="grid gap-3 lg:grid-cols-3">{result.pathways.map(path => <article key={path.subclass} className="rounded-lg border border-sky-200 p-3"><h3 className="font-bold">{path.subclass} · {path.name}</h3><p className="text-lg font-semibold text-sky-800">{path.totalPoints} points</p><p className="text-sm text-slate-600">{path.status}</p>{path.conditionalNominationPoints > 0 && <p className="text-xs text-slate-500">Includes {path.conditionalNominationPoints} conditional nomination / sponsorship points.</p>}</article>)}</div>
      <p className="text-xs text-slate-500">Minimum indicative threshold {result.minimumPoints}. Meeting it does not guarantee an invitation. Other countries are not assessed.</p>
    </section>}
  </section>;
}
