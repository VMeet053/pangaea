import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Download, Trash2 } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';


export default function Finance() {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [deletingInvoiceId, setDeletingInvoiceId] = useState('');
  const { user } = useAuth();
  const isCEO = user?.role === 'CEO';
  const invoiceUrl = id => '/api/finance/invoices/' + encodeURIComponent(id) + '/pdf?inline=true';
  const openInvoice = id => window.open(invoiceUrl(id), '_blank', 'noopener,noreferrer');

  const handleDeleteInvoice = async (invoice, event) => {
    event.stopPropagation();
    if (!isCEO || invoice.paidAmount > 0 || !window.confirm(`Move invoice ${invoice.number} to Trash?`)) return;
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
        const res = await axios.get('/api/finance/invoices');
        setInvoices(res.data);
      } catch (err) {
        console.error(err);
        setError(err.response?.data?.detail || 'Could not load invoices. Please refresh and try again.');
      } finally {
        setLoading(false);
      }
    };
    fetchInvoices();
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
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-pangaea-deep">Finance Hub</h2>
      
      {actionError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{actionError}</div>}
      <div className="bg-white rounded-xl shadow-sm border border-sky-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-sky-100">
            <thead className="bg-sky-50/80">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-sky-900 uppercase tracking-wider">Invoice No.</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-sky-900 uppercase tracking-wider">Date</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-sky-900 uppercase tracking-wider">Gross Amount</th>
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
              ) : invoices.length === 0 ? (
                <tr><td colSpan="6" className="px-6 py-4 text-center text-slate-500">No invoices found.</td></tr>
              ) : (
                invoices.map(inv => (
                  <tr key={inv._id} tabIndex={0} aria-label={"Open invoice " + inv.number} onClick={() => openInvoice(inv._id)} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openInvoice(inv._id); } }} className="hover:bg-sky-50 focus:bg-sky-50 cursor-pointer transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-sky-700">
                      <a href={invoiceUrl(inv._id)} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{inv.number}</a>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                      {new Date(inv.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-900">
                      {inv.currency} {Number(inv.totalAmount || 0).toFixed(2)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-900">
                      {inv.currency} {(inv.paidAmount || 0).toFixed(2)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusColor(inv.status)}`}>
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                      <div className="flex items-center gap-3">
                      <a onClick={e => e.stopPropagation()} href={invoiceUrl(inv._id)} target="_blank" rel="noreferrer" className="text-sky-600 hover:text-sky-800 flex items-center">
                        <Download className="w-4 h-4 mr-1"/> PDF
                      </a>
                      {isCEO && <button type="button" onClick={event => handleDeleteInvoice(inv, event)} disabled={Boolean(deletingInvoiceId) || Number(inv.paidAmount || 0) > 0} title={Number(inv.paidAmount || 0) > 0 ? 'Invoices with recorded payments cannot be deleted' : 'Move invoice to Trash'} className="inline-flex items-center text-red-600 hover:text-red-800 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 className="mr-1 h-4 w-4" />{deletingInvoiceId === inv._id ? 'Moving…' : 'Move to Trash'}</button>}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

