import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { BookOpen, Search, ShieldCheck, Sparkles } from 'lucide-react';
import EligibilityProfile from './EligibilityProfile';
import CourseFinder from './CourseFinder';

function Overview() {
  return <main className="space-y-5">
    <header className="flex items-center gap-3"><span className="rounded-xl bg-sky-100 p-3 text-sky-800"><ShieldCheck size={24} /></span>
      <div><h1 className="text-2xl font-bold text-slate-900">Eligibility Check</h1><p className="text-sm text-slate-500">Explore course options and review entry requirements.</p></div></header>
    <div className="grid gap-4 md:grid-cols-2">{[
      { title: 'AI Eligibility', detail: 'Estimate skilled visa points and create a CRM lead.', path: '/eligibility-check/ai', icon: Sparkles },
      { title: 'Course Finder', detail: 'Shortlist saved college courses by budget, IELTS and marks.', path: '/eligibility-check/course-finder', icon: BookOpen },
    ].map(({ title, detail, path, icon: Icon }) => <Link key={path} to={path} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-sky-300 hover:shadow-md">
      <span className="inline-flex rounded-xl bg-sky-50 p-3 text-sky-700"><Icon size={22} /></span><h2 className="mt-4 text-lg font-bold text-slate-900">{title}</h2><p className="mt-1 text-sm text-slate-600">{detail}</p><span className="mt-4 inline-block text-sm font-semibold text-sky-700">Open page →</span>
    </Link>)}</div>
  </main>;
}

export default function EligibilityCheck({ section }) {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(Boolean(section));
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (section !== 'courses') { setLoading(false); return undefined; }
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
    <header className="flex items-center gap-3"><span className="rounded-xl bg-sky-100 p-3 text-sky-800"><Icon size={24} /></span><div><h1 className="text-2xl font-bold text-slate-900">{section === 'ai' ? 'AI Eligibility' : 'Course Finder'}</h1><p className="text-sm text-slate-500">{section === 'ai' ? 'Estimate Australian skilled visa points and create a CRM lead.' : 'Browse saved college course offerings.'}</p></div></header>
    {section === 'ai' ? <EligibilityProfile /> : loading ? <p className="text-sm text-slate-500">Loading courses.</p> : error ? <div role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{error} <button type="button" className="font-semibold underline" onClick={() => setRefresh(value => value + 1)}>Retry</button></div> : <CourseFinder courses={courses} />}
  </main>;
}
