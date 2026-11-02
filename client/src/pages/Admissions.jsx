import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { GraduationCap, Loader2, Plus, RefreshCw, Upload } from 'lucide-react';

const EMPTY_FILTERS = { query: '', college: '', from: '', to: '' };

function firstValue(sources, keys) {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const key of keys) {
      const value = source[key];
      if (value !== undefined && value !== null && String(value).trim() !== '') return value;
    }
  }
  return '';
}

function admissionRows(leads) {
  return leads.flatMap(lead => {
    const services = Array.isArray(lead.services) ? lead.services : [];
    let admissionServices = services.filter(service => String(service?.serviceType || '').trim().toLowerCase() === 'admission' || service?.admissionCourse);
    if (!admissionServices.length && (String(lead.serviceType || '').trim().toLowerCase() === 'admission' || lead.admissionCourse || lead.admissionDetails)) {
      admissionServices = [lead.admissionDetails || lead];
    }

    return admissionServices.map((service, index) => {
      const details = lead.admissionDetails || lead.educationDetails || lead.studyDetails || {};
      const sources = [service, details, lead];
      const number = firstValue([service, details, lead], ['studentId', 'studentID', 'studentNumber', 'studentNo']) || firstValue([lead], ['leadNo']);
      const normalizedNumber = number !== '' && /^\d+$/.test(String(number)) ? String(number).padStart(3, '0') : number;
      const phone = lead.phone || lead.phoneNumbers?.find(item => item.isPreferred)?.contactNumber || lead.phoneNumbers?.[0]?.contactNumber || '';
      const email = lead.email || lead.emailAddresses?.find(item => item.isPreferred)?.emailAddress || lead.emailAddresses?.[0]?.emailAddress || '';
      const status = String(firstValue(sources, ['admissionStatus', 'studentStatus', 'offerStatus']) || '').trim();
      const intakeDate = firstValue(sources, ['intakeDate', 'intake', 'courseStartDate', 'startDate']);
      const durationMonths = firstValue(sources, ['courseDurationMonths', 'durationMonths', 'courseDuration', 'duration']);
      return {
        key: `${lead._id}-${service._id || service.admissionCourse || index}`,
        leadId: lead._id,
        name: lead.fullName || [lead.firstName, lead.lastName].filter(Boolean).join(' ') || 'Unnamed student',
        studentId: normalizedNumber || lead.leadCode || '',
        phone,
        email,
        college: firstValue(sources, ['collegeName', 'college', 'institutionName', 'institution', 'providerName']),
        course: firstValue(sources, ['courseName', 'admissionCourse', 'course', 'courseTitle', 'programName', 'productLine']),
        intakeDate,
        campus: firstValue(sources, ['campus', 'campusName', 'studyCampus', 'location']),
        status,
        durationMonths,
      };
    });
  });
}

