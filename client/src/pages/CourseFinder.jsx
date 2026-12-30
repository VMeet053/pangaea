import { useEffect, useState } from 'react';
import { currencies, options, searchCatalogue, studyError, useStudyQaFilters } from '../lib/studyqa';
import { Attribution, FilterStatus, InputField, SelectField, StudyCard, StudyDetails, useStudyDetails } from '../components/StudyQaUI';

const sections = [
  ['programs','Programmes'], ['universities','Universities'], ['scholarships','Scholarships'], ['deadlines','Deadlines'], ['internships','Internships']
];
const configs = {
  programs: ['q','country','region','city','level','discipline','lang','format','uni','budget_min','budget_max','budget_currency','duration_min','duration_max','deadline_from','deadline_to','sort'],
  universities: ['q','country','region','city','level','rank_max','sort'],
  scholarships: ['q','country','level','field','coverage','deadline_from','deadline_to','sort'],
  deadlines: ['kind','country','region','level','discipline','from','to'],
  internships: ['q','paid']
};
const labels = {
  q:'Search', country:'Country', region:'Region', city:'City', level:'Study level', discipline:'Discipline',
  lang:'Language of instruction', format:'Study format', uni:'University slug or ID', budget_min:'Minimum annual tuition',
  budget_max:'Maximum annual tuition', budget_currency:'Budget currency', duration_min:'Minimum months',
  duration_max:'Maximum months', deadline_from:'Deadline from', deadline_to:'Deadline to', sort:'Sort by',
  rank_max:'Maximum world rank', field:'Field of study', coverage:'Scholarship coverage', kind:'Deadline type',
  from:'Window from', to:'Window to', paid:'Paid internship'
};
const numeric = ['budget_min','budget_max','duration_min','duration_max','rank_max'];
const dates = ['deadline_from','deadline_to','from','to'];
const initial = { budget_currency: 'AUD' };
function choicesFor(key, kind, filters) {
  const lists = { country:filters.countries, region:filters.regions, level:filters.levels, discipline:filters.disciplines, field:filters.disciplines, lang:filters.languages, format:filters.formats, coverage:filters.scholarship_coverage };
  if (key in lists) return options(lists[key]);
  if (key === 'budget_currency') return currencies;
  if (key === 'sort') return kind === 'programs' ? filters.program_sorts : kind === 'universities' ? ['popular','rank_asc','programs_desc','students_desc','name'] : ['popular','deadline_upcoming','amount_desc','name'];
  if (key === 'kind') return [{value:'program',label:'Programmes'},{value:'scholarship',label:'Scholarships'}];
  if (key === 'paid') return [{value:'1',label:'Paid'},{value:'0',label:'Unpaid'}];
  return null;
}
export default function CourseFinder() {
  const { filters, error: filterError, retry } = useStudyQaFilters();
  const [kind, setKind] = useState('programs');
  const [draft, setDraft] = useState(initial);
  const [applied, setApplied] = useState(initial);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const details = useStudyDetails();
  useEffect(() => {
    if (!filters) return undefined;
    let active = true;
    setBusy(true); setError(''); setResult(null);
    const params = Object.fromEntries(Object.entries(applied).filter(([k,v]) => configs[kind].includes(k) && v !== ''));
    searchCatalogue(kind, { ...params, page, per_page: 10 })
      .then(data => { if (active) setResult(data); })
      .catch(e => { if (active) setError(studyError(e)); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [filters, kind, applied, page, attempt]);
  function switchKind(next) {
    if (next === kind) return;
    setKind(next); setDraft(initial); setApplied(initial); setPage(1);
  }
  function submit(e) { e.preventDefault(); setPage(1); setApplied({ ...draft }); }
  function browseUniversity(university) {
    const next = { ...initial, uni: String(university.id) };
    setKind('programs'); setDraft(next); setApplied(next); setPage(1);
  }
  if (!filters) return <FilterStatus error={filterError} retry={retry} />;
  return <section className="space-y-5">
    <nav aria-label="Study catalogue sections" className="flex flex-wrap gap-2">
      {sections.map(([id,label]) => <button key={id} type="button" aria-pressed={id === kind} onClick={() => switchKind(id)}
        className={'rounded-lg px-4 py-2 text-sm font-semibold ' + (id === kind ? 'bg-sky-700 text-white' : 'border border-slate-200 bg-white text-slate-700')}>{label}</button>)}
    </nav>
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-lg font-bold text-slate-900">Find {sections.find(s => s[0] === kind)[1].toLowerCase()}</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {configs[kind].map(key => {
          const choices = choicesFor(key, kind, filters);
          const change = value => setDraft(d => ({ ...d, [key]: value }));
          return choices ? <SelectField key={key} label={labels[key]} value={draft[key] || ''} onChange={change} choices={choices} placeholder={key === 'budget_currency' ? null : 'Any'} /> :
            <InputField key={key} label={labels[key]} value={draft[key] || ''} onChange={change}
              type={numeric.includes(key) ? 'number' : dates.includes(key) ? 'date' : 'text'}
              min={numeric.includes(key) ? (key === 'rank_max' ? 1 : 0) : undefined} step={numeric.includes(key) ? 'any' : undefined}
              placeholder={key === 'q' ? 'Search by name or keyword' : undefined} />;
        })}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Search StudyQA</button>
        <button type="button" onClick={() => { setDraft(initial); setApplied({ ...initial }); setPage(1); }} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Reset filters</button>
        {draft.country && <button type="button" onClick={() => details.open('countries', draft.country)} className="text-sm font-semibold text-sky-700 underline">Country overview</button>}
      </div>
      {kind === 'programs' && <p className="text-xs text-slate-500">Budget filters compare annual tuition. Fees and dates may change. Open a programme for requirements.</p>}
    </form>
    {busy && <p role="status" className="text-sm text-slate-500">Searching StudyQA.</p>}
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-4 text-sm text-rose-800">{error} <button type="button" className="font-semibold underline" onClick={() => setAttempt(n => n + 1)}>Retry</button></p>}
    {result && <section className="space-y-3" aria-live="polite">
      <p className="text-sm text-slate-600">{result.meta?.total ?? result.data.length} results</p>
      {result.data.length ? <div className="grid gap-4 lg:grid-cols-2">{result.data.map((item,i) => <StudyCard key={(item.item?.id || item.id || i) + '-' + i} item={item} kind={kind} onDetail={details.open} onBrowse={browseUniversity} />)}</div> : <p className="rounded-lg bg-white p-4 text-sm text-slate-600">No results. Adjust the filters and search again.</p>}
      <div className="flex items-center gap-3 text-sm">
        <button type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-40">Previous</button>
        <span>Page {page} of {result.meta?.pages || 1}</span>
        <button type="button" disabled={page >= (result.meta?.pages || 1) || (page + 1) * 10 > 1000} onClick={() => setPage(p => p + 1)} className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-40">Next</button>
      </div>
    </section>}
    <Attribution /><StudyDetails detail={details.detail} close={details.close} />
  </section>;
}
