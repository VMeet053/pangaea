import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Edit2, Plus, Trash2, UploadCloud } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { countries as defaultCountries } from '../lib/countries';
import { isTraAssessmentBody, TRA_SECURITY_QUESTIONS } from '../lib/traOptions';

const stages = [
  { code: 'PREP', title: 'Preparation', description: 'Documents and eligibility review', factors: ['Required documents collected', 'Documents reviewed'] },
  { code: 'LODG', title: 'Application', description: 'Application preparation and lodgement', factors: ['Application prepared', 'Application submitted'] },
  { code: 'ASSESS', title: 'Assessment', description: 'Assessment body review', factors: ['Assessment in progress', 'Additional information supplied'] },
  { code: 'OUTCOME', title: 'Outcome', description: 'Assessment result and client update', factors: ['Outcome received', 'Result recorded and client advised'] },
];
const statuses = ['Pending', 'In Progress', 'Completed', 'Not Applicable'];
const documentCategories = ['Identity', 'Qualification', 'Employment Evidence', 'English Test', 'Application', 'Outcome'];
const createEmptyProgress = () => ({
  schemaVersion: 1,
  currentStage: 'PREP',
  stages: Object.fromEntries(stages.map(stage => [stage.code, Object.fromEntries(stage.factors.map((_, index) => [String(index), { status: 'Pending', date: '', notes: '' }]))])),
});
const normalizeProgress = value => {
  const empty = createEmptyProgress();
  const incoming = value && typeof value === 'object' ? value : {};
  return { ...empty, ...incoming, stages: { ...empty.stages, ...(incoming.stages || {}) } };
};
const stageIsComplete = (progress, stage) => stage.factors.every((_, index) => ['Completed', 'Not Applicable'].includes(progress.stages?.[stage.code]?.[String(index)]?.status));
const getAssessmentRows = lead => {
  const services = (lead?.services || []).filter(service => service && typeof service === 'object');
  if (services.length) return services;
  return [{ serviceType: lead?.serviceType || lead?.preferredVisa, skillsAssessmentBody: lead?.skillsAssessmentBody || lead?.assessmentBody || lead?.mainAssessment }];
};
const getAssessmentBody = (lead, serviceIndex = -1) => {
  const selectedService = lead?.services?.[serviceIndex];
  const selectedBody = selectedService?.skillsAssessmentBody || selectedService?.assessmentBody || selectedService?.mainAssessment;
  if (selectedBody && isGenericAssessmentRow(selectedService)) return selectedBody;
  const row = getAssessmentRows(lead).find(isGenericAssessmentRow);
  return row?.skillsAssessmentBody || row?.assessmentBody || row?.mainAssessment || 'Skills assessment';
};
const getAssessmentCountry = (lead, serviceIndex = -1) => {
  const selectedService = lead?.services?.[serviceIndex];
  const row = selectedService && isGenericAssessmentRow(selectedService)
    ? selectedService
    : getAssessmentRows(lead).find(isGenericAssessmentRow);
  const value = String(row?.productLine || '').trim();
  if (!value) return '';
  const normalized = value.toUpperCase();
  if (normalized === 'USA') return 'United States';
  if (normalized === 'UK') return 'United Kingdom';
  if (normalized === 'AUSTRALIA') return 'Australia';
  if (normalized === 'EUROPE') return 'Europe';
  return defaultCountries.find(country => country.code === normalized || country.name.toUpperCase() === normalized)?.name || value;
};
const isGenericAssessmentRow = row => {
  const body = row?.skillsAssessmentBody || row?.assessmentBody || row?.mainAssessment;
  const type = String(row?.serviceType || row?.preferredVisa || '').toLowerCase().replace(/[^a-z]/g, '');
  const isSkillAssessmentType = type.includes('skillassessment') || type.includes('skillsassessment');
  if (type.startsWith('tra') || isSkillAssessmentType) {
    if (body) return !isTraAssessmentBody(body);
    return isSkillAssessmentType;
  }
  if (type) return false;
  return Boolean(body && !isTraAssessmentBody(body));
};
const getCourse = (lead, serviceIndex = -1) => {
  const selectedService = lead?.services?.[serviceIndex];
  const sources = [selectedService, lead, ...(lead?.services || []).filter(service => service && typeof service === 'object')].filter(Boolean);
  for (const source of sources) {
    const value = source.programName || source.courseName || source.course || source.jobTitle || source.occupation;
    if (value) return value;
  }
  return '';
};
const getStatus = progress => {
  const values = stages.flatMap(stage => stage.factors.map((_, index) => progress.stages?.[stage.code]?.[String(index)] || {}));
  if (values.every(item => ['Completed', 'Not Applicable'].includes(item.status))) return 'Completed';
  if (values.some(item => item.status === 'In Progress' || item.status === 'Completed')) return 'In Progress';
  return 'Not Started';
};

