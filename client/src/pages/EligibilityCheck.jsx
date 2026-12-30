import { Link } from 'react-router-dom';
import { BookOpen, Search, ShieldCheck, Sparkles } from 'lucide-react';
import EligibilityProfile from './EligibilityProfile';
import CourseFinder from './CourseFinder';

function Overview() {
  return <main className="space-y-5">
    <header className="flex items-center gap-3"><span className="rounded-xl bg-sky-100 p-3 text-sky-800"><ShieldCheck size={24} /></span>
      <div><h1 className="text-2xl font-bold text-slate-900">Eligibility Check</h1><p className="text-sm text-slate-500">Explore study options and review entry requirements.</p></div></header>
    <div className="grid gap-4 md:grid-cols-2">{[
      { title:'AI Eligibility', detail:'Rank programmes using a study profile.', path:'/eligibility-check/ai', icon:Sparkles },
      { title:'Course Finder', detail:'Search programmes, universities, scholarships and deadlines.', path:'/eligibility-check/course-finder', icon:BookOpen },
    ].map(({title,detail,path,icon:Icon}) => <Link key={path} to={path} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:border-sky-300">
      <span className="inline-flex rounded-xl bg-sky-50 p-3 text-sky-700"><Icon size={22} /></span><h2 className="mt-4 text-lg font-bold text-slate-900">{title}</h2><p className="mt-1 text-sm text-slate-600">{detail}</p>
    </Link>)}</div>
  </main>;
}
export default function EligibilityCheck({ section }) {
  if (!section) return <Overview />;
  const Icon = section === 'ai' ? Sparkles : Search;
  return <main className="space-y-5">
    <header className="flex items-center gap-3"><span className="rounded-xl bg-sky-100 p-3 text-sky-800"><Icon size={24} /></span>
      <div><h1 className="text-2xl font-bold text-slate-900">{section === 'ai' ? 'AI Eligibility' : 'Course Finder'}</h1>
        <p className="text-sm text-slate-500">{section === 'ai' ? 'Find programmes that match your study profile with StudyQA.' : 'Explore the live StudyQA study catalogue.'}</p></div></header>
    {section === 'ai' ? <EligibilityProfile /> : <CourseFinder />}
  </main>;
}
