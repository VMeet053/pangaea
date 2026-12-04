import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BellRing, CalendarClock, Check, X } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { hasPermission } from '../lib/accessPermissions';

const POLL_MS = 5 * 60 * 1000;
const DISMISSED_KEY = 'pangaea-eoi-alerts-dismissed';

export default function EoiAlertReminder() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [alert, setAlert] = useState(null);
  const [busy, setBusy] = useState(false);
  const canView = user?.accessRoleId
    ? hasPermission(user, 'eoi', 'list')
    : ['CEO', 'DIRECTOR', 'BRANCH_ADMIN', 'ADMIN'].includes(user?.role);

  const checkAlerts = useCallback(async () => {
    if (!canView) return;
    try {
      const response = await axios.get('/api/eoi/tracking/alerts');
      const dismissed = JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || '{}');
      const next = (response.data || []).find(item => !item.resolvedAt && !item.acknowledgedAt && item.assignedTo === user?._id && !dismissed[item._id]);
      setAlert(next || null);
    } catch {
      // The EOI panel will surface its own load state if the user opens it.
    }
  }, [canView, user?._id]);

  useEffect(() => {
    checkAlerts();
    const timer = window.setInterval(checkAlerts, POLL_MS);
    return () => window.clearInterval(timer);
  }, [checkAlerts]);

  const dismiss = () => {
    if (alert) {
      const dismissed = JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || '{}');
      dismissed[alert._id] = Date.now();
      sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(dismissed));
    }
    setAlert(null);
  };

  const acknowledge = async () => {
    if (!alert) return;
    setBusy(true);
    try { await axios.post(`/api/eoi/tracking/alerts/${alert._id}/acknowledge`); dismiss(); }
    catch { /* Keep the reminder open so the staff member can retry. */ }
    finally { setBusy(false); }
  };

  if (!alert) return null;
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"><section className="w-full max-w-md overflow-hidden rounded-2xl border border-amber-100 bg-white shadow-2xl"><div className={`flex items-center justify-between px-5 py-4 text-white ${alert.severity === 'critical' ? 'bg-gradient-to-r from-red-700 to-rose-700' : 'bg-gradient-to-r from-amber-600 to-orange-600'}`}><div className="flex items-center gap-2 font-extrabold"><BellRing size={19} />EOI review reminder</div><button onClick={dismiss} className="rounded-lg p-1 text-white/80 hover:bg-white/15" aria-label="Dismiss reminder"><X size={19} /></button></div><div className="space-y-4 p-5"><div><p className="text-xs font-bold uppercase tracking-wider text-amber-800">{alert.severity} · assigned task</p><h2 className="mt-1 text-xl font-black text-slate-900">{alert.title}</h2><p className="mt-1 text-sm font-medium text-slate-600">{alert.clientName} · EOI {alert.eoiNumber || 'ID not recorded'}</p></div><p className="rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">{alert.message}</p><div className="flex items-center gap-2 text-sm text-slate-600"><CalendarClock size={16} className="text-sky-700" />Due {alert.dueDate ? new Date(alert.dueDate).toLocaleDateString() : 'today'}</div><div className="flex justify-end gap-2"><button type="button" onClick={acknowledge} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-600 disabled:opacity-50"><Check size={15} />Acknowledge</button><button type="button" onClick={() => { dismiss(); navigate('/eoi/alerts'); }} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-4 py-2 text-sm font-bold text-white"><AlertTriangle size={15} />Review alert</button></div><p className="text-right text-[11px] text-slate-400">Acknowledging marks that you saw it; resolution still needs an action and evidence.</p></div></section></div>;
}
