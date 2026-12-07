import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { RotateCcw, Trash2, X, ArchiveRestore, Search, ChevronLeft, ChevronRight } from 'lucide-react';

const CATEGORIES = ['All', 'Leads', 'Finance', 'Documents', 'Appointments', 'Branches', 'Users', 'Immigration Cases', 'EOI'];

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
  const [notice, setNotice] = useState('');
  const [restoringId, setRestoringId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [emptyingTrash, setEmptyingTrash] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const selectPageCheckboxRef = useRef(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get('/api/trash');
      setItems(response.data || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load Trash.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadItems(); }, [loadItems]);

  const visibleItems = items.filter(item => (category === 'All' || item.category === category) && `${item.category} ${item.recordType} ${item.label} ${item.deletedByName}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pageCount = Math.max(1, Math.ceil(visibleItems.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageItems = visibleItems.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const firstVisible = visibleItems.length ? (currentPage - 1) * pageSize + 1 : 0;
  const lastVisible = Math.min(currentPage * pageSize, visibleItems.length);
  const pageIds = pageItems.map(item => item._id);
  const allPageSelected = pageIds.length > 0 && pageIds.every(id => selectedIds.includes(id));
  const somePageSelected = pageIds.some(id => selectedIds.includes(id));

  useEffect(() => {
    if (selectPageCheckboxRef.current) {
      selectPageCheckboxRef.current.indeterminate = somePageSelected && !allPageSelected;
    }
  }, [somePageSelected, allPageSelected]);

  useEffect(() => {
    const existingIds = new Set(items.map(item => item._id));
    setSelectedIds(current => current.filter(id => existingIds.has(id)));
  }, [items]);

  useEffect(() => { setPage(1); }, [category, search, pageSize]);

  const restoreItem = async item => {
    setRestoringId(item._id);
    setError('');
    try {
      await axios.post(`/api/trash/${encodeURIComponent(item._id)}/restore`);
      setItems(current => current.filter(entry => entry._id !== item._id));
      setSelectedIds(current => current.filter(id => id !== item._id));
      setSelectedItem(current => current?._id === item._id ? null : current);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not restore this item.');
    } finally {
      setRestoringId('');
    }
  };

  const permanentlyDeleteItem = async item => {
    if (!window.confirm(`Permanently delete ${item.label || 'this record'}? This cannot be undone.`)) return;
    setDeletingId(item._id);
    setError('');
    try {
      await axios.delete(`/api/trash/${encodeURIComponent(item._id)}`);
      setItems(current => current.filter(entry => entry._id !== item._id));
      setSelectedIds(current => current.filter(id => id !== item._id));
      setSelectedItem(current => current?._id === item._id ? null : current);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not permanently delete this item.');
    } finally {
      setDeletingId('');
    }
  };

  const toggleItemSelection = itemId => {
    setSelectedIds(current => current.includes(itemId)
      ? current.filter(id => id !== itemId)
      : [...current, itemId]);
  };

  const togglePageSelection = checked => {
    setSelectedIds(current => checked
      ? [...new Set([...current, ...pageIds])]
      : current.filter(id => !pageIds.includes(id)));
  };

  const permanentlyDeleteSelected = async () => {
    if (!selectedIds.length || !window.confirm(`Permanently delete ${selectedIds.length} selected item(s) and their uploaded files? This cannot be undone.`)) return;
    setBulkDeleting(true);
    setError('');
    setNotice('');
    try {
      const response = await axios.delete('/api/trash/bulk', { data: { itemIds: selectedIds } });
      setSelectedIds([]);
      setSelectedItem(current => current && selectedIds.includes(current._id) ? null : current);
      await loadItems();
      setNotice(`Permanently deleted ${response.data?.deletedCount ?? selectedIds.length} selected item(s).`);
    } catch (err) {
      const message = err.response?.data?.detail || 'Could not delete the selected items. Please refresh and try again.';
      await loadItems();
      setError(message);
    } finally {
      setBulkDeleting(false);
    }
  };

  const emptyTrash = async () => {
    if (!items.length || !window.confirm(`Permanently delete all ${items.length} items in Trash, including uploaded files? This cannot be undone.`)) return;
    setEmptyingTrash(true);
    setError('');
    setNotice('');
    try {
      const response = await axios.delete('/api/trash');
      setItems([]);
      setSelectedItem(null);
      setSelectedIds([]);
      setPage(1);
      setNotice(`Trash emptied. ${response.data?.deletedCount ?? items.length} ${items.length === 1 ? 'item was' : 'items were'} permanently deleted.`);
    } catch (err) {
      const message = err.response?.data?.detail || 'Could not empty Trash. Please refresh and try again.';
      await loadItems();
      setError(message);
    } finally {
      setEmptyingTrash(false);
    }
  };

  return (
    <main className="w-full space-y-6 p-4 md:p-6 xl:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800"><Trash2 className="h-6 w-6" /></span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">Trash</h1>
          <p className="mt-1 text-sm text-slate-500">Review deleted records and restore them when needed.</p>
        </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 shadow-sm"><span className="font-bold text-slate-900">{items.length}</span> {items.length === 1 ? 'record' : 'records'} in Trash</div>
          <button type="button" onClick={emptyTrash} disabled={loading || emptyingTrash || bulkDeleting || Boolean(restoringId || deletingId) || items.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">
            <Trash2 size={16} />{emptyingTrash ? 'Emptying…' : 'Empty Trash'}
          </button>
        </div>
      </div>

      <section className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[minmax(230px,0.7fr)_minmax(280px,1.3fr)] md:items-end md:p-5">
        <div>
        <label htmlFor="trash-category" className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-600">Filter by type</label>
        <select id="trash-category" value={category} onChange={event => setCategory(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100">
          {CATEGORIES.map(option => <option key={option} value={option}>{option === 'All' ? 'All deleted items' : option}</option>)}
        </select>
        </div>
        <div>
          <label htmlFor="trash-search" className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-600">Search records</label>
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input id="trash-search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by record, type, or deleted by…" className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100" /></div>
        </div>
      </section>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold text-slate-900">Deleted records</h2><p className="mt-0.5 text-sm text-slate-500">{visibleItems.length} {visibleItems.length === 1 ? 'item' : 'items'} found</p></div><div className="flex items-center gap-3"><span className="text-sm text-slate-500">{selectedIds.length} selected</span>{selectedIds.length > 0 && <><button type="button" onClick={() => setSelectedIds([])} disabled={bulkDeleting || emptyingTrash} className="text-sm font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-50">Clear</button><button type="button" onClick={permanentlyDeleteSelected} disabled={bulkDeleting || emptyingTrash || Boolean(restoringId || deletingId)} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"><Trash2 size={15} />{bulkDeleting ? 'Deleting selected…' : 'Delete selected'}</button></>}<ArchiveRestore className="h-5 w-5 text-slate-400" /></div></div>
        {loading ? <p className="p-8 text-center text-slate-500">Loading Trash…</p> : visibleItems.length === 0 ? (
          <div className="p-12 text-center text-slate-500"><Trash2 className="mx-auto mb-3 h-9 w-9 text-slate-300" /><p className="font-medium text-slate-700">{search ? 'No matching records' : 'Trash is empty'}</p><p className="mt-1 text-sm">{search ? 'Try a different search.' : 'Deleted records will appear here.'}</p></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[900px] w-full divide-y divide-slate-100">
              <thead className="bg-slate-50/80 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr><th className="w-12 px-4 py-3.5"><input ref={selectPageCheckboxRef} type="checkbox" aria-label="Select all records on this page" checked={allPageSelected} disabled={pageIds.length === 0 || loading || emptyingTrash || bulkDeleting || Boolean(restoringId || deletingId)} onChange={event => togglePageSelection(event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600 disabled:opacity-40" /></th><th className="px-5 py-3.5 font-bold">Type</th><th className="px-5 py-3.5 font-bold">Record</th><th className="px-5 py-3.5 font-bold">Deleted</th><th className="px-5 py-3.5 font-bold">Deleted by</th><th className="w-[340px] min-w-[340px] px-5 py-3.5 text-right font-bold">Action</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageItems.map(item => <tr key={item._id} className="transition hover:bg-sky-50/40">
                  <td className="px-4 py-4"><input type="checkbox" aria-label={`Select ${item.label}`} checked={selectedIds.includes(item._id)} disabled={bulkDeleting || emptyingTrash || Boolean(restoringId || deletingId)} onChange={() => toggleItemSelection(item._id)} className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600 disabled:opacity-40" /></td>
                  <td className="whitespace-nowrap px-5 py-4"><span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-800">{item.category}</span><span className="ml-2 text-xs text-slate-500">{item.recordType}</span></td>
                  <td className="max-w-[360px] px-5 py-4"><button type="button" onClick={() => setSelectedItem(item)} className="truncate text-left font-semibold text-slate-800 hover:text-sky-800 hover:underline">{item.label}</button></td>
                  <td className="whitespace-nowrap px-5 py-4 text-sm text-slate-600">{item.deletedAt ? new Date(item.deletedAt).toLocaleString() : '—'}</td>
                  <td className="whitespace-nowrap px-5 py-4 text-sm text-slate-600">{item.deletedByName}</td>
                  <td className="w-[340px] min-w-[340px] whitespace-nowrap px-5 py-4 text-right"><div className="inline-flex items-center justify-end gap-2 whitespace-nowrap"><button type="button" onClick={() => restoreItem(item)} disabled={Boolean(restoringId || deletingId || emptyingTrash || bulkDeleting)} className="inline-flex min-w-[108px] flex-none items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-sky-200 bg-white px-3 py-2 text-sm font-semibold text-sky-800 shadow-sm transition hover:border-sky-300 hover:bg-sky-50 disabled:opacity-50"><RotateCcw size={15} />{restoringId === item._id ? 'Restoring…' : 'Restore'}</button><button type="button" onClick={() => permanentlyDeleteItem(item)} disabled={Boolean(restoringId || deletingId || emptyingTrash || bulkDeleting)} aria-label={`Permanently delete ${item.label}`} className="inline-flex min-w-[172px] flex-none items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 shadow-sm transition hover:border-red-300 hover:bg-red-50 disabled:opacity-50">{deletingId === item._id ? <span className="animate-pulse">Deleting…</span> : <><Trash2 size={15} />Delete permanently</>}</button></div></td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
        {!loading && visibleItems.length > 0 && <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
            <span>Showing <strong className="text-slate-800">{firstVisible}–{lastVisible}</strong> of <strong className="text-slate-800">{visibleItems.length}</strong></span>
            <label className="flex items-center gap-2">Rows per page<select value={pageSize} onChange={event => setPageSize(Number(event.target.value))} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700"><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label>
          </div>
          <div className="flex items-center justify-end gap-1">
            <button type="button" aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setPage(value => Math.max(1, value - 1))} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft size={16} /></button>
            {Array.from({ length: Math.min(pageCount, 5) }, (_, index) => {
              const start = Math.min(Math.max(1, currentPage - 2), Math.max(1, pageCount - 4));
              const pageNumber = start + index;
              return <button key={pageNumber} type="button" onClick={() => setPage(pageNumber)} className={`h-9 min-w-9 rounded-lg px-2 text-sm font-semibold ${currentPage === pageNumber ? 'bg-sky-700 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'}`}>{pageNumber}</button>;
            })}
            <button type="button" aria-label="Next page" disabled={currentPage >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight size={16} /></button>
          </div>
        </div>}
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
          <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-6 py-4"><button type="button" onClick={() => permanentlyDeleteItem(selectedItem)} disabled={Boolean(restoringId || deletingId || emptyingTrash || bulkDeleting)} className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{deletingId === selectedItem._id ? <span className="animate-pulse">Deleting…</span> : <><Trash2 size={15} />Delete permanently</>}</button><button type="button" onClick={() => restoreItem(selectedItem)} disabled={Boolean(restoringId || deletingId || emptyingTrash || bulkDeleting)} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white hover:bg-sky-800 disabled:opacity-50"><RotateCcw size={16} />{restoringId === selectedItem._id ? 'Restoring…' : 'Restore record'}</button></footer>
        </section>
      </div>}
    </main>
  );
}
