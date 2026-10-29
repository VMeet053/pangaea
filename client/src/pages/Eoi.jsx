import React, { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { AlertCircle, CheckCircle2, FileText, Loader2, Save, Upload, X } from 'lucide-react';

const KNOWN_LABELS = [
  'applicant name', 'family name', 'given name', 'first name', 'middle name', 'surname', 'date of birth', 'birth date',
  'gender', 'sex', 'country of birth', 'country of citizenship', 'citizenship', 'nationality', 'marital status',
  'passport number', 'passport country', 'passport issue date', 'passport expiry date', 'passport expiry',
  'country of passport', 'passport issue place', 'passport expiry', 'email', 'email address', 'phone', 'phone number',
  'mobile', 'mobile number', 'residential address', 'postal address', 'address', 'country of residence',
  'visa subclass', 'subclass', 'occupation', 'nominated occupation', 'anzsco code', 'skills assessment',
  'assessment authority', 'assessment date', 'english test', 'english test score', 'points score', 'total points',
  'state nomination', 'state or territory nomination', 'visa type', 'eoi id', 'eoi number',
  'expression of interest id', 'date submitted', 'date of submission', 'partner skills', 'qualification',
  'highest qualification', 'employment', 'years of experience', 'regional study', 'professional year',
];

function cleanLine(value) {
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function looksLikeKnownLabel(line) {
  const normalized = line.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  return KNOWN_LABELS.includes(normalized) || KNOWN_LABELS.some(label => normalized.startsWith(`${label} `));
}

function toDisplayLabel(label) {
  const friendlyName = label.replace(/\[[^\]]*\]/g, ' ').split('.').filter(Boolean).pop() || label;
  return cleanLine(friendlyName.replace(/[_*]+/g, ' ').replace(/\s+/g, ' ')).replace(/\b\w/g, letter => letter.toUpperCase());
}

function isFieldLabel(label) {
  const cleaned = cleanLine(label);
  return cleaned.length <= 70
    && cleaned.split(/\s+/).length <= 9
    && !/[.!?;]/.test(cleaned)
    && !/^page\s+\d+$/i.test(cleaned)
    && !/^(please note|important|warning|note)$/i.test(cleaned);
}

function extractFields(pages, pdfFormFields = []) {
  const fields = pdfFormFields
    .filter(field => field.label && field.value)
    .map((field, index) => ({ id: `pdf-field-${index}`, label: toDisplayLabel(field.label), value: field.value, page: null }));

  pages.forEach(({ page, text }) => {
    const lines = text.split(/\r?\n/).map(cleanLine).filter(Boolean);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      let match = line.match(/^(.{2,90}?)\s*[:：]\s*(\S.*)$/);
      if (!match) match = line.match(/^(.{2,80}?)\s{2,}(\S.*)$/);

      if (match) {
        const label = cleanLine(match[1]).replace(/\s*\([^)]*\)\s*$/, '');
        const value = cleanLine(match[2]);
        if (label && value && isFieldLabel(label) && value.length <= 500 && !/^https?:\/\//i.test(label)) {
          fields.push({ id: `${page}-${index}-${fields.length}`, label: toDisplayLabel(label), value, page });
        }
        continue;
      }

      if (looksLikeKnownLabel(line) && index + 1 < lines.length) {
        const value = lines[index + 1];
        if (value && !looksLikeKnownLabel(value) && value.length <= 500) {
          fields.push({ id: `${page}-${index}-${fields.length}`, label: toDisplayLabel(line.replace(/:$/, '')), value, page });
          index += 1;
        }
      }
    }
  });

  const seen = new Map();
  return fields.filter((field, index) => fields.findIndex(candidate => candidate.label.toLowerCase() === field.label.toLowerCase() && candidate.value === field.value) === index).map(field => {
    const normalized = field.label.toLowerCase();
    const count = (seen.get(normalized) || 0) + 1;
    seen.set(normalized, count);
    return count > 1 ? { ...field, label: `${field.label} (${count})` } : field;
  });
}