function dateValue(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function durationInMonths(value) {
  if (value === '' || value === null || value === undefined) return 0;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  const match = String(value).toLowerCase().match(/(\d+(?:\.\d+)?)\s*(year|yr|month|mo|week|day)/);
  if (!match) return 0;
  const amount = Number(match[1]);
  if (match[2].startsWith('year') || match[2] === 'yr') return amount * 12;
  if (match[2].startsWith('week')) return amount / 4.345;
  if (match[2].startsWith('day')) return amount / 30.44;
  return amount;
}

function isClosedStudent(row) {
  const intake = dateValue(row.intakeDate);
  const months = durationInMonths(row.durationMonths);
  if (!intake || !months) return false;
  const endDate = new Date(intake);
  endDate.setMonth(endDate.getMonth() + months);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return endDate < today;
}

function statusFor(row) {
  if (isClosedStudent(row)) return 'closed';
  const value = row.status.trim().toLowerCase();
  if (value.includes('offer')) return 'offer';
  if (value === 'active' || value === 'enrolled' || value.includes('studying')) return 'active';
  return 'other';
}

function formatIntake(value) {
  const date = dateValue(value);
  return date ? date.toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
}

function inputClass() {
  return 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100';
}

export default function Admissions() {
  const navigate = useNavigate();
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [statusFilter, setStatusFilter] = useState('all');

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get('/api/leads?scope=all');
      setLeads(Array.isArray(response.data) ? response.data : response.data?.leads || []);
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load students.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadStudents(); }, [loadStudents]);

  const students = useMemo(() => admissionRows(leads), [leads]);
  const counts = useMemo(() => ({
    total: students.length,
    active: students.filter(row => statusFor(row) === 'active').length,
    offer: students.filter(row => statusFor(row) === 'offer').length,
    closed: students.filter(row => statusFor(row) === 'closed').length,
  }), [students]);
  const colleges = useMemo(() => [...new Set(students.map(row => row.college).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [students]);
  const filteredStudents = useMemo(() => {
    const query = filters.query.trim().toLowerCase();
    return students.filter(row => {
      const status = statusFor(row);
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (filters.college && row.college !== filters.college) return false;
      const haystack = [row.name, row.studentId, row.phone, row.email, row.college, row.course, row.campus].join(' ').toLowerCase();
      if (query && !haystack.includes(query)) return false;
      const intake = dateValue(row.intakeDate);
      if (filters.from && (!intake || intake < new Date(`${filters.from}T00:00:00`))) return false;
      if (filters.to && (!intake || intake > new Date(`${filters.to}T23:59:59`))) return false;
      return true;
    });
  }, [filters, statusFilter, students]);

  const statusCards = [
    { id: 'all', title: 'Total Students', count: counts.total, note: statusFilter === 'all' ? 'Showing this list' : 'Click to filter list' },
    { id: 'active', title: 'Active Students', count: counts.active, note: statusFilter === 'active' ? 'Showing this list' : 'Click to filter list' },
    { id: 'offer', title: 'Offer Received', count: counts.offer, note: statusFilter === 'offer' ? 'Showing this list' : 'Click to filter list' },
    { id: 'closed', title: 'Close Students', count: counts.closed, note: statusFilter === 'closed' ? 'Showing this list' : 'Click to filter list' },
  ];

  return <div className="mx-auto max-w-7xl space-y-3 pb-10">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-2xl font-bold text-slate-900">Admission</h1><p className="mt-1 text-sm text-slate-500">Four status counts and the student list. Open a name for the full student profile.</p></div>
      <div className="flex gap-2">
        <button type="button" onClick={loadStudents} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"><Upload size={16} />{loading ? 'Loading…' : 'Load students'}</button>
        <button type="button" onClick={() => navigate('/leads/new')} className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"><Plus size={17} />Add Student</button>
      </div>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{statusCards.map(card => <button type="button" key={card.id} onClick={() => setStatusFilter(current => current === card.id ? 'all' : card.id)} className={`rounded-xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${card.id === 'closed' ? 'border-amber-300 bg-amber-50/40' : card.id === 'active' ? 'border-emerald-200 bg-white' : 'border-slate-200 bg-white'}`}><p className="text-xs font-semibold uppercase tracking-wider text-slate-600">{card.title}</p><p className="mt-2 text-2xl font-bold text-slate-900">{card.count}</p><p className="mt-1 text-xs text-slate-500">{card.note}</p></button>)}</div>
    <p className="text-xs text-slate-500">These four cards filter the table. Closed is counted when intake date plus course duration has passed. Offer / Active is set on the student.</p>

    <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm md:grid-cols-2 xl:grid-cols-4">
      <input type="search" aria-label="Search students" placeholder="Search name, ID, phone, email, campus..." value={filters.query} onChange={event => setFilters(current => ({ ...current, query: event.target.value }))} className={inputClass()} />
      <select aria-label="Filter by college" value={filters.college} onChange={event => setFilters(current => ({ ...current, college: event.target.value }))} className={inputClass()}><option value="">All colleges</option>{colleges.map(college => <option key={college} value={college}>{college}</option>)}</select>
      <input type="date" aria-label="Intake start date" value={filters.from} onChange={event => setFilters(current => ({ ...current, from: event.target.value }))} className={inputClass()} />
      <input type="date" aria-label="Intake end date" value={filters.to} onChange={event => setFilters(current => ({ ...current, to: event.target.value }))} className={inputClass()} />
    </div>

    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="min-w-[1100px] w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr><th className="px-3 py-3">Student Name</th><th className="px-3 py-3">Student ID</th><th className="px-3 py-3">Phone Number</th><th className="px-3 py-3">Email ID</th><th className="px-3 py-3">College Name</th><th className="px-3 py-3">Course Name</th><th className="px-3 py-3">Intake</th><th className="px-3 py-3">Campus</th><th className="px-3 py-3 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {loading && !students.length ? <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-500"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading students…</td></tr> : filteredStudents.length ? filteredStudents.map(row => <tr key={row.key} className="hover:bg-sky-50/40"><td className="px-3 py-3.5"><Link to={`/leads/${row.leadId}?serviceType=GENERAL`} className="font-medium text-slate-900 hover:text-sky-700">{row.name}</Link></td><td className="px-3 py-3.5">{row.studentId || '—'}</td><td className="px-3 py-3.5">{row.phone || '—'}</td><td className="px-3 py-3.5">{row.email || '—'}</td><td className="px-3 py-3.5">{row.college || '—'}</td><td className="px-3 py-3.5">{row.course || '—'}</td><td className="px-3 py-3.5">{formatIntake(row.intakeDate)}</td><td className="px-3 py-3.5">{row.campus || '—'}</td><td className="px-3 py-3.5 text-right"><Link to={`/leads/${row.leadId}?serviceType=GENERAL`} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Open</Link></td></tr>) : <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-500">{students.length ? 'No students match these filters.' : <span><GraduationCap className="mb-2 inline h-5 w-5" /><br />No admission students found.</span>}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">Showing {filteredStudents.length} of {students.length} admission students</div>
    </div>
  </div>;
}
