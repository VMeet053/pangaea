import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { BookOpen, Building2, GraduationCap, Loader2, RefreshCw, Search, Users } from 'lucide-react';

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

export default function CollegesCourses() {
  const [leads, setLeads] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAdmissions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get('/api/leads?scope=all&view=summary');
      setLeads(Array.isArray(response.data) ? response.data : response.data?.leads || []);
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load college and course records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAdmissions(); }, [loadAdmissions]);

  const records = useMemo(() => getAdmissionRecords(leads), [leads]);
  const colleges = useMemo(() => new Set(records
    .filter(record => record.college !== 'College not set')
    .map(record => record.college.toLocaleLowerCase())).size, [records]);
  const courses = useMemo(() => new Set(records
    .filter(record => record.course !== 'Course not set')
    .map(record => record.course.toLocaleLowerCase())).size, [records]);
  const catalog = useMemo(() => buildCollegeCourseList(records), [records]);
  const filteredCatalog = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return catalog;
    return catalog.filter(row => [row.college, row.course, ...row.campuses].join(' ').toLocaleLowerCase().includes(query));
  }, [catalog, search]);

  return <div className="mx-auto max-w-7xl space-y-5 pb-10">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Colleges &amp; Courses</h1>
        <p className="mt-1 text-sm text-slate-500">Browse colleges and courses recorded on student admissions.</p>
      </div>
      <button type="button" onClick={loadAdmissions} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
        <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />Refresh
      </button>
    </header>

    <section className="grid gap-3 sm:grid-cols-3">
      <SummaryCard icon={Building2} label="Colleges" value={colleges} />
      <SummaryCard icon={BookOpen} label="Courses" value={courses} tone="indigo" />
      <SummaryCard icon={Users} label="Admissions" value={records.length} tone="emerald" />
    </section>

    <label className="relative block">
      <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search college, course, or campus..." className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-3 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
    </label>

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
  </div>;
}
