import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { CircleAlert, Loader2, RefreshCw } from 'lucide-react';
import { AdmissionsView } from './EoiTracking';

export default function Admissions() {
  const navigate = useNavigate();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAdmissions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get('/api/eoi/tracking/summary', { params: { horizon_days: 365 } });
      setRecords(response.data?.records || []);
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load admissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAdmissions(); }, [loadAdmissions]);

  return <div className="mx-auto max-w-7xl space-y-5 pb-10">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admissions</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">Review client invitations and application lodgements.</p>
      </div>
      <button type="button" onClick={loadAdmissions} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
        <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />Refresh
      </button>
    </div>
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><CircleAlert size={18} /><span>{error}</span></div>}
    {loading && !records.length && <div className="flex items-center gap-2 py-3 text-sm text-slate-500"><Loader2 size={17} className="animate-spin" />Loading admissions…</div>}
    <AdmissionsView records={records} loading={loading} onOpen={record => navigate(`/eoi/points?record=${encodeURIComponent(record._id)}`)} />
  </div>;
}
