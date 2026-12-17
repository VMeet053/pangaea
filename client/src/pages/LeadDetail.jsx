import React, { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import { getServiceLeadClientInfo } from '../lib/leadClientInfo';
import {
  Mail, Phone, Briefcase, FileText, Activity, MapPin,
  Edit2, Check, X, Search, Plus, Calendar, User, Users,
  Info, HelpCircle, DollarSign, Calculator, Lock, Trash2,
  ArrowLeft, ArrowUpRight, Share2, UploadCloud, FileDown,
  Download, Award, GraduationCap, Folder, MessageSquare, Clock, Eye,
  Bold, Italic, Underline, Strikethrough, List, ListOrdered, Link2,
  AlignLeft, AlignCenter, AlignRight, Undo2, Redo2, RemoveFormatting
} from 'lucide-react';
import FollowUpModal from '../components/FollowUpModal';
import ManualAgreementSignatureModal from '../components/ManualAgreementSignatureModal';
import AustraliaCalculators from '../components/AustraliaCalculators';
import { countries as defaultCountries } from '../lib/countries';
import { SKILLS_ASSESSMENT_BODIES, TRA_SECURITY_QUESTIONS, getAssessmentServiceType, isTraAssessmentBody } from '../lib/traOptions';
import { ADMISSION_COURSE_LEVELS, getAdmissionSubCourses, requiresAdmissionSubCourse } from '../lib/admissionCourses';

const format = (date, formatStr) => {
  if (!date) return '';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = String(d.getDate()).padStart(2, '0');
  const month = months[d.getMonth()];
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day}-${month}-${year} ${hours}:${minutes}`;
};

const noteFontFamilies = ['Arial', 'Calibri', 'Georgia', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Courier New'];
const noteAllowedTags = new Set(['a', 'b', 'blockquote', 'br', 'div', 'em', 'font', 'h1', 'h2', 'h3', 'i', 'li', 'ol', 'p', 'pre', 'span', 'strike', 'strong', 'u', 'ul']);
const noteAllowedStyles = ['font-family', 'font-size', 'font-style', 'font-weight', 'text-align', 'text-decoration', 'color', 'background-color'];
const VISITOR_VISA_CHECKLIST = [
  { category: 'Visa Applicant Documents', items: [
    'Passport - all pages (HD colour scan)',
    'Passport-size photo - taken within the last 6 months',
    'National identity - Aadhaar Card',
    'Cover letter - purpose or reason for visit',
    'Contact number - all applicants and sponsors',
    'Email address - all applicants and sponsors',
    'Health insurance - recommended after visa grant; Visitor cover',
  ] },
  { category: 'Economic Circumstances - Employed', items: [
    'Payslips - 80,000-90,000 Rupees per month',
    'Bank statement - transaction history showing salary payment',
    'Income Tax Return (ITR) - at least the last 2 years',
    'Provident Fund (PF) statements',
    'Reference letter - including start date and role',
    'Leave letter - covering the dates of visit',
  ] },
  { category: 'Economic Circumstances - Self Employed', items: [
    'Self declaration - on 100 Rupee stamp paper',
    'CA letter or accountant letter - stating annual income',
  ] },
  { category: 'Economic Circumstances - Business Owner', items: [
    'GST registration',
    'Income tax return',
    'Balance sheet and profit and loss statement',
    'Lease agreement for business premises',
    'Electricity bill',
    'Photos of the business',
  ] },
  { category: 'Education Documents', items: [
    'Reference letter from school or college',
    'Leave approval',
    'Fee slips',
    'Evidence of enrolment',
  ] },
  { category: 'Financial Assets (Movable or Immovable)', items: [
    'Fixed deposit',
    'Provident Fund (PF / PPF)',
    'Property papers - land or house',
    'Investments',
    'Jewellery',
    'Savings',
    'Vehicles',
  ] },
  { category: 'Family Ties', items: [
    'Passport or national ID of a family member staying in the home country (not travelling)',
  ] },
  { category: 'Reason to Visit', items: [
    'Occasion details',
    'Bookings - flights, accommodation, tours, etc.',
    'Invitation card, if applicable',
  ] },
  { category: 'Family or Friends in Australia - Sponsor Documents', items: [
    'Letter of invitation from an Australian resident or citizen',
    'Evidence of sponsor funds - bank statements, payslips, taxation records',
    'Lease agreement, utility bill, or other address proof',
    'Sponsor employment reference letter',
    'Passport and Visa Grant Letter for a sponsor who holds a visa (not a citizen)',
    'Form 1149 for a family-sponsored visa',
  ] },
];

const getNotePlainText = html => {
  if (typeof document === 'undefined') return String(html || '').replace(/<[^>]*>/g, '').trim();
  const container = document.createElement('div');
  container.innerHTML = String(html || '');
  return (container.textContent || '').replace(/\u00a0/g, ' ').trim();
};

const sanitizeNoteHtml = html => {
  const parsed = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const sanitizeNode = node => {
    if (node.nodeType !== 1) {
      if (node.nodeType !== 3) node.remove();
      return;
    }
    const tag = node.tagName.toLowerCase();
    if (!noteAllowedTags.has(tag)) {
      if (['script', 'style', 'iframe', 'object', 'svg', 'math'].includes(tag)) {
        node.remove();
        return;
      }
      const parent = node.parentNode;
      const children = Array.from(node.childNodes);
      children.forEach(child => parent.insertBefore(child, node));
      node.remove();
      children.forEach(sanitizeNode);
      return;
    }

    const originalStyle = node.getAttribute('style') || '';
    const originalHref = node.getAttribute('href');
    const originalFace = node.getAttribute('face');
    const originalSize = node.getAttribute('size');
    const styleProbe = document.createElement('span');
    styleProbe.setAttribute('style', originalStyle);
    const safeStyles = [];
    noteAllowedStyles.forEach(property => {
      const value = styleProbe.style.getPropertyValue(property).trim();
      if (!value || /url\s*\(|expression|[<>]/i.test(value)) return;
      let safe = false;
      if (property === 'font-family') {
        safe = noteFontFamilies.some(family => value.replace(/["']/g, '').toLowerCase() === family.toLowerCase());
      } else if (property === 'font-size') {
        const match = value.match(/^(\d+(?:\.\d+)?)(px|pt)$/i);
        safe = Boolean((match && Number(match[1]) >= 6 && Number(match[1]) <= 48) || /^(xx-small|x-small|small|medium|large|x-large|xx-large)$/i.test(value));
      } else if (property === 'font-weight') {
        safe = /^(normal|bold|[1-9]00)$/i.test(value);
      } else if (property === 'font-style') {
        safe = /^(normal|italic|oblique)$/i.test(value);
      } else if (property === 'text-align') {
        safe = /^(left|center|right|justify)$/i.test(value);
      } else if (property === 'text-decoration') {
        safe = /^(none|underline|line-through|overline)(\s+(none|underline|line-through|overline))*$/i.test(value);
      } else {
        safe = /^(#[\da-f]{3,8}|rgba?\([\d.,%\s]+\)|[a-z]{1,20})$/i.test(value);
      }
      if (safe) safeStyles.push([property, value]);
    });

    Array.from(node.attributes).forEach(attribute => node.removeAttribute(attribute.name));
    safeStyles.forEach(([property, value]) => node.style.setProperty(property, value));
    if (tag === 'font') {
      if (originalFace && noteFontFamilies.some(family => originalFace.toLowerCase() === family.toLowerCase())) node.setAttribute('face', originalFace);
      if (originalSize && /^[1-7]$/.test(originalSize)) node.setAttribute('size', originalSize);
    }
    if (tag === 'a' && originalHref) {
      try {
        const url = new URL(originalHref, window.location.origin);
        if (['https:', 'http:', 'mailto:'].includes(url.protocol)) {
          node.setAttribute('href', url.href);
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        }
      } catch { /* Discard invalid links. */ }
    }
    Array.from(node.childNodes).forEach(sanitizeNode);
  };
  Array.from(parsed.body.childNodes).forEach(sanitizeNode);
  return parsed.body.innerHTML;
};

const documentCategories = [
  'Identity',
  'Academic',
  'English Test',
  'Financial',
  'Application',
  'Visa',
  'Client Agreement',
  'Payment Agreement',
  'Other'
];

const leadDocumentCategory = category => ({
  'Passport or identity document': 'Identity',
  'Supporting document': 'Other',
}[category] || category);

const downloadSignedDocument = (documentId, downloadedIds) => {
  if (!documentId || downloadedIds.current.has(documentId)) return;
  downloadedIds.current.add(documentId);
  const link = document.createElement('a');
  link.href = `/api/documents/download/${encodeURIComponent(documentId)}`;
  link.download = '';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
};

const clientAddressCountry = lead => {
  const addresses = Array.isArray(lead?.addresses) ? lead.addresses : [];
  const address = addresses.find(item => item?.isDefault)
    || addresses.find(item => item?.isPreferred)
    || addresses[0];
  return String(address?.country || lead?.addressCountry || lead?.country || '').trim();
};

const requiresManualAgreementSignatures = lead => {
  const country = clientAddressCountry(lead).toLowerCase().replace(/[^a-z]/g, '');
  return Boolean(country && !['india', 'ind', 'in', 'republicofindia'].includes(country));
};

const serviceLabels = {
  CANADA: 'Canada Student Visa',
  USA: 'USA Student Visa',
  UK: 'UK Student Visa',
  EUROPE: 'Europe Work Permit',
  AUSTRALIA: 'Australia Student Visa',
  OTHER: 'Other Visa Service'
};

const TRA_STAGES = [
  { code: 'PSA', title: 'PSA', description: 'Provisional Skills Assessment', factors: ['Application Submitted', 'Outcome Received'] },
  { code: 'JRE', title: 'JRE', description: 'Job Ready Employment', factors: ['Employment Secured', 'Employment Verification', 'Outcome Received'] },
  { code: 'JRWA', title: 'JRWA', description: 'Workplace Assessment', factors: ['Invitation / Eligibility Received', 'Application Submitted', 'Assessment Conducted', 'Outcome Received'] },
  { code: 'JRFA', title: 'JRFA', description: 'Final Assessment', factors: ['Application Submitted', 'Outcome Received'] },
];
const TRA_STATUSES = ['Pending', 'In Progress', 'Completed', 'Not Applicable'];
const ENGLISH_EXAMS = ['PTE Academic', 'IELTS Academic', 'IELTS General Training', 'TOEFL iBT', 'LANGUAGECERT Academic'];
const emptyTraProgress = () => ({
  schemaVersion: 2,
  currentStage: 'PSA',
  stages: Object.fromEntries(TRA_STAGES.map(stage => [stage.code, Object.fromEntries(stage.factors.map((_, index) => [String(index), { status: 'Pending', date: '', notes: '' }]))])),
});
const isTraService = service => isTraAssessmentBody(
  service?.skillsAssessmentBody || service?.assessmentBody || service?.mainAssessment
);
const isAssessmentServiceType = value => {
  const normalized = String(value || '').trim().toLowerCase().replace(/[^a-z]/g, '');
  return normalized.startsWith('tra') || normalized.includes('skillassessment');
};
const isTraLead = lead => isTraService(lead)
  || (Array.isArray(lead?.services) ? lead.services : []).some(service => typeof service === 'object' && isTraService(service));

const getRelatedServiceOptions = relatedLeads => (Array.isArray(relatedLeads) ? relatedLeads : [])
  .filter(relatedLead => relatedLead && typeof relatedLead === 'object')
  .flatMap(relatedLead => {
  const serviceRows = (Array.isArray(relatedLead.services) ? relatedLead.services : [])
    .filter(service => service && (typeof service === 'object' || typeof service === 'string'));
  const leadId = relatedLead.id || relatedLead._id;
  const mapService = (service, serviceIndex) => {
    const serviceRow = typeof service === 'string' ? { serviceType: service } : service;
    const isPrimaryService = serviceIndex === 0;
    const rowServiceType = serviceRow.serviceType || serviceRow.preferredVisa || '';
    const mayInheritAssessmentBody = isPrimaryService && (!rowServiceType || isAssessmentServiceType(rowServiceType));
    return {
      ...relatedLead,
      ...serviceRow,
      id: leadId,
      serviceType: rowServiceType || (isPrimaryService ? relatedLead.serviceType || relatedLead.preferredVisa : '') || '',
      preferredVisa: serviceRow.preferredVisa || (isPrimaryService ? relatedLead.preferredVisa : '') || '',
      productLine: serviceRow.productLine || (isPrimaryService ? relatedLead.productLine : '') || '',
      skillsAssessmentBody: serviceRow.skillsAssessmentBody || serviceRow.assessmentBody || serviceRow.mainAssessment
        || (mayInheritAssessmentBody ? relatedLead.skillsAssessmentBody || relatedLead.assessmentBody || relatedLead.mainAssessment : '') || '',
      admissionCourse: serviceRow.admissionCourse || serviceRow.courseName || (isPrimaryService ? relatedLead.admissionCourse || relatedLead.courseName : '') || '',
      admissionSubCourse: serviceRow.admissionSubCourse || (isPrimaryService ? relatedLead.admissionSubCourse : '') || '',
      englishExam: serviceRow.englishExam || (isPrimaryService ? relatedLead.englishExam : '') || '',
      englishExamCountry: serviceRow.englishExamCountry || (isPrimaryService ? relatedLead.englishExamCountry : '') || '',
      admissionCountry: serviceRow.admissionCountry || (isPrimaryService ? relatedLead.admissionCountry : '') || '',
      workPermitType: serviceRow.workPermitType || (isPrimaryService ? relatedLead.workPermitType : '') || '',
      serviceIndex,
      optionKey: `${leadId}:${serviceIndex}`,
    };
  };

  if (!serviceRows.length) return [mapService(relatedLead, 0)];

  const serviceOptions = serviceRows.map(mapService);
  const hasLeadService = [
    relatedLead.serviceType,
    relatedLead.preferredVisa,
    relatedLead.skillsAssessmentBody,
    relatedLead.assessmentBody,
    relatedLead.mainAssessment,
    relatedLead.admissionCourse,
    relatedLead.admissionSubCourse,
    relatedLead.courseName,
    relatedLead.englishExam,
    relatedLead.customServiceName,
  ].some(value => String(value || '').trim());
  if (!hasLeadService) return serviceOptions;

  const primaryService = {
    ...relatedLead,
    id: leadId,
    serviceIndex: -1,
    optionKey: `${leadId}:primary`,
  };
  const primaryLabel = formatRelatedLeadOption(primaryService).trim().toLowerCase();
  const primaryAlreadyListed = serviceOptions.some(option => formatRelatedLeadOption(option).trim().toLowerCase() === primaryLabel);
  return primaryAlreadyListed ? serviceOptions : [primaryService, ...serviceOptions];
});

const formatRelatedLeadOption = relatedLead => {
  const serviceType = String(relatedLead.serviceType || relatedLead.preferredVisa || '').trim();
  const normalizedServiceType = ({ STUDENT: 'Student Visa', VISITOR: 'Visitor Visa', PR: 'PR Visa' })[serviceType.toUpperCase()] || serviceType;
  const traService = isRelatedServiceTra({ ...relatedLead, serviceType });
  const country = String(relatedLead.productLine || '').toUpperCase();
  const countryName = ({ CANADA: 'Canada', USA: 'USA', UK: 'UK', EUROPE: 'Europe', AUSTRALIA: 'Australia' })[country]
    || String(relatedLead.productLine || '').toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
  const isSkillsAssessment = normalizedServiceType.toLowerCase().includes('skill assessment');
  const label = traService ? 'TRA' : isSkillsAssessment ? 'Skills assessment' : normalizedServiceType === 'Other' ? relatedLead.customServiceName || 'Other' : normalizedServiceType || 'Service';
  const details = [];

  if (traService || isSkillsAssessment) {
    if (countryName) details.push(countryName);
  } else if (normalizedServiceType === 'Admission') {
    if (relatedLead.admissionSubCourse) details.push(relatedLead.admissionSubCourse);
    if (relatedLead.admissionCountry) details.push(relatedLead.admissionCountry);
  } else if (normalizedServiceType === 'English Exams') {
    if (relatedLead.englishExam) details.push(relatedLead.englishExam);
    if (relatedLead.englishExamCountry) details.push(relatedLead.englishExamCountry);
  } else if (normalizedServiceType !== 'Other' && countryName) {
    details.push(countryName);
  }
  if (normalizedServiceType === 'Work Permit' && relatedLead.workPermitType) details.push(relatedLead.workPermitType);
  return [label, ...details, relatedLead.fullName, relatedLead.leadCode].filter(Boolean).join(' · ');
};

const isStudentVisaService = option => {
  const serviceType = String(option?.serviceType || option?.preferredVisa || '').trim().toLowerCase();
  const label = formatRelatedLeadOption(option).trim().toLowerCase();
  return serviceType === 'student'
    || serviceType.includes('student visa')
    || serviceType.includes('study visa')
    || label.startsWith('student visa')
    || label.startsWith('study visa');
};

const formatCompactRelatedLeadOption = relatedLead => {
  const fullLabel = formatRelatedLeadOption(relatedLead);
  const leadCode = String(relatedLead.leadCode || '').trim();
  if (!leadCode) return fullLabel;
  const segments = fullLabel.split(' · ');
  const clientName = String(relatedLead.fullName || '').trim();
  const withoutClientName = clientName ? segments.filter((segment, index) => !(index === segments.length - 2 && segment === clientName)) : segments;
  return withoutClientName.join(' · ');
};

const isRelatedServiceTra = option => {
  const serviceType = String(option?.serviceType || option?.preferredVisa || '').trim();
  const body = option?.skillsAssessmentBody || option?.assessmentBody || option?.mainAssessment;
  if (!serviceType) return isTraAssessmentBody(body);
  const normalizedType = serviceType.toLowerCase().replace(/[^a-z]/g, '');
  if (normalizedType.startsWith('tra')) return true;
  return normalizedType.includes('skillassessment') && isTraAssessmentBody(body);
};

export default function LeadDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const requestedModule = searchParams.get('module')?.toLowerCase()
    || (location.pathname.startsWith('/skill-assessment/') ? 'skill_assessment' : '');
  const isTraModuleRoute = location.pathname.startsWith('/tra/');
  const editModule = isTraModuleRoute
    ? 'tra'
    : ['skill_assessment', 'admissions'].includes(requestedModule) ? requestedModule : 'leads';
  const { user, isCEO, hasPermission } = useAuth();
  const canEditLeads = hasPermission(editModule, 'edit');
  const hasIndividualAccess = Boolean(user?.accessRoleId);
  const canCreateInvoices = isCEO || (hasIndividualAccess && hasPermission('finance', 'entry'));
  const canEditInvoices = isCEO || (hasIndividualAccess && hasPermission('finance', 'edit'));
  const canRecordPayments = isCEO || (hasIndividualAccess && hasPermission('finance', 'payment'));
  const canDeleteInvoices = isCEO || Boolean(user?.accessRoleId && hasPermission('finance', 'delete'));
  const canDeleteDocuments = isCEO || Boolean(user?.accessRoleId && (hasPermission('documents', 'delete') || hasPermission(editModule, 'delete')));
  const editModuleQuery = editModule === 'leads' ? '' : `?module=${editModule}`;


  const [lead, setLead] = useState(null);
  const currentUserId = user?._id || user?.id;
  const isAssignedLeadOwner = Boolean(lead?.ownerId && currentUserId && String(lead.ownerId) === String(currentUserId));
  const canEditClientInfo = canEditLeads || isCEO || isAssignedLeadOwner;
  const leadDataRequestRef = useRef(0);
  const hasTraService = isTraLead(lead);
  const relatedLeadRows = lead?.relatedLeads?.length
    ? lead.relatedLeads.map(row => row.id === id
      ? { ...row, ...lead, id: row.id, services: Array.isArray(lead.services) ? lead.services : row.services }
      : row)
    : lead ? [{ ...lead, id: lead._id || id }] : [];
  const relatedServiceOptions = getRelatedServiceOptions(relatedLeadRows);
  const requestedServiceIndex = Number.parseInt(searchParams.get('serviceIndex') || '', 10);
  const legacyTraWorkspace = isTraModuleRoute;
  const selectedRelatedService = (Number.isInteger(requestedServiceIndex)
    ? relatedServiceOptions.find(option => option.id === id && option.serviceIndex === requestedServiceIndex)
    : null)
    || (legacyTraWorkspace ? relatedServiceOptions.find(option => option.id === id && isRelatedServiceTra(option)) : null)
    || relatedServiceOptions.find(option => option.id === id && isStudentVisaService(option))
    || relatedServiceOptions.find(option => option.id === id && option.serviceIndex === -1)
    || relatedServiceOptions.find(option => option.id === id && option.serviceIndex === 0)
    || relatedServiceOptions.find(option => option.id === id);
  const activeServiceIndex = selectedRelatedService?.serviceIndex
    ?? (Number.isInteger(requestedServiceIndex) ? requestedServiceIndex : 0);
  const activeServiceData = selectedRelatedService?.id === id
    ? (activeServiceIndex >= 0 ? lead?.services?.[activeServiceIndex] || selectedRelatedService : lead || selectedRelatedService)
    : selectedRelatedService || lead;
  const activeServiceField = key => activeServiceData?.[key] ?? (activeServiceIndex <= 0 ? lead?.[key] : undefined);
  const hasServiceRows = Array.isArray(lead?.services) && lead.services.length > 0;
  const activeClientInfo = getServiceLeadClientInfo(lead, hasServiceRows ? activeServiceIndex : -1);
  const activeClientField = key => activeClientInfo?.[key];
  const manualAgreementFlow = requiresManualAgreementSignatures(activeClientInfo);
  const clientInfoEditParams = new URLSearchParams();
  if (editModule !== 'leads') clientInfoEditParams.set('module', editModule);
  if (activeServiceIndex >= 0 && hasServiceRows) clientInfoEditParams.set('serviceIndex', String(activeServiceIndex));
  const clientInfoEditQuery = clientInfoEditParams.size ? `?${clientInfoEditParams.toString()}` : '';
  const showTraWorkspace = legacyTraWorkspace && (selectedRelatedService
    ? isRelatedServiceTra(selectedRelatedService)
    : hasTraService);
  const [traSavedProgress, setTraSavedProgress] = useState(null);
  const [traDraftProgressState, setTraDraftProgressState] = useState(emptyTraProgress);
  const [cases, setCases] = useState([]);
  const [activities, setActivities] = useState([]);
  const [documents, setDocuments] = useState([]);
  const downloadedSignedDocuments = useRef(new Set());
  const signedPdfPreviewUrl = useRef('');
  const signedPdfPreviewRequest = useRef(0);
  const [signedPdfPreview, setSignedPdfPreview] = useState(null);
  const digioSyncInFlight = useRef(new Set());
  const [agreementSyncErrors, setAgreementSyncErrors] = useState({});
  const [signingKind, setSigningKind] = useState('');
  const [manualSigningKind, setManualSigningKind] = useState('');
  const [sendingAgreementKind, setSendingAgreementKind] = useState('');
  const [agreementEmailFeedback, setAgreementEmailFeedback] = useState({});
  const [syncingAgreementKind, setSyncingAgreementKind] = useState('');
  const [preparingAgreements, setPreparingAgreements] = useState(false);
  const [agreementPayment, setAgreementPayment] = useState({
    tokenAmount: '', tokenDueDate: '', visaGrantAmount: '', visaGrantDueDate: '',
    paymentCurrency: '', remainingAmount: '', remainingDueDate: '',
  });
  const [notes, setNotes] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [usersLoadError, setUsersLoadError] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const closeSignedPdfPreview = () => {
    signedPdfPreviewRequest.current += 1;
    if (signedPdfPreviewUrl.current) URL.revokeObjectURL(signedPdfPreviewUrl.current);
    signedPdfPreviewUrl.current = '';
    setSignedPdfPreview(null);
  };

  const previewSignedDocument = async (documentId, documentName = 'signed-agreement.pdf') => {
    if (!documentId) return;
    const requestId = ++signedPdfPreviewRequest.current;
    if (signedPdfPreviewUrl.current) URL.revokeObjectURL(signedPdfPreviewUrl.current);
    signedPdfPreviewUrl.current = '';
    setSignedPdfPreview({ name: documentName, url: '', loading: true, error: '' });
    try {
      const response = await axios.get(`/api/documents/download/${encodeURIComponent(documentId)}`, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      if (requestId !== signedPdfPreviewRequest.current) {
        URL.revokeObjectURL(url);
        return;
      }
      signedPdfPreviewUrl.current = url;
      setSignedPdfPreview({ name: documentName, url, loading: false, error: '' });
    } catch (error) {
      if (requestId !== signedPdfPreviewRequest.current) return;
      const detail = error.response?.data?.detail || error.message || 'Could not open the signed PDF.';
      setSignedPdfPreview({ name: documentName, url: '', loading: false, error: typeof detail === 'string' ? detail : 'Could not open the signed PDF.' });
    }
  };

  useEffect(() => () => {
    signedPdfPreviewRequest.current += 1;
    if (signedPdfPreviewUrl.current) URL.revokeObjectURL(signedPdfPreviewUrl.current);
  }, []);

  // Navigation tabs
  const [activeTab, setActiveTab] = useState('client-info');
  const [selectedTraStageCode, setSelectedTraStageCode] = useState('PSA');
  const [traQuick, setTraQuick] = useState({ stage: 'PSA', factor: '0', status: 'Pending', date: '' });
  const [traSaving, setTraSaving] = useState('');
  const [traNotice, setTraNotice] = useState('');
  const [traDocumentUploading, setTraDocumentUploading] = useState('');
  const [traNoteDraft, setTraNoteDraft] = useState('');
  const [traNoteSaving, setTraNoteSaving] = useState(false);

  // Inline editing state
  const [editingField, setEditingField] = useState(null); // name of field being edited
  const [tempValue, setTempValue] = useState('');

  // Secondary Applicant editing block
  const [editingSecondary, setEditingSecondary] = useState(false);
  const [secondaryApplicants, setSecondaryApplicants] = useState([]);
  const [editingSecondaryApplicants, setEditingSecondaryApplicants] = useState([]);
  const [countriesList, setCountriesList] = useState(defaultCountries);

  // Notes Search and Add Modals
  const [notesSearchQuery, setNotesSearchQuery] = useState('');
  const [showAddNoteModal, setShowAddNoteModal] = useState(false);
  const [followUpModalOpen, setFollowUpModalOpen] = useState(false);

  // Add Note Form states
  const [noteBody, setNoteBody] = useState('');
  const noteEditorRef = useRef(null);
  const noteEditorSelectionRef = useRef(null);
  const [sendToClient, setSendToClient] = useState(false);
  const [sendToAssigned, setSendToAssigned] = useState(false);
  const [sendToStaff, setSendToStaff] = useState(false);
  const [sendToOthers, setSendToOthers] = useState(false);
  const [othersEmails, setOthersEmails] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [reminderType, setReminderType] = useState('DOCUMENT_REMINDER');
  const [reminderRecipient, setReminderRecipient] = useState('');
  const [reminderItems, setReminderItems] = useState({ DOCUMENT_REMINDER: [], DOCUMENT_CHECKLIST: [], FEE_REMINDER: [] });
  const [checklistSelection, setChecklistSelection] = useState([]);
  const [checklistSearch, setChecklistSearch] = useState('');
  const [reminderDraft, setReminderDraft] = useState('');
  const [feeReminderDetails, setFeeReminderDetails] = useState({});
  useEffect(() => {
    setReminderItems({ DOCUMENT_REMINDER: [], DOCUMENT_CHECKLIST: [], FEE_REMINDER: [] });
    setChecklistSelection([]);
    setChecklistSearch('');
    setReminderDraft('');
    setFeeReminderDetails({});
    setReminderRecipient('');
  }, [id, activeServiceIndex]);
  const addReminderItem = (value) => {
    const item = value.trim();
    if (!item) return;
    setReminderItems(previous => ({ ...previous, [reminderType]: [...new Set([...previous[reminderType], item])].slice(0, 50) }));
    setReminderDraft('');
  };
  const addReminderItems = (items) => {
    if (!items.length) return;
    setReminderItems(previous => ({ ...previous, [reminderType]: [...new Set([...previous[reminderType], ...items])].slice(0, 50) }));
    setChecklistSelection([]);
  };
  const [isSendingReminder, setIsSendingReminder] = useState(false);

  // Calculator Modals State
  const [activeCalculator, setActiveCalculator] = useState(null); // 'points' | 'funds' | 'visa' | null
  const [calculatorCountry, setCalculatorCountry] = useState('AUSTRALIA');

  // Interactive points calculator inputs
  const [crsAge, setCrsAge] = useState('21-29');
  const [crsEducation, setCrsEducation] = useState('Bachelors');
  const [crsLanguage, setCrsLanguage] = useState('CLB9');
  const [crsExperience, setCrsExperience] = useState('3years');
  const [calculatedPoints, setCalculatedPoints] = useState(436);

  // Interactive fund summary inputs
  const [fundTuition, setFundTuition] = useState(15000);
  const [fundLiving, setFundLiving] = useState(10000);
  const [fundTravel, setFundTravel] = useState(2000);
  const [calculatedFunds, setCalculatedFunds] = useState(27000);

  // Interactive visa fee inputs
  const [visaCategory, setVisaCategory] = useState('Student');
  const [visaApplicantsCount, setVisaApplicantsCount] = useState(1);
  const [calculatedVisaFee, setCalculatedVisaFee] = useState(235); // government + biometrics

  const fileInputRef = useRef(null);

  // Invoices & ledger state
  const [invoices, setInvoices] = useState([]);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [activeInvoiceForPayment, setActiveInvoiceForPayment] = useState(null);
  const [openDropdownId, setOpenDropdownId] = useState(null);
  const [invoiceMenuPosition, setInvoiceMenuPosition] = useState({ top: 0, left: 0 });

  // Create Case Form States
  const [isCreateCaseModalOpen, setIsCreateCaseModalOpen] = useState(false);
  const [createCaseLoading, setCreateCaseLoading] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [caseVisaType, setCaseVisaType] = useState('Student');
  const [caseTargetCountry, setCaseTargetCountry] = useState('Canada');
  const [caseProductLine, setCaseProductLine] = useState('CANADA');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');

  // Add Services Drawer/Modal states
  const [showAddServiceDrawer, setShowAddServiceDrawer] = useState(false);
  const [serviceType, setServiceType] = useState('');
  const [selectedEnglishExam, setSelectedEnglishExam] = useState('');
  const [englishExamCountry, setEnglishExamCountry] = useState('');
  const [selectedAdmissionCourse, setSelectedAdmissionCourse] = useState('');
  const [selectedAdmissionSubCourse, setSelectedAdmissionSubCourse] = useState('');
  const [admissionCountry, setAdmissionCountry] = useState('');
  const [skillsAssessmentBody, setSkillsAssessmentBody] = useState('');
  const [workPermitType, setWorkPermitType] = useState('');
  const [serviceTraId, setServiceTraId] = useState('');
  const [serviceTraPassword, setServiceTraPassword] = useState('');
  const [serviceTraSecurityQA, setServiceTraSecurityQA] = useState([{ question: '', answer: '', custom: false }]);
  const [selectedService, setSelectedService] = useState('');
  const [serviceSearch, setServiceSearch] = useState('');
  const [assigneeUser, setAssigneeUser] = useState('');
  const [followupType, setFollowupType] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const [sendSms, setSendSms] = useState(false);
  const [drawerComments, setDrawerComments] = useState('');

  // Duplicate Service warning modal states
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [duplicateLeads, setDuplicateLeads] = useState([]);

  // New Invoice Form State
  const [invoiceDueDate, setInvoiceDueDate] = useState('');
  const [invoiceCurrency, setInvoiceCurrency] = useState('INR');
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [invoiceLines, setInvoiceLines] = useState([
    { description: '', quantity: 1, unitExGst: 0, gstRatePct: 18 }
  ]);

  // New Payment Form State
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [paymentReference, setPaymentReference] = useState('');
  const [isSavingInvoice, setIsSavingInvoice] = useState(false);
  const [isSavingPayment, setIsSavingPayment] = useState(false);

  const handleAddInvoiceLine = () => {
    setInvoiceLines(prev => [...prev, { description: '', quantity: 1, unitExGst: 0, gstRatePct: 18 }]);
  };

  const handleRemoveInvoiceLine = (index) => {
    if (invoiceLines.length === 1) return;
    setInvoiceLines(prev => prev.filter((_, i) => i !== index));
  };

  const handleLineChange = (index, field, value) => {
    setInvoiceLines(prev => prev.map((line, i) => {
      if (i === index) {
        return {
          ...line,
          [field]: field === 'description' ? value : Number(value)
        };
      }
      return line;
    }));
  };

  const calculateInvoiceTotals = () => {
    let subtotal = 0;
    let gstTotal = 0;
    invoiceLines.forEach(line => {
      const net = (line.quantity || 0) * (line.unitExGst || 0);
      const gst = net * ((line.gstRatePct || 0) / 100);
      subtotal += net;
      gstTotal += gst;
    });
    return {
      subtotal,
      gstTotal,
      grandTotal: subtotal + gstTotal
    };
  };

  const handleSaveInvoice = async (e) => {
    e.preventDefault();
    if (editingInvoice ? !canEditInvoices : !canCreateInvoices) return;
    if (invoiceLines.some(l => !l.description.trim() || l.quantity <= 0 || l.unitExGst < 0 || !Number.isFinite(l.gstRatePct) || l.gstRatePct < 0 || l.gstRatePct > 100)) {
      alert('Please fill all line items with valid details.');
      return;
    }
    if (!invoiceDueDate) {
      alert('Please select a due date.');
      return;
    }

    setIsSavingInvoice(true);
    try {
      const payload = {
        leadId: id,
        dueDate: invoiceDueDate,
        currency: invoiceCurrency,
        notes: invoiceNotes,
        lines: invoiceLines,
        serviceIndex: activeServiceIndex,
      };
      if (editingInvoice) {
        await axios.put(`/api/finance/invoices/${editingInvoice._id}`, payload);
        alert('Invoice updated successfully!');
      } else {
        await axios.post('/api/finance/invoices', payload);
        alert('Invoice created successfully!');
      }

      // Reset form
      setInvoiceDueDate('');
      setInvoiceCurrency('INR');
      setInvoiceNotes('');
      setInvoiceLines([{ description: '', quantity: 1, unitExGst: 0, gstRatePct: 18 }]);
      setEditingInvoice(null);
      setShowInvoiceModal(false);

      // Refresh invoices
      const invoicesRes = await axios.get(`/api/finance/invoices/lead/${id}`, { params: { serviceIndex: activeServiceIndex } });
      setInvoices(invoicesRes.data);
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Failed to create invoice');
    } finally {
      setIsSavingInvoice(false);
    }
  };

  const openEditInvoice = (invoice) => {
    if (!canEditInvoices) return;
    setEditingInvoice(invoice);
    setInvoiceDueDate(invoice.dueDate || '');
    setInvoiceCurrency(invoice.currency || 'INR');
    setInvoiceNotes(invoice.notes || '');
    setInvoiceLines(invoice.lines?.length ? invoice.lines.map(({ description, quantity, unitExGst, gstRatePct }) => ({ description, quantity, unitExGst, gstRatePct })) : [{ description: '', quantity: 1, unitExGst: 0, gstRatePct: 18 }]);
    setShowInvoiceModal(true);
  };

  const handleDeleteInvoice = async (invoice) => {
    if (!canDeleteInvoices || !window.confirm(`Move invoice ${invoice.number} to Trash?`)) return;
    try {
      await axios.delete(`/api/finance/invoices/${invoice._id}`);
      setInvoices((current) => current.filter((item) => item._id !== invoice._id));
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to move invoice to Trash');
    }
  };

  const handleDownloadInvoice = async (invoice) => {
    try {
      const response = await axios.get(`/api/finance/invoices/${invoice._id}/pdf`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${invoice.number}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to download invoice PDF');
    }
  };

  const openPaymentModal = (invoice) => {
    if (!canRecordPayments) return;
    setActiveInvoiceForPayment(invoice);
    const remaining = invoice.totalAmount - (invoice.paidAmount || 0);
    setPaymentAmount(remaining.toFixed(2));
    setPaymentMethod('Bank Transfer');
    setPaymentReference('');
    setShowPaymentModal(true);
  };

  const handleSavePayment = async (e) => {
    e.preventDefault();
    if (!canRecordPayments) return;
    const amount = Number(paymentAmount);
    if (!amount || amount <= 0) {
      alert('Please enter a valid amount.');
      return;
    }
    const remaining = activeInvoiceForPayment.totalAmount - (activeInvoiceForPayment.paidAmount || 0);
    if (amount > remaining + 0.01) {
      alert(`Payment amount cannot exceed outstanding balance of ${activeInvoiceForPayment.currency} ${remaining.toFixed(2)}`);
      return;
    }

    setIsSavingPayment(true);
    try {
      const payload = {
        invoiceId: activeInvoiceForPayment._id,
        amount,
        method: paymentMethod,
        reference: paymentReference
      };
      await axios.post(`/api/finance/invoices/${activeInvoiceForPayment._id}/payments`, payload);
      alert('Payment recorded successfully!');
      setShowPaymentModal(false);

      // Refresh invoices
      const invoicesRes = await axios.get(`/api/finance/invoices/lead/${id}`, { params: { serviceIndex: activeServiceIndex } });
      setInvoices(invoicesRes.data);
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Failed to record payment');
    } finally {
      setIsSavingPayment(false);
    }
  };

  const leadEmailOptions = [
    ...(activeClientField('emailAddresses') || []).map((entry) => entry.emailAddress),
    activeClientField('email'),
  ].filter((email, index, all) => email && all.indexOf(email) === index);

  const handleSendReminder = async () => {
    const recipientEmail = reminderRecipient || leadEmailOptions[0];
    if (!recipientEmail) {
      alert('This lead does not have an email address.');
      return;
    }
    if (!reminderItems[reminderType].length || reminderDraft.trim()) {
      alert('Add the pending items to the list before sending the reminder.');
      return;
    }
    if (reminderType === 'FEE_REMINDER' && reminderItems.FEE_REMINDER.some(item =>
      !invoices.some(invoice => invoice.number === item.split(':')[0].trim()) &&
      (!feeReminderDetails[item]?.invoiceNumber?.trim() || !feeReminderDetails[item]?.dueDate))) {
      alert('Enter the invoice number and due date for each custom fee, or select an existing invoice.');
      return;
    }
    setIsSendingReminder(true);
    try {
      const response = await axios.post(`/api/leads/${id}/send-reminder`, {
        reminderType,
        recipientEmail,
        pendingItems: reminderItems[reminderType],
        feeDetails: reminderType === 'FEE_REMINDER' ? feeReminderDetails : undefined,
      });
      const reminderName = reminderType === 'FEE_REMINDER' ? 'Fee reminder' : reminderType === 'DOCUMENT_CHECKLIST' ? 'Visitor Visa document checklist' : 'Document reminder';
      alert(`${reminderName} accepted for delivery to ${response.data.recipientEmail}.`);
    } catch (error) {
      alert(error.response?.data?.detail || 'Reminder email could not be sent.');
    } finally {
      setIsSendingReminder(false);
    }
  };

  const getServiceOptions = (search = serviceSearch) => {
    if (!serviceType) return [];
    if (serviceType === 'TRA') {
      if (!skillsAssessmentBody) return [];
      if (isTraAssessmentBody(skillsAssessmentBody)) {
        const option = { value: 'AUSTRALIA', label: 'Australia', code: 'AU' };
        return `${option.label} ${option.value} ${option.code}`.toLowerCase().includes(search.trim().toLowerCase()) ? [option] : [];
      }
    }
    if (serviceType === 'Other') return [];
    const countryMap = new Map(defaultCountries.map(country => [country.code, country]));
    countriesList.forEach(country => countryMap.set(country.code, country));
    const legacyValues = { US: 'USA', GB: 'UK', EU: 'EUROPE' };
    const assessmentLabel = serviceType === 'TRA' ? (skillsAssessmentBody || 'Skills assessment') : serviceType;
    const options = [...countryMap.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(country => ({
        value: legacyValues[country.code] || country.name.toUpperCase(),
        label: `${country.name} ${assessmentLabel}`,
        code: country.code,
      }));
    if (!countryMap.has('EU')) options.push({ value: 'EUROPE', label: `Europe ${assessmentLabel}`, code: 'EU' });
    if (serviceType === 'Other') options.push({ value: 'OTHER', label: 'Other Visa Service', code: '' });
    const query = search.trim().toLowerCase();
    return options.filter(option =>
      `${option.label} ${option.value} ${option.code}`.toLowerCase().includes(query));
  };

  const handleServiceSearch = (search) => {
    setServiceSearch(search);
    const matches = getServiceOptions(search);
    setSelectedService(previous => {
      if (search.trim() && matches.length === 1) return matches[0].value;
      return matches.some(option => option.value === previous) ? previous : '';
    });
  };

  const handleAddServiceSave = async (e) => {
    e.preventDefault();
    const persistedServiceType = serviceType === 'TRA' ? getAssessmentServiceType(skillsAssessmentBody) : serviceType;
    const productLine = serviceType === 'English Exams' ? selectedEnglishExam : serviceType === 'Admission' ? selectedAdmissionSubCourse || selectedAdmissionCourse : selectedService.trim();
    const missingServiceCountry = serviceType === 'English Exams' ? !englishExamCountry : serviceType === 'Admission' && !admissionCountry;
    const missingAdmissionSubCourse = serviceType === 'Admission' && requiresAdmissionSubCourse(selectedAdmissionCourse) && !selectedAdmissionSubCourse;
    if (!serviceType || !productLine || !assigneeUser || (serviceType === 'TRA' && !skillsAssessmentBody) || missingServiceCountry || missingAdmissionSubCourse) {
      alert('Please fill all required fields');
      return;
    }

    try {
      const checkRes = await axios.get(`/api/leads/${id}/duplicate-check`, {
        params: {
          serviceType: persistedServiceType,
          productLine,
          skillsAssessmentBody: serviceType === 'TRA' ? skillsAssessmentBody : '',
        }
      });

      if (checkRes.data?.serviceExists) {
        alert('This client already has this service. Choose another service to avoid a duplicate.');
        return;
      }
      if (checkRes.data?.relatedLeads?.length > 0) {
        setDuplicateLeads(checkRes.data.relatedLeads);
        setShowDuplicateModal(true);
      } else {
        await executeDuplication();
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Failed to check duplicate services');
    }
  };

  const executeDuplication = async () => {
    try {
      const persistedServiceType = serviceType === 'TRA' ? getAssessmentServiceType(skillsAssessmentBody) : serviceType;
      const payload = {
        productLine: serviceType === 'English Exams' ? selectedEnglishExam : serviceType === 'Admission' ? selectedAdmissionSubCourse || selectedAdmissionCourse : selectedService.trim(),
        serviceType: persistedServiceType,
        englishExam: serviceType === 'English Exams' ? selectedEnglishExam : undefined,
        englishExamCountry: serviceType === 'English Exams' ? englishExamCountry : undefined,
        admissionCourse: serviceType === 'Admission' ? selectedAdmissionCourse : undefined,
        admissionSubCourse: serviceType === 'Admission' ? selectedAdmissionSubCourse || undefined : undefined,
        admissionCountry: serviceType === 'Admission' ? admissionCountry : undefined,
        skillsAssessmentBody: serviceType === 'TRA' ? skillsAssessmentBody : undefined,
        workPermitType: serviceType === 'Work Permit' ? workPermitType.trim() : undefined,
        traId: serviceType === 'TRA' ? serviceTraId : undefined,
        traPassword: serviceType === 'TRA' ? serviceTraPassword : undefined,
        traSecurityQA: serviceType === 'TRA' ? serviceTraSecurityQA.map(({ question, answer }) => ({ question, answer })).filter(item => item.question || item.answer) : undefined,
        sourceServiceIndex: activeServiceIndex,
        ownerId: assigneeUser,
        comments: drawerComments,
        followupType: followupType || null,
        sendEmail,
        sendSms
      };

      await axios.post(`/api/leads/${id}/duplicate`, payload);
      await fetchData();
      navigate(`/leads/${id}?serviceType=${persistedServiceType === 'TRA' ? 'TRA' : 'GENERAL'}`);
      alert('Service added to the existing lead successfully!');

      setShowAddServiceDrawer(false);
      setShowDuplicateModal(false);
      setServiceType('');
      setSelectedEnglishExam('');
      setEnglishExamCountry('');
      setSelectedAdmissionCourse('');
      setSelectedAdmissionSubCourse('');
      setAdmissionCountry('');
      setSkillsAssessmentBody('');
      setWorkPermitType('');
      setServiceTraId('');
      setServiceTraPassword('');
      setServiceTraSecurityQA([{ question: '', answer: '', custom: false }]);
      setSelectedService('');
      setServiceSearch('');
      setAssigneeUser('');
      setFollowupType('');
      setSendEmail(false);
      setSendSms(false);
      setDrawerComments('');
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Failed to add service to this lead');
    }
  };

  const loadAssignableUsers = async () => {
    setLoadingUsers(true);
    setUsersLoadError('');
    try {
      const response = await axios.get(`/api/users/assignable/lead/${encodeURIComponent(id)}`, {
        params: { module: editModule },
      });
      const activeUsers = Array.isArray(response.data)
        ? response.data.filter(person => person && person.isActive !== false)
        : [];
      activeUsers.sort((a, b) => String(a.name || a.email || '').localeCompare(String(b.name || b.email || '')));
      setUsersList(activeUsers);
      if (!activeUsers.length) setUsersLoadError('No active users are available in your current branch access scope.');
    } catch (error) {
      setUsersList([]);
      setUsersLoadError(error.response?.data?.detail || 'Could not load active users. Please refresh and try again.');
    } finally {
      setLoadingUsers(false);
    }
  };

  const loadServiceDocuments = async (shouldSet = () => true) => {
    const response = await axios.get(`/api/documents/lead/${id}`, { params: { module: editModule, serviceIndex: activeServiceIndex } });
    const serviceDocuments = response.data || [];
    if (shouldSet()) setDocuments(serviceDocuments);
    return serviceDocuments;
  };

  useEffect(() => {
    setCases([]);
    setActivities([]);
    setNotes([]);
    setInvoices([]);
    fetchData();
  }, [id, editModule, activeServiceIndex]);

  useEffect(() => {
    loadAssignableUsers();
  }, [id, editModule]);

  useEffect(() => {
    let cancelled = false;
    setDocuments([]);
    loadServiceDocuments(() => !cancelled)
      .catch(error => {
        if (!cancelled) {
          console.error('Could not load selected service documents', error);
          setDocuments([]);
        }
      });
    return () => { cancelled = true; };
  }, [id, activeServiceIndex]);

  useEffect(() => {
    if (!lead?._id) return;
    const savedProgress = activeServiceData?.traProgress
      || (activeServiceIndex <= 0 ? lead.traProgress : null)
      || emptyTraProgress();
    const initialStage = TRA_STAGES.find(stage => !stage.factors.every((_, index) => ['Completed', 'Not Applicable'].includes(savedProgress.stages?.[stage.code]?.[String(index)]?.status)))
      || TRA_STAGES[TRA_STAGES.length - 1];
    const firstFactor = savedProgress.stages?.[initialStage.code]?.['0'] || {};
    setTraSavedProgress(savedProgress);
    setTraDraftProgressState(savedProgress);
    setSelectedTraStageCode(initialStage.code);
    setTraQuick({ stage: initialStage.code, factor: '0', status: firstFactor.status || 'Pending', date: firstFactor.date || '' });
    setAgreementPayment({
      tokenAmount: activeServiceField('tokenAmount') || '',
      tokenDueDate: activeServiceField('tokenDueDate') || '',
      visaGrantAmount: activeServiceField('visaGrantAmount') || '',
      visaGrantDueDate: activeServiceField('visaGrantDueDate') || '',
      paymentCurrency: activeServiceField('paymentCurrency') || '',
      remainingAmount: activeServiceField('remainingAmount') || '',
      remainingDueDate: activeServiceField('remainingDueDate') || '',
    });
  }, [id, activeServiceIndex, lead?._id]);

  useEffect(() => {
    calculateCRSPoints();
  }, [crsAge, crsEducation, crsLanguage, crsExperience]);

  useEffect(() => {
    setCalculatedFunds(Number(fundTuition) + Number(fundLiving) + Number(fundTravel));
  }, [fundTuition, fundLiving, fundTravel]);

  useEffect(() => {
    let baseFee = 150; // default Student
    if (visaCategory === 'Visitor') baseFee = 100;
    if (visaCategory === 'Work') baseFee = 155;
    if (visaCategory === 'PR') baseFee = 850;

    const govtFee = baseFee * Number(visaApplicantsCount);
    const biometricsFee = 85;
    setCalculatedVisaFee(govtFee + biometricsFee);
  }, [visaCategory, visaApplicantsCount]);

  const fetchData = async () => {
    const requestId = ++leadDataRequestRef.current;
    setLoadError('');
    try {
      const serviceParams = { module: editModule, serviceIndex: activeServiceIndex };
      const [leadRes, casesRes, actRes, notesRes, invoicesRes, countriesRes] = await Promise.all([
        axios.get(`/api/leads/${id}`, { params: { module: editModule } }),
        axios.get(`/api/cases/lead/${id}`, { params: { serviceIndex: activeServiceIndex } }).catch(() => ({ data: [] })),
        axios.get(`/api/activities/lead/${id}`, { params: serviceParams }),
        axios.get(`/api/leads/${id}/notes`, { params: serviceParams }),
        axios.get(`/api/finance/invoices/lead/${id}`, { params: { serviceIndex: activeServiceIndex } }).catch(() => ({ data: [] })),
        axios.get('/api/meta/countries').catch(err => {
          console.error("Could not fetch countries", err);
          return { data: [] };
        })
      ]);
      if (requestId !== leadDataRequestRef.current) return;
      const fetchedLead = leadRes.data;
      if (fetchedLead) {
        if (!fetchedLead.firstName || !fetchedLead.lastName) {
          const nameParts = (fetchedLead.fullName || '').split(' ');
          fetchedLead.firstName = fetchedLead.firstName || nameParts[0] || '';
          fetchedLead.lastName = fetchedLead.lastName || nameParts.slice(1).join(' ') || '';
        }
      }
      setLead(fetchedLead);
      const fetchedActiveService = activeServiceIndex >= 0
        ? fetchedLead?.services?.[activeServiceIndex] || (activeServiceIndex === 0 ? fetchedLead : {})
        : fetchedLead;
      setAgreementPayment({
        tokenAmount: fetchedActiveService?.tokenAmount || '',
        tokenDueDate: fetchedActiveService?.tokenDueDate || '',
        visaGrantAmount: fetchedActiveService?.visaGrantAmount || '',
        visaGrantDueDate: fetchedActiveService?.visaGrantDueDate || '',
        paymentCurrency: fetchedActiveService?.paymentCurrency || '',
        remainingAmount: fetchedActiveService?.remainingAmount || '',
        remainingDueDate: fetchedActiveService?.remainingDueDate || '',
      });
      setCases(casesRes.data);
      setActivities(actRes.data);
      setNotes(notesRes.data);
      setInvoices(invoicesRes.data);
      if (countriesRes && countriesRes.data && countriesRes.data.length > 0) {
        setCountriesList(countriesRes.data);
      }

      if (leadRes.data) {
        setCaseVisaType(leadRes.data.visaCategory || 'Student');
        setCaseTargetCountry(leadRes.data.targetCountryPrimary || 'Canada');
        setCaseProductLine(leadRes.data.productLine || 'CANADA');
      }

      // Fetch visa templates safely
      try {
        const templatesRes = await axios.get('/api/immigration/templates');
        setTemplates(templatesRes.data);
      } catch (err) {
        console.error('Failed to fetch visa templates', err);
      }

      // Prepopulate secondary applicant edit state
      const fetchedClientInfo = getServiceLeadClientInfo(leadRes.data, activeServiceIndex);
      let loadedSecondaryApplicants = fetchedClientInfo.secondaryApplicants || [];
      if (loadedSecondaryApplicants.length === 0 && fetchedClientInfo.secondaryRelationship) {
        loadedSecondaryApplicants = [{
          secondaryRelationship: fetchedClientInfo.secondaryRelationship || '',
          secondaryFirstName: fetchedClientInfo.secondaryFirstName || '',
          secondaryLastName: fetchedClientInfo.secondaryLastName || '',
          secondaryDob: fetchedClientInfo.secondaryDob || '',
          secondaryPassport: fetchedClientInfo.secondaryPassport || '',
          secondaryContactCode: fetchedClientInfo.secondaryContactCode || '+91',
          secondaryContactNumber: fetchedClientInfo.secondaryContactNumber || '',
          secondaryEmail: fetchedClientInfo.secondaryEmail || '',
          secondaryAddress: fetchedClientInfo.secondaryAddress || ''
        }];
      }
      setSecondaryApplicants(loadedSecondaryApplicants);
    } catch (err) {
      console.error(err);
      if (requestId === leadDataRequestRef.current) {
        setLoadError(err.response?.data?.detail || 'Unable to load the complete lead profile. Please try again.');
      }
    } finally {
      if (requestId === leadDataRequestRef.current) setLoading(false);
    }
  };

  const emptyProgress = emptyTraProgress();
  const traDraftProgress = { ...emptyProgress, ...(traDraftProgressState || {}), stages: { ...emptyProgress.stages, ...(traDraftProgressState?.stages || {}) } };
  const traProgress = { ...emptyProgress, ...(traSavedProgress || {}), stages: { ...emptyProgress.stages, ...(traSavedProgress?.stages || {}) } };
  const stageIsComplete = (progress, stage) => stage.factors.every((_, index) => ['Completed', 'Not Applicable'].includes(progress.stages?.[stage.code]?.[String(index)]?.status));
  const activeTraStageIndex = TRA_STAGES.findIndex(stage => !stageIsComplete(traProgress, stage));
  const activeTraStage = TRA_STAGES[Math.max(0, activeTraStageIndex < 0 ? TRA_STAGES.length - 1 : activeTraStageIndex)];
  const selectedTraStageIndex = Math.max(0, TRA_STAGES.findIndex(stage => stage.code === selectedTraStageCode));
  const selectedTraStage = TRA_STAGES[selectedTraStageIndex];
  const allTraStagesComplete = TRA_STAGES.every(stage => stageIsComplete(traProgress, stage));
  const traStageIsUnlocked = stageIndex => TRA_STAGES.slice(0, stageIndex).every(stage => stageIsComplete(traProgress, stage));
  const selectedTraStageComplete = stageIsComplete(traProgress, selectedTraStage);
  const selectedTraItems = selectedTraStage.factors.map((_, index) => traDraftProgress.stages?.[selectedTraStage.code]?.[String(index)] || { status: 'Pending', date: '', notes: '' });
  const updateTraDraftFactor = (stageCode, factorIndex, changes) => setTraDraftProgressState(current => ({
    ...current,
    stages: {
      ...current.stages,
      [stageCode]: {
        ...current.stages?.[stageCode],
        [String(factorIndex)]: {
          ...(current.stages?.[stageCode]?.[String(factorIndex)] || { status: 'Pending', date: '', notes: '' }),
          ...changes,
        },
      },
    },
  }));
  useEffect(() => {
    if (activeTraStageIndex >= 0 && selectedTraStageIndex > activeTraStageIndex) {
      setSelectedTraStageCode(activeTraStage.code);
      return;
    }
    const currentItem = traDraftProgress.stages?.[selectedTraStage.code]?.[traQuick.factor] || { status: 'Pending', date: '' };
    if (traQuick.stage !== selectedTraStage.code) {
      setTraQuick({ stage: selectedTraStage.code, factor: '0', status: traDraftProgress.stages?.[selectedTraStage.code]?.['0']?.status || 'Pending', date: traDraftProgress.stages?.[selectedTraStage.code]?.['0']?.date || '' });
    } else if (currentItem && (traQuick.status !== currentItem.status || traQuick.date !== currentItem.date)) {
      setTraQuick(current => ({ ...current, status: currentItem.status || 'Pending', date: currentItem.date || '' }));
    }
  }, [activeTraStage.code, activeTraStageIndex, selectedTraStage.code, selectedTraStageIndex, traSavedProgress]);
  const saveTraProgress = async (stageCode, factorIndex, values) => {
    const targetStageIndex = TRA_STAGES.findIndex(stage => stage.code === stageCode);
    if (targetStageIndex < 0 || (activeTraStageIndex >= 0 && targetStageIndex > activeTraStageIndex)) {
      setTraNotice(`Complete ${activeTraStage.title} before updating another stage.`);
      return;
    }
    const prior = traDraftProgress.stages?.[stageCode]?.[String(factorIndex)] || { status: 'Pending', date: '', notes: '' };
    const updatedStage = { ...traDraftProgress.stages[stageCode], [String(factorIndex)]: { ...prior, ...values } };
    const updatedProgress = { ...traDraftProgress, stages: { ...traDraftProgress.stages, [stageCode]: updatedStage } };
    const nextStage = TRA_STAGES.find(stage => !stageIsComplete(updatedProgress, stage));
    const nextProgress = {
      ...updatedProgress,
      currentStage: nextStage?.code || stageCode,
    };
    setTraSaving(`${stageCode}-${factorIndex}`);
    setTraNotice('');
    try {
      if (activeServiceIndex >= 0) {
        await axios.patch(`/api/leads/${id}/services/${activeServiceIndex}/tra-progress?module=tra`, { traProgress: nextProgress });
        setLead(current => {
          const services = [...(current.services || [])];
          services[activeServiceIndex] = { ...(services[activeServiceIndex] || {}), traProgress: nextProgress };
          return { ...current, services, ...(activeServiceIndex === 0 ? { traProgress: nextProgress } : {}) };
        });
      } else {
        await axios.patch(`/api/leads/${id}?module=${editModule}`, { traProgress: nextProgress });
        setLead(current => ({ ...current, traProgress: nextProgress }));
      }
      setTraDraftProgressState(nextProgress);
      setTraSavedProgress(nextProgress);
      const stageCompleted = stageIsComplete(nextProgress, TRA_STAGES.find(stage => stage.code === stageCode));
      const shouldAdvance = stageCompleted && stageCode === selectedTraStage.code && Boolean(nextStage);
      if (shouldAdvance) {
        const nextCode = nextStage.code;
        setSelectedTraStageCode(nextCode);
        setTraQuick(current => ({ ...current, stage: nextCode, factor: '0', status: nextProgress.stages[nextCode]?.['0']?.status || 'Pending', date: nextProgress.stages[nextCode]?.['0']?.date || '' }));
      } else {
        setTraQuick(current => ({ ...current, stage: selectedTraStage.code, status: nextProgress.stages[selectedTraStage.code]?.[current.factor]?.status || 'Pending', date: nextProgress.stages[selectedTraStage.code]?.[current.factor]?.date || '' }));
      }
      setTraNotice(stageCompleted
        ? (nextStage ? `${TRA_STAGES.find(stage => stage.code === stageCode).title} submitted. ${nextStage.title} is now open.` : 'All TRA stages are complete.')
        : 'Progress saved. Set every factor to Completed or Not Applicable to submit this step and unlock the next one.');
    } catch (error) {
      setTraNotice(error.response?.data?.detail || 'Could not save TRA progress.');
    } finally {
      setTraSaving('');
    }
  };

  const handleCreateCase = async (e) => {
    e.preventDefault();
    setCreateCaseLoading(true);
    try {
      const payload = {
        clientId: id,
        visaTemplateId: selectedTemplateId || undefined,
        visaType: activeServiceField('visaCategory') || activeServiceField('serviceType') || caseVisaType,
        targetCountry: activeServiceField('targetCountry') || caseTargetCountry,
        productLine: activeServiceField('productLine') || caseProductLine,
        serviceIndex: activeServiceIndex,
      };

      await axios.post('/api/immigration/cases', payload);
      alert('Case created successfully!');

      // Reload cases list
      const casesRes = await axios.get(`/api/cases/lead/${id}`, { params: { serviceIndex: activeServiceIndex } });
      setCases(casesRes.data);

      setIsCreateCaseModalOpen(false);
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Failed to create case');
    } finally {
      setCreateCaseLoading(false);
    }
  };

  const handleServiceChange = async (newProductLine) => {
    try {
      await axios.patch(`/api/leads/${id}`, { productLine: newProductLine });
      setLead(prev => ({ ...prev, productLine: newProductLine }));
      alert('Service updated successfully');
    } catch (err) {
      console.error(err);
      alert('Failed to update service');
    }
  };

  // Inline editing handler
  const startEditField = (fieldName, currentValue) => {
    setEditingField(fieldName);
    setTempValue(currentValue || '');
  };

  const saveClientInfo = async payload => {
    const params = new URLSearchParams();
    if (editModule !== 'leads') params.set('module', editModule);
    const serviceScoped = hasServiceRows && activeServiceIndex >= 0;
    const endpoint = serviceScoped
      ? `/api/leads/${id}/services/${activeServiceIndex}/client-info`
      : `/api/leads/${id}/client-info`;
    if (serviceScoped) params.set('serviceIndex', String(activeServiceIndex));
    await axios.patch(`${endpoint}${params.size ? `?${params.toString()}` : ''}`, payload);
    setLead(previous => {
      if (!serviceScoped) return { ...previous, ...payload };
      const services = [...(previous?.services || [])];
      const service = services[activeServiceIndex];
      if (typeof service === 'string') {
        services[activeServiceIndex] = {
          serviceType: service,
          clientInfo: { ...payload },
        };
      } else if (service && typeof service === 'object') {
        services[activeServiceIndex] = {
          ...service,
          clientInfo: { ...(service.clientInfo || {}), ...payload },
        };
      }
      return { ...previous, services };
    });
  };

  const saveEditField = async (fieldName) => {
    try {
      let patchPayload = { [fieldName]: tempValue };

      // Keep fullName synced if editing firstName or lastName
      if (fieldName === 'firstName') {
        patchPayload.fullName = `${tempValue} ${activeClientField('lastName') || ''}`.trim();
      } else if (fieldName === 'lastName') {
        patchPayload.fullName = `${activeClientField('firstName') || ''} ${tempValue}`.trim();
      }

      await saveClientInfo(patchPayload);
      setEditingField(null);
    } catch (err) {
      console.error(err);
      const detail = err.response?.data?.detail;
      const message = typeof detail === 'string'
        ? detail
        : Array.isArray(detail) ? detail.map(item => item?.msg).filter(Boolean).join(', ')
          : detail?.message;
      alert(message || 'Failed to save update');
    }
  };

  const handleStartEditSecondary = () => {
    setEditingSecondaryApplicants(
      secondaryApplicants.map(sa => ({ ...sa }))
    );
    setEditingSecondary(true);
  };

  const handleSecondaryApplicantFieldChange = (index, field, value) => {
    setEditingSecondaryApplicants(prev =>
      prev.map((item, i) => i === index ? { ...item, [field]: value } : item)
    );
  };

  const addSecondaryApplicantField = () => {
    setEditingSecondaryApplicants(prev => [
      ...prev,
      {
        secondaryRelationship: '',
        secondaryFirstName: '',
        secondaryLastName: '',
        secondaryDob: '',
        secondaryPassport: '',
        secondaryContactCode: '+91',
        secondaryContactNumber: '',
        secondaryEmail: '',
        secondaryAddress: ''
      }
    ]);
  };

  const removeSecondaryApplicantField = (index) => {
    setEditingSecondaryApplicants(prev => prev.filter((_, i) => i !== index));
  };

  const saveSecondaryApplicants = async (e) => {
    e.preventDefault();

    // Validate secondary applicants
    for (let i = 0; i < editingSecondaryApplicants.length; i++) {
      const sa = editingSecondaryApplicants[i];
      if (sa.secondaryContactNumber && sa.secondaryContactNumber.trim()) {
        const check = validatePhone(sa.secondaryContactCode, sa.secondaryContactNumber);
        if (!check.isValid) {
          alert(`Secondary Applicant #${i + 1} phone number error: ${check.error}`);
          return;
        }
      }
      if (sa.secondaryEmail && sa.secondaryEmail.trim()) {
        if (!/^[\w-\.]+@([\w-]+\.)+[\w-]{2,4}$/.test(sa.secondaryEmail.trim())) {
          alert(`Secondary Applicant #${i + 1} email error: Invalid format`);
          return;
        }
      }
    }

    try {
      const payload = { secondaryApplicants: editingSecondaryApplicants };
      await saveClientInfo(payload);
      setSecondaryApplicants(editingSecondaryApplicants);
      setEditingSecondary(false);
      alert('Secondary Applicants saved successfully');
    } catch (err) {
      console.error(err);
      alert('Failed to save Secondary Applicants details');
    }
  };

  const prepareAgreements = async () => {
    if (!agreementPayment.tokenAmount || !agreementPayment.visaGrantAmount) {
      alert('Enter the token and after visa grant amounts first.');
      return;
    }
    setPreparingAgreements(true);
    try {
      const response = await axios.post(`/api/digio/lead/${id}/prepare?serviceIndex=${activeServiceIndex}`, { ...agreementPayment, regenerate: true });
      await fetchData();
      await loadServiceDocuments();
      if (response.data.preserved?.length) {
        alert(`Already signed or sent for signing; kept unchanged: ${response.data.preserved.join(', ')}`);
      }
    } catch (error) {
      alert(error.response?.data?.detail || 'Could not generate agreements.');
    } finally {
      setPreparingAgreements(false);
    }
  };

  const requestDigioSync = async kind => {
    const syncKey = `${activeServiceIndex}:${kind}`;
    if (digioSyncInFlight.current.has(syncKey)) return null;
    digioSyncInFlight.current.add(syncKey);
    try {
      const { data } = await axios.post(`/api/digio/lead/${id}/${kind}/sync?serviceIndex=${activeServiceIndex}`);
      const syncError = data.syncError || data.pdfSyncError || '';
      setAgreementSyncErrors(current => ({ ...current, [kind]: syncError }));
      return data;
    } catch (error) {
      const detail = error.response?.data?.detail || error.message || 'Could not refresh signing status.';
      setAgreementSyncErrors(current => ({ ...current, [kind]: detail }));
      throw error;
    } finally {
      digioSyncInFlight.current.delete(syncKey);
    }
  };

  const syncDigioAgreement = async kind => {
    const data = await requestDigioSync(kind);
    if (!data) return null;
    if (data.signedDocumentId) {
      downloadSignedDocument(data.signedDocumentId, downloadedSignedDocuments);
      await previewSignedDocument(data.signedDocumentId, data.signedDocumentName || `signed-${kind}-agreement.pdf`);
    }
    await fetchData();
    await loadServiceDocuments();
    return data;
  };

  const sendSignedAgreementToClient = async kind => {
    if (sendingAgreementKind) return;
    setSendingAgreementKind(kind);
    setAgreementEmailFeedback(current => ({ ...current, [kind]: null }));
    try {
      const { data } = await axios.post(`/api/digio/lead/${id}/${kind}/send-signed?serviceIndex=${activeServiceIndex}`);
      setAgreementEmailFeedback(current => ({
        ...current,
        [kind]: { type: 'success', message: `Sent to ${data.recipientEmail}.` },
      }));
    } catch (error) {
      setAgreementEmailFeedback(current => ({
        ...current,
        [kind]: { type: 'error', message: error.response?.data?.detail || error.message || 'Could not send the signed PDF.' },
      }));
    } finally {
      setSendingAgreementKind('');
    }
  };

  // Email eSign completes outside the CRM tab. Check pending agreements while
  // this lead is open, then save and download the signed PDF as soon as Digio
  // reports completion. Aadhaar eSign also downloads from its completion callback.
  useEffect(() => {
    if (manualAgreementFlow) return undefined;
    const signedSourceIds = new Set(
      documents.filter(doc => doc.sourceDigioId).map(doc => doc.sourceDigioId)
    );
    const pendingAgreements = documents.filter(doc => {
      if (!['Client Agreement', 'Payment Agreement'].includes(doc.category)) return false;
      const documentId = doc.digio?.documentId;
      const status = String(doc.digio?.status || '').toLowerCase();
      return !doc.sourceDigioId && documentId && !signedSourceIds.has(documentId)
        && !['rejected', 'expired', 'cancelled', 'failed', 'not_found'].includes(status);
    });
    if (!pendingAgreements.length) return undefined;

    let cancelled = false;
    let timer;
    const pollDigio = async () => {
      for (const doc of pendingAgreements) {
        if (cancelled) return;
        const kind = doc.category === 'Client Agreement' ? 'client' : 'payment';
        try {
          const data = await requestDigioSync(kind);
          if (!data) continue;
          if (cancelled) return;
          if (data.signedDocumentId) {
            downloadSignedDocument(data.signedDocumentId, downloadedSignedDocuments);
            await previewSignedDocument(data.signedDocumentId, data.signedDocumentName || `signed-${kind}-agreement.pdf`);
          }
          setDocuments(current => {
            let changed = false;
            const next = current.map(item => {
              if (item._id !== doc._id) return item;
              const pdfSyncError = data.pdfSyncError || '';
              const syncError = data.syncError || '';
              if (item.digio?.status === data.status
                && (item.digio?.pdfSyncError || '') === pdfSyncError
                && (item.digio?.syncError || '') === syncError) return item;
              changed = true;
              return { ...item, digio: {
                ...item.digio,
                status: data.status,
                pdfSyncError: pdfSyncError || undefined,
                syncError: syncError || undefined,
              } };
            });
            if (data.signedDocumentId && !next.some(item => item.sourceDigioId === data.documentId)) {
              next.unshift({
                _id: data.signedDocumentId,
                name: `Signed ${doc.category}`,
                category: doc.category,
                originalFileName: data.signedDocumentName || `signed-${kind}-agreement.pdf`,
                sourceDigioId: data.documentId,
              });
              changed = true;
            }
            return changed ? next : current;
          });
        } catch (error) {
          // Keep trying in case the provider is temporarily unavailable.
          if (!cancelled) console.warn('Could not check Digio signing status.', error);
        }
      }
      if (!cancelled) timer = window.setTimeout(pollDigio, 12000);
    };

    // Check immediately on page load so documents signed before this visit are
    // added to the CRM list without waiting for the next polling interval.
    pollDigio();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [documents, id, manualAgreementFlow]);

  const handleSignAgreement = async (kind, agreementDoc) => {
    if (signingKind) return;
    setSigningKind(kind);
    try {
      let latestAgreementDoc = agreementDoc;
      if (manualAgreementFlow && agreementDoc?._id) {
        const latestDocuments = await axios.get(`/api/documents/lead/${id}`, { params: { serviceIndex: activeServiceIndex } });
        latestAgreementDoc = latestDocuments.data.find(item => item._id === agreementDoc._id) || agreementDoc;
        if (latestAgreementDoc.manualSigning?.status === 'completed') {
          setDocuments(latestDocuments.data);
          alert('This agreement is already fully signed. Open the signed PDF from the document list.');
          return;
        }
        if (latestAgreementDoc.manualSigning?.status === 'pending_owner') {
          setDocuments(latestDocuments.data);
          setManualSigningKind(kind);
          return;
        }
      }
      const { data } = await axios.post(`/api/digio/lead/${id}/${kind}/start?serviceIndex=${activeServiceIndex}`);
      if (data.manualRequired) {
        const invite = await axios.post(`/api/digio/lead/${id}/${kind}/manual/send-link?serviceIndex=${activeServiceIndex}`);
        const refreshedDocuments = await axios.get(`/api/documents/lead/${id}`, { params: { serviceIndex: activeServiceIndex } });
        setDocuments(refreshedDocuments.data);
        if (invite.data.emailSent) {
          alert(`Secure signing link sent to ${invite.data.recipientEmail}. The client must sign first. After that, countersign here in the CRM.`);
        } else {
          alert(`Could not email the secure signing link to ${invite.data.recipientEmail}. ${invite.data.emailMessage || 'Please check the email service and try again.'}`);
        }
        return;
      }
      await fetchData();
      await loadServiceDocuments();
      const clientMethod = data.signType === 'aadhaar' ? 'Aadhaar eSign' : 'email eSign';
      const ownerMethod = data.senderSignType === 'aadhaar' ? 'Aadhaar eSign' : 'email eSign';
      const delivery = data.reused ? 'Existing signing links were already sent' : 'Signing links sent';
      alert(`${delivery} to both signers:\nClient: ${data.clientEmail || data.identifier} (${clientMethod})\nCRM account: ${data.senderEmail || 'login email'} (${ownerMethod}).`);
    } catch (error) {
      alert(error.response?.data?.detail || error.message || 'Could not start eSign.');
    } finally {
      setSigningKind('');
    }
  };

  const completeManualAgreementSigning = async payload => {
    const kind = manualSigningKind;
    if (!kind) throw new Error('Choose an agreement to sign.');
    const { data } = await axios.post(`/api/digio/lead/${id}/${kind}/manual-sign?serviceIndex=${activeServiceIndex}`, payload);
    setManualSigningKind('');
    downloadSignedDocument(data.signedDocumentId, downloadedSignedDocuments);
    await previewSignedDocument(data.signedDocumentId, data.signedDocumentName || `signed-${kind}-agreement.pdf`);
    await fetchData();
    await loadServiceDocuments();
  };

  // Document management inside Document tab
  const handleUploadLeadDoc = async (e, category) => {
    if (!e.target.files[0]) return;
    const file = e.target.files[0];
    const fd = new FormData();
    fd.append('file', file);
    fd.append('name', file.name);
    fd.append('category', category);
    fd.append('serviceIndex', String(activeServiceIndex));

    try {
      await axios.post(`/api/documents/lead/${id}?module=${editModule}`, fd);
      await loadServiceDocuments();
    } catch (err) {
      console.error(err);
      alert('Upload failed');
    }
  };

  const handleUploadTraDoc = async (event, shortName) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const category = `TRA - ${shortName}`;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('name', file.name);
    formData.append('category', category);
    formData.append('serviceIndex', String(activeServiceIndex));
    setTraDocumentUploading(shortName);
    setTraNotice('');
    try {
      await axios.post(`/api/documents/lead/${id}?module=${editModule}`, formData);
      await loadServiceDocuments();
      setTraNotice(`${shortName} document uploaded.`);
    } catch (error) {
      setTraNotice(error.response?.data?.detail || `Could not upload ${shortName} document.`);
    } finally {
      setTraDocumentUploading('');
      event.target.value = '';
    }
  };

  const handleSaveTraNote = async (event) => {
    event.preventDefault();
    const body = traNoteDraft.trim();
    if (!body || traNoteSaving) return;
    setTraNoteSaving(true);
    setTraNotice('');
    try {
      const formData = new FormData();
      formData.append('body', body);
      formData.append('serviceIndex', String(activeServiceIndex));
      await axios.post(`/api/leads/${id}/notes?module=${editModule}`, formData);
      const [notesResponse, activitiesResponse] = await Promise.all([
        axios.get(`/api/leads/${id}/notes`, { params: { module: editModule, serviceIndex: activeServiceIndex } }),
        axios.get(`/api/activities/lead/${id}`, { params: { module: editModule, serviceIndex: activeServiceIndex } }),
      ]);
      setNotes(notesResponse.data || []);
      setActivities(activitiesResponse.data || []);
      setTraNoteDraft('');
      setTraNotice('Note added.');
    } catch (error) {
      setTraNotice(error.response?.data?.detail || 'Could not add note.');
    } finally {
      setTraNoteSaving(false);
    }
  };

  const handleDeleteDoc = async (docId) => {
    if (!window.confirm('Delete this document?')) return;
    try {
      await axios.delete(`/api/documents/${docId}`);
      await loadServiceDocuments();
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Delete failed');
    }
  };

  // Note file attachment handler
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const allowed = ['.png', '.jpg', '.jpeg', '.gif', '.docx', '.doc', '.pdf'];
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();

    if (!allowed.includes(ext)) {
      setFileError('Unsupported file format. Supported: png, jpg, jpeg, gif, docx, doc, pdf');
      setSelectedFile(null);
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setFileError('File exceeds size limit of 2MB');
      setSelectedFile(null);
      return;
    }

    setFileError('');
    setSelectedFile(file);
  };

  const rememberNoteEditorSelection = () => {
    const editor = noteEditorRef.current;
    const selection = window.getSelection();
    if (editor && selection?.rangeCount && editor.contains(selection.anchorNode)) {
      noteEditorSelectionRef.current = selection.getRangeAt(0).cloneRange();
    }
  };

  const restoreNoteEditorSelection = () => {
    const editor = noteEditorRef.current;
    if (!editor) return false;
    editor.focus();
    const range = noteEditorSelectionRef.current;
    if (range && editor.contains(range.commonAncestorContainer)) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    }
    return false;
  };

  const syncNoteEditorValue = () => {
    if (!noteEditorRef.current) return;
    setNoteBody(noteEditorRef.current.innerHTML);
    rememberNoteEditorSelection();
  };

  const runNoteEditorCommand = (command, value = null) => {
    if (!restoreNoteEditorSelection()) return;
    document.execCommand('styleWithCSS', false, true);
    const applied = document.execCommand(command, false, value);
    if (!applied && command === 'hiliteColor') document.execCommand('backColor', false, value);
    syncNoteEditorValue();
  };

  const preserveNoteSelectionOnToolbar = event => {
    rememberNoteEditorSelection();
    if (event.currentTarget.tagName === 'BUTTON') event.preventDefault();
  };

  const insertNoteLink = () => {
    const enteredUrl = window.prompt('Enter a website or email link:');
    if (!enteredUrl?.trim()) return;
    const value = enteredUrl.trim();
    const candidate = /^[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}$/.test(value) ? `mailto:${value}` : (/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`);
    try {
      const url = new URL(candidate);
      if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) return;
      runNoteEditorCommand('createLink', url.href);
    } catch { /* Ignore invalid URLs. */ }
  };

  const handleSaveNote = async (e) => {
    e.preventDefault();
    const safeBody = sanitizeNoteHtml(noteEditorRef.current?.innerHTML || noteBody);
    if (!getNotePlainText(safeBody)) return;

    setIsSavingNote(true);
    const fd = new FormData();
    fd.append('body', safeBody);
    fd.append('serviceIndex', String(activeServiceIndex));
    fd.append('sendToClient', sendToClient);
    fd.append('sendToAssigned', sendToAssigned);
    fd.append('sendToStaff', sendToStaff);
    fd.append('sendToOthers', sendToOthers);
    if (sendToOthers && othersEmails) {
      fd.append('othersEmails', othersEmails);
    }
    if (selectedFile) {
      fd.append('file', selectedFile);
    }

    try {
      await axios.post(`/api/leads/${id}/notes?module=${editModule}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setNoteBody('');
      if (noteEditorRef.current) noteEditorRef.current.innerHTML = '';
      setSendToClient(false);
      setSendToAssigned(false);
      setSendToStaff(false);
      setSendToOthers(false);
      setOthersEmails('');
      setSelectedFile(null);
      setShowAddNoteModal(false);
      // Refresh
      const notesRes = await axios.get(`/api/leads/${id}/notes`, { params: { module: editModule, serviceIndex: activeServiceIndex } });
      setNotes(notesRes.data);
      alert('Note saved successfully!');
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Failed to save note');
    } finally {
      setIsSavingNote(false);
    }
  };

  // CRS point calculator algorithm
  const calculateCRSPoints = () => {
    let agePts = 110;
    if (crsAge === '18-20') agePts = 99;
    else if (crsAge === '30') agePts = 105;
    else if (crsAge === '35') agePts = 77;
    else if (crsAge === '40') agePts = 50;
    else if (crsAge === '45+') agePts = 0;

    let eduPts = 120; // Bachelors
    if (crsEducation === 'Secondary') eduPts = 30;
    else if (crsEducation === 'Masters') eduPts = 135;
    else if (crsEducation === 'PhD') eduPts = 150;
    else if (crsEducation === 'Double') eduPts = 128;

    let langPts = 116; // CLB 9
    if (crsLanguage === 'CLB10') langPts = 136;
    else if (crsLanguage === 'CLB8') langPts = 88;
    else if (crsLanguage === 'CLB7') langPts = 68;

    let expPts = 30; // 3+ years
    if (crsExperience === 'None') expPts = 0;
    else if (crsExperience === '1year') expPts = 15;
    else if (crsExperience === '2years') expPts = 25;

    setCalculatedPoints(agePts + eduPts + langPts + expPts);
  };

  const traCurrency = String(activeServiceField('paymentCurrency') || invoices.find(invoice => invoice.status !== 'VOID')?.currency || 'AUD').toUpperCase();
  const traCurrencyInvoices = invoices.filter(invoice => invoice.status !== 'VOID' && String(invoice.currency || traCurrency).toUpperCase() === traCurrency);
  const invoiceFeeTotal = traCurrencyInvoices.reduce((total, invoice) => total + Number(invoice.totalAmount || 0), 0);
  const invoiceFeePaid = traCurrencyInvoices.reduce((total, invoice) => total + Number(invoice.paidAmount || 0), 0);
  const leadFeeValue = activeServiceField('serviceFee') ?? activeServiceField('serviceFees') ?? activeServiceField('totalServiceFee') ?? activeServiceField('totalServiceFees') ?? activeServiceField('feeAmount');
  const leadFeeAmount = Number(String(typeof leadFeeValue === 'object' ? (leadFeeValue?.amount ?? leadFeeValue?.total ?? '') : (leadFeeValue ?? '')).replace(/[^\d.-]/g, '')) || 0;
  const traFeeTotal = invoiceFeeTotal || leadFeeAmount;
  const traFeeDue = invoiceFeeTotal ? Math.max(0, invoiceFeeTotal - invoiceFeePaid) : leadFeeAmount;
  const formatTraCurrency = amount => new Intl.NumberFormat('en-AU', { style: 'currency', currency: traCurrency }).format(amount);

  if (loading) return <div className="p-8 text-center text-sky-800">Loading Lead Profiles...</div>;
  if (!lead) return <div className="p-8 text-red-500 text-center font-bold">{loadError || 'Lead profile not found'}</div>;

  const filteredNotes = notes.filter(n =>
    n.body?.toLowerCase().includes(notesSearchQuery.toLowerCase()) ||
    n.creatorName?.toLowerCase().includes(notesSearchQuery.toLowerCase())
  );
  return (
    <div className="space-y-6">
      {loadError && <div role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{loadError}</div>}

      {/* ─── Breadcrumb & Top Controls ────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4 border-slate-200">
        <button onClick={() => navigate(isTraModuleRoute ? '/tra' : '/leads')} className="flex items-center text-sm font-semibold text-slate-500 hover:text-sky-800 transition-colors">
          <ArrowLeft className="w-4 h-4 mr-2" /> {isTraModuleRoute ? 'TRA / TRA CLIENTS' : 'Lead / LEAD LIST'}
        </button>
        {!isTraModuleRoute && <span className="text-xs text-slate-400 font-medium bg-slate-100 py-1.5 px-3 rounded-full">
          Assigned Owner: <strong className="text-slate-700">{lead.ownerName || 'Unassigned'}</strong>
        </span>}
      </div>

      {/* ─── Top CRM Information Header (Pic 2 style) ──────────────────────────────── */}
      {!isTraModuleRoute && <div className="bg-[#FAF8F5] rounded-2xl border border-[#F2ECE4] p-4 sm:p-6 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-5 xl:gap-6">
        <div className="flex w-full min-w-0 items-start gap-3 sm:gap-4 xl:w-auto">
          <div className="h-12 w-12 shrink-0 rounded-full bg-indigo-100 flex items-center justify-center border-2 border-indigo-200 text-indigo-700 font-bold text-lg sm:h-16 sm:w-16 sm:text-xl uppercase shadow-inner">
            {lead.firstName ? lead.firstName[0] : (lead.fullName ? lead.fullName[0] : 'L')}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
              <h2 className="min-w-0 max-w-full break-words text-xl sm:text-2xl font-black text-slate-800 uppercase tracking-tight">
                {lead.firstName && lead.lastName ? `${lead.firstName} ${lead.lastName}` : lead.fullName}
              </h2>
              <span className="rounded border border-indigo-100 bg-indigo-50 px-2 py-0.5 text-xs font-bold uppercase text-indigo-700">
                {relatedServiceOptions.length > 1 ? `${relatedServiceOptions.length} services` : lead.preferredVisa || lead.productLine || 'Visa'}
              </span>
            </div>

            <div className="text-xs text-slate-500 font-bold mt-1 text-indigo-700/80">
              LEAD ID: {lead.leadCode || `LEAD-${String(lead.leadNo || 1).padStart(4, '0')}`}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-2 text-xs font-semibold text-slate-600 sm:grid-cols-2 2xl:grid-cols-4">
              <div className="flex min-w-0 items-start text-slate-700">
                <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 mr-2 text-indigo-500" /> <span className="min-w-0 break-all">{activeClientField('phone') || activeClientField('phoneNumbers')?.find(number => number.isPreferred)?.contactNumber || ''}</span>
              </div>
              <div className="flex min-w-0 items-start text-slate-700">
                <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 mr-2 text-indigo-500" /> <span className="min-w-0 break-all">{activeClientField('email') || activeClientField('emailAddresses')?.find(item => item.isPreferred)?.emailAddress || ''}</span>
              </div>
              <div className="flex min-w-0 items-start text-slate-700">
                <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 mr-2 text-indigo-500" /> <span className="min-w-0">DOB: {activeClientField('dateOfBirth') || ''}</span>
              </div>
              <div className="flex min-w-0 items-start text-slate-700 font-bold">
                <User className="mt-0.5 h-3.5 w-3.5 shrink-0 mr-2 text-indigo-500" /> <span className="min-w-0">Gender: {activeClientField('gender') || ''}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="w-full min-w-0 xl:w-[360px] xl:max-w-[38%] xl:self-center">
          <select
            aria-label="Select a client service"
            title={selectedRelatedService ? formatRelatedLeadOption(selectedRelatedService) : 'Select a client service'}
            value={selectedRelatedService?.optionKey || ''}
            onChange={event => {
              const option = relatedServiceOptions.find(item => item.optionKey === event.target.value);
              if (!option) return;
              const isTra = isRelatedServiceTra(option);
              const params = new URLSearchParams({ serviceType: isTra ? 'TRA' : 'GENERAL', serviceIndex: String(option.serviceIndex) });
              if (isTraModuleRoute && isTra) {
                params.set('workspace', 'TRA');
                navigate(`/tra/${option.id}?${params.toString()}`);
              } else {
                navigate(`/leads/${option.id}?${params.toString()}`);
              }
            }}
            className="w-full max-w-full min-w-0 text-[11px] sm:text-xs font-bold py-2 px-2 sm:px-3 bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer shadow-sm"
          >
            {relatedServiceOptions.map(option => (
              <option key={option.optionKey} value={option.optionKey} title={formatRelatedLeadOption(option)}>
                {formatCompactRelatedLeadOption(option)}
              </option>
            ))}
          </select>
        </div>
      </div>}

      {isTraModuleRoute && showTraWorkspace ? (
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {traNotice && <p role="status" className="px-5 pt-3 text-sm text-emerald-800">{traNotice}</p>}
        <div className="grid grid-cols-1 gap-5 p-5 xl:grid-cols-[360px_minmax(0,1fr)]">
          <aside className="h-fit rounded-lg border border-slate-200 p-5">
            <h3 className="text-lg font-semibold text-slate-900">TRA Progress</h3>
            <p className="mt-1 text-sm text-slate-500">Finish each step before the next unlocks.</p>
            <div className="mt-6 space-y-1">
              {TRA_STAGES.map((stage, stageIndex) => {
                const factors = stage.factors.map((_, index) => traProgress.stages?.[stage.code]?.[String(index)] || { status: 'Pending', date: '', notes: '' });
                const unlocked = traStageIsUnlocked(stageIndex);
                const complete = unlocked && stageIsComplete(traProgress, stage);
                const locked = !unlocked;
                const inProgress = !complete && !locked && stageIndex === activeTraStageIndex;
                const selected = selectedTraStage.code === stage.code;
                return <button key={stage.code} type="button" disabled={locked} aria-current={selected ? 'step' : undefined} onClick={() => {
                  setSelectedTraStageCode(stage.code);
                  const item = traDraftProgress.stages?.[stage.code]?.['0'] || factors[0] || {};
                  setTraQuick({ stage: stage.code, factor: '0', status: item.status || 'Pending', date: item.date || '' });
                }} className={`flex w-full gap-3 rounded-lg border p-3 text-left transition disabled:cursor-not-allowed ${selected ? 'border-sky-300 bg-sky-50/70' : inProgress ? 'border-amber-400 bg-amber-50/60' : 'border-transparent'} ${!locked ? 'hover:border-slate-300 hover:bg-slate-50' : ''}`}>
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${complete ? 'bg-emerald-600 text-white' : locked ? 'border border-slate-200 bg-slate-50 text-slate-400' : 'bg-amber-500 text-white'}`}>{complete ? '✓' : locked ? '⌑' : stageIndex + 1}</span>
                  <span><span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-900">{stage.title}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${complete ? 'bg-emerald-100 text-emerald-800' : locked ? 'bg-slate-100 text-slate-500' : 'bg-amber-100 text-amber-800'}`}>{complete ? 'SUBMITTED' : locked ? 'NOT STARTED' : 'IN PROGRESS'}</span></span><span className="mt-1 block text-sm text-slate-500">{stage.title} – {stage.description}</span><span className="mt-1 block text-xs text-slate-500">{locked ? 'Locked' : complete ? (factors.map(f => f.date).filter(Boolean).join(' – ') || 'Submitted') : 'In progress'}</span></span>
                </button>;
              })}
            </div>
          </aside>
          <div className="min-w-0 overflow-hidden">
            <section className={`mb-4 rounded-xl border p-4 ${selectedTraStageComplete ? 'border-emerald-300 bg-emerald-50/60' : 'border-amber-300 bg-amber-50/60'}`}>
              <div className="flex items-start gap-3">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold text-white ${selectedTraStageComplete ? 'bg-emerald-600' : 'bg-amber-500'}`}>{selectedTraStageComplete ? '✓' : selectedTraStageIndex + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-slate-900">{allTraStagesComplete ? 'TRA complete' : selectedTraStage.title}</h2><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${selectedTraStageComplete ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{allTraStagesComplete ? 'COMPLETED' : selectedTraStageComplete ? 'SUBMITTED' : 'IN PROGRESS'}</span></div>
                  <p className="mt-1 text-sm text-slate-600">{allTraStagesComplete ? 'All assessment stages are complete.' : selectedTraStage.description}</p>
                </div>
              </div>
            </section>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 p-1">
              <div><h2 className="px-3 py-3 text-xl font-semibold text-slate-900">Step {selectedTraStageIndex + 1} – {selectedTraStage.code} – {selectedTraStage.description}</h2><p className="px-3 pb-2 text-sm text-slate-500">Job Ready Program</p><p className="px-3 pb-3 text-sm text-slate-600">{selectedTraStageComplete ? 'This step is submitted. You can still review or edit its saved factors.' : `${selectedTraStage.factors.length} factors in this step — update each one below or use Quick update.`}</p></div>
              <div className="flex gap-2 px-3 pb-3">
                <button type="button" disabled={selectedTraStageIndex === 0} onClick={() => {
                  const previous = TRA_STAGES[selectedTraStageIndex - 1];
                  setSelectedTraStageCode(previous.code);
                  const item = traDraftProgress.stages?.[previous.code]?.['0'] || {};
                  setTraQuick({ stage: previous.code, factor: '0', status: item.status || 'Pending', date: item.date || '' });
                }} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">← Step Back</button>
                {activeTraStageIndex >= 0 && selectedTraStageIndex < activeTraStageIndex && <button type="button" onClick={() => {
                  setSelectedTraStageCode(activeTraStage.code);
                  const item = traDraftProgress.stages?.[activeTraStage.code]?.['0'] || {};
                  setTraQuick({ stage: activeTraStage.code, factor: '0', status: item.status || 'Pending', date: item.date || '' });
                }} className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-900">Go to Current Step →</button>}
              </div>
            </div>
            <div className="max-h-[65vh] space-y-3 overflow-y-auto p-2">
              {selectedTraStage.factors.map((factor, index) => {
                const item = selectedTraItems[index];
                const key = `${selectedTraStage.code}-${index}`;
                const isQuickSelected = traQuick.stage === selectedTraStage.code && Number(traQuick.factor) === index;
                return <article key={key} className={`rounded-lg border p-4 ${isQuickSelected ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200'}`}>
                  <div className="flex items-start justify-between gap-3"><button type="button" onClick={() => setTraQuick({ stage: selectedTraStage.code, factor: String(index), status: item.status || 'Pending', date: item.date || '' })} className="text-left"><h3 className="font-medium text-slate-900">{index + 1}. {factor}</h3><p className="text-xs text-slate-500">{isQuickSelected ? 'Selected in Quick update' : item.status === 'Pending' ? 'Click to select' : 'Updated'}</p></button><span className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm">{item.status}</span></div>
                  <div className="mt-3 grid grid-cols-1 items-end gap-3 lg:grid-cols-[minmax(150px,1fr)_minmax(180px,1fr)_auto]">
                    <label className="text-sm text-slate-700">Date<input type="date" value={item.date || ''} onChange={event => updateTraDraftFactor(selectedTraStage.code, index, { date: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>
                    <label className="text-sm text-slate-700">Status<select value={item.status || 'Pending'} onChange={event => updateTraDraftFactor(selectedTraStage.code, index, { status: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">{TRA_STATUSES.map(status => <option key={status}>{status}</option>)}</select></label>
                    <button type="button" disabled={Boolean(traSaving)} onClick={() => saveTraProgress(selectedTraStage.code, index, traDraftProgress.stages?.[selectedTraStage.code]?.[String(index)] || item)} className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50">{traSaving === key ? 'Saving…' : '▣ Update'}</button>
                  </div>
                  <label className="mt-3 block text-sm text-slate-700">Notes<textarea maxLength={500} value={item.notes || ''} onChange={event => updateTraDraftFactor(selectedTraStage.code, index, { notes: event.target.value })} placeholder={`Add any notes related to ${factor}...`} className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 p-3" /></label>
                  <p className="mt-1 text-right text-xs text-slate-500">{(item.notes || '').length}/500</p>
                </article>;
              })}
            </div>
            <form className="border-t border-slate-200 bg-slate-50 p-4" onSubmit={event => { event.preventDefault(); saveTraProgress(traQuick.stage, Number(traQuick.factor), { status: traQuick.status, date: traQuick.date }); }}>
              <h3 className="mb-3 text-sm font-medium uppercase tracking-wide text-slate-600">Quick Update — one factor at a time</h3><div className="grid grid-cols-1 items-end gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1.5fr_1fr_1fr_auto]">
              <label className="text-sm text-slate-700">Stage<select value={selectedTraStage.code} disabled className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">{TRA_STAGES.map(stage => <option key={stage.code} value={stage.code}>{stage.code}</option>)}</select></label>
                <label className="text-sm text-slate-700">Factor<select value={traQuick.factor} onChange={event => { const item = traDraftProgress.stages?.[selectedTraStage.code]?.[event.target.value] || { status: 'Pending', date: '' }; setTraQuick(current => ({ ...current, stage: selectedTraStage.code, factor: event.target.value, status: item.status || 'Pending', date: item.date || '' })); }} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">{selectedTraStage.factors.map((factor, index) => <option key={factor} value={index}>{index + 1}. {factor}</option>)}</select></label>
                <label className="text-sm text-slate-700">Status<select value={traQuick.status} onChange={event => setTraQuick(current => ({ ...current, status: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">{TRA_STATUSES.map(status => <option key={status}>{status}</option>)}</select></label>
                <label className="text-sm text-slate-700">Date<input type="date" value={traQuick.date} onChange={event => setTraQuick(current => ({ ...current, date: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>
                <button type="submit" disabled={Boolean(traSaving)} className="rounded-lg bg-emerald-800 px-4 py-2.5 font-semibold text-white disabled:opacity-50">▣ Update</button>
              </div>
            </form>
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">ⓘ {allTraStagesComplete ? 'All TRA assessment stages are complete. You can still review or edit a submitted step.' : selectedTraStageComplete ? `${selectedTraStage.code} is submitted. ${activeTraStage.code} is the current step.` : `Set every ${selectedTraStage.code} factor to Completed or Not Applicable to submit this step and unlock the next one.`}</div>
          </div>
        </div>
      </section>
      ) : isTraModuleRoute ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">No TRA process is available for this service.</section>
      ) : <>
      <div className="border-b border-slate-200 flex flex-wrap items-center justify-between gap-x-4">
        <div className="min-w-0 overflow-x-auto flex space-x-1">
        {[
          { id: 'client-info', label: 'Client Info', icon: User },
          // { id: 'assessment-info', label: 'Assessment Info', icon: GraduationCap },
          { id: 'process', label: 'Case Pipeline', icon: Activity },
          { id: 'file-notes', label: 'File Notes', icon: FileText },
          { id: 'documents', label: 'Documents', icon: Folder },
          { id: 'accounts', label: 'Accounts', icon: DollarSign },
          // { id: 'communication', label: 'Communication', icon: MessageSquare },
          // { id: 'summary', label: 'Summary', icon: Info },
          { id: 'follow-up', label: 'Follow up', icon: Clock },
          // { id: 'visits', label: 'Visits', icon: MapPin }
        ].map(tab => {
          const IconComp = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-3 px-4 text-xs font-bold border-b-2 whitespace-nowrap transition-all flex items-center space-x-1.5 ${isActive
                ? 'border-purple-600 text-purple-700 bg-purple-50/20'
                : 'border-transparent text-slate-550 hover:text-slate-800'
                }`}
            >
              <IconComp className={`w-4 h-4 ${isActive ? 'text-purple-600' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
        </div>
        {/* Service selectors and actions */}
        <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2 py-2">


          <button
            onClick={() => setShowAddServiceDrawer(true)}
            className="w-8 h-8 shrink-0 rounded-lg bg-[#EEEBFF] text-[#6366F1] flex items-center justify-center hover:bg-indigo-100 shadow-sm transition-all"
            title="Add Services"
          >
            <Plus className="w-4 h-4" />
          </button>

          <button
            onClick={() => navigate(isTraModuleRoute ? '/tra' : '/leads')}
            className="w-8 h-8 shrink-0 rounded-lg border border-red-100 bg-[#FFF5F5] text-red-500 flex items-center justify-center hover:bg-red-100 shadow-sm transition-all"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      </>}

      {/* ─── TAB CONTENT PANELS ────────────────────────────────────────────────── */}
      {!isTraModuleRoute && <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-sm">

        {/* ================= TAB 1: CLIENT INFO ================= */}
        {activeTab === 'client-info' && (
          <div className="space-y-8 animate-fade-in">

            {/* Section A: Personal Information */}
            <div>
              <div className="flex items-center space-x-2 border-b pb-2 mb-4">
                <User className="w-5 h-5 text-indigo-600" />
                <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Personal Information</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[
                  { key: 'firstName', label: 'First Name', type: 'text', val: activeClientField('firstName') },
                  { key: 'lastName', label: 'Last Name', type: 'text', val: activeClientField('lastName') },
                  { key: 'dateOfBirth', label: 'Date of Birth', type: 'date', val: activeClientField('dateOfBirth') },
                  {
                    key: 'gender',
                    label: 'Gender',
                    type: 'select',
                    options: ['Male', 'Female', 'Other'],
                    val: activeClientField('gender')
                  },
                  {
                    key: 'maritalStatus',
                    label: 'Marital Status',
                    type: 'select',
                    options: ['Never Married', 'Married', 'Divorced', 'Widowed'],
                    val: activeClientField('maritalStatus')
                  },
                  { key: 'visaExpiryDate', label: 'Visa Expiry Date', type: 'date', val: activeClientField('visaExpiryDate') },
                  { key: 'passportNumber', label: 'Passport Number', type: 'text', val: activeClientField('passportNumber') }
                ].map(field => {
                  const isEditing = editingField === field.key;
                  return (
                    <div key={field.key} className="bg-slate-50/50 p-3 rounded-lg border border-slate-100 flex flex-col justify-between">
                      <label className="text-xs font-bold text-slate-400 uppercase tracking-wide">{field.label}</label>
                      <div className="mt-1 flex items-center justify-between min-h-[36px]">
                        {isEditing ? (
                          <div className="flex items-center w-full space-x-2">
                            {field.type === 'select' ? (
                              <select
                                value={tempValue}
                                onChange={e => setTempValue(e.target.value)}
                                className="text-sm bg-white border border-slate-300 rounded px-2 py-1 w-full focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              >
                                <option value="">Select</option>
                                {field.options.map(o => <option key={o} value={o}>{o}</option>)}
                              </select>
                            ) : (
                              <input
                                type={field.type}
                                value={tempValue}
                                onChange={e => setTempValue(e.target.value)}
                                className="text-sm bg-white border border-slate-300 rounded px-2 py-1 w-full focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            )}
                            <button onClick={() => saveEditField(field.key)} className="p-1 bg-green-50 text-green-700 rounded hover:bg-green-100 border border-green-200">
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => setEditingField(null)} className="p-1 bg-red-50 text-red-700 rounded hover:bg-red-100 border border-red-200">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="text-sm font-semibold text-slate-800">
                              {field.val || ''}
                            </span>
                            {canEditClientInfo && (
                              <button
                                onClick={() => startEditField(field.key, field.val)}
                                className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section B: Contact Information */}
            <div>
              <div className="flex justify-between items-center border-b pb-2 mb-4">
                <div className="flex items-center space-x-2">
                  <Phone className="w-5 h-5 text-indigo-650" />
                  <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Contact Information</h3>
                </div>
                {canEditClientInfo && (
                  <button
                    onClick={() => navigate(`/leads/${id}/edit${clientInfoEditQuery}`)}
                    className="flex items-center text-xs font-bold text-[#6366F1] bg-indigo-50 hover:bg-indigo-100 py-1.5 px-3 rounded-lg border border-indigo-200 transition"
                  >
                    <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit Info
                  </button>
                )}
              </div>

              {/* Sub-grid: 1. Phone numbers list; 2. Emails list */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                {/* Contact Numbers List */}
                <div className="bg-slate-50/50 p-4 rounded-xl border border-slate-200/60 space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Phone Numbers</h4>
                  {activeClientField('phoneNumbers') && activeClientField('phoneNumbers').length > 0 ? (
                    <div className="space-y-2">
                      {activeClientField('phoneNumbers').map((pn, i) => (
                        <div key={i} className={`p-2.5 rounded-lg border flex justify-between items-center bg-white ${pn.isPreferred ? 'border-indigo-250 shadow-sm ring-1 ring-indigo-50' : 'border-slate-150'}`}>
                          <div className="flex items-center space-x-2">
                            <span className="text-[10px] bg-slate-100 text-slate-550 font-bold px-2 py-0.5 rounded uppercase">
                              {pn.contactType || 'Personal'}
                            </span>
                            <span className="text-sm font-semibold text-slate-700">
                              {pn.contactCode || '+91'} {pn.contactNumber}
                            </span>
                          </div>
                          {pn.isPreferred && (
                            <span className="text-[9px] bg-indigo-100 text-indigo-755 font-bold px-1.5 py-0.5 rounded-full">
                              Preferred
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg border border-dashed border-slate-200 bg-white" />
                  )}
                </div>

                {/* Email Addresses List */}
                <div className="bg-slate-50/50 p-4 rounded-xl border border-slate-200/60 space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Email Addresses</h4>
                  {activeClientField('emailAddresses') && activeClientField('emailAddresses').length > 0 ? (
                    <div className="space-y-2">
                      {activeClientField('emailAddresses').map((em, i) => (
                        <div key={i} className={`p-2.5 rounded-lg border flex justify-between items-center bg-white ${em.isPreferred ? 'border-indigo-255 shadow-sm ring-1 ring-indigo-50' : 'border-slate-150'}`}>
                          <div className="flex items-center space-x-2 overflow-hidden">
                            <span className="text-[10px] bg-slate-100 text-slate-550 font-bold px-2 py-0.5 rounded uppercase shrink-0">
                              {em.emailType || 'Personal'}
                            </span>
                            <span className="text-sm font-semibold text-slate-700 truncate" title={em.emailAddress}>
                              {em.emailAddress}
                            </span>
                          </div>
                          {em.isPreferred && (
                            <span className="text-[9px] bg-indigo-100 text-indigo-755 font-bold px-1.5 py-0.5 rounded-full shrink-0">
                              Preferred
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg border border-dashed border-slate-200 bg-white" />
                  )}
                  <div className="mt-3 border-t border-slate-200 pt-3">
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Client Reminder Email</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <select
                        value={reminderType}
                        onChange={(event) => { setReminderType(event.target.value); setReminderDraft(''); setChecklistSelection([]); setChecklistSearch(''); }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 focus:border-sky-500 focus:ring-sky-500"
                      >
                        <option value="DOCUMENT_REMINDER">Document Reminder Mail</option>
                        <option value="DOCUMENT_CHECKLIST">Document Checklist (Visitor Visa 600)</option>
                        <option value="FEE_REMINDER">Fees Reminder Mail</option>
                      </select>
                      <select
                        value={reminderRecipient || leadEmailOptions[0] || ''}
                        onChange={(event) => setReminderRecipient(event.target.value)}
                        disabled={!leadEmailOptions.length}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-sky-500 focus:ring-sky-500 disabled:bg-slate-100"
                        title="Recipient email"
                      >
                        {leadEmailOptions.length ? leadEmailOptions.map((email) => (
                          <option key={email} value={email}>{email}</option>
                        )) : <option value="">No email available</option>}
                      </select>
                      <button
                        type="button"
                        onClick={handleSendReminder}
                        disabled={isSendingReminder || !leadEmailOptions.length || !reminderItems[reminderType].length || !!reminderDraft.trim()}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Mail className="h-3.5 w-3.5" /> {isSendingReminder ? 'Sending…' : 'Send Mail'}
                      </button>
                    </div>
                    <div className="mt-3 space-y-2">
                      <label htmlFor={reminderType === 'DOCUMENT_CHECKLIST' ? 'visitor-visa-checklist' : 'pending-reminder-item'} className="block text-xs font-semibold text-slate-600">
                        {reminderType === 'DOCUMENT_CHECKLIST' ? 'Visitor Visa Subclass 600 checklist' : reminderType === 'DOCUMENT_REMINDER' ? 'Pending documents' : 'Pending fees'}
                      </label>
                      {reminderType === 'DOCUMENT_CHECKLIST' ? (
                        <>
                          <input
                            id="visitor-visa-checklist"
                            type="search"
                            value={checklistSearch}
                            onChange={(event) => setChecklistSearch(event.target.value)}
                            placeholder="Search checklist documents"
                            aria-label="Search Visitor Visa checklist documents"
                            disabled={isSendingReminder}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                          />
                          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3">
                            {VISITOR_VISA_CHECKLIST.map(group => {
                              const search = checklistSearch.trim().toLowerCase();
                              const categoryMatches = group.category.toLowerCase().includes(search);
                              const visibleItems = categoryMatches ? group.items : group.items.filter(item => item.toLowerCase().includes(search));
                              if (!visibleItems.length) return null;
                              return (
                                <div key={group.category} className="mb-3 last:mb-0">
                                  <h4 className="mb-1 border-b border-slate-100 pb-1 text-xs font-bold text-slate-700">{group.category}</h4>
                                  <div className="space-y-1">
                                    {visibleItems.map(item => {
                                      const value = group.category + '::' + item;
                                      const isSelected = checklistSelection.includes(value);
                                      return (
                                        <label key={value} className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-xs text-slate-700 hover:bg-slate-50">
                                          <input
                                            type="checkbox"
                                            checked={isSelected}
                                            disabled={isSendingReminder || (!isSelected && checklistSelection.length >= 50)}
                                            onChange={(event) => setChecklistSelection(previous => event.target.checked
                                              ? [...new Set([...previous, value])].slice(0, 50)
                                              : previous.filter(selected => selected !== value))}
                                            aria-label={'Select ' + item + ' from ' + group.category}
                                            className="mt-0.5 shrink-0 accent-indigo-600"
                                          />
                                          <span>{item}</span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                            {!VISITOR_VISA_CHECKLIST.some(group => group.category.toLowerCase().includes(checklistSearch.trim().toLowerCase()) || group.items.some(item => item.toLowerCase().includes(checklistSearch.trim().toLowerCase()))) && (
                              <p className="py-3 text-center text-xs text-slate-500">No checklist documents match your search.</p>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-xs text-slate-500">{checklistSelection.length} selected</p>
                            <button
                              type="button"
                              onClick={() => addReminderItems(checklistSelection)}
                              disabled={isSendingReminder || !checklistSelection.length || reminderItems[reminderType].length >= 50}
                              className="shrink-0 rounded-lg bg-sky-100 px-3 py-2 text-xs font-bold text-sky-800 disabled:opacity-50"
                            >Add selected</button>
                          </div>
                        </>
                      ) : (
                        <select
                          id="pending-reminder-item"
                          value=""
                          disabled={isSendingReminder}
                          onChange={(event) => {
                            if (event.target.value === 'custom') document.getElementById('custom-reminder-item')?.focus();
                            else addReminderItem(event.target.value);
                          }}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          <option value="">Select an item to add</option>
                          {reminderType === 'DOCUMENT_REMINDER'
                            ? ['Passport', 'Educational Documents', 'Aadhaar Card', 'Bank Statement', 'English Test Results'].map(item => <option key={item} value={item}>{item}</option>)
                            : invoices.filter(invoice => !['PAID', 'VOID'].includes(invoice.status) && invoice.totalAmount > (invoice.paidAmount || 0)).map(invoice => {
                                const item = `${invoice.number}: ${invoice.description || 'Outstanding fee'} — ${invoice.currency} ${(invoice.totalAmount - (invoice.paidAmount || 0)).toFixed(2)}`;
                                return <option key={invoice._id} value={item}>{item}</option>;
                              })}
                          <option value="custom">Add manually…</option>
                        </select>
                      )}
                      <div className="flex gap-2">
                        <input
                          id="custom-reminder-item"
                          aria-label={reminderType === 'DOCUMENT_CHECKLIST' ? 'Additional checklist document' : reminderType === 'DOCUMENT_REMINDER' ? 'Document name' : 'Fee description, currency and amount'}
                          value={reminderDraft}
                          onChange={(event) => setReminderDraft(event.target.value)}
                          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addReminderItem(reminderDraft); } }}
                          placeholder={reminderType === 'DOCUMENT_CHECKLIST' ? 'Add an additional checklist document' : reminderType === 'DOCUMENT_REMINDER' ? 'Enter a pending document' : 'e.g. Visa application fee — AUD 500'}
                          maxLength={300}
                          disabled={isSendingReminder}
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                        />
                        <button type="button" onClick={() => addReminderItem(reminderDraft)} disabled={isSendingReminder || !reminderDraft.trim() || reminderItems[reminderType].length >= 50} className="rounded-lg bg-sky-100 px-3 py-2 text-xs font-bold text-sky-800 disabled:opacity-50">Add</button>
                      </div>
                      <p className="text-xs text-slate-500">Only the items listed below will appear in this email{reminderType === 'FEE_REMINDER' ? '. Include the currency and amount for each fee.' : '.'}</p>
                      <ul className="space-y-1">
                        {reminderItems[reminderType].map(item => (
                          <li key={item} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs text-slate-700">
                            <div className="min-w-0 flex-1">
                              <span className="break-words">{reminderType === 'DOCUMENT_CHECKLIST' ? item.replace('::', ' - ') : item}</span>
                              {reminderType === 'FEE_REMINDER' && !invoices.some(invoice => invoice.number === item.split(':')[0].trim()) && (
                                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input aria-label={`Invoice number for ${item}`} placeholder="Invoice number" value={feeReminderDetails[item]?.invoiceNumber || ''} disabled={isSendingReminder} onChange={event => setFeeReminderDetails(previous => ({ ...previous, [item]: { ...previous[item], invoiceNumber: event.target.value } }))} className="min-w-0 rounded border px-2 py-2" />
                                  <input aria-label={`Due date for ${item}`} type="date" value={feeReminderDetails[item]?.dueDate || ''} disabled={isSendingReminder} onChange={event => setFeeReminderDetails(previous => ({ ...previous, [item]: { ...previous[item], dueDate: event.target.value } }))} className="min-w-0 rounded border px-2 py-2" />
                                </div>
                              )}
                            </div>
                            <button type="button" aria-label={`Remove ${item}`} disabled={isSendingReminder} onClick={() => setReminderItems(previous => ({ ...previous, [reminderType]: previous[reminderType].filter(value => value !== item) }))} className="shrink-0 text-rose-600"><X className="h-4 w-4" /></button>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <p className="mt-2 text-[10px] text-slate-400">Sent using the CRM's configured email sender.</p>
                  </div>
                </div>
              </div>

              {/* Physical Addresses Cards Grid */}
              <div className="bg-slate-50/50 p-5 rounded-2xl border border-slate-200/60 mb-6 space-y-4">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Physical Addresses</h4>
                {activeClientField('addresses') && activeClientField('addresses').length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeClientField('addresses').map((addr, idx) => (
                      <div key={idx} className={`p-4 rounded-xl border bg-white shadow-sm flex flex-col justify-between ${addr.isDefault ? 'border-indigo-400 ring-2 ring-indigo-50/50' : 'border-slate-200'}`}>
                        <div>
                          <div className="flex justify-between items-center mb-2.5 border-b border-slate-100 pb-1.5">
                            <span className="text-[10px] bg-slate-100 text-slate-600 font-bold px-2 py-0.5 rounded uppercase">
                              {addr.addressType || 'Permanent'}
                            </span>
                            {addr.isDefault && (
                              <span className="text-[9px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded-full">
                                Default Billing
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-slate-650 space-y-0.5 font-mono">
                            <p className="font-semibold text-slate-805 font-sans text-sm">
                              {activeClientField('fullName') || lead.fullName || 'Applicant Name'}
                            </p>
                            <p>{addr.addressLine1}</p>
                            {addr.addressLine2 && <p>{addr.addressLine2}</p>}
                            <p>
                              {[addr.city, addr.state, addr.zipcode].filter(Boolean).join(', ')}
                            </p>
                            <p className="font-bold text-indigo-650 uppercase tracking-wide pt-1">
                              {addr.country}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl border border-dashed border-slate-200 text-slate-400 text-xs italic bg-white">
                    {activeClientField('addressLine1') ? (
                      <div className="text-xs text-slate-650 space-y-0.5 font-mono">
                        <p>{activeClientField('addressLine1')}</p>
                        {activeClientField('addressLine2') && <p>{activeClientField('addressLine2')}</p>}
                        <p>{[activeClientField('city'), activeClientField('state'), activeClientField('zipcode')].filter(Boolean).join(', ')}</p>
                        <p className="font-bold uppercase tracking-wide">{activeClientField('country')}</p>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Social and other links */}
              <div className="bg-slate-50/50 p-4 rounded-xl border border-slate-200/60 space-y-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Social Links & Source</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-400 block mb-0.5">Facebook</span>
                    {activeClientField('facebookLink') ? (
                      <a href={activeClientField('facebookLink')} target="_blank" rel="noopener noreferrer" className="text-indigo-655 hover:underline font-semibold break-all">
                        {activeClientField('facebookLink')}
                      </a>
                    ) : <span className="text-slate-400 italic">None</span>}
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-400 block mb-0.5">LinkedIn</span>
                    {activeClientField('linkedinLink') ? (
                      <a href={activeClientField('linkedinLink')} target="_blank" rel="noopener noreferrer" className="text-indigo-655 hover:underline font-semibold break-all">
                        {activeClientField('linkedinLink')}
                      </a>
                    ) : <span className="text-slate-400 italic">None</span>}
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-400 block mb-0.5">Instagram</span>
                    {activeClientField('instagramLink') ? (
                      <a href={activeClientField('instagramLink')} target="_blank" rel="noopener noreferrer" className="text-indigo-655 hover:underline font-semibold break-all">
                        {activeClientField('instagramLink')}
                      </a>
                    ) : <span className="text-slate-400 italic">None</span>}
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-400 block mb-0.5">Partner / Source Link</span>
                    <span className="font-semibold text-slate-700">
                      {activeClientField('travelledCountries') || <span className="text-slate-400 italic font-normal">None</span>}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Section C: Secondary Applicants */}
            <div className="border border-slate-200 rounded-xl p-6 bg-slate-50/20">
              <div className="flex items-center justify-between border-b pb-2 mb-4">
                <div className="flex items-center space-x-2">
                  <Users className="w-5 h-5 text-indigo-600" />
                  <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Secondary Applicants</h3>
                </div>
                {!editingSecondary && canEditClientInfo && (
                  <button
                    onClick={handleStartEditSecondary}
                    className="flex items-center text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-white border border-slate-200 hover:bg-slate-50 py-1.5 px-3 rounded-lg shadow-sm"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add/Edit Details
                  </button>
                )}
              </div>

              {editingSecondary ? (
                <form onSubmit={saveSecondaryApplicants} className="space-y-6">
                  <div className="flex justify-between items-center bg-white p-3 border rounded-xl border-slate-200">
                    <span className="text-xs font-bold text-slate-500">Manage dependents / family members</span>
                    <button
                      type="button"
                      onClick={addSecondaryApplicantField}
                      className="flex items-center text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 py-1.5 px-3 rounded-lg shadow-sm transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" /> Add Applicant
                    </button>
                  </div>

                  {editingSecondaryApplicants.length === 0 ? (
                    <div className="py-8 text-center text-slate-400 text-sm border-2 border-dashed border-slate-200 rounded-xl bg-white">
                      No applicants added. Click "Add Applicant" to add family members.
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {editingSecondaryApplicants.map((applicant, idx) => (
                        <div key={idx} className="relative bg-white border border-slate-200 rounded-2xl p-5 shadow-sm animate-fade-in">
                          <div className="absolute top-4 right-4">
                            <button
                              type="button"
                              onClick={() => removeSecondaryApplicantField(idx)}
                              className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg border border-red-100 bg-white"
                              title="Remove applicant"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-4">
                            Secondary Applicant #{idx + 1} {applicant.secondaryRelationship ? `(${applicant.secondaryRelationship})` : ''}
                          </h4>

                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-slate-500 mb-1">Relationship</label>
                              <select
                                value={applicant.secondaryRelationship}
                                onChange={e => handleSecondaryApplicantFieldChange(idx, 'secondaryRelationship', e.target.value)}
                                className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 w-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              >
                                <option value="">Select</option>
                                <option value="Spouse">Spouse</option>
                                <option value="Child">Child</option>
                                <option value="Parent">Parent</option>
                                <option value="Sibling">Sibling</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-500 mb-1">First Name</label>
                              <input
                                type="text"
                                value={applicant.secondaryFirstName}
                                onChange={e => handleSecondaryApplicantFieldChange(idx, 'secondaryFirstName', e.target.value)}
                                className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 w-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-500 mb-1">Last Name</label>
                              <input
                                type="text"
                                value={applicant.secondaryLastName}
                                onChange={e => handleSecondaryApplicantFieldChange(idx, 'secondaryLastName', e.target.value)}
                                className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 w-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-500 mb-1">Date of Birth</label>
                              <input
                                type="date"
                                value={applicant.secondaryDob}
                                onChange={e => handleSecondaryApplicantFieldChange(idx, 'secondaryDob', e.target.value)}
                                className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 w-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-500 mb-1">Passport Number</label>
                              <input
                                type="text"
                                value={applicant.secondaryPassport}
                                onChange={e => handleSecondaryApplicantFieldChange(idx, 'secondaryPassport', e.target.value)}
                                className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 w-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-500 mb-1">Phone Number</label>
                              <div className="flex space-x-2">
                                <select
                                  value={applicant.secondaryContactCode}
                                  onChange={e => handleSecondaryApplicantFieldChange(idx, 'secondaryContactCode', e.target.value)}
                                  className="text-sm bg-white border border-slate-300 rounded-lg px-2 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-20"
                                >
                                  {countriesList.map(c => (
                                    <option key={`${c.code}-${c.dial_code}`} value={c.dial_code}>
                                      {c.dial_code} ({c.name})
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="text"
                                  value={applicant.secondaryContactNumber}
                                  onChange={e => handleSecondaryApplicantFieldChange(idx, 'secondaryContactNumber', e.target.value)}
                                  className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 w-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-500 mb-1">Email Address</label>
                              <input
                                type="email"
                                value={applicant.secondaryEmail}
                                onChange={e => handleSecondaryApplicantFieldChange(idx, 'secondaryEmail', e.target.value)}
                                className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 w-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <label className="block text-xs font-bold text-slate-500 mb-1">Permanent Address</label>
                              <input
                                type="text"
                                value={applicant.secondaryAddress}
                                onChange={e => handleSecondaryApplicantFieldChange(idx, 'secondaryAddress', e.target.value)}
                                className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 w-full focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-end space-x-3 mt-4">
                    <button
                      type="button"
                      onClick={() => setEditingSecondary(false)}
                      className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 text-xs font-bold"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 rounded-lg text-white text-xs font-bold shadow-sm"
                    >
                      Save All Applicants
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-6">
                  {secondaryApplicants.length === 0 ? (
                    <div className="py-6 text-center text-slate-400 text-sm">
                      No secondary applicant details added.
                    </div>
                  ) : (
                    secondaryApplicants.map((applicant, idx) => (
                      <div key={idx} className="bg-white border border-slate-150 rounded-xl p-5 shadow-sm">
                        <h4 className="text-xs font-black text-indigo-700 uppercase tracking-wider mb-4 border-b pb-1.5 flex items-center">
                          <span className="w-4 h-4 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center mr-1.5 text-[9px] font-black">
                            {idx + 1}
                          </span>
                          Applicant #{idx + 1}: {applicant.secondaryRelationship || 'Family Member'}
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-slate-400">Name</span>
                            <span className="font-semibold text-slate-700">{applicant.secondaryFirstName} {applicant.secondaryLastName}</span>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-slate-400">Date of Birth</span>
                            <span className="font-semibold text-slate-700">{applicant.secondaryDob || 'N/A'}</span>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-slate-400">Passport</span>
                            <span className="font-semibold text-slate-700">{applicant.secondaryPassport || 'N/A'}</span>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-slate-400">Contact Number</span>
                            <span className="font-semibold text-slate-700">
                              {applicant.secondaryContactNumber ? `${applicant.secondaryContactCode || ''} ${applicant.secondaryContactNumber}` : 'N/A'}
                            </span>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-slate-400">Email Address</span>
                            <span className="font-semibold text-slate-700">{applicant.secondaryEmail || 'N/A'}</span>
                          </div>
                          <div className="flex flex-col md:col-span-3">
                            <span className="text-xs font-bold text-slate-400">Address</span>
                            <span className="font-semibold text-slate-700">{applicant.secondaryAddress || 'N/A'}</span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

          </div>
        )}

        {/* ================= TAB 2: ASSESSMENT INFO ================= */}
        {/* {activeTab === 'assessment-info' && (
          <div className="space-y-6">
            <div className="flex items-center space-x-2 border-b pb-2 mb-4">
              <Award className="w-5 h-5 text-indigo-600" />
              <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Academic & Language Assessment</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50/50 p-6 rounded-xl border border-slate-100">
              <div>
                <h4 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">Academic Qualifications</h4>
                <div className="space-y-3">
                  <div className="flex justify-between border-b pb-1 text-sm">
                    <span className="text-slate-500">Highest Education</span>
                    <span className="font-semibold text-slate-700">{lead.highestEducation || 'Bachelors Degree'}</span>
                  </div>
                  <div className="flex justify-between border-b pb-1 text-sm">
                    <span className="text-slate-500">Passing Year</span>
                    <span className="font-semibold text-slate-700">{lead.passingYear || '2023'}</span>
                  </div>
                  <div className="flex justify-between border-b pb-1 text-sm">
                    <span className="text-slate-500">Percentage/CGPA</span>
                    <span className="font-semibold text-slate-700">{lead.cgpa || '8.2 CGPA'}</span>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">Language Test Scores</h4>
                <div className="space-y-3">
                  <div className="flex justify-between border-b pb-1 text-sm">
                    <span className="text-slate-500">Test Type</span>
                    <span className="font-semibold text-slate-700">{lead.languageTestType || 'IELTS Academic'}</span>
                  </div>
                  <div className="flex justify-between border-b pb-1 text-sm">
                    <span className="text-slate-500">Overall Score</span>
                    <span className="font-semibold text-slate-700">{lead.languageScore || '7.5 band'}</span>
                  </div>
                  <div className="flex justify-between border-b pb-1 text-sm">
                    <span className="text-slate-500">Listening / Speaking</span>
                    <span className="font-semibold text-slate-700">7.0 / 8.0</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )} */}

        {/* ================= TAB 3: PROCESS ================= */}
        {activeTab === 'process' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center border-b pb-2 mb-4">
              <div className="flex items-center space-x-2">
                <Briefcase className="w-5 h-5 text-indigo-600" />
                <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Process & Cases pipeline</h3>
              </div>
              <button
                onClick={() => setIsCreateCaseModalOpen(true)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md transition-colors"
              >
                + Create Case
              </button>
            </div>

            {cases.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">No active immigration cases found for this lead.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {cases.map(c => (
                  <div key={c._id} className="border border-indigo-100 rounded-xl p-5 bg-indigo-50/10 hover:bg-indigo-50/20 transition-all shadow-sm">
                    <div className="flex justify-between items-start">
                      <h4 className="font-extrabold text-slate-800 text-md">{c.visaType} - {c.targetCountry}</h4>
                      <span className="bg-indigo-100 text-indigo-800 text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">{c.stage}</span>
                    </div>
                    <p className="text-xs text-slate-500 font-bold mt-2 uppercase">Product Line: {c.productLine}</p>
                    <div className="mt-4 pt-4 border-t border-slate-100 flex justify-between items-center">
                      <span className="text-xs font-bold text-slate-400">Created: {new Date(c.createdAt || Date.now()).toLocaleDateString()}</span>
                      <a href={`/immigration`} className="text-xs font-bold text-indigo-600 hover:underline flex items-center">
                        Go to cases portal <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 4: FILE NOTES (Pic 3 & 4 style) ================= */}
        {activeTab === 'file-notes' && (
          <div className="space-y-6 animate-fade-in">

            {/* Header controls (search & + note) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
              <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight">FILE NOTES</h3>
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search File Notes..."
                    value={notesSearchQuery}
                    onChange={e => setNotesSearchQuery(e.target.value)}
                    className="pl-9 pr-3 py-2 w-full text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <select
                  aria-label="Calculator country"
                  title="Calculator country"
                  value={calculatorCountry}
                  onChange={(event) => { setCalculatorCountry(event.target.value); setActiveCalculator(null); }}
                  className="shrink-0 text-xs font-bold py-2 px-3 bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer shadow-sm"
                >
                  <option value="AUSTRALIA">Australia</option>
                  <option value="CANADA">Canada</option>
                </select>
                <button
                  onClick={() => setShowAddNoteModal(true)}
                  className="flex items-center justify-center p-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg shadow-sm transition-all"
                  title="Add Note"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* List notes */}
            {filteredNotes.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">

                {/* Visual empty illustration (Pic 3 style) */}
                <div className="w-24 h-24 rounded-full bg-slate-100 flex items-center justify-center border border-slate-200">
                  <FileText className="w-12 h-12 text-slate-400" />
                </div>
                <div>
                  <h4 className="text-md font-bold text-slate-700">No File Note has been Created.</h4>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm">
                    To create a Note, click on the <strong className="text-indigo-600 font-bold">+</strong> button at the top right. You can also share the note with your Client by checking "Send Notes to Client".
                  </p>
                </div>

                {/* Card links (Calculators) (Pic 3 style) */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full max-w-3xl pt-8">
                  {[
                    { id: 'points', label: 'Point Calculator', color: 'bg-orange-50 border-orange-200 text-orange-800' },
                    { id: 'funds', label: 'Fund Summary', color: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
                    { id: 'visa', label: 'VISA Fee Calculator', color: 'bg-blue-50 border-blue-200 text-blue-800' }
                  ].map(calc => (
                    <button
                      key={calc.id}
                      onClick={() => setActiveCalculator(calc.id)}
                      className={`p-4 rounded-xl border font-bold text-sm text-center shadow-sm hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer ${calc.color}`}
                    >
                      + {calc.label}
                    </button>
                  ))}
                </div>

              </div>
            ) : (
              <div className="space-y-6">

                {/* Notes List */}
                {filteredNotes.map(note => (
                  <div key={note._id} className="border border-slate-200 rounded-xl p-5 bg-slate-50/20 shadow-sm relative hover:border-slate-300 transition-all">
                    <div className="flex items-center space-x-3 mb-3">
                      <div className="w-8 h-8 rounded-full bg-indigo-100 border border-indigo-200 text-indigo-700 flex items-center justify-center font-bold text-sm uppercase">
                        {note.creatorName ? note.creatorName[0] : 'U'}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-800">{note.creatorName}</div>
                        <div className="text-[10px] text-slate-400 font-semibold">{new Date(note.createdAt).toLocaleString()}</div>
                      </div>
                    </div>

                    <div
                      className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed prose prose-sm max-w-none"
                      dangerouslySetInnerHTML={{ __html: sanitizeNoteHtml(note.body) }}
                    />

                    {/* Attachment rendering */}
                    {note.attachment && (
                      <div className="mt-4 p-2 bg-indigo-50/50 rounded-lg border border-indigo-100 inline-flex items-center space-x-3">
                        <FileText className="w-4 h-4 text-indigo-600" />
                        <span className="text-xs font-bold text-indigo-900 truncate max-w-[200px]" title={note.attachment.filename}>
                          {note.attachment.filename}
                        </span>
                        <a
                          href={`/api/leads/notes/download/${note._id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1 hover:bg-indigo-100 rounded text-indigo-700 transition-colors"
                          title="Download attachment"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}

                    {/* Email Recipient badges */}
                    <div className="flex flex-wrap gap-1.5 mt-4">
                      {note.sendToClient && <span className="text-[9px] font-bold bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded uppercase">Sent to Client</span>}
                      {note.sendToAssigned && <span className="text-[9px] font-bold bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded uppercase">Sent to Agent</span>}
                      {note.sendToStaff && <span className="text-[9px] font-bold bg-amber-100 text-amber-700 px-2 py-0.5 rounded uppercase">Sent to Staff</span>}
                      {note.sendToOthers && (
                        <span className="text-[9px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded uppercase max-w-[200px] truncate" title={note.othersEmails}>
                          Sent to Others ({note.othersEmails})
                        </span>
                      )}
                    </div>
                  </div>
                ))}

                {/* Mini Calculator deck always visible under note list */}
                <div className="border-t pt-6">
                  <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider mb-3">Immigration Calculators</h4>
                  <div className="flex flex-wrap gap-3">
                    <button onClick={() => setActiveCalculator('points')} className="px-4 py-2 text-xs font-bold border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer shadow-sm">
                      Point Calculator
                    </button>
                    <button onClick={() => setActiveCalculator('funds')} className="px-4 py-2 text-xs font-bold border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer shadow-sm">
                      Fund Summary
                    </button>
                    <button onClick={() => setActiveCalculator('visa')} className="px-4 py-2 text-xs font-bold border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer shadow-sm">
                      VISA Fee Calculator
                    </button>
                  </div>
                </div>

              </div>
            )}
          </div>
        )}

        {/* ================= TAB 5: DOCUMENTS ================= */}
        {activeTab === 'documents' && (
          <div className="space-y-6">
            <div className="flex items-center space-x-2 border-b pb-2 mb-4">
              <FileText className="w-5 h-5 text-indigo-600" />
              <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Documents Checklist</h3>
            </div>

              <div id="agreement-terms-editor" tabIndex={-1} className="scroll-mt-24 rounded-xl border border-sky-200 bg-sky-50/40 p-4 outline-none">
                <h4 className="text-sm font-bold text-sky-900">Generate latest client and payment agreements</h4>
                <p className="mt-1 text-xs text-slate-600">Update these agreement terms and regenerate the PDFs. Regenerating before the client signs replaces any open signing link; signed agreements stay unchanged.</p>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
                  {[
                    ['paymentCurrency', 'Agreed payment currency'],
                    ['tokenAmount', 'Token amount'],
                    ['tokenDueDate', 'Token due date'],
                    ['visaGrantAmount', 'After visa grant amount'],
                    ['visaGrantDueDate', 'After visa grant due date'],
                    ['remainingAmount', 'Remaining balance'],
                    ['remainingDueDate', 'Remaining balance due date'],
                  ].map(([key, label]) => (
                    <label key={key} className="text-xs font-semibold text-slate-700">
                      {label}
                      <input type={key.endsWith('Date') ? 'date' : key.endsWith('Amount') ? 'number' : 'text'} min={key.endsWith('Amount') ? '0' : undefined}
                        value={agreementPayment[key]}
                        onChange={e => setAgreementPayment(prev => ({ ...prev, [key]: e.target.value }))}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </label>
                  ))}
                </div>
                <button type="button" disabled={preparingAgreements} onClick={prepareAgreements}
                  className="mt-3 rounded-lg bg-sky-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                  {preparingAgreements ? 'Generating...' : 'Generate latest PDFs'}
                </button>
              </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {documentCategories.map(cat => {
                const catDocs = documents.filter(d => leadDocumentCategory(d.category) === cat);
                return (
                  <div key={cat} className="border border-slate-200 rounded-xl p-4 bg-slate-50/30">
                    <div className="flex justify-between items-center border-b pb-2 mb-3">
                      <span className="text-xs font-extrabold text-slate-600 uppercase tracking-wider">{cat} Documents</span>
                      <label className="cursor-pointer text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-white border border-slate-200 hover:bg-slate-50 px-2.5 py-1 rounded shadow-sm">
                        + Upload
                        <input type="file" className="hidden" onChange={(e) => handleUploadLeadDoc(e, cat)} />
                      </label>
                    </div>

                    {catDocs.length === 0 ? (
                      <p className="text-xs text-slate-400 italic py-2">No documents uploaded for this category</p>
                    ) : (
                      <ul className="space-y-2">
                        {catDocs.map(doc => {
                          const isAgreement = cat === 'Client Agreement' || cat === 'Payment Agreement';
                          const agreementKind = cat === 'Client Agreement' ? 'client' : cat === 'Payment Agreement' ? 'payment' : '';
                          const manualAgreement = isAgreement && manualAgreementFlow;
                          const manualStatus = doc.manualSigning?.status || '';
                          const clientHasSigned = manualStatus === 'pending_owner';
                          const manualCompleted = manualStatus === 'completed';
                          const manualEmailNotConfirmed = manualStatus === 'pending_client' && doc.manualSigning?.emailStatus === 'not_confirmed';
                          const canEditManualAgreement = manualAgreement && !clientHasSigned && !manualCompleted
                            && (agreementKind === 'payment' || canEditLeads);
                          const syncError = !manualAgreement && (doc.digio?.syncError || doc.digio?.pdfSyncError || (agreementKind && agreementSyncErrors[agreementKind]));
                          const signedDoc = isAgreement && !doc.sourceDigioId && !doc.sourceAgreementId
                            ? (doc.manualSigning?.signedDocumentId && catDocs.find(item => item._id === doc.manualSigning.signedDocumentId))
                              || (doc.digio?.documentId && catDocs.find(item => item.sourceDigioId === doc.digio.documentId))
                            : null;
                          const baseAgreementDoc = catDocs.find(item => !item.sourceDigioId && !item.sourceAgreementId && item.gridFsId);
                          const downloadDoc = signedDoc || doc;
                          return (
                            <li key={doc._id} className="flex flex-wrap items-center justify-between gap-2 group p-1.5 hover:bg-white rounded border border-transparent hover:border-slate-100">
                              <div className="flex items-center overflow-hidden mr-2">
                                <FileText className="w-3.5 h-3.5 text-indigo-500 mr-2 flex-shrink-0" />
                                <a
                                  href={`/api/documents/download/${downloadDoc._id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-xs font-semibold text-indigo-700 hover:underline truncate max-w-[200px]"
                                  title={signedDoc?.originalFileName || doc.originalFileName}
                                >
                                  {doc.name || doc.originalFileName}
                                </a>
                                {signedDoc && <span className="ml-2 shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Signed PDF</span>}
                                {!signedDoc && syncError && <span className="ml-2 shrink-0 text-[10px] font-semibold text-rose-700" title={syncError}>Sync issue · hover for details</span>}
                                {!manualAgreement && !signedDoc && !syncError && ['completed', 'signed'].includes(String(doc.digio?.status || '').trim().toLowerCase()) && <span className="ml-2 shrink-0 text-[10px] font-semibold text-amber-700">Syncing signed PDF...</span>}
                              </div>
                              {isAgreement && !doc.sourceDigioId && !doc.sourceAgreementId && !!doc.gridFsId && doc._id === baseAgreementDoc?._id && (
                                <div className="flex max-w-full items-center gap-2">
                                  {signedDoc ? (
                                    <div className="flex min-w-0 flex-col items-end gap-1">
                                      <div className="flex flex-wrap items-center justify-end gap-2">
                                        <span className="text-xs font-semibold text-emerald-700">Both signatures complete</span>
                                        <button type="button" onClick={() => previewSignedDocument(signedDoc._id, signedDoc.originalFileName || `signed-${agreementKind}-agreement.pdf`)}
                                          className="inline-flex items-center gap-1 rounded border border-sky-200 bg-white px-2 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-50">
                                          <Eye size={13} /> View signed PDF
                                        </button>
                                        <button type="button" disabled={!!sendingAgreementKind} onClick={() => sendSignedAgreementToClient(agreementKind)}
                                          className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-white px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-60">
                                          <Mail size={13} /> {sendingAgreementKind === agreementKind ? 'Sending...' : 'Send to client'}
                                        </button>
                                      </div>
                                      {agreementEmailFeedback[agreementKind] && <span role="status" className={`max-w-full text-right text-[11px] font-medium ${agreementEmailFeedback[agreementKind].type === 'success' ? 'text-emerald-700' : 'text-rose-700'}`}>{agreementEmailFeedback[agreementKind].message}</span>}
                                    </div>
                                  ) : (
                                    <>
                                      {manualAgreement && manualStatus && <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${clientHasSigned ? 'bg-amber-100 text-amber-800' : manualCompleted ? 'bg-emerald-100 text-emerald-800' : manualEmailNotConfirmed ? 'bg-rose-100 text-rose-800' : 'bg-sky-100 text-sky-800'}`}>
                                        {clientHasSigned ? 'Client signed · countersign needed' : manualCompleted ? 'Completed' : manualEmailNotConfirmed ? 'Email delivery not confirmed' : 'Client link sent'}
                                      </span>}
                                      <button type="button" disabled={!!signingKind}
                                        onClick={() => handleSignAgreement(agreementKind, doc)}
                                        className="rounded bg-sky-700 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">
                                        {signingKind === agreementKind ? (manualAgreement ? 'Checking / sending link...' : 'Starting eSign...') : manualAgreement ? clientHasSigned ? 'Sign as Pangaea' : manualEmailNotConfirmed ? 'Retry secure link' : manualStatus === 'pending_client' ? 'Check / resend link' : 'Send secure link' : doc.digio?.status === 'not_found' ? 'Create new eSign request' : doc.digio?.documentId ? 'Signing links sent' : 'Start eSign'}
                                      </button>
                                      {canEditManualAgreement && <button type="button"
                                        onClick={() => agreementKind === 'client'
                                          ? navigate(`/leads/${id}/edit${editModuleQuery}`)
                                          : document.getElementById('agreement-terms-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">{agreementKind === 'client' ? 'Edit client details' : 'Edit payment terms'}</button>}
                                      {!manualAgreement && doc.digio?.documentId && (
                                        <button type="button" disabled={!!syncingAgreementKind} onClick={async () => {
                                          const kind = cat === 'Client Agreement' ? 'client' : 'payment';
                                          setSyncingAgreementKind(kind);
                                          try {
                                            const result = await syncDigioAgreement(kind);
                                            if (!result) setAgreementSyncErrors(current => ({ ...current, [kind]: 'A status check is already running. Try again in a moment.' }));
                                          } catch {
                                            // The inline status next to the agreement keeps provider details available without a popup.
                                          } finally {
                                            setSyncingAgreementKind('');
                                          }
                                        }} className="text-xs font-semibold text-sky-700 disabled:opacity-50">{syncingAgreementKind === (cat === 'Client Agreement' ? 'client' : 'payment') ? 'Checking...' : doc.digio?.status === 'not_found' ? 'Retry status' : 'Refresh status'}</button>
                                      )}
                                      {!manualAgreement && doc.digio?.status && <span className="text-xs text-slate-500">{doc.digio.status}</span>}
                                    </>
                                  )}
                                </div>
                              )}
                              {canDeleteDocuments && (
                                <button
                                  onClick={() => handleDeleteDoc(doc._id)}
                                  type="button"
                                  title="Delete document"
                                  aria-label={`Delete ${doc.name || doc.originalFileName}`}
                                  className="inline-flex items-center gap-1 shrink-0 text-red-600 px-2 py-1 hover:bg-red-50 rounded text-xs font-semibold"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Delete
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 6: ACCOUNTS ================= */}
        {activeTab === 'accounts' && (
          <div className="space-y-6 animate-fade-in">
            {/* Kondesk Sub-Header Bar */}
            <div className="flex items-center justify-between bg-purple-50/70 border border-purple-100 rounded-lg p-3.5 mb-6">
              <span className="text-sm font-bold text-purple-800 flex items-center">
                <DollarSign className="w-4 h-4 mr-1.5 text-purple-650" /> Invoice
              </span>
              {canCreateInvoices && <button
                onClick={() => { setEditingInvoice(null); setShowInvoiceModal(true); }}
                className="w-8 h-8 flex items-center justify-center bg-purple-600 hover:bg-purple-700 text-white rounded-md shadow transition-all font-bold text-lg"
                title="Create Invoice"
              >
                +
              </button>}
            </div>

            {/* Financial Summary Cards */}
            {(() => {
              const activeInvoices = invoices.filter(inv => inv.status !== 'VOID');

              // Group totals by currency
              const currencyTotals = {};
              activeInvoices.forEach(inv => {
                const cur = inv.currency || 'INR';
                if (!currencyTotals[cur]) {
                  currencyTotals[cur] = { invoiced: 0, paid: 0 };
                }
                currencyTotals[cur].invoiced += (inv.totalAmount || 0);
                currencyTotals[cur].paid += (inv.paidAmount || 0);
              });

              const curList = Object.keys(currencyTotals);
              if (curList.length === 0) return null;

              return (
                <div className="space-y-4 mb-6">
                  {curList.map(cur => {
                    const totals = currencyTotals[cur];
                    const outstanding = totals.invoiced - totals.paid;
                    const curSymbol = cur === 'INR' ? '₹' : cur;
                    return (
                      <div key={cur} className="grid grid-cols-1 md:grid-cols-3 gap-4 border border-purple-100 rounded-xl p-4 bg-purple-50/30">
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Invoiced ({cur})</span>
                          <span className="text-xl font-extrabold text-slate-800 mt-1">
                            {curSymbol} {totals.invoiced.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-emerald-800/60 uppercase tracking-wider">Total Paid ({cur})</span>
                          <span className="text-xl font-extrabold text-emerald-700 mt-1">
                            {curSymbol} {totals.paid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-rose-800/60 uppercase tracking-wider">Balance Due ({cur})</span>
                          <span className="text-xl font-extrabold text-rose-600 mt-1">
                            {curSymbol} {outstanding.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            <div className="mb-4">
              <h4 className="text-xs font-bold text-purple-750 uppercase tracking-wider">DRAFT / PENDING INVOICE</h4>
            </div>

            {invoices.length === 0 ? (
              <div className="bg-slate-50/50 p-6 rounded-xl border border-slate-100 flex flex-col items-center justify-center py-12">
                <p className="text-sm font-semibold text-slate-500">No account ledger records or invoices exist for this lead.</p>
                {canCreateInvoices && <button
                  onClick={() => { setEditingInvoice(null); setShowInvoiceModal(true); }}
                  className="mt-4 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-xs font-bold shadow-sm"
                >
                  + Create First Invoice
                </button>}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-[#F8F6FC]">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">INVOICE INFO</th>
                        <th className="px-6 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">LEAD NAME</th>
                        <th className="px-6 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">INVOICE TYPE</th>
                        <th className="px-6 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">AMOUNT</th>
                        <th className="px-6 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">DESCRIPTION</th>
                        <th className="px-6 py-3 text-right text-xs font-bold text-slate-500 uppercase tracking-wider"></th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-100">
                      {invoices.map(inv => {
                        const statusColor =
                          inv.status === 'PAID' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                            inv.status === 'PARTIAL' ? 'bg-amber-50 text-amber-705 border border-amber-200' :
                              inv.status === 'VOID' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                                'bg-[#F1EEF9] text-[#7154B5] border border-[#E4DCF5]';

                        const currencySymbol = inv.currency === 'INR' ? '₹' : (inv.currency || '$');

                        return (
                          <tr key={inv._id} className="hover:bg-slate-50/50 transition-colors">
                            <td className="px-6 py-4 whitespace-nowrap">
                              <div className="flex items-center">
                                <div className="w-8 h-8 rounded-full bg-purple-100 text-purple-700 font-bold flex items-center justify-center text-xs mr-3 shadow-sm select-none">
                                  PP
                                </div>
                                <div className="flex flex-col">
                                  <span className="text-sm font-bold text-slate-800">{inv.number}</span>
                                  <span className="text-xs text-slate-400 font-medium">{new Date(inv.createdAt).toLocaleDateString('en-GB')}</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-700 font-medium capitalize">
                              {lead?.fullName?.toLowerCase()}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`inline-flex items-center rounded px-2.5 py-0.5 text-xs font-bold tracking-wide uppercase ${statusColor}`}>
                                {inv.status}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-slate-800">
                              {currencySymbol} {inv.totalAmount.toFixed(2)}
                            </td>
                            <td className="px-6 py-4 text-xs text-slate-550 max-w-xs truncate font-medium" title={inv.description}>
                              {inv.description}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium relative">
                              <a
                                href={`/api/finance/invoices/${inv._id}/pdf?inline=true`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="View invoice"
                                aria-label={`View invoice ${inv.number}`}
                                className="inline-flex align-middle text-purple-600 hover:text-purple-800 p-1.5 mr-1 rounded-lg hover:bg-purple-50 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-600"
                              >
                                <Eye className="w-4 h-4" />
                              </a>
                              <button
                                onClick={(event) => {
                                  if (openDropdownId === inv._id) {
                                    setOpenDropdownId(null);
                                    return;
                                  }
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  setInvoiceMenuPosition({
                                    top: Math.min(rect.bottom + 4, window.innerHeight - 190),
                                    left: Math.max(8, rect.right - 176),
                                  });
                                  setOpenDropdownId(inv._id);
                                }}
                                aria-label="Invoice actions"
                                className="text-slate-450 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-all focus:outline-none"
                              >
                                <span className="text-lg font-bold select-none">⋮</span>
                              </button>

                              {openDropdownId === inv._id && (
                                <>
                                  <div className="fixed inset-0 z-40" onClick={() => setOpenDropdownId(null)}></div>
                                  <div
                                    className="fixed w-44 rounded-lg bg-white shadow-xl border border-slate-200 py-1 z-50 text-left"
                                    style={{ top: invoiceMenuPosition.top, left: invoiceMenuPosition.left }}
                                  >
                                    <button
                                      onClick={() => { handleDownloadInvoice(inv); setOpenDropdownId(null); }}
                                      className="flex items-center px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                                    >
                                      <Download className="w-3.5 h-3.5 mr-2 text-slate-500" /> Download PDF
                                    </button>
                                    {canEditInvoices && inv.status !== 'PAID' && (
                                      <button
                                        onClick={() => { openEditInvoice(inv); setOpenDropdownId(null); }}
                                        className="w-full flex items-center px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors text-left"
                                      >
                                        <Edit2 className="w-3.5 h-3.5 mr-2 text-indigo-600" /> Edit Invoice
                                      </button>
                                    )}
                                    {canRecordPayments && inv.status !== 'PAID' && inv.status !== 'VOID' && (
                                      <button
                                        onClick={() => {
                                          openPaymentModal(inv);
                                          setOpenDropdownId(null);
                                        }}
                                        className="w-full flex items-center px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors text-left"
                                      >
                                        <DollarSign className="w-3.5 h-3.5 mr-2 text-emerald-600" /> Record Payment
                                      </button>
                                    )}
                                    {canDeleteInvoices && (!inv.paidAmount || inv.paidAmount === 0) && (
                                      <button
                                        onClick={() => { handleDeleteInvoice(inv); setOpenDropdownId(null); }}
                                        className="w-full flex items-center px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors text-left"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 mr-2" /> Delete Invoice
                                      </button>
                                    )}
                                  </div>
                                </>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Create Invoice Modal nested directly in Accounts Tab */}
            {showInvoiceModal && (
              <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl border border-slate-200 max-w-4xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-slide-in-up">
                  {/* Header */}
                  <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-[#FAF8F5]">
                    <h3 className="text-lg font-black text-slate-805 uppercase tracking-tight flex items-center">
                      <DollarSign className="w-5 h-5 mr-2 text-indigo-600" /> {editingInvoice ? 'Edit Invoice' : 'Create New Invoice'}
                    </h3>
                    <button
                      onClick={() => { setShowInvoiceModal(false); setEditingInvoice(null); }}
                      className="p-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 transition-all"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Form */}
                  <form onSubmit={handleSaveInvoice} className="flex-1 overflow-y-auto p-6 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Due Date</label>
                        <input
                          type="date"
                          required
                          value={invoiceDueDate}
                          onChange={e => setInvoiceDueDate(e.target.value)}
                          className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-505"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Currency</label>
                        <select
                          value={invoiceCurrency}
                          onChange={e => setInvoiceCurrency(e.target.value)}
                          className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white text-slate-805 focus:outline-none focus:ring-2 focus:ring-indigo-505"
                        >
                          <option value="AUD">AUD (A$)</option>
                          <option value="INR">INR (₹)</option>
                          <option value="USD">USD ($)</option>
                          <option value="CAD">CAD (C$)</option>
                          <option value="GBP">GBP (£)</option>
                          <option value="EUR">EUR (€)</option>
                        </select>
                      </div>
                    </div>

                    {/* Line items list */}
                    <div className="space-y-4">
                      <div className="flex justify-between items-center border-b pb-2">
                        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Line Items</span>
                        <button
                          type="button"
                          onClick={handleAddInvoiceLine}
                          className="px-3 py-1.5 bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold rounded-lg hover:bg-indigo-100 transition-colors shadow-sm"
                        >
                          + Add Line Item
                        </button>
                      </div>

                      <div className="space-y-3">
                        {invoiceLines.map((line, idx) => (
                          <div key={idx} className="flex flex-col md:flex-row md:items-end gap-3 p-3 bg-slate-50 rounded-xl border border-slate-205 relative">
                            <div className="flex-1">
                              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-0.5">Description</label>
                              <input
                                type="text"
                                required
                                placeholder="e.g. Consultation Fees, Application Processing"
                                value={line.description}
                                onChange={e => handleLineChange(idx, 'description', e.target.value)}
                                className="w-full text-xs border border-slate-300 rounded p-2 bg-white text-slate-805 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            </div>
                            <div className="w-20">
                              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-0.5">Qty</label>
                              <input
                                type="number"
                                required
                                min="1"
                                value={line.quantity}
                                onChange={e => handleLineChange(idx, 'quantity', e.target.value)}
                                className="w-full text-xs border border-slate-300 rounded p-2 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            </div>
                            <div className="w-32">
                              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-0.5">Rate (Ex GST)</label>
                              <input
                                type="number"
                                required
                                min="0"
                                step="0.01"
                                value={line.unitExGst}
                                onChange={e => handleLineChange(idx, 'unitExGst', e.target.value)}
                                className="w-full text-xs border border-slate-305 rounded p-2 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            </div>
                            <div className="w-24">
                              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-0.5">GST Rate %</label>
                              <input type="number" min="0" max="100" step="0.01" aria-label="GST percentage"
                                value={line.gstRatePct}
                                onChange={e => handleLineChange(idx, 'gstRatePct', e.target.value)}
                                className="w-full text-xs border border-slate-305 rounded p-2 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            </div>
                            <div className="w-28 text-right pr-2 pb-2 text-xs font-bold text-slate-700">
                              <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-0.5 text-right">Total (Inc GST)</span>
                              {invoiceCurrency} {((line.quantity * line.unitExGst) * (1 + line.gstRatePct / 100)).toFixed(2)}
                            </div>
                            {invoiceLines.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveInvoiceLine(idx)}
                                className="absolute md:relative md:top-auto right-2 top-2 text-red-500 hover:text-red-750 font-bold text-xs p-1 bg-white hover:bg-red-50 border border-slate-205 rounded"
                                title="Remove line item"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Notes / Terms</label>
                      <textarea
                        rows={2}
                        placeholder="Optional payment notes, bank details, or terms..."
                        value={invoiceNotes}
                        onChange={e => setInvoiceNotes(e.target.value)}
                        className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    {/* Live calculation totals section */}
                    <div className="bg-slate-50 rounded-xl p-4 border border-slate-205 flex flex-col md:flex-row justify-between items-center text-sm">
                      <div className="flex flex-wrap gap-4 text-slate-505 font-semibold">
                        <div>Subtotal (Ex GST): <strong className="text-slate-800">{invoiceCurrency} {calculateInvoiceTotals().subtotal.toFixed(2)}</strong></div>
                        <div>Total GST: <strong className="text-slate-800">{invoiceCurrency} {calculateInvoiceTotals().gstTotal.toFixed(2)}</strong></div>
                      </div>
                      <div className="text-lg font-black text-indigo-700 mt-2 md:mt-0">
                        Grand Total: {invoiceCurrency} {calculateInvoiceTotals().grandTotal.toFixed(2)}
                      </div>
                    </div>

                    <div className="flex items-center space-x-3 pt-4 border-t">
                      <button
                        type="submit"
                        disabled={isSavingInvoice}
                        className="w-1/2 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg font-bold text-sm shadow-sm transition-all"
                      >
                        {isSavingInvoice ? 'Saving Invoice...' : (editingInvoice ? 'Save Changes' : 'Create Invoice')}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowInvoiceModal(false); setEditingInvoice(null); }}
                        className="w-1/2 py-3 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg font-bold text-sm shadow-sm transition-all"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* Record Payment Modal */}
            {showPaymentModal && activeInvoiceForPayment && (
              <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl border border-slate-205 max-w-md w-full shadow-2xl p-6 relative animate-slide-in-up">
                  <button
                    onClick={() => setShowPaymentModal(false)}
                    className="absolute right-4 top-4 p-1 rounded-lg border hover:bg-slate-50 text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>

                  <div className="flex items-center space-x-2 border-b pb-2 mb-4">
                    <DollarSign className="w-5 h-5 text-indigo-600" />
                    <h3 className="font-extrabold text-slate-800 text-md uppercase">Record Payment</h3>
                  </div>

                  <form onSubmit={handleSavePayment} className="space-y-4">
                    <div className="text-xs font-semibold text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-100 mb-2">
                      <div className="flex justify-between">
                        <span>Invoice Number:</span>
                        <strong className="text-slate-800">{activeInvoiceForPayment.number}</strong>
                      </div>
                      <div className="flex justify-between mt-1">
                        <span>Total Gross Amount:</span>
                        <strong className="text-slate-800">{activeInvoiceForPayment.currency} {activeInvoiceForPayment.totalAmount.toFixed(2)}</strong>
                      </div>
                      <div className="flex justify-between mt-1">
                        <span>Outstanding Balance:</span>
                        <strong className="text-indigo-700">{activeInvoiceForPayment.currency} {(activeInvoiceForPayment.totalAmount - (activeInvoiceForPayment.paidAmount || 0)).toFixed(2)}</strong>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Amount to Pay ({activeInvoiceForPayment.currency})</label>
                      <input
                        type="number"
                        required
                        min="0.01"
                        step="0.01"
                        value={paymentAmount}
                        onChange={e => setPaymentAmount(e.target.value)}
                        className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Payment Method</label>
                      <select
                        value={paymentMethod}
                        onChange={e => setPaymentMethod(e.target.value)}
                        className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Cash">Cash</option>
                        <option value="Card">Card Payment</option>
                        <option value="UPI">UPI / QR Scan</option>
                        <option value="Cheque">Cheque</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Transaction Reference</label>
                      <input
                        type="text"
                        placeholder="e.g. Txn ID, Receipt number, Bank Ref"
                        value={paymentReference}
                        onChange={e => setPaymentReference(e.target.value)}
                        className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div className="flex items-center space-x-3 pt-4 border-t">
                      <button
                        type="submit"
                        disabled={isSavingPayment}
                        className="w-1/2 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg font-bold text-xs shadow-sm transition-all"
                      >
                        {isSavingPayment ? 'Recording...' : 'Record Payment'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPaymentModal(false)}
                        className="w-1/2 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg font-bold text-xs shadow-sm transition-all"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 7: COMMUNICATION ================= */}
        {/* {activeTab === 'communication' && (
          <div className="space-y-6">
            <div className="flex items-center space-x-2 border-b pb-2 mb-4">
              <Share2 className="w-5 h-5 text-indigo-600" />
              <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Communications Log</h3>
            </div>
            <div className="py-8 text-center text-slate-400 text-sm">
              No communication records (emails/sms) logged yet.
            </div>
          </div>
        )} */}

        {/* ================= TAB 8: SUMMARY ================= */}
        {/* {activeTab === 'summary' && (
          <div className="space-y-6">
            <div className="flex items-center space-x-2 border-b pb-2 mb-4">
              <Info className="w-5 h-5 text-indigo-600" />
              <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Lead Activity Summary</h3>
            </div>

            <div className="space-y-3 max-w-xl text-sm">
              <div className="flex justify-between border-b pb-1">
                <span className="text-slate-500 font-medium">Creation Date</span>
                <span className="font-semibold text-slate-700">{new Date(lead.createdAt || Date.now()).toLocaleString()}</span>
              </div>
              <div className="flex justify-between border-b pb-1">
                <span className="text-slate-500 font-medium">Created By</span>
                <span className="font-semibold text-slate-700">{lead.creatorName || 'System Seeder'}</span>
              </div>
              <div className="flex justify-between border-b pb-1">
                <span className="text-slate-500 font-medium">Current Status</span>
                <span className="font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded text-xs">{lead.leadStatus || 'NEW'}</span>
              </div>
              <div className="flex justify-between border-b pb-1">
                <span className="text-slate-500 font-medium">Lead Branch</span>
                <span className="font-semibold text-slate-700">{lead.branchName || 'HQ Branch'}</span>
              </div>
            </div>
          </div>
        )} */}

        {/* ================= TAB 9: FOLLOW UP ================= */}
        {activeTab === 'follow-up' && (
          <div className="space-y-6 animate-fade-in">
            <div className="flex justify-between items-center border-b pb-2 mb-6">
              <div className="flex items-center space-x-2">
                <Activity className="w-5 h-5 text-indigo-600" />
                <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Activity Log</h3>
              </div>
              <button
                onClick={() => setFollowUpModalOpen(true)}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-bold text-xs shadow-sm transition-all"
              >
                + Add Follow-up
              </button>
            </div>

            <div className="space-y-2.5">
              {activities.length === 0 ? (
                <p className="text-slate-400 text-sm text-center py-6">No activity has been recorded for this lead yet.</p>
              ) : (
                activities.map(act => (
                  <div key={act._id} className="rounded-lg border border-[#d6e0d7] bg-white px-4 py-3">
                    <p className="text-sm text-slate-800 whitespace-pre-wrap">
                      {act.body || act.subject || `${act.type || 'Activity'} recorded`}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {act.createdAt ? new Date(act.createdAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Date unavailable'}
                      <span className="font-medium"> · By {act.userName || 'Unknown user'}</span>
                    </p>
                    </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 10: VISITS ================= */}
        {/* {activeTab === 'visits' && (
          <div className="space-y-6">
            <div className="flex items-center space-x-2 border-b pb-2 mb-4">
              <MapPin className="w-5 h-5 text-indigo-600" />
              <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Office Visits Log</h3>
            </div>
            <div className="py-8 text-center text-slate-400 text-sm">
              No walk-in office visits logged for this client.
            </div>
          </div>
        )} */}

      </div>}

      {/* ─── ADD FILE NOTE CENTERED MODAL ───────────────────────────────────────────── */}
      {showAddNoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm animate-fade-in">
          <div role="dialog" aria-modal="true" aria-labelledby="add-file-note-title" className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">

            {/* Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
              <h3 id="add-file-note-title" className="text-lg font-bold tracking-tight text-slate-800">Add File Note</h3>
              <button
                type="button"
                onClick={() => setShowAddNoteModal(false)}
                aria-label="Close file note"
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSaveNote} className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
              <div className="space-y-6">

                {/* Rich Formatting Helper Toolbar */}
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide">Note Details</label>
                  <div className="border border-slate-300 rounded-lg overflow-hidden flex flex-col">

                    {/* Rich text controls */}
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-300 bg-slate-100 px-3 py-2">
                      <select aria-label="Font family" title="Font family" defaultValue="Arial" onMouseDown={rememberNoteEditorSelection} onChange={event => runNoteEditorCommand('fontName', event.target.value)} className="h-8 max-w-40 rounded border border-slate-300 bg-white px-2 text-xs text-slate-700">
                        {noteFontFamilies.map(family => <option key={family} value={family}>{family}</option>)}
                      </select>
                      <select aria-label="Font size" title="Font size" defaultValue="4" onMouseDown={rememberNoteEditorSelection} onChange={event => runNoteEditorCommand('fontSize', event.target.value)} className="h-8 w-20 rounded border border-slate-300 bg-white px-2 text-xs text-slate-700">
                        <option value="1">8 pt</option><option value="2">10 pt</option><option value="3">12 pt</option><option value="4">14 pt</option><option value="5">18 pt</option><option value="6">24 pt</option><option value="7">36 pt</option>
                      </select>
                      <select aria-label="Text style" title="Text style" defaultValue="<p>" onMouseDown={rememberNoteEditorSelection} onChange={event => runNoteEditorCommand('formatBlock', event.target.value)} className="h-8 w-32 rounded border border-slate-300 bg-white px-2 text-xs text-slate-700">
                        <option value="<p>">Paragraph</option><option value="<h1>">Heading 1</option><option value="<h2>">Heading 2</option><option value="<h3>">Heading 3</option><option value="<blockquote>">Quote</option><option value="<pre>">Code block</option>
                      </select>
                      <span className="mx-0.5 h-6 border-l border-slate-300" aria-hidden="true" />
                      {[
                        ['bold', 'Bold', Bold], ['italic', 'Italic', Italic], ['underline', 'Underline', Underline], ['strikeThrough', 'Strikethrough', Strikethrough],
                        ['insertUnorderedList', 'Bulleted list', List], ['insertOrderedList', 'Numbered list', ListOrdered],
                        ['justifyLeft', 'Align left', AlignLeft], ['justifyCenter', 'Align center', AlignCenter], ['justifyRight', 'Align right', AlignRight],
                        ['undo', 'Undo', Undo2], ['redo', 'Redo', Redo2], ['removeFormat', 'Clear selected formatting', RemoveFormatting],
                      ].map(([command, label, ToolIcon]) => <button key={command} type="button" aria-label={label} title={label} onMouseDown={preserveNoteSelectionOnToolbar} onClick={() => runNoteEditorCommand(command)} className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-200"><ToolIcon size={15} /></button>)}
                      <label title="Text color" className="inline-flex h-8 w-9 cursor-pointer items-center justify-center gap-0.5 rounded border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-200">
                        A<input aria-label="Text color" type="color" defaultValue="#1e293b" onMouseDown={rememberNoteEditorSelection} onChange={event => runNoteEditorCommand('foreColor', event.target.value)} className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0" />
                      </label>
                      <label title="Highlight color" className="inline-flex h-8 w-9 cursor-pointer items-center justify-center rounded border border-slate-300 bg-white hover:bg-slate-200">
                        <span className="bg-yellow-200 px-1 text-xs font-bold text-slate-700">A</span><input aria-label="Highlight color" type="color" defaultValue="#fef08a" onMouseDown={rememberNoteEditorSelection} onChange={event => runNoteEditorCommand('hiliteColor', event.target.value)} className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0" />
                      </label>
                      <button type="button" aria-label="Insert link" title="Insert link" onMouseDown={preserveNoteSelectionOnToolbar} onClick={insertNoteLink} className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-200"><Link2 size={15} /></button>
                      <button type="button" aria-label="Remove link" title="Remove link" onMouseDown={preserveNoteSelectionOnToolbar} onClick={() => runNoteEditorCommand('unlink')} className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-200"><Link2 size={15} className="opacity-50" /></button>
                      <button type="button" aria-label="Clear all note text" title="Clear all note text" onMouseDown={preserveNoteSelectionOnToolbar} onClick={() => { if (noteEditorRef.current) noteEditorRef.current.innerHTML = ''; setNoteBody(''); noteEditorSelectionRef.current = null; }} className="inline-flex h-8 items-center justify-center rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50">Clear</button>
                    </div>

                    <div className="relative">
                      <div
                        id="note-textarea"
                        ref={noteEditorRef}
                        contentEditable
                        role="textbox"
                        aria-label="Note details"
                        aria-multiline="true"
                        suppressContentEditableWarning
                        onInput={syncNoteEditorValue}
                        onKeyUp={rememberNoteEditorSelection}
                        onMouseUp={rememberNoteEditorSelection}
                        onBlur={rememberNoteEditorSelection}
                        onPaste={event => {
                          event.preventDefault();
                          document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
                          syncNoteEditorValue();
                        }}
                        className="h-[66vh] min-h-[360px] max-h-[620px] w-full resize-y overflow-y-auto p-3 text-sm leading-relaxed text-slate-800 focus:outline-none [&_blockquote]:border-l-2 [&_blockquote]:border-slate-300 [&_blockquote]:pl-3 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:text-xl [&_h2]:font-bold [&_h3]:text-lg [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_pre]:rounded [&_pre]:bg-slate-100 [&_pre]:p-2 [&_ul]:list-disc [&_ul]:pl-6"
                      />
                      {!getNotePlainText(noteBody) && <span className="pointer-events-none absolute left-3 top-3 text-sm text-slate-400">Enter your notes details here...</span>}
                    </div>
                  </div>
                </div>

                {/* Send checklists */}
                <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Notification Options</h4>

                  <label className="flex items-center space-x-3 cursor-pointer text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={sendToClient}
                      onChange={e => setSendToClient(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600 border-slate-300 focus:ring-indigo-500"
                    />
                    <span>Send Notes to Client</span>
                  </label>

                  <label className="flex items-center space-x-3 cursor-pointer text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={sendToAssigned}
                      onChange={e => setSendToAssigned(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600 border-slate-300 focus:ring-indigo-500"
                    />
                    <span>Send Notes to Lead Assigned User <strong className="text-slate-900">[{lead.ownerName || 'Unassigned'}]</strong></span>
                  </label>

                  <label className="flex items-center space-x-3 cursor-pointer text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={sendToStaff}
                      onChange={e => setSendToStaff(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600 border-slate-300 focus:ring-indigo-500"
                    />
                    <span>Send Notes to Staff Members</span>
                  </label>

                  <div className="space-y-2">
                    <label className="flex items-center space-x-3 cursor-pointer text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={sendToOthers}
                        onChange={e => setSendToOthers(e.target.checked)}
                        className="w-4 h-4 rounded text-indigo-600 border-slate-300 focus:ring-indigo-500"
                      />
                      <span>Send Notes to Others / Custom Emails</span>
                    </label>

                    {sendToOthers && (
                      <input
                        type="text"
                        placeholder="recipient1@email.com, recipient2@email.com"
                        value={othersEmails}
                        onChange={e => setOthersEmails(e.target.value)}
                        className="mt-1 w-full text-xs border border-slate-300 rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
                      />
                    )}
                  </div>
                </div>

                {/* Attachment upload dropzone */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide">Include Attachment</label>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-300 hover:border-indigo-500 rounded-xl p-6 text-center cursor-pointer bg-slate-50/50 hover:bg-slate-50 transition-all flex flex-col items-center justify-center space-y-2"
                  >
                    <UploadCloud className="w-8 h-8 text-slate-400" />
                    <div>
                      <p className="text-xs font-bold text-slate-600">Drop File Here</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">Maximum size: 2MB</p>
                    </div>
                    <button
                      type="button"
                      className="text-xs font-bold bg-white border border-slate-300 hover:bg-slate-50 text-indigo-600 px-3 py-1.5 rounded-lg shadow-sm"
                    >
                      Choose file
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={handleFileChange}
                    />
                  </div>

                  {fileError && <p className="text-xs text-red-500 font-semibold">{fileError}</p>}
                  {selectedFile && (
                    <div className="p-2 bg-indigo-50 border border-indigo-200 rounded-lg flex items-center justify-between">
                      <span className="text-xs font-bold text-indigo-900 truncate max-w-[400px]">{selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)</span>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setSelectedFile(null); }}
                        className="text-red-500 text-xs font-bold hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

              </div>

              {/* Action buttons */}
              <div className="flex flex-col gap-2 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end sm:gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddNoteModal(false)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 sm:w-auto sm:min-w-32"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingNote || !getNotePlainText(noteBody)}
                  className="w-full rounded-xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50 sm:w-auto sm:min-w-36"
                >
                  {isSavingNote ? 'Saving note...' : 'Save'}
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* ─── CALCULATOR INTERACTIVE MODALS ────────────────────────────────────────── */}
      {activeCalculator && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className={`bg-white rounded-2xl border border-slate-200 ${calculatorCountry === 'AUSTRALIA' ? 'max-w-2xl max-h-[90vh] overflow-y-auto' : 'max-w-md'} w-full shadow-2xl p-6 relative animate-fade-in`}>
            <button
              onClick={() => setActiveCalculator(null)}
              className="absolute right-4 top-4 p-1 rounded-lg border hover:bg-slate-50 text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Calculator 1: Points Calculator */}
            {calculatorCountry === 'AUSTRALIA' && <AustraliaCalculators type={activeCalculator} />}
            {calculatorCountry === 'CANADA' && activeCalculator === 'points' && (
              <div className="space-y-4">
                <div className="flex items-center space-x-2 border-b pb-2">
                  <Calculator className="w-5 h-5 text-indigo-600" />
                  <h3 className="font-extrabold text-slate-800 text-md uppercase">CRS Point Calculator</h3>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Age of Principal Applicant</label>
                    <select value={crsAge} onChange={e => setCrsAge(e.target.value)} className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white">
                      <option value="18-20">18-20 years</option>
                      <option value="21-29">21-29 years (Max points)</option>
                      <option value="30">30 years</option>
                      <option value="35">35 years</option>
                      <option value="40">40 years</option>
                      <option value="45+">45+ years</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Level of Education</label>
                    <select value={crsEducation} onChange={e => setCrsEducation(e.target.value)} className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white">
                      <option value="Secondary">Secondary School Diploma</option>
                      <option value="Bachelors">Bachelors Degree (3 years+)</option>
                      <option value="Double">Two or more credentials</option>
                      <option value="Masters">Masters Degree</option>
                      <option value="PhD">Doctoral / Ph.D.</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Language Proficiency (IELTS/PTE CLB)</label>
                    <select value={crsLanguage} onChange={e => setCrsLanguage(e.target.value)} className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white">
                      <option value="CLB7">CLB 7 (IELTS 6.0 each)</option>
                      <option value="CLB8">CLB 8 (IELTS 6.5 each)</option>
                      <option value="CLB9">CLB 9 (IELTS 8,7,7,7)</option>
                      <option value="CLB10">CLB 10 (IELTS 8.5+)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Foreign Work Experience</label>
                    <select value={crsExperience} onChange={e => setCrsExperience(e.target.value)} className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white">
                      <option value="None">None / Less than 1 year</option>
                      <option value="1year">1 year</option>
                      <option value="2years">2 years</option>
                      <option value="3years">3+ years</option>
                    </select>
                  </div>
                </div>

                <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 text-center mt-4">
                  <span className="block text-xs font-bold text-slate-500 uppercase">Estimated CRS Score</span>
                  <strong className="text-3xl font-black text-indigo-700">{calculatedPoints}</strong>
                  <span className="block text-[10px] text-slate-400 font-semibold mt-1">Based on Express Entry standard scoring matrix.</span>
                </div>
              </div>
            )}

            {/* Calculator 2: Fund Summary */}
            {calculatorCountry === 'CANADA' && activeCalculator === 'funds' && (
              <div className="space-y-4">
                <div className="flex items-center space-x-2 border-b pb-2">
                  <DollarSign className="w-5 h-5 text-indigo-600" />
                  <h3 className="font-extrabold text-slate-800 text-md uppercase">Funds Requirement Calculator</h3>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Tuition Fees ($ / Year)</label>
                    <input
                      type="number"
                      value={fundTuition}
                      onChange={e => setFundTuition(e.target.value)}
                      className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Living Expenses ($ / Year)</label>
                    <input
                      type="number"
                      value={fundLiving}
                      onChange={e => setFundLiving(e.target.value)}
                      className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Travel & Miscellaneous ($)</label>
                    <input
                      type="number"
                      value={fundTravel}
                      onChange={e => setFundTravel(e.target.value)}
                      className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white"
                    />
                  </div>
                </div>

                <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 text-center mt-4">
                  <span className="block text-xs font-bold text-slate-500 uppercase">Total Funds Required</span>
                  <strong className="text-3xl font-black text-emerald-700">${calculatedFunds.toLocaleString()}</strong>
                  <span className="block text-[10px] text-slate-400 font-semibold mt-1">Estimations based on typical student visa requirements.</span>
                </div>
              </div>
            )}

            {/* Calculator 3: Visa Fee Calculator */}
            {calculatorCountry === 'CANADA' && activeCalculator === 'visa' && (
              <div className="space-y-4">
                <div className="flex items-center space-x-2 border-b pb-2">
                  <Calculator className="w-5 h-5 text-indigo-600" />
                  <h3 className="font-extrabold text-slate-800 text-md uppercase">VISA Fee Calculator</h3>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Visa Category</label>
                    <select value={visaCategory} onChange={e => setVisaCategory(e.target.value)} className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white">
                      <option value="Student">Student Visa ($150)</option>
                      <option value="Visitor">Visitor Visa ($100)</option>
                      <option value="Work">Work Permit ($155)</option>
                      <option value="PR">PR Express Entry ($850)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Number of Applicants</label>
                    <input
                      type="number"
                      min="1"
                      value={visaApplicantsCount}
                      onChange={e => setVisaApplicantsCount(e.target.value)}
                      className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white"
                    />
                  </div>
                </div>

                <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-center mt-4">
                  <span className="block text-xs font-bold text-slate-500 uppercase">Estimated Total Fee</span>
                  <strong className="text-3xl font-black text-blue-700">${calculatedVisaFee}</strong>
                  <span className="block text-[10px] text-slate-400 font-semibold mt-1">Includes Govt visa processing fees + standard biometrics fee ($85).</span>
                </div>
              </div>
            )}

            <button
              onClick={() => setActiveCalculator(null)}
              className="w-full mt-4 py-2.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700 font-bold text-xs shadow-sm transition-all"
            >
              Close Calculator
            </button>
          </div>
        </div>
      )}

      {/* ─── CREATE CASE MODAL ────────────────────────────────────────── */}
      {isCreateCaseModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-100 flex flex-col animate-scale-up">

            {/* Header */}
            <div className="px-6 py-5 border-b border-slate-200 flex justify-between items-center bg-[#FAF8F5]">
              <div className="flex items-center space-x-2">
                <Briefcase className="w-5 h-5 text-indigo-600" />
                <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight">Create Immigration Case</h3>
              </div>
              <button
                onClick={() => setIsCreateCaseModalOpen(false)}
                className="p-1 rounded-lg border border-slate-350 bg-white hover:bg-slate-50 text-slate-600 transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleCreateCase} className="p-6 space-y-6">
              {/* Visa Type */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide">Visa Type</label>
                <select
                  value={caseVisaType}
                  onChange={(e) => setCaseVisaType(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  required
                >
                  <option value="Student">Student Visa</option>
                  <option value="Visitor">Visitor Visa</option>
                  <option value="Work">Work Visa</option>
                  <option value="PR">PR / Express Entry</option>
                </select>
              </div>

              {/* Target Country */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide">Target Country</label>
                <select
                  value={caseTargetCountry}
                  onChange={(e) => setCaseTargetCountry(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  required
                >
                  <option value="Canada">Canada</option>
                  <option value="UK">United Kingdom</option>
                  <option value="Australia">Australia</option>
                  <option value="USA">United States</option>
                  <option value="New Zealand">New Zealand</option>
                  <option value="Germany">Germany</option>
                </select>
              </div>

              {/* Product Line */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide">Product Line (Code)</label>
                <input
                  type="text"
                  value={caseProductLine}
                  onChange={(e) => setCaseProductLine(e.target.value)}
                  placeholder="e.g. CANADA, UK, AUS"
                  className="w-full text-sm border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  required
                />
              </div>

              {/* Visa Template */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide">Document Checklist Template</label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                >
                  <option value="">Default Checklist (Auto-generated based on Visa Type)</option>
                  {templates.map(t => (
                    <option key={t._id} value={t._id}>
                      {t.name || `Template ${t._id.substring(0, 8)}`} ({t.documentRequirements?.length || 0} docs)
                    </option>
                  ))}
                </select>
              </div>

              {/* Footer Buttons */}
              <div className="flex space-x-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateCaseModalOpen(false)}
                  className="flex-1 py-3 px-4 rounded-xl border border-slate-200 font-bold text-sm text-slate-600 bg-white hover:bg-slate-50 transition-all text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createCaseLoading}
                  className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md transition-all flex items-center justify-center"
                >
                  {createCaseLoading ? (
                    <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                  ) : (
                    'Create Case'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── FOLLOW UP / ACTIVITY MODAL ────────────────────────────────────────── */}
      <FollowUpModal
        isOpen={followUpModalOpen}
        onClose={() => setFollowUpModalOpen(false)}
        leadId={id}
        serviceIndex={activeServiceIndex}
        onSuccess={() => fetchData()}
      />

      {/* ─── ADD SERVICES DRAWER (Right Aligned) ────────────────────────── */}
      {showAddServiceDrawer && (
        <div className="fixed inset-x-0 bottom-0 top-[60px] z-[100] flex justify-end bg-slate-900/45 backdrop-blur-sm transition-opacity">
          <div className="flex h-full w-full max-w-md transform flex-col border-l border-slate-200 bg-white shadow-2xl transition-transform animate-slide-in-right animate-duration-300">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-white to-indigo-50/70 px-6 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
                  <Briefcase className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900">Add Services</h2>
                  <p className="mt-0.5 text-xs text-slate-500">Choose a service and assign an active user</p>
                </div>
              </div>
              <button
                onClick={() => setShowAddServiceDrawer(false)}
                className="ml-3 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close add services"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <form id="add-service-form" onSubmit={handleAddServiceSave} className="space-y-5">
                {/* Service Type */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    <span className="text-red-500 mr-0.5">*</span>Service Type
                  </label>
                  <select
                    value={serviceType}
                    onChange={(e) => {
                      const nextServiceType = e.target.value;
                      setServiceType(nextServiceType);
                      setSelectedEnglishExam('');
                      setEnglishExamCountry('');
                      setSelectedAdmissionCourse('');
                      setSelectedAdmissionSubCourse('');
                      setAdmissionCountry('');
                      setSkillsAssessmentBody('');
                      setWorkPermitType('');
                      if (nextServiceType !== 'TRA') {
                        setServiceTraId('');
                        setServiceTraPassword('');
                        setServiceTraSecurityQA([{ question: '', answer: '', custom: false }]);
                      }
                      setSelectedService('');
                      setServiceSearch('');
                    }}
                    className="w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white"
                    required
                  >
                    <option value="">Select Service Type</option>
                    <option value="Student Visa">Student Visa</option>
                    <option value="Visitor Visa">Visitor Visa</option>
                    <option value="PR Visa">PR Visa</option>
                    <option value="Work Permit">Work Permit</option>
                    <option value="TRA">Skills assessment</option>
                    <option value="English Exams">English Exams</option>
                    <option value="Admission">Admission</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                {serviceType === 'TRA' && <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-500">
                    <span className="mr-0.5 text-red-500">*</span>Skills assessment body
                  </label>
                  <select
                    value={skillsAssessmentBody}
                    onChange={event => {
                      setSkillsAssessmentBody(event.target.value);
                      setSelectedService('');
                      setServiceSearch('');
                      setServiceTraId('');
                      setServiceTraPassword('');
                      setServiceTraSecurityQA([{ question: '', answer: '', custom: false }]);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500"
                    required
                  >
                    <option value="">Select skills assessment body</option>
                    {SKILLS_ASSESSMENT_BODIES.map(body => <option key={body} value={body}>{body}</option>)}
                  </select>
                </div>}

                {serviceType === 'TRA' && skillsAssessmentBody && <div className="space-y-4 rounded-lg border border-indigo-100 bg-indigo-50/40 p-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-600">{isTraAssessmentBody(skillsAssessmentBody) ? 'Username / TRA ID' : 'Assessment ID'}<input type="text" value={serviceTraId} onChange={event => setServiceTraId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" autoComplete="off" /></label>
                    <label className="block text-xs font-semibold text-slate-600">{isTraAssessmentBody(skillsAssessmentBody) ? 'TRA Password' : 'Assessment Password'}<input type="password" value={serviceTraPassword} onChange={event => setServiceTraPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" autoComplete="new-password" /></label>
                  </div>
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-slate-600">Security Question &amp; Answer</p>
                    {serviceTraSecurityQA.map((row, index) => <div key={index} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                      <div><label className="block text-xs font-semibold text-slate-600">Security Question</label><select value={row.custom || (row.question && !TRA_SECURITY_QUESTIONS.includes(row.question)) ? 'Other' : row.question} onChange={event => { const value = event.target.value; setServiceTraSecurityQA(current => current.map((item, rowIndex) => rowIndex === index ? (value === 'Other' ? { ...item, question: TRA_SECURITY_QUESTIONS.includes(item.question) ? '' : item.question, custom: true } : { ...item, question: value, custom: false }) : item)); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="">Select Security Question</option>{TRA_SECURITY_QUESTIONS.map(question => <option key={question} value={question}>{question}</option>)}<option value="Other">Write my own question…</option></select>{(row.custom || (row.question && !TRA_SECURITY_QUESTIONS.includes(row.question))) && <input type="text" value={row.question} onChange={event => setServiceTraSecurityQA(current => current.map((item, rowIndex) => rowIndex === index ? { ...item, question: event.target.value, custom: true } : item))} placeholder="Type your security question" className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm" />}</div>
                      <label className="block text-xs font-semibold text-slate-600">Security Answer<input type="text" value={row.answer} onChange={event => setServiceTraSecurityQA(current => current.map((item, rowIndex) => rowIndex === index ? { ...item, answer: event.target.value } : item))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
                      {serviceTraSecurityQA.length > 1 && <button type="button" onClick={() => setServiceTraSecurityQA(current => current.filter((_, rowIndex) => rowIndex !== index))} className="mb-1 rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50" aria-label="Remove security question and answer"><X className="h-4 w-4" /></button>}
                    </div>)}
                    <button type="button" onClick={() => setServiceTraSecurityQA(current => [...current, { question: '', answer: '', custom: false }])} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"><Plus className="h-4 w-4" /> Add security Q&amp;A</button>
                  </div>
                </div>}

                {/* Service */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    <span className="text-red-500 mr-0.5">*</span>Service
                  </label>
                  {serviceType === 'Other' ? (
                    <input
                      type="text"
                      aria-label="Enter service name"
                      placeholder="Type service name..."
                      value={selectedService}
                      onChange={(e) => setSelectedService(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                      required
                    />
                  ) : serviceType === 'Admission' ? (
                    <div className="space-y-3">
                      <select
                        value={selectedAdmissionCourse}
                        onChange={event => {
                          setSelectedAdmissionCourse(event.target.value);
                          setSelectedAdmissionSubCourse('');
                        }}
                        aria-label="Select admission course level"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500"
                        required
                      >
                        <option value="">Select Admission Course Level</option>
                        {ADMISSION_COURSE_LEVELS.map(level => <option key={level} value={level}>{level}</option>)}
                      </select>
                      {getAdmissionSubCourses(selectedAdmissionCourse).length > 0 && <select
                        value={selectedAdmissionSubCourse}
                        onChange={event => setSelectedAdmissionSubCourse(event.target.value)}
                        aria-label="Select admission sub-course"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500"
                        required
                      >
                        <option value="">Select Sub-course</option>
                        {getAdmissionSubCourses(selectedAdmissionCourse).map(course => <option key={course} value={course}>{course}</option>)}
                      </select>}
                      <label className="block text-xs font-semibold text-slate-500">
                        <span className="mr-0.5 text-red-500">*</span>Country
                        <select
                          value={admissionCountry}
                          onChange={event => setAdmissionCountry(event.target.value)}
                          aria-label="Select country"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500"
                          required
                        >
                          <option value="">Select Country</option>
                          {[...new Map([...defaultCountries, ...countriesList].map(country => [country.code, country])).values()]
                            .sort((a, b) => a.name.localeCompare(b.name))
                            .map(country => <option key={country.code} value={country.name}>{country.name}</option>)}
                        </select>
                      </label>
                    </div>
                  ) : serviceType === 'English Exams' ? (
                    <div className="space-y-3">
                      <select
                        value={selectedEnglishExam}
                        onChange={event => setSelectedEnglishExam(event.target.value)}
                        aria-label="Select English exam"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500"
                        required
                      >
                        <option value="">Select English Exam</option>
                        {ENGLISH_EXAMS.map(option => <option key={option} value={option}>{option}</option>)}
                      </select>
                      <label className="block text-xs font-semibold text-slate-500">
                        <span className="mr-0.5 text-red-500">*</span>Country
                        <select
                          value={englishExamCountry}
                          onChange={event => setEnglishExamCountry(event.target.value)}
                          aria-label="Select country"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500"
                          required
                        >
                          <option value="">Select Country</option>
                          {[...new Map([...defaultCountries, ...countriesList].map(country => [country.code, country])).values()]
                            .sort((a, b) => a.name.localeCompare(b.name))
                            .map(country => <option key={country.code} value={country.name}>{country.name}</option>)}
                        </select>
                      </label>
                    </div>
                  ) : (
                    <>
                      <input
                        type="search"
                        aria-label="Search service country"
                        placeholder="Search country..."
                        value={serviceSearch}
                        onChange={(e) => handleServiceSearch(e.target.value)}
                        disabled={!serviceType}
                        className="mb-2 w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 disabled:bg-slate-50"
                      />
                      <select
                        value={selectedService}
                        onChange={(e) => setSelectedService(e.target.value)}
                        disabled={!serviceType}
                        className="w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white disabled:bg-slate-50 disabled:text-slate-400"
                        required
                      >
                        <option value="">{serviceType === 'TRA' && !skillsAssessmentBody ? 'Select an assessment body first' : getServiceOptions().length ? (serviceType === 'TRA' ? 'Select Country' : 'Select Service') : 'No countries found'}</option>
                        {getServiceOptions().map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      {serviceType === 'Work Permit' && selectedService && <label className="mt-3 block text-xs font-semibold text-slate-500">
                        Work Permit Type
                        <input
                          type="text"
                          value={workPermitType}
                          onChange={event => setWorkPermitType(event.target.value)}
                          placeholder="Enter work permit type"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500"
                        />
                      </label>}
                    </>
                  )}
                </div>

                {/* User AssignTo */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    <span className="text-red-500 mr-0.5">*</span>User
                  </label>
                  <select
                    value={assigneeUser}
                    onChange={(e) => setAssigneeUser(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white"
                    disabled={loadingUsers || usersList.length === 0}
                    required
                  >
                    <option value="">{loadingUsers ? 'Loading users...' : usersList.length ? 'Select User' : 'No active users available'}</option>
                    {usersList.map((usr) => (
                      <option key={usr._id} value={usr._id}>
                        {usr.name || usr.email || 'User'}
                      </option>
                    ))}
                  </select>
                  {usersLoadError
                    ? <p role="status" className="mt-1.5 text-[11px] text-amber-700">{usersLoadError}</p>
                    : <p className="mt-1.5 text-[11px] text-slate-400">Active users are listed across all roles available in your access scope.</p>}
                </div>

                {/* Followup Type */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Followup Type
                  </label>
                  <select
                    value={followupType}
                    onChange={(e) => setFollowupType(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white"
                  >
                    <option value="">Select Followup Type</option>
                    <option value="Call">Call</option>
                    <option value="Meeting">Meeting</option>
                    <option value="SMS">SMS</option>
                    <option value="Email">Email</option>
                    <option value="WhatsApp">WhatsApp</option>
                  </select>
                </div>

                {/* Checkboxes: Email and SMS */}
                <div className="flex items-center space-x-6 pt-2">
                  <label className="flex items-center space-x-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendEmail}
                      onChange={(e) => setSendEmail(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                    />
                    <span>Send Email ?</span>
                  </label>
                  <label className="flex items-center space-x-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendSms}
                      onChange={(e) => setSendSms(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                    />
                    <span>Send SMS ?</span>
                  </label>
                </div>

                {/* Comments */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Comments
                  </label>
                  <textarea
                    value={drawerComments}
                    onChange={(e) => setDrawerComments(e.target.value)}
                    rows={4}
                    className="w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white"
                    placeholder="Enter service details / comments"
                  />
                </div>
              </form>
            </div>

            {/* Footer */}
            <div className="p-6 bg-white border-t border-slate-200 flex justify-end space-x-3">
              <button
                type="submit"
                form="add-service-form"
                className="px-6 py-2.5 bg-[#6366F1] text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setShowAddServiceDrawer(false)}
                className="px-6 py-2.5 border border-red-200 text-red-500 rounded-lg text-sm font-semibold hover:bg-red-50 transition-colors bg-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── CONFIRMATION OF DUPLICATE SERVICE MODAL (Centered) ────────────────────────── */}
      {showDuplicateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-100 flex flex-col animate-scale-up">
            {/* Header */}
            <div className="px-6 py-4 bg-[#F3EEFD] border-b border-[#E9E1F9] flex justify-between items-center">
              <h3 className="text-base font-bold text-slate-800 tracking-tight">Add service to this lead</h3>
              <button
                onClick={() => setShowDuplicateModal(false)}
                className="p-1 rounded-full text-slate-450 hover:text-slate-600 hover:bg-slate-200 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4">
              <p className="text-sm font-semibold text-slate-600">
                Related client records were found in the following branches.
              </p>

              {/* Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl shadow-sm">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-[#FAF9FC]">
                    <tr>
                      <th className="px-4 py-3 text-left font-bold text-slate-700 uppercase tracking-wider">No.</th>
                      <th className="px-4 py-3 text-left font-bold text-slate-700 uppercase tracking-wider">BranchName</th>
                      <th className="px-4 py-3 text-left font-bold text-slate-700 uppercase tracking-wider">LeadCode</th>
                      <th className="px-4 py-3 text-left font-bold text-slate-700 uppercase tracking-wider">Created Date</th>
                      <th className="px-4 py-3 text-left font-bold text-slate-700 uppercase tracking-wider">Service</th>
                      <th className="px-4 py-3 text-left font-bold text-slate-700 uppercase tracking-wider">Assignee</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-slate-150 text-slate-600">
                    {duplicateLeads.map((dup, index) => (
                      <tr key={dup.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-2.5">{index + 1}</td>
                        <td className="px-4 py-2.5">{dup.branchName}</td>
                        <td className="px-4 py-2.5 font-semibold text-[#6366F1]">{dup.leadCode}</td>
                        <td className="px-4 py-2.5">
                          {dup.createdAt ? format(new Date(dup.createdAt), 'dd-MMM-yyyy HH:mm') : 'N/A'}
                        </td>
                        <td className="px-4 py-2.5">
                          {serviceLabels[dup.service] || dup.service}
                        </td>
                        <td className="px-4 py-2.5">{dup.assigneeName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pt-2 text-sm font-semibold text-slate-700">
                Continuing adds this service to the current lead instead of creating another lead. Continue?
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-[#FAF9FC] border-t border-slate-150 flex justify-start space-x-3">
              <button
                onClick={executeDuplication}
                className="inline-flex items-center px-6 py-2 bg-[#6366F1] hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold shadow-sm transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4 mr-2" />
                Add to this lead
              </button>
              <button
                onClick={() => setShowDuplicateModal(false)}
                className="inline-flex items-center px-6 py-2 border border-red-200 bg-white hover:bg-red-50 text-red-500 rounded-lg text-sm font-semibold transition-colors cursor-pointer"
              >
                <X className="w-4 h-4 mr-2" />
                No
              </button>
            </div>
          </div>
        </div>
      )}

      <ManualAgreementSignatureModal
        open={!!manualSigningKind}
        kind={manualSigningKind}
        country={clientAddressCountry(lead)}
        clientName={lead?.fullName || `${lead?.firstName || ''} ${lead?.lastName || ''}`.trim() || 'Client'}
        consultantName={user?.name || user?.email || 'Pangaea Pathways'}
        onClose={() => setManualSigningKind('')}
        onSubmit={completeManualAgreementSigning}
      />

      {signedPdfPreview && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) closeSignedPdfPreview(); }}>
          <section className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-label="Signed agreement PDF">
            <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6">
              <div className="min-w-0">
                <h2 className="truncate text-base font-bold text-slate-900">Signed agreement PDF</h2>
                <p className="truncate text-xs text-slate-500">{signedPdfPreview.name}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {signedPdfPreview.url && <a href={signedPdfPreview.url} download={signedPdfPreview.name || 'signed-agreement.pdf'} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={15} /> Download</a>}
                <button type="button" onClick={closeSignedPdfPreview} aria-label="Close signed PDF preview" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
              </div>
            </header>
            <div className="min-h-0 flex-1 bg-slate-100">
              {signedPdfPreview.loading && <div className="flex h-full items-center justify-center text-sm text-slate-600">Opening signed PDF...</div>}
              {signedPdfPreview.error && <div className="m-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{signedPdfPreview.error}</div>}
              {signedPdfPreview.url && <iframe title="Signed agreement PDF preview" src={signedPdfPreview.url} className="h-full w-full border-0" />}
            </div>
          </section>
        </div>
      )}

    </div>
  );
}
