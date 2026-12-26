import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Crown, GitBranch, Mail, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';

const LEADERSHIP_LEVELS = [
  { label: 'Founder & board', rank: 0, pattern: /\b(co[-\s]?founder|founder|chair(?:person|man|woman)?|owner|proprietor|board member|trustee)\b/i },
  { label: 'Executive leadership', rank: 1, pattern: /\b(ceo|chief executive officer|president|managing director|executive director)\b/i },
  { label: 'Executive leadership', rank: 2, pattern: /\b(chief .+ officer|c(?:fo|oo|to|io|mo|po|hro|so|ro|iso|bo))\b/i },
  { label: 'Senior leadership', rank: 3, pattern: /\b(senior vice president|executive vice president|vice president|\bsvp\b|\bvp\b|general manager)\b/i },
];

function getLeadershipLevel(title = '') {
  return LEADERSHIP_LEVELS.find(level => level.pattern.test(title)) || null;
}

export default function ExecutiveLeaders() {
  const [nodes, setNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLeaders = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get('/api/executives', { withCredentials: true });
      setNodes(Array.isArray(response.data) ? response.data : []);
    } catch (loadError) {
      setError(loadError.response?.data?.detail || 'Could not load executive leaders. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadLeaders(); }, []);

  const leaders = useMemo(() => nodes
    .map(person => ({ ...person, level: getLeadershipLevel(person.title) }))
    .filter(person => person.level)
    .sort((a, b) => a.level.rank - b.level.rank || a.title.localeCompare(b.title) || a.name.localeCompare(b.name)), [nodes]);
  const peopleById = useMemo(() => new Map(nodes.map(person => [person._id, person])), [nodes]);

  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><Crown size={23} /></div>
        <div><h1 className="text-2xl font-bold text-slate-900">Executive</h1><p className="mt-1 text-sm text-slate-500">Founders and senior leaders above director level.</p></div>
      </div>
      <div className="flex items-center gap-2">
        <span className="rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600">{leaders.length} {leaders.length === 1 ? 'leader' : 'leaders'}</span>
        <button type="button" onClick={loadLeaders} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} />Refresh</button>
      </div>
    </header>

    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><span>{error}</span><button type="button" onClick={loadLeaders} className="font-semibold underline">Try again</button></div>}

    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-bold text-slate-900">Leadership above Directors</h2><p className="mt-1 text-sm text-slate-500">This list uses the people and titles saved in Company Tree.</p></div>
      {loading ? <div className="px-5 py-12 text-center text-sm text-slate-500">Loading executive leaders…</div>
        : leaders.length ? <div className="divide-y divide-slate-100">{leaders.map((person, index) => {
          const reportsTo = peopleById.get(person.parentId);
          return <article key={person._id} className="flex flex-wrap items-center gap-4 px-5 py-4 hover:bg-slate-50/70">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-50 text-base font-bold text-sky-800">{person.name?.trim()?.charAt(0)?.toUpperCase() || <Crown size={18} />}</div>
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900">{person.name}</h3><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{person.title}</span></div><p className="mt-1 text-sm text-slate-500">{person.level.label}{reportsTo ? ` · Reports to ${reportsTo.name}` : ' · Top-level leadership'}</p>{person.email && <a href={`mailto:${person.email}`} className="mt-2 inline-flex items-center gap-1.5 text-sm text-sky-800 hover:underline"><Mail size={14} />{person.email}</a>}</div>
            <span className="hidden text-xs font-medium text-slate-400 sm:inline">#{index + 1}</span>
          </article>;
        })}</div>
        : <div className="px-5 py-12 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500"><GitBranch size={21} /></div><h3 className="mt-3 font-semibold text-slate-900">No above-director leaders saved yet</h3><p className="mx-auto mt-1 max-w-lg text-sm text-slate-500">Add Founder, Co-Founder, CEO or another senior leadership role in Company Tree and it will appear here.</p><Link to="/executive" className="mt-4 inline-flex rounded-lg bg-sky-800 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-900">Open Company Tree</Link></div>}
    </section>
  </div>;
}
