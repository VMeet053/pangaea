import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Bell, Check, Clock3, Megaphone, Plus, Send, Users, X } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const ROLE_LABELS = {
  CEO: 'CEO',
  DIRECTOR: 'Director',
  BRANCH_ADMIN: 'Branch Admin',
  ADMIN: 'Branch Admin (Alternate)',
  HR: 'HR Manager',
};

const emptyForm = { targetRole: 'DIRECTOR', title: '', message: '' };

function formatCreatedAt(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

function announceRefresh() {
  window.dispatchEvent(new Event('announcements:updated'));
}

export default function Announcements() {
  const { user, isCEO, hasPermission } = useAuth();
  const canCreateAnnouncements = isCEO || Boolean(user?.accessRoleId && hasPermission('announcements', 'entry'));
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [readingId, setReadingId] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const loadAnnouncements = async () => {
    try {
      const response = await axios.get('/api/announcements');
      setAnnouncements(Array.isArray(response.data) ? response.data : []);
      setLoadError('');
    } catch (error) {
      setLoadError(error.response?.data?.detail || 'Could not load announcements. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnnouncements();
  }, []);

  const unreadCount = announcements.filter(item => !item.isRead).length;
  const announcementPagination = useClientPagination(announcements, 10);

  const handleCreate = async event => {
    event.preventDefault();
    setSaving(true);
    setActionError('');
    setSuccessMessage('');
    try {
      await axios.post('/api/announcements', {
        targetRole: form.targetRole,
        title: form.title.trim(),
        message: form.message.trim(),
      });
      setForm(emptyForm);
      setFormOpen(false);
      setSuccessMessage(`Announcement sent to ${ROLE_LABELS[form.targetRole]}.`);
      await loadAnnouncements();
      announceRefresh();
    } catch (error) {
      setActionError(error.response?.data?.detail || 'Could not publish this announcement.');
    } finally {
      setSaving(false);
    }
  };

  const markRead = async announcement => {
    setReadingId(announcement._id);
    setActionError('');
    try {
      await axios.post(`/api/announcements/${announcement._id}/read`);
      setAnnouncements(current => current.map(item => item._id === announcement._id ? { ...item, isRead: true } : item));
      announceRefresh();
    } catch (error) {
      setActionError(error.response?.data?.detail || 'Could not mark this announcement as read.');
    } finally {
      setReadingId('');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sky-800">
            <Megaphone size={21} />
            <h1 className="text-2xl font-bold text-slate-900">Announcements</h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {isCEO ? 'Share updates with a selected team role.' : `Updates shared with ${ROLE_LABELS[user?.role] || 'your role'}.`}
          </p>
        </div>
        {canCreateAnnouncements && (
          <button
            type="button"
            onClick={() => { setFormOpen(open => !open); setActionError(''); }}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-800"
          >
            {formOpen ? <X size={17} /> : <Plus size={17} />}
            {formOpen ? 'Close' : 'New Announcement'}
          </button>
        )}
      </div>

      {successMessage && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{successMessage}</div>}
      {actionError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{actionError}</div>}

      {formOpen && canCreateAnnouncements && (
        <form onSubmit={handleCreate} className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-center gap-2">
            <div className="rounded-lg bg-sky-50 p-2 text-sky-700"><Send size={17} /></div>
            <div>
              <h2 className="font-bold text-slate-900">Create announcement</h2>
              <p className="text-xs text-slate-500">Only users with the selected role will receive this announcement.</p>
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Send to role</span>
              <select
                required
                value={form.targetRole}
                onChange={event => setForm(current => ({ ...current, targetRole: event.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
              >
                {Object.entries(ROLE_LABELS).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Title</span>
              <input
                required
                maxLength={120}
                value={form.title}
                onChange={event => setForm(current => ({ ...current, title: event.target.value }))}
                placeholder="Add a short title"
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
              />
            </label>
            <label className="block md:col-span-2">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Announcement</span>
              <textarea
                required
                maxLength={5000}
                rows={5}
                value={form.message}
                onChange={event => setForm(current => ({ ...current, message: event.target.value }))}
                placeholder="Write the announcement here..."
                className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2.5 text-sm leading-6 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
              />
              <span className="mt-1 block text-right text-[11px] text-slate-400">{form.message.length}/5000</span>
            </label>
          </div>
          <div className="mt-4 flex justify-end">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-800 disabled:cursor-wait disabled:opacity-60">
              <Send size={15} />{saving ? 'Publishing…' : 'Publish announcement'}
            </button>
          </div>
        </form>
      )}

      <section className="space-y-4" aria-label="Announcement list">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600">{isCEO ? 'All announcements' : 'Your announcements'}</h2>
          {unreadCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
              <Bell size={13} />{unreadCount} new
            </span>
          )}
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading announcements…</div>
        ) : loadError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">{loadError}</div>
        ) : announcements.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500"><Bell size={21} /></div>
            <p className="font-semibold text-slate-800">No announcements yet</p>
            <p className="mt-1 text-sm text-slate-500">New updates for your role will appear here.</p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {announcementPagination.pageItems.map(announcement => (
              <article key={announcement._id} className={`rounded-2xl border bg-white p-5 shadow-sm transition ${announcement.isRead ? 'border-slate-200' : 'border-sky-200 ring-1 ring-sky-100'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600"><Users size={12} />{ROLE_LABELS[announcement.targetRole] || announcement.targetRole}</span>
                      {!announcement.isRead && <span className="rounded-full bg-sky-600 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">New</span>}
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{announcement.title}</h3>
                  </div>
                  {announcement.isRead && <span title="Read" className="rounded-full bg-emerald-50 p-2 text-emerald-700"><Check size={15} /></span>}
                </div>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{announcement.message}</p>
                <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="space-y-1 text-xs text-slate-500">
                    <p>From {announcement.createdByName || 'Pangaea CEO'}</p>
                    <p className="inline-flex items-center gap-1"><Clock3 size={12} />{formatCreatedAt(announcement.createdAt)}</p>
                  </div>
                  {!announcement.isRead && (
                    <button type="button" disabled={readingId === announcement._id} onClick={() => markRead(announcement)} className="rounded-lg border border-sky-200 px-3 py-2 text-xs font-semibold text-sky-800 transition hover:bg-sky-50 disabled:opacity-60">
                      {readingId === announcement._id ? 'Saving…' : 'Mark as read'}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
        {!loading && !loadError && announcements.length > 0 && <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><PaginationControls {...announcementPagination} onPageChange={announcementPagination.setPage} loading={loading} /></div>}
      </section>
    </div>
  );
}
