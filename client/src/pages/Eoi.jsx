import React, { useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { AlertCircle, CheckCircle2, FileText, Loader2, Upload, X } from 'lucide-react';

const KNOWN_LABELS = [
  'applicant name', 'family name', 'given name', 'first name', 'middle name', 'surname', 'date of birth', 'birth date',
  'gender', 'sex', 'country of birth', 'country of citizenship', 'citizenship', 'nationality', 'marital status',
  'passport number', 'passport country', 'passport issue date', 'passport expiry date', 'passport expiry',
  'email', 'email address', 'phone', 'phone number', 'mobile', 'mobile number', 'residential address', 'address',
  'visa subclass', 'subclass', 'occupation', 'nominated occupation', 'anzsco code', 'skills assessment',
  'assessment authority', 'assessment date', 'english test', 'english test score', 'points score', 'total points',
  'state nomination', 'state or territory nomination', 'visa type', 'eoi id', 'expression of interest id',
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
        if (label && value && label.length <= 90 && value.length <= 500 && !/^https?:\/\//i.test(label)) {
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
  const [document, setDocument] = useState(null);
  const [fields, setFields] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const fullText = useMemo(() => document?.pages
    .map(page => `Page ${page.page}\n${page.text || '(No selectable text found on this page.)'}`)
    .join('\n\n') || '', [document]);

  const handleUpload = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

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
      setFields(extractFields(response.data.pages || [], response.data.formFields || []));
      setNotice(response.data.pagesWithoutText?.length
        ? `PDF text extracted. Page${response.data.pagesWithoutText.length === 1 ? '' : 's'} ${response.data.pagesWithoutText.join(', ')} has no selectable text, so review the original PDF for any scanned content.`
        : 'PDF details extracted. Review the values below and correct anything that needs an update.');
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
    setFields([]);
    setError('');
    setNotice('');
  };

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

      {!document ? (
        <div className="rounded-2xl border border-dashed border-sky-200 bg-white px-6 py-16 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-50 text-sky-800"><FileText size={27} /></div>
          <h2 className="mt-4 text-lg font-semibold text-slate-900">Upload an EOI PDF to get started</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">The PDF is read to fill the review form. You can check and edit the extracted values on this page.</p>
          <button type="button" onClick={() => inputRef.current?.click()} disabled={uploading} className="mt-5 inline-flex items-center gap-2 rounded-lg border border-sky-800 px-4 py-2.5 text-sm font-semibold text-sky-900 hover:bg-sky-50 disabled:opacity-60"><Upload size={16} /> Choose PDF</button>
          <p className="mt-3 text-xs text-slate-400">PDF only · Maximum 20 MB</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-100 bg-white px-4 py-3 shadow-sm">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600"><FileText size={21} /></div>
              <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900" title={document.fileName}>{document.fileName}</p><p className="text-xs text-slate-500">{document.pageCount} {document.pageCount === 1 ? 'page' : 'pages'} · Text extracted</p></div>
            </div>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Ready to review</span>
          </div>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
              <h2 className="text-lg font-bold text-slate-900">Extracted EOI details</h2>
              <p className="mt-1 text-sm text-slate-500">Review the extracted values. Each value can be corrected in the form.</p>
            </div>
            {fields.length ? (
              <div className="grid grid-cols-1 gap-x-5 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
                {fields.map(field => (
                  <label key={field.id} className="block min-w-0">
                    <span className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-slate-600"><span className="truncate">{field.label}</span>{field.page && <span className="shrink-0 font-normal normal-case tracking-normal text-slate-400">Page {field.page}</span>}</span>
                    {field.value.length > 100 ? <textarea rows={3} value={field.value} onChange={event => updateField(field.id, event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /> : <input type="text" value={field.value} onChange={event => updateField(field.id, event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100" />}
                  </label>
                ))}
              </div>
            ) : (
              <div className="px-5 py-6 text-sm text-amber-800">The PDF text was extracted, but labeled fields were not detected. Review the complete text below.</div>
            )}
          </section>

          <details open={fields.length === 0} className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
            <summary className="cursor-pointer list-none px-5 py-4 text-sm font-semibold text-slate-800 marker:hidden [&::-webkit-details-marker]:hidden">Complete text extracted from PDF <span className="ml-1 text-xs font-normal text-slate-500">(all pages)</span></summary>
            <div className="border-t border-slate-100 p-4 sm:p-5"><textarea readOnly value={fullText} rows={Math.min(20, Math.max(8, fullText.split('\n').length))} className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-5 text-slate-700 outline-none" /></div>
          </details>
        </>
      )}
    </div>
  );
}