export default function SkillAssessmentDetail() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const requestedServiceIndex = Number.parseInt(searchParams.get('serviceIndex') || '', 10);
  const serviceIndex = Number.isInteger(requestedServiceIndex) ? requestedServiceIndex : -1;
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canEditLeads = hasPermission('skill_assessment', 'edit');
  const [lead, setLead] = useState(null);
  const [progress, setProgress] = useState(createEmptyProgress);
  const [draftProgress, setDraftProgress] = useState(createEmptyProgress);
  const [documents, setDocuments] = useState([]);
  const [notes, setNotes] = useState([]);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState('Current Stage');
  const [selectedStageCode, setSelectedStageCode] = useState('PREP');
  const [quickUpdate, setQuickUpdate] = useState({ factor: '0', status: 'Pending', date: '' });
  const [savingFactor, setSavingFactor] = useState('');
  const [notice, setNotice] = useState('');
  const [uploadingCategory, setUploadingCategory] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [credentialDraft, setCredentialDraft] = useState({ body: '', traId: '', traPassword: '', traSecurityQA: [{ question: '', answer: '', custom: false }] });
  const [savingCredentials, setSavingCredentials] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setLoadError('');
    setLead(null);
    setNotice('');
    try {
      const [leadResponse, documentResponse, noteResponse, activityResponse] = await Promise.all([
        axios.get(`/api/leads/${id}`, { params: { module: 'skill_assessment' } }),
        axios.get(`/api/documents/lead/${id}`, { params: { module: 'skill_assessment', serviceIndex } }),
        axios.get(`/api/leads/${id}/notes`, { params: { module: 'skill_assessment' } }),
        axios.get(`/api/activities/lead/${id}`, { params: { module: 'skill_assessment' } }),
      ]);
      const fetchedLead = leadResponse.data;
      const hasSkillAssessment = getAssessmentRows(fetchedLead).some(isGenericAssessmentRow);
      if (!hasSkillAssessment) throw new Error('This lead does not have a skills assessment service.');
      const selectedService = fetchedLead.services?.[serviceIndex];
      const selectedServiceIsGeneric = isGenericAssessmentRow(selectedService);
      const body = getAssessmentBody(fetchedLead, serviceIndex);
      const serviceRows = (fetchedLead.services || []).filter(service => service && typeof service === 'object');
      const credentialRow = (selectedServiceIsGeneric ? selectedService : null) || serviceRows.find(row => isGenericAssessmentRow(row)
        && (!row.skillsAssessmentBody || (row.skillsAssessmentBody || row.assessmentBody || row.mainAssessment) === body))
        || (isGenericAssessmentRow(fetchedLead) ? fetchedLead : null);
      const rootAssessment = {
        serviceType: fetchedLead.serviceType || fetchedLead.preferredVisa,
        skillsAssessmentBody: fetchedLead.skillsAssessmentBody || fetchedLead.assessmentBody || fetchedLead.mainAssessment,
      };
      const rootCredentialsBelongToBody = isGenericAssessmentRow(rootAssessment)
        && rootAssessment.skillsAssessmentBody === body;
      const securityQA = Array.isArray(credentialRow?.traSecurityQA) && credentialRow.traSecurityQA.length
        ? credentialRow.traSecurityQA
        : [{
          question: credentialRow?.traSecurityQuestion || (rootCredentialsBelongToBody ? fetchedLead.traSecurityQuestion : '') || '',
          answer: credentialRow?.traSecurityAnswer || (rootCredentialsBelongToBody ? fetchedLead.traSecurityAnswer : '') || '',
          custom: false,
        }];
      setCredentialDraft({
        body,
        traId: credentialRow?.traId || (rootCredentialsBelongToBody ? fetchedLead.traId : '') || '',
        traPassword: credentialRow?.traPassword || (rootCredentialsBelongToBody ? fetchedLead.traPassword : '') || '',
        traSecurityQA: securityQA.map(item => ({ ...item, custom: Boolean(item.custom || (item.question && !TRA_SECURITY_QUESTIONS.includes(item.question))) })),
      });
      const fetchedProgress = normalizeProgress(fetchedLead.skillAssessmentProgress);
      setLead(fetchedLead);
      setProgress(fetchedProgress);
      setDraftProgress(fetchedProgress);
      const firstOpenStage = stages.find(stage => !stageIsComplete(fetchedProgress, stage)) || stages[stages.length - 1];
      setSelectedStageCode(firstOpenStage.code);
      const firstFactor = fetchedProgress.stages?.[firstOpenStage.code]?.['0'] || {};
      setQuickUpdate({ factor: '0', status: firstFactor.status || 'Pending', date: firstFactor.date || '' });
      setDocuments(documentResponse.data || []);
      setNotes(noteResponse.data || []);
      setActivities(activityResponse.data || []);
    } catch (error) {
      setLoadError(error.response?.data?.detail || error.message || 'Could not load skills assessment details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [id, serviceIndex]);

  const updateCredentialQuestion = (index, changes) => setCredentialDraft(current => ({
    ...current,
    traSecurityQA: current.traSecurityQA.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item),
  }));

  const saveCredentials = async event => {
    event.preventDefault();
    if (!canEditLeads || savingCredentials) return;
    const credentials = {
      traId: credentialDraft.traId,
      traPassword: credentialDraft.traPassword,
      traSecurityQA: (credentialDraft.traSecurityQA || []).map(({ question, answer }) => ({ question, answer })).filter(item => item.question || item.answer),
    };
    const firstQA = credentials.traSecurityQA[0] || {};
    const selectedService = lead.services?.[serviceIndex];
    const selectedServiceMatches = isGenericAssessmentRow(selectedService)
      && (!(selectedService.skillsAssessmentBody || selectedService.assessmentBody || selectedService.mainAssessment)
        || (selectedService.skillsAssessmentBody || selectedService.assessmentBody || selectedService.mainAssessment) === credentialDraft.body);
    const matchingServiceIndex = selectedServiceMatches ? serviceIndex : (lead.services || []).findIndex(service => {
      if (!service || typeof service !== 'object' || !isGenericAssessmentRow(service)) return false;
      const serviceBody = service.skillsAssessmentBody || service.assessmentBody || service.mainAssessment;
      return !serviceBody || serviceBody === credentialDraft.body;
    });
    const rootBody = lead.skillsAssessmentBody || lead.assessmentBody || lead.mainAssessment;
    const rootType = String(lead.serviceType || lead.preferredVisa || '').toLowerCase();
    const rootMatches = rootBody
      ? Boolean(!isTraAssessmentBody(rootBody) && rootBody === credentialDraft.body)
      : rootType.includes('skill assessment');
    const updates = {};
    if (matchingServiceIndex >= 0) {
      updates.services = lead.services.map((service, index) => index === matchingServiceIndex ? {
        ...service,
        ...credentials,
        traSecurityQuestion: firstQA.question || '',
        traSecurityAnswer: firstQA.answer || '',
      } : service);
    }
    if (rootMatches) {
      Object.assign(updates, credentials, {
        traSecurityQuestion: firstQA.question || '',
        traSecurityAnswer: firstQA.answer || '',
      });
    }
    setSavingCredentials(true);
    setNotice('');
    try {
      await axios.patch(`/api/leads/${id}?module=skill_assessment`, updates);
      setLead(current => ({
        ...current,
        ...(rootMatches ? updates : {}),
        ...(updates.services ? { services: updates.services } : {}),
      }));
      setNotice('Skills assessment login details saved.');
      const activityResponse = await axios.get(`/api/activities/lead/${id}`, { params: { module: 'skill_assessment' } });
      setActivities(activityResponse.data || []);
    } catch (error) {
      setNotice(error.response?.data?.detail || 'Could not save skills assessment login details.');
    } finally {
      setSavingCredentials(false);
    }
  };

  const activeStageIndex = stages.findIndex(stage => !stageIsComplete(progress, stage));
  const currentStageIndex = activeStageIndex < 0 ? stages.length - 1 : activeStageIndex;
  const selectedStageIndex = Math.max(0, stages.findIndex(stage => stage.code === selectedStageCode));
  const selectedStage = stages[selectedStageIndex];
  const allStagesComplete = stages.every(stage => stageIsComplete(progress, stage));
  const selectedStageComplete = stageIsComplete(progress, selectedStage);
  const selectedItems = selectedStage.factors.map((_, index) => draftProgress.stages?.[selectedStage.code]?.[String(index)] || { status: 'Pending', date: '', notes: '' });
  const skillDocuments = useMemo(() => documents.filter(document => String(document.category || '').toLowerCase().startsWith('skill assessment - ')), [documents]);
  const progressStatus = getStatus(progress);

  const updateDraftFactor = (stageCode, factorIndex, changes) => setDraftProgress(current => ({
    ...current,
    stages: {
      ...current.stages,
      [stageCode]: {
        ...(current.stages?.[stageCode] || {}),
        [String(factorIndex)]: { ...(current.stages?.[stageCode]?.[String(factorIndex)] || { status: 'Pending', date: '', notes: '' }), ...changes },
      },
    },
  }));

  const saveFactor = async (stageCode, factorIndex, changes = {}) => {
    const targetStageIndex = stages.findIndex(stage => stage.code === stageCode);
    if (targetStageIndex > currentStageIndex) {
      setNotice(`Complete ${stages[currentStageIndex].title} before updating another stage.`);
      return;
    }
    const previous = draftProgress.stages?.[stageCode]?.[String(factorIndex)] || { status: 'Pending', date: '', notes: '' };
    const updatedProgress = {
      ...draftProgress,
      stages: {
        ...draftProgress.stages,
        [stageCode]: { ...draftProgress.stages[stageCode], [String(factorIndex)]: { ...previous, ...changes } },
      },
    };
    const nextStage = stages.find(stage => !stageIsComplete(updatedProgress, stage));
    updatedProgress.currentStage = nextStage?.code || stageCode;
    setSavingFactor(`${stageCode}-${factorIndex}`);
    setNotice('');
    try {
      await axios.patch(`/api/leads/${id}?module=skill_assessment`, { skillAssessmentProgress: updatedProgress });
      setProgress(updatedProgress);
      setDraftProgress(updatedProgress);
      const stage = stages.find(item => item.code === stageCode);
      if (stageIsComplete(updatedProgress, stage) && nextStage && targetStageIndex === currentStageIndex) {
        setSelectedStageCode(nextStage.code);
        const nextItem = updatedProgress.stages?.[nextStage.code]?.['0'] || {};
        setQuickUpdate({ factor: '0', status: nextItem.status || 'Pending', date: nextItem.date || '' });
        setNotice(`${stage.title} completed. ${nextStage.title} is now open.`);
      } else if (stageIsComplete(updatedProgress, stage) && !nextStage) {
        setNotice('All skills assessment stages are complete.');
      } else {
        setQuickUpdate(current => ({ ...current, factor: String(factorIndex), status: updatedProgress.stages[stageCode][String(factorIndex)].status || 'Pending', date: updatedProgress.stages[stageCode][String(factorIndex)].date || '' }));
        setNotice(allStagesComplete ? 'All skills assessment stages are complete.' : 'Progress saved. Complete every factor to unlock the next stage.');
      }
      const activityResponse = await axios.get(`/api/activities/lead/${id}`, { params: { module: 'skill_assessment' } });
      setActivities(activityResponse.data || []);
    } catch (error) {
      setNotice(error.response?.data?.detail || 'Could not save skills assessment progress.');
    } finally {
      setSavingFactor('');
    }
  };

  const uploadDocument = async (event, category) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('name', file.name);
    formData.append('category', `Skill Assessment - ${category}`);
    if (serviceIndex >= 0) formData.append('serviceIndex', String(serviceIndex));
    setUploadingCategory(category);
    setNotice('');
    try {
      await axios.post(`/api/documents/lead/${id}?module=skill_assessment`, formData);
      const [documentResponse, activityResponse] = await Promise.all([
        axios.get(`/api/documents/lead/${id}`, { params: { module: 'skill_assessment', serviceIndex } }),
        axios.get(`/api/activities/lead/${id}`, { params: { module: 'skill_assessment' } }),
      ]);
      setDocuments(documentResponse.data || []);
      setActivities(activityResponse.data || []);
      setNotice(`${category} document uploaded.`);
    } catch (error) {
      setNotice(error.response?.data?.detail || `Could not upload ${category} document.`);
    } finally {
      setUploadingCategory('');
      event.target.value = '';
    }
  };

  const saveNote = async event => {
    event.preventDefault();
    const body = noteDraft.trim();
    if (!body || savingNote) return;
    setSavingNote(true);
    try {
      const formData = new FormData();
      formData.append('body', body);
      await axios.post(`/api/leads/${id}/notes?module=skill_assessment`, formData);
      const [noteResponse, activityResponse] = await Promise.all([
        axios.get(`/api/leads/${id}/notes`, { params: { module: 'skill_assessment' } }),
        axios.get(`/api/activities/lead/${id}`, { params: { module: 'skill_assessment' } }),
      ]);
      setNotes(noteResponse.data || []);
      setActivities(activityResponse.data || []);
      setNoteDraft('');
    } catch (error) {
      setNotice(error.response?.data?.detail || 'Could not save the note.');
    } finally {
      setSavingNote(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-sky-800">Loading skills assessment details...</div>;
  if (!lead) return <div className="space-y-4 p-6"><div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{loadError || 'Skills assessment profile not found.'}</div><button type="button" onClick={() => navigate('/skill-assessment')} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"><ArrowLeft className="h-4 w-4" /> Back to Skills assessment</button></div>;

  return <div className="space-y-6">
    {loadError && <div role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{loadError}</div>}
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
      <button type="button" onClick={() => navigate('/skill-assessment')} className="inline-flex items-center text-sm font-semibold text-slate-500 hover:text-sky-800"><ArrowLeft className="mr-2 h-4 w-4" /> Skills assessment list</button>
      <span className={'rounded-full px-3 py-1.5 text-xs font-semibold ' + (progressStatus === 'Completed' ? 'bg-emerald-100 text-emerald-800' : progressStatus === 'In Progress' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700')}>{progressStatus}</span>
    </div>

    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      {canEditLeads && <div className="mb-4 flex justify-end"><Link to={`/leads/${id}/edit?module=skill_assessment`} className="inline-flex items-center gap-2 rounded-lg border border-sky-200 bg-white px-3.5 py-2 text-sm font-semibold text-sky-800 shadow-sm hover:bg-sky-50"><Edit2 className="h-4 w-4" /> Edit Lead</Link></div>}
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Client</p><p className="mt-1 text-sm font-semibold text-slate-900">{lead.fullName || 'Unnamed client'}</p></div>
        <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Assessment Body</p><p className="mt-1 text-sm font-medium text-slate-900">{getAssessmentBody(lead, serviceIndex)}</p></div>
        {getAssessmentCountry(lead, serviceIndex) && <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Country</p><p className="mt-1 text-sm font-medium text-slate-900">{getAssessmentCountry(lead, serviceIndex)}</p></div>}
        <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Mobile</p><p className="mt-1 text-sm font-medium text-slate-900">{lead.phone || lead.phoneNumbers?.find(number => number.isPreferred)?.contactNumber || '-'}</p></div>
        <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Email</p><p className="mt-1 break-all text-sm font-medium text-slate-900">{lead.email || lead.emailAddresses?.find(item => item.isPreferred)?.emailAddress || '-'}</p></div>
        <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Program / Course</p><p className="mt-1 text-sm font-medium text-slate-900">{getCourse(lead, serviceIndex) || '-'}</p></div>
        <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Lead ID</p><p className="mt-1 text-sm font-medium text-slate-900">{lead.leadCode || '-'}</p></div>
      </div>
      <form onSubmit={saveCredentials} className="mt-6 border-t border-slate-200 pt-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-semibold text-slate-900">Assessment Login Details</h3><p className="mt-1 text-sm text-slate-500">Store the ID, password and security answers for {credentialDraft.body || 'this assessment body'}.</p></div>
          {canEditLeads && <button type="submit" disabled={savingCredentials} className="rounded-lg bg-sky-800 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-900 disabled:opacity-50">{savingCredentials ? 'Saving...' : 'Save details'}</button>}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">Assessment ID<input type="text" value={credentialDraft.traId} disabled={!canEditLeads} onChange={event => setCredentialDraft(current => ({ ...current, traId: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 disabled:bg-slate-50" autoComplete="off" /></label>
          <label className="text-sm font-medium text-slate-700">Assessment Password<input type="password" value={credentialDraft.traPassword} disabled={!canEditLeads} onChange={event => setCredentialDraft(current => ({ ...current, traPassword: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 disabled:bg-slate-50" autoComplete="new-password" /></label>
          <div className="space-y-3 md:col-span-2">
            <p className="text-sm font-medium text-slate-700">Security Question &amp; Answer</p>
            {credentialDraft.traSecurityQA.map((row, index) => <div key={index} className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
              <div>
                <select disabled={!canEditLeads} value={row.custom || (row.question && !TRA_SECURITY_QUESTIONS.includes(row.question)) ? 'Other' : row.question} onChange={event => {
                  const value = event.target.value;
                  updateCredentialQuestion(index, value === 'Other'
                    ? { question: TRA_SECURITY_QUESTIONS.includes(row.question) ? '' : row.question, custom: true }
                    : { question: value, custom: false });
                }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 disabled:bg-slate-50"><option value="">Select Security Question</option>{TRA_SECURITY_QUESTIONS.map(question => <option key={question} value={question}>{question}</option>)}<option value="Other">Write my own question...</option></select>
                {(row.custom || (row.question && !TRA_SECURITY_QUESTIONS.includes(row.question))) && <input type="text" value={row.question || ''} disabled={!canEditLeads} onChange={event => updateCredentialQuestion(index, { question: event.target.value, custom: true })} placeholder="Type your security question" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 disabled:bg-slate-50" />}
              </div>
              <input type="text" aria-label="Security answer" value={row.answer || ''} disabled={!canEditLeads} onChange={event => updateCredentialQuestion(index, { answer: event.target.value })} placeholder="Security answer" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 disabled:bg-slate-50" />
              {canEditLeads && credentialDraft.traSecurityQA.length > 1 && <button type="button" onClick={() => setCredentialDraft(current => ({ ...current, traSecurityQA: current.traSecurityQA.filter((_, rowIndex) => rowIndex !== index) }))} className="mb-1 rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50" aria-label="Remove security question"><Trash2 className="h-4 w-4" /></button>}
            </div>)}
            {canEditLeads && <button type="button" onClick={() => setCredentialDraft(current => ({ ...current, traSecurityQA: [...current.traSecurityQA, { question: '', answer: '', custom: false }] }))} className="inline-flex items-center gap-1 rounded-lg border border-sky-200 px-3 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-50"><Plus className="h-4 w-4" /> Add security Q&amp;A</button>}
          </div>
        </div>
      </form>
    </section>

    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 pt-2"><div className="flex flex-wrap gap-1">
        {['Current Stage', 'Documents', 'Notes & Follow-up', 'Activity Log'].map(tab => <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={`border-b-2 px-4 py-3 text-sm font-medium ${activeTab === tab ? 'border-emerald-700 text-emerald-900' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>{tab}</button>)}
      </div></div>
      {notice && <p role="status" className="px-5 pt-3 text-sm text-emerald-800">{notice}</p>}

      {activeTab === 'Current Stage' && <div className="grid grid-cols-1 gap-5 p-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <aside className="h-fit rounded-lg border border-slate-200 p-5">
          <h3 className="text-lg font-semibold text-slate-900">Skills assessment progress</h3>
          <p className="mt-1 text-sm text-slate-500">Finish each step before the next unlocks.</p>
          <div className="mt-6 space-y-1">{stages.map((stage, stageIndex) => {
            const items = stage.factors.map((_, index) => progress.stages?.[stage.code]?.[String(index)] || { status: 'Pending', date: '' });
            const complete = stageIsComplete(progress, stage);
            const locked = stages.slice(0, stageIndex).some(previous => !stageIsComplete(progress, previous));
            const inProgress = !complete && !locked && stageIndex === currentStageIndex;
            const selected = selectedStage.code === stage.code;
            return <button key={stage.code} type="button" disabled={locked} aria-current={selected ? 'step' : undefined} onClick={() => {
              setSelectedStageCode(stage.code);
              const item = draftProgress.stages?.[stage.code]?.['0'] || items[0] || {};
              setQuickUpdate({ factor: '0', status: item.status || 'Pending', date: item.date || '' });
            }} className={`flex w-full gap-3 rounded-lg border p-3 text-left transition disabled:cursor-not-allowed ${selected ? 'border-sky-300 bg-sky-50/70' : inProgress ? 'border-amber-400 bg-amber-50/60' : 'border-transparent'} ${!locked ? 'hover:border-slate-300 hover:bg-slate-50' : ''}`}>
              <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${complete ? 'bg-emerald-600 text-white' : locked ? 'border border-slate-200 bg-slate-50 text-slate-400' : 'bg-amber-500 text-white'}`}>{complete ? <Check className="h-4 w-4" /> : locked ? '·' : stageIndex + 1}</span>
              <span><span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-900">{stage.title}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${complete ? 'bg-emerald-100 text-emerald-800' : locked ? 'bg-slate-100 text-slate-500' : 'bg-amber-100 text-amber-800'}`}>{complete ? 'COMPLETED' : locked ? 'NOT STARTED' : 'IN PROGRESS'}</span></span><span className="mt-1 block text-sm text-slate-500">{stage.description}</span><span className="mt-1 block text-xs text-slate-500">{locked ? 'Locked' : complete ? (items.map(item => item.date).filter(Boolean).join(' · ') || 'Completed') : 'In progress'}</span></span>
            </button>;
          })}</div>
        </aside>

        <div className="min-w-0 overflow-hidden">
          <section className={`mb-4 rounded-xl border p-4 ${selectedStageComplete ? 'border-emerald-300 bg-emerald-50/60' : 'border-amber-300 bg-amber-50/60'}`}>
            <div className="flex items-start gap-3"><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold text-white ${selectedStageComplete ? 'bg-emerald-600' : 'bg-amber-500'}`}>{selectedStageComplete ? <Check className="h-4 w-4" /> : selectedStageIndex + 1}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-slate-900">{allStagesComplete ? 'Skills assessment complete' : selectedStage.title}</h2><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${selectedStageComplete ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{allStagesComplete ? 'COMPLETED' : selectedStageComplete ? 'SUBMITTED' : 'IN PROGRESS'}</span></div><p className="mt-1 text-sm text-slate-600">{allStagesComplete ? 'All assessment stages are complete.' : selectedStage.description}</p></div></div>
          </section>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 p-1">
            <div><h2 className="px-3 py-3 text-xl font-semibold text-slate-900">Step {selectedStageIndex + 1} - {selectedStage.title}</h2><p className="px-3 pb-2 text-sm text-slate-500">{getAssessmentBody(lead, serviceIndex)}{getAssessmentCountry(lead, serviceIndex) ? ` · ${getAssessmentCountry(lead, serviceIndex)}` : ''}</p><p className="px-3 pb-3 text-sm text-slate-600">{selectedStageComplete ? 'This step is complete. You can still review or edit its saved factors.' : `${selectedStage.factors.length} factors in this step - update each one below or use Quick update.`}</p></div>
            <div className="flex gap-2 px-3 pb-3"><button type="button" disabled={selectedStageIndex === 0} onClick={() => setSelectedStageCode(stages[selectedStageIndex - 1].code)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">← Step Back</button>{currentStageIndex >= 0 && selectedStageIndex < currentStageIndex && <button type="button" onClick={() => setSelectedStageCode(stages[currentStageIndex].code)} className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-900">Go to Current Step →</button>}</div>
          </div>
          <div className="max-h-[65vh] space-y-3 overflow-y-auto p-2">{selectedStage.factors.map((factor, index) => {
            const item = selectedItems[index];
            const key = `${selectedStage.code}-${index}`;
            return <article key={key} className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-3"><div><h3 className="font-medium text-slate-900">{index + 1}. {factor}</h3><p className="text-xs text-slate-500">{item.status === 'Pending' ? 'Update this assessment step' : 'Updated'}</p></div><span className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm">{item.status}</span></div>
              <div className="mt-3 grid grid-cols-1 items-end gap-3 lg:grid-cols-[minmax(150px,1fr)_minmax(180px,1fr)_auto]">
                <label className="text-sm text-slate-700">Date<input type="date" value={item.date || ''} onChange={event => updateDraftFactor(selectedStage.code, index, { date: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>
                <label className="text-sm text-slate-700">Status<select value={item.status || 'Pending'} onChange={event => updateDraftFactor(selectedStage.code, index, { status: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">{statuses.map(status => <option key={status}>{status}</option>)}</select></label>
                <button type="button" disabled={Boolean(savingFactor)} onClick={() => saveFactor(selectedStage.code, index, item)} className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50">{savingFactor === key ? 'Saving…' : '▣ Update'}</button>
              </div>
              <label className="mt-3 block text-sm text-slate-700">Notes<textarea maxLength={500} value={item.notes || ''} onChange={event => updateDraftFactor(selectedStage.code, index, { notes: event.target.value })} placeholder={`Add notes about ${factor.toLowerCase()}...`} className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 p-3" /></label>
              <p className="mt-1 text-right text-xs text-slate-500">{(item.notes || '').length}/500</p>
            </article>;
          })}</div>
          <form className="border-t border-slate-200 bg-slate-50 p-4" onSubmit={event => { event.preventDefault(); const item = draftProgress.stages?.[selectedStage.code]?.[quickUpdate.factor] || {}; saveFactor(selectedStage.code, Number(quickUpdate.factor), { status: quickUpdate.status, date: quickUpdate.date, notes: item.notes || '' }); }}>
            <h3 className="mb-3 text-sm font-medium uppercase tracking-wide text-slate-600">Quick Update — one factor at a time</h3><div className="grid grid-cols-1 items-end gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1.5fr_1fr_1fr_auto]">
              <label className="text-sm text-slate-700">Stage<select value={selectedStage.code} disabled className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">{stages.map(stage => <option key={stage.code} value={stage.code}>{stage.title}</option>)}</select></label>
              <label className="text-sm text-slate-700">Factor<select value={quickUpdate.factor} onChange={event => { const value = event.target.value; const item = draftProgress.stages?.[selectedStage.code]?.[value] || { status: 'Pending', date: '' }; setQuickUpdate({ factor: value, status: item.status || 'Pending', date: item.date || '' }); }} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">{selectedStage.factors.map((factor, index) => <option key={factor} value={index}>{index + 1}. {factor}</option>)}</select></label>
              <label className="text-sm text-slate-700">Status<select value={quickUpdate.status} onChange={event => setQuickUpdate(current => ({ ...current, status: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">{statuses.map(status => <option key={status}>{status}</option>)}</select></label>
              <label className="text-sm text-slate-700">Date<input type="date" value={quickUpdate.date} onChange={event => setQuickUpdate(current => ({ ...current, date: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>
              <button type="submit" disabled={Boolean(savingFactor)} className="rounded-lg bg-emerald-800 px-4 py-2.5 font-semibold text-white disabled:opacity-50">▣ Update</button>
            </div>
          </form>
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{allStagesComplete ? 'All Skills assessment stages are complete. You can still review or edit a submitted step.' : selectedStageComplete ? `${selectedStage.title} is complete. ${stages[currentStageIndex]?.title || 'The assessment'} is the current step.` : `Complete every ${selectedStage.title} factor to submit this step and unlock the next one.`}</div>
        </div>
      </div>}

      {activeTab === 'Documents' && <div className="p-5"><p className="mb-4 text-sm text-slate-600">Upload and review files for this skills assessment.</p><div className="space-y-3">{documentCategories.map(category => {
        const matching = skillDocuments.filter(document => String(document.category || '').toLowerCase() === `skill assessment - ${category.toLowerCase()}`);
        const latest = matching[0];
        return <div key={category} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-5 py-4"><div className="min-w-0"><h3 className="font-medium text-slate-900">{category}</h3>{latest ? <a href={`/api/documents/download/${latest._id}`} target="_blank" rel="noreferrer" className="block truncate text-sm text-emerald-800 underline">{latest.originalFileName || latest.name || 'Uploaded'}{matching.length > 1 ? ` · ${matching.length} files` : ''}</a> : <p className="text-sm text-slate-500">No file uploaded</p>}</div><label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"><UploadCloud className="h-4 w-4" /><input type="file" className="sr-only" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.xls,.xlsx" disabled={Boolean(uploadingCategory)} onChange={event => uploadDocument(event, category)} />{uploadingCategory === category ? 'Uploading…' : latest ? 'Upload another' : 'Upload'}</label></div>;
      })}</div><p className="mt-3 text-xs text-slate-500">Allowed file types: PDF, Word, Excel, JPG, PNG. Maximum size: 10 MB.</p></div>}

      {activeTab === 'Notes & Follow-up' && <div className="p-5"><h3 className="mb-4 text-lg font-semibold">Notes &amp; Follow-up</h3><form onSubmit={saveNote} className="mb-5 space-y-3"><textarea value={noteDraft} onChange={event => setNoteDraft(event.target.value)} maxLength={5000} placeholder="Add a note about this skills assessment" className="min-h-28 w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700" /><button type="submit" disabled={!noteDraft.trim() || savingNote} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50">{savingNote ? 'Adding…' : 'Add note'}</button></form>{notes.length ? <div className="space-y-3">{notes.map(note => <article key={note._id} className="rounded-lg border border-slate-200 p-4"><p className="whitespace-pre-wrap text-sm text-slate-800">{note.body || note.content || ''}</p>{note.attachment?.filename && <a href={`/api/leads/notes/download/${note._id}`} className="mt-2 inline-block text-sm text-emerald-800 underline">{note.attachment.filename}</a>}<p className="mt-2 text-xs text-slate-500">{note.creatorName || ''}{note.createdAt ? ` · ${new Date(note.createdAt).toLocaleString()}` : ''}</p></article>)}</div> : <p className="text-sm text-slate-500">No notes yet.</p>}</div>}

      {activeTab === 'Activity Log' && <div className="p-5"><h3 className="mb-4 text-lg font-semibold">Activity Log</h3>{activities.length ? <div className="space-y-2">{activities.map((activity, index) => <div key={activity._id || `${activity.createdAt}-${index}`} className="rounded-lg border border-slate-200 p-4"><p className="text-sm text-slate-800">{activity.description || activity.body || activity.action || 'Activity recorded'}</p><p className="mt-1 text-xs text-slate-500">{activity.createdAt ? new Date(activity.createdAt).toLocaleString() : ''}{activity.userName ? ` · ${activity.userName}` : ''}</p></div>)}</div> : <p className="text-sm text-slate-500">No activity recorded yet.</p>}</div>}
    </section>
  </div>;
}
