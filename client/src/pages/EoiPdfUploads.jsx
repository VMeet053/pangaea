import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { FileText, Search, Trash2, UploadCloud, ExternalLink } from 'lucide-react';

const formatDate = value => value ? new Date(value).toLocaleDateString() : '—';
const pdfTypes = [
  { key: 'eoiPdf', label: 'EOI PDF' },
  { key: 'pointsPdf', label: 'EOI Points PDF' },
];

export default function EoiPdfUploads({ pointsOnly = false }) {
  const [records, setRecords] = useState([]);
  const [applicantName, setApplicantName] = useState('');
  const [files, setFiles] = useState([null, null]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const loadRecords = async () => {
    setLoading(true);
    try {
      const response = await axios.get('/api/eoi');
      setRecords(response.data || []);
    } catch (error) {
      setNotice(error.response?.data?.detail || 'Could not load saved EOI PDFs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadRecords(); }, []);

  const visibleRecords = useMemo(() => {
    const term = query.trim().toLowerCase();
    return records.filter(record => !term || record.applicantName.toLowerCase().includes(term) || record.files.some(file => (!pointsOnly || file.fileType === 'POINTS') && `${file.originalFileName} ${file.eoiNumber} ${file.fileTypeLabel || ''} ${file.pointsDetails?.subclass || ''} ${file.pointsDetails?.totalPoints || ''} ${(file.pointsDetails?.breakdown || []).map(item => `${item.factor} ${item.value}`).join(' ')}`.toLowerCase().includes(term)));
  }, [records, query, pointsOnly]);

  const handleUpload = async event => {
    event.preventDefault();
    const selectedFiles = files.map((file, index) => ({ file, type: pdfTypes[index] })).filter(item => item.file);
    if (!applicantName.trim()) return setNotice('Enter the applicant name.');
    if (!selectedFiles.length) return setNotice('Select at least one PDF to upload.');
    if (selectedFiles.some(({ file }) => file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf'))) return setNotice('Only PDF files are allowed.');
    setSaving(true);
    setNotice('');
    try {
      const formData = new FormData();
      formData.append('applicantName', applicantName.trim());
      selectedFiles.forEach(({ file, type }) => formData.append(type.key, file));
      await axios.post('/api/eoi', formData);
      setApplicantName('');
      setFiles([null, null]);
      event.target.reset();
      await loadRecords();
      setNotice(`${selectedFiles.map(item => item.type.label).join(' and ')} saved for ${applicantName.trim()}.`);
    } catch (error) {
      setNotice(error.response?.data?.detail || 'Could not upload the EOI PDF files.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (record, file) => {
    if (!window.confirm(`Delete ${file.originalFileName}?`)) return;
    try {
      await axios.delete(`/api/eoi/${record._id}/files/${file._id}`);
      await loadRecords();
      setNotice('EOI PDF deleted.');
    } catch (error) {
      setNotice(error.response?.data?.detail || 'Could not delete the PDF.');
    }
  };

  const rows = visibleRecords.flatMap(record => record.files.filter(file => !pointsOnly || file.fileType === 'POINTS').map(file => ({ record, file })));
  const totalCount = records.reduce((total, record) => total + record.files.filter(file => !pointsOnly || file.fileType === 'POINTS').length, 0);
  const uploadSlots = pointsOnly ? [1] : [0, 1];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-semibold text-sky-700">TRA&nbsp; / &nbsp;EOI</p><h1 className="mt-2 text-2xl font-bold text-slate-900">{pointsOnly ? 'EOI Points and Evidence' : 'Expression of Interest (EOI)'}</h1><p className="mt-1 text-sm text-slate-600">{pointsOnly ? 'Review points details extracted from each uploaded EOI Points PDF.' : 'Save one EOI PDF and one EOI Points PDF together for each applicant.'}</p></div>
        <div className="flex flex-wrap items-center gap-3"><label className="relative block w-full sm:w-72"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search applicant, EOI or points..." className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-sky-600 focus:outline-none" /></label><a href="#eoi-upload" className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-900"><UploadCloud className="h-4 w-4" /> {pointsOnly ? 'Upload Points PDF' : 'Upload EOI PDF'}</a></div>
      </div>

      {notice && <div role="status" className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">{notice}</div>}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5"><div><h2 className="text-lg font-semibold text-slate-900">{pointsOnly ? 'EOI Points details' : 'Saved EOI PDFs'}</h2><p className="mt-1 text-sm text-slate-600">{pointsOnly ? 'Extracted point claims are shown under each applicant.' : 'EOI and EOI Points details are grouped under each applicant.'}</p></div><span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">{totalCount} saved</span></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Applicant</th><th className="px-5 py-3">PDF Type</th><th className="px-5 py-3">EOI Number</th><th className="px-5 py-3">Pages</th><th className="px-5 py-3">Uploaded By</th><th className="px-5 py-3">Saved On</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? <tr><td colSpan="7" className="px-5 py-10 text-center text-slate-500">Loading saved PDFs…</td></tr> : rows.length ? rows.map(({ record, file }) => <React.Fragment key={file._id}><tr className="hover:bg-slate-50/70">
                <td className="px-5 py-4"><div className="flex items-start gap-3"><FileText className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" /><div className="min-w-0"><p className="font-semibold text-slate-900">{record.applicantName}</p><p className="max-w-xs truncate text-xs text-slate-500" title={file.originalFileName}>{file.originalFileName}</p></div></div></td>
                <td className="px-5 py-4 font-medium text-slate-700">{file.fileTypeLabel || 'EOI PDF'}</td>
                <td className="px-5 py-4 text-slate-700">{file.eoiNumber || '—'}</td><td className="px-5 py-4 text-slate-700">{file.pages || '—'}</td><td className="px-5 py-4 text-slate-700">{file.uploadedByName || record.uploadedBy || '—'}</td><td className="px-5 py-4 text-slate-700">{formatDate(file.uploadedAt || record.createdAt)}</td>
                <td className="px-5 py-4"><div className="flex items-center justify-end gap-4"><a href={`/api/eoi/${record._id}/files/${file._id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-sky-800 hover:underline">Open <ExternalLink className="h-3.5 w-3.5" /></a><button type="button" onClick={() => handleDelete(record, file)} className="inline-flex items-center gap-1 font-semibold text-red-600 hover:underline"><Trash2 className="h-3.5 w-3.5" /> Delete</button></div></td>
              </tr>{file.fileType === 'POINTS' && <tr className="bg-sky-50/40"><td colSpan="7" className="px-5 pb-5 pt-1"><div className="rounded-lg border border-sky-100 bg-white p-4 sm:p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-slate-900">EOI Points details</h3><span className="text-sm font-semibold text-sky-800">{file.pointsDetails?.subclass ? `Subclass ${file.pointsDetails.subclass} · ` : ''}{file.pointsDetails?.totalPoints != null ? `Total: ${file.pointsDetails.totalPoints} points` : 'Total points not found'}</span></div>{file.pointsDetails?.breakdown?.length ? <div className="overflow-x-auto rounded-md border border-slate-200"><table className="w-full min-w-[420px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Points factor</th><th className="px-4 py-3">Details from PDF</th></tr></thead><tbody className="divide-y divide-slate-100">{file.pointsDetails.breakdown.map((item, index) => <tr key={`${item.factor}-${index}`}><td className="px-4 py-3 font-medium text-slate-700">{item.factor}</td><td className="px-4 py-3 text-slate-600">{item.value}</td></tr>)}</tbody></table></div> : <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-600">No selectable points breakdown was found in this PDF. Open the PDF to review its details.</p>}</div></td></tr>}</React.Fragment>) : <tr><td colSpan="7" className="px-5 py-10 text-center text-slate-500">No EOI PDFs saved yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Showing {rows.length} of {totalCount} PDF{totalCount === 1 ? '' : 's'}</div>
      </section>

      <section id="eoi-upload" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">{pointsOnly ? 'Upload EOI Points PDF' : 'Upload applicant PDFs'}</h2><p className="mt-1 text-sm text-slate-600">{pointsOnly ? 'Add the EOI Points PDF to the applicant record to extract its points details.' : 'Upload the EOI PDF and EOI Points PDF for the same applicant. You can upload one first and add the other later.'}</p>
        <form onSubmit={handleUpload} className="mt-4 space-y-4">
          <label className="block max-w-xl text-sm font-medium text-slate-700">Applicant name<input required value={applicantName} onChange={event => setApplicantName(event.target.value)} placeholder="Enter applicant name" className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal focus:border-sky-600 focus:outline-none" /></label>
          <div className="grid gap-4 md:grid-cols-2">{uploadSlots.map(index => { const file = files[index]; return <label key={index} className="block rounded-lg border border-dashed border-slate-300 p-4 text-sm font-medium text-slate-700">{pdfTypes[index].label}<span className="font-normal text-slate-500"> (optional)</span><input type="file" accept="application/pdf,.pdf" onChange={event => setFiles(current => current.map((item, itemIndex) => itemIndex === index ? event.target.files?.[0] || null : item))} className="mt-2 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-sky-50 file:px-3 file:py-2 file:font-semibold file:text-sky-800 hover:file:bg-sky-100" />{file && <span className="mt-2 block truncate text-xs text-slate-500">{file.name}</span>}</label>; })}</div>
          <p className="text-xs text-slate-500">PDF only · Maximum 10 MB per file. The EOI number and page count are read automatically when available.</p>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-900 disabled:opacity-60"><UploadCloud className="h-4 w-4" />{saving ? 'Uploading…' : 'Save PDF files'}</button>
        </form>
      </section>
    </div>
  );
}
