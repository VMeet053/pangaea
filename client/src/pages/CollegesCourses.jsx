import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { GraduationCap, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { COURSE_CATALOG, COURSE_NAME_SET } from '../data/courseCatalog';
import { campusLocation, campusNameForCourse } from '../lib/collegeCampus';

const CUSTOM_COURSE = '__custom_course__';

const CURRENCIES = [
  { code: 'AUD', label: 'AUD (A$)', symbol: 'A$' },
  { code: 'INR', label: 'INR (₹)', symbol: '₹' },
  { code: 'USD', label: 'USD ($)', symbol: '$' },
  { code: 'CAD', label: 'CAD (C$)', symbol: 'C$' },
  { code: 'GBP', label: 'GBP (£)', symbol: '£' },
  { code: 'EUR', label: 'EUR (€)', symbol: '€' },
];

const currencySymbol = code => CURRENCIES.find(currency => currency.code === code)?.symbol || '$';

function formatFee(amount, currency) {
  if (amount === '' || amount === null || amount === undefined) return '—';
  const number = Number(amount);
  const formatted = Number.isFinite(number) ? new Intl.NumberFormat('en-AU', { maximumFractionDigits: 2 }).format(number) : amount;
  return `${currencySymbol(currency)} ${formatted} ${currency || 'AUD'}`;
}

function FeeInput({ value, onChange, placeholder, ariaLabel, disabled, fieldClass }) {
  return <label className="relative block min-w-0">
    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-slate-500">{currencySymbol(ariaLabel?.currency)}</span>
    <input type="number" min="0" step="0.01" value={value} onChange={onChange} placeholder={placeholder} aria-label={ariaLabel?.label} disabled={disabled} className={`${fieldClass} pl-10`} />
  </label>;
}

const emptyCourse = (campus, city = '', currency = 'AUD') => ({
  courseName: '',
  tuitionFees: '',
  materialFees: '',
  durationMonths: '',
  scholarshipFees: '',
  campus: campus || '',
  city: city || '',
  currency: currency || 'AUD',
  customCourseName: false,
});

function AddCollegeModal({ college, saving, onClose, onSave }) {
  const editing = Boolean(college);
  const [collegeName, setCollegeName] = useState(() => college?.collegeName || '');
  const [city, setCity] = useState(() => college?.city || '');
  const [branches, setBranches] = useState(() => (college?.branches || []).map(campusLocation)
    .filter(location => location.campus && location.campus.toLocaleLowerCase() !== String(college?.collegeName || '').trim().toLocaleLowerCase()));
  const [branchDraft, setBranchDraft] = useState('');
  const [branchCityDraft, setBranchCityDraft] = useState('');
  const [courses, setCourses] = useState(() => college?.courses?.length
    ? college.courses.map(course => {
      const campus = campusNameForCourse(college, course);
      const campusCity = (college.branches || []).map(campusLocation).find(location => location.campus === campus)?.city || '';
      return { ...emptyCourse(campus, campusCity), ...course, campus, city: course.city || campusCity, currency: course.currency || 'AUD', customCourseName: Boolean(course.courseName && !COURSE_NAME_SET.has(course.courseName)) };
    })
    : [emptyCourse('')]);
  const [sameCourseDetails, setSameCourseDetails] = useState(false);
  const [error, setError] = useState('');

  const campuses = branches.filter(location => location.campus.trim() && location.campus.toLocaleLowerCase() !== collegeName.trim().toLocaleLowerCase());
  const campusCity = campus => campuses.find(location => location.campus === campus)?.city || '';

  const addBranch = () => {
    const name = branchDraft.trim();
    if (!name) return;
    if (name.toLocaleLowerCase() === collegeName.trim().toLocaleLowerCase() || campuses.some(location => location.campus.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError('This campus is already in the list.');
      return;
    }
    setBranches(current => [...current, { campus: name, city: branchCityDraft.trim() }]);
    setBranchDraft('');
    setBranchCityDraft('');
    setError('');
  };

  const updateCourse = (index, field, value) => {
    setCourses(current => current.map((course, courseIndex) => {
      if (courseIndex === index) return { ...course, [field]: value };
      if (sameCourseDetails && index === 0 && field !== 'courseName') return { ...course, [field]: value };
      return course;
    }));
  };

  const addCourse = () => {
    const firstCourse = courses[0] || emptyCourse(campuses[0]?.campus, campuses[0]?.city);
    const nextCourse = sameCourseDetails
      ? { ...firstCourse, courseName: '', customCourseName: false }
      : emptyCourse(campuses[0]?.campus, campuses[0]?.city);
    setCourses(current => [...current, nextCourse]);
  };

  const toggleSameCourseDetails = checked => {
    setSameCourseDetails(checked);
    if (!checked || !courses.length) return;
    const firstCourse = courses[0];
    setCourses(current => current.map((course, index) => index === 0 ? course : ({
      ...course,
      tuitionFees: firstCourse.tuitionFees,
      materialFees: firstCourse.materialFees,
      durationMonths: firstCourse.durationMonths,
      scholarshipFees: firstCourse.scholarshipFees,
      campus: firstCourse.campus,
      city: firstCourse.city,
      currency: firstCourse.currency,
    })));
  };

  const submit = async event => {
    event.preventDefault();
    setError('');
    if (!collegeName.trim()) {
      setError('College name is required.');
      return;
    }
    if (courses.some(course => !course.courseName.trim() || !course.campus)) {
      setError('Enter a course name and select its campus for every course.');
      return;
    }
    const saveError = await onSave({
      collegeName: collegeName.trim(),
      city: city.trim(),
      branches,
      courses: courses.map(({ customCourseName, ...course }) => ({
        ...course,
        courseName: course.courseName.trim(),
        tuitionFees: course.tuitionFees.trim(),
        materialFees: course.materialFees.trim(),
        durationMonths: course.durationMonths.trim(),
        scholarshipFees: course.scholarshipFees.trim(),
        city: String(course.city || '').trim(),
        currency: course.currency || 'AUD',
      })),
    });
    if (saveError) setError(saveError);
    else onClose();
  };

  const fieldClass = 'min-w-0 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-100 disabled:bg-slate-50 disabled:text-slate-400';

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px]" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="add-college-title" className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/10">
      <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
        <div><h2 id="add-college-title" className="text-lg font-bold tracking-tight text-slate-900">{editing ? 'Edit college' : 'Add college'}</h2><p className="mt-1 text-xs text-slate-500">Manage college locations, courses and fee currencies.</p></div>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"><X size={18} /></button>
      </header>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto bg-slate-50/60 p-4 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5 text-xs font-medium text-slate-600">
            <span>College Name <b className="text-red-600">*</b></span>
            <input autoFocus required value={collegeName} onChange={event => {
              const nextName = event.target.value;
              setCollegeName(nextName);
            }} className={fieldClass} />
          </label>
          <label className="block space-y-1.5 text-xs font-medium text-slate-600"><span>Main Campus City</span><input value={city} onChange={event => setCity(event.target.value)} placeholder="College city" className={fieldClass} /></label>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-800">Campuses</h3>
            <p className="mt-1 text-xs text-slate-500">Add the campus name and city. Courses can then be assigned to a campus.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input value={branchDraft} onChange={event => setBranchDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addBranch(); } }} placeholder="Campus name" className={fieldClass} />
              <input value={branchCityDraft} onChange={event => setBranchCityDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addBranch(); } }} placeholder="City, e.g. Melbourne" className={fieldClass} />
              <button type="button" onClick={addBranch} className="shrink-0 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-sky-200 hover:bg-sky-50 hover:text-sky-800">Add campus</button>
            </div>
            {campuses.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{campuses.map(location => <span key={location.campus} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">{location.campus}{location.city ? ` · ${location.city}` : ''}<button type="button" onClick={() => { setBranches(current => current.filter(item => item.campus !== location.campus)); setCourses(current => current.map(course => course.campus === location.campus ? { ...course, campus: '', city: '' } : course)); }} aria-label={`Remove ${location.campus}`} className="ml-1 text-slate-500 hover:text-red-600"><X size={13} /></button></span>)}</div>}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-800">Courses</h3>
            <p className="mt-1 text-xs text-slate-500">Choose a campus and its city for each course. Fee amounts use the selected currency.</p>
            <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={sameCourseDetails} onChange={event => toggleSameCourseDetails(event.target.checked)} className="mt-0.5 accent-emerald-700" />
              <span>Same fees, currency, duration, scholarship, and campus. Only the course name changes.</span>
            </label>
            <div className="mt-3 space-y-3">
              {courses.map((course, index) => {
                const detailsDisabled = sameCourseDetails && index > 0;
                return <div key={index} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-slate-500">Course {index + 1}</span>{courses.length > 1 && <button type="button" onClick={() => setCourses(current => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove course ${index + 1}`} className="rounded p-1 text-red-500 hover:bg-red-50"><Trash2 size={15} /></button>}</div>
                  <div className="grid items-start gap-2 sm:grid-cols-3">
                    <div className="space-y-2">
                      <select required value={course.customCourseName ? CUSTOM_COURSE : course.courseName} onChange={event => {
                        const selected = event.target.value;
                        setCourses(current => current.map((item, itemIndex) => itemIndex === index ? {
                          ...item,
                          courseName: selected === CUSTOM_COURSE ? '' : selected,
                          customCourseName: selected === CUSTOM_COURSE,
                        } : item));
                      }} aria-label={`Course name for course ${index + 1}`} className={fieldClass}>
                        <option value="">Select course</option>
                        {COURSE_CATALOG.map(section => <optgroup key={section.label} label={section.label}>{section.courses.map(name => <option key={name} value={name}>{name}</option>)}</optgroup>)}
                        <option value={CUSTOM_COURSE}>Other (enter manually)</option>
                      </select>
                      {course.customCourseName && <input required value={course.courseName} onChange={event => updateCourse(index, 'courseName', event.target.value)} placeholder="Enter course name" aria-label={`Custom course name for course ${index + 1}`} className={fieldClass} />}
                    </div>
                    <select value={course.currency || 'AUD'} onChange={event => updateCourse(index, 'currency', event.target.value)} aria-label={`Fee currency for course ${index + 1}`} disabled={detailsDisabled} className={fieldClass}>{CURRENCIES.map(currency => <option key={currency.code} value={currency.code}>{currency.label}</option>)}</select>
                    <FeeInput value={course.tuitionFees} onChange={event => updateCourse(index, 'tuitionFees', event.target.value)} placeholder="Tuition" ariaLabel={{ label: `Tuition for course ${index + 1}`, currency: course.currency }} disabled={detailsDisabled} fieldClass={fieldClass} />
                    <FeeInput value={course.materialFees} onChange={event => updateCourse(index, 'materialFees', event.target.value)} placeholder="Material" ariaLabel={{ label: `Material fees for course ${index + 1}`, currency: course.currency }} disabled={detailsDisabled} fieldClass={fieldClass} />
                    <input type="number" min="0" step="1" value={course.durationMonths} onChange={event => updateCourse(index, 'durationMonths', event.target.value)} placeholder="Duration (months)" aria-label={`Duration for course ${index + 1}`} disabled={detailsDisabled} className={fieldClass} />
                    <FeeInput value={course.scholarshipFees} onChange={event => updateCourse(index, 'scholarshipFees', event.target.value)} placeholder="Scholarship fees" ariaLabel={{ label: `Scholarship fees for course ${index + 1}`, currency: course.currency }} disabled={detailsDisabled} fieldClass={fieldClass} />
                    <select required value={course.campus} onChange={event => { const campus = event.target.value; updateCourse(index, 'campus', campus); updateCourse(index, 'city', campusCity(campus)); }} aria-label={`Campus for course ${index + 1}`} disabled={detailsDisabled} className={fieldClass}>
                      <option value="">Campus</option>
                      {campuses.map(location => <option key={location.campus} value={location.campus}>{location.campus}</option>)}
                    </select>
                    <input value={course.city || ''} onChange={event => updateCourse(index, 'city', event.target.value)} aria-label={`City for course ${index + 1}`} disabled={detailsDisabled} placeholder="City" className={fieldClass} />
                  </div>
                </div>;
              })}
            </div>
            <button type="button" onClick={addCourse} className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-dashed border-sky-300 bg-sky-50/70 px-3.5 py-2 text-sm font-semibold text-sky-800 transition hover:bg-sky-50"><Plus size={15} />Add course</button>
          </section>

          {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-slate-100 bg-white px-5 py-3.5 sm:px-6">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60">{saving ? 'Saving…' : editing ? 'Save changes' : 'Save'}</button>
        </footer>
      </form>
    </section>
  </div>;
}

export default function CollegesCourses() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [addCollegeOpen, setAddCollegeOpen] = useState(false);
  const [error, setError] = useState('');

  const loadColleges = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      await axios.get('/api/colleges');
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load the college catalog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadColleges(); }, [loadColleges]);

  const saveCollege = async (payload, collegeId = null) => {
    setSaving(true);
    try {
      if (collegeId) await axios.put(`/api/colleges/${collegeId}`, payload);
      else await axios.post('/api/colleges', payload);
      await loadColleges();
      return '';
    } catch (saveError) {
      return saveError.response?.data?.detail || 'Could not save this college.';
    } finally {
      setSaving(false);
    }
  };

  return <div className="w-full space-y-4 pb-8">
    <header className="relative isolate overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-900 via-slate-800 to-sky-950 px-5 py-6 shadow-sm sm:px-7 sm:py-7">
      <div aria-hidden="true" className="absolute -right-10 -top-20 -z-10 h-64 w-64 rounded-full bg-sky-400/10 blur-3xl" />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-sky-200 ring-1 ring-white/15"><GraduationCap size={24} strokeWidth={1.7} /></div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-200">Education partners</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">Colleges &amp; Courses</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">Keep college campuses, course options and fee details organized in one catalog.</p>
          </div>
        </div>
        <div className="flex w-full shrink-0 gap-2 sm:w-auto">
          <button type="button" onClick={loadColleges} disabled={loading} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/15 disabled:cursor-wait disabled:opacity-60 sm:flex-none">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />Refresh
          </button>
          <button type="button" onClick={() => setAddCollegeOpen(true)} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-300 focus:ring-offset-2 focus:ring-offset-slate-900 sm:flex-none">
            <Plus size={16} strokeWidth={2.2} />Add college
          </button>
        </div>
      </div>
    </header>

    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-800"><span>{error}</span><button type="button" onClick={loadColleges} className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-red-800 underline decoration-red-300 underline-offset-2 hover:text-red-950">Try again<RefreshCw size={13} /></button></div>}
    {addCollegeOpen && <AddCollegeModal key="new-college" college={null} saving={saving} onClose={() => setAddCollegeOpen(false)} onSave={payload => saveCollege(payload)} />}
  </div>;
}
