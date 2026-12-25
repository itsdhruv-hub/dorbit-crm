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
  Globe,
  Palette,
  Layers,
  Code2,
  Sparkles,
  FileText,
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

function shortScale(val) {
  const num = Number(val || 0);
  if (num >= 100000) return `${(num / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(num));
}

export default function Dashboard({ onNavigate, onRefreshDue }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAllCategories, setShowAllCategories] = useState(false);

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

  const handleToggleInvoiceStatus = async (inv) => {
    try {
      const nextStatus = inv.status === 'Paid' ? 'Pending' : 'Paid';
      await api.updateInvoiceStatus(inv.id, nextStatus);
      await load(year);
    } catch (err) {
      alert(err.message);
    }
  };

  const getCategoryIcon = (name) => {
    const n = String(name || '').toLowerCase();
    if (n.includes('web')) return Globe;
    if (n.includes('graphic') || n.includes('logo')) return Palette;
    if (n.includes('software') || n.includes('crm') || n.includes('erp')) return Code2;
    if (n.includes('brochure')) return FileText;
    if (n.includes('small')) return Sparkles;
    return Layers;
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
  const rawMax = Math.max(0, ...series.map((m) => Math.max(m.earnings, m.expenses)));
  const maxBar = rawMax > 0 ? rawMax : 1000;
  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear, currentYear - 1, currentYear - 2];
  const dueFollowUps = data?.due_followups || [];
  const allCategories = data?.category_breakdown || [];
  const visibleCategories = showAllCategories
    ? allCategories
    : allCategories.filter((c) => {
        const lower = c.name.toLowerCase();
        return (
          lower === 'website' ||
          lower === 'graphic design' ||
          c.project_count > 0 ||
          c.total_value > 0 ||
          c.received > 0
        );
      });
  const hiddenCategoryCount = Math.max(0, allCategories.length - visibleCategories.length);

  return (
    <div>
      {/* Compact 1-Line Due Alert Strip */}
      {dueFollowUps.length > 0 && (
        <div className="leads-alert-strip">
          <div className="leads-alert-text">
            <BellRing size={16} />
            <span>
              {dueFollowUps.length} Follow-up{dueFollowUps.length > 1 ? 's' : ''} Due — Call Client
              {dueFollowUps.length > 1 ? 's' : ''} Now
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ borderColor: '#fca5a5', color: '#b91c1c' }}
            onClick={() => onNavigate('leads')}
          >
            Open Leads <ArrowRight size={13} />
          </button>
        </div>
      )}

      {/* Primary KPI Stat Cards */}
      <div className="stats-grid">
        <div className="card stat-card">
          <div>
            <div className="stat-label">Today&apos;s Earnings</div>
            <div className="stat-value">{formatCurrency(earnings.today)}</div>
            <div className="stat-sub">Invoices dated today</div>
          </div>
          <div className="stat-icon" style={{ background: '#e0f2fe', color: '#0284c7' }}>
            <IndianRupee size={19} />
          </div>
        </div>

        <div className="card stat-card">
          <div>
            <div className="stat-label">This Month&apos;s Earnings</div>
            <div className="stat-value">{formatCurrency(earnings.this_month)}</div>
            <div className="stat-sub">Expenses: {formatCurrency(expenses.this_month)}</div>
          </div>
          <div className="stat-icon" style={{ background: '#ecfdf5', color: '#059669' }}>
            <CalendarDays size={19} />
          </div>
        </div>

        <div className="card stat-card">
          <div>
            <div className="stat-label">This Year&apos;s Earnings</div>
            <div className="stat-value">{formatCurrency(earnings.this_year)}</div>
            <div className="stat-sub">All-time: {formatCurrency(earnings.total)}</div>
          </div>
          <div className="stat-icon" style={{ background: '#f0fdfa', color: '#0d9488' }}>
            <TrendingUp size={19} />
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
            <Receipt size={19} />
          </div>
        </div>
      </div>

      {/* Category / Service Revenue & Price Boxes */}
      {allCategories.length > 0 && (
        <div style={{ marginBottom: 4 }}>
          <div className="section-header-row">
            <div>
              <h2 className="panel-title">Service-Wise Price &amp; Payment Collection</h2>
              <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                Website, Graphic Design &amp; category totals (auto-updates as deals &amp; payments complete)
              </div>
            </div>
            {(hiddenCategoryCount > 0 || showAllCategories) && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowAllCategories((v) => !v)}
              >
                {showAllCategories ? 'Show Active & Core' : `Show All Categories (${allCategories.length})`}
              </button>
            )}
          </div>

          <div className="service-cards-grid">
            {visibleCategories.map((cat) => {
              const Icon = getCategoryIcon(cat.name);
              return (
                <div
                  key={cat.name}
                  className="card service-card"
                  style={{ borderTop: `3px solid ${cat.color || '#0284c7'}` }}
                  onClick={() => onNavigate('projects')}
                  title={`View ${cat.name} projects`}
                >
                  <div className="service-card-top">
                    <div className="service-card-title-row">
                      <div
                        className="stat-icon"
                        style={{
                          width: 34,
                          height: 34,
                          background: `${cat.color || '#0EA5E9'}18`,
                          color: cat.color || '#0EA5E9',
                        }}
                      >
                        <Icon size={17} />
                      </div>
                      <span className="service-card-name">{cat.name}</span>
                    </div>
                    <span className="badge badge-slate">
                      {cat.project_count} {cat.project_count === 1 ? 'Project' : 'Projects'}
                    </span>
                  </div>

                  <div>
                    <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 500 }}>
                      Payment Received
                    </div>
                    <div className="service-card-amount">{formatCurrency(cat.received)}</div>
                  </div>

                  <div className="service-card-footer">
                    <span>
                      Deal Price: <strong style={{ color: '#0f172a' }}>{formatCurrency(cat.total_value)}</strong>
                    </span>
                    {cat.pending > 0 ? (
                      <span style={{ color: '#b45309', fontWeight: 600 }}>
                        Due: {formatCurrency(cat.pending)}
                      </span>
                    ) : cat.total_value > 0 ? (
                      <span style={{ color: '#059669', fontWeight: 600 }}>All Paid</span>
                    ) : (
                      <span>No deals yet</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Chart + Agency Snapshot */}
      <div className="two-col">
        <div className="card panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Monthly Earnings vs Expenses ({year})</h2>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                <span style={{ color: '#0284c7', fontWeight: 600 }}>■ Earnings</span>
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

          <div className="chart-wrap">
            <div className="chart-grid-lines" aria-hidden="true">
              <div className="chart-grid-line">
                <span>{shortScale(maxBar)}</span>
              </div>
              <div className="chart-grid-line">
                <span>{shortScale(maxBar / 2)}</span>
              </div>
              <div className="chart-grid-line">
                <span>0</span>
              </div>
            </div>

            <div className="chart-bars">
              {series.map((m) => {
                const earnH = rawMax > 0 ? Math.round((m.earnings / maxBar) * 145) : 3;
                const expH = rawMax > 0 ? Math.round((m.expenses / maxBar) * 145) : 3;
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
        </div>

        <div className="card panel">
          <div className="panel-header">
            <h2 className="panel-title">Agency Snapshot</h2>
          </div>
          <div className="kv-list">
            <div className="kv-row">
              <span className="kv-label">Open Leads</span>
              <span className="kv-value">{data?.counts?.open_leads ?? 0}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Due Follow-ups</span>
              <span
                className="kv-value"
                style={{ color: dueFollowUps.length > 0 ? '#dc2626' : '#0f172a' }}
              >
                {dueFollowUps.length}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Total Customers</span>
              <span className="kv-value">{data?.counts?.total_customers ?? 0}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Active Projects</span>
              <span className="kv-value">{data?.counts?.active_projects ?? 0}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Completed Projects</span>
              <span className="kv-value">{data?.counts?.completed_projects ?? 0}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Partner Wallet Total</span>
              <span className="kv-value">{formatCurrency(data?.counts?.wallet_total)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Due Follow-ups (Uniform Card) */}
      {dueFollowUps.length > 0 && (
        <div className="card panel" style={{ marginBottom: 20 }}>
          <div className="panel-header">
            <h2 className="panel-title">Follow-up Calls Due ({dueFollowUps.length})</h2>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('leads')}>
              Manage Leads <ArrowRight size={13} />
            </button>
          </div>
          <div className="kv-list">
            {dueFollowUps.slice(0, 5).map((lead) => (
              <div
                key={lead.id}
                className="kv-row"
                style={{ gap: 12, flexWrap: 'wrap' }}
              >
                <div>
                  <div style={{ fontWeight: 600, color: '#0f172a' }}>{lead.name}</div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    Due {formatDateTime(lead.follow_up_at)}
                    {lead.follow_up_note ? ` · ${lead.follow_up_note}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <a href={`tel:${lead.phone}`} className="btn btn-secondary btn-sm">
                    <Phone size={13} /> {lead.phone}
                  </a>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => onNavigate('leads')}
                  >
                    Open
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Projects + Recent Invoices */}
      <div className="equal-two-col">
        <div className="card panel">
          <div className="panel-header">
            <h2 className="panel-title">Current Active Projects</h2>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('projects')}>
              View All <ArrowRight size={13} />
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
                            <FolderKanban size={14} color="#0284c7" />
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
              Projects <ArrowRight size={13} />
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
                      <th style={{ textAlign: 'right' }}>PDF</th>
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
                        <td className="nowrap" style={{ fontWeight: 600 }}>
                          <div>{formatCurrency(inv.total_amount)}</div>
                          <button
                            type="button"
                            className={`badge ${inv.status === 'Paid' ? 'badge-green' : 'badge-amber'}`}
                            style={{ border: 'none', cursor: 'pointer', marginTop: 3, fontSize: 11 }}
                            onClick={() => handleToggleInvoiceStatus(inv)}
                            title="Click to toggle Paid / Pending"
                          >
                            {inv.status}
                          </button>
                        </td>
                        <td style={{ textAlign: 'right' }}>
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
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          className={`badge ${inv.status === 'Paid' ? 'badge-green' : 'badge-amber'}`}
                          style={{ border: 'none', cursor: 'pointer' }}
                          onClick={() => handleToggleInvoiceStatus(inv)}
                        >
                          {inv.status}
                        </button>
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleDownloadInvoice(inv.id)}
                        >
                          <Download size={13} /> {formatCurrency(inv.total_amount)}
                        </button>
                      </div>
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
