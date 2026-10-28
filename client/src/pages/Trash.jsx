import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { RotateCcw, Trash2 } from 'lucide-react';

const CATEGORIES = ['All', 'Leads', 'Finance', 'Documents', 'Appointments', 'Branches', 'Users', 'Immigration Cases'];

export default function Trash() {
  const [category, setCategory] = useState('All');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [restoringId, setRestoringId] = useState('');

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
                  <td className="px-5 py-4 text-slate-800">{item.label}</td>
                  <td className="whitespace-nowrap px-5 py-4 text-sm text-slate-600">{item.deletedAt ? new Date(item.deletedAt).toLocaleString() : '—'}</td>
                  <td className="px-5 py-4 text-sm text-slate-600">{item.deletedByName}</td>
                  <td className="px-5 py-4 text-right"><button type="button" onClick={() => restoreItem(item)} disabled={Boolean(restoringId)} className="inline-flex items-center gap-2 rounded-lg border border-sky-200 px-3 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-50"><RotateCcw size={16} />{restoringId === item._id ? 'Restoring…' : 'Restore'}</button></td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
