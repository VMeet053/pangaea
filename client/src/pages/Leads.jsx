import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, Trash2, MoreVertical, Users, User, Download, Phone, Mail, Calendar, ChevronLeft, ChevronRight, Edit, FileText, ArrowRightLeft, X } from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '../lib/AuthContext';
import FollowUpModal from '../components/FollowUpModal';
import { formatLeadCreatedAt } from '../lib/leadTime';
import { createPortal } from 'react-dom';
import { getLeadServiceLabel, isTraLead } from '../lib/leadServices';

const formatSource = (src) => {
  if (!src) return 'N/A';
  if (src === 'SOCIAL') return 'Social Media';
  return src.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
};

function AssignedUserAvatar({ lead }) {
  const [photoLoaded, setPhotoLoaded] = React.useState(false);
  const [photoFailed, setPhotoFailed] = React.useState(!lead.ownerId);
  const initials = lead.ownerName && lead.ownerName !== 'Unassigned'
    ? lead.ownerName.split(' ').map(name => name[0]).join('').substring(0, 2).toUpperCase()
    : 'UA';

  return <span
    className={`relative flex h-7 w-7 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border text-xs font-black shadow-inner ${lead.ownerName && lead.ownerName !== 'Unassigned' ? 'border-indigo-100 bg-[#EEEBFF] text-[#6366F1]' : 'border-slate-200 bg-slate-100 text-slate-500'}`}
    title={lead.ownerName && lead.ownerName !== 'Unassigned' ? `Assigned to: ${lead.ownerName}` : 'Unassigned'}
  >
    {lead.ownerId && !photoFailed && <img
      src={`/api/users/${encodeURIComponent(lead.ownerId)}/photo`}
      alt=""
      aria-hidden="true"
      loading="lazy"
      onLoad={() => setPhotoLoaded(true)}
      onError={() => setPhotoFailed(true)}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity ${photoLoaded ? 'opacity-100' : 'opacity-0'}`}
    />}
    {!photoLoaded && <span>{initials}</span>}
  </span>;
}

const leadIdentityKeys = lead => {
  const keys = new Set();
  const emails = [lead?.email, ...(lead?.emailAddresses || []).map(item => item?.emailAddress)]
    .map(value => String(value || '').trim().toLowerCase()).filter(Boolean);
  const phones = [lead?.phone, ...(lead?.phoneNumbers || []).map(item => `${item?.contactCode || ''}${item?.contactNumber || ''}`)]
    .map(value => String(value || '').replace(/\D/g, '')).filter(value => value.length >= 7);
  emails.forEach(value => keys.add(`email:${value}`));
  phones.forEach(value => keys.add(`phone:${value}`));
  if (!keys.size && lead?.fullName) keys.add(`name:${String(lead.fullName).trim().toLowerCase().replace(/\s+/g, ' ')}`);
  return [...keys];
};

const groupRelatedLeads = (items) => {
  const parent = items.map((_, index) => index);
  const find = index => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  };
  const union = (left, right) => {
    const leftRoot = find(left);
    const rightRoot = find(right);
    if (leftRoot === rightRoot) return;
    const first = Math.min(leftRoot, rightRoot);
    const second = Math.max(leftRoot, rightRoot);
    parent[second] = first;
  };
  const firstByKey = new Map();
  const keysByLead = items.map(leadIdentityKeys);

  keysByLead.forEach((keys, index) => {
    keys.forEach(key => {
      const firstIndex = firstByKey.get(key);
      if (firstIndex === undefined) firstByKey.set(key, index);
      else union(firstIndex, index);
    });
  });

  const recordsByRoot = new Map();
  items.forEach((lead, index) => {
    const root = find(index);
    if (!recordsByRoot.has(root)) recordsByRoot.set(root, []);
    recordsByRoot.get(root).push(lead);
  });

  return [...recordsByRoot.values()].map(records => {
    const [primary, ...relatedLeads] = records;
    return relatedLeads.length
      ? { ...primary, relatedLeadCount: records.length, relatedLeads }
      : { ...primary, relatedLeadCount: 1 };
  });
};

const getTraValue = (lead, keys) => {
  const candidates = [
    lead,
    ...(lead?.services || []).filter(service => typeof service === 'object'),
    lead?.educationDetails,
    lead?.studyDetails,
    lead?.admissionDetails,
    lead?.traDetails,
  ];
  for (const source of candidates) {
    for (const key of keys) {
      const value = source?.[key];
      if (value !== undefined && value !== null && value !== '') return value;
    }
  }
  return '';
};

const getTraServiceFee = lead => {
  const value = getTraValue(lead, ['serviceFee', 'serviceFees', 'totalServiceFee', 'totalServiceFees', 'feeAmount']);
  const amount = typeof value === 'object' ? (value.amount ?? value.total ?? value.balance) : value;
  if (amount === '' || amount === undefined || amount === null) return '—';
  const number = Number(String(amount).replace(/[^\d.-]/g, ''));
  return Number.isFinite(number) ? new Intl.NumberFormat('en-AU', { style: 'currency', currency: lead.currency || 'AUD' }).format(number) : String(amount);
};

function TraLeadsTable({ leads, loading, error, onRetry, openMenuId, setOpenMenuId, navigate, canEdit, canDelete, canReminder, handleRemoveTraService, handleSendEmail, emailSendingId, setSelectedLeadId, setFollowUpModalOpen, removingTraServiceId }) {
  const [expandedLeadIds, setExpandedLeadIds] = useState(() => new Set());
  const headers = ['Client Name', 'Created Date', 'Mobile', 'College', 'Course', 'Visa', 'Stage', 'Service Fees', 'Actions'];
  const [menuPosition, setMenuPosition] = React.useState(null);
  const menuButtonRef = React.useRef(null);
  React.useEffect(() => {
    if (!openMenuId) return undefined;
    const updatePosition = () => {
      const button = menuButtonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const menuHeight = (canEdit ? 40 : 0) + (canReminder ? 80 : 0) + (canDelete ? 50 : 0) + 48;
      setMenuPosition({
        left: Math.max(8, Math.min(rect.right - 192, window.innerWidth - 200)),
        top: rect.bottom + menuHeight + 8 > window.innerHeight ? Math.max(8, rect.top - menuHeight - 4) : rect.bottom + 4,
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [openMenuId, canEdit, canDelete, canReminder]);
  return <div className="overflow-visible rounded-xl border border-slate-200 bg-white shadow-sm">
    <div className="divide-y divide-slate-200 xl:hidden">
      {loading ? <div className="px-5 py-12 text-center text-sm text-slate-500">Loading TRA clients…</div> : error ? <div className="px-5 py-12 text-center text-sm text-red-700">Could not load leads: {error} <button type="button" onClick={onRetry} className="ml-2 font-semibold underline">Retry</button></div> : leads.length === 0 ? <div className="px-5 py-12 text-center text-sm text-slate-500">No TRA clients found.</div> : leads.map(lead => {
        const isExpanded = expandedLeadIds.has(lead._id);
        const visa = getTraValue(lead, ['currentVisaType', 'visaSubclass', 'visaSubClass', 'visaType', 'visa']);
        const expiryDate = lead.visaExpiryDate ? new Date(lead.visaExpiryDate) : null;
        const expiry = expiryDate && !Number.isNaN(expiryDate.getTime()) ? format(expiryDate, 'dd MMM yyyy') : '';
        const stage = lead.traProgress?.currentStage || lead.stage || lead.currentStage || 'PSA';
        const phone = lead.phone || lead.phoneNumbers?.find(number => number.isPreferred)?.contactNumber || '-';
        const college = getTraValue(lead, ['collegeName', 'college', 'institutionName', 'institution', 'providerName']) || '-';
        const course = getTraValue(lead, ['courseName', 'course', 'courseTitle', 'programName']) || '-';
        return <article key={lead._id} className="space-y-4 p-4 sm:p-5">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${lead.fullName || 'lead'}`}
                aria-expanded={isExpanded}
                onClick={() => setExpandedLeadIds(current => {
                  const next = new Set(current);
                  if (next.has(lead._id)) next.delete(lead._id);
                  else next.add(lead._id);
                  return next;
                })}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-emerald-600 bg-emerald-500 text-sm font-bold leading-none text-white shadow-sm hover:bg-emerald-600 xl:hidden"
                style={{ width: 20, height: 20, minWidth: 20, minHeight: 20, padding: 0, borderRadius: '50%' }}
              >
                {isExpanded ? '−' : '+'}
              </button>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-500">{lead.leadCode || 'Lead'}</div>
                <Link to={`/leads/${lead._id}?serviceType=TRA&workspace=TRA`} className="block break-words text-base font-semibold text-slate-900 hover:text-sky-700">{lead.fullName || 'Unnamed client'}</Link>
                {isExpanded && <>
                  {lead.email && <div className="mt-1 break-all text-sm text-slate-500">{lead.email}</div>}
                  <div className="mt-1 text-sm text-slate-500">{lead.programName || lead.serviceName || 'Job Ready Program'}</div>
                </>}
              </div>
            </div>
            {isExpanded && <span className="shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">{stage}</span>}
          </div>
          {isExpanded && <dl className="grid min-w-0 grid-cols-1 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
            <div className="min-w-0"><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Created date</dt><dd className="mt-1 break-words text-sm text-slate-800" title={lead.createdTimeZone || 'UTC'}>{formatLeadCreatedAt(lead.createdAt, lead.createdTimeZone)}</dd></div>
            <div className="min-w-0"><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Mobile</dt><dd className="mt-1 break-words text-sm text-slate-800">{phone}</dd></div>
            <div className="min-w-0"><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">College</dt><dd className="mt-1 break-words text-sm text-slate-800">{college}</dd></div>
            <div className="min-w-0"><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Course</dt><dd className="mt-1 break-words text-sm text-slate-800">{course}</dd></div>
            <div className="min-w-0"><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Visa / expiry</dt><dd className="mt-1 break-words text-sm text-slate-800">{visa || '-'}{expiry && <span className="text-slate-500"> · {expiry}</span>}</dd></div>
            <div className="min-w-0"><dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Service fees</dt><dd className="mt-1 break-words text-sm font-medium text-slate-800">{getTraServiceFee(lead)}</dd></div>
          </dl>}
          {isExpanded && <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate(`/leads/${lead._id}?serviceType=TRA&workspace=TRA`)} className="min-h-10 flex-1 rounded-lg border border-sky-200 px-3 py-2 text-sm font-medium text-sky-700 hover:bg-sky-50">View details</button>
            {canEdit && <button type="button" onClick={() => navigate(`/leads/${lead._id}/edit?module=tra`)} className="min-h-10 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><Edit className="mr-1.5 inline h-4 w-4" />Edit</button>}
            {canReminder && <button type="button" disabled={!!emailSendingId} onClick={() => handleSendEmail(lead)} className="min-h-10 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Mail className="mr-1.5 inline h-4 w-4" />{emailSendingId === lead._id ? 'Sending…' : 'Email'}</button>}
            {canDelete && <button type="button" disabled={removingTraServiceId === lead._id} onClick={() => handleRemoveTraService(lead)} className="min-h-10 flex-1 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 className="mr-1.5 inline h-4 w-4" />{removingTraServiceId === lead._id ? 'Removing…' : 'Remove service'}</button>}
          </div>}
        </article>;
      })}
    </div>
    <div className="hidden xl:block">
    <div className="overflow-x-auto overflow-y-visible">
      <table className="w-full min-w-[1180px] border-collapse text-left">
        <thead className="bg-slate-50">
          <tr>{headers.map(header => <th key={header} className="border-b border-slate-200 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-600">{header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {loading ? <tr><td colSpan={headers.length} className="px-5 py-12 text-center text-sm text-slate-500">Loading TRA clients…</td></tr> : error ? <tr><td colSpan={headers.length} className="px-5 py-12 text-center text-sm text-red-700">Could not load leads: {error} <button type="button" onClick={onRetry} className="ml-2 font-semibold underline">Retry</button></td></tr> : leads.length === 0 ? <tr><td colSpan={headers.length} className="px-5 py-12 text-center text-sm text-slate-500">No TRA clients found.</td></tr> : leads.map(lead => {
            const visa = getTraValue(lead, ['currentVisaType', 'visaSubclass', 'visaSubClass', 'visaType', 'visa']);
            const expiryDate = lead.visaExpiryDate ? new Date(lead.visaExpiryDate) : null;
            const expiry = expiryDate && !Number.isNaN(expiryDate.getTime()) ? format(expiryDate, 'dd MMM yyyy') : '';
            const stage = lead.traProgress?.currentStage || lead.stage || lead.currentStage || 'PSA';
            return <tr key={lead._id} className="hover:bg-sky-50/40">
              <td className="px-5 py-4"><Link to={`/leads/${lead._id}?serviceType=TRA&workspace=TRA`} className="font-medium text-slate-900 hover:text-sky-700">{lead.fullName || 'Unnamed client'}</Link><div className="mt-1 text-xs text-slate-500">{lead.email || ''}</div><div className="text-xs text-slate-500">{lead.programName || lead.serviceName || 'Job Ready Program'}</div></td>
              <td className="whitespace-nowrap px-5 py-4 text-sm text-slate-700"><span title={lead.createdTimeZone || 'UTC'}>{formatLeadCreatedAt(lead.createdAt, lead.createdTimeZone)}</span></td>
              <td className="whitespace-nowrap px-5 py-4 text-sm text-slate-700">{lead.phone || lead.phoneNumbers?.find(number => number.isPreferred)?.contactNumber || '—'}</td>
              <td className="px-5 py-4 text-sm text-slate-700">{getTraValue(lead, ['collegeName', 'college', 'institutionName', 'institution', 'providerName']) || '—'}</td>
              <td className="px-5 py-4 text-sm text-slate-700">{getTraValue(lead, ['courseName', 'course', 'courseTitle', 'programName']) || '—'}</td>
              <td className="px-5 py-4 text-sm text-slate-700">{visa || '—'}{expiry && <div className="mt-1 text-xs text-slate-500">{expiry}</div>}</td>
              <td className="px-5 py-4"><span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">{stage}</span></td>
              <td className="whitespace-nowrap px-5 py-4 text-sm text-slate-700">{getTraServiceFee(lead)}</td>
              <td className="px-5 py-4 text-right"><div className="relative inline-block" onClick={event => event.stopPropagation()}>
                <button ref={openMenuId === lead._id ? menuButtonRef : null} type="button" aria-label={`Actions for ${lead.fullName || 'lead'}`} aria-expanded={openMenuId === lead._id} onClick={() => setOpenMenuId(openMenuId === lead._id ? null : lead._id)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><MoreVertical className="h-4 w-4" /></button>
                {openMenuId === lead._id && menuPosition && createPortal(<div style={{ position: 'fixed', left: menuPosition.left, top: menuPosition.top }} className="z-[9999] w-48 rounded-lg border border-slate-200 bg-white py-1 text-left shadow-xl" onClick={event => event.stopPropagation()}>
                  {canEdit && <button type="button" onClick={() => { navigate(`/leads/${lead._id}/edit?module=tra`); setOpenMenuId(null); }} className="flex w-full items-center px-4 py-2 text-sm text-slate-700 hover:bg-sky-50"><Edit className="mr-2 h-3.5 w-3.5 text-sky-600" />Edit Lead</button>}
                  <button type="button" onClick={() => { navigate(`/leads/${lead._id}?serviceType=TRA&workspace=TRA`); setOpenMenuId(null); }} className="flex w-full items-center px-4 py-2 text-sm text-slate-700 hover:bg-sky-50"><FileText className="mr-2 h-3.5 w-3.5 text-sky-600" />View Details</button>
                  {canReminder && <button type="button" disabled={!!emailSendingId} onClick={() => handleSendEmail(lead)} className="flex w-full items-center px-4 py-2 text-sm text-slate-700 hover:bg-sky-50 disabled:opacity-50"><Mail className="mr-2 h-3.5 w-3.5 text-sky-600" />{emailSendingId === lead._id ? 'Sending email…' : 'Send Email'}</button>}
                  {canDelete && <><div className="my-1 border-t border-slate-100" /><button type="button" disabled={Boolean(removingTraServiceId)} onClick={() => handleRemoveTraService(lead)} className="flex w-full items-center px-4 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 className="mr-2 h-3.5 w-3.5" />{removingTraServiceId === lead._id ? 'Removing TRA service…' : 'Remove TRA Service'}</button></>}
                </div>, document.body)}
              </div></td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    </div>
  </div>;
}

export default function Leads() {
  const [searchParams] = useSearchParams();
  const statusParam = searchParams.get('status');
  const traOnly = searchParams.get('serviceType')?.toUpperCase() === 'TRA';

  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [leadsError, setLeadsError] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(statusParam || '');
  const [sourceFilter, setSourceFilter] = useState('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [openMenuId, setOpenMenuId] = useState(null);
  const [expandedLeadIds, setExpandedLeadIds] = useState(() => new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [followUpModalOpen, setFollowUpModalOpen] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [transferLead, setTransferLead] = useState(null);
  const [transferUsers, setTransferUsers] = useState([]);
  const [transferBranches, setTransferBranches] = useState([]);
  const [transferTarget, setTransferTarget] = useState({ userId: '', branchId: '' });
  const [transferring, setTransferring] = useState(false);
  const [emailSendingId, setEmailSendingId] = useState(null);
  const [removingTraServiceId, setRemovingTraServiceId] = useState('');
  const emailSendingRef = React.useRef(false);
  const handleSendEmail = async (lead) => {
    if (emailSendingRef.current) return;
    emailSendingRef.current = true;
    setEmailSendingId(lead._id);
    try {
      const { data } = await axios.post(`/api/leads/${lead._id}/send-email`);
      alert(`Email accepted for delivery to ${data.recipientEmail} with ${data.attachmentCount} document(s).`);
      setOpenMenuId(null);
    } catch (error) {
      alert(error.response?.data?.detail || 'Could not send email. Please check the delivery status before retrying.');
    } finally {
      emailSendingRef.current = false;
      setEmailSendingId(null);
    }
  };
  const perPage = 25;
  const { user, isCEO, isDirector, hasPermission } = useAuth();
  const permissionModule = traOnly ? 'tra' : 'leads';
  const canEditModule = hasPermission(permissionModule, 'edit');
  const canDeleteModule = hasPermission(permissionModule, 'delete');
  const canRemindModule = hasPermission(permissionModule, 'reminder');
  const canCreateModule = hasPermission(permissionModule, 'entry');
  const navigate = useNavigate();

  useEffect(() => {
    if (statusParam !== null) {
      setStatusFilter(statusParam);
    } else {
      setStatusFilter('');
    }
    setCurrentPage(1);
  }, [statusParam]);

  useEffect(() => {
    fetchLeads(activeTab);
  }, [activeTab, traOnly]);

  useEffect(() => {
    const handleClickOutside = () => setOpenMenuId(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isCEO && !isDirector) return;
    Promise.all([
      axios.get('/api/users'),
      axios.get('/api/meta/branches'),
    ]).then(([usersResponse, branchesResponse]) => {
      setTransferUsers(usersResponse.data || []);
      setTransferBranches(branchesResponse.data || []);
    }).catch(console.error);
  }, [isCEO, isDirector]);

  const fetchLeads = async (scope) => {
    setLoading(true);
    setLeadsError('');
    try {
      const res = await axios.get(`/api/leads?scope=${scope}&view=summary`);
      if (!Array.isArray(res.data)) throw new Error('The server returned an invalid leads response.');
      setLeads(res.data);
    } catch (err) {
      console.error(err);
      setLeads([]);
      const detail = err.response?.data?.detail;
      setLeadsError(typeof detail === 'string' ? detail : err.message || 'Server error');
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (leadId, newStatus) => {
    try {
      await axios.patch(`/api/leads/${leadId}`, { leadStatus: newStatus });
      setLeads(prev => prev.map(l => l._id === leadId ? { ...l, leadStatus: newStatus } : l));
    } catch (err) {
      console.error(err);
      alert('Failed to update status');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Move the entire lead and all its services to Trash? Use “Remove TRA Service” to remove only TRA.')) return;
    try {
      await axios.delete(`/api/leads/${id}`);
      setOpenMenuId(null);
      fetchLeads();
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Failed to move lead to Trash');
    }
  };

  const handleRemoveTraService = async (lead) => {
    const name = lead.fullName || 'this client';
    if (!window.confirm(`Remove only the TRA service for ${name}? The client lead and any non-TRA services will remain.`)) return;
    setRemovingTraServiceId(lead._id);
    try {
      await axios.delete(`/api/leads/${lead._id}/services/tra`);
      setOpenMenuId(null);
      await fetchLeads(activeTab);
    } catch (err) {
      alert(err.response?.data?.detail || 'Could not remove this TRA service.');
    } finally {
      setRemovingTraServiceId('');
    }
  };

  const downloadLeadSummaryPDF = async (lead, event) => {
    event.stopPropagation();
    try {
      const response = await axios.get(`/api/leads/${lead._id}/summary-pdf`, { responseType: 'blob' });
      const objectUrl = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `Lead-${lead.leadCode || lead._id}-Summary.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to generate lead summary PDF.');
    }
  };

  const openQuickTransfer = (lead) => {
    setTransferLead(lead);
    setTransferTarget({ userId: '', branchId: lead.branchId || '' });
  };

  const handleQuickTransfer = async (event) => {
    event.preventDefault();
    if (!transferLead || !transferTarget.userId || !transferTarget.branchId) return;
    setTransferring(true);
    try {
      await axios.post(`/api/leads/${transferLead._id}/transfer`, {
        destinationUserId: transferTarget.userId,
        destinationBranchId: transferTarget.branchId,
      });
      setTransferLead(null);
      fetchLeads(activeTab);
    } catch (err) {
      alert(err.response?.data?.detail || 'Lead transfer failed');
    } finally {
      setTransferring(false);
    }
  };

  const groups = React.useMemo(() => groupRelatedLeads(leads), [leads]);
  const filteredLeads = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return groups.flatMap(group => {
      const records = [group, ...(group.relatedLeads || [])];
      const matchingRecords = records.filter(lead => {
        const matchesSearch = !query || [lead.fullName, lead.email, lead.phone, lead.leadCode]
          .some(value => String(value || '').toLowerCase().includes(query));
        const matchesStatus = !statusFilter || lead.leadStatus === statusFilter;
        const matchesSource = !sourceFilter || lead.source === sourceFilter;
        const matchesService = traOnly ? isTraLead(lead) : (!serviceFilter || lead.productLine === serviceFilter);
        return matchesSearch && matchesStatus && matchesSource && matchesService;
      });
      if (!matchingRecords.length) return [];
      const primary = matchingRecords[0];
      return [{ ...primary, relatedLeads: records.filter(item => item._id !== primary._id) }];
    });
  }, [groups, searchQuery, statusFilter, sourceFilter, traOnly, serviceFilter]);

  const totalPages = Math.ceil(filteredLeads.length / perPage) || 1;
  const paginatedLeads = filteredLeads.slice((currentPage - 1) * perPage, currentPage * perPage);

  const getStatusColor = (status) => {
    const colors = {
      NEW: 'bg-blue-100 text-blue-800 border-blue-200',
      CONTACTED: 'bg-yellow-100 text-yellow-800 border-yellow-200',
      QUALIFIED: 'bg-green-100 text-green-800 border-green-200',
      LOST: 'bg-red-100 text-red-800 border-red-200',
      ON_HOLD: 'bg-orange-100 text-orange-800 border-orange-200',
      CONVERTED: 'bg-purple-100 text-purple-800 border-purple-200',
    };
    return colors[status] || 'bg-gray-100 text-gray-800 border-gray-200';
  };

  return (
    <div className="space-y-4">
      {/* Breadcrumb */}
      <div className="text-sm text-slate-500">
        <span>🏠</span> / <span>Lead</span> / <span className="font-semibold text-slate-800">{traOnly ? 'TRA CLIENTS' : 'LEAD LIST'}</span>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        {traOnly ? <h1 className="text-lg font-bold text-slate-800">TRA Clients</h1> : <div className="flex items-center space-x-6">
          <button
            onClick={() => { setActiveTab('all'); setCurrentPage(1); }}
            className={`flex items-center space-x-2 pb-1 border-b-2 transition-colors ${activeTab === 'all' ? 'border-sky-600 text-sky-800' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            <Users className="w-5 h-5" />
            <span className="text-sm font-semibold">All Leads</span>
          </button>
          <button
            onClick={() => { setActiveTab('my'); setCurrentPage(1); }}
            className={`flex items-center space-x-2 pb-1 border-b-2 transition-colors ${activeTab === 'my' ? 'border-sky-600 text-sky-800' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            <User className="w-5 h-5" />
            <span className="text-sm font-semibold">My Leads</span>
          </button>
        </div>}
        <div className="flex items-center space-x-2">
          <button className="p-2 border border-slate-200 rounded-lg text-slate-500 hover:bg-slate-50" title="Export">
            <Download className="w-4 h-4" />
          </button>
          {canCreateModule && <Link to={traOnly ? '/leads/new?module=tra' : '/leads/new'} className="flex items-center justify-center w-9 h-9 bg-sky-700 text-white rounded-lg hover:bg-sky-800 transition-colors" title="Add New Lead">
            <Plus className="w-5 h-5" />
          </Link>}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-sky-100 p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Lead Status</label>
            <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }} className="w-full text-sm border border-slate-200 rounded-lg py-2 px-3 focus:ring-sky-500 focus:border-sky-500">
              <option value="">View All Lead</option>
              <option value="NEW">New</option>
              <option value="CONTACTED">Contacted</option>
              <option value="QUALIFIED">Qualified</option>
              <option value="ON_HOLD">On Hold</option>
              <option value="LOST">Lost</option>

            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">Lead Source</label>
            <select value={sourceFilter} onChange={e => { setSourceFilter(e.target.value); setCurrentPage(1); }} className="w-full text-sm border border-slate-200 rounded-lg py-2 px-3 focus:ring-sky-500 focus:border-sky-500">
              <option value="">View All Source</option>
              <option value="WEBSITE">Website</option>
              <option value="REFERRAL">Referral</option>
              <option value="WALK_IN">Walk In</option>
              <option value="SOCIAL">Social Media</option>
              <option value="PAID_ADS">Paid Ads</option>
              <option value="OTHER">Other</option>
              <option value="PARTNER">Partner</option>
              <option value="EVENT">Event</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">All Services</label>
            <select value={serviceFilter} onChange={e => { setServiceFilter(e.target.value); setCurrentPage(1); }} className="w-full text-sm border border-slate-200 rounded-lg py-2 px-3 focus:ring-sky-500 focus:border-sky-500">
              <option value="">All Services</option>
              <option value="AUSTRALIA">Australia Visa</option>
              <option value="CANADA">Canada Visa</option>
              <option value="USA">USA Visa</option>
              <option value="UK">UK Visa</option>
              <option value="EUROPE">Europe Visa</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div className="xl:col-span-2">
            <label className="block text-xs font-semibold text-slate-500 mb-1">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input type="text" placeholder="Search by name, email or phone..." value={searchQuery} onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1); }} className="pl-9 w-full text-sm border border-slate-200 rounded-lg py-2 pr-8 focus:ring-sky-500 focus:border-sky-500" />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">×</button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Table */}
      {traOnly ? <TraLeadsTable leads={paginatedLeads} loading={loading} error={leadsError} onRetry={() => fetchLeads(activeTab)} openMenuId={openMenuId} setOpenMenuId={setOpenMenuId} navigate={navigate} canEdit={canEditModule} canDelete={canDeleteModule} canReminder={canRemindModule} handleRemoveTraService={handleRemoveTraService} removingTraServiceId={removingTraServiceId} handleSendEmail={handleSendEmail} emailSendingId={emailSendingId} setSelectedLeadId={setSelectedLeadId} setFollowUpModalOpen={setFollowUpModalOpen} /> : <div className="rounded-xl border border-sky-100 bg-white shadow-sm">
        <div className="hidden xl:grid xl:grid-cols-[minmax(55px,0.5fr)_minmax(85px,0.75fr)_minmax(130px,1.15fr)_minmax(130px,1.2fr)_minmax(70px,0.55fr)_100px_100px_170px] 2xl:grid-cols-[minmax(75px,0.6fr)_minmax(110px,0.85fr)_minmax(200px,1.25fr)_minmax(200px,1.25fr)_minmax(100px,0.65fr)_110px_110px_190px] bg-amber-50 border-b border-amber-200 px-4 py-4 2xl:px-5 rounded-t-xl">
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">Lead</div>
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">Created Date</div>
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">Client</div>
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">Services</div>
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">Source</div>
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">Status</div>
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">Transfer</div>
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wider text-right">Actions</div>
        </div>

        <div className="divide-y divide-slate-100">
          {loading ? (
            <div className="px-6 py-12 text-center text-slate-500">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-sky-600 mx-auto mb-3"></div>
              Loading leads...
            </div>
          ) : paginatedLeads.length === 0 ? (
            <div className="px-6 py-12 text-center text-slate-500">
              {leadsError ? <><p className="font-medium text-red-700">Could not load leads</p><p className="mt-1 text-sm text-red-600">{leadsError}</p><button type="button" onClick={() => fetchLeads(activeTab)} className="mt-3 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800">Retry</button></> : <><Users className="w-12 h-12 mx-auto mb-3 text-slate-300" /><p className="font-medium">No leads found</p><p className="text-sm mt-1">Try adjusting your filters or <Link to="/leads/new" className="text-sky-600 hover:underline">create a new lead</Link></p></>}
            </div>
          ) : (
            paginatedLeads.map(lead => {
              const isCompactExpanded = expandedLeadIds.has(lead._id);
              const responsiveFieldVisibility = isCompactExpanded ? '' : 'max-[1279px]:hidden';
              return (
              <div
                key={lead._id}
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(55px,0.5fr)_minmax(85px,0.75fr)_minmax(130px,1.15fr)_minmax(130px,1.2fr)_minmax(70px,0.55fr)_100px_100px_170px] 2xl:grid-cols-[minmax(75px,0.6fr)_minmax(110px,0.85fr)_minmax(200px,1.25fr)_minmax(200px,1.25fr)_minmax(100px,0.65fr)_110px_110px_190px] px-4 py-5 2xl:px-5 hover:bg-sky-50/60 transition-colors items-start xl:items-center gap-4 xl:gap-2 2xl:gap-3"
                style={{ borderLeft: '3px solid #C084FC' }}
              >
                {/* LEAD */}
                <div className="xl:col-span-1 space-y-1">
                  <div className="flex items-center gap-2 xl:block">
                    <button
                      type="button"
                      aria-label={`${isCompactExpanded ? 'Hide' : 'Show'} details for ${lead.fullName || 'lead'}`}
                      aria-expanded={isCompactExpanded}
                      onClick={() => setExpandedLeadIds(current => {
                        const next = new Set(current);
                        if (next.has(lead._id)) next.delete(lead._id);
                        else next.add(lead._id);
                        return next;
                      })}
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-emerald-600 bg-emerald-500 text-sm font-bold leading-none text-white shadow-sm hover:bg-emerald-600 xl:hidden"
                      style={{ width: 20, height: 20, minWidth: 20, minHeight: 20, padding: 0, borderRadius: '50%' }}
                    >
                      {isCompactExpanded ? '−' : '+'}
                    </button>
                    <span className="text-sm font-bold text-slate-800">
                      {lead.leadCode || `LEAD-${String(lead.leadNo || 1).padStart(4, '0')}`}
                    </span>
                  </div>
                </div>

                {/* CREATED DATE */}
                <div className={`${responsiveFieldVisibility} xl:col-span-1 space-y-1`}>
                  <div className="xl:hidden text-[10px] font-bold text-slate-400 uppercase tracking-wider">Created Date</div>
                  <div className="text-xs text-slate-600"><span title={lead.createdTimeZone || 'UTC'}>{formatLeadCreatedAt(lead.createdAt, lead.createdTimeZone)}</span></div>
                </div>

                {/* CLIENT */}
                <div className="xl:col-span-1 space-y-1 min-w-0">
                  {isCompactExpanded && <div className="xl:hidden text-[10px] font-bold text-slate-400 uppercase tracking-wider">Client Info</div>}
                  <div className="flex items-center space-x-2">
                    {/* Star Badge */}
                    <div className={`relative flex items-center justify-center flex-shrink-0 ${isCompactExpanded ? '' : 'hidden xl:flex'}`}>
                      <span className="text-yellow-500 text-[18px]">★</span>
                      <span className="absolute text-[8px] font-black text-slate-800 mt-[2px]">
                        {lead.leadQuality || '1'}
                      </span>
                    </div>
                    <Link 
                      to={`/leads/${lead._id}`} 
                      className="text-sm font-bold text-slate-800 hover:text-sky-700 uppercase"
                    >
                      {lead.fullName}
                    </Link>
                  </div>
                  {lead.phone && (
                    <div className={`${responsiveFieldVisibility} flex items-center text-xs text-slate-500 font-medium`}>
                      <Phone className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                      <span>{lead.phone}</span>
                      <a
                        href={`https://wa.me/${lead.phone.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-1.5 text-emerald-500 hover:text-emerald-600"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                          <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.73-1.455L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.625 1.451 5.403.002 9.775-4.366 9.777-9.772.001-2.618-1.017-5.08-2.868-6.932C16.33 2.05 13.873 1.03 11.26 1.03c-5.409 0-9.809 4.397-9.813 9.805 0 1.547.411 3.056 1.192 4.404l-.999 3.651 3.737-.98c1.37.747 2.808 1.144 4.27 1.144zm10.285-7.393c-.279-.14-1.651-.814-1.906-.907-.255-.094-.441-.14-.627.14-.186.279-.718.907-.88 1.092-.163.186-.325.21-.604.07-.279-.14-1.18-.435-2.247-1.387-.83-.74-1.39-1.653-1.553-1.932-.163-.279-.017-.43.122-.569.126-.125.279-.325.418-.487.14-.163.186-.279.279-.465.093-.186.047-.349-.023-.488-.07-.14-.627-1.511-.859-2.07-.226-.544-.455-.47-.627-.478-.162-.007-.348-.008-.534-.008-.186 0-.488.07-.743.349-.256.279-.976.953-.976 2.324 0 1.371.999 2.697 1.139 2.883.139.186 1.966 3.003 4.763 4.208.665.286 1.184.457 1.587.585.669.213 1.278.183 1.759.11.536-.081 1.651-.675 1.884-1.326.233-.651.233-1.21.163-1.325-.07-.11-.256-.15-.535-.29z" />
                        </svg>
                      </a>
                    </div>
                  )}
                  {lead.email && (
                    <div className={`${responsiveFieldVisibility} flex items-center text-xs text-slate-500 font-medium`}>
                      <Mail className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                      <span className="truncate max-w-[160px]">{lead.email}</span>
                    </div>
                  )}
                  {lead.visaExpiryDate && (
                    <div className={`${responsiveFieldVisibility} flex items-center text-xs text-slate-500 font-medium`}>
                      <Calendar className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                      <span>{format(new Date(lead.visaExpiryDate), 'dd-MM-yyyy')}</span>
                    </div>
                  )}
                </div>

                {/* SERVICES */}
                <div className={`${responsiveFieldVisibility} xl:col-span-1 space-y-1 min-w-0`}>
                  <div className="xl:hidden text-[10px] font-bold text-slate-400 uppercase tracking-wider">Service</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[...new Set([lead, ...(lead.relatedLeads || [])].map(getLeadServiceLabel))].map(service => (
                      <span key={service} className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">{service}</span>
                    ))}
                  </div>
                </div>

                {/* SOURCE */}
                <div className={`${responsiveFieldVisibility} xl:col-span-1 space-y-1 min-w-0`}>
                  <div className="xl:hidden text-[10px] font-bold text-slate-400 uppercase tracking-wider">Source</div>
                  <span className="inline-flex max-w-full items-center rounded-full border border-sky-100 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800">
                    <span className="truncate">{formatSource(lead.source)}</span>
                  </span>
                </div>

                {/* STATUS */}
                <div className={`${responsiveFieldVisibility} xl:col-span-1 space-y-1`} onClick={(e) => e.stopPropagation()}>
                  <div className="xl:hidden text-[10px] font-bold text-slate-400 uppercase tracking-wider">Status</div>
                  <div className="relative inline-block text-left">
                    {canEditModule ? <>
                    <select
                      value={lead.leadStatus || 'NEW'}
                      onChange={(e) => handleStatusChange(lead._id, e.target.value)}
                      className="appearance-none bg-[#C084FC]/20 text-[#7E22CE] border border-[#C084FC]/30 rounded-xl pl-3 pr-8 py-1.5 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer shadow-sm min-w-[100px]"
                    >
                      <option value="NEW">New</option>
                      <option value="CONTACTED">Assigned</option>
                      <option value="QUALIFIED">Qualified</option>
                      <option value="ON_HOLD">On Hold</option>
                      <option value="LOST">Lost</option>

                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-[#7E22CE]">
                      <svg className="fill-current h-3.5 w-3.5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">
                        <path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/>
                      </svg>
                    </div>
                    </> : <span className="inline-flex rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">{lead.leadStatus || 'NEW'}</span>}
                  </div>
                </div>

                {/* QUICK TRANSFER */}
                <div className={`${responsiveFieldVisibility} xl:col-span-1`} onClick={(e) => e.stopPropagation()}>
                  <div className="xl:hidden text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Transfer</div>
                  {isCEO || isDirector || canEditModule ? (
                    <button
                      onClick={() => openQuickTransfer(lead)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-sky-700 transition-colors hover:bg-sky-100"
                      title="Transfer this lead"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" /> Transfer
                    </button>
                  ) : <span className="text-xs text-slate-400">—</span>}
                </div>

                {/* FOLLOW-UP & ACTIONS */}
                <div className={`${responsiveFieldVisibility} xl:col-span-1 flex flex-nowrap items-center justify-between gap-1.5 xl:justify-end w-full min-w-0 relative`} onClick={(e) => e.stopPropagation()}>
                  <div className="xl:hidden text-[10px] font-bold text-slate-400 uppercase tracking-wider">Actions</div>
                  <div className="flex flex-nowrap items-center gap-1.5 min-w-0">
                    {/* + Add Button */}
                    {canCreateModule && <button
                      onClick={() => {
                        setSelectedLeadId(lead._id);
                        setFollowUpModalOpen(true);
                      }}
                      className="inline-flex shrink-0 items-center whitespace-nowrap text-xs font-bold text-slate-700 hover:text-slate-900 border border-slate-200 bg-white hover:bg-slate-50 px-2 py-1.5 rounded-lg shadow-sm transition-all"
                    >
                      + Add
                    </button>}

                    {/* Assignee photo, with initials as the fallback */}
                    <AssignedUserAvatar key={lead.ownerId || 'unassigned'} lead={lead} />

                    {/* Dot menu */}
                    <div className="relative">
                      <button
                        onClick={() => setOpenMenuId(openMenuId === lead._id ? null : lead._id)}
                        className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                      {openMenuId === lead._id && (
                        <div className="absolute right-0 bottom-full xl:bottom-auto xl:top-full mt-1 mb-1 xl:mb-0 w-48 bg-white rounded-lg shadow-lg border border-slate-200 py-1 z-50">
                        {canEditModule && <button onClick={() => { navigate(`/leads/${lead._id}/edit`); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-sky-50 flex items-center">
                          <Edit className="w-3.5 h-3.5 mr-2 text-sky-600" /> Edit Lead
                        </button>}
                        <button onClick={() => { navigate(`/leads/${lead._id}`); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-sky-50 flex items-center">
                          <FileText className="w-3.5 h-3.5 mr-2 text-sky-600" /> View Details
                        </button>
                        {canRemindModule && <button disabled={!!emailSendingId} onClick={() => handleSendEmail(lead)} className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-sky-50 flex items-center disabled:opacity-50">
                          <Mail className="w-3.5 h-3.5 mr-2 text-sky-600" /> {emailSendingId === lead._id ? 'Sending email...' : 'Send Email'}
                        </button>}
                        {canCreateModule && <button onClick={() => { setSelectedLeadId(lead._id); setFollowUpModalOpen(true); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-sky-50 flex items-center">
                          <Calendar className="w-3.5 h-3.5 mr-2 text-sky-600" /> Add Follow-up
                        </button>}
                        {canDeleteModule && (
                          <>
                            <div className="border-t border-slate-100 my-1"></div>
                            {isTraLead(lead) && <button disabled={Boolean(removingTraServiceId)} onClick={() => handleRemoveTraService(lead)} className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center disabled:opacity-50">
                              <Trash2 className="w-3.5 h-3.5 mr-2" /> {removingTraServiceId === lead._id ? 'Removing TRA service…' : 'Remove TRA Service'}
                            </button>}
                            <button onClick={() => handleDelete(lead._id)} className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center">
                              <Trash2 className="w-3.5 h-3.5 mr-2" /> Delete entire lead
                            </button>
                          </>
                      )}
                    </div>
                    )}
                  </div>
                  <button
                    onClick={(event) => downloadLeadSummaryPDF(lead, event)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-sky-600 shadow-sm transition-colors hover:bg-sky-50 hover:text-sky-800"
                    title="Download Lead Summary PDF"
                    aria-label="Download Lead Summary PDF"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
              );
            })
          )}
        </div>

        {/* Pagination */}
        {!loading && filteredLeads.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between px-5 py-4 bg-slate-50 border-t border-slate-200 gap-3 rounded-b-xl">
            <span className="text-sm text-slate-600">
              Showing {(currentPage - 1) * perPage + 1} to {Math.min(currentPage * perPage, filteredLeads.length)} of {filteredLeads.length} Entries
            </span>
            <div className="flex items-center space-x-1">
              <button disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)} className="p-1.5 rounded border border-slate-200 text-slate-500 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed">
                <ChevronLeft className="w-4 h-4" />
              </button>
              {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => i + 1).map(page => (
                <button key={page} onClick={() => setCurrentPage(page)} className={`w-8 h-8 rounded text-sm font-medium ${currentPage === page ? 'bg-sky-600 text-white' : 'border border-slate-200 text-slate-600 hover:bg-white'}`}>
                  {page}
                </button>
              ))}
              <button disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)} className="p-1.5 rounded border border-slate-200 text-slate-500 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>}
      <FollowUpModal
        isOpen={followUpModalOpen}
        onClose={() => { setFollowUpModalOpen(false); setSelectedLeadId(null); }}
        leadId={selectedLeadId}
        onSuccess={fetchLeads}
      />
      {transferLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => !transferring && setTransferLead(null)}>
          <form onSubmit={handleQuickTransfer} onClick={(event) => event.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800"><ArrowRightLeft className="h-5 w-5 text-sky-600" /> Quick Transfer</h2>
                <p className="mt-1 text-sm text-slate-500">Transfer {transferLead.leadCode || `LEAD-${String(transferLead.leadNo || 1).padStart(4, '0')}`} directly.</p>
              </div>
              <button type="button" onClick={() => setTransferLead(null)} disabled={transferring} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">Destination branch</label>
                <select value={transferTarget.branchId} onChange={(event) => setTransferTarget({ branchId: event.target.value, userId: '' })} required className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-sky-500 focus:ring-sky-500">
                  <option value="">Select branch</option>
                  {transferBranches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}{branch.city ? ` (${branch.city})` : ''}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">Assign to user</label>
                <select value={transferTarget.userId} onChange={(event) => setTransferTarget(current => ({ ...current, userId: event.target.value }))} required disabled={!transferTarget.branchId} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-sky-500 focus:ring-sky-500 disabled:bg-slate-100">
                  <option value="">Select user</option>
                  {transferUsers.filter(person => String(person.branchId || '') === String(transferTarget.branchId)).map(person => <option key={person._id} value={person._id}>{person.name} ({person.role})</option>)}
                </select>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setTransferLead(null)} disabled={transferring} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={transferring || !transferTarget.userId || !transferTarget.branchId} className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"><ArrowRightLeft className="h-4 w-4" /> {transferring ? 'Transferring...' : 'Transfer Lead'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
