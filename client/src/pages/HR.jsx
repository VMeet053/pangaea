import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import { Calendar, Check, CheckCircle, Clock, FileText, HeartHandshake, Search, X } from 'lucide-react';
import { format, differenceInMinutes, parseISO } from 'date-fns';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

function FullReportDialog({ attendanceRecords, leaveRequests, calculateTotalTime, onClose }) {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [employeeSearch, setEmployeeSearch] = useState('');
  const normalizedEmployeeSearch = employeeSearch.trim().toLowerCase();
  const isInRange = (start, end = start) => (!dateFrom || end >= dateFrom) && (!dateTo || start <= dateTo);
  const matchesEmployee = name => !normalizedEmployeeSearch || String(name || '').toLowerCase().includes(normalizedEmployeeSearch);
  const reportAttendance = attendanceRecords.filter(record => isInRange(record.workDate || '') && matchesEmployee(record.userName));
  const attendanceByUser = Array.from(reportAttendance.reduce((grouped, record) => {
    const userKey = record.userId || record.userName || 'unknown';
    if (!grouped.has(userKey)) grouped.set(userKey, { userKey, userName: record.userName || 'Unknown employee', records: [] });
    grouped.get(userKey).records.push(record);
    return grouped;
  }, new Map()).values()).sort((left, right) => left.userName.localeCompare(right.userName));
  attendanceByUser.forEach(employee => employee.records.sort((left, right) => String(right.workDate || '').localeCompare(String(left.workDate || ''))));
  const reportLeaves = leaveRequests.filter(leave => isInRange(leave.startDate || '', leave.endDate || leave.startDate || '') && matchesEmployee(leave.userName));
  const attendanceCounts = {
    total: reportAttendance.length,
    approved: reportAttendance.filter(record => record.approvalStatus === 'APPROVED').length,
    pending: reportAttendance.filter(record => record.approvalStatus === 'PENDING').length,
    rejected: reportAttendance.filter(record => record.approvalStatus === 'REJECTED').length,
  };
  const leaveCounts = {
    total: reportLeaves.length,
    approved: reportLeaves.filter(leave => leave.status === 'APPROVED').length,
    pending: reportLeaves.filter(leave => leave.status === 'PENDING').length,
    rejected: reportLeaves.filter(leave => leave.status === 'REJECTED').length,
  };
  const statusStyle = status => status === 'APPROVED' ? 'bg-emerald-50 text-emerald-700' : status === 'REJECTED' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700';

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 sm:p-6" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="hr-full-report-title" className="flex max-h-[92vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
        <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-800"><FileText size={20} aria-hidden="true" /></span><div><h2 id="hr-full-report-title" className="text-lg font-bold text-slate-900">Full attendance &amp; leave report</h2><p className="mt-1 text-sm text-slate-500">Attendance is separated by employee with each date listed; leave requests are below.</p></div></div>
        <button type="button" onClick={onClose} aria-label="Close full report" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} aria-hidden="true" /></button>
      </header>
      <div className="space-y-5 overflow-y-auto p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className="space-y-1 text-xs font-semibold text-slate-600"><span>From date</span><input type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-800" /></label>
          <label className="space-y-1 text-xs font-semibold text-slate-600"><span>To date</span><input type="date" value={dateTo} onChange={event => setDateTo(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-800" /></label>
          <label className="space-y-1 text-xs font-semibold text-slate-600"><span>Filter by employee name</span><span className="relative block"><Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type="search" value={employeeSearch} onChange={event => setEmployeeSearch(event.target.value)} placeholder="Search employee name..." className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm font-normal text-slate-800 placeholder:text-slate-400" /></span></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[['Attendance total', attendanceCounts.total, 'border-sky-200 bg-sky-50/60 text-sky-800'], ['Attendance approved', attendanceCounts.approved, 'border-emerald-200 bg-emerald-50/60 text-emerald-800'], ['Attendance pending', attendanceCounts.pending, 'border-amber-200 bg-amber-50/60 text-amber-800'], ['Attendance rejected', attendanceCounts.rejected, 'border-rose-200 bg-rose-50/60 text-rose-800'], ['Leave total', leaveCounts.total, 'border-sky-200 bg-sky-50/60 text-sky-800'], ['Leave approved', leaveCounts.approved, 'border-emerald-200 bg-emerald-50/60 text-emerald-800'], ['Leave pending', leaveCounts.pending, 'border-amber-200 bg-amber-50/60 text-amber-800'], ['Leave rejected', leaveCounts.rejected, 'border-rose-200 bg-rose-50/60 text-rose-800']].map(([label, value, style]) => <div key={label} className={`rounded-xl border p-4 ${style}`}><p className="text-xs font-semibold uppercase tracking-wide">{label}</p><p className="mt-1 text-2xl font-bold text-slate-900">{value}</p></div>)}
        </div>
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="font-semibold text-slate-900">Attendance by employee</h3><p className="mt-0.5 text-xs text-slate-500">{attendanceByUser.length} employees · {reportAttendance.length} attendance records matching the selected filters</p></div></div>
          {attendanceByUser.map(employee => {
            const approvedCount = employee.records.filter(record => record.approvalStatus === 'APPROVED').length;
            const pendingCount = employee.records.filter(record => record.approvalStatus === 'PENDING').length;
            const rejectedCount = employee.records.filter(record => record.approvalStatus === 'REJECTED').length;
            return <article key={employee.userKey} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold uppercase text-sky-800">{employee.userName.charAt(0)}</span><div><h4 className="font-semibold text-slate-900">{employee.userName}</h4><p className="text-xs text-slate-500">{employee.records.length} attendance record{employee.records.length === 1 ? '' : 's'}</p></div></div>
                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">{approvedCount} accepted</span><span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">{pendingCount} pending</span><span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700">{rejectedCount} rejected</span></div>
              </header>
              <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-white text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Work date</th><th className="px-4 py-3">Check-in</th><th className="px-4 py-3">Check-out</th><th className="px-4 py-3">Total hours</th><th className="px-4 py-3">Approval status</th></tr></thead><tbody className="divide-y divide-slate-100">{employee.records.map(record => <tr key={record._id}><td className="px-4 py-3 font-medium text-slate-800">{record.workDate || '—'}</td><td className="px-4 py-3">{record.checkInAt ? format(parseISO(record.checkInAt), 'hh:mm a') : '—'}</td><td className="px-4 py-3">{record.checkOutAt ? format(parseISO(record.checkOutAt), 'hh:mm a') : '—'}</td><td className="px-4 py-3 font-semibold">{calculateTotalTime(record.checkInAt, record.checkOutAt)}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle(record.approvalStatus)}`}>{record.approvalStatus || 'PENDING'}</span></td></tr>)}</tbody></table></div>
            </article>;
          })}
          {!attendanceByUser.length && <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">No attendance records match the selected filters.</p>}
        </section>
        <section className="overflow-hidden rounded-xl border border-slate-200">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3"><h3 className="font-semibold text-slate-900">Leave requests by date</h3><p className="mt-0.5 text-xs text-slate-500">{reportLeaves.length} requests matching the selected filters</p></div>
          <div className="max-h-80 overflow-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="sticky top-0 bg-white text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Leave dates</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{reportLeaves.map(leave => <tr key={leave._id}><td className="px-4 py-3 font-medium text-slate-800">{leave.userName || 'Unknown'}</td><td className="px-4 py-3">{leave.startDate || '—'} – {leave.endDate || leave.startDate || '—'}</td><td className="max-w-sm truncate px-4 py-3" title={leave.reason}>{leave.reason || '—'}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle(leave.status)}`}>{leave.status || 'PENDING'}</span></td></tr>)}{!reportLeaves.length && <tr><td colSpan="4" className="px-4 py-8 text-center text-slate-500">No leave requests match the selected filters.</td></tr>}</tbody></table></div>
        </section>
      </div>
    </section>
  </div>;
}

export default function HR() {
  const { user, resourceCache } = useAuth();
  const cacheKey = JSON.stringify(['hr', user?._id, user?.role, user?.branchId, user?.country]);
  const cached = resourceCache.get(cacheKey);
  
  const [activeTab, setActiveTab] = useState('attendance'); // 'attendance' or 'leave'
  const [attendanceRecords, setAttendanceRecords] = useState(cached?.attendance || []);
  const [leaveRequests, setLeaveRequests] = useState(cached?.leave || []);
  const [attendanceLoading, setAttendanceLoading] = useState(!cached?.attendance);
  const [leaveLoading, setLeaveLoading] = useState(!cached?.leave);
  const [attendanceLoaded, setAttendanceLoaded] = useState(!!cached?.attendance);
  const [leaveLoaded, setLeaveLoaded] = useState(!!cached?.leave);
  const [loadError, setLoadError] = useState('');
  const loading = activeTab === 'attendance' ? attendanceLoading : leaveLoading;
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  
  // Action Loading State per Item ID
  const [actioningId, setActioningId] = useState(null);

  useEffect(() => {
    fetchHRData();
  }, []);

  useEffect(() => {
    const previous = resourceCache.get(cacheKey) || {};
    resourceCache.set(cacheKey, {
      ...previous,
      ...(attendanceLoaded ? { attendance: attendanceRecords } : {}),
      ...(leaveLoaded ? { leave: leaveRequests } : {}),
    });
  }, [attendanceRecords, leaveRequests, attendanceLoaded, leaveLoaded, cacheKey, resourceCache]);

  const fetchHRData = async () => {
    setLoadError('');
    await Promise.allSettled([
      axios.get('/api/hr/attendance').then(res => { setAttendanceRecords(res.data); setAttendanceLoaded(true); })
        .catch(() => setLoadError('Could not refresh attendance records. Please retry.'))
        .finally(() => setAttendanceLoading(false)),
      axios.get('/api/hr/leave').then(res => { setLeaveRequests(res.data); setLeaveLoaded(true); })
        .catch(() => setLoadError('Could not refresh leave requests. Please retry.'))
        .finally(() => setLeaveLoading(false)),
    ]);
  };

  const handleUpdateLeaveStatus = async (leaveId, newStatus) => {
    setActioningId(leaveId);
    try {
      await axios.patch(`/api/hr/leave/${leaveId}/status`, { status: newStatus });
      setLeaveRequests(prev => 
        prev.map(l => l._id === leaveId ? { ...l, status: newStatus } : l)
      );
    } catch (err) {
      console.error('Failed to update leave status:', err);
      alert('Failed to update leave request status');
    } finally {
      setActioningId(null);
    }
  };

  const handleUpdateAttendanceStatus = async (recordId, newStatus) => {
    setActioningId(recordId);
    try {
      await axios.patch(`/api/hr/attendance/${recordId}/status`, { status: newStatus });
      setAttendanceRecords(prev => 
        prev.map(r => r._id === recordId ? { ...r, approvalStatus: newStatus } : r)
      );
    } catch (err) {
      console.error('Failed to update attendance status:', err);
      alert('Failed to update attendance status');
    } finally {
      setActioningId(null);
    }
  };

  const calculateTotalTime = (inAt, outAt) => {
    if (!inAt || !outAt) return '—';
    try {
      const diffMins = differenceInMinutes(parseISO(outAt), parseISO(inAt));
      const hours = Math.floor(diffMins / 60);
      const mins = diffMins % 60;
      return `${hours}h ${mins}m`;
    } catch (e) {
      return '—';
    }
  };

  // Metrics calculations
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const clockedInToday = attendanceRecords.filter(r => r.workDate === todayStr && r.checkInAt && !r.checkOutAt).length;
  const pendingLeavesCount = leaveRequests.filter(l => l.status === 'PENDING').length;
  const pendingAttendanceCount = attendanceRecords.filter(r => r.approvalStatus === 'PENDING').length;

  const query = searchTerm.trim().toLowerCase();
  const filteredAttendance = attendanceRecords.filter(record =>
    (!dateFrom || record.workDate >= dateFrom) && (!dateTo || record.workDate <= dateTo) &&
    (!query || record.userName?.toLowerCase().includes(query) || record.workDate?.includes(query))
  );

  const filteredLeaves = leaveRequests.filter(leave =>
    (!dateFrom || (leave.endDate || leave.startDate || '') >= dateFrom) &&
    (!dateTo || (leave.startDate || '') <= dateTo) &&
    (!query || leave.userName?.toLowerCase().includes(query) || leave.reason?.toLowerCase().includes(query))
  );
  const activeRows = activeTab === 'attendance' ? filteredAttendance : filteredLeaves;
  const pagination = useClientPagination(activeRows, 10, `${activeTab}:${searchTerm}:${dateFrom}:${dateTo}`);

  return (
    <div className="space-y-6">
      {loadError && <div role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{loadError} <button onClick={fetchHRData} className="underline">Retry</button></div>}
      {/* Breadcrumb */}
      <div className="text-sm text-slate-500">
        <span>🏠</span> / <span>HR</span> / <span className="font-semibold text-slate-800">HR PORTAL</span>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
        <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <HeartHandshake className="w-7 h-7 text-rose-600" />
          HR Management
        </h2>
        <p className="text-sm text-slate-500">Overview employee attendance, leaves, approvals and logs.</p>
        </div>
        <button type="button" onClick={() => setReportOpen(true)} disabled={attendanceLoading || leaveLoading} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-900 transition hover:bg-sky-100 disabled:cursor-wait disabled:opacity-50"><FileText size={16} aria-hidden="true" />Full Report</button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        {/* Card 1: Clocked In Today */}
        <div className="bg-gradient-to-br from-emerald-50 to-white border border-emerald-100 rounded-xl p-5 shadow-sm flex items-center gap-4 transition-all hover:shadow-md">
          <div className="bg-emerald-500 text-white p-3 rounded-lg">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Clocked In Today</span>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">{clockedInToday}</h3>
          </div>
        </div>

        {/* Card 2: Pending Attendance Approvals */}
        <div className="bg-gradient-to-br from-sky-50 to-white border border-sky-100 rounded-xl p-5 shadow-sm flex items-center gap-4 transition-all hover:shadow-md">
          <div className="bg-sky-500 text-white p-3 rounded-lg">
            <CheckCircle className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Pending Attendances</span>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">{pendingAttendanceCount}</h3>
          </div>
        </div>

        {/* Card 3: Pending Leaves */}
        <div className="bg-gradient-to-br from-amber-50 to-white border border-amber-100 rounded-xl p-5 shadow-sm flex items-center gap-4 transition-all hover:shadow-md">
          <div className="bg-amber-500 text-white p-3 rounded-lg">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Pending Leaves</span>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">{pendingLeavesCount}</h3>
          </div>
        </div>
      </div>

      {/* Controls & Tables */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-4 space-y-4">
        {/* Filter bar */}
        <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex bg-slate-100 p-1 rounded-lg">
            <button
              onClick={() => { setActiveTab('attendance'); setSearchTerm(''); }}
              className={`py-1.5 px-4 rounded-md text-sm font-semibold transition-all ${activeTab === 'attendance' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            >
              Attendance Logs
            </button>
            <button
              onClick={() => { setActiveTab('leave'); setSearchTerm(''); }}
              className={`py-1.5 px-4 rounded-md text-sm font-semibold transition-all ${activeTab === 'leave' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            >
              Leave Requests
            </button>
          </div>

          <div className="grid w-full gap-2 sm:grid-cols-2 xl:max-w-4xl xl:grid-cols-[minmax(150px,0.7fr)_minmax(150px,0.7fr)_minmax(240px,1.4fr)]">
            <label className="space-y-1 text-xs font-semibold text-slate-600"><span>From date</span><input type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-normal text-slate-800 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20" /></label>
            <label className="space-y-1 text-xs font-semibold text-slate-600"><span>To date</span><input type="date" value={dateTo} onChange={event => setDateTo(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-normal text-slate-800 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20" /></label>
            <label className="relative block self-end"><span className="sr-only">Search employee, date or reason</span><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden="true" /><input type="search" placeholder={activeTab === 'attendance' ? 'Search employee or date...' : 'Search employee or reason...'} value={searchTerm} onChange={event => setSearchTerm(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20" /></label>
          </div>
        </div>

        {/* Content list */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 space-y-3">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-sky-800"></div>
            <span className="text-sm font-semibold text-slate-500">Loading HR records...</span>
          </div>
        ) : activeTab === 'attendance' ? (
          /* Attendance Section */
          filteredAttendance.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <Clock className="w-10 h-10 mx-auto mb-2 text-slate-300" />
              <p className="text-sm font-semibold">No attendance records found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-sm">
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Employee Name</th>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Work Date</th>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Check-In</th>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Check-Out</th>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Total Hours</th>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Approval Status</th>
                    <th className="px-6 py-3 text-center font-bold tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-600 bg-white">
                  {pagination.pageItems.map((rec) => (
                    <tr key={rec._id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4 font-semibold text-slate-800 flex items-center gap-2">
                        <div className="w-7 h-7 bg-sky-100 text-sky-800 rounded-full flex items-center justify-center text-xs font-bold uppercase">
                          {rec.userName?.charAt(0)}
                        </div>
                        {rec.userName}
                      </td>
                      <td className="px-6 py-4 font-medium">{rec.workDate}</td>
                      <td className="px-6 py-4">
                        {rec.checkInAt ? format(parseISO(rec.checkInAt), 'hh:mm a') : '—'}
                      </td>
                      <td className="px-6 py-4">
                        {rec.checkOutAt ? format(parseISO(rec.checkOutAt), 'hh:mm a') : '—'}
                      </td>
                      <td className="px-6 py-4 font-bold text-slate-700">
                        {calculateTotalTime(rec.checkInAt, rec.checkOutAt)}
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          rec.approvalStatus === 'APPROVED' ? 'bg-emerald-50 text-emerald-700 border-emerald-100' :
                          rec.approvalStatus === 'REJECTED' ? 'bg-rose-50 text-rose-700 border-rose-100' :
                          'bg-amber-50 text-amber-700 border-amber-100 animate-pulse'
                        }`}>
                          {rec.approvalStatus}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center">
                        {rec.approvalStatus === 'PENDING' ? (
                          <div className="flex items-center justify-center gap-2">
                            <button type="button" disabled={actioningId !== null} onClick={() => handleUpdateAttendanceStatus(rec._id, 'APPROVED')} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-wait disabled:opacity-50"><Check size={14} aria-hidden="true" />Accept</button>
                            <button type="button" disabled={actioningId !== null} onClick={() => handleUpdateAttendanceStatus(rec._id, 'REJECTED')} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 transition hover:bg-rose-100 disabled:cursor-wait disabled:opacity-50"><X size={14} aria-hidden="true" />Reject</button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 font-semibold">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          /* Leave Section */
          filteredLeaves.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <Calendar className="w-10 h-10 mx-auto mb-2 text-slate-300" />
              <p className="text-sm font-semibold">No leave requests found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-sm">
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Employee Name</th>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Dates Requested</th>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Reason</th>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Requested On</th>
                    <th className="px-6 py-3 text-left font-bold tracking-wider">Status</th>
                    <th className="px-6 py-3 text-center font-bold tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-600 bg-white">
                  {pagination.pageItems.map((leave) => (
                    <tr key={leave._id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4 font-semibold text-slate-800 flex items-center gap-2">
                        <div className="w-7 h-7 bg-rose-100 text-rose-800 rounded-full flex items-center justify-center text-xs font-bold uppercase">
                          {leave.userName?.charAt(0)}
                        </div>
                        {leave.userName}
                      </td>
                      <td className="px-6 py-4 font-medium text-slate-700">
                        {leave.startDate} <span className="text-slate-400">to</span> {leave.endDate}
                      </td>
                      <td className="px-6 py-4 text-xs max-w-xs truncate" title={leave.reason}>
                        {leave.reason}
                      </td>
                      <td className="px-6 py-4 text-xs">
                        {leave.createdAt ? format(parseISO(leave.createdAt), 'PPp') : '—'}
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          leave.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-700 border-emerald-100' :
                          leave.status === 'REJECTED' ? 'bg-rose-50 text-rose-700 border-rose-100' :
                          'bg-amber-50 text-amber-700 border-amber-100 animate-pulse'
                        }`}>
                          {leave.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center">
                        {leave.status === 'PENDING' ? (
                          <div className="flex items-center justify-center gap-2">
                            <button type="button" disabled={actioningId !== null} onClick={() => handleUpdateLeaveStatus(leave._id, 'APPROVED')} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-wait disabled:opacity-50"><Check size={14} aria-hidden="true" />Accept</button>
                            <button type="button" disabled={actioningId !== null} onClick={() => handleUpdateLeaveStatus(leave._id, 'REJECTED')} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 transition hover:bg-rose-100 disabled:cursor-wait disabled:opacity-50"><X size={14} aria-hidden="true" />Reject</button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 font-semibold">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
        <PaginationControls {...pagination} onPageChange={pagination.setPage} loading={loading} />
      </div>
      {reportOpen && <FullReportDialog attendanceRecords={attendanceRecords} leaveRequests={leaveRequests} calculateTotalTime={calculateTotalTime} onClose={() => setReportOpen(false)} />}
    </div>
  );
}
