import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { BookOpen, Building2, GraduationCap, Loader2, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';

function firstValue(sources, keys) {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const key of keys) {
      const value = source[key];
      if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
    }
  }
  return '';
}

function getAdmissionRecords(leads) {
  const records = [];
  leads.forEach(lead => {
    const services = Array.isArray(lead.services) ? lead.services : [];
    let admissions = services
      .map((service, serviceIndex) => ({ service, serviceIndex }))
      .filter(({ service }) => (
        String(service?.serviceType || '').trim().toLowerCase() === 'admission'
        || service?.admissionCourse
        || service?.courseName
      ));

    if (!admissions.length && !lead.admissionDeletedAt && (
      String(lead.serviceType || '').trim().toLowerCase() === 'admission'
      || lead.admissionCourse
      || lead.admissionDetails
    )) {
      admissions = [{ service: lead.admissionDetails || lead, serviceIndex: -1 }];
    }

    admissions.forEach(({ service, serviceIndex }) => {
      const details = lead.admissionDetails || lead.educationDetails || lead.studyDetails || {};
      const sources = [service, details, lead];
      const college = firstValue(sources, ['collegeName', 'college', 'institutionName', 'institution', 'providerName']);
      const course = firstValue(sources, ['courseName', 'admissionCourse', 'course', 'courseTitle', 'programName', 'productLine']);
      if (!college && !course) return;

      records.push({
        leadId: lead._id,
        serviceIndex,
        college: college || 'College not set',
        course: course || 'Course not set',
        campus: firstValue(sources, ['campus', 'campusName', 'studyCampus', 'location']),
      });
    });
  });
  return records;
}

