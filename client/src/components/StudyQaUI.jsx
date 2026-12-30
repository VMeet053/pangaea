import { useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { getDetail, studyError, option } from '../lib/studyqa';

export const fieldClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900';
export function SelectField({ label, value, onChange, choices = [], placeholder = 'Select', required = false, disabled = false }) {
  return <label className="block text-sm font-medium text-slate-700">{label}
    <select className={fieldClass} value={value} onChange={e => onChange(e.target.value)} required={required} disabled={disabled}>
      {placeholder !== null && <option value="">{placeholder}</option>}
      {choices.map(item => typeof item === 'string' ? <option key={item} value={item}>{item}</option> : <option key={item.value} value={item.value}>{item.label}</option>)}
    </select>
  </label>;
}
export function InputField({ label, value, onChange, ...props }) {
  return <label className="block text-sm font-medium text-slate-700">{label}<input className={fieldClass} value={value ?? ''} onChange={e => onChange(e.target.value)} {...props} /></label>;
}
export function FilterStatus({ error, retry }) {
  return error ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{error} <button type="button" className="font-semibold underline" onClick={retry}>Retry</button></p> : <p className="text-sm text-slate-500">Loading StudyQA filters.</p>;
}
const textName = value => typeof value === 'string' ? value : value?.name || value?.label || '';
export function Tuition({ tuition }) {
  if (!tuition || tuition.amount == null) return <span>Tuition not provided</span>;
  return <span>{tuition.currency} {Number(tuition.amount).toLocaleString()} {tuition.period ? '/ ' + tuition.period : ''}{tuition.is_outdated ? ' (previous intake, confirm fee)' : ''}</span>;
}
export function StudyCard({ item, kind = 'programs', match, onDetail, onBrowse }) {
  const program = kind === 'deadlines' ? item.item || {} : item;
  const detailKind = kind === 'deadlines' ? (item.kind === 'scholarship' ? 'scholarships' : 'programs') : kind;
  const location = [textName(program.university), program.city, textName(program.country || program.provider_country)].filter(Boolean).join(' · ');
  return <article className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    {match && <span className="inline-block rounded-full bg-sky-100 px-2.5 py-1 text-xs font-semibold text-sky-800">{match.bucket} · score {Math.round(Number(match.score || 0) * 100)}/100</span>}
    <h3 className="font-bold text-slate-900">{program.name || 'Study option'}</h3>
    {location && <p className="text-sm text-slate-600">{location}</p>}
    {program.level && <p className="text-sm text-slate-600">{textName(program.level)}{program.duration_months ? ' · ' + program.duration_months + ' months' : ''}</p>}
    {detailKind === 'programs' && <p className="text-sm text-slate-600"><Tuition tuition={program.tuition} /></p>}
    {(item.date || program.application_deadline?.date) && <p className="text-sm text-slate-600">Deadline {item.date || program.application_deadline.date}{program.application_deadline?.estimated ? ' (estimated)' : ''}</p>}
    {match?.reasons?.map((reason, index) => <p key={index} className="text-sm text-emerald-800">{reason.text || reason}</p>)}
    {match?.gaps?.map((gap, index) => <p key={index} className="text-sm text-amber-800">{gap.text || gap}</p>)}
    <div className="flex flex-wrap gap-3 pt-1">
      {kind === 'universities' && onBrowse && !program.closed && <button type="button" onClick={() => onBrowse(program)} className="text-sm font-semibold text-sky-700 hover:underline">View programmes</button>}
      {program.id != null && <button type="button" onClick={() => onDetail(detailKind, program.id)} className="text-sm font-semibold text-sky-700 hover:underline">View details</button>}
      {program.url && <a href={program.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-sky-700 hover:underline">StudyQA page <ExternalLink size={14} /></a>}
    </div>
  </article>;
}
const displayValue = value => {
  if (value == null || value === '') return 'Not provided';
  if (Array.isArray(value)) return value.map(displayValue).join(', ');
  if (typeof value === 'object') return Object.entries(value).filter(([,v]) => v != null && v !== '').map(([k,v]) => k.replace(/_/g, ' ') + ': ' + displayValue(v)).join(' · ');
  return String(value);
};
export function StudyDetails({ detail, close }) {
  if (!detail) return null;
  const { data, error, loading, kind, id } = detail;
  const keys = kind === 'programs' ? ['level','university','country','city','languages','study_mode','schedule','duration_months','tuition_local','tuition','application_deadline','start_dates','requirements','description','funding'] :
    kind === 'universities' ? ['country','city','world_rank','students','international_students','programs_count','programs_by_level','closed'] :
    kind === 'scholarships' ? ['university','provider_country','coverage','amount','awards','application_deadline'] :
    kind === 'countries' ? ['name','programs','universities','tuition','deadline_months','languages','top_universities'] : ['age','pay','includes','description'];
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={close}>
    <section role="dialog" aria-modal="true" aria-label="StudyQA details" onClick={e => e.stopPropagation()} className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
      <div className="flex items-start justify-between gap-3"><h2 className="text-xl font-bold text-slate-900">{data?.name || 'StudyQA details'}</h2><button type="button" aria-label="Close details" onClick={close}><X size={20} /></button></div>
      {loading && <p className="mt-3 text-sm">Loading details.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      {data && <><dl className="mt-4 space-y-3">{keys.filter(key => data[key] != null && data[key] !== '').map(key => <div key={key}><dt className="text-xs font-bold uppercase text-slate-500">{key.replace(/_/g, ' ')}</dt><dd className="mt-1 whitespace-pre-line break-words text-sm text-slate-700">{displayValue(data[key])}</dd></div>)}</dl>
        <p className="mt-4 text-xs text-slate-500">Confirm current fees and entry requirements with the institution.</p>
        {data.url && <a href={data.url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-sky-700">StudyQA page <ExternalLink size={14} /></a>}</>}
    </section>
  </div>;
}
export function useStudyDetails() {
  const [detail, setDetail] = useState(null);
  async function open(kind, id) {
    setDetail({ kind, id, loading: true });
    try { const data = await getDetail(kind, id); setDetail(current => current?.kind === kind && current?.id === id ? { kind, id, data } : current); }
    catch (e) { setDetail(current => current?.kind === kind && current?.id === id ? { kind, id, error: studyError(e) } : current); }
  }
  return { detail, open, close: () => setDetail(null) };
}
export function Attribution() {
  return <p className="text-xs text-slate-500">Catalogue data by <a className="font-semibold text-sky-700 underline" href="https://studyqa.com" target="_blank" rel="noopener noreferrer">StudyQA</a>. Confirm details with the institution.</p>;
}
