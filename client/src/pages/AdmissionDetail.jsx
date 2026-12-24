import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { normalizedAdmissionCampus } from '../lib/collegeCampus';
import { useAuth } from '../lib/AuthContext';

const TABS = ['Timeline', 'Notes', 'Overview', 'Documents', 'Fees'];
const PAYMENT_TYPES = ['COE Payment', ...Array.from({ length: 8 }, (_, index) => `${index + 1}${index === 0 ? 'st' : index === 1 ? 'nd' : index === 2 ? 'rd' : 'th'} Instalment`)];
const PAYMENT_METHODS = ['Cash', 'Bank Transfer'];
const DOCUMENT_GROUPS = [
  { id: 'offer', label: 'Offer', category: 'Admission Offer' },
  { id: 'coe', label: 'COE', category: 'Admission COE' },
  { id: 'scholarship', label: 'Scholarship', category: 'Admission Scholarship' },
];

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

function dateValue(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value, options = {}) {
  const date = dateValue(value);
  return date ? date.toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric', ...options }) : '—';
}

function moneyNumber(value) {
  const cleaned = String(value ?? '').replace(/[^\d.-]/g, '');
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? amount : 0;
}

function paymentRefundAmount(payment) {
  return (Array.isArray(payment?.refunds) ? payment.refunds : []).reduce((total, refund) => total + moneyNumber(refund?.amount), 0);
}

function paymentNetAmount(payment) {
  return Math.max(0, moneyNumber(payment?.amount) - paymentRefundAmount(payment));
}

function formatMoney(value, currency) {
  return new Intl.NumberFormat('en-AU', { style: 'currency', currency, minimumFractionDigits: 2 }).format(Number(value || 0));
}

function displayFeeGroup(feeGroup) {
  return feeGroup === 'Fly Visa' ? 'Pangaea Pathways' : feeGroup;
}

function activityText(activity) {
  return String(activity.description || activity.body || activity.action || 'Activity recorded').replace(/fly visa/gi, 'Pangaea Pathways');
}

function localToday() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

function serviceFor(lead, serviceIndex) {
  const services = Array.isArray(lead?.services) ? lead.services : [];
  if (serviceIndex >= 0) return services[serviceIndex] || {};
  return lead?.admissionDetails || lead || {};
}

function admissionInfo(lead, serviceIndex) {
  const service = serviceFor(lead, serviceIndex);
  const details = lead?.admissionDetails || lead?.educationDetails || lead?.studyDetails || {};
  const sources = [service, details, lead];
  const intakeDate = firstValue(sources, ['intakeDate', 'intake', 'courseStartDate', 'startDate']);
  const durationMonths = moneyNumber(firstValue(sources, ['courseDurationMonths', 'durationMonths', 'courseDuration', 'duration']));
  const endDate = dateValue(intakeDate);
  if (endDate && durationMonths) endDate.setMonth(endDate.getMonth() + durationMonths);
  return {
    service,
    sources,
    name: lead?.fullName || [lead?.firstName, lead?.lastName].filter(Boolean).join(' ') || 'Unnamed student',
    phone: lead?.phone || lead?.phoneNumbers?.find(item => item.isPreferred)?.contactNumber || lead?.phoneNumbers?.[0]?.contactNumber || '',
    email: lead?.email || lead?.emailAddresses?.find(item => item.isPreferred)?.emailAddress || lead?.emailAddresses?.[0]?.emailAddress || '',
    college: firstValue(sources, ['collegeName', 'college', 'institutionName', 'institution', 'providerName']),
    course: firstValue(sources, ['courseName', 'admissionCourse', 'course', 'courseTitle', 'programName', 'productLine']),
    qualification: firstValue(sources, ['qualification', 'courseName', 'admissionCourse', 'productLine']),
    intakeDate,
    campus: firstValue(sources, ['campus', 'campusName', 'studyCampus', 'location']),
    durationMonths,
    endDate,
    status: String(firstValue(sources, ['admissionStatus', 'studentStatus', 'offerStatus']) || 'Active').trim(),
    serviceType: firstValue([service, lead], ['admissionServiceType', 'visaServiceType', 'currentVisaType', 'preferredVisa']),
    dateOfBirth: firstValue([lead, service], ['dateOfBirth', 'dob']),
    nationality: firstValue([lead], ['nationality', 'countryOfCitizenship']),
    currentVisa: firstValue([lead, service], ['currentVisaType', 'visaType']),
    visaExpiryDate: firstValue([lead, service], ['visaExpiryDate', 'currentVisaExpiryDate']),
    scholarship: moneyNumber(firstValue(sources, ['scholarship', 'scholarshipAmount'])),
    discount: moneyNumber(firstValue(sources, ['discount', 'discountAmount'])),
    tuitionFees: moneyNumber(firstValue(sources, ['tuitionFees', 'tuitionFee'])),
    materialFees: moneyNumber(firstValue(sources, ['materialFees', 'materialsFee'])),
    flyVisaNetFees: moneyNumber(firstValue(sources, ['flyVisaNetFees', 'flyVisaFees'])),
    collegeNetFees: moneyNumber(firstValue(sources, ['collegeNetFees', 'netCollegeFees'])),
  };
}

