import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { BellRing, CalendarDays, FileText, Plane, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { hasPermission } from '../lib/accessPermissions';

const dailyKey = userId => `pangaea-document-expiry-reminder:${userId}`;
const localDayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const expiryLabel = row => row.daysRemaining === 0 ? 'Expires today' : `${row.daysRemaining} days left`;

export default function DocumentExpiryReminder() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [reminder, setReminder] = useState(null);

  useEffect(() => {
    const allowedRoles = ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'];
    const canCheckExpiry = module => user?.accessRoleId
      ? hasPermission(user, module, 'list') || hasPermission(user, module, 'reminder')
      : allowedRoles.includes(user?.role);
    const canCheckPassport = canCheckExpiry('passport_expiry');
    const canCheckVisa = canCheckExpiry('visa_expiry');
    if (!user?._id || (!canCheckPassport && !canCheckVisa)) return undefined;
    let active = true;
    const key = dailyKey(user._id);
    const today = localDayKey();
    try {
      if (window.localStorage.getItem(key) === today) return undefined;
    } catch {
      // Continue without daily de-duplication when browser storage is disabled.
    }

    const loadReminders = async () => {
      const responses = await Promise.allSettled([
        canCheckPassport ? axios.get('/api/leads/expiry-alerts/passport') : Promise.resolve({ data: [] }),
        canCheckVisa ? axios.get('/api/leads/expiry-alerts/visa') : Promise.resolve({ data: [] }),
      ]);
      if (!active) return;
      const passports = responses[0].status === 'fulfilled' ? responses[0].value.data || [] : [];
      const visas = responses[1].status === 'fulfilled' ? responses[1].value.data || [] : [];
      if (!passports.length && !visas.length) return;
      try { window.localStorage.setItem(key, today); } catch { /* The reminder still appears this session. */ }
      setReminder({ passports, visas });
    };

    loadReminders().catch(() => {});
    return () => { active = false; };
  }, [user?._id, user?.role, user?.accessRoleId, user?.permissions]);

  if (!reminder) return null;
  const dismiss = () => setReminder(null);
  const view = type => {
    dismiss();
    navigate(type === 'passport' ? '/passport-expiry' : '/visa-expiry');
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-labelledby="expiry-reminder-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-gradient-to-r from-amber-600 to-orange-600 px-5 py-4 text-white sm:px-6">
          <div className="flex items-center gap-3"><div className="rounded-lg bg-white/15 p-2"><BellRing className="h-5 w-5" /></div><div><p className="text-xs font-bold uppercase tracking-wider text-amber-100">Daily document reminder</p><h2 id="expiry-reminder-title" className="text-lg font-extrabold">Upcoming document expiries</h2></div></div>
          <button type="button" onClick={dismiss} aria-label="Dismiss expiry reminders" className="rounded-lg p-2 text-white/80 hover:bg-white/15 hover:text-white"><X className="h-5 w-5" /></button>
        </header>
        <div className="space-y-5 p-5 sm:p-6">
          <p className="text-sm text-slate-600">Review these client documents today. This reminder appears once per day when you open the CRM.</p>
          {reminder.passports.length > 0 && <ExpiryGroup type="passport" rows={reminder.passports} onView={view} />}
          {reminder.visas.length > 0 && <ExpiryGroup type="visa" rows={reminder.visas} onView={view} />}
          <div className="flex justify-end"><button type="button" onClick={dismiss} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">Dismiss</button></div>
        </div>
      </section>
    </div>
  );
}

function ExpiryGroup({ type, rows, onView }) {
  const isPassport = type === 'passport';
  const Icon = isPassport ? FileText : Plane;
  const label = isPassport ? 'Passport expiries · next 9 months' : 'Visa expiries · next 6 months';
  const shown = rows.slice(0, 4);
  return (
    <section className="rounded-xl border border-slate-200">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><h3 className="flex items-center gap-2 font-extrabold text-slate-800"><Icon className="h-4 w-4 text-sky-700" />{label}</h3><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">{rows.length}</span></div>
      <ul className="divide-y divide-slate-100">
        {shown.map(row => <li key={`${row._id}:${row.expiryDate}`} className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900">{row.clientName}</p><p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><CalendarDays className="h-3.5 w-3.5" />{row.expiryDate}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${row.daysRemaining <= 30 ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>{expiryLabel(row)}</span></li>)}
      </ul>
      <button type="button" onClick={() => onView(type)} className="w-full rounded-b-xl border-t border-slate-100 px-4 py-2.5 text-left text-xs font-extrabold text-sky-800 hover:bg-sky-50">View {rows.length > 4 ? `${rows.length - 4} more ` : 'all '}{isPassport ? 'passport records' : 'visa records'}</button>
    </section>
  );
}
