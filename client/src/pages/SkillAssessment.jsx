import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { Award, BookOpen, CalendarDays, Mail, Plus, RefreshCw, Search, UserRound, Users } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { getLeadServiceLabel } from '../lib/leadServices';
import { isTraAssessmentBody } from '../lib/traOptions';

const getAssessmentRows = lead => {
  const services = (lead?.services || []).filter(service => service && typeof service === 'object');
  if (services.length) return services;
  return [{
    serviceType: lead?.serviceType || lead?.preferredVisa,
    skillsAssessmentBody: lead?.skillsAssessmentBody || lead?.assessmentBody || lead?.mainAssessment,
  }];
};

const isSkillAssessmentService = service => {
  const serviceType = String(service?.serviceType || service?.preferredVisa || '').trim().toLowerCase().replace(/[^a-z]/g, '');
  const body = service?.skillsAssessmentBody || service?.assessmentBody || service?.mainAssessment;
  const isSkillAssessmentType = serviceType.includes('skillassessment') || serviceType.includes('skillsassessment');
  if (serviceType.startsWith('tra') || isSkillAssessmentType) {
    if (body) return !isTraAssessmentBody(body);
    return isSkillAssessmentType;
  }
  if (serviceType) return false;
  return Boolean(body && !isTraAssessmentBody(body));
};

const isSkillAssessmentLead = lead => getAssessmentRows(lead).some(isSkillAssessmentService);
const getSkillAssessmentServiceIndex = lead => (lead?.services || []).findIndex(isSkillAssessmentService);

const getAssessmentValue = (lead, keys) => {
  const sources = [lead, ...(lead?.services || []).filter(service => typeof service === 'object'), lead?.traDetails];
  for (const source of sources) {
    for (const key of keys) {
      const value = source?.[key];
      if (value !== undefined && value !== null && value !== '') return value;
    }
  }
  return '';
};

const getAssessmentBody = lead => {
  const service = getAssessmentRows(lead).find(isSkillAssessmentService);
  return service?.skillsAssessmentBody || service?.assessmentBody || service?.mainAssessment
    || 'Not selected';
};

const getAssessmentStatus = lead => {
  const progress = lead?.skillAssessmentProgress || {};
  const stageValues = Object.values(progress.stages || {}).flatMap(stage => Object.values(stage || {}));
  if (stageValues.length && stageValues.every(item => ['Completed', 'Not Applicable'].includes(item?.status))) return 'Completed';
  if (stageValues.some(item => item?.status && item.status !== 'Pending') || progress.currentStage) return 'In Progress';
  return 'Not Started';
};

const getLeadStatusLabel = status => {
  const labels = {
    NEW: 'New',
    CONTACTED: 'Contacted',
    QUALIFIED: 'Qualified',
    ON_HOLD: 'On Hold',
    LOST: 'Lost',
    CONVERTED: 'Converted',
  };
  return labels[status] || status || 'Unassigned';
};

