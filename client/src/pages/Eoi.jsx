import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { AlertCircle, CheckCircle2, Eye, EyeOff, FileText, Loader2, Save, Trash2, Upload, X } from 'lucide-react';

const EOI_PAGE_SIZE = 10;

function calculateExpiryDate(value, years) {
  if (!value) return '';
  const [year, month, day] = value.split('-').map(Number);
  if (![year, month, day].every(Number.isFinite)) return '';
  const expiryYear = year + years;
  const expiryDay = Math.min(day, new Date(expiryYear, month, 0).getDate());
  return new Date(expiryYear, month - 1, expiryDay).toLocaleDateString();
}

const KNOWN_LABELS = [
  'applicant name', 'family name', 'given names', 'given name', 'first name', 'middle name', 'surname', 'date of birth', 'birth date',
  'gender', 'sex', 'country of birth', 'country of citizenship', 'citizenship', 'nationality', 'marital status',
  'passport number', 'passport country', 'passport issue date', 'passport expiry date', 'passport expiry',
  'country of passport', 'passport issue place', 'email address', 'email', 'phone number', 'phone',
  'mobile number', 'mobile', 'residential address', 'postal address', 'address', 'country of residence',
  'visa subclass', 'subclass', 'nominated occupation', 'nomination occupation', 'occupation', 'anzsco code',
  'does the client have a suitable skills assessment from the relevant assessing authority',
  'is this employment related to the nominated occupation', 'skills assessment', 'name of assessing authority',
  'assessing authority', 'assessment authority', 'date of skills assessment', 'assessment date',
  'english test score', 'english test', 'english language ability', 'english language competency', 'partner english level', 'partner english', 'points score', 'total points', 'state or territory nomination', 'state nomination',
  'visa type', 'expression of interest id', 'eoi initially submitted on', 'eoi last submitted on',
  'eoi id', 'eoi number', 'date submitted', 'date of submission',
  'other passports', 'status', 'last submitted on', 'partner skills', 'highest qualification', 'qualification',
  'employer name', 'position', 'reference number/receipt number', 'reference number', 'receipt number', 'date from', 'date to', 'country',
  'suitable skills assessment', 'credentialled community language', 'community language expiry date', 'community language',
  'australian study requirement', 'meets australian study requirement', 'australian study', 'regional study requirement', 'regional study',
  'professional year completion date', 'professional year date', 'professional year', 'specialist education', 'research doctoral degree',
];

const SORTED_LABELS = [...KNOWN_LABELS].sort((first, second) => second.length - first.length);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
}

function cleanLine(value) {
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function splitValueBeforeNextLabel(value) {
  const alternatives = SORTED_LABELS.map(escapeRegex).join('|');
  const nextLabel = new RegExp(`\\s+(?=(?:${alternatives})(?:\\b|\\s|:|：|\\())`, 'i');
  const boundary = value.search(nextLabel);
  return cleanLine(boundary >= 0 ? value.slice(0, boundary) : value);
}

function parseKnownLabel(line) {
  for (const label of SORTED_LABELS) {
    const pattern = new RegExp(`^\\s*${escapeRegex(label)}(?:\\s*\\([^)]*\\))?\\??\\s*(?:[:：]\\s*)?(.*)$`, 'i');
    const match = line.match(pattern);
    if (match) {
      const value = splitValueBeforeNextLabel(match[1]);
      const valueIsAnotherLabel = KNOWN_LABELS.includes(value.toLowerCase().replace(/[?:]/g, '').trim());
      return { label, value: valueIsAnotherLabel ? '' : value };
    }
  }
  return null;
}

function toDisplayLabel(label) {
  const friendlyName = label.replace(/\[[^\]]*\]/g, ' ').split('.').filter(Boolean).pop() || label;
  return cleanLine(friendlyName.replace(/[_*]+/g, ' ').replace(/\s+/g, ' ')).replace(/\b\w/g, letter => letter.toUpperCase());
}

