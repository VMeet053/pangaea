import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { CalendarClock, History, Plus, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const money = (currency, amount) => `${currency || ''} ${Number(amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none';
const buttonClass = 'rounded-lg border border-sky-200 px-3 py-2 text-sm font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-50';

export default function FinanceRecords({ kind }) {
  const { hasPermission, activeBranchId, financialYear } = useAuth();
  const scheduling = kind === 'schedule';
  const [invoices, setInvoices] = useState([]);
  const [leadPayments, setLeadPayments] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);
  const [rows, setRows] = useState([]);
  const [refund, setRefund] = useState({ amount: '', date: today(), reason: '', reference: '' });
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setSelected(null);
    Promise.all([
      axios.get('/api/finance/invoices', { signal: controller.signal }),
      scheduling ? Promise.resolve({ data: [] }) : axios.get('/api/finance/lead-payments', { signal: controller.signal }),
    ])
      .then(([invoiceResponse, paymentResponse]) => {
        if (!controller.signal.aborted) {
          setInvoices(Array.isArray(invoiceResponse.data) ? invoiceResponse.data : []);
          setLeadPayments(Array.isArray(paymentResponse.data) ? paymentResponse.data : []);
        }
      })
      .catch(() => { if (!controller.signal.aborted) { setInvoices([]); setLeadPayments([]); setError('Could not load finance records. Please refresh and try again.'); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [activeBranchId, financialYear, refresh, scheduling]);

  const records = useMemo(() => {
    const active = invoices.filter(invoice => invoice.status !== 'VOID');
    const entries = scheduling
      ? active.map(invoice => ({ kind: 'invoice', invoice }))
      : [
          ...active.flatMap(invoice => (invoice.refunds || []).map(entry => ({ kind: 'invoice', invoice, entry }))),
          ...leadPayments.flatMap(payment => (payment.refunds || []).map(entry => ({ kind: 'lead-payment', payment, entry }))),
        ];
    const term = search.trim().toLowerCase();
    return entries.filter(({ invoice, payment, entry }) => !term || [invoice?.number, invoice?.clientName, payment?.clientName, payment?.courseName, payment?.paymentType, entry?.reason, entry?.reference].some(value => String(value || '').toLowerCase().includes(term)));
  }, [invoices, leadPayments, scheduling, search]);
  const pagination = useClientPagination(records, 10, search);

  const openEditor = (record, kind = 'invoice') => {
    setError('');
    setNotice('');
    const invoice = kind === 'invoice' ? record : null;
    setSelected(kind === 'invoice' ? { kind, invoice } : { kind, payment: record });
    setRows(invoice?.paymentSchedule?.length ? invoice.paymentSchedule.map(row => ({ ...row })) : [{ dueDate: today(), amount: String(invoice?.totalAmount || '') }]);
    setRefund({ amount: '', date: today(), reason: '', reference: '' });
  };
  const save = async event => {
    event.preventDefault();
    if (!selected || saving) return;
    if (!scheduling && !window.confirm('Record this refund and reduce the paid balance? This does not send money.')) return;
    setSaving(true);
    setError('');
    try {
      if (scheduling) {
        await axios.put(`/api/finance/invoices/${encodeURIComponent(selected.invoice._id)}/payment-schedule`, { installments: rows.map(row => ({ dueDate: row.dueDate, amount: Number(row.amount) })) });
      } else {
        if (selected.kind === 'lead-payment') {
          const payment = selected.payment;
          await axios.post(`/api/finance/lead-payments/${encodeURIComponent(payment.leadId)}/${payment.serviceIndex}/${encodeURIComponent(payment._id)}/refunds`, { ...refund, amount: Number(refund.amount) });
        } else {
          await axios.post(`/api/finance/invoices/${encodeURIComponent(selected.invoice._id)}/refunds`, { ...refund, amount: Number(refund.amount) });
        }
      }
      setSelected(null);
      setNotice(scheduling ? 'Payment schedule saved.' : 'Refund recorded.');
      setRefresh(value => value + 1);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not save. Check the entered values and try again.');
    } finally { setSaving(false); }
  };
  const updateRow = (index, field, value) => setRows(current => current.map((row, i) => i === index ? { ...row, [field]: value } : row));
  const Icon = scheduling ? CalendarClock : History;

  return <main className="space-y-5">
    <header className="flex items-center gap-3">
      <span className="rounded-xl bg-sky-100 p-3 text-sky-800"><Icon size={24} /></span>
      <div><h1 className="text-2xl font-bold text-slate-900">{scheduling ? 'Payment Scheduler' : 'Refunds'}</h1>
        <p className="text-sm text-slate-500">{scheduling ? 'Plan invoice instalments and due dates.' : 'Review and record refunds already issued.'}</p></div>
    </header>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {!scheduling && hasPermission('finance', 'payment') && <div className="rounded-xl border border-slate-200 bg-white p-4">
      <label className="block max-w-xl text-sm font-semibold text-slate-700">Record refund for a payment
        <select className={`${inputClass} mt-2`} value="" onChange={event => {
          const value = event.target.value;
          const invoice = invoices.find(item => `invoice:${item._id}` === value);
          if (invoice) openEditor(invoice, 'invoice');
          else {
            const payment = leadPayments.find(item => `lead-payment:${item.leadId}:${item.serviceIndex}:${item._id}` === value);
            if (payment) openEditor(payment, 'lead-payment');
          }
        }}>
          <option value="">Select a payment to refund</option>
          {invoices.filter(item => item.status !== 'VOID' && Number(item.paidAmount) > 0).map(item => <option key={`invoice:${item._id}`} value={`invoice:${item._id}`}>{item.number} · {item.clientName} · {money(item.currency, item.paidAmount)} paid</option>)}
          {leadPayments.filter(item => Number(item.netAmount) > 0).map(item => <option key={`lead-payment:${item.leadId}:${item.serviceIndex}:${item._id}`} value={`lead-payment:${item.leadId}:${item.serviceIndex}:${item._id}`}>Lead payment · {item.clientName} · {item.courseName} · {money(item.currency, item.netAmount)} paid</option>)}
        </select>
      </label>
    </div>}
    {selected && <form onSubmit={save} className="space-y-4 rounded-xl border border-sky-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3"><div><h2 className="font-bold text-slate-900">{scheduling ? 'Edit payment schedule' : 'Record refund'}</h2><p className="text-sm text-slate-500">{selected.kind === 'lead-payment' ? `Lead payment · ${selected.payment.clientName} · ${selected.payment.courseName}` : `${selected.invoice.number} · ${selected.invoice.clientName} · Total ${money(selected.invoice.currency, selected.invoice.totalAmount)}`}</p></div>
        <button type="button" aria-label="Close editor" onClick={() => setSelected(null)} disabled={saving}><X size={20} /></button></div>
      {scheduling ? <>
        {rows.map((row, index) => <div key={index} className="flex flex-wrap items-end gap-3">
          <label className="min-w-36 flex-1 text-sm text-slate-700">Due date<input required type="date" className={`${inputClass} mt-1`} value={row.dueDate} onChange={e => updateRow(index, 'dueDate', e.target.value)} /></label>
          <label className="min-w-28 flex-1 text-sm text-slate-700">Amount<input required type="number" min="0.01" step="0.01" className={`${inputClass} mt-1`} value={row.amount} onChange={e => updateRow(index, 'amount', e.target.value)} /></label>
          <button type="button" className="rounded-lg border border-red-200 p-2 text-red-700" aria-label={`Remove instalment ${index + 1}`} onClick={() => setRows(current => current.filter((_, i) => i !== index))}><Trash2 size={17} /></button>
        </div>)}
        <div className="flex flex-wrap items-center gap-3"><button type="button" className={buttonClass} onClick={() => setRows(current => [...current, { dueDate: today(), amount: '' }])}><Plus className="mr-1 inline" size={16} />Add instalment</button>
          <span className="text-sm text-slate-600">Scheduled total {money(selected.invoice.currency, rows.reduce((sum, row) => sum + Number(row.amount || 0), 0))}</span></div>
        <p className="text-xs text-slate-500">Instalments must equal the invoice total. Removing all instalments clears the schedule.</p>
      </> : <>
        <p className="text-sm text-slate-600">Available paid balance {money(selected.kind === 'lead-payment' ? selected.payment.currency : selected.invoice.currency, selected.kind === 'lead-payment' ? selected.payment.netAmount : selected.invoice.paidAmount)}. This records a refund already issued.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-slate-700">Amount<input required type="number" min="0.01" step="0.01" max={selected.kind === 'lead-payment' ? selected.payment.netAmount : selected.invoice.paidAmount} className={`${inputClass} mt-1`} value={refund.amount} onChange={e => setRefund({ ...refund, amount: e.target.value })} /></label>
          <label className="text-sm text-slate-700">Refund date<input required type="date" className={`${inputClass} mt-1`} value={refund.date} onChange={e => setRefund({ ...refund, date: e.target.value })} /></label>
          <label className="text-sm text-slate-700">Reason<input required maxLength={1000} className={`${inputClass} mt-1`} value={refund.reason} onChange={e => setRefund({ ...refund, reason: e.target.value })} /></label>
          <label className="text-sm text-slate-700">Reference<input maxLength={200} className={`${inputClass} mt-1`} value={refund.reference} onChange={e => setRefund({ ...refund, reference: e.target.value })} /></label>
        </div>
      </>}
      <button type="submit" disabled={saving} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving.' : scheduling ? 'Save schedule' : 'Record refund'}</button>
    </form>}
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 p-4"><label className="relative flex-1"><Search className="absolute left-3 top-3 text-slate-400" size={16} /><input className={`${inputClass} pl-9`} placeholder="Search invoice or client" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <button type="button" className={buttonClass} disabled={loading} onClick={() => setRefresh(value => value + 1)}>Refresh</button></div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
        {(scheduling ? ['Invoice', 'Client', 'Invoice total', 'Instalments', 'Action'] : ['Invoice', 'Client', 'Date', 'Amount', 'Reason / reference', 'Recorded by']).map(label => <th key={label} className="whitespace-nowrap px-4 py-3">{label}</th>)}
      </tr></thead><tbody>{loading || !records.length ? <tr><td colSpan={6} className="p-6 text-center text-slate-500">{loading ? 'Loading.' : scheduling ? 'No invoices found.' : 'No refunds recorded.'}</td></tr> : pagination.pageItems.map(({ kind: recordKind, invoice, payment, entry }) => <tr key={`${recordKind}-${entry?.id || invoice?._id || payment?._id}`} className="border-t border-slate-100 align-top">
        <td className="whitespace-nowrap px-4 py-3 font-semibold text-sky-800">{recordKind === 'lead-payment' ? 'Lead payment' : invoice.number}</td><td className="px-4 py-3">{recordKind === 'lead-payment' ? payment.clientName : invoice.clientName}</td>
        {scheduling ? <><td className="whitespace-nowrap px-4 py-3">{money(invoice.currency, invoice.totalAmount)}</td><td className="px-4 py-3">{invoice.paymentSchedule?.length ? invoice.paymentSchedule.map((row, i) => <div key={i} className="whitespace-nowrap">{row.dueDate} · {money(invoice.currency, row.amount)}</div>) : <span className="text-slate-500">Not scheduled</span>}</td>
          <td className="px-4 py-3">{hasPermission('finance', 'edit') && <button type="button" className={buttonClass} onClick={() => openEditor(invoice)}>{invoice.paymentSchedule?.length ? 'Edit' : 'Schedule'}</button>}</td></> : <>
          <td className="whitespace-nowrap px-4 py-3">{entry.date}</td><td className="whitespace-nowrap px-4 py-3">{money(recordKind === 'lead-payment' ? payment.currency : invoice.currency, entry.amount)}</td><td className="px-4 py-3">{entry.reason}{entry.reference && <div className="text-xs text-slate-500">{entry.reference}</div>}</td><td className="px-4 py-3">{entry.recordedByName || '-'}</td></>}
      </tr>)}</tbody></table></div>
      {!loading && <PaginationControls {...pagination} onPageChange={pagination.setPage} />}
    </section>
  </main>;
}
