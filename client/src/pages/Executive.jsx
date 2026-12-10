import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Award, Mail, Search, Users } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';

const executiveRolePattern = /\b(ceo|chief executive|executive|director)\b/i;

const displayName = person => String(person?.name || person?.email || 'Unnamed user')
  .replace(/\s*\([^()]*\)\s*$/, '')
  .trim();

const displayRole = person => {
  const role = String(person?.roleName || person?.accessRoleName || person?.role || '').trim();
  if (role && !/individual access/i.test(role)) return role;
  return String(person?.baseRole || person?.role || 'Executive').replace(/_/g, ' ');
};

export default function Executive() {
  const { user } = useAuth();
  const [people, setPeople] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    axios.get('/api/chat/users', { withCredentials: true })
      .then(response => {
        if (!active) return;
        const currentUser = user?._id ? [{ ...user, baseRole: user.role }] : [];
        const combined = [...(Array.isArray(response.data) ? response.data : []), ...currentUser];
        const executives = combined.filter(person => executiveRolePattern.test([
          person.role,
          person.roleName,
          person.accessRoleName,
          person.baseRole,
          person.name,
        ].filter(Boolean).join(' ')));
        const unique = new Map(executives.map(person => [String(person._id || person.email), person]));
        setPeople(Array.from(unique.values()).sort((left, right) => {
          const rank = person => /\b(ceo|chief executive)\b/i.test(displayRole(person)) ? 0 : /\bdirector\b/i.test(displayRole(person)) ? 1 : 2;
          return rank(left) - rank(right) || displayName(left).localeCompare(displayName(right));
        }));
      })
      .catch(err => {
        if (active) setError(err.response?.data?.detail || 'Could not load the executive directory. Please refresh and try again.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);

  const filteredPeople = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return people;
    return people.filter(person => `${displayName(person)} ${displayRole(person)} ${person.email || ''}`.toLowerCase().includes(term));
  }, [people, search]);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-800"><Award size={24} /></div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900">Executive</h1>
            <p className="mt-1 text-sm text-slate-500">Executive leadership and director contacts.</p>
          </div>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-600">
          <Users size={16} className="text-sky-700" /> {people.length} {people.length === 1 ? 'executive' : 'executives'}
        </div>
      </header>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-4 sm:p-5">
          <label className="relative block max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by name, role, or email" aria-label="Search executives" className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
          </label>
        </div>

        {error ? <p role="alert" className="m-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>
          : loading ? <p role="status" className="p-10 text-center text-sm text-slate-500">Loading executive directory…</p>
            : filteredPeople.length === 0 ? <p className="p-10 text-center text-sm text-slate-500">No executive accounts found.</p>
              : <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-3">
                {filteredPeople.map(person => (
                  <article key={person._id || person.email} className="flex min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-sky-200 hover:bg-sky-50/50">
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sky-100 font-bold uppercase text-sky-800">{displayName(person).charAt(0)}</div>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-semibold text-slate-900" title={displayName(person)}>{displayName(person)}</h2>
                      <p className="mt-0.5 text-sm font-medium text-sky-800">{displayRole(person)}</p>
                      {person.email && <a href={`mailto:${person.email}`} className="mt-2 inline-flex max-w-full items-center gap-1.5 text-xs text-slate-600 hover:text-sky-800"><Mail size={14} className="shrink-0" /><span className="truncate">{person.email}</span></a>}
                    </div>
                  </article>
                ))}
              </div>}
      </section>
    </div>
  );
}