export default function SkillAssessment() {
  const { hasPermission } = useAuth();
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [leadStatus, setLeadStatus] = useState('');
  const [page, setPage] = useState(1);
  const [sendingEmailId, setSendingEmailId] = useState('');
  const [removingId, setRemovingId] = useState('');
  const perPage = 20;

  const fetchSkillAssessmentLeads = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get('/api/leads', { params: { scope: 'all', view: 'summary', module: 'skill_assessment' } });
      if (!Array.isArray(response.data)) throw new Error('The server returned an invalid leads response.');
      setLeads(response.data.filter(isSkillAssessmentLead));
    } catch (requestError) {
      const detail = requestError.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : requestError.message || 'Could not load skills assessment clients.');
      setLeads([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSkillAssessmentLeads();
  }, [fetchSkillAssessmentLeads]);

  const filteredLeads = useMemo(() => {
    const query = search.trim().toLowerCase();
    return leads.filter(lead => {
      const matchesStatus = !leadStatus || lead.leadStatus === leadStatus;
      const searchable = [
        lead.fullName,
        lead.leadCode,
        lead.email,
        lead.phone,
        getAssessmentBody(lead),
        getLeadServiceLabel(lead),
        getAssessmentValue(lead, ['programName', 'courseName', 'course', 'jobTitle', 'occupation']),
      ].some(value => String(value || '').toLowerCase().includes(query));
      return matchesStatus && (!query || searchable);
    });
  }, [leads, leadStatus, search]);

  useEffect(() => {
    setPage(1);
  }, [search, leadStatus]);

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / perPage));
  const visibleLeads = filteredLeads.slice((page - 1) * perPage, page * perPage);
  const completedCount = leads.filter(lead => getAssessmentStatus(lead) === 'Completed').length;
  const activeCount = leads.filter(lead => getAssessmentStatus(lead) === 'In Progress').length;

  const handleSendEmail = async lead => {
    setSendingEmailId(lead._id);
    try {
      const response = await axios.post('/api/leads/' + lead._id + '/send-email');
      window.alert('Email accepted for delivery to ' + response.data.recipientEmail + '.');
    } catch (requestError) {
      window.alert(requestError.response?.data?.detail || 'Could not send email.');
    } finally {
      setSendingEmailId('');
    }
  };

  const handleRemoveAssessment = async lead => {
    if (!window.confirm('Remove only the skills assessment service for ' + (lead.fullName || 'this client') + '? The client lead will remain.')) return;
    setRemovingId(lead._id);
    try {
      await axios.delete('/api/leads/' + lead._id + '/services/skill-assessment');
      await fetchSkillAssessmentLeads();
    } catch (requestError) {
      window.alert(requestError.response?.data?.detail || 'Could not remove the skills assessment service.');
    } finally {
      setRemovingId('');
    }
  };

  const cardClass = 'rounded-xl border border-slate-200 bg-white p-5 shadow-sm';

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="mb-2 text-sm text-slate-500">Home / <span className="font-semibold text-slate-800">Skills assessment</span></div>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-700"><Award className="h-6 w-6" /></span>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Skills assessment</h1>
            <p className="mt-1 text-sm text-slate-600">Review assessment clients, progress, and service actions.</p>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={fetchSkillAssessmentLeads} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <RefreshCw className={'h-4 w-4 ' + (loading ? 'animate-spin' : '')} /> Refresh
        </button>
        {hasPermission('skill_assessment', 'entry') && <Link to="/leads/new?module=skill_assessment" className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800">
          <Plus className="h-4 w-4" /> Add Assessment Client
        </Link>}
      </div>
    </div>

    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <div className={cardClass}>
        <div className="flex items-center justify-between">
          <div><p className="text-sm font-medium text-slate-500">Total Clients</p><p className="mt-2 text-3xl font-bold text-slate-900">{leads.length}</p></div>
          <Users className="h-8 w-8 text-sky-600" />
        </div>
      </div>
      <div className={cardClass}>
        <div className="flex items-center justify-between">
          <div><p className="text-sm font-medium text-slate-500">In Progress</p><p className="mt-2 text-3xl font-bold text-amber-700">{activeCount}</p></div>
          <CalendarDays className="h-8 w-8 text-amber-600" />
        </div>
      </div>
      <div className={cardClass}>
        <div className="flex items-center justify-between">
          <div><p className="text-sm font-medium text-slate-500">Completed</p><p className="mt-2 text-3xl font-bold text-emerald-700">{completedCount}</p></div>
          <BookOpen className="h-8 w-8 text-emerald-600" />
        </div>
      </div>
    </div>

    <section className={cardClass}>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Assessment Clients</h2>
          <p className="mt-1 text-sm text-slate-500">{filteredLeads.length} client{filteredLeads.length === 1 ? '' : 's'} found</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(220px,1fr)_180px]">
          <label className="relative block">
            <span className="sr-only">Search assessment clients</span>
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name, email, service, body, course..." className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600" />
          </label>
          <select value={leadStatus} onChange={event => setLeadStatus(event.target.value)} aria-label="Filter by lead status" className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600">
            <option value="">All lead statuses</option>
            <option value="NEW">New</option>
            <option value="CONTACTED">Contacted</option>
            <option value="QUALIFIED">Qualified</option>
            <option value="ON_HOLD">On Hold</option>
            <option value="LOST">Lost</option>
            <option value="CONVERTED">Converted</option>
          </select>
        </div>
      </div>

      {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[1470px] table-fixed border-collapse text-left">
          <colgroup>
            <col className="w-[210px]" />
            <col className="w-[150px]" />
            <col className="w-[210px]" />
            <col className="w-[180px]" />
            <col className="w-[140px]" />
            <col className="w-[130px]" />
            <col className="w-[190px]" />
            <col className="w-[260px]" />
          </colgroup>
          <thead className="bg-slate-50">
            <tr>{['Client', 'Services', 'Assessment Body', 'Program / Course', 'Progress', 'Lead Status', 'Assigned To', 'Actions'].map(label => <th key={label} className="whitespace-nowrap border-b border-slate-200 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? <tr><td colSpan="8" className="px-4 py-12 text-center text-sm text-slate-500">Loading skills assessment clients…</td></tr>
              : visibleLeads.length === 0 ? <tr><td colSpan="8" className="px-4 py-12 text-center text-sm text-slate-500">{error ? 'Unable to load clients.' : 'No skills assessment clients found.'}</td></tr>
                : visibleLeads.map(lead => {
                  const progressStatus = getAssessmentStatus(lead);
                  const course = getAssessmentValue(lead, ['programName', 'courseName', 'course', 'jobTitle', 'occupation']);
                  const assignee = lead.ownerName || lead.assignToName || 'Unassigned';
                  const serviceIndex = getSkillAssessmentServiceIndex(lead);
                  const detailPath = `/skill-assessment/${lead._id}${serviceIndex >= 0 ? `?serviceIndex=${serviceIndex}` : ''}`;
                  return <tr key={lead._id} className="hover:bg-sky-50/50">
                    <td className="px-4 py-4">
                      <Link to={detailPath} className="font-semibold text-slate-900 hover:text-sky-700">{lead.fullName || 'Unnamed client'}</Link>
                      <div className="mt-1 text-xs text-slate-500">{lead.leadCode || ''}</div>
                      <div className="text-xs text-slate-500">{lead.email || lead.phone || ''}</div>
                    </td>
                    <td className="px-4 py-4">
                      <span className="inline-flex rounded-md bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800">Skills Assessment</span>
                    </td>
                    <td className="truncate px-4 py-4 text-sm text-slate-700" title={getAssessmentBody(lead)}>{getAssessmentBody(lead)}</td>
                    <td className="truncate px-4 py-4 text-sm text-slate-700" title={course || '-'}>{course || '-'}</td>
                    <td className="whitespace-nowrap px-4 py-4"><span className={'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ' + (progressStatus === 'Completed' ? 'bg-emerald-100 text-emerald-800' : progressStatus === 'In Progress' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700')}>{progressStatus}</span></td>
                    <td className="truncate px-4 py-4 text-sm text-slate-700" title={getLeadStatusLabel(lead.leadStatus)}>{getLeadStatusLabel(lead.leadStatus)}</td>
                    <td className="px-4 py-4 text-sm text-slate-700"><span className="inline-flex max-w-full items-center gap-2" title={assignee}><UserRound className="h-4 w-4 shrink-0 text-slate-400" /><span className="truncate">{assignee}</span></span></td>
                    <td className="px-4 py-4">
                      <div className="flex flex-nowrap items-center gap-2">
                        <Link to={detailPath} className="rounded-md border border-sky-200 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-50">Open</Link>
                        {hasPermission('skill_assessment', 'edit') && <Link to={'/leads/' + lead._id + '/edit?module=skill_assessment'} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Edit</Link>}
                        {hasPermission('skill_assessment', 'reminder') && <button type="button" onClick={() => handleSendEmail(lead)} disabled={sendingEmailId === lead._id} aria-label="Send email" className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Mail className="h-4 w-4" /></button>}
                        {hasPermission('skill_assessment', 'delete') && <button type="button" onClick={() => handleRemoveAssessment(lead)} disabled={removingId === lead._id} className="rounded-md border border-red-200 px-2 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{removingId === lead._id ? 'Removing…' : 'Remove'}</button>}
                      </div>
                    </td>
                  </tr>;
                })}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-500">
        <span>Showing {filteredLeads.length ? (page - 1) * perPage + 1 : 0}–{Math.min(page * perPage, filteredLeads.length)} of {filteredLeads.length}</span>
        <div className="flex gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage(current => Math.max(1, current - 1))} className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">Previous</button>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage(current => Math.min(totalPages, current + 1))} className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">Next</button>
        </div>
      </div>
    </section>
  </div>;
}
