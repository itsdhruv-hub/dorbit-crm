import { useEffect, useState } from 'react';
import {
  IndianRupee,
  CalendarDays,
  TrendingUp,
  Receipt,
  BellRing,
  Phone,
  Download,
  ArrowRight,
  FolderKanban,
} from 'lucide-react';
import { api } from '../api/client';
import { formatCurrency, formatDate, formatDateTime } from '../utils/format';
import { downloadInvoicePdf } from '../utils/invoicePdf';

const STAGE_BADGE = {
  Planning: 'badge-slate',
  Design: 'badge-purple',
  Development: 'badge-blue',
  Review: 'badge-amber',
  Completed: 'badge-green',
};

export default function Dashboard({ onNavigate, onRefreshDue }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async (selectedYear = year) => {
    try {
      setError('');
      const res = await api.getDashboard(selectedYear);
      setData(res);
      onRefreshDue?.(res.due_followups?.length || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(year);
  }, [year]);

  const handleDownloadInvoice = async (invoiceId) => {
    try {
      const fullInvoice = await api.getInvoice(invoiceId);
      await downloadInvoicePdf(fullInvoice);
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading) {
    return <div className="card panel">Loading dashboard...</div>;
  }

  if (error) {
    return (
      <div className="error-text">
        Could not load dashboard: {error}. Make sure the Supabase schema SQL has been run in your Supabase project.
      </div>
    );
  }

  const earnings = data?.earnings || {};
  const expenses = data?.expenses || {};
  const series = data?.monthly_series || [];
  const maxBar = Math.max(1, ...series.map((m) => Math.max(m.earnings, m.expenses)));
  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear, currentYear - 1, currentYear - 2];

  return (
    <div>
      {data?.due_followups?.length > 0 && (
        <div className="due-banner">
          <div className="due-banner-head">
            <BellRing size={17} />
            <span>
              Follow-up Time Done — Call {data.due_followups.length} Client
              {data.due_followups.length > 1 ? 's' : ''} Now
            </span>
          </div>
          <div className="due-items">
            {data.due_followups.slice(0, 4).map((lead) => (
              <div key={lead.id} className="due-item">
                <div>
                  <strong>{lead.name}</strong>{' '}
                  <span style={{ color: '#64748b', fontSize: 13 }}>
                    ({formatDateTime(lead.follow_up_at)})
                  </span>
                  {lead.follow_up_note && (
                    <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                      Note: {lead.follow_up_note}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <a href={`tel:${lead.phone}`} className="btn btn-secondary btn-sm">
                    <Phone size={13} />
                    {lead.phone}
                  </a>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => onNavigate('leads')}
                  >
                    Open Leads
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Earnings & Expenses Stat Cards */}
      <div className="stats-grid">
        <div className="card stat-card">
          <div>
            <div className="stat-label">Today&apos;s Earnings</div>
            <div className="stat-value">{formatCurrency(earnings.today)}</div>
            <div className="stat-sub">Invoices dated today</div>
          </div>
          <div className="stat-icon" style={{ background: '#e0f2fe', color: '#0284c7' }}>
            <IndianRupee size={20} />
          </div>
        </div>

        <div className="card stat-card">
          <div>
            <div className="stat-label">This Month&apos;s Earnings</div>
            <div className="stat-value">{formatCurrency(earnings.this_month)}</div>
            <div className="stat-sub">
              Expenses: {formatCurrency(expenses.this_month)}
            </div>
          </div>
          <div className="stat-icon" style={{ background: '#ecfdf5', color: '#059669' }}>
            <CalendarDays size={20} />
          </div>
        </div>

        <div className="card stat-card">
          <div>
            <div className="stat-label">This Year&apos;s Earnings</div>
            <div className="stat-value">{formatCurrency(earnings.this_year)}</div>
            <div className="stat-sub">
              All-time: {formatCurrency(earnings.total)}
            </div>
          </div>
          <div className="stat-icon" style={{ background: '#cffafe', color: '#0891b2' }}>
            <TrendingUp size={20} />
          </div>
        </div>

        <div className="card stat-card">
          <div>
            <div className="stat-label">This Year&apos;s Expenses</div>
            <div className="stat-value">{formatCurrency(expenses.this_year)}</div>
            <div className="stat-sub">
              Net (Year): {formatCurrency(Number(earnings.this_year) - Number(expenses.this_year))}
            </div>
          </div>
          <div className="stat-icon" style={{ background: '#fef3c7', color: '#d97706' }}>
            <Receipt size={20} />
          </div>
        </div>
      </div>

      {/* Chart + Quick Agency Snapshot */}
      <div className="two-col">
        <div className="card panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Monthly Earnings vs Expenses ({year})</h2>
              <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                <span style={{ color: '#0ea5e9', fontWeight: 600 }}>■ Earnings</span>
                {'  ·  '}
                <span style={{ color: '#94a3b8', fontWeight: 600 }}>■ Expenses</span>
              </div>
            </div>
            <select
              className="select compact"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="chart-bars">
            {series.map((m) => {
              const earnH = Math.round((m.earnings / maxBar) * 155);
              const expH = Math.round((m.expenses / maxBar) * 155);
              return (
                <div key={m.month} className="chart-col">
                  <div className="chart-pair">
                    <div
                      className="bar-earn"
                      style={{ height: `${Math.max(3, earnH)}px` }}
                      title={`${m.label} Earnings: ${formatCurrency(m.earnings)}`}
                    />
                    <div
                      className="bar-exp"
                      style={{ height: `${Math.max(3, expH)}px` }}
                      title={`${m.label} Expenses: ${formatCurrency(m.expenses)}`}
                    />
                  </div>
                  <span className="chart-label">{m.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card panel">
          <div className="panel-header">
            <h2 className="panel-title">Agency Snapshot</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="due-item" style={{ borderColor: '#e2e8f0' }}>
              <span style={{ color: '#475569', fontSize: 13.5 }}>Open Leads</span>
              <strong>{data?.counts?.open_leads ?? 0}</strong>
            </div>
            <div className="due-item" style={{ borderColor: '#e2e8f0' }}>
              <span style={{ color: '#475569', fontSize: 13.5 }}>Total Customers</span>
              <strong>{data?.counts?.total_customers ?? 0}</strong>
            </div>
            <div className="due-item" style={{ borderColor: '#e2e8f0' }}>
              <span style={{ color: '#475569', fontSize: 13.5 }}>Active Projects</span>
              <strong>{data?.counts?.active_projects ?? 0}</strong>
            </div>
            <div className="due-item" style={{ borderColor: '#e2e8f0' }}>
              <span style={{ color: '#475569', fontSize: 13.5 }}>Completed Projects</span>
              <strong>{data?.counts?.completed_projects ?? 0}</strong>
            </div>
            <div className="due-item" style={{ borderColor: '#e2e8f0' }}>
              <span style={{ color: '#475569', fontSize: 13.5 }}>Partner Wallet Total</span>
              <strong>{formatCurrency(data?.counts?.wallet_total)}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Active Projects + Recent Invoices */}
      <div className="equal-two-col">
        <div className="card panel">
          <div className="panel-header">
            <h2 className="panel-title">Current Active Projects</h2>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('projects')}>
              View All <ArrowRight size={14} />
            </button>
          </div>
          {data?.active_projects?.length ? (
            <>
              <div className="table-wrap desktop-table">
                <table>
                  <thead>
                    <tr>
                      <th>Project</th>
                      <th>Client</th>
                      <th>Stage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.active_projects.map((p) => (
                      <tr key={p.id}>
                        <td style={{ fontWeight: 600 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <FolderKanban size={14} color="#0ea5e9" />
                            {p.title}
                          </span>
                        </td>
                        <td>{p.customer_name}</td>
                        <td>
                          <span className={`badge ${STAGE_BADGE[p.stage] || 'badge-slate'}`}>
                            {p.stage}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mobile-cards">
                {data.active_projects.map((p) => (
                  <div key={p.id} className="m-card" style={{ padding: 12 }}>
                    <div className="m-card-head">
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{p.title}</div>
                        <div style={{ fontSize: 12.5, color: '#64748b' }}>{p.customer_name}</div>
                      </div>
                      <span className={`badge ${STAGE_BADGE[p.stage] || 'badge-slate'}`}>
                        {p.stage}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="empty-state">No active projects right now.</div>
          )}
        </div>

        <div className="card panel">
          <div className="panel-header">
            <h2 className="panel-title">Recent Generated Invoices</h2>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('projects')}>
              Projects <ArrowRight size={14} />
            </button>
          </div>
          {data?.recent_invoices?.length ? (
            <>
              <div className="table-wrap desktop-table">
                <table>
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Client</th>
                      <th>Amount</th>
                      <th>PDF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent_invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{inv.invoice_number}</div>
                          <div style={{ fontSize: 12, color: '#64748b' }}>
                            {formatDate(inv.issue_date)}
                          </div>
                        </td>
                        <td>{inv.customer_name}</td>
                        <td style={{ fontWeight: 600 }}>{formatCurrency(inv.total_amount)}</td>
                        <td>
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleDownloadInvoice(inv.id)}
                            title="Download Invoice PDF"
                          >
                            <Download size={13} /> PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mobile-cards">
                {data.recent_invoices.map((inv) => (
                  <div key={inv.id} className="m-card" style={{ padding: 12 }}>
                    <div className="m-card-head">
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{inv.invoice_number}</div>
                        <div style={{ fontSize: 12.5, color: '#64748b' }}>
                          {inv.customer_name} · {formatDate(inv.issue_date)}
                        </div>
                      </div>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleDownloadInvoice(inv.id)}
                      >
                        <Download size={13} /> {formatCurrency(inv.total_amount)}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="empty-state">
              No invoices generated yet. Complete a project to generate an invoice.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
