import { useMemo, useState } from 'react';
import { countryName, eligibilityLocations } from '../data/eligibilityLocations';

const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900';
const initial = { country: '', city: '', course: '', budget: '', currency: 'AUD', ielts: '', marks: '' };
const numeric = value => value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value);

function recommend(courses, profile) {
  const budget = numeric(profile.budget), ielts = numeric(profile.ielts), marks = numeric(profile.marks);
  const interest = profile.course.trim().toLowerCase();
  const candidates = courses.filter(course => {
    const country = countryName(course.country);
    return (!profile.country || country === profile.country)
      && (!profile.city || String(course.city || '').trim() === profile.city)
      && (!interest || String(course.courseName || '').toLowerCase().includes(interest));
  }).map(course => {
    const matches = [], review = [];
    let failed = false;
    if (profile.country) matches.push('Country matches ' + profile.country);
    if (profile.city) matches.push('City matches ' + profile.city);
    if (interest) matches.push('Course matches your interest');
    if (budget !== null) {
      const tuition = numeric(course.tuitionFees), materials = numeric(course.materialFees);
      if (course.currency !== profile.currency || tuition === null || materials === null) review.push('Confirm total fees in ' + profile.currency);
      else if (tuition + materials > budget) failed = true;
      else matches.push('Recorded tuition and materials within budget');
    }
    if (ielts !== null) {
      const minimum = numeric(course.minimumIelts);
      if (minimum === null) review.push('Confirm IELTS requirement');
      else if (ielts < minimum) failed = true;
      else matches.push('IELTS meets recorded minimum');
    }
    if (marks !== null) {
      const minimum = numeric(course.minimumMarks);
      if (minimum === null) review.push('Confirm academic marks requirement');
      else if (marks < minimum) failed = true;
      else matches.push('Marks meet recorded minimum');
    }
    return { ...course, matches, review, failed };
  }).filter(course => !course.failed && course.matches.length > 0)
    .sort((a, b) => a.review.length - b.review.length || b.matches.length - a.matches.length || a.collegeName.localeCompare(b.collegeName) || a.courseName.localeCompare(b.courseName));
  const colleges = new Map();
  for (const course of candidates) {
    if (!colleges.has(course.collegeName)) colleges.set(course.collegeName, course);
  }
  return [...colleges.values()];
}

export default function EligibilityProfile({ courses }) {
  const [profile, setProfile] = useState(initial);
  const [submitted, setSubmitted] = useState(null);
  const countries = useMemo(() => [...new Set([
    ...Object.keys(eligibilityLocations),
    ...courses.map(course => countryName(course.country)),
  ].filter(Boolean))].sort((a, b) => a.localeCompare(b)), [courses]);
  const cities = useMemo(() => [...new Set([
    ...(eligibilityLocations[profile.country] || []),
    ...courses
      .filter(course => countryName(course.country) === profile.country)
      .map(course => String(course.city || '').trim()),
  ].filter(Boolean))].sort((a, b) => a.localeCompare(b)), [courses, profile.country]);
  const results = useMemo(() => submitted ? recommend(courses, submitted) : [], [courses, submitted]);
  const update = event => {
    const { name, value } = event.target;
    setProfile(current => ({ ...current, [name]: value, ...(name === 'country' ? { city: '' } : {}) }));
    setSubmitted(null);
  };
  const input = (name, label, props = {}) => <label className="text-sm font-medium text-slate-700">{label}<input className={field} name={name} value={profile[name]} onChange={update} {...props} /></label>;
  const hasCriteria = Boolean(profile.country || profile.city || profile.course.trim() || profile.budget !== '' || profile.ielts !== '' || profile.marks !== '');
  return <section className="space-y-4">
    <form className="space-y-4 rounded-xl border border-slate-200 bg-white p-5" onSubmit={event => { event.preventDefault(); if (hasCriteria) setSubmitted({ ...profile }); }}>
      <h2 className="font-bold text-slate-900">Study profile</h2>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="text-sm font-medium text-slate-700">Country<select className={field} name="country" value={profile.country} onChange={update}><option value="">All countries</option>{countries.map(country => <option key={country}>{country}</option>)}</select></label>
        <label className="text-sm font-medium text-slate-700">City<select className={field} name="city" value={profile.city} onChange={update} disabled={!profile.country}><option value="">{profile.country ? 'All cities' : 'Select country first'}</option>{cities.map(city => <option key={city}>{city}</option>)}</select></label>
        {input('course', 'Course or study interest', { placeholder: 'e.g. Nursing' })}
        {input('budget', 'Maximum course budget', { type: 'number', min: 0, step: '0.01' })}
        <label className="text-sm font-medium text-slate-700">Budget currency<select className={field} name="currency" value={profile.currency} onChange={update}>{['AUD', 'INR', 'USD', 'CAD', 'GBP', 'EUR'].map(currency => <option key={currency}>{currency}</option>)}</select></label>
        {input('ielts', 'IELTS overall', { type: 'number', min: 0, max: 9, step: 0.5 })}
        {input('marks', 'Academic marks (%)', { type: 'number', min: 0, max: 100, step: '0.01' })}
      </div>
      <button type="submit" disabled={!hasCriteria} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50">Suggest colleges</button>
    </form>
    {submitted && <section className="space-y-3" aria-live="polite">
      <h2 className="text-lg font-bold text-slate-900">Recommended colleges</h2>
      <p className="text-sm text-slate-600">Ranked from saved courses using your entries. Requirements marked for review need confirmation.</p>
      {results.length ? results.slice(0, 5).map((course, index) => <article key={course.collegeName} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="font-bold text-slate-900">{index + 1}. {course.collegeName}</h3>
        <p className="text-sm text-slate-600">{[course.courseName, course.city, countryName(course.country)].filter(Boolean).join(' · ')}</p>
        <p className="text-sm text-slate-600">Tuition {course.tuitionFees !== '' && course.tuitionFees != null ? course.currency + ' ' + course.tuitionFees : 'not recorded'}</p>
        <ul className="list-disc pl-5 text-sm text-emerald-800">{course.matches.map(reason => <li key={reason}>{reason}</li>)}</ul>
        {course.review.length > 0 && <ul className="list-disc pl-5 text-sm text-amber-800">{course.review.map(reason => <li key={reason}>{reason}</li>)}</ul>}
      </article>) : <p className="rounded-xl bg-white p-5 text-sm text-slate-600">No matching saved colleges. Adjust your preferences or add course requirements in Colleges & Courses.</p>}
      <p className="text-xs text-slate-500">Budget comparisons use recorded tuition and material fees in the same currency. Scholarships and exchange rates are not applied.</p>
    </section>}
  </section>;
}