function detailValue(label, value) {
  return <div className="min-w-0"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-0.5 break-words text-sm font-medium text-slate-900">{value || '—'}</dd></div>;
}

function SummaryCard({ label, value, tone = 'default', note = '' }) {
  const colors = tone === 'amber' ? 'border-amber-200 bg-amber-50/60' : 'border-slate-200 bg-white';
  return <div className={`rounded-xl border p-4 shadow-sm ${colors}`}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>{note && <p className="mt-1 text-xs text-slate-500">{note}</p>}</div>;
}

export default function AdmissionDetail() {
  const { leadId } = useParams();
  const { hasPermission } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedIndex = Number.parseInt(searchParams.get('serviceIndex') ?? '-1', 10);
  const requestedStudentId = searchParams.get('studentId');
  const [lead, setLead] = useState(null);
  const [collegeCatalog, setCollegeCatalog] = useState([]);
  const [serviceIndex, setServiceIndex] = useState(requestedIndex);
  const [activities, setActivities] = useState([]);
  const [notes, setNotes] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [payments, setPayments] = useState([]);
  const [activeTab, setActiveTab] = useState('Timeline');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);
  const [uploadingCategory, setUploadingCategory] = useState('');
  const [paymentDraft, setPaymentDraft] = useState(null);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const studentId = requestedStudentId || lead?.studentId || lead?.studentCode || lead?.leadCode
    || (lead?.leadNo ? `LEAD-${String(lead.leadNo).padStart(4, '0')}` : '—');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const leadResponse = await axios.get(`/api/leads/${leadId}`);
      const currentLead = leadResponse.data;
      const services = Array.isArray(currentLead?.services) ? currentLead.services : [];
      let index = requestedIndex;
      if (index < 0) index = services.findIndex(item => String(item?.serviceType || '').toLowerCase() === 'admission' || item?.admissionCourse);
      if (index < 0 && (currentLead?.serviceType === 'Admission' || currentLead?.admissionCourse || currentLead?.admissionDetails)) index = -1;
      if (index >= 0 && !services[index]) throw new Error('Admission record not found for this student.');
      setLead(currentLead);
      setServiceIndex(index);
      const [activityResponse, noteResponse, documentResponse, paymentResponse, collegeResponse] = await Promise.all([
        axios.get(`/api/activities/lead/${leadId}`),
        axios.get(`/api/leads/${leadId}/notes`),
        axios.get(`/api/documents/lead/${leadId}`),
        index >= -1 ? axios.get(`/api/leads/${leadId}/admission-services/${index}/payments`) : Promise.resolve({ data: [] }),
        axios.get('/api/colleges').catch(() => ({ data: [] })),
      ]);
      setActivities(activityResponse.data || []);
      setNotes(noteResponse.data || []);
      setDocuments(documentResponse.data || []);
      setPayments(paymentResponse.data || []);
      setCollegeCatalog(Array.isArray(collegeResponse.data) ? collegeResponse.data : []);
    } catch (loadError) {
      setError(loadError.response?.data?.detail || loadError.message || 'Could not load admission profile.');
    } finally {
      setLoading(false);
    }
  }, [leadId, requestedIndex]);

  useEffect(() => { loadProfile(); }, [loadProfile]);

  const info = useMemo(() => {
    const current = admissionInfo(lead, serviceIndex);
    const campus = normalizedAdmissionCampus(collegeCatalog, current.college, current.course, current.campus);
    const storedCampusParts = String(current.campus || '').split('\u00b7').map(value => value.trim()).filter(Boolean);
    const storedCampus = storedCampusParts[storedCampusParts.length - 1] || '';
    return {
      ...current,
      campus: campus || (storedCampus.toLocaleLowerCase() === String(current.college || '').toLocaleLowerCase() ? '' : storedCampus),
    };
  }, [lead, serviceIndex, collegeCatalog]);
  const statusLabel = useMemo(() => {
    const normalized = info.status.toLowerCase();
    if (info.endDate && info.endDate < new Date()) return 'Closed';
    if (normalized.includes('offer')) return 'Offer Received';
    if (normalized.includes('closed') || normalized.includes('close')) return 'Closed';
    if (normalized.includes('active') || normalized.includes('enrolled')) return 'Active';
    return info.status || 'Active';
  }, [info]);
  const requestedCurrency = String(firstValue([info.service, lead], ['paymentCurrency', 'currency']) || '').toUpperCase();
  const currency = ['AUD', 'INR', 'USD', 'NZD', 'GBP', 'CAD'].includes(requestedCurrency)
    ? requestedCurrency
    : String(firstValue(info.sources, ['admissionCountry', 'targetCountryPrimary'])).toLowerCase() === 'india' ? 'INR' : 'AUD';
  const feeTotal = info.tuitionFees + info.materialFees;
  const collegeTotal = Math.max(0, feeTotal - info.scholarship);
  const flyVisaNet = info.flyVisaNetFees || Math.max(0, collegeTotal - info.discount);
  const collegeNet = info.collegeNetFees || collegeTotal;
  const flyVisaPaid = payments.filter(item => item.feeGroup === 'Fly Visa').reduce((total, item) => total + paymentNetAmount(item), 0);
  const collegePaid = payments.filter(item => item.feeGroup === 'College').reduce((total, item) => total + paymentNetAmount(item), 0);
  const commission = flyVisaPaid - collegePaid;
  const paymentProgress = flyVisaNet > 0 ? Math.min(100, Math.round((flyVisaPaid / flyVisaNet) * 100)) : 0;

  const addNote = async event => {
    event.preventDefault();
    const body = noteDraft.trim();
    if (!body || noteSaving) return;
    setNoteSaving(true);
    setError('');
    try {
      const form = new FormData();
      form.append('body', body);
      await axios.post(`/api/leads/${leadId}/notes`, form);
      setNoteDraft('');
      const [notesResponse, activityResponse] = await Promise.all([
        axios.get(`/api/leads/${leadId}/notes`),
        axios.get(`/api/activities/lead/${leadId}`),
      ]);
      setNotes(notesResponse.data || []);
      setActivities(activityResponse.data || []);
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not add note.');
    } finally {
      setNoteSaving(false);
    }
  };

  const uploadDocument = async (event, category) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingCategory(category);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('name', file.name);
      form.append('category', category);
      await axios.post(`/api/documents/lead/${leadId}`, form);
      try {
        await axios.post('/api/activities', { leadId, type: 'ADMISSION_DOCUMENT_UPLOAD', body: `Admission document uploaded: ${category} (${file.name})` });
      } catch {
        // The document is saved even if its optional timeline entry cannot be added.
      }
      const [documentResponse, activityResponse] = await Promise.all([
        axios.get(`/api/documents/lead/${leadId}`),
        axios.get(`/api/activities/lead/${leadId}`),
      ]);
      setDocuments(documentResponse.data || []);
      setActivities(activityResponse.data || []);
    } catch (uploadError) {
      setError(uploadError.response?.data?.detail || 'Could not upload document.');
    } finally {
      setUploadingCategory('');
      event.target.value = '';
    }
  };

  const openPayment = (feeGroup, payment = null) => setPaymentDraft(payment ? { ...payment, feeGroup } : {
    feeGroup, paymentType: 'COE Payment', paymentDate: localToday(),
    method: 'Bank Transfer', amount: '', paidBy: '', notes: '',
  });

  const savePayment = async event => {
    event.preventDefault();
    if (!paymentDraft || paymentSaving) return;
    setPaymentSaving(true);
    setError('');
    const editing = Boolean(paymentDraft.id || paymentDraft._id);
    const paymentId = paymentDraft.id || paymentDraft._id;
    const payload = { ...paymentDraft, amount: Number(paymentDraft.amount) };
    try {
      if (editing) await axios.patch(`/api/leads/${leadId}/admission-services/${serviceIndex}/payments/${paymentId}`, payload);
      else await axios.post(`/api/leads/${leadId}/admission-services/${serviceIndex}/payments`, payload);
      setPaymentDraft(null);
      await loadProfile();
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not save payment.');
    } finally {
      setPaymentSaving(false);
    }
  };

  const removePayment = async payment => {
    const paymentId = payment.id || payment._id;
    if (!paymentId || !window.confirm('Delete this payment record?')) return;
    setError('');
    try {
      await axios.delete(`/api/leads/${leadId}/admission-services/${serviceIndex}/payments/${paymentId}`);
      await loadProfile();
    } catch (deleteError) {
      setError(deleteError.response?.data?.detail || 'Could not delete payment.');
    }
  };

  const documentsFor = group => documents.filter(document => {
    const label = `${document.category || ''} ${document.name || ''} ${document.originalFileName || ''}`.toLowerCase();
    if (group === 'offer') return label.includes('offer');
    if (group === 'coe') return label.includes('coe') || label.includes('confirmation of enrolment');
    if (group === 'scholarship') return label.includes('scholarship');
    return label.includes('receipt') || label.includes('payment proof');
  });

  const documentCard = (group, receipt = false) => {
    const items = documentsFor(group.id);
    const category = receipt ? 'Admission Fee Receipt' : group.category;
    return <section key={group.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3"><div><h3 className="font-semibold text-slate-900">{group.label}</h3><p className="text-xs text-slate-500">{items.length ? `${items.length} file${items.length === 1 ? '' : 's'} uploaded` : 'Not uploaded yet'}</p></div><label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Upload size={14} />{uploadingCategory === category ? 'Uploading…' : items.length ? 'Upload / Replace' : 'Upload'}<input type="file" className="hidden" onChange={event => uploadDocument(event, category)} disabled={Boolean(uploadingCategory)} /></label></div>
      {items.length > 0 && <div className="mt-3 divide-y divide-slate-100">{items.map(document => <div key={document._id} className="flex items-center justify-between gap-3 py-2.5"><div className="min-w-0"><p className="truncate text-sm text-slate-800">{document.originalFileName || document.name || 'Uploaded document'}</p><p className="text-xs text-slate-500">{formatDate(document.uploadedAt, { hour: '2-digit', minute: '2-digit' })}</p></div><a href={`/api/documents/download/${document._id}`} target="_blank" rel="noreferrer" className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">Open</a></div>)}</div>}
    </section>;
  };

  const paymentTable = feeGroup => {
    const rows = payments.filter(item => item.feeGroup === feeGroup).slice().sort((a, b) => String(b.paymentDate || '').localeCompare(String(a.paymentDate || '')));
    const total = rows.reduce((sum, item) => sum + paymentNetAmount(item), 0);
    return <section key={feeGroup} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3"><div><h3 className="font-semibold text-slate-900">{feeGroup === 'College' ? info.college || 'College' : displayFeeGroup(feeGroup)} fee payments</h3><p className="text-xs text-slate-500">Total: {formatMoney(total, currency)}</p></div>{hasPermission('admissions', 'payment') && <button type="button" onClick={() => openPayment(feeGroup)} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-900"><Plus size={14} />Add payment</button>}</header>
      <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Type</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Method</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">By</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.length ? rows.map(payment => <tr key={payment.id || payment._id}><td className="px-4 py-3"><span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs text-emerald-900">{payment.paymentType}</span></td><td className="px-4 py-3">{formatDate(payment.paymentDate)}</td><td className="px-4 py-3">{payment.method}</td><td className="px-4 py-3 font-semibold">{formatMoney(paymentNetAmount(payment), currency)}{paymentRefundAmount(payment) > 0 && <span className="mt-1 block text-xs font-normal text-rose-700">Refunded {formatMoney(paymentRefundAmount(payment), currency)}</span>}</td><td className="px-4 py-3 text-slate-600">{payment.paidBy || '-'}</td><td className="px-4 py-3"><div className="flex justify-end gap-3">{hasPermission('admissions', 'payment') && <button type="button" onClick={() => openPayment(feeGroup, payment)} className="text-xs font-semibold text-sky-700 hover:underline">Edit</button>}{hasPermission('admissions', 'delete') && <button type="button" aria-label="Delete payment" onClick={() => removePayment(payment)} className="text-red-600 hover:text-red-800"><Trash2 size={15} /></button>}</div></td></tr>) : <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">No payments recorded yet.</td></tr>}</tbody></table></div>
    </section>;
  };

  if (loading && !lead) return <div className="py-20 text-center text-slate-500"><Loader2 className="mr-2 inline h-5 w-5 animate-spin" />Loading admission profile…</div>;
  if (!lead) return <div className="space-y-4"><Link to="/admissions" className="inline-flex items-center gap-2 text-sm text-emerald-800"><ArrowLeft size={16} />Back to Admissions</Link>{error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}</div>;

  const actualStatus = statusLabel;
  const courseEndLabel = info.endDate ? formatDate(info.endDate) : '—';
  const overpaid = Math.max(0, flyVisaPaid - flyVisaNet);

  return <div className="mx-auto max-w-7xl space-y-4 pb-10">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><Link to="/admissions" className="mb-2 inline-flex items-center gap-2 text-sm text-slate-600 hover:text-emerald-800"><ArrowLeft size={16} />Back to Admissions</Link><h1 className="text-2xl font-bold text-slate-900">{info.name}</h1><p className="mt-1 text-sm text-slate-600">{[info.college, info.course, info.intakeDate && `Intake ${formatDate(info.intakeDate)}`].filter(Boolean).join(' · ')}</p></div>
      {hasPermission('admissions', 'edit') && <Link to={`/leads/${leadId}/edit?module=admissions`} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Pencil size={15} />Edit Profile</Link>}
    </header>

    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}

    <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="space-y-3">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Status</h2><p className="mt-3 text-xs text-slate-500">Admission Status</p><div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900">{actualStatus}</div>{info.endDate && <p className="mt-3 text-sm text-emerald-800">● Course {actualStatus === 'Closed' ? 'ended' : 'ends'} {courseEndLabel}</p>}</section>
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Basic Info</h2><dl className="mt-3 space-y-3">{detailValue('Student ID', studentId)}{detailValue('Email', info.email)}{detailValue('Phone', info.phone)}</dl></section>
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Other Info</h2><dl className="mt-3 space-y-3">{detailValue('Service Type', info.serviceType)}{detailValue('Date of Birth', formatDate(info.dateOfBirth))}{detailValue('Nationality', info.nationality)}{detailValue('Current Visa', info.currentVisa)}{detailValue('Visa expiry date', formatDate(info.visaExpiryDate))}{detailValue('Qualification', info.qualification)}{detailValue('Campus', info.campus)}{detailValue('Duration', info.durationMonths ? `${info.durationMonths} months` : '')}{detailValue('Course end', courseEndLabel)}{detailValue('Scholarship', formatMoney(info.scholarship, currency))}{detailValue('Discount', formatMoney(info.discount, currency))}{detailValue('College', info.college)}{detailValue('Course', info.course)}</dl></section>
      </aside>

      <main className="min-w-0">
        <nav className="mb-3 flex flex-wrap gap-1 border-b border-slate-200" aria-label="Admission profile sections">{TABS.map(tab => <button type="button" key={tab} onClick={() => setActiveTab(tab)} className={`border-b-2 px-3 py-3 text-sm font-medium ${activeTab === tab ? 'border-emerald-700 text-slate-900' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>{tab}</button>)}</nav>

        {activeTab === 'Timeline' && <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="mb-4 font-semibold text-slate-900">History</h2>{activities.length ? <ol className="space-y-5 border-l border-emerald-200 pl-5">{activities.map((activity, index) => <li key={activity._id || index} className="relative"><span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-emerald-700 ring-4 ring-white" /><p className="text-xs text-slate-500">{activity.createdAt ? new Date(activity.createdAt).toLocaleString('en-AU', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}</p><p className="mt-1 text-sm font-medium text-slate-900">{activityText(activity)}</p>{activity.subject && <p className="mt-1 text-sm text-slate-600">{activity.subject.replace(/fly visa/gi, 'Pangaea Pathways')}</p>}</li>)}</ol> : <p className="text-sm text-slate-500">No history recorded yet.</p>}</section>}

        {activeTab === 'Notes' && <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="mb-4 font-semibold text-slate-900">Notes</h2><form onSubmit={addNote}><textarea value={noteDraft} onChange={event => setNoteDraft(event.target.value)} placeholder="Add a case note…" className="min-h-24 w-full rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" /><button type="submit" disabled={!noteDraft.trim() || noteSaving} className="mt-3 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50">{noteSaving ? 'Adding…' : 'Add note'}</button></form><div className="mt-5 space-y-3">{notes.length ? notes.map(note => <article key={note._id} className="rounded-lg border border-slate-200 p-4"><p className="whitespace-pre-wrap text-sm text-slate-800">{note.body || note.content || ''}</p>{note.attachment?.filename && <a href={`/api/leads/notes/download/${note._id}`} className="mt-2 inline-block text-sm text-emerald-800 underline">{note.attachment.filename}</a>}<p className="mt-2 text-xs text-slate-500">{note.creatorName || ''}{note.createdAt ? ` · ${new Date(note.createdAt).toLocaleString()}` : ''}</p></article>) : <p className="text-sm text-slate-500">No notes yet.</p>}</div></section>}

        {activeTab === 'Overview' && <div className="space-y-4"><div className="grid gap-3 md:grid-cols-3"><SummaryCard label="Total Money Received" value={formatMoney(flyVisaPaid, currency)} /><SummaryCard label={`${info.college || 'College'} Money Sent`} value={formatMoney(collegePaid, currency)} /><SummaryCard label="Commission Received" value={formatMoney(commission, currency)} tone="amber" note="Received minus amount sent to college" /></div><div className="grid gap-4 xl:grid-cols-2"><section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="font-semibold text-slate-900">Pangaea Pathways</h2><dl className="mt-3 divide-y divide-slate-200">{[['Tuition + material', feeTotal], ['Scholarship', -info.scholarship], ['College total fees', collegeTotal], ['Discount', -info.discount], ['Pangaea Pathways net fees', flyVisaNet], ['Paid to Pangaea Pathways', flyVisaPaid], ['Due to Pangaea Pathways', Math.max(0, flyVisaNet - flyVisaPaid)], ['Overpaid', overpaid]].map(([label, value]) => <div key={label} className="flex justify-between gap-3 py-2 text-sm"><dt className="text-slate-600">{label}</dt><dd className="font-medium text-slate-900">{formatMoney(value, currency)}</dd></div>)}</dl></section><section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="font-semibold text-slate-900">{info.college || 'College'} fees</h2><dl className="mt-3 divide-y divide-slate-200">{[['College total fees', collegeTotal], ['College net fees', collegeNet], ['Paid to college', collegePaid], ['Due at college', Math.max(0, collegeNet - collegePaid)]].map(([label, value]) => <div key={label} className="flex justify-between gap-3 py-2 text-sm"><dt className="text-slate-600">{label}</dt><dd className="font-medium text-slate-900">{formatMoney(value, currency)}</dd></div>)}</dl></section></div><section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex justify-between text-sm"><h2 className="font-semibold text-slate-900">Payment progress</h2><span className="text-slate-600">{paymentProgress}%</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-700 transition-all" style={{ width: `${paymentProgress}%` }} /></div></section></div>}

        {activeTab === 'Documents' && <div className="space-y-3"><section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold text-slate-900">Documents</h2><p className="mt-1 text-sm text-slate-600">Upload and manage offer, COE, scholarship, and payment receipt documents.</p></section>{DOCUMENT_GROUPS.map(group => documentCard(group))}{documentCard({ id: 'receipts', label: 'Fee receipts' }, true)}</div>}

        {activeTab === 'Fees' && <div className="space-y-4"><div className="grid gap-3 md:grid-cols-3"><SummaryCard label="Total Money Received" value={formatMoney(flyVisaPaid, currency)} /><SummaryCard label={`${info.college || 'College'} Money Sent`} value={formatMoney(collegePaid, currency)} /><SummaryCard label="Commission Received" value={formatMoney(commission, currency)} tone="amber" /></div><section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-slate-900">Fee receipts</h2><p className="mt-1 text-sm text-slate-600">Upload payment receipts for this admission.</p></div><label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Upload size={14} />Upload receipt<input type="file" className="hidden" onChange={event => uploadDocument(event, 'Admission Fee Receipt')} disabled={Boolean(uploadingCategory)} /></label></div>{documentsFor('receipts').length > 0 && <div className="mt-3 space-y-2">{documentsFor('receipts').map(document => <div key={document._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"><span className="truncate">{document.originalFileName || document.name}</span><a href={`/api/documents/download/${document._id}`} target="_blank" rel="noreferrer" className="ml-3 text-xs font-semibold text-emerald-800 hover:underline">Open</a></div>)}</div>}</section>{paymentTable('Fly Visa')}{paymentTable('College')}</div>}
      </main>
    </div>

    {paymentDraft && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-3" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !paymentSaving) setPaymentDraft(null); }}><section role="dialog" aria-modal="true" aria-labelledby="admission-payment-title" className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl"><header className="border-b border-slate-200 px-5 py-4"><h2 id="admission-payment-title" className="font-semibold text-slate-900">{paymentDraft.id || paymentDraft._id ? 'Edit payment' : 'Record payment'} · {paymentDraft.feeGroup === 'College' ? info.college || 'College' : displayFeeGroup(paymentDraft.feeGroup)}</h2></header><form onSubmit={savePayment} className="space-y-4 p-5"><label className="block text-xs font-medium text-slate-600">Payment type<select required value={paymentDraft.paymentType} onChange={event => setPaymentDraft(current => ({ ...current, paymentType: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800">{PAYMENT_TYPES.map(type => <option key={type}>{type}</option>)}</select></label><div className="grid gap-4 sm:grid-cols-2"><label className="block text-xs font-medium text-slate-600">Date<input required type="date" value={paymentDraft.paymentDate} onChange={event => setPaymentDraft(current => ({ ...current, paymentDate: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800" /></label><label className="block text-xs font-medium text-slate-600">Amount *<input required min="0.01" step="0.01" type="number" value={paymentDraft.amount} onChange={event => setPaymentDraft(current => ({ ...current, amount: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800" /></label></div><label className="block text-xs font-medium text-slate-600">Payment method<select required value={paymentDraft.method} onChange={event => setPaymentDraft(current => ({ ...current, method: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800">{PAYMENT_METHODS.map(method => <option key={method}>{method}</option>)}</select></label><label className="block text-xs font-medium text-slate-600">Paid by<input value={paymentDraft.paidBy || ''} onChange={event => setPaymentDraft(current => ({ ...current, paidBy: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800" /></label><label className="block text-xs font-medium text-slate-600">Notes<textarea value={paymentDraft.notes || ''} onChange={event => setPaymentDraft(current => ({ ...current, notes: event.target.value }))} className="mt-1.5 min-h-20 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800" /></label><div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={() => setPaymentDraft(null)} disabled={paymentSaving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button type="submit" disabled={paymentSaving} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{paymentSaving ? 'Saving…' : 'Save payment'}</button></div></form></section></div>}
  </div>;
}
