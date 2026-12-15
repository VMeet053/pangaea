import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Clock, Calendar as CalendarIcon, CheckCircle, XCircle, LogIn, Zap, Coffee } from 'lucide-react';
import { format } from 'date-fns';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const SOURCE_LABELS = {
  login: { label: 'Auto (Login)', color: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  google_login: { label: 'Auto (Google)', color: 'bg-sky-100 text-sky-700 border-sky-200' },
  session_restore: { label: 'Auto (Session)', color: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  mfa_login: { label: 'Auto (MFA)', color: 'bg-purple-100 text-purple-700 border-purple-200' },
  manual: { label: 'Manual', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  logout: { label: 'Auto (Logout)', color: 'bg-rose-100 text-rose-700 border-rose-200' },
  scheduled_6pm: { label: 'Auto (6 PM)', color: 'bg-indigo-100 text-indigo-700 border-indigo-200' },
};

const formatDuration = (milliseconds) => {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
};

const BREAK_DURATION = 30 * 60 * 1000;
const formatCountdown = (milliseconds) => {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};

const sourceBadge = (source) => {
  const cfg = SOURCE_LABELS[source] || { label: source || 'Unknown', color: 'bg-slate-100 text-slate-600 border-slate-200' };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${cfg.color}`}>
      <Zap className="w-2.5 h-2.5" />
      {cfg.label}
    </span>
  );
};

export default function Attendance() {
  const [attendance, setAttendance] = useState(null);
  const [leaves, setLeaves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [attendanceError, setAttendanceError] = useState('');
  const [actionLoading, setActionLoading] = useState(null);
  const [elapsed, setElapsed] = useState('');
  const [now, setNow] = useState(Date.now());
  const breaks = attendance?.breaks || [];
  const openBreak = !attendance?.checkOutAt && breaks.find(pause => !pause.endAt);
  const breakDuration = (pause) => Math.min(BREAK_DURATION, Math.max(0,
    new Date(pause.endAt || attendance?.checkOutAt || now).getTime() - new Date(pause.startAt).getTime()));
  const activeBreak = openBreak && breakDuration(openBreak) < BREAK_DURATION ? openBreak : null;
  const latestBreak = breaks[breaks.length - 1];
  const remainingBreakTime = latestBreak ? BREAK_DURATION - breakDuration(latestBreak) : BREAK_DURATION;
  const breakComplete = latestBreak && remainingBreakTime === 0;
  const totalBreakTime = breaks.reduce((total, pause) => total + breakDuration(pause), 0);

  const [leaveForm, setLeaveForm] = useState({ startDate: '', endDate: '', reason: '' });
  const leavePagination = useClientPagination(leaves, 10);

  useEffect(() => {
    fetchHRData();
    const refresh = setInterval(fetchHRData, 30000);
    return () => clearInterval(refresh);
  }, []);

  useEffect(() => {
    setNow(Date.now());
    if (!openBreak) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [openBreak]);

  useEffect(() => {
    if (attendance?.checkInAt && !attendance?.checkOutAt) {
      const tick = () => {
        const diff = Math.max(0, Date.now() - new Date(attendance.checkInAt).getTime());
        const h = Math.floor(diff / 3600000);
        const m = Math.floor((diff % 3600000) / 60000);
        const s = Math.floor((diff % 60000) / 1000);
        setElapsed(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
      };
      tick();
      const id = setInterval(tick, 1000);
      return () => clearInterval(id);
    } else {
      setElapsed('');
    }
  }, [attendance]);

  const fetchHRData = async () => {
    await Promise.allSettled([
      axios.get('/api/hr/attendance/me').then(res => {
        setAttendance(res.data);
        setAttendanceError('');
      }).catch(() => setAttendanceError('Could not load your attendance. Please retry.')),
      axios.get('/api/hr/leave/me').then(res => setLeaves(res.data)).catch(err => console.error(err)),
    ]);
    setLoading(false);
  };

  const handleClockIn = async () => {
    setActionLoading('in');
    try {
      await axios.post('/api/hr/attendance/clock-in');
      await fetchHRData();
    } catch (e) {
      alert(e.response?.data?.detail || 'Clock-in failed');
    } finally {
      setActionLoading(null);
    }
  };

  const handleClockOut = async () => {
    setActionLoading('out');
    try {
      await axios.post('/api/hr/attendance/clock-out');
      await fetchHRData();
    } catch (e) {
      alert(e.response?.data?.detail || 'Clock-out failed');
    } finally {
      setActionLoading(null);
    }
  };

  const handleLeaveSubmit = async (e) => {
    e.preventDefault();
    setActionLoading('leave');
    try {
      await axios.post('/api/hr/leave', leaveForm);
      setLeaveForm({ startDate: '', endDate: '', reason: '' });
      await fetchHRData();
    } finally {
      setActionLoading(null);
    }
  };

  const handleBreak = async () => {
    const action = activeBreak ? 'break-stop' : 'break-start';
    setActionLoading(action);
    try {
      await axios.post(`/api/hr/attendance/${action}`);
      await fetchHRData();
    } catch (e) {
      alert(e.response?.data?.detail || 'Unable to update break');
    } finally {
      setActionLoading(null);
    }
  };

  const calculateTotalTime = (inAt, outAt) => {
    if (!inAt || !outAt) return '';
    const diff = new Date(outAt) - new Date(inAt);
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours}h ${mins}m`;
  };

  if (loading) {
    return <div className="space-y-6"><div className="animate-pulse bg-sky-50 h-48 rounded-xl" /></div>;
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-pangaea-deep">Attendance Portal</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm border border-sky-100 p-6">
          <h3 className="text-lg font-bold text-pangaea-deep mb-4 flex items-center">
            <Clock className="w-5 h-5 mr-2" /> Attendance Tracker
          </h3>
          <div className="bg-sky-50 rounded-lg p-6 text-center border border-sky-100">
            <p className="text-sm text-slate-500 mb-2">Today is {format(new Date(), 'EEEE, MMMM do')}</p>

            {attendanceError ? (
              <div role="alert" className="text-sm text-red-700">{attendanceError} <button type="button" className="underline" onClick={fetchHRData}>Retry</button></div>
            ) : !attendance || !attendance.checkInAt ? (
              <button
                onClick={handleClockIn}
                disabled={!!actionLoading}
                className="w-full py-3 bg-sky-800 text-white rounded-lg font-bold text-lg hover:bg-sky-900 shadow-md transition-transform hover:scale-[1.02] disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {actionLoading === 'in' ? (
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                ) : (
                  <LogIn className="w-5 h-5" />
                )}
                Clock In
              </button>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-center flex-wrap gap-x-3 gap-y-1 text-green-600 font-medium">
                  <CheckCircle className="w-5 h-5 mr-1" />
                  Clock started at {new Date(attendance.checkInAt).toLocaleTimeString()}
                  {attendance.autoSource && sourceBadge(attendance.autoSource)}
                </div>

                {!attendance.checkOutAt ? (
                  <>
                    {elapsed && (
                      <div className="bg-emerald-50 border border-emerald-100 rounded-lg py-2 px-3 inline-flex items-center gap-2 text-emerald-700">
                        <Clock className="w-4 h-4 animate-pulse" />
                        <span className="text-sm font-semibold">Working time</span>
                        <span className="font-mono font-bold tracking-wider text-lg" role="timer" aria-label="Working time">{elapsed}</span>
                        <span className="text-[11px] uppercase font-bold tracking-wider text-emerald-600 opacity-80">{activeBreak ? 'On Break' : 'Working'}</span>
                      </div>
                    )}
                    <div>
                      <button
                        onClick={handleClockOut}
                        disabled={!!actionLoading}
                        className="w-full py-3 bg-red-600 text-white rounded-lg font-bold text-lg hover:bg-red-700 shadow-md transition-transform hover:scale-[1.02] disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        {actionLoading === 'out' ? (
                          <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24" fill="none">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                          </svg>
                        ) : (
                          <XCircle className="w-5 h-5" />
                        )}
                        Clock Out
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-500 font-medium bg-slate-100 py-3 rounded-lg space-y-1">
                    <div className="flex items-center gap-3 flex-wrap justify-center">
                      <div className="flex items-center">
                        <XCircle className="w-5 h-5 mr-2 text-red-500" />
                        Clocked Out at {new Date(attendance.checkOutAt).toLocaleTimeString()}
                      </div>
                      {attendance.autoOutSource && sourceBadge(attendance.autoOutSource)}
                    </div>
                    <div className="text-sm font-bold text-slate-700 bg-white px-3 py-1 rounded-md shadow-sm border border-slate-200">
                      Total Time: {calculateTotalTime(attendance.checkInAt, attendance.checkOutAt)}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="mt-4 text-[11px] text-slate-400 text-center font-medium leading-relaxed">
            💡 <span className="font-bold text-slate-500">Smart Attendance:</span> Clock in happens automatically when you login; clock out happens automatically on logout or at 6:00 PM.
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-sky-100 p-6">
          <h3 className="text-lg font-bold text-pangaea-deep mb-4 flex items-center">
            <Coffee className="w-5 h-5 mr-2" /> Break Tracker
          </h3>
          <div className="bg-amber-50 rounded-lg p-6 text-center border border-amber-100 space-y-4">
            <p className="text-sm text-slate-600">
              {activeBreak ? 'On break — you are still clocked in' : breakComplete ? 'Break complete' : latestBreak ? 'Break stopped' : '30-minute break'}
            </p>
            <div role="timer" aria-label="Break time remaining" className="font-mono text-4xl font-bold tracking-wider text-amber-700">
              {formatCountdown(remainingBreakTime)}
            </div>
            {activeBreak && (
              <p className="text-sm text-amber-800">
                Started at {new Date(activeBreak.startAt).toLocaleTimeString()}
                <span className="block mt-1">Completes automatically at 00:00</span>
              </p>
            )}
            <p className="text-sm text-slate-600">Total break time today: {formatDuration(totalBreakTime)}</p>
            <button
              onClick={handleBreak}
              disabled={!!actionLoading || !attendance?.checkInAt || !!attendance?.checkOutAt}
              className={`w-full py-3 text-white rounded-lg font-bold text-lg disabled:opacity-60 disabled:cursor-not-allowed ${activeBreak ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'}`}
            >
              {actionLoading?.startsWith('break-') ? 'Saving...' : activeBreak ? 'Break Stop' : 'Break Start'}
            </button>
            <p className="text-xs text-slate-500">
              {!attendance?.checkInAt ? 'Clock in to start a break.' : attendance?.checkOutAt ? 'You have clocked out for today.' : 'Your attendance stays clocked in during breaks.'}
            </p>
          </div>
          {breaks.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-100 text-sm">
              {breaks.map((pause, index) => (
                <li key={pause.startAt} className="flex justify-between gap-3 py-2 text-slate-600">
                  <span>Break {index + 1}: {new Date(pause.startAt).toLocaleTimeString()} – {pause.endAt ? new Date(pause.endAt).toLocaleTimeString() : breakDuration(pause) >= BREAK_DURATION ? 'Complete' : 'In progress'}</span>
                  <span className="font-mono whitespace-nowrap">{formatDuration(breakDuration(pause))}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-sky-100 p-6 md:col-span-2">
          <h3 className="text-lg font-bold text-pangaea-deep mb-4 flex items-center">
            <CalendarIcon className="w-5 h-5 mr-2" /> Leave Request
          </h3>
          <form onSubmit={handleLeaveSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Start Date</label>
                <input
                  type="date"
                  required
                  value={leaveForm.startDate}
                  onChange={e => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                  className="mt-1 w-full rounded border-slate-300 py-1.5 px-2 border text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">End Date</label>
                <input
                  type="date"
                  required
                  value={leaveForm.endDate}
                  onChange={e => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                  className="mt-1 w-full rounded border-slate-300 py-1.5 px-2 border text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Reason</label>
              <textarea
                required
                value={leaveForm.reason}
                onChange={e => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                rows={3}
                className="mt-1 w-full rounded border-slate-300 py-1.5 px-2 border text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={actionLoading === 'leave'}
              className="w-full py-2 bg-sky-800 text-white rounded-lg text-sm font-medium hover:bg-sky-900 disabled:opacity-60"
            >
              {actionLoading === 'leave' ? 'Submitting...' : 'Submit Request'}
            </button>
          </form>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-sky-100 p-6">
        <h3 className="text-lg font-bold text-pangaea-deep mb-4">My Leave History</h3>
        {leaves.length === 0 ? (
          <p className="text-slate-500 text-sm">No leave requests found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-sky-100">
              <thead className="bg-sky-50">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium text-sky-900">Dates</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-sky-900">Reason</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-sky-900">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-50">
                {leavePagination.pageItems.map(l => (
                  <tr key={l._id}>
                    <td className="px-4 py-2 text-sm whitespace-nowrap">{l.startDate} to {l.endDate}</td>
                    <td className="px-4 py-2 text-sm text-slate-500">{l.reason}</td>
                    <td className="px-4 py-2 text-sm font-bold">
                      <span className={`px-2 py-0.5 rounded text-xs ${l.status === 'APPROVED' ? 'bg-green-100 text-green-800' : l.status === 'REJECTED' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'}`}>
                        {l.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
              <PaginationControls {...leavePagination} onPageChange={leavePagination.setPage} />
          </div>
        )}
      </div>
    </div>
  );
}
