import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { Mail } from 'lucide-react';

export default function InvoiceEmailButton({ invoice, className = '' }) {
  const [needsEmail, setNeedsEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [savedEmail, setSavedEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 7000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const send = async address => {
    if (sending) return;
    setSending(true);
    setNotice(null);
    try {
      const { data } = await axios.post('/api/finance/invoices/' + encodeURIComponent(invoice._id) + '/send-email', { email: address || null });
      setSavedEmail(data.recipientEmail);
      setNeedsEmail(false);
      setNotice({ ok: true, text: 'Invoice email accepted for ' + data.recipientEmail + '.' });
    } catch (err) {
      setNotice({ ok: false, text: err.response?.data?.detail || 'Could not confirm email delivery. Check before retrying.' });
    } finally {
      setSending(false);
    }
  };

  const onClick = event => {
    event.stopPropagation();
    if (invoice.clientEmail || savedEmail) send('');
    else { setEmail(''); setNeedsEmail(true); setNotice(null); }
  };

  return <>
    <button type="button" onClick={onClick} disabled={sending} className={className} title="Email invoice PDF to client">
      <Mail className="mr-1 inline-block h-4 w-4" />{sending ? 'Sending...' : 'Send to Client'}
    </button>
    {needsEmail && createPortal(
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4" onClick={event => event.stopPropagation()}>
        <form role="dialog" aria-modal="true" aria-label="Enter client email" onSubmit={event => { event.preventDefault(); event.stopPropagation(); send(email.trim()); }}
          className="w-full max-w-sm rounded-xl bg-white p-5 text-slate-900 shadow-xl">
          <h3 className="text-lg font-semibold">Send invoice to client</h3>
          <p className="mt-1 text-sm text-slate-600">Enter the client email for invoice {invoice.number}.</p>
          <label className="mt-4 block text-sm font-medium">Client email
            <input type="email" required autoFocus value={email} onChange={event => setEmail(event.target.value)} placeholder="client@example.com"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          {notice && !notice.ok && <p role="alert" className="mt-2 text-sm text-red-700">{notice.text}</p>}
          <div className="mt-4 flex justify-end gap-3">
            <button type="button" disabled={sending} onClick={() => setNeedsEmail(false)} className="rounded-lg border border-slate-300 px-3 py-2">Cancel</button>
            <button type="submit" disabled={sending} className="rounded-lg bg-sky-700 px-3 py-2 text-white disabled:opacity-50">{sending ? 'Sending...' : 'Send invoice'}</button>
          </div>
        </form>
      </div>, document.body)}
    {notice && !needsEmail && createPortal(
      <div role={notice.ok ? 'status' : 'alert'} className={'fixed bottom-5 right-5 z-[110] max-w-sm rounded-lg px-4 py-3 text-sm text-white shadow-lg ' + (notice.ok ? 'bg-emerald-700' : 'bg-red-700')}>
        {notice.text}
      </div>, document.body)}
  </>;
}
