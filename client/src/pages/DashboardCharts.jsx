import { useEffect, useState } from 'react';
import axios from 'axios';
import {
  Bar, BarChart, CartesianGrid, Cell, Label, LabelList, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';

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

export default function DashboardCharts({ metrics }) {
  const [leadPeriod, setLeadPeriod] = useState('all');
  const [paymentPeriod, setPaymentPeriod] = useState('all');
  const [chartData, setChartData] = useState(null);
  const [chartDataLoading, setChartDataLoading] = useState(false);
  const [chartDataError, setChartDataError] = useState('');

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

  return (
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
            {chartDataLoading && <span aria-live="polite" className="dashboard-chart-loading">Updating chart.</span>}
          </label>
        </div>
        {chartDataLoading || chartDataError ? (
          <div className="dashboard-chart-empty" role={chartDataError ? 'alert' : undefined}>{chartDataError || 'Updating chart.'}</div>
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
            {chartDataLoading && <span aria-live="polite" className="dashboard-chart-loading">Updating chart.</span>}
          </label>
        </div>
        {chartDataLoading || chartDataError ? (
          <div className="dashboard-chart-empty" role={chartDataError ? 'alert' : undefined}>{chartDataError || 'Updating chart.'}</div>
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
  );
}
