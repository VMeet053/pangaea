import { useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';

const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';
const button = 'rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50';
const initial = { firstName: '', lastName: '', email: '', phone: '', age: '', education: 'none', ieltsListening: '', ieltsReading: '', ieltsWriting: '', ieltsSpeaking: '', overseasYears: '0', australianYears: '0' };

export default function EligibilityProfile() {
  const { user, accessibleBranches = [], activeBranchId, hasPermission } = useAuth();
  const [profile, setProfile] = useState(initial);
  const [branchId, setBranchId] = useState(String(activeBranchId || user?.branchId || (accessibleBranches.length === 1 ? accessibleBranches[0]._id : '')));
  const [result, setResult] = useState(null);
  const [leadId, setLeadId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const update = event => { setProfile(current => ({ ...current, [event.target.name]: event.target.value })); setResult(null); setLeadId(''); setError(''); };
  const input = (name, label, type = 'text', extra = {}) => <label className="block text-sm font-medium text-slate-700">{label}<input className={`${field} mt-1`} name={name} type={type} value={profile[name]} onChange={update} {...extra} /></label>;
  const submit = async event => {
    event.preventDefault();
    if (busy || leadId) return;
    if (!profile.email.trim() && !profile.phone.trim()) { setError('Enter an email or phone number to create the CRM lead.'); return; }
    setBusy(true); setError('');
    try {
      const scores = Object.fromEntries(['ieltsListening', 'ieltsReading', 'ieltsWriting', 'ieltsSpeaking'].map(key => [key, profile[key] === '' ? null : Number(profile[key])]));
      const payload = { age: Number(profile.age), education: profile.education, ...scores, overseasYears: Number(profile.overseasYears), australianYears: Number(profile.australianYears) };
      const { data } = await axios.post('/api/eligibility-check/screen', payload);
      setResult(data);
      const notes = `Indicative Australian skilled visa screening\nAge: ${payload.age}\nEducation: ${payload.education}\nIELTS L/R/W/S: ${Object.values(scores).map(value => value ?? 'Not provided').join(' / ')}\nOverseas experience: ${payload.overseasYears} years\nAustralian experience: ${payload.australianYears} years\nBase points: ${data.basePoints}\nRules version: ${data.rulesVersion}\n${data.pathways.map(path => `Subclass ${path.subclass}: ${path.totalPoints} (${path.status}; nomination conditional)`).join('\n')}\nAll information self-reported. Verify occupation, skills assessment and other requirements.`;
      const response = await axios.post('/api/leads', { firstName: profile.firstName.trim(), lastName: profile.lastName.trim(), fullName: `${profile.firstName.trim()} ${profile.lastName.trim()}`, email: profile.email.trim(), phone: profile.phone.trim(), branchId, ...(user?._id ? { ownerId: String(user._id) } : {}), productLine: 'Australia', source: 'WEBSITE', leadStatus: 'NEW', notes });
      setLeadId(response.data.id);
    } catch (err) { setError(typeof err.response?.data?.detail === 'string' ? err.response.data.detail : 'Could not complete screening or create the lead. Please try again.'); }
    finally { setBusy(false); }
  };
  return <section className="space-y-4">
    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Indicative Australian skilled visa screening only. Points use self-reported information. Occupation lists, skills assessment, nomination, evidence and invitation requirements need professional review.</p>
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-bold text-slate-900">Client profile</h2>
      <div className="grid gap-4 md:grid-cols-2">{input('firstName', 'First name', 'text', { required: true })}{input('lastName', 'Last name', 'text', { required: true })}{input('email', 'Email', 'email')}{input('phone', 'Phone', 'tel')}
        <label className="text-sm font-medium text-slate-700">CRM branch<select required className={`${field} mt-1`} value={branchId} onChange={e => { setBranchId(e.target.value); setLeadId(''); }}><option value="">Select branch</option>{accessibleBranches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}</option>)}</select></label>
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
      {hasPermission('leads', 'entry') ? <button className={button} disabled={busy || Boolean(leadId)}>{busy ? 'Processing.' : 'Calculate and create CRM lead'}</button> : <p className="text-sm text-amber-700">Lead entry permission is required to create a CRM lead.</p>}
    </form>
    {result && <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5" role="status">
      <h2 className="font-bold text-slate-900">Australian skilled visa estimate</h2><p className="text-sm text-slate-600">Base {result.basePoints} points · English {result.englishLevel} · Rules {result.rulesVersion}</p>
      <div className="grid gap-2 sm:grid-cols-2">{Object.entries(result.categories).map(([name, points]) => <div key={name} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>{name}</span><b>{points}</b></div>)}</div>
      <div className="grid gap-3 lg:grid-cols-3">{result.pathways.map(path => <article key={path.subclass} className="rounded-lg border border-sky-200 p-3"><h3 className="font-bold">{path.subclass} · {path.name}</h3><p className="text-lg font-semibold text-sky-800">{path.totalPoints} points</p><p className="text-sm text-slate-600">{path.status}</p>{path.conditionalNominationPoints > 0 && <p className="text-xs text-slate-500">Includes {path.conditionalNominationPoints} conditional nomination / sponsorship points.</p>}</article>)}</div>
      <p className="text-xs text-slate-500">Minimum indicative threshold {result.minimumPoints}. Meeting it does not guarantee an invitation. Other countries are not assessed.</p>
      {leadId && <Link to={`/leads/${leadId}`} className="inline-block text-sm font-semibold text-emerald-700 underline">CRM lead created · Open lead</Link>}
    </section>}
  </section>;
}
