import { useMemo, useState } from 'react';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900';
const number = value => value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value);

export default function CourseFinder({ courses }) {
  const [profile, setProfile] = useState({ budget: '', currency: 'AUD', ielts: '', marks: '', search: '', city: '' });
  const change = event => setProfile(current => ({ ...current, [event.target.name]: event.target.value }));
  const cities = [...new Set(courses.map(course => course.city).filter(Boolean))].sort();
  const matches = useMemo(() => {
    const term = profile.search.trim().toLowerCase();
    return courses.filter(course => (!profile.city || course.city === profile.city) && (!term || [course.courseName, course.collegeName, course.campus, course.city].some(value => String(value || '').toLowerCase().includes(term))))
      .map(course => {
        const checks = [];
        const tuition = number(course.tuitionFees), materials = number(course.materialFees);
        const budget = number(profile.budget), ielts = number(profile.ielts), marks = number(profile.marks);
        const cost = tuition === null || materials === null ? null : tuition + materials;
        if (budget !== null) checks.push(course.currency !== profile.currency || cost === null ? 'Budget review' : cost <= budget ? 'Budget matched' : 'Over budget');
        if (ielts !== null) checks.push(number(course.minimumIelts) === null ? 'IELTS review' : ielts >= Number(course.minimumIelts) ? 'IELTS matched' : 'Below IELTS minimum');
        if (marks !== null) checks.push(number(course.minimumMarks) === null ? 'Marks review' : marks >= Number(course.minimumMarks) ? 'Marks matched' : 'Below marks minimum');
        const failed = checks.filter(check => /Over budget|Below/.test(check)).length;
        const review = checks.filter(check => check.includes('review')).length;
        return { ...course, checks, failed, review };
      }).sort((a, b) => a.failed - b.failed || a.review - b.review || b.checks.filter(c => c.includes('matched')).length - a.checks.filter(c => c.includes('matched')).length || a.courseName.localeCompare(b.courseName));
  }, [courses, profile]);
  const shortlist = matches.filter(course => course.failed === 0);
  const pagination = useClientPagination(shortlist, 12, JSON.stringify(profile));
  const input = (name, label, props) => <label className="text-sm font-medium text-slate-700">{label}<input name={name} className={`${field} mt-1`} value={profile[name]} onChange={change} {...props} /></label>;
  return <section className="space-y-4">
    <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-3">
      {input('budget', 'Maximum course budget', { type: 'number', min: 0, step: '0.01' })}
      <label className="text-sm font-medium text-slate-700">Budget currency<select name="currency" className={`${field} mt-1`} value={profile.currency} onChange={change}>{['AUD', 'INR', 'USD', 'CAD', 'GBP', 'EUR'].map(value => <option key={value}>{value}</option>)}</select></label>
      {input('ielts', 'IELTS overall', { type: 'number', min: 0, max: 9, step: 0.5 })}
      {input('marks', 'Academic marks (%)', { type: 'number', min: 0, max: 100, step: '0.01' })}
      {input('search', 'Course or college', { type: 'search' })}
      <label className="text-sm font-medium text-slate-700">City<select name="city" className={`${field} mt-1`} value={profile.city} onChange={change}><option value="">All cities</option>{cities.map(city => <option key={city}>{city}</option>)}</select></label>
    </div>
    <p className="text-xs text-slate-500">Budget compares recorded tuition and material fees in the same currency. Missing requirements need review. Scholarships and exchange rates are not applied.</p>
    <p className="text-sm text-slate-600">{shortlist.length} shortlisted · {matches.length - shortlist.length} below entered requirements</p>
    {shortlist.length ? <><div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">{pagination.pageItems.map(course => <article key={course.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-bold text-slate-900">{course.courseName}</h2><p className="mt-1 text-sm text-slate-600">{course.collegeName}</p>
      <p className="mt-2 text-sm text-slate-500">{[course.campus, course.city].filter(Boolean).join(' · ') || 'Location not recorded'}</p>
      <p className="mt-2 text-sm text-slate-600">Tuition {course.tuitionFees ? `${course.currency} ${course.tuitionFees}` : 'not recorded'}</p>
      {course.checks.map(check => <span key={check} className={`mt-1 self-start rounded-full px-2 py-1 text-xs font-semibold ${check.includes('review') ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>{check}</span>)}
    </article>)}</div><PaginationControls {...pagination} onPageChange={pagination.setPage} /></> : <p className="rounded-xl bg-white p-6 text-sm text-slate-500">No matching saved courses. Adjust the profile or update course requirements.</p>}
  </section>;
}