function buildCollegeCourseList(records) {
  const groups = new Map();
  records.forEach(record => {
    const key = `${record.college.toLocaleLowerCase()}\u0000${record.course.toLocaleLowerCase()}`;
    if (!groups.has(key)) {
      groups.set(key, {
        college: record.college,
        course: record.course,
        studentLeadIds: new Set(),
        campuses: new Set(),
        sampleLeadId: record.leadId,
        sampleServiceIndex: record.serviceIndex,
      });
    }
    const group = groups.get(key);
    group.studentLeadIds.add(record.leadId);
    if (record.campus) group.campuses.add(record.campus);
  });

  return [...groups.values()]
    .map(group => ({
      ...group,
      studentCount: group.studentLeadIds.size,
      campuses: [...group.campuses].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => a.college.localeCompare(b.college) || a.course.localeCompare(b.course));
}

function SummaryCard({ icon: Icon, label, value, tone = 'sky' }) {
  const tones = tone === 'indigo'
    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
    : tone === 'emerald'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : 'border-sky-200 bg-sky-50 text-sky-700';
  return <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className={`flex h-11 w-11 items-center justify-center rounded-lg ${tones}`}><Icon size={20} /></div>
    <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-900">{value}</p></div>
  </div>;
}

const emptyCourse = campus => ({
  courseName: '',
  tuitionFees: '',
  materialFees: '',
  durationMonths: '',
  scholarshipFees: '',
  campus: campus || '',
});

function AddCollegeModal({ saving, onClose, onSave }) {
  const [collegeName, setCollegeName] = useState('');
  const [branches, setBranches] = useState([]);
  const [branchDraft, setBranchDraft] = useState('');
  const [courses, setCourses] = useState([emptyCourse('')]);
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

  const fieldClass = 'min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50 disabled:text-slate-400';

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-3" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="add-college-title" className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
      <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <h2 id="add-college-title" className="text-lg font-semibold text-slate-900">Add college</h2>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={18} /></button>
      </header>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto p-5">
          <label className="block space-y-1.5 text-xs font-medium text-slate-600">
            <span>College Name <b className="text-red-600">*</b></span>
            <input autoFocus required value={collegeName} onChange={event => setCollegeName(event.target.value)} className={fieldClass} />
          </label>

          <section className="rounded-lg border border-slate-200 p-3">
            <h3 className="text-sm font-semibold text-slate-800">Other branches</h3>
            <p className="mt-1 text-xs text-slate-500">Add another campus with the same courses and fees. Each branch is saved as its own campus.</p>
            <div className="mt-3 flex gap-2">
              <input value={branchDraft} onChange={event => setBranchDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addBranch(); } }} placeholder="Branch campus, e.g. Melbourne" className={fieldClass} />
              <button type="button" onClick={addBranch} className="shrink-0 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Add branch</button>
            </div>
            {branches.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{branches.map(branch => <span key={branch} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">{branch}<button type="button" onClick={() => { setBranches(current => current.filter(item => item !== branch)); setCourses(current => current.map(course => course.campus === branch ? { ...course, campus: '' } : course)); }} aria-label={`Remove ${branch}`} className="ml-1 text-slate-500 hover:text-red-600"><X size={13} /></button></span>)}</div>}
          </section>

          <section className="rounded-lg border border-slate-200 p-3">
            <h3 className="text-sm font-semibold text-slate-800">Courses</h3>
            <p className="mt-1 text-xs text-slate-500">Campus is chosen from this college’s branches. Duration and scholarship are set on each course.</p>
            <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={sameCourseDetails} onChange={event => toggleSameCourseDetails(event.target.checked)} className="mt-0.5 accent-emerald-700" />
              <span>Same fees, duration, scholarship, and campus. Only the course name changes.</span>
            </label>
            <div className="mt-3 space-y-3">
              {courses.map((course, index) => {
                const detailsDisabled = sameCourseDetails && index > 0;
                return <div key={index} className="rounded-lg border border-slate-100 bg-slate-50/60 p-2.5">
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
            <button type="button" onClick={addCourse} className="mt-3 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Add course</button>
          </section>

          {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">{saving ? 'Saving…' : 'Save'}</button>
        </footer>
      </form>
    </section>
  </div>;
}

export default function CollegesCourses() {
  const [leads, setLeads] = useState([]);
  const [savedColleges, setSavedColleges] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [addCollegeOpen, setAddCollegeOpen] = useState(false);
  const [error, setError] = useState('');

  const loadAdmissions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [leadResponse, collegeResponse] = await Promise.all([
        axios.get('/api/leads?scope=all&view=summary'),
        axios.get('/api/colleges'),
      ]);
      setLeads(Array.isArray(leadResponse.data) ? leadResponse.data : leadResponse.data?.leads || []);
      setSavedColleges(Array.isArray(collegeResponse.data) ? collegeResponse.data : []);
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load college and course records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAdmissions(); }, [loadAdmissions]);

  const saveCollege = async payload => {
    setSaving(true);
    try {
      await axios.post('/api/colleges', payload);
      await loadAdmissions();
      return '';
    } catch (saveError) {
      return saveError.response?.data?.detail || 'Could not save this college.';
    } finally {
      setSaving(false);
    }
  };

  const records = useMemo(() => getAdmissionRecords(leads), [leads]);
  const colleges = useMemo(() => new Set([
    ...records.filter(record => record.college !== 'College not set').map(record => record.college.toLocaleLowerCase()),
    ...savedColleges.map(college => college.collegeName.toLocaleLowerCase()),
  ]).size, [records, savedColleges]);
  const courses = useMemo(() => new Set([
    ...records.filter(record => record.course !== 'Course not set').map(record => record.course.toLocaleLowerCase()),
    ...savedColleges.flatMap(college => (college.courses || []).map(course => course.courseName.toLocaleLowerCase())),
  ]).size, [records, savedColleges]);
  const catalog = useMemo(() => buildCollegeCourseList(records), [records]);
  const filteredSavedColleges = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return savedColleges;
    return savedColleges.filter(college => [
      college.collegeName,
      ...(college.branches || []),
      ...(college.courses || []).flatMap(course => [course.courseName, course.campus]),
    ].join(' ').toLocaleLowerCase().includes(query));
  }, [savedColleges, search]);
  const filteredCatalog = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return catalog;
    return catalog.filter(row => [row.college, row.course, ...row.campuses].join(' ').toLocaleLowerCase().includes(query));
  }, [catalog, search]);

  return <div className="mx-auto max-w-7xl space-y-5 pb-10">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Colleges &amp; Courses</h1>
        <p className="mt-1 text-sm text-slate-500">Manage college branches and course details alongside student admissions.</p>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={loadAdmissions} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />Refresh
        </button>
        <button type="button" onClick={() => setAddCollegeOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800">
          <Plus size={16} />Add college
        </button>
      </div>
    </header>

    <section className="grid gap-3 sm:grid-cols-2">
      <SummaryCard icon={Building2} label="Colleges" value={colleges} />
      <SummaryCard icon={BookOpen} label="Courses" value={courses} tone="indigo" />
    </section>

    <label className="relative block">
      <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search college, course, or campus..." className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-3 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
    </label>

    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold text-slate-900">College catalog</h2><p className="mt-0.5 text-sm text-slate-500">Colleges and course fees you have added.</p></div>
        <span className="text-xs text-slate-500">{filteredSavedColleges.length} of {savedColleges.length} colleges</span>
      </div>
      {filteredSavedColleges.length ? filteredSavedColleges.map(college => <article key={college._id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div><h3 className="font-semibold text-slate-900">{college.collegeName}</h3><p className="mt-1 text-xs text-slate-500">Campuses: {[college.collegeName, ...(college.branches || [])].join(', ')}</p></div>
          <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700">{(college.courses || []).length} courses</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2.5">Course</th><th className="px-4 py-2.5">Tuition</th><th className="px-4 py-2.5">Material</th><th className="px-4 py-2.5">Duration</th><th className="px-4 py-2.5">Scholarship</th><th className="px-4 py-2.5">Campus</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{(college.courses || []).map((course, index) => <tr key={`${course.courseName}-${index}`}><td className="px-4 py-3 font-medium text-slate-800">{course.courseName}</td><td className="px-4 py-3">{course.tuitionFees || '—'}</td><td className="px-4 py-3">{course.materialFees || '—'}</td><td className="px-4 py-3">{course.durationMonths ? `${course.durationMonths} months` : '—'}</td><td className="px-4 py-3">{course.scholarshipFees || '—'}</td><td className="px-4 py-3">{course.campus || '—'}</td></tr>)}</tbody>
          </table>
        </div>
      </article>) : <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">{savedColleges.length ? 'No saved colleges match your search.' : <>No colleges added yet. Use <span className="font-semibold text-slate-700">Add college</span> to create the catalog.</>}</div>}
    </section>

    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}<button type="button" onClick={loadAdmissions} className="ml-2 font-semibold underline">Retry</button></div>}

    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-800">College and course list</h2>
        <span className="text-xs text-slate-500">{filteredCatalog.length} of {catalog.length} combinations</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-white text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">College</th><th className="px-4 py-3">Course</th><th className="px-4 py-3">Campuses</th><th className="px-4 py-3 text-right">Students</th><th className="px-4 py-3 text-right">Admission</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {loading && !catalog.length ? <tr><td colSpan={5} className="px-4 py-14 text-center text-slate-500"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading colleges and courses…</td></tr>
              : filteredCatalog.length ? filteredCatalog.map((row, index) => <tr key={`${row.college}-${row.course}-${index}`} className="hover:bg-sky-50/40">
                <td className="px-4 py-3.5 font-medium text-slate-900">{row.college}</td>
                <td className="px-4 py-3.5 text-slate-700">{row.course}</td>
                <td className="px-4 py-3.5 text-slate-600">{row.campuses.length ? row.campuses.join(', ') : '—'}</td>
                <td className="px-4 py-3.5 text-right font-semibold text-slate-800">{row.studentCount}</td>
                <td className="px-4 py-3.5 text-right"><Link to={`/admissions/${row.sampleLeadId}?serviceIndex=${row.sampleServiceIndex}`} className="inline-flex items-center gap-1 rounded-lg border border-sky-200 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50"><GraduationCap size={14} />Open</Link></td>
              </tr>)
                : <tr><td colSpan={5} className="px-4 py-14 text-center text-slate-500">{catalog.length ? 'No colleges or courses match your search.' : 'No college and course details have been recorded yet.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
    {addCollegeOpen && <AddCollegeModal saving={saving} onClose={() => setAddCollegeOpen(false)} onSave={saveCollege} />}
  </div>;
}
