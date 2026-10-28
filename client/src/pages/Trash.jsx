import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { RotateCcw, Trash2, X } from 'lucide-react';

const CATEGORIES = ['All', 'Leads', 'Finance', 'Documents', 'Appointments', 'Branches', 'Users', 'Immigration Cases'];

const formatLabel = key => key.replace(/([A-Z])/g, ' $1').replace(/^./, value => value.toUpperCase());
const displayValue = value => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.map(item => typeof item === 'object' ? Object.entries(item).filter(([, entry]) => entry !== '' && entry != null).map(([key, entry]) => `${formatLabel(key)}: ${String(entry)}`).join(' · ') : String(item)).join('\n') : '—';
  if (typeof value === 'object') return Object.entries(value).filter(([, entry]) => entry !== '' && entry != null && typeof entry !== 'object').map(([key, entry]) => `${formatLabel(key)}: ${String(entry)}`).join(' · ') || '—';
  return String(value);
};
const LEAD_GROUPS = [
  { title: 'Contact Information', fields: ['fullName', 'firstName', 'middleName', 'lastName', 'email', 'emailAddresses', 'phone', 'phoneNumbers', 'dateOfBirth', 'gender', 'maritalStatus'] },
  { title: 'Service & Visa', fields: ['serviceType', 'productLine', 'preferredVisa', 'currentVisaType', 'visaSubclass', 'visaExpiryDate', 'country', 'targetCountry', 'programName', 'serviceName', 'services'] },
  { title: 'Education & Employment', fields: ['collegeName', 'college', 'courseName', 'course', 'qualification', 'employmentStatus', 'occupation', 'workExperience'] },
  { title: 'Passport & Address', fields: ['passportNumber', 'passportIssuePlace', 'passportIssueDate', 'passportExpiryDate', 'placeOfBirth', 'address', 'city', 'state', 'postalCode'] },
  { title: 'TRA / Assessment', fields: ['assessmentBody', 'mainAssessment', 'traId', 'traPassword', 'traSecurityQA', 'traSecurityQuestion', 'traSecurityAnswer', 'traProgress'] },
  { title: 'Lead Information', fields: ['leadCode', 'leadNo', 'leadStatus', 'leadQuality', 'source', 'ownerName', 'assignTo', 'createdAt', 'updatedAt', 'comments', 'notes'] },
];
const getLeadGroups = record => {
  const used = new Set(['_id', 'passwordHash', 'totpSecret']);
  return LEAD_GROUPS.map(group => ({
    ...group,
    entries: group.fields.filter(key => Object.hasOwn(record, key) && record[key] !== '' && record[key] != null).map(key => {
      used.add(key);
      return [key, record[key]];
    }),
  })).filter(group => group.entries.length).concat(Object.entries(record).filter(([key, value]) => !used.has(key) && value !== '' && value != null && typeof value !== 'object').length ? [{
    title: 'Additional Details',
    entries: Object.entries(record).filter(([key, value]) => !used.has(key) && value !== '' && value != null && typeof value !== 'object'),
  }] : []);
};

