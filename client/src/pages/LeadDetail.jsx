import React, { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import {
  Mail, Phone, Briefcase, FileText, Activity, MapPin,
  Edit2, Check, X, Search, Plus, Calendar, User, Users,
  Info, HelpCircle, DollarSign, Calculator, Lock, Trash2,
  ArrowLeft, ArrowUpRight, Share2, UploadCloud, FileDown,
  Download, Award, GraduationCap, Folder, MessageSquare, Clock, Eye
} from 'lucide-react';
import FollowUpModal from '../components/FollowUpModal';
import AustraliaCalculators from '../components/AustraliaCalculators';
import { loadDigioSdk } from '../lib/digio';
import { countries as defaultCountries } from '../lib/countries';
import { AU_SKILLS_ASSESSMENTS } from '../lib/auSkillsAssessments';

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

const serviceLabels = {
  CANADA: 'Canada Student Visa',
  USA: 'USA Student Visa',
  UK: 'UK Student Visa',
  EUROPE: 'Europe Work Permit',
  AUSTRALIA: 'Australia Student Visa',
  OTHER: 'Other Visa Service'
};

const getRelatedLeadServiceLabel = (relatedLead) => {
  const service = relatedLead.services?.[0] || {};
  const productLine = relatedLead.productLine || service.productLine;
  const country = ({ CANADA: 'Canada', USA: 'USA', UK: 'UK', EUROPE: 'Europe', AUSTRALIA: 'Australia' })[productLine];
  const customName = relatedLead.customServiceName || service.customServiceName;
  const visaType = relatedLead.preferredVisa || relatedLead.serviceType || service.serviceType;
  const visaTypeLabel = ({ Student: 'Student Visa', Visitor: 'Visitor Visa', PR: 'PR Visa' })[visaType] || visaType;

  if (customName) return country ? `${customName} - (${country})` : customName;
  if (visaTypeLabel) return country ? `${country} ${visaTypeLabel}` : visaTypeLabel;
  return serviceLabels[productLine] || productLine || 'Unknown Service';
};

const TRA_PROGRESS_STEPS = [
  { code: 'PSA', title: 'Provisional Skills Assessment' },
  { code: 'JRE', title: 'Job Ready Employment' },
  { code: 'JRWA', title: 'Workplace Assessment' },
  { code: 'JRFA', title: 'Final Assessment' },
];

const TRA_STAGE_FACTORS = {
  PSA: [
    { code: 'APPLICATION_SUBMITTED', name: 'Application Submitted', statuses: ['Pending', 'Applied'], completedStatus: 'Applied' },
    { code: 'OUTCOME_RECEIVED', name: 'Outcome Received', statuses: ['Pending', 'Received'], completedStatus: 'Received' },
  ],
  JRE: [
    { code: 'APPLICATION_SUBMITTED', name: 'Application Submitted', statuses: ['Pending', 'Applied'], completedStatus: 'Applied' },
    { code: 'EMPLOYMENT_EVIDENCE', name: 'Employment Evidence (SPR / EVR / ECF)', statuses: ['Pending', 'Submitted'], completedStatus: 'Submitted' },
    { code: 'REGISTRATION_APPROVED', name: 'Registration Approved / JRE Start Date', statuses: ['Pending', 'Received'], completedStatus: 'Received' },
  ],
};
const TRA_STAGE_DOCUMENTS = {
  PSA: ['PSA', 'EVR', 'SPR', 'ECF', 'JRWA'],
  JRE: ['EVR', 'SPR', 'ECF'],
  JRWA: ['JRWA'],
  JRFA: [],
};

export default function LeadDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, canEditLeads, isCEO } = useAuth();


  const [lead, setLead] = useState(null);
  const [cases, setCases] = useState([]);
  const [activities, setActivities] = useState([]);
  const [selectedTraStage, setSelectedTraStage] = useState('PSA');
  const [documents, setDocuments] = useState([]);
  const [signingKind, setSigningKind] = useState('');
  const [preparingAgreements, setPreparingAgreements] = useState(false);
  const [agreementPayment, setAgreementPayment] = useState({
    tokenAmount: '', tokenDueDate: '', visaGrantAmount: '', visaGrantDueDate: '',
    paymentCurrency: '', remainingAmount: '', remainingDueDate: '',
  });
  const [notes, setNotes] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingTraStep, setSavingTraStep] = useState(false);
  const [traFactorDrafts, setTraFactorDrafts] = useState({});
  const [editingTraFactors, setEditingTraFactors] = useState({});
  const [quickTraUpdate, setQuickTraUpdate] = useState({ stage: 'PSA', factorCode: 'APPLICATION_SUBMITTED', status: '', date: '' });
  const [traNoteDraft, setTraNoteDraft] = useState('');
  const [savingTraNote, setSavingTraNote] = useState(false);

  // Navigation tabs
  const [activeTab, setActiveTab] = useState('client-info');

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
  const [reminderItems, setReminderItems] = useState({ DOCUMENT_REMINDER: [], FEE_REMINDER: [] });
  const [reminderDraft, setReminderDraft] = useState('');
  const [feeReminderDetails, setFeeReminderDetails] = useState({});
  useEffect(() => {
    setReminderItems({ DOCUMENT_REMINDER: [], FEE_REMINDER: [] });
    setReminderDraft('');
    setFeeReminderDetails({});
    setReminderRecipient('');
  }, [id]);
  useEffect(() => {
    if (!lead) return;
    setQuickTraUpdate(previous => {
      const savedFactor = lead.traProgress?.find(step => step.code === previous.stage)?.factors?.find(factor => factor.code === previous.factorCode);
      return { ...previous, status: savedFactor?.status || '', date: savedFactor?.date || '' };
    });
  }, [lead]);
  const addReminderItem = (value) => {
    const item = value.trim();
    if (!item) return;
    setReminderItems(previous => ({ ...previous, [reminderType]: [...new Set([...previous[reminderType], item])].slice(0, 50) }));
    setReminderDraft('');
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
  const [selectedService, setSelectedService] = useState('');
  const [customServiceName, setCustomServiceName] = useState('');
  const [assessmentBody, setAssessmentBody] = useState('');
  const [mainAssessment, setMainAssessment] = useState('');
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
        lines: invoiceLines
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
      const invoicesRes = await axios.get(`/api/finance/invoices/lead/${id}`);
      setInvoices(invoicesRes.data);
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Failed to create invoice');
    } finally {
      setIsSavingInvoice(false);
    }
  };

  const openEditInvoice = (invoice) => {
    setEditingInvoice(invoice);
    setInvoiceDueDate(invoice.dueDate || '');
    setInvoiceCurrency(invoice.currency || 'INR');
    setInvoiceNotes(invoice.notes || '');
    setInvoiceLines(invoice.lines?.length ? invoice.lines.map(({ description, quantity, unitExGst, gstRatePct }) => ({ description, quantity, unitExGst, gstRatePct })) : [{ description: '', quantity: 1, unitExGst: 0, gstRatePct: 18 }]);
    setShowInvoiceModal(true);
  };

  const handleDeleteInvoice = async (invoice) => {
    if (!window.confirm(`Delete invoice ${invoice.number}? This cannot be undone.`)) return;
    try {
      await axios.delete(`/api/finance/invoices/${invoice._id}`);
      setInvoices((current) => current.filter((item) => item._id !== invoice._id));
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete invoice');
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
    setActiveInvoiceForPayment(invoice);
    const remaining = invoice.totalAmount - (invoice.paidAmount || 0);
    setPaymentAmount(remaining.toFixed(2));
    setPaymentMethod('Bank Transfer');
    setPaymentReference('');
    setShowPaymentModal(true);
  };

  const handleSavePayment = async (e) => {
    e.preventDefault();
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
      const invoicesRes = await axios.get(`/api/finance/invoices/lead/${id}`);
      setInvoices(invoicesRes.data);
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Failed to record payment');
    } finally {
      setIsSavingPayment(false);
    }
  };

  const leadEmailOptions = [
    ...(lead?.emailAddresses || []).map((entry) => entry.emailAddress),
    lead?.email,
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
        ...(isTraLead ? { traStage: selectedTraStage } : {}),
        feeDetails: reminderType === 'FEE_REMINDER' ? feeReminderDetails : undefined,
      });
      alert(`${reminderType === 'FEE_REMINDER' ? 'Fee' : 'Document'} reminder accepted for delivery to ${response.data.recipientEmail}.`);
    } catch (error) {
      alert(error.response?.data?.detail || 'Reminder email could not be sent.');
    } finally {
      setIsSendingReminder(false);
    }
  };

  const getServiceOptions = (search = serviceSearch) => {
    if (!serviceType) return [];
    const countryMap = new Map(defaultCountries.map(country => [country.code, country]));
    countriesList.forEach(country => countryMap.set(country.code, country));
    const legacyValues = { US: 'USA', GB: 'UK' };
    const options = [...countryMap.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(country => ({
        value: legacyValues[country.code] || country.name.toUpperCase(),
        label: `${country.name} ${serviceType}`,
        code: country.code,
      }));
    options.push({ value: 'EUROPE', label: `Europe ${serviceType}`, code: 'EU' });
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
    if (!serviceType || !selectedService || !assigneeUser ||
        (serviceType === 'Other' && !customServiceName.trim()) ||
        (serviceType === 'TRA' && !assessmentBody)) {
      alert('Please fill all required fields');
      return;
    }
    await executeDuplication();
  };

  const executeDuplication = async () => {
    try {
      const payload = {
        productLine: selectedService,
        serviceType,
        customServiceName: serviceType === 'Other' ? customServiceName.trim() : '',
        assessmentBody: serviceType === 'TRA' ? assessmentBody : '',
        mainAssessment: serviceType === 'TRA' ? mainAssessment : '',
        ownerId: assigneeUser,
        comments: drawerComments,
        followupType: followupType || null,
        sendEmail,
        sendSms,
      };

      setShowAddServiceDrawer(false);
      navigate('/leads/new', { state: { servicePrefill: { ...payload, relatedLeadId: lead?.relatedLeadId || id } } });
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Could not start a new lead for this service');
    }
  };

  useEffect(() => {
    fetchData();
  }, [id]);

  useEffect(() => {
    if (!lead?._id) return;
    const progress = Array.isArray(lead.traProgress) ? lead.traProgress : [];
    const firstIncompleteIndex = TRA_PROGRESS_STEPS.findIndex(step =>
      String(progress.find(item => item.code === step.code)?.status || '').toUpperCase() !== 'COMPLETED'
    );
    const stage = TRA_PROGRESS_STEPS[firstIncompleteIndex === -1 ? TRA_PROGRESS_STEPS.length - 1 : firstIncompleteIndex].code;
    setSelectedTraStage(stage);
    const firstFactorCode = TRA_STAGE_FACTORS[stage]?.[0]?.code;
    if (firstFactorCode) {
      const savedFactor = progress.find(item => item.code === stage)?.factors?.find(factor => factor.code === firstFactorCode);
      setQuickTraUpdate({ stage, factorCode: firstFactorCode, status: savedFactor?.status || '', date: savedFactor?.date || '' });
    }
  }, [id, lead?._id]);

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
    setLoadError('');
    try {
      const [leadRes, casesRes, actRes, docsRes, notesRes, usersRes, invoicesRes, countriesRes] = await Promise.all([
        axios.get(`/api/leads/${id}`).then(response => {
          setLead(response.data);
          return response;
        }),
        axios.get(`/api/cases/lead/${id}`),
        axios.get(`/api/activities/lead/${id}`),
        axios.get(`/api/documents/lead/${id}`),
        axios.get(`/api/leads/${id}/notes`),
        axios.get(`/api/users`),
        axios.get(`/api/finance/invoices/lead/${id}`),
        axios.get('/api/meta/countries').catch(err => {
          console.error("Could not fetch countries", err);
          return { data: [] };
        })
      ]);
      const fetchedLead = leadRes.data;
      if (fetchedLead) {
        if (!fetchedLead.firstName || !fetchedLead.lastName) {
          const nameParts = (fetchedLead.fullName || '').split(' ');
          fetchedLead.firstName = fetchedLead.firstName || nameParts[0] || '';
          fetchedLead.lastName = fetchedLead.lastName || nameParts.slice(1).join(' ') || '';
        }
      }
      setLead(fetchedLead);
      setAgreementPayment({
        tokenAmount: fetchedLead?.tokenAmount || '',
        tokenDueDate: fetchedLead?.tokenDueDate || '',
        visaGrantAmount: fetchedLead?.visaGrantAmount || '',
        visaGrantDueDate: fetchedLead?.visaGrantDueDate || '',
        paymentCurrency: fetchedLead?.paymentCurrency || '',
        remainingAmount: fetchedLead?.remainingAmount || '',
        remainingDueDate: fetchedLead?.remainingDueDate || '',
      });
      setCases(casesRes.data);
      setActivities(actRes.data);
      setDocuments(docsRes.data);
      setNotes(notesRes.data);
      // Only offer active accounts created through user management.
      // Bootstrap accounts have no creator and are not assignable here.
      setUsersList(usersRes.data.filter((usr) => usr.createdBy && usr.isActive !== false));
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
      let loadedSecondaryApplicants = leadRes.data.secondaryApplicants || [];
      if (loadedSecondaryApplicants.length === 0 && leadRes.data.secondaryRelationship) {
        loadedSecondaryApplicants = [{
          secondaryRelationship: leadRes.data.secondaryRelationship || '',
          secondaryFirstName: leadRes.data.secondaryFirstName || '',
          secondaryLastName: leadRes.data.secondaryLastName || '',
          secondaryDob: leadRes.data.secondaryDob || '',
          secondaryPassport: leadRes.data.secondaryPassport || '',
          secondaryContactCode: leadRes.data.secondaryContactCode || '+91',
          secondaryContactNumber: leadRes.data.secondaryContactNumber || '',
          secondaryEmail: leadRes.data.secondaryEmail || '',
          secondaryAddress: leadRes.data.secondaryAddress || ''
        }];
      }
      setSecondaryApplicants(loadedSecondaryApplicants);
    } catch (err) {
      console.error(err);
      setLoadError(err.response?.data?.detail || 'Unable to load the complete lead profile. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const refreshActivities = async () => {
    try {
      const response = await axios.get(`/api/activities/lead/${id}`);
      setActivities(response.data);
    } catch (error) {
      console.error('Could not refresh activity log', error);
    }
  };

  const handleCreateCase = async (e) => {
    e.preventDefault();
    setCreateCaseLoading(true);
    try {
      const payload = {
        clientId: id,
        visaTemplateId: selectedTemplateId || undefined,
        visaType: caseVisaType,
        targetCountry: caseTargetCountry,
        productLine: caseProductLine
      };

      await axios.post('/api/immigration/cases', payload);
      alert('Case created successfully!');

      // Reload cases list
      const casesRes = await axios.get(`/api/cases/lead/${id}`);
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

  const saveEditField = async (fieldName) => {
    try {
      let patchPayload = { [fieldName]: tempValue };

      // Keep fullName synced if editing firstName or lastName
      if (fieldName === 'firstName') {
        patchPayload.fullName = `${tempValue} ${lead.lastName || ''}`.trim();
      } else if (fieldName === 'lastName') {
        patchPayload.fullName = `${lead.firstName || ''} ${tempValue}`.trim();
      }

      await axios.patch(`/api/leads/${id}`, patchPayload);
      setLead(prev => ({
        ...prev,
        ...patchPayload
      }));
      if (isTraLead) await refreshActivities();
      setEditingField(null);
    } catch (err) {
      console.error(err);
      alert('Failed to save update');
    }
  };

  const completeTraStep = async (stepIndex, currentProgress) => {
    if (!canEditLeads || savingTraStep || stepIndex < 0) return;
    setSavingTraStep(true);
    const today = new Date().toISOString().slice(0, 10);
    const updatedProgress = TRA_PROGRESS_STEPS.map((step, index) => {
      const current = currentProgress[index];
      if (index < stepIndex) return current;
      if (index === stepIndex) {
        return { ...current, code: step.code, status: 'COMPLETED', startDate: current.startDate || today, endDate: today };
      }
      if (index === stepIndex + 1) {
        return { ...current, code: step.code, status: 'IN_PROGRESS', startDate: today, endDate: '' };
      }
      return { ...current, code: step.code, status: 'LOCKED', startDate: '', endDate: '' };
    });

    try {
      await axios.patch(`/api/leads/${id}`, { traProgress: updatedProgress });
      setLead(previous => ({ ...previous, traProgress: updatedProgress }));
      const step = TRA_PROGRESS_STEPS[stepIndex];
      try {
        await axios.post('/api/activities', { leadId: id, type: 'TRA_STAGE_UPDATE', traStage: step.code, body: `TRA stage ${step.title} marked completed: ${lead.fullName || 'Client'}` });
        await refreshActivities();
      } catch (error) {
        console.error('Could not record TRA stage activity', error);
      }
    } catch (error) {
      alert(error.response?.data?.detail || 'Could not update TRA progress.');
    } finally {
      setSavingTraStep(false);
    }
  };

  const updateTraFactor = async (stepCode, factorCode, updates, currentProgress) => {
    if (!canEditLeads || savingTraStep) return;
    const stepIndex = TRA_PROGRESS_STEPS.findIndex(step => step.code === stepCode);
    if (stepIndex < 0 || currentProgress[stepIndex]?.status === 'LOCKED') return;
    setSavingTraStep(true);
    const updatedProgress = currentProgress.map(step => step.code !== stepCode ? step : ({
      ...step,
      factors: (step.factors || []).map(factor => factor.code === factorCode ? { ...factor, ...updates } : factor),
    }));
    const currentStepIndex = updatedProgress.findIndex(step => step.code === stepCode);
    const currentStep = updatedProgress[currentStepIndex];
    const factorsComplete = (currentStep?.factors || []).length > 0 && currentStep.factors.every(factor => factor.status === factor.completedStatus);
    const today = new Date().toISOString().slice(0, 10);
    if (factorsComplete) {
      currentStep.status = 'COMPLETED';
      currentStep.startDate = currentStep.startDate || today;
      currentStep.endDate = currentStep.endDate || today;
      const nextStep = updatedProgress[currentStepIndex + 1];
      if (nextStep?.status === 'LOCKED') {
        nextStep.status = 'IN_PROGRESS';
        nextStep.startDate = today;
        nextStep.endDate = '';
      }
    } else {
      currentStep.status = 'IN_PROGRESS';
      currentStep.startDate = currentStep.startDate || today;
      currentStep.endDate = '';
      updatedProgress.forEach((step, index) => {
        if (index > currentStepIndex) {
          step.status = 'LOCKED';
          step.startDate = '';
          step.endDate = '';
        }
      });
    }
    try {
      await axios.patch(`/api/leads/${id}`, { traProgress: updatedProgress });
      setLead(previous => ({ ...previous, traProgress: updatedProgress }));
      const factor = (TRA_STAGE_FACTORS[stepCode] || []).find(item => item.code === factorCode);
      const status = updates.status || 'updated';
      const dateText = updates.date ? ` (${updates.date})` : '';
      try {
        await axios.post('/api/activities', {
          leadId: id,
          type: 'TRA_FACTOR_UPDATE',
          traStage: stepCode,
          body: `${factor?.name || factorCode}: ${lead.fullName || 'Client'} → ${status}${dateText}`,
        });
        await refreshActivities();
      } catch (error) {
        console.error('Could not record TRA factor activity', error);
      }
      setTraFactorDrafts(previous => {
        const next = { ...previous };
        if (next[stepCode]) {
          next[stepCode] = { ...next[stepCode] };
          delete next[stepCode][factorCode];
        }
        return next;
      });
      setEditingTraFactors(previous => ({
        ...previous,
        [stepCode]: { ...previous[stepCode], [factorCode]: false },
      }));
    } catch (error) {
      alert(error.response?.data?.detail || 'Could not update the TRA factor.');
    } finally {
      setSavingTraStep(false);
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
      await axios.patch(`/api/leads/${id}`, payload);
      setLead(prev => ({
        ...prev,
        secondaryApplicants: editingSecondaryApplicants
      }));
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
      const response = await axios.post(`/api/digio/lead/${id}/prepare`, { ...agreementPayment, regenerate: true });
      await fetchData();
      if (response.data.preserved?.length) {
        alert(`Already sent for signing; kept unchanged: ${response.data.preserved.join(', ')}`);
      }
    } catch (error) {
      alert(error.response?.data?.detail || 'Could not generate agreements.');
    } finally {
      setPreparingAgreements(false);
    }
  };

  const syncDigioAgreement = async (kind) => {
    const result = await axios.post(`/api/digio/lead/${id}/${kind}/sync`);
    await fetchData();
    return result.data.status;
  };

  const handleSignAgreement = async (kind) => {
    if (signingKind) return;
    setSigningKind(kind);
    try {
      const { data } = await axios.post(`/api/digio/lead/${id}/${kind}/start`);
      if (data.signType === 'electronic') {
        await fetchData();
        alert(data.reused
          ? `Use the email eSign link already sent to ${data.identifier}.`
          : `Email eSign link sent to ${data.identifier}. The client can sign from their email.`);
        setSigningKind('');
        return;
      }
      const Digio = await loadDigioSdk(data.environment);
      const sdk = new Digio({
        environment: data.environment,
        callback: async () => {
          try {
            await syncDigioAgreement(kind);
          } catch (error) {
            console.error('Digio status check failed', error);
          } finally {
            setSigningKind('');
          }
        },
      });
      sdk.init();
      sdk.submit(data.documentId, data.identifier, data.token || '');
    } catch (error) {
      setSigningKind('');
      alert(error.response?.data?.detail || error.message || 'Could not start eSign.');
    }
  };

  // Document management inside Document tab
  const handleUploadLeadDoc = async (e, category) => {
    if (!e.target.files[0]) return;
    const file = e.target.files[0];
    const fd = new FormData();
    fd.append('file', file);
    fd.append('name', file.name);
    fd.append('category', category);
    if (isTraLead) fd.append('traStage', selectedTraStage);

    try {
      await axios.post(`/api/documents/lead/${id}`, fd);
      fetchData();
    } catch (err) {
      console.error(err);
      alert('Upload failed');
    }
  };

  const handleDeleteDoc = async (docId) => {
    if (!window.confirm('Delete this document?')) return;
    try {
      await axios.delete(`/api/documents/${docId}`);
      fetchData();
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

  // Rich text insertion helper
  const insertHtmlTag = (tagOpen, tagClose = '') => {
    const textarea = document.getElementById('note-textarea');
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = textarea.value;
    const selected = text.substring(start, end);
    const replacement = tagOpen + selected + (tagClose || tagOpen.replace('<', '</'));
    const newValue = text.substring(0, start) + replacement + text.substring(end);
    setNoteBody(newValue);
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + tagOpen.length, start + tagOpen.length + selected.length);
    }, 0);
  };

  const handleSaveNote = async (e) => {
    e.preventDefault();
    if (!noteBody.trim()) return;

    setIsSavingNote(true);
    const fd = new FormData();
    fd.append('body', noteBody);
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
      await axios.post(`/api/leads/${id}/notes`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setNoteBody('');
      setSendToClient(false);
      setSendToAssigned(false);
      setSendToStaff(false);
      setSendToOthers(false);
      setOthersEmails('');
      setSelectedFile(null);
      setShowAddNoteModal(false);
      // Refresh
      const notesRes = await axios.get(`/api/leads/${id}/notes`);
      setNotes(notesRes.data);
      alert('Note saved successfully!');
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Failed to save note');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleAddTraNote = async (event) => {
    event.preventDefault();
    if (!traNoteDraft.trim() || savingTraNote) return;
    setSavingTraNote(true);
    try {
      const formData = new FormData();
      formData.append('body', traNoteDraft.trim());
      formData.append('traStage', selectedTraStage);
      await axios.post(`/api/leads/${id}/notes`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      const response = await axios.get(`/api/leads/${id}/notes`);
      setNotes(response.data);
      setTraNoteDraft('');
      await refreshActivities();
    } catch (error) {
      alert(error.response?.data?.detail || 'Could not add the TRA note.');
    } finally {
      setSavingTraNote(false);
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

  if (loading) return <div className="p-8 text-center text-sky-800">Loading Lead Profiles...</div>;
  if (!lead) return <div className="p-8 text-red-500 text-center font-bold">{loadError || 'Lead profile not found'}</div>;

  const isTraLead = [lead.serviceType, lead.preferredVisa, lead.visaType, ...(lead.services || []).map(service => service.serviceType)]
    .some(type => String(type || '').trim().toUpperCase() === 'TRA');
  const selectedTab = isTraLead && activeTab === 'client-info' ? 'process' : activeTab;
  let previousTraStepComplete = true;
  const traProgress = TRA_PROGRESS_STEPS.map((step, index) => {
    const savedStep = Array.isArray(lead.traProgress)
      ? lead.traProgress.find(item => item.code === step.code)
      : null;
    const savedStatus = String(savedStep?.status || '').toUpperCase();
    const status = !previousTraStepComplete
      ? 'LOCKED'
      : savedStatus === 'COMPLETED'
        ? 'COMPLETED'
        : 'IN_PROGRESS';
    if (status !== 'COMPLETED') previousTraStepComplete = false;
    const factors = (TRA_STAGE_FACTORS[step.code] || []).map(factor => {
      const savedFactor = savedStep?.factors?.find(item => item.code === factor.code);
      return { ...factor, status: savedFactor?.status || '', date: savedFactor?.date || '', notes: savedFactor?.notes || '' };
    });
    return { ...step, status, startDate: savedStep?.startDate || '', endDate: savedStep?.endDate || '', factors, savedFactors: savedStep?.factors || [] };
  });
  const activeTraStepIndex = traProgress.findIndex(step => step.status === 'IN_PROGRESS');
  const selectedTraStepIndex = Math.max(0, traProgress.findIndex(step => step.code === selectedTraStage));
  const selectedTraStep = traProgress[selectedTraStepIndex];
  const nextTraStep = traProgress[selectedTraStepIndex + 1];
  const isTraView = isTraLead || new URLSearchParams(location.search).get('serviceType')?.toUpperCase() === 'TRA';
  const leadsReturnPath = isTraView ? '/leads?serviceType=TRA' : '/leads';
  const allRelatedLeads = lead.relatedLeads?.length ? lead.relatedLeads : [{
    id,
    productLine: lead.productLine,
    preferredVisa: lead.preferredVisa,
    serviceType: lead.serviceType,
    customServiceName: lead.customServiceName,
    services: lead.services,
    fullName: lead.fullName,
  }];
  const traRelatedLeads = allRelatedLeads.filter(relatedLead =>
    [relatedLead.serviceType, relatedLead.preferredVisa, ...(relatedLead.services || []).map(service => service.serviceType)]
      .some(type => String(type || '').trim().toUpperCase() === 'TRA')
  );
  const relatedLeadOptions = isTraView && traRelatedLeads.length ? traRelatedLeads : allRelatedLeads;

  const filteredNotes = notes.filter(n =>
    (!isTraLead || (n.traStage || 'PSA') === selectedTraStage) && (
      n.body?.toLowerCase().includes(notesSearchQuery.toLowerCase()) ||
      n.creatorName?.toLowerCase().includes(notesSearchQuery.toLowerCase())
    )
  );
  const displayedActivities = activities.filter(activity =>
    !isTraLead || !activity.traStage || activity.traStage === selectedTraStage
  );

  const feeTotalsByCurrency = (invoices || []).filter(invoice => invoice.status !== 'VOID').reduce((totals, invoice) => {
    const currency = invoice.currency || lead.paymentCurrency || '';
    const total = Number(invoice.totalAmount) || 0;
    const paid = Number(invoice.paidAmount) || 0;
    totals[currency] ||= { total: 0, due: 0 };
    totals[currency].total += total;
    totals[currency].due += Math.max(0, total - paid);
    return totals;
  }, {});
  const serviceFeeSummary = Object.entries(feeTotalsByCurrency).length
    ? Object.entries(feeTotalsByCurrency).map(([currency, amounts]) =>
      `${currency ? `${currency} ` : ''}${amounts.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · ${amounts.due > 0 ? 'Due' : 'Paid'}`
    ).join(' / ')
    : (() => {
      const agreedTotal = ['tokenAmount', 'visaGrantAmount', 'remainingAmount']
        .reduce((total, key) => total + (Number(String(lead[key] || '').replace(/,/g, '')) || 0), 0);
      return agreedTotal > 0
        ? `${lead.paymentCurrency ? `${lead.paymentCurrency} ` : ''}${agreedTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · Due`
        : 'Not provided';
    })();
  const renderTraQuickUpdate = () => (
    <div className="border-t border-[#d6ded5] bg-[#f5f7f4] p-4">
      <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-600">Quick Update — One Factor at a Time</h4>
      <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_1.4fr_1fr_1fr_auto]">
        <label className="block text-sm font-medium text-slate-700">Stage
          <select value={quickTraUpdate.stage} onChange={event => {
            const stage = event.target.value;
            const factorCode = (TRA_STAGE_FACTORS[stage] || [])[0]?.code || '';
            const saved = traProgress.find(item => item.code === stage)?.factors?.find(item => item.code === factorCode);
            const draft = traFactorDrafts[stage]?.[factorCode];
            setQuickTraUpdate({ stage, factorCode, status: draft?.status ?? saved?.status ?? '', date: draft?.date ?? saved?.date ?? '' });
          }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal">
            {Object.keys(TRA_STAGE_FACTORS).map(stage => <option key={stage} value={stage}>{stage}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">Factor
          <select value={quickTraUpdate.factorCode} onChange={event => {
            const saved = traProgress.find(item => item.code === quickTraUpdate.stage)?.factors?.find(item => item.code === event.target.value);
            const draft = traFactorDrafts[quickTraUpdate.stage]?.[event.target.value];
            setQuickTraUpdate(previous => ({ ...previous, factorCode: event.target.value, status: draft?.status ?? saved?.status ?? '', date: draft?.date ?? saved?.date ?? '' }));
          }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal">
            {(TRA_STAGE_FACTORS[quickTraUpdate.stage] || []).map((factor, index) => <option key={factor.code} value={factor.code}>{index + 1}. {factor.name}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">Status
          <select value={quickTraUpdate.status} onChange={event => setQuickTraUpdate(previous => ({ ...previous, status: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal">
            <option value="">Select status</option>
            {(TRA_STAGE_FACTORS[quickTraUpdate.stage] || []).find(factor => factor.code === quickTraUpdate.factorCode)?.statuses.map(status => <option key={status} value={status}>{status}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">Date
          <input type="date" value={quickTraUpdate.date} onChange={event => setQuickTraUpdate(previous => ({ ...previous, date: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
        </label>
        <button type="button" disabled={!canEditLeads || ['LOCKED', 'COMPLETED'].includes(traProgress.find(step => step.code === quickTraUpdate.stage)?.status) || savingTraStep || !quickTraUpdate.factorCode || !quickTraUpdate.status || !quickTraUpdate.date} onClick={() => updateTraFactor(quickTraUpdate.stage, quickTraUpdate.factorCode, { status: quickTraUpdate.status, date: quickTraUpdate.date }, traProgress)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"><FileText className="h-4 w-4" /> Update</button>
      </div>
    </div>
  );

  const selectTraStage = (stageCode) => {
    setSelectedTraStage(stageCode);
    setActiveTab('process');
    const firstFactorCode = TRA_STAGE_FACTORS[stageCode]?.[0]?.code;
    if (!firstFactorCode) return;
    const saved = traProgress.find(step => step.code === stageCode)?.factors?.find(factor => factor.code === firstFactorCode);
    const draft = traFactorDrafts[stageCode]?.[firstFactorCode];
    setQuickTraUpdate({
      stage: stageCode,
      factorCode: firstFactorCode,
      status: draft?.status ?? saved?.status ?? '',
      date: draft?.date ?? saved?.date ?? '',
    });
  };

  return (
    <div className="space-y-6">
      {loadError && <div role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{loadError}</div>}

      {/* ─── Breadcrumb & Top Controls ────────────────────────────────────────── */}
      <div className="flex items-center justify-between border-b pb-4 border-slate-200">
        <button onClick={() => navigate(leadsReturnPath)} className="flex items-center text-sm font-semibold text-slate-500 hover:text-sky-800 transition-colors">
          <ArrowLeft className="w-4 h-4 mr-2" /> Lead / LEAD LIST
        </button>
        <span className="text-xs text-slate-400 font-medium bg-slate-100 py-1 px-3 rounded-full">
          Assigned Owner: <strong className="text-slate-700">{lead.ownerName || 'Unassigned'}</strong>
        </span>
      </div>

      {/* ─── Top CRM Information Header (Pic 2 style) ──────────────────────────────── */}
      <div className="bg-[#FAF8F5] rounded-2xl border border-[#F2ECE4] p-6 shadow-sm flex flex-col gap-4">
        <div className="flex items-start space-x-4">
          <div className="w-16 h-16 rounded-full bg-indigo-100 flex items-center justify-center border-2 border-indigo-200 text-indigo-700 font-bold text-xl uppercase shadow-inner">
            {lead.firstName ? lead.firstName[0] : (lead.fullName ? lead.fullName[0] : 'L')}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center space-x-3">
              <h2 className="text-2xl font-black text-slate-800 uppercase tracking-tight">
                {lead.firstName && lead.lastName ? `${lead.firstName} ${lead.lastName}` : lead.fullName}
              </h2>
              <span className="text-xs font-bold bg-indigo-50 border border-indigo-100 text-indigo-700 py-0.5 px-2 rounded uppercase">
                {lead.preferredVisa || lead.productLine || 'Visa'}
              </span>
            </div>

            <div className="text-xs text-slate-500 font-bold mt-1 text-indigo-700/80">
              LEAD ID: {lead.leadCode || `LEAD-${String(lead.leadNo || 1).padStart(4, '0')}`}
            </div>
          </div>
        </div>

        {isTraLead ? (
          <div className="w-full rounded-xl border border-[#F2ECE4] bg-white/90 p-4 shadow-sm">
            <div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4 2xl:grid-cols-7">
              {[
                ['Mobile', lead.phone || lead.phoneNumbers?.find(phone => phone.isPreferred)?.contactNumber],
                ['Email', lead.email || lead.emailAddresses?.find(email => email.isPreferred)?.emailAddress],
                ['Current Visa', lead.currentVisaType],
                ['Service Fees', serviceFeeSummary],
                ['Username', lead.traUsername],
                ['Password', lead.traPassword],
                ['Security Q&A', [lead.traSecurityQuestion || lead.traSecurityQA, lead.traSecurityAnswer].filter(Boolean).join(' · ')],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
                  <div className="mt-1 break-words text-sm font-semibold text-slate-800">{value || '—'}</div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-1.5 text-xs font-semibold text-slate-600">
            <div className="flex items-center text-slate-700">
              <Phone className="w-3.5 h-3.5 mr-2 text-indigo-500" /> {lead.phone || 'No phone'}
            </div>
            <div className="flex items-center text-slate-700">
              <Mail className="w-3.5 h-3.5 mr-2 text-indigo-500" /> {lead.email || 'No email'}
            </div>
            <div className="flex items-center text-slate-700">
              <Calendar className="w-3.5 h-3.5 mr-2 text-indigo-500" /> DOB: {lead.dateOfBirth || 'N/A'}
            </div>
            <div className="flex items-center text-slate-700 font-bold">
              <User className="w-3.5 h-3.5 mr-2 text-indigo-500" /> Gender: {lead.gender || 'N/A'}
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end -mt-3">
        <div className="max-w-full">
          <select
            value={id}
            onChange={(e) => navigate(`/leads/${e.target.value}${isTraView ? '?serviceType=TRA' : ''}`)}
            className="max-w-full min-w-0 text-xs font-bold py-2 px-3 bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer shadow-sm"
          >
            {relatedLeadOptions.map((r) => (
              <option key={r.id} value={r.id}>
                {`${getRelatedLeadServiceLabel(r)} - (${r.fullName})`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ─── Horizontal Tabs Navigation (Pic 2 style) ────────────────────────────── */}
      <div className="border-b border-slate-200 flex flex-wrap items-center justify-between gap-x-4">
        <div className="min-w-0 overflow-x-auto flex space-x-1">
        {(isTraLead ? [
          { id: 'process', label: 'Current Stage', icon: Activity },
          { id: 'documents', label: 'Documents', icon: Folder },
          { id: 'file-notes', label: 'Notes & Follow-up', icon: FileText },
          { id: 'follow-up', label: 'Activity Log', icon: Clock },
        ] : [
          { id: 'client-info', label: 'Client Info', icon: User },
          { id: 'process', label: 'Case Pipeline', icon: Activity },
          { id: 'file-notes', label: 'File Notes', icon: FileText },
          { id: 'documents', label: 'Documents', icon: Folder },
          { id: 'accounts', label: 'Accounts', icon: DollarSign },
          { id: 'follow-up', label: 'Follow up', icon: Clock },
        ]).map(tab => {
          const IconComp = tab.icon;
          const isActive = selectedTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-3 px-4 text-xs font-bold border-b-2 whitespace-nowrap transition-all flex items-center space-x-1.5 ${isActive
                ? (isTraLead ? 'border-emerald-700 text-emerald-900' : 'border-purple-600 text-purple-700 bg-purple-50/20')
                : 'border-transparent text-slate-550 hover:text-slate-800'
                }`}
            >
              {!isTraLead && <IconComp className={`w-4 h-4 ${isActive ? 'text-purple-600' : 'text-slate-400'}`} />}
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
            onClick={() => navigate(leadsReturnPath)}
            className="w-8 h-8 shrink-0 rounded-lg border border-red-100 bg-[#FFF5F5] text-red-500 flex items-center justify-center hover:bg-red-100 shadow-sm transition-all"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ─── TAB CONTENT PANELS ────────────────────────────────────────────────── */}
      <div className={isTraLead ? 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]' : ''}>
      {isTraLead && (
        <aside className="rounded-lg border border-[#d6ded5] bg-white p-5 shadow-sm lg:sticky lg:top-4">
          <h3 className="text-lg font-bold text-slate-900">TRA Progress</h3>
          <p className="mt-1 mb-5 text-sm text-slate-500">Finish each step before the next unlocks.</p>
          <div>
            {traProgress.map((step, index) => {
              const completed = step.status === 'COMPLETED';
              const inProgress = step.status === 'IN_PROGRESS';
              const locked = step.status === 'LOCKED';
              const dateRange = [step.startDate, step.endDate].filter(Boolean).map(value => {
                const date = new Date(`${value}T00:00:00`);
                return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-GB');
              }).join(' – ');
              return (
                <div key={step.code} className={`relative pb-4 pl-10 last:pb-0 ${locked ? 'text-slate-500' : ''}`}>
                  {index < traProgress.length - 1 && <span className={`absolute left-[13px] top-7 h-full w-0.5 ${completed ? 'bg-emerald-500' : 'bg-slate-200'}`} />}
                  <span className={`absolute left-0 top-0 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white ${completed ? 'bg-emerald-600' : inProgress ? 'bg-amber-500' : 'border border-slate-200 bg-slate-100 text-slate-500'}`}>
                    {completed ? <Check className="h-4 w-4" /> : locked ? <Lock className="h-3.5 w-3.5" /> : index + 1}
                  </span>
                  <button type="button" onClick={() => selectTraStage(step.code)} className={`w-full rounded-lg px-2 py-2 text-left transition-colors ${inProgress ? 'border border-amber-300 bg-amber-50/70' : selectedTraStage === step.code ? 'border border-emerald-200 bg-emerald-50/60' : ''} ${locked ? 'opacity-60' : ''}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-800">{step.code}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${completed ? 'bg-emerald-100 text-emerald-800' : inProgress ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'}`}>
                        {completed ? 'Completed' : inProgress ? 'In progress' : 'Not started'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{step.code} – {step.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{dateRange || (locked ? 'Locked' : completed ? 'Completed' : 'In progress')}</p>
                    {locked && <p className="mt-2 text-[10px] font-medium uppercase text-slate-500">Locked</p>}
                  </button>
                </div>
              );
            })}
          </div>
        </aside>
      )}
      <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">

        {/* ================= TAB 1: CLIENT INFO ================= */}
        {selectedTab === 'client-info' && (
          <div className="space-y-8 animate-fade-in">

            {/* Section A: Personal Information */}
            <div className={isTraLead ? 'hidden' : ''}>
              <div className="flex items-center space-x-2 border-b pb-2 mb-4">
                <User className="w-5 h-5 text-indigo-600" />
                <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Personal Information</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[
                  { key: 'firstName', label: 'First Name', type: 'text', val: lead.firstName },
                  { key: 'lastName', label: 'Last Name', type: 'text', val: lead.lastName },
                  { key: 'dateOfBirth', label: 'Date of Birth', type: 'date', val: lead.dateOfBirth },
                  {
                    key: 'gender',
                    label: 'Gender',
                    type: 'select',
                    options: ['Male', 'Female', 'Other'],
                    val: lead.gender
                  },
                  {
                    key: 'maritalStatus',
                    label: 'Marital Status',
                    type: 'select',
                    options: ['Never Married', 'Married', 'Divorced', 'Widowed'],
                    val: lead.maritalStatus
                  },
                  { key: 'visaExpiryDate', label: 'Visa Expiry Date', type: 'date', val: lead.visaExpiryDate },
                  { key: 'passportNumber', label: 'Passport Number', type: 'text', val: lead.passportNumber }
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
                              {field.val || <em className="text-slate-400 font-normal">Not provided</em>}
                            </span>
                            {canEditLeads && (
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
            <div className={isTraLead ? 'hidden' : ''}>
              <div className="flex justify-between items-center border-b pb-2 mb-4">
                <div className="flex items-center space-x-2">
                  <Phone className="w-5 h-5 text-indigo-650" />
                  <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Contact Information</h3>
                </div>
                {canEditLeads && (
                  <button
                    onClick={() => navigate(`/leads/${id}/edit`)}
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
                  {lead.phoneNumbers && lead.phoneNumbers.length > 0 ? (
                    <div className="space-y-2">
                      {lead.phoneNumbers.map((pn, i) => (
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
                    <div className="p-2.5 rounded-lg border border-dashed border-slate-200 text-slate-400 text-xs italic bg-white">
                      {lead.phone || 'No phone numbers provided'}
                    </div>
                  )}
                </div>

                {/* Email Addresses List */}
                <div className="bg-slate-50/50 p-4 rounded-xl border border-slate-200/60 space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Email Addresses</h4>
                  {lead.emailAddresses && lead.emailAddresses.length > 0 ? (
                    <div className="space-y-2">
                      {lead.emailAddresses.map((em, i) => (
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
                    <div className="p-2.5 rounded-lg border border-dashed border-slate-200 text-slate-400 text-xs italic bg-white">
                      {lead.email || 'No email addresses provided'}
                    </div>
                  )}
                  <div className="mt-3 border-t border-slate-200 pt-3">
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Client Reminder Email</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <select
                        value={reminderType}
                        onChange={(event) => { setReminderType(event.target.value); setReminderDraft(''); }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 focus:border-sky-500 focus:ring-sky-500"
                      >
                        <option value="DOCUMENT_REMINDER">Document Reminder Mail</option>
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
                      <label htmlFor="pending-reminder-item" className="block text-xs font-semibold text-slate-600">
                        {reminderType === 'DOCUMENT_REMINDER' ? 'Pending documents' : 'Pending fees'}
                      </label>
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
                      <div className="flex gap-2">
                        <input
                          id="custom-reminder-item"
                          aria-label={reminderType === 'DOCUMENT_REMINDER' ? 'Document name' : 'Fee description, currency and amount'}
                          value={reminderDraft}
                          onChange={(event) => setReminderDraft(event.target.value)}
                          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addReminderItem(reminderDraft); } }}
                          placeholder={reminderType === 'DOCUMENT_REMINDER' ? 'Enter a pending document' : 'e.g. Visa application fee — AUD 500'}
                          maxLength={300}
                          disabled={isSendingReminder}
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                        />
                        <button type="button" onClick={() => addReminderItem(reminderDraft)} disabled={isSendingReminder || !reminderDraft.trim() || reminderItems[reminderType].length >= 50} className="rounded-lg bg-sky-100 px-3 py-2 text-xs font-bold text-sky-800 disabled:opacity-50">Add</button>
                      </div>
                      <p className="text-xs text-slate-500">Only the items listed below will appear in this email. Include the currency and amount for each fee.</p>
                      <ul className="space-y-1">
                        {reminderItems[reminderType].map(item => (
                          <li key={item} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs text-slate-700">
                            <div className="min-w-0 flex-1">
                              <span className="break-words">{item}</span>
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
                {lead.addresses && lead.addresses.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {lead.addresses.map((addr, idx) => (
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
                              {lead.fullName || 'Applicant Name'}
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
                    {lead.addressLine1 ? (
                      <div className="text-xs text-slate-650 space-y-0.5 font-mono">
                        <p>{lead.addressLine1}</p>
                        {lead.addressLine2 && <p>{lead.addressLine2}</p>}
                        <p>{[lead.city, lead.state, lead.zipcode].filter(Boolean).join(', ')}</p>
                        <p className="font-bold uppercase tracking-wide">{lead.country}</p>
                      </div>
                    ) : 'No physical addresses provided'}
                  </div>
                )}
              </div>

              {/* Social and other links */}
              <div className="bg-slate-50/50 p-4 rounded-xl border border-slate-200/60 space-y-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Social Links & Source</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-400 block mb-0.5">Facebook</span>
                    {lead.facebookLink ? (
                      <a href={lead.facebookLink} target="_blank" rel="noopener noreferrer" className="text-indigo-655 hover:underline font-semibold break-all">
                        {lead.facebookLink}
                      </a>
                    ) : <span className="text-slate-400 italic">None</span>}
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-400 block mb-0.5">LinkedIn</span>
                    {lead.linkedinLink ? (
                      <a href={lead.linkedinLink} target="_blank" rel="noopener noreferrer" className="text-indigo-655 hover:underline font-semibold break-all">
                        {lead.linkedinLink}
                      </a>
                    ) : <span className="text-slate-400 italic">None</span>}
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-400 block mb-0.5">Instagram</span>
                    {lead.instagramLink ? (
                      <a href={lead.instagramLink} target="_blank" rel="noopener noreferrer" className="text-indigo-655 hover:underline font-semibold break-all">
                        {lead.instagramLink}
                      </a>
                    ) : <span className="text-slate-400 italic">None</span>}
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-400 block mb-0.5">Partner / Source Link</span>
                    <span className="font-semibold text-slate-700">
                      {lead.travelledCountries || <span className="text-slate-400 italic font-normal">None</span>}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Section C: Secondary Applicants */}
            <div className={`border border-slate-200 rounded-xl p-6 bg-slate-50/20 ${isTraLead ? 'hidden' : ''}`}>
              <div className="flex items-center justify-between border-b pb-2 mb-4">
                <div className="flex items-center space-x-2">
                  <Users className="w-5 h-5 text-indigo-600" />
                  <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Secondary Applicants</h3>
                </div>
                {!editingSecondary && canEditLeads && (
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
        {selectedTab === 'process' && (isTraLead ? (
          <div className="space-y-6 animate-fade-in">
            <div>
              <h3 className="text-lg font-extrabold text-slate-800">TRA Progress</h3>
              <p className="mt-1 mb-5 text-sm text-slate-500">Complete each stage to unlock the next one.</p>
              <div className="space-y-3">
                {traProgress.map((step, index) => {
                  if (step.code !== selectedTraStage) return null;
                  const completed = step.status === 'COMPLETED';
                  const inProgress = step.status === 'IN_PROGRESS';
                  const locked = step.status === 'LOCKED';
                  const dateRange = [step.startDate, step.endDate]
                    .filter(Boolean)
                    .map(value => new Date(`${value}T00:00:00`).toLocaleDateString())
                    .join(' – ');
                  return (
                    <div key={step.code} className={`relative rounded-xl border p-4 pl-12 ${
                      completed ? 'border-emerald-200 bg-emerald-50/70' :
                      inProgress ? 'border-amber-300 bg-amber-50/70' :
                      'border-slate-200 bg-slate-50 opacity-60'
                    }`}>
                      <div className={`absolute left-3 top-4 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white ${
                        completed ? 'bg-emerald-600' : inProgress ? 'bg-amber-500' : 'bg-slate-400'
                      }`}>
                        {completed ? <Check className="h-4 w-4" /> : locked ? <Lock className="h-3.5 w-3.5" /> : index + 1}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-800">{step.code}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          completed ? 'bg-emerald-100 text-emerald-800' :
                          inProgress ? 'bg-amber-100 text-amber-800' :
                          'bg-slate-200 text-slate-500'
                        }`}>{completed ? 'Completed' : inProgress ? 'In progress' : 'Not started'}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{step.title}</p>
                      <p className="mt-1 text-[11px] text-slate-500">{dateRange || (locked ? 'Locked' : completed ? 'Completed' : 'In progress')}</p>
                      {step.factors?.length > 0 && (
                        <div className="mt-5 space-y-3">
                          <p className="text-sm text-slate-600">{step.factors.length} factors in this step — update each one below or use Quick Update.</p>
                          {step.factors.map((factor, factorIndex) => {
                            const draft = traFactorDrafts[step.code]?.[factor.code] || factor;
                            const selectedInQuickUpdate = quickTraUpdate.stage === step.code && quickTraUpdate.factorCode === factor.code;
                            const editingFactor = !completed || editingTraFactors[step.code]?.[factor.code];
                            return (
                              <div key={factor.code} className={`rounded-lg border p-4 ${selectedInQuickUpdate ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200 bg-white'}`}>
                                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <h4 className="font-semibold text-slate-800">{factorIndex + 1}. {factor.name}</h4>
                                    <p className="text-xs text-slate-500">{selectedInQuickUpdate ? 'Selected in Quick update' : factor.status ? `Status: ${factor.status}` : 'Click to select'}</p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="rounded-md border border-slate-200 bg-white px-3 py-1 text-sm font-medium text-slate-700">{factor.status ? `✓ ${factor.status}` : 'Not started'}</span>
                                    {canEditLeads && completed && !editingFactor && <button type="button" onClick={() => {
                                      setTraFactorDrafts(previous => ({ ...previous, [step.code]: { ...previous[step.code], [factor.code]: { ...factor } } }));
                                      setEditingTraFactors(previous => ({ ...previous, [step.code]: { ...previous[step.code], [factor.code]: true } }));
                                    }} className="rounded-md border border-emerald-200 bg-white px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">Edit</button>}
                                    {canEditLeads && completed && editingFactor && <button type="button" onClick={() => {
                                      setTraFactorDrafts(previous => {
                                        const next = { ...previous, [step.code]: { ...previous[step.code] } };
                                        delete next[step.code][factor.code];
                                        return next;
                                      });
                                      setEditingTraFactors(previous => ({ ...previous, [step.code]: { ...previous[step.code], [factor.code]: false } }));
                                    }} className="rounded-md border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>}
                                  </div>
                                </div>
                                <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
                                  <label className="block text-sm font-medium text-slate-700">Date
                                    <input type="date" value={draft.date || ''} disabled={!canEditLeads || locked || !editingFactor} onChange={event => setTraFactorDrafts(previous => ({ ...previous, [step.code]: { ...previous[step.code], [factor.code]: { ...factor, ...previous[step.code]?.[factor.code], date: event.target.value } } }))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                                  </label>
                                  <label className="block text-sm font-medium text-slate-700">Status
                                    <select value={draft.status || ''} disabled={!canEditLeads || locked || !editingFactor} onChange={event => setTraFactorDrafts(previous => ({ ...previous, [step.code]: { ...previous[step.code], [factor.code]: { ...factor, ...previous[step.code]?.[factor.code], status: event.target.value } } }))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal">
                                      <option value="">Select status</option>
                                      {factor.statuses.map(status => <option key={status} value={status}>{status}</option>)}
                                    </select>
                                  </label>
                                  {canEditLeads && editingFactor && <button type="button" disabled={locked || savingTraStep || !draft.date || !draft.status} onClick={() => updateTraFactor(step.code, factor.code, { status: draft.status, date: draft.date, notes: draft.notes || '' }, traProgress)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"><FileText className="h-4 w-4" /> Update</button>}
                                </div>
                                <label className="mt-3 block text-sm font-medium text-slate-700">Notes
                                  <textarea maxLength={500} value={draft.notes || ''} disabled={!canEditLeads || locked || !editingFactor} onChange={event => setTraFactorDrafts(previous => ({ ...previous, [step.code]: { ...previous[step.code], [factor.code]: { ...factor, ...previous[step.code]?.[factor.code], notes: event.target.value } } }))} placeholder={`Add any notes related to ${factor.name}...`} className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                                </label>
                                <div className="mt-1 text-right text-xs text-slate-500">{(draft.notes || '').length}/500</div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {inProgress && index === activeTraStepIndex && canEditLeads && !step.factors?.length && (
                        <button type="button" disabled={savingTraStep} onClick={() => completeTraStep(index, traProgress)} className="mt-3 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60">
                          {savingTraStep ? 'Saving…' : 'Mark complete'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                ⓘ {selectedTraStep.status === 'LOCKED'
                  ? `Complete the earlier stage to unlock ${selectedTraStep.code}.`
                  : nextTraStep
                    ? `Next step: ${nextTraStep.code} – ${nextTraStep.title}.`
                    : 'All TRA stages are complete.'}
              </div>
            </div>
          </div>
        ) : (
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
        ))}

        {/* ================= TAB 4: FILE NOTES (Pic 3 & 4 style) ================= */}
        {selectedTab === 'file-notes' && (isTraLead ? (
          <div className="space-y-5 animate-fade-in">
            <h3 className="text-lg font-semibold text-slate-900">{selectedTraStage} — Notes & Follow-up</h3>
            <form onSubmit={handleAddTraNote} className="space-y-4">
              <textarea maxLength={5000} value={traNoteDraft} onChange={event => setTraNoteDraft(event.target.value)} placeholder="Add a note about this TRA file" className="min-h-28 w-full rounded-lg border border-[#d6ded5] bg-white p-4 text-sm focus:border-emerald-700 focus:outline-none" />
              <button type="submit" disabled={savingTraNote || !traNoteDraft.trim()} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">{savingTraNote ? 'Adding…' : 'Add note'}</button>
            </form>
            {filteredNotes.length ? (
              <div className="space-y-3">
                {filteredNotes.map(note => (
                  <article key={note._id} className="rounded-lg border border-[#d6ded5] bg-white p-4">
                    <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs text-slate-500"><span className="font-semibold text-slate-700">{note.creatorName || 'Team member'}</span><time>{note.createdAt ? new Date(note.createdAt).toLocaleString() : ''}</time></div>
                    <div className="whitespace-pre-wrap text-sm text-slate-700" dangerouslySetInnerHTML={{ __html: note.body || '' }} />
                    {note.attachment && <a href={`/api/leads/notes/download/${note._id}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"><FileText className="h-3.5 w-3.5" />{note.attachment.filename}</a>}
                  </article>
                ))}
              </div>
            ) : <p className="py-2 text-sm text-slate-500">No notes yet.</p>}
          </div>
        ) : (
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
                      dangerouslySetInnerHTML={{ __html: note.body }}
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
        ))}

        {/* ================= TAB 5: DOCUMENTS ================= */}
        {selectedTab === 'documents' && (isTraLead ? (
          <div className="space-y-5 animate-fade-in">
            <p className="text-sm text-slate-600">Upload required documents for the {selectedTraStage} stage.</p>
            <div className="space-y-3">
              {(TRA_STAGE_DOCUMENTS[selectedTraStage] || []).map(requiredName => {
                const category = `TRA - ${requiredName}`;
                const categoryDocs = documents.filter(document =>
                  document.category === category &&
                  (document.traStage || 'PSA') === selectedTraStage
                );
                return (
                  <div key={requiredName} className="flex flex-col gap-3 rounded-lg border border-[#d6ded5] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h4 className="font-semibold text-slate-900">{requiredName}</h4>
                      {categoryDocs.length ? (
                        <ul className="mt-1 space-y-1">
                          {categoryDocs.map(document => <li key={document._id} className="flex items-center gap-2 text-sm text-slate-600"><a href={`/api/documents/download/${document._id}`} target="_blank" rel="noreferrer" className="truncate text-emerald-800 hover:underline">{document.name || document.originalFileName}</a>{isCEO && <button type="button" onClick={() => handleDeleteDoc(document._id)} className="shrink-0 text-xs text-red-600 hover:underline">Delete</button>}</li>)}
                        </ul>
                      ) : <p className="text-sm text-slate-600">Required — not uploaded</p>}
                    </div>
                    <label className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 self-start rounded-lg border border-[#d6ded5] bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 sm:self-center"><UploadCloud className="h-4 w-4" /> Upload<input type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" className="hidden" onChange={event => { handleUploadLeadDoc(event, category); event.target.value = ''; }} /></label>
                  </div>
                );
              })}
            </div>
            {!TRA_STAGE_DOCUMENTS[selectedTraStage]?.length && <p className="rounded-lg border border-dashed border-[#d6ded5] p-6 text-center text-sm text-slate-500">No required documents for {selectedTraStage} at this stage.</p>}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center space-x-2 border-b pb-2 mb-4">
              <FileText className="w-5 h-5 text-indigo-600" />
              <h3 className="text-md font-extrabold text-slate-800 tracking-tight">Documents Checklist</h3>
            </div>

              <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4">
                <h4 className="text-sm font-bold text-sky-900">Generate latest client and payment agreements</h4>
                <p className="mt-1 text-xs text-slate-600">Use the latest Global agreement PDFs with these payment details. Agreements already sent for signing are kept unchanged.</p>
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
                const catDocs = documents.filter(d => d.category === cat);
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
                        {catDocs.map(doc => (
                          <li key={doc._id} className="flex items-center justify-between group p-1.5 hover:bg-white rounded border border-transparent hover:border-slate-100">
                            <div className="flex items-center overflow-hidden mr-2">
                              <FileText className="w-3.5 h-3.5 text-indigo-500 mr-2 flex-shrink-0" />
                              <a
                                href={`/api/documents/download/${doc._id}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs font-semibold text-indigo-700 hover:underline truncate max-w-[200px]"
                                title={doc.originalFileName}
                              >
                                {doc.name || doc.originalFileName}
                              </a>
                            </div>
                            {(cat === 'Client Agreement' || cat === 'Payment Agreement') &&
                              !doc.sourceDigioId && !!doc.gridFsId && doc._id === catDocs.find(item => !item.sourceDigioId && item.gridFsId)?._id && (
                                <div className="flex shrink-0 items-center gap-2">
                                  <button type="button" disabled={!!signingKind}
                                    onClick={() => handleSignAgreement(cat === 'Client Agreement' ? 'client' : 'payment')}
                                    className="rounded bg-sky-700 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">
                                    {signingKind === (cat === 'Client Agreement' ? 'client' : 'payment') ? 'Starting eSign...' : doc.digio?.documentId ? (doc.digio.signType === 'electronic' ? 'Email eSign sent' : 'Continue Aadhaar eSign') : 'Start eSign'}
                                  </button>
                                  {doc.digio?.documentId && (
                                    <button type="button" onClick={async () => {
                                      try {
                                        await syncDigioAgreement(cat === 'Client Agreement' ? 'client' : 'payment');
                                      } catch (error) {
                                        alert(error.response?.data?.detail || 'Could not refresh signing status.');
                                      }
                                    }} className="text-xs font-semibold text-sky-700">Refresh status</button>
                                  )}
                                  {doc.digio?.status && <span className="text-xs text-slate-500">{doc.digio.status}</span>}
                                </div>
                              )}
                            {isCEO && (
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
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {/* ================= TAB 6: ACCOUNTS ================= */}
        {selectedTab === 'accounts' && (
          <div className="space-y-6 animate-fade-in">
            {/* Kondesk Sub-Header Bar */}
            <div className="flex items-center justify-between bg-purple-50/70 border border-purple-100 rounded-lg p-3.5 mb-6">
              <span className="text-sm font-bold text-purple-800 flex items-center">
                <DollarSign className="w-4 h-4 mr-1.5 text-purple-650" /> Invoice
              </span>
              <button
                onClick={() => { setEditingInvoice(null); setShowInvoiceModal(true); }}
                className="w-8 h-8 flex items-center justify-center bg-purple-600 hover:bg-purple-700 text-white rounded-md shadow transition-all font-bold text-lg"
                title="Create Invoice"
              >
                +
              </button>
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
                <button
                  onClick={() => { setEditingInvoice(null); setShowInvoiceModal(true); }}
                  className="mt-4 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-xs font-bold shadow-sm"
                >
                  + Create First Invoice
                </button>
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
                                    {inv.status !== 'PAID' && (
                                      <button
                                        onClick={() => { openEditInvoice(inv); setOpenDropdownId(null); }}
                                        className="w-full flex items-center px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors text-left"
                                      >
                                        <Edit2 className="w-3.5 h-3.5 mr-2 text-indigo-600" /> Edit Invoice
                                      </button>
                                    )}
                                    {inv.status !== 'PAID' && inv.status !== 'VOID' && (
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
                                    {(!inv.paidAmount || inv.paidAmount === 0) && (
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
                          <option value="INR">INR (₹)</option>
                          <option value="USD">USD ($)</option>
                          <option value="CAD">CAD (C$)</option>
                          <option value="AUD">AUD (A$)</option>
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
        {selectedTab === 'follow-up' && (
          <div className="space-y-6 animate-fade-in">
            <div className="flex justify-between items-center border-b pb-2 mb-6">
              <div className="flex items-center space-x-2">
                <Activity className="w-5 h-5 text-indigo-600" />
                <h3 className="text-md font-extrabold text-slate-800 tracking-tight">{isTraLead ? `${selectedTraStage} — Activity Log` : 'Activity Log'}</h3>
              </div>
              <button
                onClick={() => setFollowUpModalOpen(true)}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-bold text-xs shadow-sm transition-all"
              >
                + Add Follow-up
              </button>
            </div>

            <div className="space-y-2.5">
              {displayedActivities.length === 0 ? (
                <p className="text-slate-400 text-sm text-center py-6">No activity has been recorded for this lead yet.</p>
              ) : (
                displayedActivities.map(act => (
                  <div key={act._id} className="rounded-lg border border-[#d6e0d7] bg-white px-4 py-3">
                    <p className="text-sm text-slate-800 whitespace-pre-wrap">{act.body || act.subject || `${act.type || 'Activity'} recorded`}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {act.createdAt ? new Date(act.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Date unavailable'}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {isTraLead && ['process', 'documents', 'file-notes'].includes(selectedTab) && TRA_STAGE_FACTORS[selectedTraStage]?.length > 0 && renderTraQuickUpdate()}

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

      </div>
      </div>

      {/* ─── ADD FILE NOTE SLIDING DRAWER / MODAL (Pic 4 style) ─────────────────────── */}
      {showAddNoteModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex justify-end animate-fade-in">
          <div className="bg-white w-full max-w-2xl h-full shadow-2xl overflow-y-auto flex flex-col animate-slide-in-right">

            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-[#FAF8F5]">
              <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight">Add File Note</h3>
              <button
                onClick={() => setShowAddNoteModal(false)}
                className="p-1 rounded-lg border border-slate-350 bg-white hover:bg-slate-50 text-slate-600 transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSaveNote} className="flex-1 p-6 space-y-6 flex flex-col justify-between">
              <div className="space-y-6">

                {/* Rich Formatting Helper Toolbar */}
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide">Note Details</label>
                  <div className="border border-slate-300 rounded-lg overflow-hidden flex flex-col">

                    {/* Toolbar buttons */}
                    <div className="bg-slate-100 px-3 py-2 border-b border-slate-300 flex flex-wrap gap-1.5 items-center">
                      <button
                        type="button"
                        onClick={() => insertHtmlTag('<b>', '</b>')}
                        className="w-7 h-7 bg-white hover:bg-slate-200 border rounded flex items-center justify-center font-bold text-xs transition-colors"
                        title="Bold"
                      >
                        B
                      </button>
                      <button
                        type="button"
                        onClick={() => insertHtmlTag('<i>', '</i>')}
                        className="w-7 h-7 bg-white hover:bg-slate-200 border rounded flex items-center justify-center italic text-xs transition-colors"
                        title="Italic"
                      >
                        I
                      </button>
                      <button
                        type="button"
                        onClick={() => insertHtmlTag('<u>', '</u>')}
                        className="w-7 h-7 bg-white hover:bg-slate-200 border rounded flex items-center justify-center underline text-xs transition-colors"
                        title="Underline"
                      >
                        U
                      </button>
                      <button
                        type="button"
                        onClick={() => insertHtmlTag('<span style="color:#ef4444">', '</span>')}
                        className="w-7 h-7 bg-white hover:bg-slate-200 border rounded flex items-center justify-center text-red-500 font-bold text-xs transition-colors"
                        title="Red Text"
                      >
                        A
                      </button>
                      <button
                        type="button"
                        onClick={() => insertHtmlTag('<ul>\n  <li>', '\n</ul>')}
                        className="w-7 h-7 bg-white hover:bg-slate-200 border rounded flex items-center justify-center text-[10px] font-bold transition-colors"
                        title="Unordered List"
                      >
                        •≡
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const url = prompt('Enter link URL (e.g. https://google.com):');
                          if (url) {
                            insertHtmlTag(`<a href="${url}" target="_blank" class="text-indigo-600 hover:underline">`, '</a>');
                          }
                        }}
                        className="w-7 h-7 bg-white hover:bg-slate-200 border rounded flex items-center justify-center text-xs transition-colors"
                        title="Link"
                      >
                        🔗
                      </button>
                      <button
                        type="button"
                        onClick={() => setNoteBody('')}
                        className="w-7 h-7 bg-white hover:bg-slate-200 border rounded flex items-center justify-center text-[10px] font-bold text-red-600 transition-colors"
                        title="Clear all"
                      >
                        C
                      </button>
                    </div>

                    {/* Text area */}
                    <textarea
                      id="note-textarea"
                      rows={5}
                      required
                      placeholder="Enter your notes details here..."
                      value={noteBody}
                      onChange={e => setNoteBody(e.target.value)}
                      className="p-3 text-sm focus:outline-none w-full bg-white text-slate-800 resize-y min-h-[120px]"
                    />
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
              <div className="flex items-center space-x-3 pt-6 border-t">
                <button
                  type="submit"
                  disabled={isSavingNote || !noteBody.trim()}
                  className="w-1/2 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg font-bold text-sm shadow-sm transition-all"
                >
                  {isSavingNote ? 'Saving note...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddNoteModal(false)}
                  className="w-1/2 py-3 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg font-bold text-sm shadow-sm transition-all"
                >
                  Cancel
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
        traStage={isTraLead ? selectedTraStage : undefined}
        onSuccess={() => fetchData()}
      />

      {/* ─── ADD SERVICES DRAWER (Right Aligned) ────────────────────────── */}
      {showAddServiceDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-sm transition-opacity">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col transform transition-transform animate-slide-in-right animate-duration-300">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-200">
              <h2 className="text-lg font-bold text-[#6366F1]">Add Services</h2>
              <button
                onClick={() => setShowAddServiceDrawer(false)}
                className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full"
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
                      setSelectedService('');
                      setServiceSearch('');
                      setCustomServiceName('');
                      setAssessmentBody('');
                      setMainAssessment('');
                    }}
                    className="w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white"
                    required
                  >
                    <option value="">Select Service Type</option>
                    <option value="Student Visa">Student Visa</option>
                    <option value="Visitor Visa">Visitor Visa</option>
                    <option value="PR Visa">PR Visa</option>
                    <option value="Work Permit">Work Permit</option>
                    <option value="TRA">TRA</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                {/* Service */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    <span className="text-red-500 mr-0.5">*</span>Service
                  </label>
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
                    <option value="">{getServiceOptions().length ? 'Select Service' : 'No countries found'}</option>
                    {getServiceOptions().map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {serviceType === 'Other' && (
                    <div className="mt-4">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      <span className="text-red-500 mr-0.5">*</span>Other Service Name
                    </label>
                    <input
                      type="text"
                      value={customServiceName}
                      onChange={(e) => setCustomServiceName(e.target.value)}
                      placeholder="Enter the service name"
                      className="w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                      required
                    />
                    </div>
                  )}
                </div>

                {serviceType === 'TRA' && (
                  <div className="space-y-4 rounded-lg border border-indigo-100 bg-indigo-50/40 p-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">
                        <span className="text-red-500 mr-0.5">*</span>Assessment Body
                      </label>
                      <select
                        value={assessmentBody}
                        onChange={(e) => {
                          const selectedBody = e.target.value;
                          setAssessmentBody(selectedBody);
                          setMainAssessment(AU_SKILLS_ASSESSMENTS.find(option => option.body === selectedBody)?.mainAssessment || '');
                        }}
                        className="w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white"
                        required
                      >
                        <option value="">Select Assessment Body</option>
                        {AU_SKILLS_ASSESSMENTS.map(option => (
                          <option key={option.body} value={option.body}>{option.body}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Main Assessment Area</label>
                      <select
                        value={mainAssessment}
                        onChange={(e) => setMainAssessment(e.target.value)}
                        disabled={!assessmentBody}
                        className="w-full rounded-lg border border-slate-300 bg-white py-2.5 px-3 text-sm text-slate-700 disabled:bg-slate-50"
                        required
                      >
                        <option value="">Select Main Assessment Area</option>
                        {[...new Set(AU_SKILLS_ASSESSMENTS.map(option => option.mainAssessment))].map(area => (
                          <option key={area} value={area}>{area}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* User AssignTo */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    <span className="text-red-500 mr-0.5">*</span>User
                  </label>
                  <select
                    value={assigneeUser}
                    onChange={(e) => setAssigneeUser(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 py-2.5 px-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white"
                    required
                  >
                    <option value="">Select User</option>
                    {usersList.map((usr) => (
                      <option key={usr._id} value={usr._id}>
                        {usr.name} ({usr.role})
                      </option>
                    ))}
                  </select>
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
              <h3 className="text-base font-bold text-slate-800 tracking-tight">Confirmation of Duplicate Service</h3>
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
                Lead is already Exist in the following Branches.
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
                Do you want to Continue ?
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-[#FAF9FC] border-t border-slate-150 flex justify-start space-x-3">
              <button
                onClick={executeDuplication}
                className="inline-flex items-center px-6 py-2 bg-[#6366F1] hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold shadow-sm transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4 mr-2" />
                Yes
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

    </div>
  );
}
