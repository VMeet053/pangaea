import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import { 
  Users, CheckCircle, XCircle, Calendar, Clock, 
  Search, HeartHandshake, Check, X, FileText
} from 'lucide-react';
import { format, differenceInMinutes, parseISO } from 'date-fns';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

export default function HR() {
  const { user, resourceCache, activeBranchId, financialYear } = useAuth();
  const cacheKey = JSON.stringify(['hr', user?._id, user?.role, activeBranchId, financialYear]);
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
  const [fullReportOpen, setFullReportOpen] = useState(false);
  const [reportTab, setReportTab] = useState('attendance');
  const [reportUser, setReportUser] = useState('');
  const [reportFromDate, setReportFromDate] = useState('');
  const [reportToDate, setReportToDate] = useState('');
  
  // Action Loading State per Item ID
  const [actioningId, setActioningId] = useState(null);

  useEffect(() => {
    fetchHRData();
    const refresh = setInterval(fetchHRData, 30000);
    return () => clearInterval(refresh);
  }, [cacheKey]);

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

  const formatWorkDate = workDate => {
    if (!workDate) return 'Date not recorded';
    try {
      return format(parseISO(`${workDate}T12:00:00`), 'EEEE, MMMM d, yyyy');
    } catch (e) {
      return workDate;
    }
  };

  // Metrics calculations
  const dateParts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map(part => [part.type, part.value]));
  const todayStr = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
  const clockedInToday = attendanceRecords.filter(r => r.workDate === todayStr && r.checkInAt).length;
  const pendingLeavesCount = leaveRequests.filter(l => l.status === 'PENDING').length;
  const pendingAttendanceCount = attendanceRecords.filter(r => r.approvalStatus === 'PENDING').length;

  const filteredAttendance = attendanceRecords.filter(r => 
    r.userName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    r.workDate?.includes(searchTerm)
  ).sort((a, b) => (b.workDate || '').localeCompare(a.workDate || '') || (a.userName || '').localeCompare(b.userName || ''));

  const filteredLeaves = leaveRequests.filter(l => 
    l.userName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.reason?.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const attendancePagination = useClientPagination(filteredAttendance, 10, `attendance:${searchTerm}`);
  const leavePagination = useClientPagination(filteredLeaves, 10, `leave:${searchTerm}`);

  const getEmployeeKey = record => record.userId || `name:${record.userName || 'Unknown employee'}`;
  const reportEmployees = Array.from(new Map(
    [...attendanceRecords, ...leaveRequests].map(record => [getEmployeeKey(record), {
      key: getEmployeeKey(record),
      name: record.userName || 'Unknown employee',
      userId: record.userId,
    }]),
  ).values()).sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  const reportEmployeeNameCounts = reportEmployees.reduce((counts, employee) => {
    counts[employee.name] = (counts[employee.name] || 0) + 1;
    return counts;
  }, {});
  const formatReportEmployee = employee => reportEmployeeNameCounts[employee.name || 'Unknown employee'] > 1 && employee.userId
    ? `${employee.name || 'Unknown employee'} · ${employee.userId.slice(-6)}`
    : employee.name || 'Unknown employee';
  const reportAttendance = attendanceRecords
    .filter(record => (!reportUser || getEmployeeKey(record) === reportUser)
      && (!reportFromDate || (record.workDate || '') >= reportFromDate)
      && (!reportToDate || (record.workDate || '') <= reportToDate))
    .sort((a, b) => (a.userName || '').localeCompare(b.userName || '') || getEmployeeKey(a).localeCompare(getEmployeeKey(b)) || (b.workDate || '').localeCompare(a.workDate || ''));
  const reportLeaves = leaveRequests
    .filter(record => (!reportUser || getEmployeeKey(record) === reportUser)
      && (!reportFromDate || (record.endDate || record.startDate || '') >= reportFromDate)
      && (!reportToDate || (record.startDate || '') <= reportToDate))
    .sort((a, b) => (a.userName || '').localeCompare(b.userName || '') || getEmployeeKey(a).localeCompare(getEmployeeKey(b)) || (b.startDate || '').localeCompare(a.startDate || ''));
  const reportFilterKey = `${reportUser}:${reportFromDate}:${reportToDate}`;
  const reportAttendancePagination = useClientPagination(reportAttendance, 10, `report-attendance:${reportFilterKey}`);
  const reportLeavePagination = useClientPagination(reportLeaves, 10, `report-leave:${reportFilterKey}`);
  const attendancePageDates = attendancePagination.pageItems.reduce((dates, record) => {
    dates[record.workDate] = (dates[record.workDate] || 0) + 1;
    return dates;
  }, {});

  const approvalStats = (records, key) => ({
    total: records.length,
    approved: records.filter(record => record[key] === 'APPROVED').length,
    pending: records.filter(record => record[key] === 'PENDING').length,
    rejected: records.filter(record => record[key] === 'REJECTED').length,
  });
  const attendanceReportStats = approvalStats(reportAttendance, 'approvalStatus');
  const leaveReportStats = approvalStats(reportLeaves, 'status');
  const reportPageUsers = reportAttendancePagination.pageItems.reduce((users, record) => {
    const employeeKey = getEmployeeKey(record);
    users[employeeKey] = (users[employeeKey] || 0) + 1;
    return users;
  }, {});

  return (
    <div className="space-y-6">
      {loadError && <div role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{loadError} <button onClick={fetchHRData} className="underline">Retry</button></div>}
      {/* Breadcrumb */}
      <div className="text-sm text-slate-500">
        <span>🏠</span> / <span>HR</span> / <span className="font-semibold text-slate-800">HR PORTAL</span>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <HeartHandshake className="w-7 h-7 text-rose-600" />
            HR Management
          </h2>
          <p className="text-sm text-slate-500">Overview employee attendance, leaves, approvals and logs.</p>
        </div>
        <button type="button" onClick={() => setFullReportOpen(true)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-800 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-2">
          <FileText className="h-4 w-4" /> Full Report
        </button>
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
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 pb-4">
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

          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder={activeTab === 'attendance' ? 'Search employee, date...' : 'Search employee, reason...'}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 pr-4 py-2 w-full border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-slate-50"
            />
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
            <>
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
                  {attendancePagination.pageItems.map((rec, index) => (
                    <React.Fragment key={rec._id}>
                    {(index === 0 || attendancePagination.pageItems[index - 1]?.workDate !== rec.workDate) && (
                      <tr className="bg-sky-50/80 text-sky-900">
                        <td colSpan={7} className="px-6 py-2.5 text-xs font-bold uppercase tracking-wide">
                          {formatWorkDate(rec.workDate)} | {attendancePageDates[rec.workDate]} {attendancePageDates[rec.workDate] === 1 ? 'record' : 'records'} on this page
                        </td>
                      </tr>
                    )}
                    <tr className="hover:bg-slate-50/50 transition-colors">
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
                            <button
                              disabled={actioningId !== null}
                              onClick={() => handleUpdateAttendanceStatus(rec._id, 'APPROVED')}
                              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-wait disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" /> {actioningId === rec._id ? 'Saving...' : 'Accept'}
                            </button>
                            <button
                              disabled={actioningId !== null}
                              onClick={() => handleUpdateAttendanceStatus(rec._id, 'REJECTED')}
                              className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-wait disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 font-semibold">—</span>
                        )}
                      </td>
                    </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationControls {...attendancePagination} onPageChange={attendancePagination.setPage} loading={loading} />
            </>
          )
        ) : (
          /* Leave Section */
          filteredLeaves.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <Calendar className="w-10 h-10 mx-auto mb-2 text-slate-300" />
              <p className="text-sm font-semibold">No leave requests found</p>
            </div>
          ) : (
            <>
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
                  {leavePagination.pageItems.map((leave) => (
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
                            <button
                              disabled={actioningId !== null}
                              onClick={() => handleUpdateLeaveStatus(leave._id, 'APPROVED')}
                              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-wait disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" /> {actioningId === leave._id ? 'Saving...' : 'Accept'}
                            </button>
                            <button
                              disabled={actioningId !== null}
                              onClick={() => handleUpdateLeaveStatus(leave._id, 'REJECTED')}
                              className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-wait disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" /> Reject
                            </button>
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
            <PaginationControls {...leavePagination} onPageChange={leavePagination.setPage} loading={loading} />
            </>
          )
        )}
      </div>

      {fullReportOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 sm:p-5" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setFullReportOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="hr-full-report-title" className="flex max-h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
              <div className="flex items-start gap-3">
                <div className="rounded-xl bg-sky-100 p-2.5 text-sky-800"><FileText className="h-5 w-5" /></div>
                <div>
                  <h2 id="hr-full-report-title" className="text-lg font-bold text-slate-900 sm:text-xl">Full attendance &amp; leave report</h2>
                  <p className="mt-1 text-sm text-slate-500">Review records by employee and date. Use filters to narrow the report.</p>
                </div>
              </div>
              <button type="button" onClick={() => setFullReportOpen(false)} aria-label="Close full report" className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"><X className="h-5 w-5" /></button>
            </header>

            <div className="space-y-5 overflow-y-auto p-4 sm:p-6">
              {(attendanceLoading || leaveLoading) && <div role="status" className="rounded-lg border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-800">Loading the latest attendance and leave records...</div>}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Attendance total', value: attendanceReportStats.total, tone: 'border-sky-200 bg-sky-50 text-sky-800' },
                  { label: 'Attendance accepted', value: attendanceReportStats.approved, tone: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
                  { label: 'Attendance pending', value: attendanceReportStats.pending, tone: 'border-amber-200 bg-amber-50 text-amber-800' },
                  { label: 'Attendance rejected', value: attendanceReportStats.rejected, tone: 'border-rose-200 bg-rose-50 text-rose-800' },
                  { label: 'Leave total', value: leaveReportStats.total, tone: 'border-sky-200 bg-sky-50 text-sky-800' },
                  { label: 'Leave accepted', value: leaveReportStats.approved, tone: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
                  { label: 'Leave pending', value: leaveReportStats.pending, tone: 'border-amber-200 bg-amber-50 text-amber-800' },
                  { label: 'Leave rejected', value: leaveReportStats.rejected, tone: 'border-rose-200 bg-rose-50 text-rose-800' },
                ].map(stat => (
                  <div key={stat.label} className={`rounded-xl border p-3 sm:p-4 ${stat.tone}`}>
                    <p className="text-[10px] font-bold uppercase tracking-wide sm:text-xs">{stat.label}</p>
                    <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">{stat.value}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
                <label className="text-xs font-semibold text-slate-600">
                  Employee
                  <select value={reportUser} onChange={event => setReportUser(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20">
                    <option value="">All employees</option>
                    {reportEmployees.map(employee => <option key={employee.key} value={employee.key}>{formatReportEmployee(employee)}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  From date
                  <input type="date" value={reportFromDate} max={reportToDate || undefined} onChange={event => setReportFromDate(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  To date
                  <input type="date" value={reportToDate} min={reportFromDate || undefined} onChange={event => setReportToDate(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20" />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div className="inline-flex rounded-lg bg-slate-100 p-1">
                  <button type="button" onClick={() => setReportTab('attendance')} className={`rounded-md px-4 py-2 text-sm font-semibold transition ${reportTab === 'attendance' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>Attendance <span className="ml-1 text-xs text-slate-400">{reportAttendance.length}</span></button>
                  <button type="button" onClick={() => setReportTab('leave')} className={`rounded-md px-4 py-2 text-sm font-semibold transition ${reportTab === 'leave' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>Leave requests <span className="ml-1 text-xs text-slate-400">{reportLeaves.length}</span></button>
                </div>
                <span className="text-xs text-slate-500">{reportUser || 'All employees'}{reportFromDate || reportToDate ? ` | ${reportFromDate || 'Any date'} to ${reportToDate || 'Any date'}` : ''}</span>
              </div>

              {reportTab === 'attendance' ? (
                reportAttendance.length ? (
                  <>
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="min-w-[760px] w-full divide-y divide-slate-100 text-sm">
                        <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-600"><tr><th className="px-4 py-3 text-left">Employee</th><th className="px-4 py-3 text-left">Work date</th><th className="px-4 py-3 text-left">Check-in</th><th className="px-4 py-3 text-left">Check-out</th><th className="px-4 py-3 text-left">Total hours</th><th className="px-4 py-3 text-left">Approval</th></tr></thead>
                        <tbody className="divide-y divide-slate-100 text-slate-700">
                          {reportAttendancePagination.pageItems.map((record, index) => (
                            <React.Fragment key={record._id}>
                              {(index === 0 || getEmployeeKey(reportAttendancePagination.pageItems[index - 1]) !== getEmployeeKey(record)) && <tr className="bg-sky-50/80"><td colSpan={6} className="px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-sky-900">{formatReportEmployee(record)} | {reportPageUsers[getEmployeeKey(record)]} attendance {reportPageUsers[getEmployeeKey(record)] === 1 ? 'record' : 'records'} on this page</td></tr>}
                              <tr className="hover:bg-slate-50"><td className="px-4 py-3 font-semibold">{formatReportEmployee(record)}</td><td className="px-4 py-3">{record.workDate || '-'}</td><td className="px-4 py-3">{record.checkInAt ? format(parseISO(record.checkInAt), 'hh:mm a') : '-'}</td><td className="px-4 py-3">{record.checkOutAt ? format(parseISO(record.checkOutAt), 'hh:mm a') : '-'}</td><td className="px-4 py-3 font-semibold">{calculateTotalTime(record.checkInAt, record.checkOutAt)}</td><td className="px-4 py-3"><span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${record.approvalStatus === 'APPROVED' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : record.approvalStatus === 'REJECTED' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>{record.approvalStatus || 'PENDING'}</span></td></tr>
                            </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                      <PaginationControls {...reportAttendancePagination} onPageChange={reportAttendancePagination.setPage} loading={attendanceLoading} />
                    </div>
                  </>
                ) : <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500">No attendance records match these filters.</div>
              ) : (
                reportLeaves.length ? (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-[720px] w-full divide-y divide-slate-100 text-sm">
                      <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-600"><tr><th className="px-4 py-3 text-left">Employee</th><th className="px-4 py-3 text-left">Leave dates</th><th className="px-4 py-3 text-left">Reason</th><th className="px-4 py-3 text-left">Requested on</th><th className="px-4 py-3 text-left">Status</th></tr></thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {reportLeavePagination.pageItems.map(leave => <tr key={leave._id} className="hover:bg-slate-50"><td className="px-4 py-3 font-semibold">{leave.userName || 'Unknown employee'}</td><td className="px-4 py-3 font-medium">{leave.startDate || '—'} <span className="text-slate-400">to</span> {leave.endDate || '—'}</td><td className="max-w-xs truncate px-4 py-3" title={leave.reason}>{leave.reason || '—'}</td><td className="px-4 py-3 text-xs">{leave.createdAt ? format(parseISO(leave.createdAt), 'PPp') : '—'}</td><td className="px-4 py-3"><span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${leave.status === 'APPROVED' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : leave.status === 'REJECTED' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>{leave.status || 'PENDING'}</span></td></tr>)}
                      </tbody>
                    </table>
                    <PaginationControls {...reportLeavePagination} onPageChange={reportLeavePagination.setPage} loading={leaveLoading} />
                  </div>
                ) : <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500">No leave requests match these filters.</div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
