import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import {
  CheckCircle, CheckCircle2, XCircle, Circle, Users, Plane, Clock,
  ArrowUpRight, ArrowRight, Activity
} from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Cell, Label, LabelList, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import './Dashboard.css';

const LEAD_STAGE_COLORS = ['#0ea5e9', '#6366f1', '#f59e0b', '#10b981', '#ef4444'];
const DATE_PERIOD_OPTIONS = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'six_months', label: 'Last 6 months' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All' },
];
const PAYMENT_STATUS_COLORS = {
  Paid: '#10b981',
  'Partially paid': '#f59e0b',
  Pending: '#0ea5e9',
};

const formatCurrency = (currency, amount) => `${currency} ${Number(amount || 0).toLocaleString(currency === 'INR' ? 'en-IN' : 'en-AU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const PaymentCenterLabel = ({ viewBox, count }) => {
  if (!viewBox?.cx || !viewBox?.cy) return null;
  return (
    <g>
      <text x={viewBox.cx} y={viewBox.cy - 4} textAnchor="middle" dominantBaseline="middle" fill="#0f172a" fontSize="24" fontWeight="800">{count}</text>
      <text x={viewBox.cx} y={viewBox.cy + 18} textAnchor="middle" dominantBaseline="middle" fill="#64748b" fontSize="11">Invoices</text>
    </g>
  );
};

export default function Dashboard() {
  const { user } = useAuth();
  const isMasterAdmin = user?.systemRole === 'MASTER_ADMIN' || user?.role === 'MASTER_ADMIN';
  const roleLabel = isMasterAdmin ? 'Master Admin' : user?.role;
  const navigate = useNavigate();
  const [tasks, setTasks] = useState([]);
  const [recentLeads, setRecentLeads] = useState([]);
  const [leadPeriod, setLeadPeriod] = useState('all');
  const [paymentPeriod, setPaymentPeriod] = useState('all');
  const [chartData, setChartData] = useState(null);
  const [chartDataLoading, setChartDataLoading] = useState(false);
  const [chartDataError, setChartDataError] = useState('');
  const [metrics, setMetrics] = useState({
    newEnquiries: 0,
    activeCases: 0,
    onHold: 0,
    approvedCases: 0,
    rejectedCases: 0,
    totalLeads: 0,
    paymentCurrencies: [],
  });

  const leadCounts = chartData?.leadCounts || {
    NEW: metrics.newEnquiries,
    CONTACTED: metrics.activeCases,
    ON_HOLD: metrics.onHold,
    QUALIFIED: metrics.approvedCases,
    LOST: metrics.rejectedCases,
  };
  const leadChartData = [
    { stage: 'New', count: leadCounts.NEW || 0 },
    { stage: 'Active', count: leadCounts.CONTACTED || 0 },
    { stage: 'On Hold', count: leadCounts.ON_HOLD || 0 },
    { stage: 'Approved', count: leadCounts.QUALIFIED || 0 },
    { stage: 'Rejected', count: leadCounts.LOST || 0 },
  ];
  const paymentCurrencies = chartData?.paymentCurrencies ?? metrics.paymentCurrencies ?? [];
  const paymentChartData = [
    { name: 'Paid', count: paymentCurrencies.reduce((sum, item) => sum + Number(item.paidInvoices || 0), 0) },
    { name: 'Partially paid', count: paymentCurrencies.reduce((sum, item) => sum + Number(item.partialInvoices || 0), 0) },
    { name: 'Pending', count: paymentCurrencies.reduce((sum, item) => sum + Number(item.pendingInvoices || 0), 0) },
  ].filter(item => item.count > 0);
  const totalPaymentInvoiceCount = paymentChartData.reduce((sum, item) => sum + item.count, 0);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const [tasksRes, metricsRes, recentLeadsRes] = await Promise.all([
          axios.get('/api/tasks/me').catch(() => ({ data: [] })),
          axios.get('/api/dashboard/metrics'),
          axios.get('/api/dashboard/recent-leads')
        ]);
        setTasks(tasksRes.data);
        setMetrics(metricsRes.data);
        setRecentLeads(recentLeadsRes.data);
      } catch (err) {
        console.error(err);
      }
    };
    fetchDashboardData();
  }, []);

  useEffect(() => {
    if (leadPeriod === 'all' && paymentPeriod === 'all') {
      setChartData(null);
      setChartDataError('');
      setChartDataLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setChartData(null);
    setChartDataError('');
    setChartDataLoading(true);
    axios.get('/api/dashboard/charts', {
      params: {
        lead_period: leadPeriod,
        payment_period: paymentPeriod,
        timezone_name: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      },
      signal: controller.signal,
    }).then(response => {
      setChartData(response.data);
    }).catch(error => {
      if (!controller.signal.aborted) {
        console.error(error);
        setChartDataError('Could not load chart data for the selected period. Choose a different period to retry.');
      }
    }).finally(() => {
      if (!controller.signal.aborted) setChartDataLoading(false);
    });

    return () => controller.abort();
  }, [leadPeriod, paymentPeriod]);

  const toggleTask = async (id) => {
    try {
      await axios.patch(`/api/tasks/${id}/toggle`);
      setTasks(tasks.map(t => t._id === id ? { ...t, completedAt: t.completedAt ? null : new Date() } : t));
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="dashboard-container">
      {/* Redesigned Welcomer Card */}
      <div className="dashboard-welcome-card">
        {/* Decorative background glow circles */}
        <div className="dashboard-welcome-bg-glow-1"></div>
        <div className="dashboard-welcome-bg-glow-2"></div>

        <div className="dashboard-welcome-content">
          <div className="dashboard-welcome-text-section">
            <div className="dashboard-welcome-session-badge">
              <span className="dashboard-welcome-session-dot"></span>
              Workspace Session Active
            </div>
            <h2 className="dashboard-welcome-title">Welcome back, {user?.name}</h2>
            <p className="dashboard-welcome-subtitle">
              Manage leads, track visa applications, and monitor team performance metrics on your dashboard.
            </p>
          </div>

          <div className="dashboard-welcome-stats-section">
            <div className="dashboard-welcome-stat-pill">
              <span className="dashboard-welcome-stat-pill-label">Role</span>
              <span className="dashboard-welcome-stat-pill-val">{roleLabel}</span>
            </div>
            <div className="dashboard-welcome-stat-pill">
              <span className="dashboard-welcome-stat-pill-label">Access Level</span>
              <span className="dashboard-welcome-stat-pill-val">
                {user?.role === 'CEO' || isMasterAdmin ? 'Global Access' : `Scope: ${user?.country || 'Local'}`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 5-Column Stat Cards Grid */}
      <div className="dashboard-stats-grid">

        {/* Card 1: New Enquiries */}
        <div
          onClick={() => navigate('/leads?status=NEW')}
          className="dashboard-stat-card new-enquiries"
        >
          <div className="dashboard-stat-card-content">
            <div>
              <h3 className="dashboard-stat-card-title">New Enquiries</h3>
              <p className="dashboard-stat-card-val">{metrics.newEnquiries}</p>
            </div>
            <div className="dashboard-stat-card-icon-container">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="dashboard-stat-card-link">
            View New Leads <ArrowUpRight className="dashboard-stat-card-arrow" />
          </div>
        </div>

        {/* Card 2: Active Cases */}
        <div
          onClick={() => navigate('/leads?status=CONTACTED')}
          className="dashboard-stat-card active-cases"
        >
          <div className="dashboard-stat-card-content">
            <div>
              <h3 className="dashboard-stat-card-title">Active Cases</h3>
              <p className="dashboard-stat-card-val">{metrics.activeCases}</p>
            </div>
            <div className="dashboard-stat-card-icon-container">
              <Plane className="w-5 h-5" />
            </div>
          </div>
          <div className="dashboard-stat-card-link">
            View Assigned Leads <ArrowUpRight className="dashboard-stat-card-arrow" />
          </div>
        </div>

        {/* Card 3: On Hold */}
        <div
          onClick={() => navigate('/leads?status=ON_HOLD')}
          className="dashboard-stat-card on-hold"
        >
          <div className="dashboard-stat-card-content">
            <div>
              <h3 className="dashboard-stat-card-title">On Hold</h3>
              <p className="dashboard-stat-card-val">{metrics.onHold}</p>
            </div>
            <div className="dashboard-stat-card-icon-container">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="dashboard-stat-card-link">
            View On-Hold Leads <ArrowUpRight className="dashboard-stat-card-arrow" />
          </div>
        </div>

        {/* Card 4: Approved */}
        <div
          onClick={() => navigate('/leads?status=QUALIFIED')}
          className="dashboard-stat-card approved"
        >
          <div className="dashboard-stat-card-content">
            <div>
              <h3 className="dashboard-stat-card-title">Approved</h3>
              <p className="dashboard-stat-card-val">{metrics.approvedCases}</p>
            </div>
            <div className="dashboard-stat-card-icon-container">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="dashboard-stat-card-link">
            View Qualified Leads <ArrowUpRight className="dashboard-stat-card-arrow" />
          </div>
        </div>

        {/* Card 5: Rejected */}
        <div
          onClick={() => navigate('/leads?status=LOST')}
          className="dashboard-stat-card rejected"
        >
          <div className="dashboard-stat-card-content">
            <div>
              <h3 className="dashboard-stat-card-title">Rejected</h3>
              <p className="dashboard-stat-card-val">{metrics.rejectedCases}</p>
            </div>
            <div className="dashboard-stat-card-icon-container">
              <XCircle className="w-5 h-5" />
            </div>
          </div>
          <div className="dashboard-stat-card-link">
            View Lost Leads <ArrowUpRight className="dashboard-stat-card-arrow" />
          </div>
        </div>

      </div>

      <section className="dashboard-analytics-grid" aria-label="Lead and payment charts">
        <article className="dashboard-chart-card">
          <div className="dashboard-chart-header">
            <div>
              <h2>Leads by Status</h2>
              <p>Leads created in your accessible scope.</p>
            </div>
            <label className="dashboard-chart-period">
              <span>Period</span>
              <select aria-label="Lead chart period" value={leadPeriod} onChange={event => setLeadPeriod(event.target.value)}>
                {DATE_PERIOD_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              {chartDataLoading && <span aria-live="polite" className="dashboard-chart-loading">Updating chart…</span>}
            </label>
          </div>
          {chartDataLoading || chartDataError ? (
            <div className="dashboard-chart-empty" role={chartDataError ? 'alert' : undefined}>{chartDataError || 'Updating chart…'}</div>
          ) : (
            <div className="dashboard-chart-plot">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={leadChartData} margin={{ top: 24, right: 12, left: -12, bottom: 4 }}>
                  <CartesianGrid stroke="#e8eef5" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="stage" tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} domain={[0, 'dataMax + 1']} width={38} tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: '#f1f5f9', fillOpacity: 0.55 }} formatter={value => [value, 'Leads']} />
                  <Bar dataKey="count" name="Leads" radius={[6, 6, 0, 0]} maxBarSize={54}>
                    {leadChartData.map((entry, index) => <Cell key={entry.stage} fill={LEAD_STAGE_COLORS[index]} />)}
                    <LabelList dataKey="count" position="top" offset={7} fill="#334155" fontSize={12} fontWeight={700} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        <article className="dashboard-chart-card">
          <div className="dashboard-chart-header">
            <div>
              <h2>Payments by Status</h2>
              <p>Invoices created during the selected period.</p>
            </div>
            <label className="dashboard-chart-period">
              <span>Period</span>
              <select aria-label="Payment chart period" value={paymentPeriod} onChange={event => setPaymentPeriod(event.target.value)}>
                {DATE_PERIOD_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              {chartDataLoading && <span aria-live="polite" className="dashboard-chart-loading">Updating chart…</span>}
            </label>
          </div>
          {chartDataLoading || chartDataError ? (
            <div className="dashboard-chart-empty" role={chartDataError ? 'alert' : undefined}>{chartDataError || 'Updating chart…'}</div>
          ) : paymentChartData.length === 0 ? (
            <div className="dashboard-chart-empty">No invoice payments to chart yet.</div>
          ) : (
            <div className="dashboard-chart-plot dashboard-payment-chart-plot">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={paymentChartData} dataKey="count" nameKey="name" cx="50%" cy="46%" innerRadius="57%" outerRadius="78%" paddingAngle={3} stroke="#fff" strokeWidth={3}>
                    {paymentChartData.map(entry => <Cell key={entry.name} fill={PAYMENT_STATUS_COLORS[entry.name]} stroke="#fff" />)}
                    <Label position="center" content={<PaymentCenterLabel count={totalPaymentInvoiceCount} />} />
                  </Pie>
                  <Tooltip formatter={(value, name) => [`${value} invoice${value === 1 ? '' : 's'}`, name]} />
                  <Legend verticalAlign="bottom" height={30} iconType="circle" />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          {!chartDataLoading && !chartDataError && paymentCurrencies.length > 0 && (
            <div className="dashboard-payment-currency-summary" role="table" aria-label="Payment totals by currency">
              <div className="dashboard-payment-currency-header" role="row">
                <span role="columnheader">Currency</span><span role="columnheader">Received</span><span role="columnheader">Pending</span>
              </div>
              {paymentCurrencies.map(item => (
                <div key={item.currency} role="row">
                  <strong role="rowheader">{item.currency}</strong>
                  <span role="cell">{formatCurrency(item.currency, item.received)}</span>
                  <span role="cell">{formatCurrency(item.currency, item.outstanding)}</span>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      <section className="dashboard-recent-leads-card">
        <div className="dashboard-recent-leads-header">
          <div>
            <h2>Last 7 Days Leads</h2>
            <p>New leads created in your accessible scope.</p>
          </div>
          <button onClick={() => navigate('/leads')} className="dashboard-recent-leads-view-all">
            View all leads <ArrowRight />
          </button>
        </div>

        {recentLeads.length === 0 ? (
          <div className="dashboard-recent-leads-empty">No new leads were created in the last 7 days.</div>
        ) : (
          <div className="dashboard-recent-leads-list">
            <div className="dashboard-recent-leads-row dashboard-recent-leads-labels">
              <span>Lead ID</span><span>Client</span><span>Branch</span><span>Status</span><span>Created</span>
            </div>
            {recentLeads.map((lead) => (
              <div className="dashboard-recent-leads-row" key={lead._id}>
                <strong>{lead.leadCode}</strong>
                <button className="dashboard-recent-leads-client" onClick={() => navigate(`/leads/${lead._id}`)}>
                  {lead.fullName}
                </button>
                <span>{lead.branchName}</span>
                <span className="dashboard-recent-leads-status">{lead.leadStatus.replaceAll('_', ' ')}</span>
                <time>{lead.createdAt ? new Date(lead.createdAt).toLocaleString() : '—'}</time>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Split Grid for Tasks & Action Sidebar */}
      <div className="dashboard-split-grid">

        {/* Left Column (Span 2): My Tasks */}
        <div className="dashboard-tasks-container">
          <div>
            <div className="dashboard-tasks-header">
              <div>
                <h2 className="dashboard-tasks-header-title">My Task Center</h2>
                <p className="dashboard-tasks-header-subtitle">Keep track of your client onboarding items and process checkpoints.</p>
              </div>
              <button
                onClick={() => navigate('/tasks')}
                className="dashboard-tasks-header-btn"
              >
                Go to Tasks Center →
              </button>
            </div>

            {tasks.length === 0 ? (
              <div className="dashboard-tasks-empty-card">
                <CheckCircle className="dashboard-tasks-empty-icon" />
                <p className="dashboard-tasks-empty-title">You're all caught up!</p>
                <p className="dashboard-tasks-empty-subtitle">No pending tasks assigned to you today.</p>
              </div>
            ) : (
              <ul className="dashboard-tasks-list">
                {tasks.slice(0, 5).map(t => (
                  <li
                    key={t._id}
                    className={`dashboard-tasks-item ${t.completedAt ? 'completed' : 'pending'}`}
                  >
                    <button onClick={() => toggleTask(t._id)} className="dashboard-tasks-item-btn">
                      {t.completedAt ? (
                        <CheckCircle className="text-emerald-500 w-5 h-5" />
                      ) : (
                        <Circle className="text-slate-300 w-5 h-5 hover:text-sky-500 transition-colors" />
                      )}
                    </button>
                    <span className={`dashboard-tasks-item-title ${t.completedAt ? 'completed' : 'pending'}`}>
                      {t.title}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {tasks.length > 5 && (
            <div className="dashboard-tasks-footer">
              <button
                onClick={() => navigate('/tasks')}
                className="dashboard-tasks-footer-btn"
              >
                And {tasks.length - 5} more task{tasks.length - 5 > 1 ? 's' : ''}...
              </button>
            </div>
          )}
        </div>

        {/* Right Column (Span 1): Shortcuts & Context Summary */}
        <div className="dashboard-sidebar">

          {/* Quick Shortcuts Card */}
          <div className="dashboard-shortcuts-card">
            <h2 className="dashboard-shortcuts-title">Quick Actions</h2>
            <div className="dashboard-shortcuts-list">
              <button
                onClick={() => navigate('/leads/new')}
                className="dashboard-shortcut-btn new-lead"
              >
                <div className="dashboard-shortcut-left">
                  <span className="dashboard-shortcut-plus">+</span>
                  <span className="dashboard-shortcut-label new-lead">Add New Lead</span>
                </div>
                <ArrowRight className="dashboard-shortcut-arrow new-lead" />
              </button>

              <button
                onClick={() => navigate('/leads')}
                className="dashboard-shortcut-btn leads-dir"
              >
                <div className="dashboard-shortcut-left">
                  <Users className="dashboard-shortcut-icon leads-dir" />
                  <span className="dashboard-shortcut-label leads-dir">Leads Directory</span>
                </div>
                <ArrowRight className="dashboard-shortcut-arrow leads-dir" />
              </button>

              <button
                onClick={() => navigate('/immigration')}
                className="dashboard-shortcut-btn immigration"
              >
                <div className="dashboard-shortcut-left">
                  <Plane className="dashboard-shortcut-icon immigration" />
                  <span className="dashboard-shortcut-label immigration">Immigration Board</span>
                </div>
                <ArrowRight className="dashboard-shortcut-arrow immigration" />
              </button>
            </div>
          </div>

          {/* System Context Card */}
          <div className="dashboard-status-card">
            <div className="dashboard-status-header">
              <Activity className="dashboard-status-icon" />
              <h2 className="dashboard-status-title">System Status</h2>
            </div>

            <div className="dashboard-status-list">
              <div className="dashboard-status-item border-b">
                <span>Total Managed Leads</span>
                <span className="dashboard-status-val">{metrics.totalLeads ?? '0'}</span>
              </div>
              <div className="dashboard-status-item border-b">
                <span>Current Role</span>
                <span className="dashboard-status-role-badge">{roleLabel}</span>
              </div>
              <div className="dashboard-status-item">
                <span>Scope Region</span>
                <span className="dashboard-status-scope">
                  {user?.role === 'CEO' ? 'Global Portal' : (user?.country || 'Local Branch')}
                </span>
              </div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