export default function Eoi() {
  const inputRef = useRef(null);
  const detailsRef = useRef(null);
  const [document, setDocument] = useState(null);
  const [sourceFile, setSourceFile] = useState(null);
  const [fields, setFields] = useState([]);
  const [records, setRecords] = useState([]);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [openingId, setOpeningId] = useState('');
  const [loadingRecords, setLoadingRecords] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const fullText = useMemo(() => document
    ? document.pages.map(page => `Page ${page.page}\n${page.text || '(No selectable text found on this page.)'}`).join('\n\n')
    : selectedRecord?.fullText || '', [document, selectedRecord]);
  const pages = document?.pages || selectedRecord?.pages || [];

  const loadRecords = async () => {
    setLoadingRecords(true);
    try {
      const response = await axios.get('/api/eoi/records');
      setRecords(response.data || []);
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load saved EOI PDFs.');
    } finally {
      setLoadingRecords(false);
    }
  };

  useEffect(() => {
    loadRecords();
  }, []);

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
    const formData = new FormData();
    formData.append('file', sourceFile);
    formData.append('fields', JSON.stringify(fields));
    formData.append('full_text', fullText);
    formData.append('page_count', String(document.pageCount || 0));
    try {
      const response = await axios.post('/api/eoi/records', formData);
      setSelectedRecord(response.data);
      setFields(response.data.fields || []);
      setDocument(null);
      setSourceFile(null);
      setNotice('EOI saved. It is now in the saved list below.');
      await loadRecords();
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
      setDocument(null);
      setSourceFile(null);
      setSelectedRecord(response.data);
      setFields(response.data.fields || []);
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
    try {
      const response = await axios.put(`/api/eoi/records/${selectedRecord._id}`, { fields });
      setSelectedRecord(response.data);
      setFields(response.data.fields || []);
      setNotice('EOI details updated.');
      await loadRecords();
    } catch (updateError) {
      setError(updateError.response?.data?.detail || 'Could not update this EOI. Please try again.');
    } finally {
      setUpdating(false);
    }
  };

  const formatDate = value => value ? new Date(value).toLocaleDateString() : '—';

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-500">TRA <span className="mx-1 text-slate-300">/</span> EOI</p>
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
        <EoiFields fields={fields} onChange={updateField} />
        <PdfText pages={pages} />
        <PdfPreview file={sourceFile} />
      </section>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6"><div><h2 className="text-lg font-bold text-slate-900">Saved EOI PDFs</h2><p className="mt-1 text-sm text-slate-500">Select an EOI to open its saved details in the form.</p></div><span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">{records.length} saved</span></div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">PDF / Applicant</th><th className="px-5 py-3 font-semibold">EOI number</th><th className="px-5 py-3 font-semibold">Pages</th><th className="px-5 py-3 font-semibold">Uploaded by</th><th className="px-5 py-3 font-semibold">Saved on</th><th className="px-5 py-3" /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {loadingRecords ? <tr><td colSpan="6" className="px-5 py-10 text-center text-slate-500">Loading saved EOIs…</td></tr>
                : records.length === 0 ? <tr><td colSpan="6" className="px-5 py-10 text-center text-slate-500">No saved EOI PDFs yet. Upload a PDF, review it, then choose “Save EOI”.</td></tr>
                  : records.map(record => <tr key={record._id} onClick={() => openRecord(record._id)} className={`cursor-pointer transition hover:bg-sky-50 ${selectedRecord?._id === record._id ? 'bg-sky-50' : ''}`}>
                    <td className="px-5 py-3.5"><div className="flex min-w-56 items-center gap-3"><FileText size={18} className="shrink-0 text-sky-700" /><div className="min-w-0"><p className="truncate font-semibold text-slate-800" title={record.fileName}>{record.applicantName || record.fileName}</p><p className="truncate text-xs text-slate-500" title={record.fileName}>{record.fileName}</p></div></div></td>
                    <td className="px-5 py-3.5 text-slate-600">{record.eoiNumber || '—'}</td><td className="px-5 py-3.5 text-slate-600">{record.pageCount || '—'}</td><td className="px-5 py-3.5 text-slate-600">{record.createdByName || '—'}</td><td className="px-5 py-3.5 text-slate-600">{formatDate(record.createdAt)}</td>
                    <td className="px-5 py-3.5 text-right">{openingId === record._id ? <Loader2 size={16} className="inline animate-spin text-sky-700" /> : <span className="font-semibold text-sky-800">Open</span>}</td>
                  </tr>)}
            </tbody>
          </table>
        </div>
      </section>

      {selectedRecord && <section ref={detailsRef} className="scroll-mt-5 overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-sky-700">Saved EOI details</p><h2 className="mt-1 text-lg font-bold text-slate-900">{selectedRecord.applicantName || selectedRecord.fileName}</h2><p className="mt-1 text-sm text-slate-500">{selectedRecord.fileName} · {selectedRecord.pageCount} {selectedRecord.pageCount === 1 ? 'page' : 'pages'}</p></div>
          <div className="flex items-center gap-2"><a href={selectedRecord.pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><FileText size={16} /> Open PDF</a><button type="button" onClick={saveChanges} disabled={updating} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-900 disabled:cursor-wait disabled:opacity-70">{updating ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}{updating ? 'Saving…' : 'Save changes'}</button></div>
        </div>
        <EoiFields fields={fields} onChange={updateField} />
        <PdfText pages={pages} />
        <PdfPreview url={selectedRecord.pdfUrl} />
      </section>}
    </div>
  );
}

