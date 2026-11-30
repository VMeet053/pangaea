import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, AlertTriangle, ArrowRight, BadgeCheck, Bell, CalendarClock, Check, CheckCircle2, ChevronDown, CircleAlert, ClipboardList, FileCheck2, FileText, History, Loader2, Plus, RefreshCw, Save, Search, Settings2, ShieldCheck, Trash2, Upload, UserRound, Users, X } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const API = '/api/eoi/tracking';
const SUBCLASS_OPTIONS = ['189', '190', '491'];
const STATUSES = ['Draft', 'Submitted', 'EOI submitted', 'Active', 'Invited', 'Application lodged', 'Expired', 'Withdrawn'];
const VERIFY = ['Missing', 'Uploaded', 'Under review', 'Verified', 'Rejected', 'Superseded'];
const TABS = [
  { id: 'overview', label: 'Overview', path: '/eoi', icon: Activity },
  { id: 'records', label: 'EOI Records', path: '/eoi/records', icon: ClipboardList },
  { id: 'points', label: 'Points & Evidence', path: '/eoi/points', icon: ShieldCheck },
  { id: 'alerts', label: 'Alerts & Tasks', path: '/eoi/alerts', icon: Bell },
  { id: 'rules', label: 'Rules & Settings', path: '/eoi/rules', icon: Settings2 },
  { id: 'pdf-uploads', label: 'PDF Uploads', path: '/eoi/pdf-uploads', icon: FileText },
];
const CLAIM_CATEGORIES = [
  ['english', 'English'], ['skillsAssessment', 'Skills assessment'], ['employment', 'Skilled employment'], ['education', 'Qualification'],
  ['specialistEducation', 'Specialist education'], ['professionalYear', 'Professional Year'], ['communityLanguage', 'Community language / NAATI'],
  ['australianStudy', 'Australian study'], ['regionalStudy', 'Regional study'], ['partner', 'Partner'], ['nomination', 'Nomination / sponsorship'],
];
const RULE_SOURCES = ['https://immi.homeaffairs.gov.au/', 'https://www.legislation.gov.au/'];

const fieldClass = 'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100';
const labelClass = 'block text-xs font-semibold uppercase tracking-wide text-slate-600';

