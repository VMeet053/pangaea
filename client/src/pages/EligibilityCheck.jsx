import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { BookOpen, Calendar, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { COURSE_CATALOG } from '../data/courseCatalog';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const levels = ['Year 10', 'Year 12', 'Certificate I', 'Certificate II', 'Certificate III', 'Certificate IV', 'Diploma', 'Advanced Diploma', 'Bachelor', 'Graduate Certificate', 'Graduate Diploma', 'Master', 'Doctorate'];
const catalogLevels = new Map(COURSE_CATALOG.flatMap(group => group.courses.map(name => [name.toLowerCase(), group.label])));
const levelFor = name => catalogLevels.get(String(name || '').toLowerCase()) || 'Unclassified';
const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100';
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50';
const fee = (currency, value) => value === '' || value == null ? 'Not recorded' : `${currency || ''} ${value}`.trim();

function Overview() {
  return <main className="space-y-5">
    <header className="flex items-center gap-3"><span className="rounded-xl bg-sky-100 p-3 text-sky-800"><ShieldCheck size={24} /></span>
      <div><h1 className="text-2xl font-bold text-slate-900">Eligibility Check</h1><p className="text-sm text-slate-500">Explore course options and review entry requirements.</p></div></header>
    <div className="grid gap-4 md:grid-cols-2">{[
      { title: 'AI Eligibility', detail: 'Review a learner’s qualifications against verified course requirements.', path: '/eligibility-check/ai', icon: Sparkles },
      { title: 'Course Finder', detail: 'Search saved college courses by name, location and qualification level.', path: '/eligibility-check/course-finder', icon: BookOpen },
    ].map(({ title, detail, path, icon: Icon }) => <Link key={path} to={path} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-sky-300 hover:shadow-md">
      <span className="inline-flex rounded-xl bg-sky-50 p-3 text-sky-700"><Icon size={22} /></span><h2 className="mt-4 text-lg font-bold text-slate-900">{title}</h2><p className="mt-1 text-sm text-slate-600">{detail}</p><span className="mt-4 inline-block text-sm font-semibold text-sky-700">Open page →</span>
    </Link>)}</div>
  </main>;
}

function CourseFinder({ courses }) {
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  const [level, setLevel] = useState('');
  const cities = [...new Set(courses.map(course => course.city).filter(Boolean))].sort();
  const availableLevels = [...new Set(courses.map(course => levelFor(course.courseName)))].sort();
  const filtered = useMemo(() => courses.filter(course => {
    const term = search.trim().toLowerCase();
    return (!city || course.city === city) && (!level || levelFor(course.courseName) === level)
      && (!term || [course.courseName, course.collegeName, course.campus, course.city].some(value => String(value || '').toLowerCase().includes(term)));
  }), [courses, search, city, level]);
  const pagination = useClientPagination(filtered, 12, `${search}|${city}|${level}`);
  return <section className="space-y-4">
    <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-3">
      <label className="text-sm font-medium text-slate-700">Search courses<input type="search" className={`${field} mt-1`} placeholder="Course, college or campus" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <label className="text-sm font-medium text-slate-700">City<select className={`${field} mt-1`} value={city} onChange={event => setCity(event.target.value)}><option value="">All cities</option>{cities.map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="text-sm font-medium text-slate-700">Qualification level<select className={`${field} mt-1`} value={level} onChange={event => setLevel(event.target.value)}><option value="">All levels</option>{availableLevels.map(value => <option key={value}>{value}</option>)}</select></label>
    </div>
    <p className="text-sm text-slate-500">{filtered.length} course offering{filtered.length === 1 ? '' : 's'} found</p>
    {filtered.length ? <><div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">{pagination.pageItems.map(course => <article key={course.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <span className="self-start rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800">{levelFor(course.courseName)}</span>
      <h2 className="mt-3 font-bold text-slate-900">{course.courseName}</h2><p className="mt-1 text-sm text-slate-600">{course.collegeName}</p>
      <p className="mt-2 text-sm text-slate-500">{[course.campus, course.city].filter(Boolean).join(' · ') || 'Location not recorded'}</p>
      <p className="mt-3 text-sm text-slate-600">Tuition {fee(course.currency, course.tuitionFees)}</p>
      {course.durationMonths && <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-500"><Calendar size={15} />{course.durationMonths} months</p>}
      <Link to={`/eligibility-check/ai?course=${encodeURIComponent(course.id)}`} className="mt-4 self-start text-sm font-semibold text-sky-700 hover:underline">Review eligibility →</Link>
    </article>)}</div><PaginationControls {...pagination} onPageChange={pagination.setPage} /></> : <p className="rounded-xl bg-white p-6 text-center text-sm text-slate-500">No matching saved courses. Try changing the filters.</p>}
  </section>;
}

function EligibilityReview({ courses }) {
  const [params] = useSearchParams();
  const [courseId, setCourseId] = useState(params.get('course') || '');
  const [qualification, setQualification] = useState('');
  const [minimum, setMinimum] = useState('');
  const [english, setEnglish] = useState('unknown');
  const [prerequisites, setPrerequisites] = useState('unknown');
  const [result, setResult] = useState(null);
  const selected = courses.find(course => course.id === courseId);
  const check = event => {
    event.preventDefault();
    const meets = qualification && minimum ? levels.indexOf(qualification) >= levels.indexOf(minimum) : null;
    setResult([
      { label: 'Academic level', status: meets === null ? 'Review required' : meets ? 'Meets entered minimum' : 'Below entered minimum' },
      { label: 'English requirement', status: english === 'yes' ? 'Confirmed by reviewer' : english === 'no' ? 'Not met' : 'Review required' },
      { label: 'Other prerequisites', status: prerequisites === 'yes' ? 'Confirmed by reviewer' : prerequisites === 'no' ? 'Not met' : 'Review required' },
    ]);
  };
  const change = setter => event => { setter(event.target.value); setResult(null); };
  return <section className="space-y-4">
    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">This preliminary screening compares the information you enter. Verify current entry requirements with the provider. No AI service is connected.</p>
    <form onSubmit={check} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-bold text-slate-900">Course and learner details</h2>
      <label className="block text-sm font-medium text-slate-700">Saved course<select className={`${field} mt-1`} value={courseId} onChange={change(setCourseId)}><option value="">Select a course</option>{courses.map(course => <option key={course.id} value={course.id}>{course.courseName} · {course.collegeName} · {course.campus}</option>)}</select></label>
      {selected && <p className="text-xs text-slate-500">{selected.city || 'City not recorded'} · {levelFor(selected.courseName)}</p>}
      <div className="grid gap-4 md:grid-cols-2">{[["Learner’s highest qualification", qualification, setQualification], ['Provider minimum qualification', minimum, setMinimum]].map(([label, value, setter]) => <label key={label} className="text-sm font-medium text-slate-700">{label}<select className={`${field} mt-1`} value={value} onChange={change(setter)}><option value="">Select level</option>{levels.map(level => <option key={level}>{level}</option>)}</select></label>)}</div>
      <p className="text-xs text-slate-500">Enter the minimum from the provider’s current requirements. Overseas qualifications may need an equivalency assessment.</p>
      <div className="grid gap-4 md:grid-cols-2">{[['English requirement verified', english, setEnglish], ['Other prerequisites verified', prerequisites, setPrerequisites]].map(([label, value, setter]) => <label key={label} className="text-sm font-medium text-slate-700">{label}<select className={`${field} mt-1`} value={value} onChange={change(setter)}><option value="unknown">Unknown / review needed</option><option value="yes">Yes, met</option><option value="no">No, not met</option></select></label>)}</div>
      <button type="submit" className={primary}><ShieldCheck size={17} />Review checklist</button>
    </form>
    {result && <section role="status" className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-bold text-slate-900">Screening result</h2><div className="mt-3 divide-y divide-slate-100">{result.map(item => <div key={item.label} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{item.label}</span><span className={item.status.includes('Meets') || item.status.includes('Confirmed') ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>{item.status}</span></div>)}</div><p className="text-xs text-slate-500">A provider must confirm admission and any additional requirements.</p></section>}
  </section>;
}

export default function EligibilityCheck({ section }) {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(Boolean(section));
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!section) { setLoading(false); return undefined; }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    axios.get('/api/eligibility-check/courses', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setCourses(Array.isArray(data) ? data : []); })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load the course catalog. Please try again.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [section, refresh]);
  if (!section) return <Overview />;
  const Icon = section === 'ai' ? Sparkles : Search;
  return <main className="space-y-5">
    <header className="flex items-center gap-3"><span className="rounded-xl bg-sky-100 p-3 text-sky-800"><Icon size={24} /></span><div><h1 className="text-2xl font-bold text-slate-900">{section === 'ai' ? 'AI Eligibility' : 'Course Finder'}</h1><p className="text-sm text-slate-500">{section === 'ai' ? 'Review a preliminary course eligibility checklist.' : 'Browse saved college course offerings.'}</p></div></header>
    {loading ? <p className="text-sm text-slate-500">Loading courses.</p> : error ? <div role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{error} <button type="button" className="font-semibold underline" onClick={() => setRefresh(value => value + 1)}>Retry</button></div> : section === 'ai' ? <EligibilityReview courses={courses} /> : <CourseFinder courses={courses} />}
  </main>;
}