function EoiFields({ fields, onChange }) {
  if (!fields.length) return <div className="px-5 py-6 text-sm text-amber-800">No labeled form values were detected. The complete text from every page is shown below.</div>;

  const groups = new Map();
  fields.forEach(field => {
    const key = field.page || 'PDF form fields';
    groups.set(key, [...(groups.get(key) || []), field]);
  });
  const orderedGroups = [...groups.entries()].sort(([first], [second]) => {
    if (first === 'PDF form fields') return 1;
    if (second === 'PDF form fields') return -1;
    return Number(first) - Number(second);
  });

  return <div className="space-y-5 p-5 sm:p-6">
    {orderedGroups.map(([page, pageFields]) => <section key={page}>
      <h3 className="mb-3 border-b border-slate-100 pb-2 text-sm font-bold text-slate-800">{page === 'PDF form fields' ? page : `Page ${page} form details`}</h3>
      <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
        {pageFields.map(field => <label key={field.id} className="block min-w-0"><span className="mb-1.5 block truncate text-xs font-semibold uppercase tracking-wide text-slate-600">{field.label}</span>{field.value.length > 100 ? <textarea rows={3} value={field.value} onChange={event => onChange(field.id, event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /> : <input type="text" value={field.value} onChange={event => onChange(field.id, event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100" />}</label>)}
      </div>
    </section>)}
  </div>;
}

function PdfText({ pages }) {
  return <section className="border-t border-slate-100 p-5 sm:p-6">
    <div className="mb-4"><h3 className="text-sm font-bold text-slate-800">PDF text by page</h3><p className="mt-1 text-xs text-slate-500">All page content is kept in page order for checking against the original PDF.</p></div>
    <div className="space-y-4">
      {pages.map((page, index) => <article key={page.page || index} className="overflow-hidden rounded-xl border border-slate-200">
        <h4 className="bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800">Page {page.page || index + 1} of {pages.length}</h4>
        <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words px-4 py-4 font-sans text-sm leading-6 text-slate-700">{page.text || '(No selectable text on this page. Use Open PDF to review the original page.)'}</pre>
      </article>)}
      {!pages.length && <p className="text-sm text-amber-800">Page text is unavailable. Use Open PDF to review the original document.</p>}
    </div>
  </section>;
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
