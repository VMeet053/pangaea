import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { CircleDollarSign, Clock3, Download, Landmark, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';
import InvoiceEmailButton from '../components/InvoiceEmailButton';

const COUNTRY_LABELS = {
  au: 'Australia', aus: 'Australia', australia: 'Australia',
  in: 'India', ind: 'India', india: 'India',
};
const CURRENCY_COUNTRIES = { AUD: 'Australia', INR: 'India' };
const countryKey = country => {
  const value = String(country || '').trim().toLocaleLowerCase();
  return COUNTRY_LABELS[value]?.toLocaleLowerCase() || value;
};
const countryLabel = country => {
  const value = String(country || '').trim();
  return COUNTRY_LABELS[value.toLocaleLowerCase()] || value;
};
const invoiceCountry = invoice => invoice.issuerCountry || invoice.country
  || CURRENCY_COUNTRIES[String(invoice.currency || '').trim().toUpperCase()];
const makeManualInvoice = country => ({
  clientName: '', clientEmail: '', clientPhone: '', country: country || 'Australia',
  currency: countryKey(country) === 'india' ? 'INR' : 'AUD', dueDate: '', notes: '',
  lines: [{ description: '', quantity: 1, unitExGst: '', gstRatePct: countryKey(country) === 'india' ? 18 : countryKey(country) === 'australia' ? 10 : 0 }],
});

export default function Finance() {
  const [invoices, setInvoices] = useState([]);
  const [leadPayments, setLeadPayments] = useState([]);
  const [branchCountries, setBranchCountries] = useState([]);
  const [selectedCountry, setSelectedCountry] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [deletingInvoiceId, setDeletingInvoiceId] = useState('');
  const [manualInvoiceOpen, setManualInvoiceOpen] = useState(false);
  const [manualInvoiceSaving, setManualInvoiceSaving] = useState(false);
  const [manualForm, setManualForm] = useState(() => makeManualInvoice('Australia'));
  const [paymentInvoice, setPaymentInvoice] = useState(null);
  const [paymentForm, setPaymentForm] = useState({ amount: '', method: 'Bank Transfer', reference: '' });
  const [paymentSaving, setPaymentSaving] = useState(false);
  const { user, hasPermission } = useAuth();
  const isCEO = user?.role === 'CEO';
  const canDeleteInvoices = isCEO || Boolean(user?.accessRoleId && hasPermission('finance', 'delete'));
  const canCreateInvoices = isCEO || Boolean(user?.accessRoleId && hasPermission('finance', 'entry'));
  const canRecordPayments = isCEO || Boolean(user?.accessRoleId && hasPermission('finance', 'payment'));
  const canSendInvoices = canCreateInvoices || canRecordPayments || isCEO || Boolean(user?.accessRoleId && hasPermission('finance', 'edit'));
  const countriesByKey = new Map();
  [...branchCountries, ...invoices.map(invoiceCountry), ...leadPayments.map(payment => payment.country)]
    .map(countryLabel)
    .filter(Boolean)
    .forEach(country => {
      if (!countriesByKey.has(countryKey(country))) countriesByKey.set(countryKey(country), country);
    });
  const countries = [...countriesByKey.values()].sort((a, b) => a.localeCompare(b));
  const filteredInvoices = selectedCountry
    ? invoices.filter(invoice => countryKey(invoiceCountry(invoice)) === countryKey(selectedCountry))
    : invoices;
  const filteredLeadPayments = selectedCountry
    ? leadPayments.filter(payment => countryKey(payment.country) === countryKey(selectedCountry))
    : leadPayments;
  const displayRows = [
    ...filteredInvoices.map(invoice => ({ type: 'invoice', record: invoice, date: invoice.createdAt })),
    ...filteredLeadPayments.map(payment => ({ type: 'lead-payment', record: payment, date: payment.paymentDate })),
  ].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const pagination = useClientPagination(displayRows, 10, selectedCountry);
  const activeInvoices = filteredInvoices.filter(invoice => invoice.status !== 'VOID');
  const summarize = valueFor => activeInvoices.reduce((totals, invoice) => {
    const currency = String(invoice.currency || 'AUD').toUpperCase();
    totals[currency] = (totals[currency] || 0) + valueFor(invoice);
    return totals;
  }, {});
  const invoiceRefundTotal = invoice => (invoice.refunds || []).reduce((total, refund) => total + Math.max(0, Number(refund.amount || 0)), 0);
  const adjustedInvoiceTotal = invoice => Math.max(0, Number(invoice.totalAmount || 0) - invoiceRefundTotal(invoice));
  const totalInvoiced = summarize(adjustedInvoiceTotal);
  const totalPaid = { ...summarize(invoice => Number(invoice.paidAmount || 0)) };
  filteredLeadPayments.forEach(payment => {
    const currency = String(payment.currency || 'AUD').toUpperCase();
    totalPaid[currency] = (totalPaid[currency] || 0) + Number(payment.netAmount || 0);
  });
  const totalPending = summarize(invoice => Math.max(0, adjustedInvoiceTotal(invoice) - Number(invoice.paidAmount || 0)));
  const pendingInvoiceCount = activeInvoices.filter(invoice => adjustedInvoiceTotal(invoice) > Number(invoice.paidAmount || 0)).length;
  const formatAmount = (currency, amount) => `${currency} ${Number(amount || 0).toLocaleString(currency === 'INR' ? 'en-IN' : 'en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const amountLines = totals => {
    const entries = Object.entries(totals);
    if (entries.length === 0) return <span className="text-2xl font-semibold text-slate-400">—</span>;
    return entries.map(([currency, amount]) => <span key={currency} className="block text-xl font-semibold leading-7 text-slate-900">{formatAmount(currency, amount)}</span>);
  };
  const invoiceUrl = id => '/api/finance/invoices/' + encodeURIComponent(id) + '/pdf?inline=true';
  const openInvoice = id => window.open(invoiceUrl(id), '_blank', 'noopener,noreferrer');

  const refreshFinance = async () => {
    const [invoiceResponse, paymentResponse] = await Promise.all([
      axios.get('/api/finance/invoices'), axios.get('/api/finance/lead-payments'),
    ]);
    setInvoices(Array.isArray(invoiceResponse.data) ? invoiceResponse.data : []);
    setLeadPayments(Array.isArray(paymentResponse.data) ? paymentResponse.data : []);
  };

  const openManualInvoice = () => {
    const country = selectedCountry || countries[0] || countryLabel(user?.country) || 'Australia';
    setManualForm(makeManualInvoice(country));
    setActionError('');
    setManualInvoiceOpen(true);
  };

  const changeManualCountry = country => {
    setManualForm(current => ({ ...current, country,
      currency: countryKey(country) === 'india' ? 'INR' : countryKey(country) === 'australia' ? 'AUD' : current.currency,
      lines: current.lines.map(line => ({ ...line, gstRatePct: countryKey(country) === 'india' ? 18 : countryKey(country) === 'australia' ? 10 : 0 })),
    }));
  };

  const updateManualLine = (index, key, value) => setManualForm(current => ({
    ...current, lines: current.lines.map((line, lineIndex) => lineIndex === index ? { ...line, [key]: value } : line),
  }));

  const saveManualInvoice = async event => {
    event.preventDefault();
    setManualInvoiceSaving(true);
    setActionError('');
    try {
      await axios.post('/api/finance/manual-invoices', {
        ...manualForm,
        lines: manualForm.lines.map(line => ({ ...line, quantity: Number(line.quantity), unitExGst: Number(line.unitExGst), gstRatePct: Number(line.gstRatePct) })),
      });
      await refreshFinance();
      setManualInvoiceOpen(false);
    } catch (err) {
      setActionError(err.response?.data?.detail || 'Could not create the manual invoice.');
    } finally {
      setManualInvoiceSaving(false);
    }
  };

  const savePayment = async event => {
    event.preventDefault();
    if (!paymentInvoice) return;
    setPaymentSaving(true);
    setActionError('');
    try {
      await axios.post(`/api/finance/invoices/${encodeURIComponent(paymentInvoice._id)}/payments`, {
        invoiceId: paymentInvoice._id, amount: Number(paymentForm.amount), method: paymentForm.method, reference: paymentForm.reference,
      });
      await refreshFinance();
      setPaymentInvoice(null);
    } catch (err) {
      setActionError(err.response?.data?.detail || 'Could not record the payment.');
    } finally {
      setPaymentSaving(false);
    }
  };

  const handleDeleteInvoice = async (invoice, event) => {
    event.stopPropagation();
    const hasPayments = Number(invoice.paidAmount || 0) > 0;
    const confirmation = `Move invoice ${invoice.number} to Trash?${hasPayments ? '\nRecorded payments will be retained in Trash and restored with the invoice.' : ''}`;
    if (!canDeleteInvoices || !window.confirm(confirmation)) return;
    setDeletingInvoiceId(invoice._id);
    setActionError('');
    try {
      await axios.delete(`/api/finance/invoices/${encodeURIComponent(invoice._id)}`);
      setInvoices(current => current.filter(item => item._id !== invoice._id));
    } catch (err) {
      setActionError(err.response?.data?.detail || 'Could not move this invoice to Trash.');
    } finally {
      setDeletingInvoiceId('');
    }
  };

  useEffect(() => {
    const fetchInvoices = async () => {
      try {
        const [invoiceResponse, paymentResponse] = await Promise.all([
          axios.get('/api/finance/invoices'),
          axios.get('/api/finance/lead-payments'),
        ]);
        setInvoices(Array.isArray(invoiceResponse.data) ? invoiceResponse.data : []);
        setLeadPayments(Array.isArray(paymentResponse.data) ? paymentResponse.data : []);
      } catch (err) {
        console.error(err);
        setError(err.response?.data?.detail || 'Could not load invoices. Please refresh and try again.');
      } finally {
        setLoading(false);
      }
    };
    const fetchBranchCountries = async () => {
      try {
        const res = await axios.get('/api/meta/branches');
        setBranchCountries((res.data || []).map(branch => branch.country).filter(Boolean));
      } catch (err) {
        console.error('Could not load branch countries', err);
      }
    };
    fetchInvoices();
    fetchBranchCountries();
  }, []);

  const getStatusColor = (status) => {
    switch(status) {
      case 'PAID': return 'bg-green-100 text-green-800';
      case 'PARTIAL': return 'bg-yellow-100 text-yellow-800';
      case 'DRAFT': return 'bg-slate-100 text-slate-800';
      case 'VOID': return 'bg-red-100 text-red-800';
      default: return 'bg-sky-100 text-sky-800';
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold text-pangaea-deep">Finance Hub</h2>
          <p className="mt-1 text-sm text-slate-500">Invoice totals reflect refunds; refunds do not add to the pending balance.</p>
        </div>
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
          <label className="block w-full text-sm font-medium text-slate-700 sm:max-w-80 sm:flex-1">
            Country
            <select aria-label="Filter invoices by country" value={selectedCountry} onChange={event => setSelectedCountry(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100">
              <option value="">All countries</option>
              {countries.map(country => <option key={country} value={country}>{country}</option>)}
            </select>
            <span aria-live="polite" className="mt-1 block text-xs font-normal text-slate-500">
              {selectedCountry || 'All countries'} · {filteredInvoices.length} invoice{filteredInvoices.length === 1 ? '' : 's'} · {filteredLeadPayments.length} lead payment{filteredLeadPayments.length === 1 ? '' : 's'}
            </span>
          </label>
          {canCreateInvoices && <button type="button" onClick={openManualInvoice} className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white shadow-sm hover:bg-sky-800 sm:mt-6 sm:w-auto"><Plus className="h-4 w-4" /> Manual Invoice</button>}
        </div>
      </div>

      {manualInvoiceOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !manualInvoiceSaving) setManualInvoiceOpen(false); }}>
        <form onSubmit={saveManualInvoice} className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-7">
          <div className="mb-5 flex items-start justify-between gap-4"><div><h3 className="text-xl font-bold text-slate-900">Create manual invoice</h3><p className="mt-1 text-sm text-slate-500">Choose a country and add it to the same Finance Hub list.</p></div><button type="button" onClick={() => setManualInvoiceOpen(false)} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button></div>
          {actionError && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">Client name *<input required maxLength="180" value={manualForm.clientName} onChange={event => setManualForm({ ...manualForm, clientName: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" /></label>
            <label className="text-sm font-medium text-slate-700">Country *<select required value={manualForm.country} onChange={event => changeManualCountry(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal">{countries.map(country => <option key={country} value={country}>{country}</option>)}{!countries.some(country => countryKey(country) === countryKey(manualForm.country)) && <option value={manualForm.country}>{manualForm.country}</option>}</select></label>
            <label className="text-sm font-medium text-slate-700">Email<input type="email" maxLength="254" value={manualForm.clientEmail} onChange={event => setManualForm({ ...manualForm, clientEmail: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" /></label>
            <label className="text-sm font-medium text-slate-700">Phone<input maxLength="60" value={manualForm.clientPhone} onChange={event => setManualForm({ ...manualForm, clientPhone: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" /></label>
            <label className="text-sm font-medium text-slate-700">Currency *<select value={manualForm.currency} onChange={event => setManualForm({ ...manualForm, currency: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal">{['AUD', 'INR', 'USD', 'CAD', 'GBP', 'EUR'].map(currency => <option key={currency} value={currency}>{currency}</option>)}</select></label>
            <label className="text-sm font-medium text-slate-700">Due date *<input required type="date" value={manualForm.dueDate} onChange={event => setManualForm({ ...manualForm, dueDate: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" /></label>
          </div>
          <div className="mt-6"><div className="mb-2 flex items-center justify-between"><h4 className="text-sm font-semibold text-slate-800">Invoice items</h4><button type="button" onClick={() => setManualForm(current => ({ ...current, lines: [...current.lines, { description: '', quantity: 1, unitExGst: '', gstRatePct: countryKey(current.country) === 'india' ? 18 : countryKey(current.country) === 'australia' ? 10 : 0 }] }))} className="text-sm font-semibold text-sky-700 hover:text-sky-900">+ Add item</button></div>
            <div className="space-y-3">{manualForm.lines.map((line, index) => <div key={index} className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-[minmax(0,2fr)_90px_120px_90px_auto] sm:items-end">
              <label className="text-xs font-medium text-slate-600">Description *<input required value={line.description} onChange={event => updateManualLine(index, 'description', event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
              <label className="text-xs font-medium text-slate-600">Qty<input required min="1" type="number" value={line.quantity} onChange={event => updateManualLine(index, 'quantity', event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2 text-sm font-normal" /></label>
              <label className="text-xs font-medium text-slate-600">Unit price<input required min="0" step="0.01" type="number" value={line.unitExGst} onChange={event => updateManualLine(index, 'unitExGst', event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2 text-sm font-normal" /></label>
              <label className="text-xs font-medium text-slate-600">GST %<input min="0" max="100" step="0.01" type="number" value={line.gstRatePct} onChange={event => updateManualLine(index, 'gstRatePct', event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2 text-sm font-normal" /></label>
              <button type="button" disabled={manualForm.lines.length === 1} onClick={() => setManualForm(current => ({ ...current, lines: current.lines.filter((_, lineIndex) => lineIndex !== index) }))} className="rounded-lg px-2 py-2 text-red-600 disabled:opacity-30" aria-label="Remove item"><Trash2 className="h-4 w-4" /></button>
            </div>)}</div>
          </div>
          <label className="mt-4 block text-sm font-medium text-slate-700">Notes<textarea rows="2" maxLength="5000" value={manualForm.notes} onChange={event => setManualForm({ ...manualForm, notes: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" /></label>
          <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm text-slate-600">Total: <strong className="text-base text-slate-900">{manualForm.currency} {manualForm.lines.reduce((total, line) => { const net = Number(line.quantity || 0) * Number(line.unitExGst || 0); return total + net + net * Number(line.gstRatePct || 0) / 100; }, 0).toFixed(2)}</strong></p><div className="flex justify-end gap-2"><button type="button" onClick={() => setManualInvoiceOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button disabled={manualInvoiceSaving} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{manualInvoiceSaving ? 'Saving...' : 'Create invoice'}</button></div></div>
        </form>
      </div>}

      {paymentInvoice && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={savePayment} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"><h3 className="text-lg font-bold text-slate-900">Record payment</h3><p className="mt-1 text-sm text-slate-500">{paymentInvoice.number} · remaining {paymentInvoice.currency} {Math.max(0, adjustedInvoiceTotal(paymentInvoice) - Number(paymentInvoice.paidAmount || 0)).toFixed(2)}</p><label className="mt-4 block text-sm font-medium text-slate-700">Amount *<input required min="0.01" max={Math.max(0, adjustedInvoiceTotal(paymentInvoice) - Number(paymentInvoice.paidAmount || 0))} step="0.01" type="number" value={paymentForm.amount} onChange={event => setPaymentForm({ ...paymentForm, amount: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label><label className="mt-3 block text-sm font-medium text-slate-700">Method<select value={paymentForm.method} onChange={event => setPaymentForm({ ...paymentForm, method: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option>Bank Transfer</option><option>Cash</option><option>Card</option><option>Other</option></select></label><label className="mt-3 block text-sm font-medium text-slate-700">Reference<input value={paymentForm.reference} onChange={event => setPaymentForm({ ...paymentForm, reference: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setPaymentInvoice(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button><button disabled={paymentSaving} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{paymentSaving ? 'Saving...' : 'Save payment'}</button></div></form></div>}

      <section aria-label="Finance summary" className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <article className="min-w-0 rounded-xl border border-sky-100 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3"><span className="rounded-lg bg-sky-50 p-2 text-sky-700"><Landmark className="h-5 w-5" /></span><h3 className="text-sm font-semibold text-slate-600">Total Invoiced</h3></div>
          <div className="mt-4 min-h-7">{loading ? <span className="text-slate-400">Loading…</span> : amountLines(totalInvoiced)}</div>
          <p className="mt-2 text-xs text-slate-500">Across {activeInvoices.length} active invoice{activeInvoices.length === 1 ? '' : 's'}</p>
        </article>
        <article className="min-w-0 rounded-xl border border-emerald-100 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3"><span className="rounded-lg bg-emerald-50 p-2 text-emerald-700"><CircleDollarSign className="h-5 w-5" /></span><h3 className="text-sm font-semibold text-slate-600">Total Paid</h3></div>
          <div className="mt-4 min-h-7">{loading ? <span className="text-slate-400">Loading…</span> : amountLines(totalPaid)}</div>
          <p className="mt-2 text-xs text-slate-500">Invoice and lead payments, less recorded refunds</p>
        </article>
        <article className="min-w-0 rounded-xl border border-amber-100 bg-white p-5 shadow-sm sm:col-span-2 xl:col-span-1">
          <div className="flex items-center gap-3"><span className="rounded-lg bg-amber-50 p-2 text-amber-700"><Clock3 className="h-5 w-5" /></span><h3 className="text-sm font-semibold text-slate-600">Pending Balance</h3></div>
          <div className="mt-4 min-h-7">{loading ? <span className="text-slate-400">Loading…</span> : amountLines(totalPending)}</div>
          <p className="mt-2 text-xs text-slate-500">Outstanding across {pendingInvoiceCount} invoice{pendingInvoiceCount === 1 ? '' : 's'}</p>
        </article>
      </section>
      
      {actionError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{actionError}</div>}
      <div className="bg-white rounded-xl shadow-sm border border-sky-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-sky-100">
            <thead className="bg-sky-50/80">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-sky-900 uppercase tracking-wider">Invoice / payment</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-sky-900 uppercase tracking-wider">Date</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-sky-900 uppercase tracking-wider">Invoice Total</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-sky-900 uppercase tracking-wider">Paid</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-sky-900 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-sky-900 uppercase tracking-wider">Action</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-sky-100">
              {loading ? (
                <tr><td colSpan="6" className="px-6 py-4 text-center text-slate-500">Loading invoices...</td></tr>
              ) : error ? (
                <tr><td colSpan="6" role="alert" className="px-6 py-4 text-center text-red-600">{error}</td></tr>
              ) : displayRows.length === 0 ? (
                <tr><td colSpan="6" className="px-6 py-4 text-center text-slate-500">{selectedCountry ? `No finance records found for ${selectedCountry}.` : 'No invoices or lead payments found.'}</td></tr>
              ) : (
                pagination.pageItems.map(({ type, record }) => type === 'invoice' ? (
                  <tr key={`invoice-${record._id}`} tabIndex={0} aria-label={"Open invoice " + record.number} onClick={() => openInvoice(record._id)} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openInvoice(record._id); } }} className="hover:bg-sky-50 focus:bg-sky-50 cursor-pointer transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-sky-700">
                      <a href={invoiceUrl(record._id)} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{record.number}</a>
                      <span className="mt-1 block text-xs font-normal text-slate-500">{record.clientName || 'Lead invoice'} · {countryLabel(invoiceCountry(record))}</span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                      {new Date(record.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-900">
                      {record.currency} {adjustedInvoiceTotal(record).toFixed(2)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-900">
                      {record.currency} {Number(record.paidAmount || 0).toFixed(2)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusColor(record.status)}`}>
                        {record.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                      <div className="flex flex-wrap items-center gap-3">
                      <a onClick={e => e.stopPropagation()} href={invoiceUrl(record._id)} target="_blank" rel="noreferrer" className="text-sky-600 hover:text-sky-800 flex items-center">
                        <Download className="w-4 h-4 mr-1"/> PDF
                      </a>
                      {canSendInvoices && <InvoiceEmailButton invoice={record} className="inline-flex items-center text-sky-600 hover:text-sky-800" />}
                      {canRecordPayments && record.status !== 'VOID' && Number(record.paidAmount || 0) < adjustedInvoiceTotal(record) && <button type="button" onClick={event => { event.stopPropagation(); setPaymentInvoice(record); setPaymentForm({ amount: '', method: 'Bank Transfer', reference: '' }); }} className="font-medium text-emerald-700 hover:text-emerald-900">Record payment</button>}
                      {canDeleteInvoices && <button type="button" onClick={event => handleDeleteInvoice(record, event)} disabled={Boolean(deletingInvoiceId)} title="Move invoice and any recorded payments to Trash" className="inline-flex items-center text-red-600 hover:text-red-800 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 className="mr-1 h-4 w-4" />{deletingInvoiceId === record._id ? 'Moving…' : 'Move to Trash'}</button>}
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr key={`lead-payment-${record.leadId}-${record.serviceIndex}-${record._id}`} className="hover:bg-emerald-50/50">
                    <td className="px-6 py-4 text-sm font-medium text-slate-800">
                      <span>Lead payment · {record.clientName}</span>
                      <span className="mt-1 block text-xs font-normal text-slate-500">{record.courseName} · {record.feeGroup} · {record.paymentType}</span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">{record.paymentDate || '—'}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-900">{record.currency} {Number(record.amount || 0).toFixed(2)}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-900">{record.currency} {Number(record.netAmount || 0).toFixed(2)}</td>
                    <td className="px-6 py-4 whitespace-nowrap"><span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${record.refundedAmount > 0 ? record.netAmount > 0 ? 'bg-yellow-100 text-yellow-800' : 'bg-slate-100 text-slate-700' : 'bg-green-100 text-green-800'}`}>{record.refundedAmount > 0 ? record.netAmount > 0 ? 'PARTIAL' : 'REFUNDED' : 'PAID'}</span></td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">Lead payment</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!loading && !error && <PaginationControls {...pagination} onPageChange={pagination.setPage} loading={loading} />}
      </div>
    </div>
  );
}