function isSignaturePayload(value) {
  return typeof value === 'string' && value.includes('/Sig') && (value.includes('/Contents') || value.includes('/SubFilter'));
}

function prepareReviewFields(fields) {
  const encoder = new TextEncoder();
  const result = [];
  let bytes = 2;
  for (const field of fields) {
    if (!field.label || typeof field.value !== 'string' || !field.value || isSignaturePayload(field.value) || field.value.length > 20000) continue;
    const clean = { ...field, label: field.label.slice(0, 200) };
    const size = encoder.encode(JSON.stringify(clean)).length + 1;
    if (result.length >= 1000 || bytes + size > 1800000) continue;
    result.push(clean);
    bytes += size;
  }
  return result;
}

function extractFields(pages, pdfFormFields = []) {
  const fields = pdfFormFields
    .filter(field => field.label && field.value && !isSignaturePayload(field.value))
    .map((field, index) => ({ id: `pdf-field-${index}`, label: toDisplayLabel(field.label), value: field.value, page: null }));

  pages.forEach(({ page, text }) => {
    const lines = text.split(/\r?\n/).map(line => line.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).filter(Boolean);
    let detailNumber = 0;
    const addRawLine = (line, index) => fields.push({
      id: `${page}-${index}-detail-${detailNumber++}`,
      label: `PDF detail ${detailNumber}`,
      value: cleanLine(line),
      page,
    });
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const submissionHeader = line.match(/^Page\s+\d+\s+of\s+\d+\s+EOI last submitted on[:：]?\s+(.+?)\s+EOI ID[:：]?\s+(.+)$/i);
      if (submissionHeader) {
        fields.push({ id: `${page}-${index}-${fields.length}`, label: 'Last Submitted On', value: cleanLine(submissionHeader[1]), page });
        fields.push({ id: `${page}-${index}-${fields.length}`, label: 'EOI ID', value: cleanLine(submissionHeader[2]), page });
        continue;
      }
      if (/^Page\s+\d+(?:\s+of\s+\d+)?$/i.test(line)) continue;
      const parsed = parseKnownLabel(line);
      if (parsed) {
        let value = parsed.value;
        if (!value && index + 1 < lines.length && !parseKnownLabel(lines[index + 1])) {
          value = cleanLine(lines[index + 1]);
          index += 1;
        }
        if (value && value.length <= 20_000) {
          fields.push({ id: `${page}-${index}-${fields.length}`, label: toDisplayLabel(parsed.label), value, page });
        } else addRawLine(line, index);
      } else {
        addRawLine(line, index);
      }
    }
  });

  const seen = new Map();
  const unique = new Set();
  return prepareReviewFields(fields.filter(field => {
    const key = JSON.stringify([field.label.toLowerCase(), field.value, field.page]);
    if (unique.has(key)) return false;
    unique.add(key);
    return true;
  }).map(field => {
    const normalized = field.label.toLowerCase();
    const count = (seen.get(normalized) || 0) + 1;
    seen.set(normalized, count);
    return count > 1 ? { ...field, label: `${field.label} (${count})` } : field;
  }));
}