function dateLabel(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

function StatCard({ title, value, note, icon: Icon, tone = 'sky' }) {
  const tones = { sky: 'bg-sky-50 text-sky-700', amber: 'bg-amber-50 text-amber-700', red: 'bg-red-50 text-red-700', green: 'bg-emerald-50 text-emerald-700' };
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-medium text-slate-500">{title}</p><p className="mt-2 text-3xl font-bold text-slate-900">{value}</p><p className="mt-1 text-xs text-slate-500">{note}</p></div><span className={`rounded-xl p-3 ${tones[tone]}`}><Icon size={20} /></span></div></div>;
}

function EmptyState({ icon: Icon = FileText, title, children }) {
  return <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500"><Icon size={22} /></div><h3 className="mt-4 font-semibold text-slate-900">{title}</h3><p className="mx-auto mt-1 max-w-lg text-sm text-slate-500">{children}</p></div>;
}

function EoiModal({ leads, users, initial, onClose, onSave, saving }) {
  const [form, setForm] = useState(() => ({ leadId: '', eoiNumber: '', submissionDate: '', status: 'Draft', occupation: '', anzscoCode: '', anzscoVersion: '', subclasses: ['189'], statesSelected: '', pathway190: '', pathway491: '', latestSkillSelectUpdateDate: '', assignedTo: '', invitationDate: '', invitationSubclass: '', invitationPoints: '', invitationDeadline: '', ...(initial || {}), statesSelected: Array.isArray(initial?.statesSelected) ? initial.statesSelected.join(', ') : (initial?.statesSelected || ''), pathway190: initial?.pathway190 || initial?.pathways?.['190'] || '', pathway491: initial?.pathway491 || initial?.pathways?.['491'] || '', invitationDate: initial?.invitationDate || initial?.invitation?.invitationDate || '', invitationSubclass: initial?.invitationSubclass || initial?.invitation?.subclass || '', invitationPoints: initial?.invitationPoints ?? initial?.invitation?.invitedPoints ?? '', invitationDeadline: initial?.invitationDeadline || initial?.invitation?.actualDeadline || '' }));
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const toggleSubclass = value => setForm(current => ({ ...current, subclasses: current.subclasses.includes(value) ? current.subclasses.filter(item => item !== value) : [...current.subclasses, value] }));
  const submit = event => {
    event.preventDefault();
    onSave({ ...form, statesSelected: form.statesSelected.split(',').map(item => item.trim()).filter(Boolean), pathways: { '190': form.pathway190, '491': form.pathway491 }, invitation: { ...(initial?.invitation || {}), invitationDate: form.invitationDate, subclass: form.invitationSubclass, invitedPoints: form.invitationPoints === '' ? null : Number(form.invitationPoints), actualDeadline: form.invitationDeadline } });
  };
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/55 p-4" onMouseDown={event => event.target === event.currentTarget && onClose()}><div className="max-h-[92vh] w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-slate-200 px-6 py-4"><div><h2 className="text-lg font-bold text-slate-900">{initial?._id ? 'Edit EOI record' : 'Create EOI record'}</h2><p className="mt-0.5 text-sm text-slate-500">One client can have multiple EOI records. Each keeps its own submitted points and history.</p></div><button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button></div>
    <form onSubmit={submit} className="max-h-[calc(92vh-72px)] overflow-y-auto px-6 py-5"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <label className="sm:col-span-2 lg:col-span-1"><span className={labelClass}>Client *</span><select required disabled={Boolean(initial?._id)} value={form.leadId} onChange={event => set('leadId', event.target.value)} className={fieldClass}><option value="">Select CRM client</option>{leads.map(lead => <option value={lead._id} key={lead._id}>{lead.fullName || 'Unnamed client'}{lead.leadCode ? ` · ${lead.leadCode}` : ''}</option>)}</select></label>
      <label><span className={labelClass}>EOI number</span><input value={form.eoiNumber} onChange={event => set('eoiNumber', event.target.value)} className={fieldClass} placeholder="SkillSelect EOI ID" /></label>
      <label><span className={labelClass}>Status</span><select value={form.status} onChange={event => set('status', event.target.value)} className={fieldClass}>{STATUSES.map(status => <option key={status}>{status}</option>)}</select></label>
      <label><span className={labelClass}>Original submission date</span><input type="date" value={form.submissionDate} onChange={event => set('submissionDate', event.target.value)} className={fieldClass} /></label>
      <label><span className={labelClass}>Nominated occupation</span><input value={form.occupation} onChange={event => set('occupation', event.target.value)} className={fieldClass} placeholder="Occupation" /></label>
      <label><span className={labelClass}>ANZSCO code</span><input value={form.anzscoCode} onChange={event => set('anzscoCode', event.target.value)} className={fieldClass} placeholder="e.g. 312212" /></label>
      <label><span className={labelClass}>ANZSCO version</span><input value={form.anzscoVersion} onChange={event => set('anzscoVersion', event.target.value)} className={fieldClass} placeholder="Version / list" /></label>
      <label className="sm:col-span-2"><span className={labelClass}>Visa subclasses *</span><div className="mt-2 flex flex-wrap gap-2">{SUBCLASS_OPTIONS.map(value => <label key={value} className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${form.subclasses.includes(value) ? 'border-sky-400 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-600'}`}><input type="checkbox" checked={form.subclasses.includes(value)} onChange={() => toggleSubclass(value)} />Subclass {value}</label>)}</div></label>
      <label className="sm:col-span-2"><span className={labelClass}>States / territories selected</span><input value={form.statesSelected} onChange={event => set('statesSelected', event.target.value)} className={fieldClass} placeholder="Separate with commas" /></label>
      {form.subclasses.includes('190') && <label><span className={labelClass}>190 pathway</span><select value={form.pathway190} onChange={event => set('pathway190', event.target.value)} className={fieldClass}><option value="">Select / not selected</option><option value="state">State nomination</option><option value="roi">ROI lodged</option></select></label>}
      {form.subclasses.includes('491') && <label><span className={labelClass}>491 pathway</span><select value={form.pathway491} onChange={event => set('pathway491', event.target.value)} className={fieldClass}><option value="">Select / not selected</option><option value="state">State nomination</option><option value="family">Family sponsorship</option></select></label>}
      <label><span className={labelClass}>Last SkillSelect update</span><input type="date" value={form.latestSkillSelectUpdateDate} onChange={event => set('latestSkillSelectUpdateDate', event.target.value)} className={fieldClass} /></label>
      <label><span className={labelClass}>Responsible staff member</span><select value={form.assignedTo} onChange={event => set('assignedTo', event.target.value)} className={fieldClass}><option value="">Assign to me</option>{users.map(person => <option key={person._id} value={person._id}>{person.name || person.email} · {person.role}</option>)}</select></label>
      <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-slate-200 bg-slate-50 p-4"><h3 className="text-sm font-bold text-slate-800">Invitation tracking</h3><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label><span className={labelClass}>Invitation date</span><input type="date" value={form.invitationDate} onChange={event => set('invitationDate', event.target.value)} className={fieldClass} /></label><label><span className={labelClass}>Invited subclass</span><select value={form.invitationSubclass} onChange={event => set('invitationSubclass', event.target.value)} className={fieldClass}><option value="">Select</option>{SUBCLASS_OPTIONS.map(value => <option key={value}>{value}</option>)}</select></label><label><span className={labelClass}>Invited points</span><input type="number" min="0" max="200" value={form.invitationPoints} onChange={event => set('invitationPoints', event.target.value)} className={fieldClass} /></label><label><span className={labelClass}>Actual invitation deadline</span><input type="date" value={form.invitationDeadline} onChange={event => set('invitationDeadline', event.target.value)} className={fieldClass} /></label></div></div>
    </div><div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600">Cancel</button><button type="submit" disabled={saving || !form.subclasses.length} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-900 disabled:opacity-60">{saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}{saving ? 'Saving…' : initial?._id ? 'Save EOI' : 'Create EOI'}</button></div></form></div></div>;
}

function ClaimEditor({ claim, evidence, onSave, onCancel, saving }) {
  const [draft, setDraft] = useState(() => claim || { id: `claim-${Date.now()}`, category: 'english', title: '', applicant: 'Applicant', points: 0, verificationStatus: 'Uploaded', evidenceIds: [], validFrom: '', validUntil: '', reviewNotes: '', details: {} });
  const set = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  const setDetail = (key, value) => setDraft(current => ({ ...current, details: { ...(current.details || {}), [key]: value } }));
  const category = draft.category;
  const input = (label, key, type = 'text', placeholder = '') => <label key={key}><span className={labelClass}>{label}</span><input type={type} value={draft.details?.[key] ?? ''} onChange={event => setDetail(key, event.target.value)} placeholder={placeholder} className={fieldClass} /></label>;
  const select = (label, key, options) => <label key={key}><span className={labelClass}>{label}</span><select value={draft.details?.[key] ?? ''} onChange={event => setDetail(key, event.target.value)} className={fieldClass}><option value="">Select</option>{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
  const check = (label, key) => <label key={key} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"><input type="checkbox" checked={Boolean(draft.details?.[key])} onChange={event => setDetail(key, event.target.checked)} />{label}</label>;
  let detailFields = [];
  if (category === 'english') detailFields = [select('Evidence type', 'evidenceType', [{ value: 'languageTest', label: 'Approved language test' }, { value: 'qualifyingPassport', label: 'Qualifying passport (competent English only)' }]), select('Verified English level', 'level', ['Competent', 'Proficient', 'Superior'].map(value => ({ value, label: value }))), input('Test provider', 'testProvider'), input('Test version', 'testVersion'), input('Test date', 'testDate', 'date'), input('Result date', 'resultDate', 'date'), input('Report number', 'reportNumber'), input('Listening score', 'listeningScore', 'number'), input('Reading score', 'readingScore', 'number'), input('Writing score', 'writingScore', 'number'), input('Speaking score', 'speakingScore', 'number'), select('Delivery mode', 'deliveryMode', ['Test centre', 'At home', 'Other'].map(value => ({ value, label: value }))), input('Accepted retake details', 'acceptedRetakes'), input('Provider validity until', 'providerValidUntil', 'date'), input('Migration validity until', 'migrationValidUntil', 'date'), input('Qualifying passport country', 'passportCountry'), input('Passport expiry date', 'passportExpiryDate', 'date')];
  else if (category === 'skillsAssessment') detailFields = [input('Assessing authority', 'authority'), input('Assessed occupation / code', 'occupationCode'), input('Assessment type', 'assessmentType'), select('Outcome', 'outcome', ['Suitable', 'Positive', 'Other'].map(value => ({ value, label: value }))), input('Assessment date', 'assessmentDate', 'date'), input('Stated expiry', 'statedExpiryDate', 'date'), input('Migration validity until', 'migrationValidUntil', 'date'), input('Reference number', 'referenceNumber'), input('Recognised employment periods', 'recognisedEmploymentPeriods')];
  else if (category === 'employment') detailFields = [input('Employer', 'employer'), input('Occupation / code', 'occupation'), input('Country / location', 'country'), input('Start date', 'startDate', 'date'), input('End date', 'endDate', 'date'), input('Hours per week', 'hoursPerWeek', 'number'), input('Remuneration / currency', 'remuneration'), check('Ongoing employment', 'ongoing'), check('Paid employment', 'paid'), check('Related to nominated occupation', 'relatedOccupation'), check('Remuneration verified', 'remunerationVerified'), check('Period approved for points', 'periodApproved'), check('Australian work rights and conditions verified', 'australianWorkCompliant'), input('Excluded periods / gaps', 'excludedPeriods')];
  else if (category === 'education') detailFields = [input('Qualification', 'qualification'), input('Institution', 'institution'), input('Country', 'country'), select('Qualification points category', 'qualificationLevel', [{ value: 'recognisedDoctorate', label: 'Recognised doctorate · 20 points' }, { value: 'recognisedBachelorOrHigher', label: 'Recognised bachelor or higher · 15 points' }, { value: 'eligibleTradeOrDiploma', label: 'Eligible Australian diploma / trade · 10 points' }]), input('Completion date', 'completionDate', 'date'), input('Recognition outcome', 'recognitionOutcome')];
  else if (category === 'partner') detailFields = [input('Relationship status', 'relationshipStatus'), input('Effective date', 'effectiveDate', 'date'), check('Spouse / de facto relationship verified', 'relationshipVerified'), check('Accompanying partner', 'accompanying'), check('Partner is an applicant for the same subclass', 'applicantForSameSubclass'), check('Partner is Australian citizen / PR', 'australianCitizenOrPR'), input('Partner date of birth', 'dateOfBirth', 'date'), check('Partner nominated occupation is on the relevant list', 'occupationOnRelevantList'), check('Partner skills assessment is not for subclass 485', 'assessmentNotFor485'), select('Mutually exclusive partner category', 'category', [{ value: 'skilledPartner', label: 'Eligible skilled partner · 10 points' }, { value: 'competentEnglishOnly', label: 'Accompanying partner with competent English · 5 points' }, { value: 'noPartnerOrAustralianPartner', label: 'No spouse/de facto partner or partner is Australian citizen/PR · 10 points' }, { value: 'other', label: 'Other partner situation · 0 points' }])];
  else if (category === 'nomination') detailFields = [input('State / territory', 'state'), select('Pathway', 'pathway', [{ value: 'state', label: 'State nomination' }, { value: 'family', label: 'Family sponsorship' }]), input('Application / ROI reference', 'referenceNumber'), select('Approval status', 'approvalStatus', ['lodged', 'approved', 'accepted', 'withdrawn'].map(value => ({ value, label: value.replace(/^./, char => char.toUpperCase()) }))), check('Eligible relative and regional sponsorship criteria verified (491 family pathway)', 'eligibilityVerified'), input('Approval / withdrawal date', 'approvalDate', 'date'), input('Deadline', 'deadline', 'date')];
  else if (category === 'communityLanguage') detailFields = [input('Credential type', 'credentialType'), input('Language', 'language'), input('Credential number', 'credentialNumber'), input('Issue date', 'issueDate', 'date'), input('Actual expiry date', 'expiryDate', 'date'), select('Credential status', 'status', ['Current', 'Expired', 'Other'].map(value => ({ value, label: value })))];
  else if (category === 'professionalYear') detailFields = [input('Provider / program', 'provider'), input('Completion date', 'completionDate', 'date'), input('Occupation', 'occupation')];
  else if (category === 'australianStudy' || category === 'regionalStudy' || category === 'specialistEducation') detailFields = [input('Course / qualification', 'qualification'), input('Institution', 'institution'), input('Location / region', 'location'), input('Start date', 'startDate', 'date'), input('Completion date', 'completionDate', 'date'), input('Study duration (years)', 'durationYears', 'number'), input('Recognition / reviewer outcome', 'recognitionOutcome'), check('Study and residence requirements verified', 'requirementsVerified'), check('Research / doctoral field verified', 'researchDoctoralVerified')];
  else detailFields = [input('Evidence description', 'description')];
  return <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><label><span className={labelClass}>Claim category</span><select value={draft.category} onChange={event => set('category', event.target.value)} className={fieldClass}>{CLAIM_CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label><span className={labelClass}>Claim name</span><input required value={draft.title} onChange={event => set('title', event.target.value)} className={fieldClass} placeholder="e.g. PTE Superior English" /></label><label><span className={labelClass}>Applicant</span><select value={draft.applicant} onChange={event => set('applicant', event.target.value)} className={fieldClass}><option>Applicant</option><option>Partner</option></select></label><label><span className={labelClass}>Claim points (reviewed)</span><input type="number" min="0" max="100" value={draft.points} onChange={event => set('points', Number(event.target.value))} className={fieldClass} /></label><label><span className={labelClass}>Verification status</span><select value={draft.verificationStatus} onChange={event => set('verificationStatus', event.target.value)} className={fieldClass}>{VERIFY.map(value => <option key={value}>{value}</option>)}</select></label><label><span className={labelClass}>Claim valid from</span><input type="date" value={draft.validFrom || ''} onChange={event => set('validFrom', event.target.value)} className={fieldClass} /></label><label><span className={labelClass}>Claim valid until</span><input type="date" value={draft.validUntil || ''} onChange={event => set('validUntil', event.target.value)} className={fieldClass} /></label>{detailFields}</div>
    {evidence.length > 0 && <div className="mt-4"><p className={labelClass}>Attach uploaded evidence (required before points count as verified)</p><div className="mt-2 flex flex-wrap gap-2">{evidence.map(file => <label key={file.id} className="inline-flex max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"><input type="checkbox" checked={(draft.evidenceIds || []).includes(file.id)} onChange={event => set('evidenceIds', event.target.checked ? [...new Set([...(draft.evidenceIds || []), file.id])] : (draft.evidenceIds || []).filter(id => id !== file.id))} /><span className="max-w-56 truncate">{file.fileName}</span></label>)}</div></div>}
    <label className="mt-4 block"><span className={labelClass}>Reviewer notes</span><textarea rows="2" value={draft.reviewNotes || ''} onChange={event => set('reviewNotes', event.target.value)} className={fieldClass} placeholder="Review decision, missing data or reason for override" /></label>
    <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600">Cancel</button><button type="button" onClick={() => onSave(draft)} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}Save claim</button></div></div>;
}

export default function EoiTracking() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const section = location.pathname.split('/')[2] || 'overview';
  const activeTab = TABS.find(tab => tab.id === section) || TABS[0];
  const [leads, setLeads] = useState([]);
  const [users, setUsers] = useState([]);
  const [records, setRecords] = useState([]);
  const [pageInfo, setPageInfo] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 1 });
  const [summary, setSummary] = useState({ total: 0, belowThreshold: 0, mismatched: 0, needsReview: 0, openAlerts: 0, records: [] });
  const [alerts, setAlerts] = useState([]);
  const [rulesData, setRulesData] = useState(null);
  const [detail, setDetail] = useState(null);
  const explicitPointsRecordRef = useRef('');
  const [forecastDays, setForecastDays] = useState(90);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingRecordId, setDeletingRecordId] = useState('');
  const [deletingAlertId, setDeletingAlertId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(null);

  const loadSummary = useCallback(async () => {
    const response = await axios.get(`${API}/summary`, { params: { horizon_days: section === 'overview' ? forecastDays : 365 } });
    setSummary(response.data);
  }, [forecastDays, section]);
  const loadRecords = useCallback(async (page = 1) => {
    const response = await axios.get(`${API}/records`, { params: { page, page_size: 10 } });
    setRecords(response.data.items || []);
    setPageInfo(response.data);
  }, []);
  const loadAlerts = useCallback(async () => {
    const response = await axios.get(`${API}/alerts`);
    setAlerts(response.data || []);
  }, []);
  const loadDetail = useCallback(async id => {
    if (!id) { setDetail(null); return; }
    try {
      const response = await axios.get(`${API}/records/${id}`);
      setDetail(response.data);
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load this EOI.');
      setDetail(null);
    }
  }, []);

  const refresh = useCallback(async (page = pageInfo.page) => {
    setLoading(true);
    setError('');
    try {
      const [leadResponse, userResponse] = await Promise.all([axios.get('/api/leads?view=lookup'), axios.get('/api/users').catch(() => ({ data: [] }))]);
      setLeads(Array.isArray(leadResponse.data) ? leadResponse.data : leadResponse.data?.leads || []);
      setUsers(Array.isArray(userResponse.data) ? userResponse.data : []);
      await Promise.all([loadSummary(), loadRecords(page)]);
      if (section === 'alerts' || section === 'overview') await loadAlerts();
      if (section === 'rules') { const rulesResponse = await axios.get(`${API}/rules`); setRulesData(rulesResponse.data); }
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load the EOI tracking module.');
    } finally { setLoading(false); }
  }, [forecastDays, loadAlerts, loadRecords, loadSummary, pageInfo.page, section]);

  useEffect(() => { refresh(1); }, [section, forecastDays]);
  useEffect(() => {
    const id = searchParams.get('record') || '';
    if (section === 'points') {
      if (!id) {
        explicitPointsRecordRef.current = '';
        setDetail(null);
        return;
      }
      if (explicitPointsRecordRef.current === id) return;
      explicitPointsRecordRef.current = id;
      loadDetail(id);
      return;
    }
    explicitPointsRecordRef.current = '';
    if (id) loadDetail(id); else setDetail(null);
  }, [searchParams, loadDetail, section]);
  useEffect(() => { if (section === 'alerts') loadAlerts().catch(() => {}); }, [section, loadAlerts]);
  useEffect(() => { if (section === 'rules') axios.get(`${API}/rules`).then(response => setRulesData(response.data)).catch(() => {}); }, [section]);

  const visibleLeads = useMemo(() => (Array.isArray(leads) ? leads : []).filter(lead => !lead.isDeleted), [leads]);
  const activeUsers = useMemo(() => (Array.isArray(users) ? users : []).filter(person => person.isActive !== false), [users]);
  const changeRecord = id => {
    if (id) {
      explicitPointsRecordRef.current = id;
      navigate(`/eoi/points?record=${encodeURIComponent(id)}`);
      loadDetail(id);
    } else {
      explicitPointsRecordRef.current = '';
      navigate('/eoi/points');
      setDetail(null);
    }
  };

  const saveRecord = async payload => {
    setSaving(true); setError('');
    try {
      let response;
      if (modal?._id) response = await axios.put(`${API}/records/${modal._id}`, payload);
      else response = await axios.post(`${API}/records`, payload);
      setNotice(modal?._id ? 'EOI record updated.' : 'EOI record created.');
      setModal(null); setDetail(response.data);
      await refresh(1);
      navigate(`/eoi/points?record=${encodeURIComponent(response.data._id)}`);
    } catch (saveError) { setError(saveError.response?.data?.detail || 'Could not save this EOI.'); }
    finally { setSaving(false); }
  };

  const saveClaims = async claims => {
    if (!detail) return;
    setSaving(true); setError('');
    try {
      const response = await axios.put(`${API}/records/${detail._id}`, { claims });
      setDetail(response.data); setNotice('Claim and verification history saved; points recalculated.');
      await Promise.all([loadSummary(), loadRecords(pageInfo.page)]);
      if (section === 'alerts') await loadAlerts();
    } catch (saveError) { setError(saveError.response?.data?.detail || 'Could not save the claim.'); }
    finally { setSaving(false); }
  };

  const saveSkillSelectSummary = async (file, points, confirmed) => {
    if (!detail) return;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('confirmed', String(confirmed));
    formData.append('submitted_points', JSON.stringify(points));
    setSaving(true); setError('');
    try {
      const response = await axios.post(`${API}/records/${detail._id}/skillselect-update`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      setDetail(response.data); setNotice('Submitted SkillSelect points were updated from the confirmed uploaded summary.');
      await Promise.all([loadSummary(), loadRecords(pageInfo.page), loadAlerts()]);
    } catch (updateError) { setError(updateError.response?.data?.detail || 'Could not record the SkillSelect update.'); throw updateError; }
    finally { setSaving(false); }
  };

  const recalculate = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const response = await axios.post(`${API}/records/${detail._id}/calculate`, { projectedDate: detail.calculation?.projectedDate });
      setDetail(current => ({ ...current, calculation: response.data.calculation }));
      await Promise.all([loadSummary(), loadAlerts()]);
      setNotice('Points and eligibility were recalculated with the active rules version.');
    } catch (calcError) { setError(calcError.response?.data?.detail || 'Could not recalculate this EOI.'); }
    finally { setSaving(false); }
  };

  const uploadEvidence = async (event, category = 'supporting-evidence') => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || !detail) return;
    const form = new FormData(); form.append('file', file); form.append('category', category);
    setSaving(true); setError('');
    try {
      await axios.post(`${API}/records/${detail._id}/evidence`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      await loadDetail(detail._id); setNotice(`${file.name} uploaded. Attach it to the relevant claim before marking that claim verified.`);
    } catch (uploadError) { setError(uploadError.response?.data?.detail || 'Evidence upload failed.'); }
    finally { setSaving(false); }
  };

  const acknowledge = async alert => {
    try { await axios.post(`${API}/alerts/${alert._id}/acknowledge`); await loadAlerts(); setNotice('Alert acknowledged. It remains open until action and evidence are recorded.'); }
    catch (ackError) { setError(ackError.response?.data?.detail || 'Could not acknowledge alert.'); }
  };
  const resolveAlert = async (alert, action, evidenceIds) => {
    try { await axios.post(`${API}/alerts/${alert._id}/resolve`, { action, evidenceIds }); await loadAlerts(); await loadSummary(); setNotice('Alert resolved with recorded action and evidence.'); return true; }
    catch (resolveError) { setError(resolveError.response?.data?.detail || 'Could not resolve alert.'); return false; }
  };

  const deleteRecord = async record => {
    const recordId = typeof record === 'string' ? record : record?._id;
    if (!recordId) return;
    const label = typeof record === 'string' ? 'this EOI record' : `${record.clientName || 'this client'} (${record.eoiNumber || 'EOI'})`;
    if (!window.confirm(`Move ${label} and its linked EOI PDFs, evidence, alerts, and calculation history to Trash? You can restore it later.`)) return;
    setDeletingRecordId(recordId);
    setError('');
    try {
      await axios.delete(`${API}/records/${recordId}`);
      if (detail?._id === recordId) {
        explicitPointsRecordRef.current = '';
        setDetail(null);
        navigate('/eoi/points');
      }
      setNotice('EOI record and its linked data were moved to Trash.');
      await Promise.allSettled([loadSummary(), loadRecords(pageInfo.page), loadAlerts()]);
    } catch (deleteError) {
      setError(deleteError.response?.data?.detail || 'Could not delete this EOI record.');
    } finally {
      setDeletingRecordId('');
    }
  };

  const deleteAlert = async alert => {
    if (!window.confirm(`Move the alert "${alert.title || 'EOI alert'}" to Trash? You can restore it later.`)) return;
    setDeletingAlertId(alert._id);
    setError('');
    try {
      await axios.delete(`${API}/alerts/${alert._id}`);
      setNotice('EOI alert moved to Trash.');
      await Promise.allSettled([loadAlerts(), loadSummary()]);
    } catch (deleteError) {
      setError(deleteError.response?.data?.detail || 'Could not delete this EOI alert.');
    } finally {
      setDeletingAlertId('');
    }
  };

  return <div className="mx-auto max-w-7xl space-y-5 pb-10">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="mb-1 text-sm font-medium text-slate-500">EOI <span className="mx-1 text-slate-300">/</span> Tracking</p><h1 className="text-2xl font-bold text-slate-900">EOI tracking and points monitoring</h1><p className="mt-1 max-w-3xl text-sm text-slate-600">Track each SkillSelect EOI, verified claims, subclass-specific points, upcoming changes and review actions. Submitted points are kept separate from CRM calculations.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => refresh(pageInfo.page)} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} />Refresh</button><button type="button" onClick={() => setModal({})} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-900"><Plus size={17} />New EOI</button></div></div>
    <nav className="flex gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm">{TABS.map(tab => { const Icon = tab.icon; const active = activeTab.id === tab.id; return <Link key={tab.id} to={tab.path} className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${active ? 'bg-sky-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}><Icon size={16} />{tab.label}</Link>; })}</nav>
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><CircleAlert size={18} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" onClick={() => setError('')} className="ml-auto"><X size={16} /></button></div>}
    {notice && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={17} />{notice}<button type="button" onClick={() => setNotice('')} className="ml-auto"><X size={16} /></button></div>}
    {loading && !summary.total && <div className="flex items-center gap-2 py-12 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" />Loading EOI tracking…</div>}
    {section === 'overview' && <Overview summary={summary} alerts={alerts} loading={loading} forecastDays={forecastDays} onForecastDays={setForecastDays} onOpen={changeRecord} onDelete={deleteRecord} deletingId={deletingRecordId} onAdd={() => setModal({})} />}
    {section === 'records' && <RecordList records={records} pageInfo={pageInfo} leads={visibleLeads} loading={loading} onOpen={changeRecord} onEdit={record => setModal(record)} onDelete={deleteRecord} deletingId={deletingRecordId} onAdd={() => setModal({})} onPage={page => refresh(page)} />}
    {section === 'points' && <PointsView records={summary.records || []} detail={detail} users={activeUsers} saving={saving} deletingId={deletingRecordId} onDelete={deleteRecord} onSelect={changeRecord} onLoad={loadDetail} onSaveClaims={saveClaims} onRecalculate={recalculate} onUploadEvidence={uploadEvidence} onSkillSelectUpdate={saveSkillSelectSummary} onEdit={() => detail && setModal(detail)} />}
    {section === 'alerts' && <AlertsView alerts={alerts} users={activeUsers} records={summary.records || []} deletingId={deletingAlertId} onDelete={deleteAlert} onAcknowledge={acknowledge} onResolve={resolveAlert} onUpdate={async (alert, changes) => { try { await axios.patch(`${API}/alerts/${alert._id}`, changes); await loadAlerts(); } catch (updateError) { setError(updateError.response?.data?.detail || 'Could not update the alert task.'); } }} onOpen={changeRecord} onUploadEvidence={async (alert, file) => { const form = new FormData(); form.append('file', file); form.append('category', 'alert-resolution'); try { await axios.post(`${API}/records/${alert.eoiId}/evidence`, form, { headers: { 'Content-Type': 'multipart/form-data' } }); await loadAlerts(); await loadDetail(alert.eoiId); setNotice('Evidence added to the EOI. Select it when resolving this alert.'); } catch (uploadError) { setError(uploadError.response?.data?.detail || 'Evidence upload failed.'); } }} />}
    {section === 'rules' && <RulesView data={rulesData} user={user} onSaved={async () => { const response = await axios.get(`${API}/rules`); setRulesData(response.data); setNotice('A new approved rule version is now active.'); }} onError={message => setError(message)} />}
    {section !== 'overview' && section !== 'records' && section !== 'points' && section !== 'alerts' && section !== 'rules' && <EmptyState title="EOI section not found">Choose one of the EOI sections above.</EmptyState>}
    {modal && <EoiModal leads={visibleLeads} users={activeUsers} initial={modal?._id ? modal : null} saving={saving} onClose={() => setModal(null)} onSave={saveRecord} />}
  </div>;
}

function Overview({ summary, alerts, loading, forecastDays, onForecastDays, onOpen, onDelete, deletingId, onAdd }) {
  const [filter, setFilter] = useState('all');
  const rows = summary.records || [];
  const openAlerts = alerts.filter(alert => !alert.resolvedAt);
  const matches = row => {
    const outcomes = Object.values(row.calculation?.subclasses || {});
    const hasAlert = type => openAlerts.some(alert => alert.eoiId === row._id && alert.eventType === type);
    if (filter === 'decrease') return outcomes.some(outcome => outcome.projected?.totalPoints < outcome.calculatedPoints);
    if (filter === 'increase') return outcomes.some(outcome => outcome.projected?.totalPoints > outcome.calculatedPoints);
    if (filter === 'below') return outcomes.some(outcome => outcome.calculatedPoints < (row.calculation?.minimumPoints || 65));
    if (filter === 'mismatch') return outcomes.some(outcome => outcome.mismatch);
    if (filter === 'eligibility') return outcomes.some(outcome => outcome.eligibilityIssues?.length);
    if (filter === 'expiry') return hasAlert('evidence-expiry') || hasAlert('eoi-expiry');
    if (filter === 'employment') return openAlerts.some(alert => alert.eoiId === row._id && alert.eventType === 'evidence-expiry' && alert.points?.category === 'employment');
    if (filter === 'invitation') return hasAlert('invitation-deadline');
    if (filter === 'critical') return openAlerts.some(alert => alert.eoiId === row._id && alert.severity === 'critical');
    return true;
  };
  const filteredRows = rows.filter(matches);
  const pagination = useClientPagination(filteredRows, 10, `${filter}:${filteredRows.length}`);
  const filterOptions = [['all', 'All EOIs'], ['decrease', `Points decreasing in ${forecastDays} days`], ['increase', `Points increasing in ${forecastDays} days`], ['eligibility', 'Missing / expired evidence'], ['employment', 'Employment evidence review'], ['below', 'Below 65 points'], ['expiry', 'EOI or evidence expiry'], ['mismatch', 'Submitted / calculated mismatch'], ['invitation', 'Invitation deadline'], ['critical', 'Unresolved critical alerts']];
  return <div className="space-y-5"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5"><StatCard title="EOI records" value={summary.total || 0} note="Each client can have multiple EOIs" icon={ClipboardList} /><StatCard title="Open review tasks" value={summary.openAlerts || 0} note="Alerts require action and evidence" icon={Bell} tone={summary.openAlerts ? 'amber' : 'green'} /><StatCard title="Below 65 points" value={summary.belowThreshold || 0} note="Threshold is not an invitation guarantee" icon={AlertTriangle} tone={summary.belowThreshold ? 'red' : 'green'} /><StatCard title="SkillSelect mismatches" value={summary.mismatched || 0} note="Submitted points are never overwritten" icon={Activity} tone={summary.mismatched ? 'amber' : 'green'} /><StatCard title="Eligibility review" value={summary.needsReview || 0} note="Missing or expired evidence" icon={ShieldCheck} tone={summary.needsReview ? 'amber' : 'green'} /></div>
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">EOI dashboard</h2><p className="text-sm text-slate-500">PDF uploads feed the same subclass points and overview. Extracted claims stay marked provisional until evidence is verified.</p></div><div className="flex flex-wrap items-end gap-2"><label><span className={labelClass}>Forecast horizon</span><select value={forecastDays} onChange={event => onForecastDays(Number(event.target.value))} className="mt-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">{[30, 60, 90].map(days => <option key={days} value={days}>{days} days</option>)}</select></label><label><span className={labelClass}>Dashboard filter</span><select value={filter} onChange={event => setFilter(event.target.value)} className="mt-1.5 min-w-56 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">{filterOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button type="button" onClick={onAdd} className="inline-flex items-center gap-2 rounded-lg border border-sky-700 px-3.5 py-2.5 text-sm font-semibold text-sky-800 hover:bg-sky-50"><Plus size={16} />Create record</button></div></div>
    {loading && !rows.length ? <EmptyState title="Loading records">Connecting to the EOI tracking register.</EmptyState> : filteredRows.length ? <><RecordTable records={pagination.pageItems} onOpen={onOpen} onDelete={onDelete} deletingId={deletingId} /><PaginationControls {...pagination} onPageChange={pagination.setPage} loading={loading} /></> : rows.length ? <EmptyState title="No EOI records match this filter">Choose another filter to review other EOIs.</EmptyState> : <EmptyState icon={Users} title="No EOI tracking records yet">Saved EOI PDFs are imported here automatically when the tracking section loads.</EmptyState>}</div>;
}

function RecordList({ records, pageInfo, leads, loading, onOpen, onEdit, onDelete, deletingId, onAdd, onPage }) {
  return <div className="space-y-4"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">EOI records</h2><p className="text-sm text-slate-500">{pageInfo.total} saved record(s) · multiple EOIs per client are supported.</p></div><button type="button" onClick={onAdd} disabled={!leads.length} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Plus size={17} />Create EOI</button></div>{!leads.length && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No CRM clients are available in your access scope. Add or assign the client in Leads first.</div>}{records.length ? <><RecordTable records={records} onOpen={onOpen} onEdit={onEdit} onDelete={onDelete} deletingId={deletingId} /><div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600"><span>Page {pageInfo.page} of {pageInfo.totalPages} · {pageInfo.total} records</span><div className="flex gap-2"><button type="button" disabled={loading || pageInfo.page <= 1} onClick={() => onPage(pageInfo.page - 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-50">Previous</button><button type="button" disabled={loading || pageInfo.page >= pageInfo.totalPages} onClick={() => onPage(pageInfo.page + 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-50">Next</button></div></div></> : !loading && <EmptyState title="No EOI records">Create the first EOI record for a client.</EmptyState>}</div>;
}

function RecordTable({ records, onOpen, onEdit, onDelete, deletingId }) {
  return <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="min-w-full divide-y divide-slate-100 text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Client / EOI</th><th className="px-4 py-3">EOI PDF</th><th className="px-4 py-3">Subclass & pathway</th><th className="px-4 py-3">Occupation</th><th className="px-4 py-3">Submitted / CRM points</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{records.map(record => { const calc = record.calculation?.subclasses || {}; return <tr key={record._id} className="hover:bg-sky-50/50"><td className="px-4 py-3.5"><p className="font-semibold text-slate-900">{record.clientName}</p><p className="mt-0.5 text-xs text-slate-500">{record.eoiNumber || 'EOI ID not recorded'} · {dateLabel(record.submissionDate)}</p>{record.sourcePdfId && <div className="mt-1 flex flex-wrap gap-1"><span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800">PDF source</span>{record.calculation?.provisional && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Provisional calculation</span>}{record.subclassUnspecified && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Subclass scenarios</span>}</div>}</td><td className="px-4 py-3.5">{record.sourcePdfId ? <a href={`/api/eoi/records/${record.sourcePdfId}/pdf`} target="_blank" rel="noreferrer" className="inline-flex max-w-56 items-center gap-2 font-medium text-sky-800 hover:text-sky-950" title={record.sourcePdfFileName || 'Open source EOI PDF'}><FileText size={16} className="shrink-0" /><span className="truncate">{record.sourcePdfFileName || 'Open source PDF'}</span></a> : <span className="text-slate-400">—</span>}</td><td className="px-4 py-3.5"><div className="flex flex-wrap gap-1">{(record.subclasses || []).map(item => <span key={item} className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800">{item}</span>)}</div>{record.pathways?.['491'] && <p className="mt-1 text-xs text-slate-500">491: {record.pathways['491'] === 'family' ? 'Family sponsorship' : record.pathways['491']}</p>}</td><td className="px-4 py-3.5"><p className="max-w-48 truncate font-medium text-slate-800" title={record.occupation}>{record.occupation || '—'}</p><p className="text-xs text-slate-500">{record.anzscoCode || 'No ANZSCO code'}</p></td><td className="px-4 py-3.5"><div className="flex flex-wrap gap-x-3 gap-y-1">{(record.subclasses || []).map(subclass => <span key={subclass} className="whitespace-nowrap text-xs text-slate-600">{subclass}: {record.submittedPoints?.[subclass] ?? '—'} / {calc[subclass]?.calculatedPoints ?? '—'}</span>)}</div>{Object.values(calc).some(value => value.mismatch) && <span className="mt-1 inline-block text-xs font-semibold text-amber-700">Review mismatch</span>}</td><td className="px-4 py-3.5"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{record.status || 'Draft'}</span></td><td className="whitespace-nowrap px-4 py-3.5 text-right"><button type="button" onClick={() => onOpen(record._id)} className="mr-3 font-semibold text-sky-800">Open</button>{onEdit && <button type="button" onClick={() => onEdit(record)} aria-label="Edit EOI" className="mr-3 font-semibold text-slate-600 hover:text-slate-900">Edit</button>}<button type="button" onClick={() => onDelete(record)} disabled={deletingId === record._id} aria-label={`Delete ${record.clientName || 'EOI'}`} title="Move EOI and linked data to Trash" className="inline-flex items-center gap-1.5 font-semibold text-red-700 hover:text-red-900 disabled:opacity-50"><Trash2 size={15} />{deletingId === record._id ? 'Moving…' : 'Delete'}</button></td></tr>; })}</tbody></table></div></div>;
}

function PointsView({ records, detail, users, saving, deletingId, onDelete, onSelect, onRecalculate, onEdit }) {
  const [pointsPdfSearch, setPointsPdfSearch] = useState('');
  const active = detail;
  const activeCardRef = useRef(null);
  const shouldScrollToPointsRef = useRef(false);
  useEffect(() => setPointsPdfSearch(''), [active?._id]);
  useEffect(() => {
    if (active?._id && shouldScrollToPointsRef.current) {
      shouldScrollToPointsRef.current = false;
      requestAnimationFrame(() => activeCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }, [active?._id]);
  const results = active?.calculation?.subclasses || {};
  const pointsPdfDetails = active?.pointsPdf?.details || {};
  const pointsPdfBreakdown = pointsPdfDetails.breakdown || [];
  const pointsPdfSearchTerm = pointsPdfSearch.trim().toLocaleLowerCase();
  const selectRecord = recordId => {
    if (recordId === active?._id) activeCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else { shouldScrollToPointsRef.current = true; onSelect(recordId); }
  };
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-lg font-bold text-slate-900">Points and supporting evidence</h2><p className="text-sm text-slate-500">Choose an applicant to see points from their uploaded PDF.</p></div>
      {active && <button type="button" onClick={onEdit} className="rounded-lg border border-slate-300 p-2.5 text-slate-600" title="Edit EOI"><Settings2 size={17} /></button>}
    </div>
    <EoiPointsRecordTable records={records} selectedId={active?._id} onSelect={selectRecord} onDelete={onDelete} deletingId={deletingId} />
    {active && <div ref={activeCardRef} className="scroll-mt-4 space-y-5">{active.subclassUnspecified && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">The PDF did not specify an EOI subclass, so these are 189, 190 and 491 comparison scenarios. Edit the EOI record to choose its actual subclass.</div>}<PointsPdfDetails record={active} search={pointsPdfSearch} onSearch={setPointsPdfSearch} /><div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold text-slate-900">{active.clientName}</h3><p className="mt-1 text-sm text-slate-500">{active.eoiNumber || 'EOI ID missing'} · {active.occupation || 'Occupation not recorded'} · ANZSCO {active.anzscoCode || '—'}</p><p className="mt-1 text-xs text-slate-500">DOB {active.clientSnapshot?.dateOfBirth || 'Unknown—review required'} · Citizenship {active.clientSnapshot?.citizenship || 'Unknown—review required'} · Assigned to {users.find(item => item._id === active.assignedTo)?.name || active.createdByName || 'Unassigned'}</p></div><button type="button" onClick={onRecalculate} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-60"><RefreshCw size={15} className={saving ? 'animate-spin' : ''} />Recalculate now</button></div>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="grid gap-3 lg:grid-cols-3">{active.subclasses.map(subclass => { const result = results[subclass] || {}; const pdfApplies = pointsPdfDetails.totalPoints != null && (!pointsPdfDetails.subclass || pointsPdfDetails.subclass === subclass); const categoryRows = (pdfApplies ? pointsPdfBreakdown.map(item => [item.factor, item.value]) : Object.entries(result.categories || {})).filter(([label, value]) => `${label} ${value}`.toLocaleLowerCase().includes(pointsPdfSearchTerm)); return <div key={subclass} className="rounded-xl border border-slate-200 p-4"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Subclass {subclass}</p><p className="mt-1 text-2xl font-bold text-slate-900">{pdfApplies ? pointsPdfDetails.totalPoints : (result.calculatedPoints ?? '—')} <span className="text-sm font-medium text-slate-400">{pdfApplies ? 'from Points PDF' : 'calculated'}</span></p></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${result.mismatch ? 'bg-amber-100 text-amber-800' : result.eligibility === 'Requirements evidenced' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{result.eligibility || 'Review required'}</span></div><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{pdfApplies ? <span>CRM calculated: {result.calculatedPoints ?? '—'}</span> : <span>SkillSelect: {result.submittedPoints ?? 'Unknown'}</span>}<span>Base: {result.basePoints ?? '—'}</span><span>Conditional nomination: +{result.conditionalNominationPoints ?? 0}</span></div><div className="mt-3 divide-y divide-slate-100">{categoryRows.length ? categoryRows.map(([label, points]) => <div key={label} className="flex justify-between py-1.5 text-xs"><span className="text-slate-600">{label}</span><span className="font-semibold text-slate-800">{typeof points === 'number' ? `${points} pts` : points}</span></div>) : <p className="py-3 text-xs text-slate-500">No point categories match your search.</p>}</div></div>; })}</div></div>
    </div>}
  </div>;
}


function EoiPointsRecordTable({ records, selectedId, onSelect, onDelete, deletingId }) {
  const uniqueRecords = [];
  const recordIndexByKey = new Map();
  for (const record of records) {
    const eoiNumber = String(record.eoiNumber || '').trim().replace(/\s+/g, '').toLocaleLowerCase();
    const key = eoiNumber
      ? `eoi:${eoiNumber}`
      : record.sourcePdfId ? `pdf:${record.sourcePdfId}` : `record:${record._id}`;
    const existingIndex = recordIndexByKey.get(key);
    if (existingIndex === undefined) {
      recordIndexByKey.set(key, uniqueRecords.length);
      uniqueRecords.push(record);
      continue;
    }

    const existing = uniqueRecords[existingIndex];
    const currentIsSelected = record._id === selectedId;
    const existingIsSelected = existing._id === selectedId;
    const currentUpdatedAt = Date.parse(record.updatedAt || record.createdAt || '') || 0;
    const existingUpdatedAt = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
    if ((currentIsSelected && !existingIsSelected) || (currentIsSelected === existingIsSelected && currentUpdatedAt > existingUpdatedAt)) {
      uniqueRecords[existingIndex] = record;
    }
  }
  const pagination = useClientPagination(uniqueRecords);

  return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h3 className="font-bold text-slate-900">EOI applicants</h3><p className="mt-1 text-xs text-slate-500">Click an applicant row to open their Points & Evidence.</p></div><span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">{uniqueRecords.length} records</span></div>
    <div className="overflow-x-auto"><table className="min-w-full divide-y divide-slate-100 text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">Applicant</th><th className="px-5 py-3 font-semibold">EOI number</th><th className="px-5 py-3 font-semibold">Subclass</th><th className="px-5 py-3 font-semibold">PDF points</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-5 py-3 text-right">Action</th></tr></thead>
      <tbody className="divide-y divide-slate-100">{uniqueRecords.length ? pagination.pageItems.map(record => {
        const pdfTotal = record.pointsPdf?.details?.totalPoints;
        const pdfSubclass = record.pointsPdf?.details?.subclass;
        const pdfPoints = pdfTotal == null ? '—' : `${pdfSubclass || (record.subclasses || []).join('/') || 'EOI'}: ${pdfTotal}`;
        const selected = record._id === selectedId;
        return <tr key={record._id} onClick={() => onSelect(record._id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(record._id); } }} tabIndex={0} aria-selected={selected} className={`cursor-pointer outline-none transition hover:bg-sky-50 focus:bg-sky-50 ${selected ? 'bg-sky-50' : ''}`}>
          <td className="px-5 py-3.5"><p className="font-semibold text-slate-900">{record.clientName || 'Unknown applicant'}</p><p className="mt-0.5 text-xs text-slate-500">{record.sourcePdfFileName || 'EOI record'}</p></td>
          <td className="px-5 py-3.5 text-slate-700">{record.eoiNumber || '—'}</td>
          <td className="px-5 py-3.5"><div className="flex flex-wrap gap-1">{(record.subclasses || []).length ? record.subclasses.map(subclass => <span key={subclass} className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800">{subclass}</span>) : <span className="text-slate-400">—</span>}</div></td>
          <td className="px-5 py-3.5 text-slate-700">{pdfPoints}</td>
          <td className="px-5 py-3.5"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{record.status || 'Draft'}</span></td>
          <td className="whitespace-nowrap px-5 py-3.5 text-right"><button type="button" onClick={event => { event.stopPropagation(); onSelect(record._id); }} className="mr-2 inline-flex items-center rounded-lg bg-sky-800 px-3 py-2 text-xs font-semibold text-white transition hover:bg-sky-900 focus:outline-none focus:ring-2 focus:ring-sky-300">Open points</button><button type="button" onClick={event => { event.stopPropagation(); onDelete(record); }} disabled={deletingId === record._id} aria-label={`Delete ${record.clientName || 'EOI'}`} title="Move EOI and linked data to Trash" className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 size={14} />{deletingId === record._id ? 'Moving…' : 'Delete'}</button></td>
        </tr>;
      }) : <tr><td colSpan="6" className="px-5 py-10 text-center text-sm text-slate-500">No EOI records found.</td></tr>}</tbody>
    </table></div>
    <PaginationControls {...pagination} onPageChange={pagination.setPage} loading={false} />
  </section>;
}

function PointsPdfDetails({ record, search, onSearch }) {
  const pointsPdf = record.pointsPdf;
  return <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div><h3 className="font-bold text-slate-900">Points from EOI Points PDF</h3><p className="mt-1 text-xs text-slate-500">The points below are shown in the existing subclass breakdown.</p></div>
      {pointsPdf ? <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-emerald-900">{pointsPdf.fileName} · Total {pointsPdf.details?.totalPoints ?? '—'} pts</span>
        <label className="relative"><span className="sr-only">Search points</span><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={search} onChange={event => onSearch(event.target.value)} placeholder="Search points…" className="w-48 rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-700" /></label>
        <a href={pointsPdf.pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-emerald-700 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"><FileText size={15} />Open PDF</a>
      </div> : <p className="text-sm text-slate-500">Upload the Points PDF from EOI → PDF Uploads on this applicant’s row.</p>}
    </div>
  </section>;
}

function PdfSourceDetails({ record }) {
  const fields = record.pdfFields || [];
  const pages = record.pdfPages || [];
  const groups = new Map();
  fields.forEach(field => {
    const page = field.page || 'PDF form fields';
    groups.set(page, [...(groups.get(page) || []), field]);
  });
  const pageGroups = [...groups.entries()];
  return <section className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div className="flex items-start gap-3"><FileText size={20} className="mt-0.5 text-sky-700" /><div><h3 className="font-bold text-slate-900">Source EOI PDF details</h3><p className="mt-1 text-sm text-slate-500">{record.sourcePdfFileName} · {pages.length || '—'} page(s) · extracted values used in this record and its points calculation.</p></div></div><a href={`/api/eoi/records/${record.sourcePdfId}/pdf`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-sky-700 px-3 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-50"><FileText size={15} />Open source PDF</a></div>
    {record.pdfImportWarnings?.length > 0 && <div className="space-y-1 border-b border-amber-100 bg-amber-50 px-5 py-3 text-xs text-amber-900">{record.pdfImportWarnings.map((warning, index) => <p key={index}>• {warning}</p>)}</div>}
    {pageGroups.length > 0 && <div className="space-y-4 p-5">{pageGroups.map(([page, pageFields]) => <details key={page} open={page === 'PDF form fields' || page === 1} className="rounded-xl border border-slate-200"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-800">{page === 'PDF form fields' ? page : `Page ${page}`} · {pageFields.length} extracted field(s)</summary><div className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2 xl:grid-cols-3">{pageFields.map((field, index) => <div key={field.id || `${page}-${index}`} className="min-w-0 rounded-lg border border-slate-100 bg-white p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{field.label || 'PDF detail'}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800">{field.value || '—'}</p></div>)}</div></details>)}</div>}
    {pages.length > 0 && <div className="space-y-3 px-5 pb-5">{pages.map((page, index) => <details key={page.page || index} className="rounded-xl border border-slate-200"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-700">Full extracted text · Page {page.page || index + 1}</summary><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words border-t border-slate-100 bg-slate-50 p-4 font-mono text-xs leading-5 text-slate-700">{page.text || '(No selectable text on this PDF page.)'}</pre></details>)}</div>}
  </section>;
}

function SkillSelectUpdate({ record, saving, onSave }) {
  const [points, setPoints] = useState({});
  const [file, setFile] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { setPoints(record.submittedPoints || {}); setFile(null); setConfirmed(false); }, [record._id, record.latestSkillSelectUpdateDate]);
  const submit = async event => {
    event.preventDefault(); setMessage('');
    if (!file || !confirmed) return;
    const cleaned = Object.fromEntries(Object.entries(points).filter(([key, value]) => record.subclasses.includes(key) && value !== '' && value !== null).map(([key, value]) => [key, Number(value)]));
    try { await onSave(file, cleaned, confirmed); setFile(null); setConfirmed(false); setMessage('Confirmed update recorded with uploaded summary.'); }
    catch { /* parent displays the server error */ }
  };
  return <form onSubmit={submit} className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5"><div className="flex items-start gap-3"><div className="rounded-lg bg-amber-100 p-2 text-amber-800"><ShieldCheck size={18} /></div><div className="min-w-0 flex-1"><h3 className="font-bold text-slate-900">Confirm an actual SkillSelect update</h3><p className="mt-1 text-xs text-slate-600">CRM recalculations never change the submitted figures. Upload the updated SkillSelect summary and confirm the points recorded there.</p><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{record.subclasses.map(subclass => <label key={subclass}><span className={labelClass}>Subclass {subclass} submitted points</span><input type="number" min="0" max="200" value={points[subclass] ?? ''} onChange={event => setPoints(current => ({ ...current, [subclass]: event.target.value }))} className={fieldClass} placeholder="Unknown" /></label>)}<label className="sm:col-span-2"><span className={labelClass}>Updated SkillSelect summary PDF *</span><input type="file" accept="application/pdf,.pdf" onChange={event => setFile(event.target.files?.[0] || null)} className={fieldClass} required /></label></div><label className="mt-3 flex items-start gap-2 text-xs text-slate-700"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="mt-0.5" /><span>I reviewed the uploaded summary and confirm these figures match SkillSelect. This records a human-confirmed update; it does not change the government record.</span></label>{message && <p className="mt-2 text-xs font-semibold text-emerald-800">{message}</p>}<div className="mt-3 flex justify-end"><button type="submit" disabled={saving || !file || !confirmed} className="inline-flex items-center gap-2 rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}Save confirmed SkillSelect update</button></div></div></div></form>;
}

function EvidenceFiles({ record, onUploadEvidence }) {
  const [category, setCategory] = useState('supporting-evidence');
  const categories = [['supporting-evidence', 'Supporting evidence'], ['skillselect-summary', 'SkillSelect summary'], ['invitation', 'Invitation'], ['assessment', 'Skills assessment'], ['employment', 'Employment'], ['nomination', 'Nomination / sponsorship'], ['other', 'Other']];
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold text-slate-900">Supporting evidence</h3><p className="mt-1 text-xs text-slate-500">Store test reports, assessments, employment letters, SkillSelect summaries and invitation documents.</p></div><div className="flex items-end gap-2"><label><span className={labelClass}>File category</span><select value={category} onChange={event => setCategory(event.target.value)} className="mt-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">{categories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-sky-700 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-50"><Upload size={14} />Upload<input type="file" className="hidden" onChange={event => onUploadEvidence(event, category)} /></label></div></div><p className="mt-2 text-[11px] text-slate-400">Files up to 20 MB. Supported by access-controlled CRM storage.</p>{record.evidence?.length ? <div className="mt-4 space-y-2">{record.evidence.map(file => <div key={file.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"><div className="flex min-w-0 items-center gap-2"><FileCheck2 size={17} className="shrink-0 text-sky-700" /><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800">{file.fileName}</p><p className="text-xs text-slate-500">{file.category} · {dateLabel(file.uploadedAt)} · {Math.ceil((file.size || 0) / 1024)} KB</p></div></div><a target="_blank" rel="noreferrer" href={`${API}/records/${record._id}/evidence/${file.id}`} className="shrink-0 text-xs font-semibold text-sky-800">Open</a></div>)}</div> : <div className="mt-4 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">No evidence files attached to this EOI yet.</div>}</section>;
}

function AlertsView({ alerts, users, records, deletingId, onDelete, onAcknowledge, onResolve, onUpdate, onOpen, onUploadEvidence }) {
  const [resolution, setResolution] = useState(null);
  const [action, setAction] = useState('');
  const [selectedEvidence, setSelectedEvidence] = useState([]);
  const [evidenceByRecord, setEvidenceByRecord] = useState({});
  const [uploading, setUploading] = useState(false);
  const [resolved, setResolved] = useState(false);
  useEffect(() => { setResolved(false); }, []);
  const refreshEvidence = async recordId => { try { const response = await axios.get(`${API}/records/${recordId}`); setEvidenceByRecord(current => ({ ...current, [recordId]: response.data.evidence || [] })); } catch {} };
  const resolve = async event => { event.preventDefault(); if (!resolution) return; const saved = await onResolve(resolution, action, selectedEvidence); if (!saved) return; setResolution(null); setAction(''); setSelectedEvidence([]); };
  const upload = async (alert, event) => { const file = event.target.files?.[0]; event.target.value = ''; if (!file) return; setUploading(true); await onUploadEvidence(alert, file); await refreshEvidence(alert.eoiId); setUploading(false); };
  const filtered = alerts.filter(alert => resolved ? Boolean(alert.resolvedAt) : !alert.resolvedAt);
  const pagination = useClientPagination(filtered, 10, `${resolved ? 'resolved' : 'open'}:${filtered.length}`);
  const openAlerts = alerts.filter(alert => !alert.resolvedAt);
  const recordById = new Map(records.map(record => [record._id, record]));
  const ageAlertByRecord = new Map();
  openAlerts.filter(alert => ['age-points-change', 'age-eligibility'].includes(alert.eventType) && Number(alert.reminderInterval) === 90).forEach(alert => {
    if (!ageAlertByRecord.has(alert.eoiId)) ageAlertByRecord.set(alert.eoiId, alert);
  });
  const dobReminders = [...ageAlertByRecord.values()].sort((first, second) => String(first.eventDate || '').localeCompare(String(second.eventDate || ''))).map(alert => {
    const record = recordById.get(alert.eoiId);
    const dob = record?.dateOfBirth || record?.pdfSnapshot?.dateOfBirth || '';
    return { id: alert._id, clientName: alert.clientName, detail: `DOB ${dob ? dateLabel(dob) : '—'} · turns ${alert.points?.age} on ${dateLabel(alert.eventDate)}` };
  });
  const englishAlertByRecord = new Map();
  openAlerts.filter(alert => alert.eventType === 'evidence-expiry' && alert.points?.category === 'english' && Number(alert.reminderInterval) === 90).forEach(alert => {
    if (!englishAlertByRecord.has(alert.eoiId)) englishAlertByRecord.set(alert.eoiId, alert);
  });
  const englishTestReminders = [...englishAlertByRecord.values()].sort((first, second) => String(first.eventDate || '').localeCompare(String(second.eventDate || ''))).map(alert => {
    const record = recordById.get(alert.eoiId);
    const testDate = record?.claims?.find(claim => claim.category === 'english')?.details?.testDate;
    return { id: alert._id, clientName: alert.clientName, detail: `Tested ${testDate ? dateLabel(testDate) : '—'} · expires ${dateLabel(alert.eventDate)}` };
  });
  const getExpiryReminders = (category, dateKey) => {
    const alertsByRecord = new Map();
    openAlerts.filter(alert => alert.eventType === 'evidence-expiry' && alert.points?.category === category && Number(alert.reminderInterval) === 90).forEach(alert => {
      if (!alertsByRecord.has(alert.eoiId)) alertsByRecord.set(alert.eoiId, alert);
    });
    return [...alertsByRecord.values()].sort((first, second) => String(first.eventDate || '').localeCompare(String(second.eventDate || ''))).map(alert => {
      const claim = recordById.get(alert.eoiId)?.claims?.find(item => item.category === category);
      const date = claim?.details?.[dateKey];
      return { id: alert._id, clientName: alert.clientName, detail: `Date ${date ? dateLabel(date) : '—'} · expires ${dateLabel(alert.eventDate)}` };
    });
  };
  const skillsAssessmentReminders = getExpiryReminders('skillsAssessment', 'assessmentDate');
  const naatiReminders = getExpiryReminders('communityLanguage', 'issueDate');
  const reminderCards = [
    { title: 'DOB', value: dobReminders.length, note: 'Age milestones due within 90 days', reminders: dobReminders, icon: CalendarClock, tone: 'bg-violet-50 text-violet-700' },
    { title: 'English test', value: englishTestReminders.length, note: 'Test expiry due within 90 days', reminders: englishTestReminders, icon: FileCheck2, tone: 'bg-sky-50 text-sky-700' },
    { title: 'Skills assessment', value: skillsAssessmentReminders.length, note: 'Assessment expiry due within 90 days', reminders: skillsAssessmentReminders, icon: ShieldCheck, tone: 'bg-amber-50 text-amber-700' },
    { title: 'NAATI', value: naatiReminders.length, note: 'Credential expiry due within 90 days', reminders: naatiReminders, icon: BadgeCheck, tone: 'bg-emerald-50 text-emerald-700' },
  ];
  return <div className="space-y-4"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{reminderCards.map(({ title, value, note, reminders, icon: Icon, tone }) => <div key={title} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-medium text-slate-500">{title}</p><p className="mt-1 text-2xl font-bold text-slate-900">{value}</p></div><span className={`rounded-lg p-2.5 ${tone}`}><Icon size={18} /></span></div><p className="mt-2 text-xs text-slate-500">{note}</p>{reminders?.slice(0, 2).map(reminder => <div key={reminder.id} className="mt-2 border-t border-slate-100 pt-2"><p className="truncate text-xs font-semibold text-slate-700">{reminder.clientName}</p><p className="text-[11px] text-slate-500">{reminder.detail}</p></div>)}{reminders?.length > 2 && <p className="mt-1 text-[11px] text-slate-500">+{reminders.length - 2} more upcoming reminders</p>}</div>)}</div><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">Alerts and assigned tasks</h2><p className="text-sm text-slate-500">Acknowledge records awareness; resolve only after recording the action and attaching evidence.</p></div><button type="button" onClick={() => setResolved(value => !value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">{resolved ? 'Show open alerts' : 'Show resolved'}</button></div>
    {filtered.length ? <div className="space-y-3">{pagination.pageItems.map(alert => <article key={alert._id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 gap-3"><span className={`mt-0.5 rounded-lg p-2 ${alert.severity === 'critical' ? 'bg-red-50 text-red-700' : alert.severity === 'high' ? 'bg-amber-50 text-amber-700' : 'bg-sky-50 text-sky-700'}`}><AlertTriangle size={18} /></span><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-900">{alert.title}</h3><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-600">{alert.severity}</span><span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">{alert.eventType}</span></div><p className="mt-1 text-sm text-slate-600">{alert.clientName} · {alert.eoiNumber || 'EOI'} · Subclass {(alert.subclasses || []).join(', ') || '—'}</p><p className="mt-1 max-w-3xl text-sm text-slate-700">{alert.message}</p>{alert.points?.difference !== undefined && <p className="mt-1 text-xs font-semibold text-amber-800">SkillSelect {alert.points.submitted} → CRM {alert.points.calculated} points</p>}<p className="mt-2 text-xs text-slate-500">Event date {dateLabel(alert.eventDate)} · Task due {dateLabel(alert.dueDate)} · {alert.acknowledgedAt ? `Acknowledged ${dateLabel(alert.acknowledgedAt)} by ${alert.acknowledgedByName}` : 'Not acknowledged'}</p></div></div><div className="flex shrink-0 items-center gap-3"><button type="button" onClick={() => onOpen(alert.eoiId)} className="font-semibold text-sky-800">Open EOI <ArrowRight size={14} className="inline" /></button><button type="button" onClick={() => onDelete(alert)} disabled={deletingId === alert._id} aria-label={`Delete alert ${alert.title}`} title="Move alert to Trash" className="inline-flex items-center gap-1.5 font-semibold text-red-700 hover:text-red-900 disabled:opacity-50"><Trash2 size={15} />{deletingId === alert._id ? 'Moving…' : 'Delete'}</button></div></div>
      {!resolved && <div className="mt-4 grid gap-3 border-t border-slate-100 pt-3 md:grid-cols-[1fr_180px_150px_auto] md:items-end"><label><span className={labelClass}>Assigned staff</span><select value={alert.assignedTo || ''} onChange={event => onUpdate(alert, { assignedTo: event.target.value })} className={fieldClass}><option value="">Unassigned</option>{users.map(person => <option key={person._id} value={person._id}>{person.name || person.email}</option>)}</select></label><label><span className={labelClass}>Due date</span><input type="date" value={(alert.dueDate || '').slice(0, 10)} onChange={event => onUpdate(alert, { dueDate: event.target.value })} className={fieldClass} /></label><label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-semibold text-slate-700"><Upload size={14} />{uploading ? 'Uploading…' : 'Add evidence'}<input type="file" className="hidden" onChange={event => upload(alert, event)} /></label><div className="flex gap-2"><button type="button" onClick={() => onAcknowledge(alert)} disabled={Boolean(alert.acknowledgedAt)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50">{alert.acknowledgedAt ? 'Acknowledged' : 'Acknowledge'}</button><button type="button" onClick={async () => { await refreshEvidence(alert.eoiId); setResolution(alert); setAction(''); setSelectedEvidence([]); }} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white">Resolve</button></div></div>}
      {resolved && <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">Resolved {dateLabel(alert.resolvedAt)} by {alert.resolvedByName}. Action: {alert.resolutionAction}. Evidence: {(alert.resolutionEvidenceIds || []).length} file(s).</div>}</article>)}<PaginationControls {...pagination} onPageChange={pagination.setPage} loading={uploading} /></div> : <EmptyState icon={CheckCircle2} title={resolved ? 'No resolved alerts' : 'No open alerts'}>Alerts are generated from points differences, eligibility issues and dates that need review.</EmptyState>}
    {resolution && <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={resolve} className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl"><div className="flex items-center justify-between"><h3 className="font-bold text-slate-900">Resolve: {resolution.title}</h3><button type="button" onClick={() => setResolution(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div><p className="mt-1 text-xs text-slate-500">Resolution requires an action note and at least one file uploaded to this EOI.</p><label className="mt-4 block"><span className={labelClass}>Action taken *</span><textarea required rows="3" value={action} onChange={event => setAction(event.target.value)} className={fieldClass} placeholder="Describe the review or change completed" /></label><div className="mt-4"><p className={labelClass}>Evidence attached to this EOI *</p>{(evidenceByRecord[resolution.eoiId] || []).length ? <div className="mt-2 space-y-2">{evidenceByRecord[resolution.eoiId].map(file => <label key={file.id} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm"><input type="checkbox" checked={selectedEvidence.includes(file.id)} onChange={event => setSelectedEvidence(event.target.checked ? [...selectedEvidence, file.id] : selectedEvidence.filter(id => id !== file.id))} />{file.fileName}<span className="ml-auto text-xs text-slate-500">{file.category}</span></label>)}</div> : <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Upload a file using “Add evidence” first, then open Resolve again.</p>}</div><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setResolution(null)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button><button type="submit" disabled={!action.trim() || !selectedEvidence.length} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Resolve with evidence</button></div></form></div>}
  </div>;
}

function RulesView({ data, user, onSaved, onError }) {
  const [version, setVersion] = useState('1.0.1');
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [reviewer, setReviewer] = useState(user?.name || '');
  const [sources, setSources] = useState(RULE_SOURCES.join(', '));
  const [rules, setRules] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (data?.active?.rules) { setRules(data.active.rules); setVersion(nextVersion(data.active.rules.version)); setEffectiveFrom(data.active.effectiveFrom || data.active.rules.effectiveFrom || new Date().toISOString().slice(0, 10)); setReviewer(user?.name || data.active.reviewer || ''); setSources((data.active.sourceUrls || data.active.rules.sourceUrls || RULE_SOURCES).join(', ')); } }, [data, user]);
  const setNested = (section, key, value, subKey) => setRules(current => { const next = structuredClone(current || {}); if (subKey) next[section][key][subKey] = Number(value); else if (section) next[section][key] = Number(value); else next[key] = Number(value); return next; });
  const setNotificationChannel = (channel, enabled) => setRules(current => ({ ...current, notificationChannels: { ...(current.notificationChannels || {}), [channel]: enabled } }));
  const save = async event => { event.preventDefault(); setSaving(true); try { const sourceUrls = sources.split(',').map(item => item.trim()).filter(Boolean); await axios.post(`${API}/rules`, { version, effectiveFrom, reviewer, sourceUrls, rules: { ...rules, version, effectiveFrom, sourceUrls, reminderDays: String(rules.reminderDays).split(',').map(Number).filter(value => value >= 0) } }); await onSaved(); } catch (error) { onError(error.response?.data?.detail || 'Could not save this rules version.'); } finally { setSaving(false); } };
  if (!rules) return <div className="flex items-center gap-2 py-10 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" />Loading rule settings…</div>;
  return <div className="space-y-5"><div><h2 className="text-lg font-bold text-slate-900">Rules and settings</h2><p className="text-sm text-slate-500">Create approved, versioned rule sets with source, effective date, reviewer and approval trail.</p></div><div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><strong>Active rules: {data?.active?.version || rules.version}</strong> · The CRM records which version produced every calculation. Rule edits create a new version; they do not rewrite old SkillSelect submissions or invitation snapshots.</div>
    <form onSubmit={save} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-bold text-slate-900">New rules version</h3><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><label><span className={labelClass}>Version *</span><input required value={version} onChange={event => setVersion(event.target.value)} className={fieldClass} /></label><label><span className={labelClass}>Effective from *</span><input required type="date" value={effectiveFrom} onChange={event => setEffectiveFrom(event.target.value)} className={fieldClass} /></label><label><span className={labelClass}>Reviewer</span><input value={reviewer} onChange={event => setReviewer(event.target.value)} className={fieldClass} /></label><label><span className={labelClass}>Minimum points threshold</span><input type="number" min="1" value={rules.minimumPoints} onChange={event => setNested('', 'minimumPoints', event.target.value)} className={fieldClass} /></label><label><span className={labelClass}>EOI active days</span><input type="number" min="1" value={rules.eoiActiveDays} onChange={event => setNested('', 'eoiActiveDays', event.target.value)} className={fieldClass} /></label><label><span className={labelClass}>Invitation deadline default (days)</span><input type="number" min="1" value={rules.invitationDeadlineDays} onChange={event => setNested('', 'invitationDeadlineDays', event.target.value)} className={fieldClass} /></label><label className="sm:col-span-2"><span className={labelClass}>Reminder intervals (days, comma separated)</span><input value={Array.isArray(rules.reminderDays) ? rules.reminderDays.join(', ') : rules.reminderDays} onChange={event => setRules(current => ({ ...current, reminderDays: event.target.value }))} className={fieldClass} /></label><label className="sm:col-span-2 lg:col-span-4"><span className={labelClass}>Source URLs *</span><input required value={sources} onChange={event => setSources(event.target.value)} className={fieldClass} /></label></div>
      <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4"><h4 className="text-sm font-bold text-slate-800">Notification channels</h4><div className="mt-3 flex flex-wrap gap-5"><label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={Boolean(rules.notificationChannels?.email)} onChange={event => setNotificationChannel('email', event.target.checked)} />Email assigned staff for new alerts</label><label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={Boolean(rules.notificationChannels?.sms)} onChange={event => setNotificationChannel('sms', event.target.checked)} />SMS assigned staff for new alerts</label></div><p className="mt-2 text-xs text-slate-500">Email needs the existing Resend/Brevo server settings. SMS needs Twilio credentials and a staff phone number in international format.</p></div>
      <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3"><RuleGroup title="Age points" values={rules.agePoints} onChange={(key, value) => setNested('agePoints', key, value)} /><RuleGroup title="English points" values={rules.englishPoints} onChange={(key, value) => setNested('englishPoints', key, value)} /><RuleGroup title="Qualification points" values={rules.educationPoints} onChange={(key, value) => setNested('educationPoints', key, value)} /><RuleGroup title="Additional points" values={rules.additionalPoints} onChange={(key, value) => setNested('additionalPoints', key, value)} /><RuleGroup title="Partner points" values={rules.partnerPoints} onChange={(key, value) => setNested('partnerPoints', key, value)} /><RuleGroup title="Nomination points" values={rules.nominationPoints} onChange={(key, value) => setNested('nominationPoints', key, value)} /><div className="rounded-xl border border-slate-200 p-4"><h4 className="text-sm font-bold text-slate-800">Employment point bands</h4>{['overseas', 'australian'].map(group => <div key={group} className="mt-3"><p className="text-xs font-semibold capitalize text-slate-600">{group}</p><div className="mt-2 grid grid-cols-4 gap-2">{Object.entries(rules.employmentPoints?.[group] || {}).map(([key, value]) => <label key={key}><span className="text-[10px] text-slate-500">{key} yrs</span><input type="number" min="0" value={value} onChange={event => setNested('employmentPoints', group, event.target.value, key)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs" /></label>)}</div></div>)}<label className="mt-3 block"><span className="text-xs text-slate-500">Combined cap</span><input type="number" min="0" value={rules.employmentPoints?.combinedCap ?? 20} onChange={event => setNested('employmentPoints', 'combinedCap', event.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs" /></label></div></div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4"><p className="text-xs text-slate-500">Saving approves this version under your staff account ({user?.name || user?.role}).</p><button type="submit" disabled={saving || !['CEO', 'DIRECTOR'].includes(user?.role)} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? <Loader2 size={15} className="animate-spin" /> : <BadgeCheck size={16} />}{saving ? 'Saving…' : 'Approve new version'}</button></div></form>
    {!!data?.history?.length && <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-bold text-slate-900">Rule version history</h3><div className="mt-3 space-y-2">{data.history.map(item => <div key={item._id} className="flex flex-wrap justify-between gap-2 border-t border-slate-100 py-2 text-sm"><span className="font-semibold text-slate-800">{item.version} · effective {dateLabel(item.effectiveFrom)}</span><span className="text-slate-500">Approved by {item.approvedByName || item.reviewer || 'Staff'} · {dateLabel(item.approvedAt || item.createdAt)}</span></div>)}</div></div>}</div>;
}

function RuleGroup({ title, values, onChange }) {
  return <div className="rounded-xl border border-slate-200 p-4"><h4 className="text-sm font-bold text-slate-800">{title}</h4><div className="mt-3 grid grid-cols-2 gap-3">{Object.entries(values || {}).map(([key, value]) => <label key={key}><span className="text-xs capitalize text-slate-500">{key.replace(/([A-Z])/g, ' $1').replace(/-/g, ' ')}</span><input type="number" min="0" value={value} onChange={event => onChange(key, event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm" /></label>)}</div></div>;
}

function nextVersion(value = '1.0.0') { const parts = value.split('.').map(Number); return `${parts[0] || 1}.${parts[1] || 0}.${(parts[2] || 0) + 1}`; }
