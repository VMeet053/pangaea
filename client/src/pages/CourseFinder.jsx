import { useMemo, useState } from 'react';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';
import { countryName, eligibilityLocations } from '../data/eligibilityLocations';

const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900';
const number = value => value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value);

export default function CourseFinder({ courses }) {
  const [profile, setProfile] = useState({ budget: '', currency: 'AUD', ielts: '', marks: '', country: '', college: '', course: '', city: '' });
  const change = event => {
    const { name, value } = event.target;
    const reset = name === 'country' ? { college: '', course: '', city: '' } : name === 'college' ? { course: '', city: '' } : name === 'course' ? { city: '' } : {};
    setProfile(current => ({ ...current, [name]: value, ...reset }));
  };
  const countries = [...new Set([
    ...Object.keys(eligibilityLocations),
    ...courses.map(course => countryName(course.country)),
  ].filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const countryCourses = courses.filter(course => profile.country && countryName(course.country) === profile.country);
  const colleges = [...new Set(countryCourses.map(course => course.collegeName).filter(Boolean))].sort();
  const collegeCourses = countryCourses.filter(course => profile.college && course.collegeName === profile.college);
  const courseNames = [...new Set(collegeCourses.map(course => course.courseName).filter(Boolean))].sort();
  const cities = [...new Set(collegeCourses.filter(course => profile.course && course.courseName === profile.course).map(course => String(course.city || '').trim()).filter(Boolean))].sort();
  const matches = useMemo(() => {
    return courses.filter(course => (!profile.country || countryName(course.country) === profile.country)
      && (!profile.college || course.collegeName === profile.college)
      && (!profile.course || course.courseName === profile.course)
      && (!profile.city || String(course.city || '').trim() === profile.city))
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
      <label className="text-sm font-medium text-slate-700">Country<select name="country" className={`${field} mt-1`} value={profile.country} onChange={change}><option value="">All countries</option>{countries.map(country => <option key={country}>{country}</option>)}</select></label>
      <label className="text-sm font-medium text-slate-700">College<select name="college" className={`${field} mt-1`} value={profile.college} onChange={change} disabled={!profile.country}><option value="">{profile.country ? 'All colleges' : 'Select country first'}</option>{colleges.map(college => <option key={college}>{college}</option>)}</select></label>
      <label className="text-sm font-medium text-slate-700">Course<select name="course" className={`${field} mt-1`} value={profile.course} onChange={change} disabled={!profile.college}><option value="">{profile.college ? 'All courses' : 'Select college first'}</option>{courseNames.map(course => <option key={course}>{course}</option>)}</select></label>
      <label className="text-sm font-medium text-slate-700">City<select name="city" className={`${field} mt-1`} value={profile.city} onChange={change} disabled={!profile.course}><option value="">{profile.course ? 'All cities' : 'Select course first'}</option>{cities.map(city => <option key={city}>{city}</option>)}</select></label>
      {input('budget', 'Maximum course budget', { type: 'number', min: 0, step: '0.01' })}
      <label className="text-sm font-medium text-slate-700">Budget currency<select name="currency" className={`${field} mt-1`} value={profile.currency} onChange={change}>{['AUD', 'INR', 'USD', 'CAD', 'GBP', 'EUR'].map(value => <option key={value}>{value}</option>)}</select></label>
      {input('ielts', 'IELTS overall', { type: 'number', min: 0, max: 9, step: 0.5 })}
      {input('marks', 'Academic marks (%)', { type: 'number', min: 0, max: 100, step: '0.01' })}
    </div>
    <p className="text-xs text-slate-500">Courses are ranked by budget, IELTS and marks. Budget compares recorded tuition and material fees in the same currency. Missing requirements need review. Scholarships and exchange rates are not applied.</p>
    {courses.some(course => !countryName(course.country)) && <p className="text-xs text-amber-700">Some saved courses have no country. Add it in Colleges & Courses to include them in country filters.</p>}
    <p className="text-sm text-slate-600">{shortlist.length} shortlisted · {matches.length - shortlist.length} below entered requirements</p>
    {shortlist.length ? <><div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">{pagination.pageItems.map(course => <article key={course.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      {course.checks.some(check => check.includes('matched')) && course.id === shortlist[0].id && <span className="mb-2 self-start rounded-full bg-sky-100 px-2 py-1 text-xs font-semibold text-sky-800">Top ranked match</span>}
      <h2 className="font-bold text-slate-900">{course.courseName}</h2><p className="mt-1 text-sm text-slate-600">{course.collegeName}</p>
      <p className="mt-2 text-sm text-slate-500">{[course.campus, course.city].filter(Boolean).join(' · ') || 'Location not recorded'}</p>
      <p className="mt-2 text-sm text-slate-600">Tuition {course.tuitionFees ? `${course.currency} ${course.tuitionFees}` : 'not recorded'}</p>
      {countryName(course.country) && <p className="text-sm text-slate-500">Country · {countryName(course.country)}</p>}
      {course.checks.length > 0 && <p className="mt-2 text-xs font-medium text-slate-600">Match reasons</p>}
      {course.checks.map(check => <span key={check} className={`mt-1 self-start rounded-full px-2 py-1 text-xs font-semibold ${check.includes('review') ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>{check}</span>)}
    </article>)}</div><PaginationControls {...pagination} onPageChange={pagination.setPage} /></> : <p className="rounded-xl bg-white p-6 text-sm text-slate-500">No matching saved courses. Adjust the profile or update course requirements.</p>}
  </section>;
}