export default function Eoi() {
  const inputRef = useRef(null);
  const detailsRef = useRef(null);
  const [document, setDocument] = useState(null);
  const [sourceFile, setSourceFile] = useState(null);
  const [fields, setFields] = useState([]);
  const [records, setRecords] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, page: 1, pageSize: EOI_PAGE_SIZE, totalPages: 1 });
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [openingId, setOpeningId] = useState('');
  const [uploadingPointsId, setUploadingPointsId] = useState('');
  const [savingValidityDatesId, setSavingValidityDatesId] = useState('');
  const [visibleValidityDatesId, setVisibleValidityDatesId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [loadingRecords, setLoadingRecords] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const pages = document?.pages || selectedRecord?.pages || [];

  const loadRecords = async (pageToLoad = currentPage) => {
    setLoadingRecords(true);
    try {
      const response = await axios.get('/api/eoi/records', { params: { page: pageToLoad, page_size: EOI_PAGE_SIZE } });
      setRecords(response.data.items || []);
      setPagination(response.data);
      if (response.data.page !== currentPage) setCurrentPage(response.data.page);
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load saved EOI PDFs.');
    } finally {
      setLoadingRecords(false);
    }
  };

  useEffect(() => {
    loadRecords(currentPage);
  }, [currentPage]);

  const handleUpload = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setDocument(null);
    setSourceFile(null);
    setSelectedRecord(null);
    setFields([]);
    setError('');
    setNotice('');
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please choose a PDF file.');
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const response = await axios.post('/api/eoi/extract', formData);
      if (response.data.requiresOcr) {
        setDocument(null);
        setFields([]);
        setError('This PDF looks like a scanned image, so there is no selectable text to fill into the form. Please upload a text-based PDF.');
        return;
      }
      setDocument(response.data);
      setSourceFile(file);
      setSelectedRecord(null);
      setFields(extractFields(response.data.pages || [], response.data.formFields || []));
      setNotice(response.data.pagesWithoutText?.length
        ? `PDF text extracted. Page${response.data.pagesWithoutText.length === 1 ? '' : 's'} ${response.data.pagesWithoutText.join(', ')} has no selectable text, so review the original PDF for any scanned content.`
        : 'PDF details extracted. Review the values below, then save this EOI to the list.');
    } catch (uploadError) {
      setDocument(null);
      setFields([]);
      setError(uploadError.response?.data?.detail || 'Could not read this PDF. Please try another copy.');
    } finally {
      setUploading(false);
    }
  };

  const updateField = (fieldId, value) => {
    setFields(current => current.map(field => field.id === fieldId ? { ...field, value } : field));
  };

  const clearDocument = () => {
    setDocument(null);
    setSourceFile(null);
    setFields([]);
    setError('');
    setNotice('');
  };

  const saveNewRecord = async () => {
    if (!sourceFile || !document) return;
    setSaving(true);
    setError('');
    setNotice('');
    const formData = new FormData();
    formData.append('file', sourceFile);
    formData.append('fields', JSON.stringify(prepareReviewFields(fields)));
    formData.append('page_count', String(document.pageCount || 0));
    try {
      const response = await axios.post('/api/eoi/records', formData);
      let savedRecord = response.data;
      let trackingSynced = false;
      try {
        await axios.post(`/api/eoi/tracking/sync-pdf/${savedRecord._id}`);
        trackingSynced = true;
      } catch {
        // EOI Tracking also imports this saved PDF when its pages are opened.
      }
      setSelectedRecord(savedRecord);
      setFields(savedRecord.fields || []);
      setDocument(null);
      setSourceFile(null);
      setNotice(trackingSynced
        ? 'EOI saved and added to EOI Tracking. Its PDF details now feed Points & Evidence and Overview.'
        : 'EOI saved. It will sync into EOI Tracking the next time that section is opened.');
      await loadRecords(1);
      requestAnimationFrame(() => detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not save this EOI. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const openRecord = async recordId => {
    setOpeningId(recordId);
    setError('');
    setNotice('');
    try {
      const response = await axios.get(`/api/eoi/records/${recordId}`);
      let record = response.data;
      if (record.reparsed) {
        const correctedFields = extractFields(record.pages || [], record.formFields || []);
        record = { ...record, fields: correctedFields };
        try {
          const updated = await axios.put(`/api/eoi/records/${recordId}`, { fields: correctedFields });
          record = updated.data;
          await loadRecords();
          setNotice('This saved PDF was re-read page by page and its extracted details were corrected.');
        } catch {
          setNotice('This saved PDF was re-read page by page. Choose Save changes to keep the corrected fields.');
        }
      }
      try {
        await axios.post(`/api/eoi/tracking/sync-pdf/${recordId}`);
      } catch {
        // Keep the saved PDF open; EOI Tracking will retry its import.
      }
      setDocument(null);
      setSourceFile(null);
      setSelectedRecord(record);
      setFields(prepareReviewFields(record.fields || []));
      requestAnimationFrame(() => detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (openError) {
      setError(openError.response?.data?.detail || 'Could not open this EOI record.');
    } finally {
      setOpeningId('');
    }
  };

  const saveChanges = async () => {
    if (!selectedRecord) return;
    setUpdating(true);
    setError('');
    setNotice('');
    try {
      const response = await axios.put(`/api/eoi/records/${selectedRecord._id}`, { fields: prepareReviewFields(fields) });
      setSelectedRecord(response.data);
      setFields(response.data.fields || []);
      let trackingSynced = false;
      try {
        await axios.post(`/api/eoi/tracking/sync-pdf/${selectedRecord._id}`);
        trackingSynced = true;
      } catch {
        // Keep the PDF changes; EOI Tracking will retry its import on the next visit.
      }
      setNotice(trackingSynced
        ? 'EOI details updated. Overview and Points & Evidence have been refreshed from this PDF.'
        : 'EOI details updated. EOI Tracking will refresh from this PDF the next time it is opened.');
      await loadRecords();
    } catch (updateError) {
      setError(updateError.response?.data?.detail || 'Could not update this EOI. Please try again.');
    } finally {
      setUpdating(false);
    }
  };

  const deleteRecord = async (event, record) => {
    event.stopPropagation();
    if (!window.confirm(`Move ${record.fileName} and its EOI details to Trash? You can restore it later.`)) return;

    setDeletingId(record._id);
    setError('');
    try {
      await axios.delete(`/api/eoi/records/${record._id}`);
      if (selectedRecord?._id === record._id) {
        setSelectedRecord(null);
        setFields([]);
      }
      setNotice(`${record.fileName} was moved to Trash.`);
      const nextPage = records.length === 1 && currentPage > 1 ? currentPage - 1 : currentPage;
      if (nextPage !== currentPage) setCurrentPage(nextPage);
      else await loadRecords(currentPage);
    } catch (deleteError) {
      setError(deleteError.response?.data?.detail || 'Could not delete this EOI. Please try again.');
    } finally {
      setDeletingId('');
    }
  };

  const uploadPointsPdf = async (event, record) => {
    event.stopPropagation();
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please choose a PDF file for the EOI Points document.');
      return;
    }
    setUploadingPointsId(record._id);
    setError('');
    setNotice('');
    const formData = new FormData();
    formData.append('file', file);
    try {
      const response = await axios.post(`/api/eoi/records/${record._id}/points-pdf`, formData);
      setRecords(current => current.map(item => item._id === record._id ? response.data : item));
      if (selectedRecord?._id === record._id) setSelectedRecord(current => ({ ...current, ...response.data }));
      setNotice(`EOI Points PDF saved for ${record.applicantName || record.fileName}.`);
    } catch (uploadError) {
      setError(uploadError.response?.data?.detail || 'Could not upload the EOI Points PDF.');
    } finally {
      setUploadingPointsId('');
    }
  };

  const updateValidityDate = (recordId, key, value) => {
    setRecords(current => current.map(record => record._id === recordId
      ? { ...record, manualValidityDates: { ...(record.manualValidityDates || {}), [key]: value } }
      : record));
  };

  const saveValidityDates = async (event, record) => {
    event.stopPropagation();
    setSavingValidityDatesId(record._id);
    setError('');
    setNotice('');
    const dates = record.manualValidityDates || {};
    try {
      const response = await axios.patch(`/api/eoi/records/${record._id}/validity-dates`, {
        skillsAssessmentDate: dates.skillsAssessmentDate || '',
        skillsAssessmentYears: Number(dates.skillsAssessmentYears) === 3 ? 3 : 2,
        naatiDate: dates.naatiDate || '',
      });
      setRecords(current => current.map(item => item._id === record._id ? { ...item, manualValidityDates: response.data.manualValidityDates } : item));
      if (selectedRecord?._id === record._id) setSelectedRecord(current => ({ ...current, manualValidityDates: response.data.manualValidityDates }));
      let trackingSynced = false;
      try {
        await axios.post(`/api/eoi/tracking/sync-pdf/${record._id}`);
        trackingSynced = true;
      } catch {
        // EOI Tracking will import the saved dates the next time it refreshes.
      }
      setNotice(trackingSynced
        ? `Validity dates saved for ${record.applicantName || record.fileName}. 90-day expiry reminders have been refreshed.`
        : `Validity dates saved for ${record.applicantName || record.fileName}. EOI Tracking will refresh these dates when it next opens.`);
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not save the validity dates.');
    } finally {
      setSavingValidityDatesId('');
    }
  };

  const formatDate = value => value ? new Date(value).toLocaleDateString() : '—';

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-500">EOI <span className="mx-1 text-slate-300">/</span> PDF Uploads</p>
          <h1 className="text-2xl font-bold text-slate-900">Expression of Interest (EOI)</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">Upload an EOI PDF to extract its details into a review form.</p>
        </div>
        <div className="flex items-center gap-3">
          {document && <button type="button" onClick={clearDocument} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><X size={16} /> Clear PDF</button>}
          <button type="button" disabled={uploading} onClick={() => inputRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-900 disabled:cursor-wait disabled:opacity-70">
            {uploading ? <Loader2 size={17} className="animate-spin" /> : <Upload size={17} />}
            {uploading ? 'Reading PDF…' : document ? 'Upload another PDF' : 'Upload EOI PDF'}
          </button>
          <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={handleUpload} />
        </div>
      </div>

      {error && <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><AlertCircle size={18} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
      {notice && <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={18} className="mt-0.5 shrink-0" /><span>{notice}</span></div>}

      {document && <section className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600"><FileText size={21} /></div><div className="min-w-0"><h2 className="truncate text-lg font-bold text-slate-900" title={document.fileName}>Review EOI PDF: {document.fileName}</h2><p className="text-sm text-slate-500">{document.pageCount} {document.pageCount === 1 ? 'page' : 'pages'} · Review the extracted values before saving.</p></div></div>
          <button type="button" onClick={saveNewRecord} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-70">{saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}{saving ? 'Saving…' : 'Save EOI'}</button>
        </div>
        <EoiFields fields={fields} pages={pages} onChange={updateField} />
        <PdfPreview file={sourceFile} />
      </section>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Saved EOI PDFs</h2>
            <p className="mt-1 max-w-3xl text-sm text-slate-500">Manage each applicant’s PDF and enter assessment and NAATI dates. Expiry reminders appear 90 days before.</p>
          </div>
          <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">{pagination.total} saved</span>
        </div>
        {loadingRecords ? <div className="px-5 py-12 text-center text-sm text-slate-500">Loading saved EOIs…</div>
          : records.length === 0 ? <div className="px-5 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500"><FileText size={22} /></div>
            <h3 className="mt-3 text-sm font-semibold text-slate-900">No saved EOI PDFs yet</h3>
            <p className="mt-1 text-sm text-slate-500">Upload an EOI PDF, review the extracted details, then choose “Save EOI”.</p>
          </div>
            : <div className="divide-y divide-slate-100">
              {records.map(record => {
                const manualValidityDates = record.manualValidityDates || {};
                const skillsAssessmentYears = Number(manualValidityDates.skillsAssessmentYears) === 3 ? 3 : 2;
                const skillsAssessmentExpiry = calculateExpiryDate(manualValidityDates.skillsAssessmentDate || '', skillsAssessmentYears);
                return <article key={record._id} className={`px-5 py-4 transition sm:px-6 ${selectedRecord?._id === record._id ? 'bg-sky-50/60' : 'hover:bg-slate-50/70'}`}>
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><FileText size={19} /></div>
                      <div className="min-w-0">
                        <h3 className="truncate font-semibold text-slate-900" title={record.applicantName || record.fileName}>{record.applicantName || record.fileName}</h3>
                        <p className="mt-0.5 truncate text-xs text-slate-500" title={record.fileName}>{record.fileName}</p>
                      </div>
                    </div>
                    <dl className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                      <div className="flex items-baseline gap-1.5"><dt className="text-slate-400">EOI</dt><dd className="font-medium text-slate-700">{record.eoiNumber || '—'}</dd></div>
                      <div className="flex items-baseline gap-1.5"><dt className="text-slate-400">Pages</dt><dd className="font-medium text-slate-700">{record.pageCount || '—'}</dd></div>
                      <div className="flex items-baseline gap-1.5"><dt className="text-slate-400">Uploaded by</dt><dd className="max-w-32 truncate font-medium text-slate-700" title={record.createdByName || '—'}>{record.createdByName || '—'}</dd></div>
                      <div className="flex items-baseline gap-1.5"><dt className="text-slate-400">Saved</dt><dd className="font-medium text-slate-700">{formatDate(record.createdAt)}</dd></div>
                    </dl>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button type="button" onClick={() => openRecord(record._id)} disabled={openingId === record._id || deletingId === record._id} className="inline-flex items-center justify-center rounded-lg bg-sky-800 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-sky-900 disabled:cursor-wait disabled:opacity-60">
                      {openingId === record._id ? <><Loader2 size={15} className="mr-1.5 animate-spin" />Opening…</> : 'Open details'}
                    </button>
                    <button type="button" onClick={event => deleteRecord(event, record)} disabled={deletingId === record._id || openingId === record._id} aria-label={`Delete ${record.fileName}`} title="Delete EOI" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-wait disabled:opacity-60">
                      {deletingId === record._id ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid gap-5 border-t border-slate-100 pt-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(230px,0.85fr)]">
                  <div className="min-w-0">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                      <h4 className="text-sm font-semibold text-slate-800">Validity dates</h4>
                      <div className="flex items-center gap-2">
                        <p className="text-xs text-slate-500">Reminders appear 90 days before expiry.</p>
                        <button type="button" onClick={event => { event.stopPropagation(); setVisibleValidityDatesId(current => current === record._id ? '' : record._id); }} aria-label={visibleValidityDatesId === record._id ? 'Hide manual validity date entries' : 'Show manual validity date entries'} aria-expanded={visibleValidityDatesId === record._id} aria-controls={`validity-dates-${record._id}`} title={visibleValidityDatesId === record._id ? 'Hide date entries' : 'Show date entries'} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-sky-200 hover:bg-sky-50 hover:text-sky-800">
                          {visibleValidityDatesId === record._id ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                    {visibleValidityDatesId === record._id && <div id={`validity-dates-${record._id}`} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                      <div className="min-w-0">
                        <fieldset className="mb-2">
                          <legend className="mb-1.5 block text-xs font-medium text-slate-600">Skills assessment validity</legend>
                          <div className="flex flex-wrap gap-x-4 gap-y-2">
                            {[2, 3].map(years => <label key={years} className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                              <input type="radio" name={`skills-assessment-years-${record._id}`} value={years} checked={skillsAssessmentYears === years} disabled={savingValidityDatesId === record._id} onChange={() => updateValidityDate(record._id, 'skillsAssessmentYears', years)} className="h-4 w-4 accent-sky-800 disabled:cursor-wait" />
                              <span>{years} years</span>
                            </label>)}
                          </div>
                        </fieldset>
                        <label className="block min-w-0"><span className="mb-1.5 block text-xs font-medium text-slate-600">Assessment date</span><input type="date" disabled={savingValidityDatesId === record._id} value={manualValidityDates.skillsAssessmentDate || ''} onChange={event => updateValidityDate(record._id, 'skillsAssessmentDate', event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:cursor-wait disabled:bg-slate-50 disabled:opacity-60" /></label>
                        {skillsAssessmentExpiry && <p className="mt-1.5 text-xs text-slate-500">Expires on {skillsAssessmentExpiry} ({skillsAssessmentYears} years)</p>}
                      </div>
                      <label className="block min-w-0"><span className="mb-1.5 block text-xs font-medium text-slate-600">NAATI issue date <span className="text-slate-400">· 5 years</span></span><input type="date" disabled={savingValidityDatesId === record._id} value={record.manualValidityDates?.naatiDate || ''} onChange={event => updateValidityDate(record._id, 'naatiDate', event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:cursor-wait disabled:bg-slate-50 disabled:opacity-60" /></label>
                      <button type="button" onClick={event => saveValidityDates(event, record)} disabled={savingValidityDatesId === record._id} className="inline-flex items-center justify-center gap-2 rounded-lg border border-sky-800 bg-sky-800 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-sky-900 disabled:cursor-wait disabled:opacity-60 sm:col-span-2 xl:col-span-1 xl:self-end">
                        {savingValidityDatesId === record._id ? <><Loader2 size={15} className="animate-spin" />Saving…</> : <><Save size={15} />Save dates</>}
                      </button>
                    </div>}
                  </div>

                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 xl:border-l xl:border-slate-100 xl:pl-5">
                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">EOI Points PDF</h4>
                      {record.pointsPdf ? <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                        <a href={record.pointsPdf.pdfUrl} target="_blank" rel="noreferrer" className="max-w-full truncate text-sm font-semibold text-sky-800 hover:text-sky-950" title={record.pointsPdf.fileName}>{record.pointsPdf.fileName}</a>
                        <span className="text-xs text-slate-500">{record.pointsPdf.pageCount || '—'} page(s)</span>
                      </div> : <p className="mt-1 text-sm text-slate-500">No points document uploaded</p>}
                    </div>
                    <label className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-600 transition hover:text-sky-800 ${uploadingPointsId === record._id ? 'pointer-events-none opacity-60' : ''}`}>
                      {uploadingPointsId === record._id ? <><Loader2 size={14} className="animate-spin" />Uploading…</> : <><Upload size={14} />{record.pointsPdf ? 'Replace PDF' : 'Upload PDF'}</>}
                      <input type="file" accept="application/pdf,.pdf" className="hidden" disabled={uploadingPointsId === record._id} onChange={event => uploadPointsPdf(event, record)} />
                    </label>
                  </div>
                </div>
              </article>;
              })}
            </div>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3.5 text-sm text-slate-600 sm:px-6">
          <span>Showing {pagination.total === 0 ? 0 : ((currentPage - 1) * pagination.pageSize) + 1}–{Math.min(currentPage * pagination.pageSize, pagination.total)} of {pagination.total}</span>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setCurrentPage(page => Math.max(1, page - 1))} disabled={loadingRecords || currentPage <= 1} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">Previous</button>
            <span className="whitespace-nowrap">Page {currentPage} of {pagination.totalPages}</span>
            <button type="button" onClick={() => setCurrentPage(page => Math.min(pagination.totalPages, page + 1))} disabled={loadingRecords || currentPage >= pagination.totalPages} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">Next</button>
          </div>
        </div>
      </section>

      {selectedRecord && <section ref={detailsRef} className="scroll-mt-5 overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-sky-700">Saved EOI details</p><h2 className="mt-1 text-lg font-bold text-slate-900">{selectedRecord.applicantName || selectedRecord.fileName}</h2><p className="mt-1 text-sm text-slate-500">{selectedRecord.fileName} · {selectedRecord.pageCount} {selectedRecord.pageCount === 1 ? 'page' : 'pages'}</p></div>
          <div className="flex items-center gap-2"><a href={selectedRecord.pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><FileText size={16} /> Open PDF</a><button type="button" onClick={saveChanges} disabled={updating} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-900 disabled:cursor-wait disabled:opacity-70">{updating ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}{updating ? 'Saving…' : 'Save changes'}</button></div>
        </div>
        <EoiFields fields={fields} pages={pages} onChange={updateField} />
        <PdfPreview url={selectedRecord.pdfUrl} />
      </section>}
    </div>
  );
}

function EoiFields({ fields, pages, onChange }) {
  const groups = new Map();
  fields.forEach(field => {
    const key = field.page || 'PDF form fields';
    groups.set(key, [...(groups.get(key) || []), field]);
  });
  const generalFields = groups.get('PDF form fields') || [];
  return <div className="space-y-6 p-5 sm:p-6">
    <p className="text-xs text-slate-500">Signature data is omitted from editable fields. Large forms may show a limited set of editable fields. The original PDF and full extracted page text remain available.</p>
    {generalFields.length > 0 && <section><h3 className="mb-3 border-b border-slate-100 pb-2 text-sm font-bold text-slate-800">PDF form fields</h3><div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">{generalFields.map(field => <EoiField key={field.id} field={field} onChange={onChange} />)}</div></section>}
    {!fields.length && <p className="rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-900">The PDF did not expose separate labeled values. Every page’s complete extracted content is included below in the form.</p>}
    {pages.length ? pages.map((page, index) => {
      const pageFields = groups.get(page.page) || [];
      const pageText = page.text || '(No selectable text on this page. Use the original PDF preview below to review it.)';
      return <section key={page.page || index} className="space-y-4">
        <h3 className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-800">Page {page.page || index + 1} of {pages.length}</h3>
        {pageFields.length > 0 && <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">{pageFields.map(field => <EoiField key={field.id} field={field} onChange={onChange} />)}</div>}
        <label className="block"><span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">All details from page {page.page || index + 1}</span><textarea readOnly value={pageText} rows={Math.min(80, Math.max(12, pageText.split('\n').length))} className="w-full resize-y rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-sm leading-6 text-slate-800 outline-none" /></label>
      </section>;
    }) : <p className="text-sm text-amber-800">Page text is unavailable. Use the original PDF preview below.</p>}
  </div>;
}

function EoiField({ field, onChange }) {
  return <label className="block min-w-0"><span className="mb-1.5 block truncate text-xs font-semibold uppercase tracking-wide text-slate-600">{field.label}</span>{field.value.length > 100 ? <textarea rows={3} maxLength={20000} value={field.value} onChange={event => onChange(field.id, event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /> : <input type="text" maxLength={20000} value={field.value} onChange={event => onChange(field.id, event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100" />}</label>;
}

function PdfPreview({ file, url }) {
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let objectUrl = '';
    let cancelled = false;
    setPreviewUrl('');
    setError('');

    const showPdf = blob => {
      objectUrl = window.URL.createObjectURL(blob);
      if (cancelled) window.URL.revokeObjectURL(objectUrl);
      else setPreviewUrl(objectUrl);
    };

    if (file) showPdf(file);
    else if (url) axios.get(url, { responseType: 'blob' })
      .then(response => showPdf(response.data))
      .catch(() => { if (!cancelled) setError('Could not load the original PDF preview.'); });

    return () => {
      cancelled = true;
      if (objectUrl) window.URL.revokeObjectURL(objectUrl);
    };
  }, [file, url]);

  return <section className="border-t border-slate-100 p-5 sm:p-6">
    <div className="mb-4"><h3 className="text-sm font-bold text-slate-800">Original PDF preview</h3><p className="mt-1 text-xs text-slate-500">Use this to compare the extracted form details with every original page.</p></div>
    {error ? <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</p>
      : previewUrl ? <iframe title="EOI PDF pages" src={previewUrl} className="h-[78vh] min-h-[520px] w-full rounded-xl border border-slate-200 bg-slate-100" />
        : <div className="flex h-40 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500"><Loader2 size={16} className="mr-2 animate-spin" />Loading PDF preview…</div>}
  </section>;
}