export default function Trash() {
  const [category, setCategory] = useState('All');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [restoringId, setRestoringId] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get('/api/trash', { params: { category } });
      setItems(response.data || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load Trash.');
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => { loadItems(); }, [loadItems]);

  const restoreItem = async item => {
    setRestoringId(item._id);
    setError('');
    try {
      await axios.post(`/api/trash/${encodeURIComponent(item._id)}/restore`);
      setItems(current => current.filter(entry => entry._id !== item._id));
      setSelectedItem(current => current?._id === item._id ? null : current);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not restore this item.');
    } finally {
      setRestoringId('');
    }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <div className="flex items-center gap-3">
        <Trash2 className="h-7 w-7 text-sky-700" />
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Trash</h1>
          <p className="text-sm text-slate-500">Deleted records are kept here until restored.</p>
        </div>
      </div>

      <section className="rounded-xl border border-sky-100 bg-white p-4 shadow-sm">
        <label htmlFor="trash-category" className="mb-2 block text-sm font-semibold text-slate-700">Filter by type</label>
        <select id="trash-category" value={category} onChange={event => setCategory(event.target.value)} className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800">
          {CATEGORIES.map(option => <option key={option} value={option}>{option === 'All' ? 'All deleted items' : option}</option>)}
        </select>
      </section>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <section className="overflow-hidden rounded-xl border border-sky-100 bg-white shadow-sm">
        {loading ? <p className="p-8 text-center text-slate-500">Loading Trash…</p> : items.length === 0 ? (
          <div className="p-12 text-center text-slate-500">Trash is empty for this type.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-600">
                <tr><th className="px-5 py-3">Type</th><th className="px-5 py-3">Record</th><th className="px-5 py-3">Deleted</th><th className="px-5 py-3">Deleted by</th><th className="px-5 py-3 text-right">Action</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map(item => <tr key={item._id}>
                  <td className="whitespace-nowrap px-5 py-4"><span className="font-medium text-slate-800">{item.category}</span><span className="ml-2 text-sm text-slate-500">{item.recordType}</span></td>
                  <td className="px-5 py-4"><button type="button" onClick={() => setSelectedItem(item)} className="text-left font-medium text-sky-800 hover:text-sky-950 hover:underline">{item.label}</button></td>
                  <td className="whitespace-nowrap px-5 py-4 text-sm text-slate-600">{item.deletedAt ? new Date(item.deletedAt).toLocaleString() : '—'}</td>
                  <td className="px-5 py-4 text-sm text-slate-600">{item.deletedByName}</td>
                  <td className="px-5 py-4 text-right"><button type="button" onClick={() => restoreItem(item)} disabled={Boolean(restoringId)} className="inline-flex items-center gap-2 rounded-lg border border-sky-200 px-3 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-50"><RotateCcw size={16} />{restoringId === item._id ? 'Restoring…' : 'Restore'}</button></td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedItem && <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40" onClick={() => setSelectedItem(null)}>
        <section role="dialog" aria-modal="true" aria-label={`${selectedItem.recordType} details`} onClick={event => event.stopPropagation()} className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
          <header className="flex items-start justify-between border-b border-slate-200 px-6 py-5">
            <div><p className="text-sm font-semibold text-sky-700">{selectedItem.category} · {selectedItem.recordType}</p><h2 className="mt-1 text-xl font-bold text-slate-900">{selectedItem.label}</h2><p className="mt-1 text-sm text-slate-500">Deleted {selectedItem.deletedAt ? new Date(selectedItem.deletedAt).toLocaleString() : ''} by {selectedItem.deletedByName}</p></div>
            <button type="button" onClick={() => setSelectedItem(null)} aria-label="Close details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
          </header>
          <div className="flex-1 space-y-5 overflow-y-auto bg-slate-50 px-6 py-5">
            {selectedItem.category === 'Leads' ? getLeadGroups(selectedItem.recordData || {}).map(group => <section key={group.title} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="mb-4 border-b border-slate-100 pb-2 text-sm font-bold uppercase tracking-wide text-slate-700">{group.title}</h3>
              <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
                {group.entries.map(([key, value]) => <div key={key} className={Array.isArray(value) || typeof value === 'object' ? 'sm:col-span-2' : ''}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{formatLabel(key)}</p>
                  <p className="mt-1 whitespace-pre-line break-words text-sm font-medium text-slate-800">{displayValue(value)}</p>
                </div>)}
              </div>
            </section>) : <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">{Object.entries(selectedItem.recordData || {}).filter(([key, value]) => !['_id', 'passwordHash', 'totpSecret'].includes(key) && value !== null && value !== '').map(([key, value]) => <div key={key}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{formatLabel(key)}</p><p className="mt-1 whitespace-pre-line break-words text-sm font-medium text-slate-800">{displayValue(value)}</p></div>)}</div></section>}
          </div>
          <footer className="flex justify-end border-t border-slate-200 px-6 py-4"><button type="button" onClick={() => restoreItem(selectedItem)} disabled={Boolean(restoringId)} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white hover:bg-sky-800 disabled:opacity-50"><RotateCcw size={16} />{restoringId === selectedItem._id ? 'Restoring…' : 'Restore record'}</button></footer>
        </section>
      </div>}
    </main>
  );
}
