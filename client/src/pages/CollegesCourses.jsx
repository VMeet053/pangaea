import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { BookOpen, Building2, Clock3, GraduationCap, MapPin, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';

function SummaryCard({ icon: Icon, label, value, detail, tone = 'sky' }) {
  const tones = {
    sky: 'bg-sky-50 text-sky-700 ring-sky-100',
    indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-100',
    emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  };
  return <article className="group flex min-w-0 items-start justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
    </div>
    <div className={`ml-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${tones[tone]}`}><Icon size={19} strokeWidth={1.8} /></div>
  </article>;
}

const emptyCourse = campus => ({
  courseName: '',
  tuitionFees: '',
  materialFees: '',
  durationMonths: '',
  scholarshipFees: '',
  campus: campus || '',
});

function AddCollegeModal({ college, saving, onClose, onSave }) {
  const editing = Boolean(college);
  const [collegeName, setCollegeName] = useState(() => college?.collegeName || '');
  const [branches, setBranches] = useState(() => college?.branches || []);
  const [branchDraft, setBranchDraft] = useState('');
  const [courses, setCourses] = useState(() => college?.courses?.length
    ? college.courses.map(course => ({ ...emptyCourse(''), ...course }))
    : [emptyCourse('')]);
  const [sameCourseDetails, setSameCourseDetails] = useState(false);
  const [error, setError] = useState('');

  const campuses = [...new Set([collegeName.trim(), ...branches].filter(Boolean))];

  const addBranch = () => {
    const name = branchDraft.trim();
    if (!name) return;
    if (campuses.some(campus => campus.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError('This campus is already in the list.');
      return;
    }
    setBranches(current => [...current, name]);
    setBranchDraft('');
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
    const firstCourse = courses[0] || emptyCourse(campuses[0]);
    const nextCourse = sameCourseDetails
      ? { ...firstCourse, courseName: '' }
      : emptyCourse(campuses[0]);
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
      branches,
      courses: courses.map(course => ({
        ...course,
        courseName: course.courseName.trim(),
        tuitionFees: course.tuitionFees.trim(),
        materialFees: course.materialFees.trim(),
        durationMonths: course.durationMonths.trim(),
        scholarshipFees: course.scholarshipFees.trim(),
      })),
    });
    if (saveError) setError(saveError);
    else onClose();
  };

  const fieldClass = 'min-w-0 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-100 disabled:bg-slate-50 disabled:text-slate-400';

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px]" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="add-college-title" className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/10">
      <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
        <div><h2 id="add-college-title" className="text-lg font-bold tracking-tight text-slate-900">{editing ? 'Edit college' : 'Add college'}</h2><p className="mt-1 text-xs text-slate-500">Manage the college name, campuses and course details.</p></div>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"><X size={18} /></button>
      </header>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto bg-slate-50/60 p-4 sm:p-6">
          <label className="block space-y-1.5 text-xs font-medium text-slate-600">
            <span>College Name <b className="text-red-600">*</b></span>
            <input autoFocus required value={collegeName} onChange={event => {
              const nextName = event.target.value;
              setCollegeName(nextName);
              setCourses(current => current.map(course => course.campus === collegeName ? { ...course, campus: nextName } : course));
            }} className={fieldClass} />
          </label>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-800">Other branches</h3>
            <p className="mt-1 text-xs text-slate-500">Add another campus with the same courses and fees. Each branch is saved as its own campus.</p>
            <div className="mt-3 flex gap-2">
              <input value={branchDraft} onChange={event => setBranchDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addBranch(); } }} placeholder="Branch campus, e.g. Melbourne" className={fieldClass} />
              <button type="button" onClick={addBranch} className="shrink-0 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-sky-200 hover:bg-sky-50 hover:text-sky-800">Add branch</button>
            </div>
            {branches.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{branches.map(branch => <span key={branch} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">{branch}<button type="button" onClick={() => { setBranches(current => current.filter(item => item !== branch)); setCourses(current => current.map(course => course.campus === branch ? { ...course, campus: '' } : course)); }} aria-label={`Remove ${branch}`} className="ml-1 text-slate-500 hover:text-red-600"><X size={13} /></button></span>)}</div>}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-800">Courses</h3>
            <p className="mt-1 text-xs text-slate-500">Campus is chosen from this college’s branches. Duration and scholarship are set on each course.</p>
            <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={sameCourseDetails} onChange={event => toggleSameCourseDetails(event.target.checked)} className="mt-0.5 accent-emerald-700" />
              <span>Same fees, duration, scholarship, and campus. Only the course name changes.</span>
            </label>
            <div className="mt-3 space-y-3">
              {courses.map((course, index) => {
                const detailsDisabled = sameCourseDetails && index > 0;
                return <div key={index} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-slate-500">Course {index + 1}</span>{courses.length > 1 && <button type="button" onClick={() => setCourses(current => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove course ${index + 1}`} className="rounded p-1 text-red-500 hover:bg-red-50"><Trash2 size={15} /></button>}</div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input required value={course.courseName} onChange={event => updateCourse(index, 'courseName', event.target.value)} placeholder="Course name" className={fieldClass} />
                    <input type="number" min="0" step="0.01" value={course.tuitionFees} onChange={event => updateCourse(index, 'tuitionFees', event.target.value)} placeholder="Tuition" aria-label={`Tuition for course ${index + 1}`} disabled={detailsDisabled} className={fieldClass} />
                    <input type="number" min="0" step="0.01" value={course.materialFees} onChange={event => updateCourse(index, 'materialFees', event.target.value)} placeholder="Material" aria-label={`Material fees for course ${index + 1}`} disabled={detailsDisabled} className={fieldClass} />
                    <input type="number" min="0" step="1" value={course.durationMonths} onChange={event => updateCourse(index, 'durationMonths', event.target.value)} placeholder="Duration (months)" aria-label={`Duration for course ${index + 1}`} disabled={detailsDisabled} className={fieldClass} />
                    <input type="number" min="0" step="0.01" value={course.scholarshipFees} onChange={event => updateCourse(index, 'scholarshipFees', event.target.value)} placeholder="Scholarship fees" aria-label={`Scholarship fees for course ${index + 1}`} disabled={detailsDisabled} className={fieldClass} />
                    <select required value={course.campus} onChange={event => updateCourse(index, 'campus', event.target.value)} aria-label={`Campus for course ${index + 1}`} disabled={detailsDisabled} className={fieldClass}>
                      <option value="">Campus</option>
                      {campuses.map(campus => <option key={campus} value={campus}>{campus}</option>)}
                    </select>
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
  const [savedColleges, setSavedColleges] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [addCollegeOpen, setAddCollegeOpen] = useState(false);
  const [editingCollege, setEditingCollege] = useState(null);
  const [error, setError] = useState('');

  const loadColleges = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get('/api/colleges');
      setSavedColleges(Array.isArray(response.data) ? response.data : []);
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

  const deleteCollege = async college => {
    if (!window.confirm(`Delete ${college.collegeName || 'this college'} and its saved courses from the catalog?`)) return;
    setSaving(true);
    setError('');
    try {
      await axios.delete(`/api/colleges/${college._id}`);
      await loadColleges();
    } catch (deleteError) {
      setError(deleteError.response?.data?.detail || 'Could not delete this college.');
    } finally {
      setSaving(false);
    }
  };

  const courseCount = savedColleges.reduce((total, college) => total + (college.courses || []).length, 0);
  const campusCount = new Set(savedColleges.flatMap(college => [college.collegeName, ...(college.branches || [])]
    .map(campus => String(campus || '').trim().toLocaleLowerCase())
    .filter(Boolean))).size;
  const filteredSavedColleges = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return savedColleges;
    return savedColleges.filter(college => [
      college.collegeName,
      ...(college.branches || []),
      ...(college.courses || []).flatMap(course => [course.courseName, course.campus]),
    ].join(' ').toLocaleLowerCase().includes(query));
  }, [savedColleges, search]);

  return <div className="mx-auto max-w-7xl space-y-6 pb-10">
    <header className="relative isolate overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-900 via-slate-800 to-sky-950 px-5 py-6 shadow-sm sm:px-7 sm:py-7">
      <div aria-hidden="true" className="absolute -right-10 -top-20 -z-10 h-64 w-64 rounded-full bg-sky-400/10 blur-3xl" />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-sky-200 ring-1 ring-white/15 sm:flex"><GraduationCap size={24} strokeWidth={1.7} /></div>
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

    <section aria-label="Catalog overview" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <SummaryCard icon={Building2} label="Colleges" value={savedColleges.length} detail="Saved in your catalog" />
      <SummaryCard icon={BookOpen} label="Courses" value={courseCount} detail="Available programs" tone="indigo" />
      <SummaryCard icon={MapPin} label="Campuses" value={campusCount} detail="Locations and branches" tone="emerald" />
    </section>

    {error && <div role="alert" className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between"><span>{error}</span><button type="button" onClick={loadColleges} className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-red-800 underline decoration-red-300 underline-offset-2 hover:text-red-950">Try again<RefreshCw size={13} /></button></div>}

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-bold tracking-tight text-slate-900">College catalog</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{filteredSavedColleges.length} of {savedColleges.length}</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">Colleges and course details you’ve added.</p>
        </div>
        <label className="relative block w-full sm:max-w-sm">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search colleges, courses, campuses..." aria-label="Search colleges, courses, and campuses" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-sky-500 focus:bg-white focus:ring-4 focus:ring-sky-100" />
        </label>
      </div>

      <div className="space-y-4 bg-slate-50/60 p-3 sm:p-4">
        {loading && !savedColleges.length ? <div className="space-y-3" aria-label="Loading colleges">{[0, 1].map(item => <div key={item} className="animate-pulse overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="h-20 border-b border-slate-100 bg-slate-50" /><div className="space-y-3 p-4"><div className="h-3 w-1/3 rounded bg-slate-100" /><div className="h-3 w-full rounded bg-slate-100" /></div></div>)}</div>
          : filteredSavedColleges.length ? filteredSavedColleges.map(college => <article key={college._id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:border-slate-300 hover:shadow-md">
            <header className="flex flex-col gap-4 border-b border-slate-100 bg-gradient-to-r from-white to-slate-50/80 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex min-w-0 items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-100"><Building2 size={20} strokeWidth={1.8} /></div>
                <div className="min-w-0">
                  <h3 className="truncate text-base font-bold text-slate-900 sm:text-lg">{college.collegeName || 'Unnamed college'}</h3>
                  <div className="mt-1.5 flex items-start gap-1.5 text-xs leading-5 text-slate-500"><MapPin size={13} className="mt-0.5 shrink-0 text-slate-400" /><span>{[college.collegeName, ...(college.branches || [])].filter(Boolean).join(' · ') || 'No campuses added'}</span></div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <span className="mr-auto inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800 ring-1 ring-inset ring-sky-100 sm:mr-1"><BookOpen size={13} />{(college.courses || []).length} {(college.courses || []).length === 1 ? 'course' : 'courses'}</span>
                <button type="button" onClick={() => setEditingCollege(college)} disabled={saving} aria-label={`Edit ${college.collegeName}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-sky-200 hover:bg-sky-50 hover:text-sky-800 disabled:opacity-50"><Pencil size={13} />Edit</button>
                <button type="button" onClick={() => deleteCollege(college)} disabled={saving} aria-label={`Delete ${college.collegeName}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"><Trash2 size={13} />Delete</button>
              </div>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500"><tr><th className="px-5 py-3">Course</th><th className="px-4 py-3">Tuition</th><th className="px-4 py-3">Material</th><th className="px-4 py-3">Duration</th><th className="px-4 py-3">Scholarship</th><th className="px-5 py-3">Campus</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{(college.courses || []).map((course, index) => <tr key={`${course.courseName}-${index}`} className="transition-colors hover:bg-sky-50/50"><td className="px-5 py-3.5 font-semibold text-slate-800">{course.courseName}</td><td className="px-4 py-3.5 tabular-nums text-slate-700">{course.tuitionFees || '—'}</td><td className="px-4 py-3.5 tabular-nums text-slate-700">{course.materialFees || '—'}</td><td className="px-4 py-3.5 whitespace-nowrap text-slate-700">{course.durationMonths ? <span className="inline-flex items-center gap-1.5"><Clock3 size={13} className="text-slate-400" />{course.durationMonths} months</span> : '—'}</td><td className="px-4 py-3.5 tabular-nums text-slate-700">{course.scholarshipFees || '—'}</td><td className="px-5 py-3.5"><span className="inline-flex max-w-52 items-center gap-1.5 truncate rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700"><MapPin size={12} className="shrink-0 text-slate-400" />{course.campus || '—'}</span></td></tr>)}</tbody>
              </table>
            </div>
          </article>) : <div className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 ring-1 ring-sky-100"><GraduationCap size={23} /></div>
            <h3 className="mt-4 text-sm font-bold text-slate-900">{savedColleges.length ? 'No matching colleges' : 'Start your college catalog'}</h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-slate-500">{savedColleges.length ? 'Try a different college, course or campus search.' : 'Add a college with its campuses, available courses and fee details to keep everything in one place.'}</p>
            {!savedColleges.length && <button type="button" onClick={() => setAddCollegeOpen(true)} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 focus:outline-none focus:ring-4 focus:ring-sky-200"><Plus size={16} />Add your first college</button>}
          </div>}
      </div>
    </section>

    {(addCollegeOpen || editingCollege) && <AddCollegeModal key={editingCollege?._id || 'new-college'} college={editingCollege} saving={saving} onClose={() => { setAddCollegeOpen(false); setEditingCollege(null); }} onSave={payload => saveCollege(payload, editingCollege?._id || null)} />}
  </div>;
}
