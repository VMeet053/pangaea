import { useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import axios from 'axios';

export default function DownloadOfficialFormPdf({
  formType,
  answers = {},
  getAnswers,
  shareToken = '',
  completed = false,
  signed = false,
  submissionId = '',
  className = '',
  label = 'Download filled PDF',
}) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  const download = async () => {
    setDownloading(true);
    setError('');
    try {
      const currentAnswers = getAnswers ? getAnswers() : answers;
      let response;
      if (submissionId) {
        response = await axios.get(`/api/lead-forms/submissions/${encodeURIComponent(submissionId)}/pdf`, { responseType: 'blob' });
      } else if (shareToken) {
        const headers = { Authorization: `Bearer ${shareToken}` };
        if (!completed) await axios.put(`/api/lead-forms/public/${formType}`, { answers: currentAnswers, complete: false }, { headers });
        response = await axios.get(`/api/lead-forms/public/${formType}/pdf`, { headers, responseType: 'blob' });
      } else {
        response = await axios.post(`/api/lead-forms/pdf/${formType}`, { answers: currentAnswers }, { responseType: 'blob' });
      }

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `Form-${formType}-${signed ? 'signed' : 'filled'}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setError(requestError.response?.status === 503
        ? 'The official PDF could not be generated. Ask your representative to check the form-storage key and PDF template.'
        : 'The filled official PDF could not be downloaded. Save the form and try again.');
    } finally {
      setDownloading(false);
    }
  };

  return <div className="flex flex-col items-start gap-1">
    <button type="button" onClick={download} disabled={downloading} className={className || 'inline-flex min-h-10 items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-wait disabled:opacity-60'}>
      {downloading ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
      {downloading ? 'Preparing PDF…' : label}
    </button>
    {error && <p className="max-w-sm text-xs leading-5 text-rose-700" role="alert">{error}</p>}
  </div>;
}
