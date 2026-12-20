import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  Eye,
  FileText,
  FileUp,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useToast } from '../context/ToastContext.jsx';
import api, { getApiErrorMessage } from '../services/api.js';

function formatFullDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return 'Unknown date';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getValueStatus(value, minNormal, maxNormal) {
  const numVal = Number(value);
  const hasMin = minNormal !== null && minNormal !== undefined && Number.isFinite(Number(minNormal));
  const hasMax = maxNormal !== null && maxNormal !== undefined && Number.isFinite(Number(maxNormal));

  if (!Number.isFinite(numVal) || (!hasMin && !hasMax)) {
    return {
      label: 'Recorded',
      badgeClass: 'bg-slate-100 text-slate-600 ring-slate-200',
    };
  }
  if (hasMin && numVal < Number(minNormal)) {
    return {
      label: 'Low',
      badgeClass: 'bg-amber-50 text-amber-700 ring-amber-200',
    };
  }
  if (hasMax && numVal > Number(maxNormal)) {
    return {
      label: 'High',
      badgeClass: 'bg-rose-50 text-rose-700 ring-rose-200',
    };
  }
  return {
    label: 'Normal',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  };
}

function formatRange(minNormal, maxNormal) {
  const hasMin = minNormal !== null && minNormal !== undefined;
  const hasMax = maxNormal !== null && maxNormal !== undefined;
  if (hasMin && hasMax) return `${minNormal} – ${maxNormal}`;
  if (hasMin) return `≥ ${minNormal}`;
  if (hasMax) return `≤ ${maxNormal}`;
  return '—';
}

export default function ReportsHistory() {
  const { showToast } = useToast();

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewingReport, setViewingReport] = useState(null);
  const [confirmDeleteReport, setConfirmDeleteReport] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await api.get('/reports');
        if (active) setReports(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!active) return;
        const msg = getApiErrorMessage(err, 'Could not load your report history.');
        setError(msg);
        showToast(msg, 'error');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [showToast]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (confirmDeleteReport && !deletingId) {
        setConfirmDeleteReport(null);
      } else if (viewingReport) {
        setViewingReport(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewingReport, confirmDeleteReport, deletingId]);

  const handleConfirmDelete = async () => {
    if (!confirmDeleteReport) return;
    const targetId = confirmDeleteReport._id;
    setDeletingId(targetId);

    try {
      await api.delete(`/reports/${targetId}`);
      setReports((prev) => prev.filter((r) => r._id !== targetId));
      if (viewingReport?._id === targetId) {
        setViewingReport(null);
      }
      setConfirmDeleteReport(null);
      window.dispatchEvent(new Event('medtrend:reports-changed'));
      showToast('Report and its test readings deleted. Dashboard will reflect this update.', 'success');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Failed to delete report. Please try again.'), 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const totalReadings = reports.reduce(
    (sum, report) => sum + (report.testCount ?? report.tests?.length ?? 0),
    0
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Action Row */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          Browse all saved lab reports, inspect extracted values, or remove outdated entries.
        </p>
        <Link
          to="/upload"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
        >
          <FileUp className="h-4 w-4" />
          Upload Reports
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-24 text-slate-500 shadow-sm">
          <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-teal-600" />
          Loading your saved reports...
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
            <FileText className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-semibold text-slate-900">No saved reports yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            Once you extract and save lab reports, they will appear here so you can review or
            manage them anytime.
          </p>
          <Link
            to="/upload"
            className="mt-7 inline-flex items-center gap-2 rounded-xl bg-teal-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700"
          >
            Upload Your First Reports
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Table Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5 text-sm">
            <span className="font-semibold text-slate-700">
              {reports.length} {reports.length === 1 ? 'saved report' : 'saved reports'}
            </span>
            <span className="text-xs font-medium text-slate-500">
              {totalReadings} total test {totalReadings === 1 ? 'reading' : 'readings'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3.5">Report Date</th>
                  <th className="px-5 py-3.5">Hospital / Lab Name</th>
                  <th className="px-5 py-3.5">Test Count</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((report) => {
                  const count = report.testCount ?? report.tests?.length ?? 0;
                  return (
                    <tr key={report._id} className="transition hover:bg-slate-50/80">
                      <td className="whitespace-nowrap px-5 py-4">
                        <div className="flex items-center gap-2 font-medium text-slate-900">
                          <Calendar className="h-4 w-4 shrink-0 text-teal-600" />
                          {formatFullDate(report.reportDate)}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2 text-slate-700">
                          <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
                          <span className={report.hospitalName ? '' : 'italic text-slate-400'}>
                            {report.hospitalName || 'Not specified'}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">
                        <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-700 ring-1 ring-teal-200">
                          {count} {count === 1 ? 'test' : 'tests'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setViewingReport(report)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteReport(report)}
                            disabled={deletingId === report._id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {deletingId === report._id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View Extracted Tests Modal */}
      {viewingReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          onClick={() => setViewingReport(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="view-report-title"
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4">
              <div>
                <h2 id="view-report-title" className="text-lg font-bold text-slate-900">
                  {viewingReport.hospitalName || 'Lab Report'}
                </h2>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {formatFullDate(viewingReport.reportDate)}
                  </span>
                  <span>
                    {viewingReport.tests?.length || 0}{' '}
                    {(viewingReport.tests?.length || 0) === 1 ? 'test' : 'tests'} extracted
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingReport(null)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                <thead className="sticky top-0 border-b border-slate-200 bg-white text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Test Name</th>
                    <th className="px-4 py-3">Value</th>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3">Reference Range</th>
                    <th className="px-6 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(!viewingReport.tests || viewingReport.tests.length === 0) ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-10 text-center text-slate-400">
                        No tests stored in this report.
                      </td>
                    </tr>
                  ) : (
                    viewingReport.tests.map((test, idx) => {
                      const status = getValueStatus(test.value, test.minNormal, test.maxNormal);
                      return (
                        <tr key={`${test.testName}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="px-6 py-3 font-medium text-slate-800">
                            {test.testName}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">{test.value}</td>
                          <td className="px-4 py-3 text-slate-500">{test.unit || '—'}</td>
                          <td className="px-4 py-3 text-slate-500">
                            {formatRange(test.minNormal, test.maxNormal)}
                          </td>
                          <td className="px-6 py-3 text-right">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${status.badgeClass}`}
                            >
                              {status.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteReport(viewingReport)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete report
              </button>
              <button
                type="button"
                onClick={() => setViewingReport(null)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteReport && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          onClick={() => !deletingId && setConfirmDeleteReport(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-report-title"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h3 id="delete-report-title" className="text-lg font-bold text-slate-900">
              Delete this report?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              This will permanently delete the report from{' '}
              <span className="font-semibold text-slate-900">
                {confirmDeleteReport.hospitalName || 'unspecified lab'}
              </span>{' '}
              dated{' '}
              <span className="font-semibold text-slate-900">
                {formatFullDate(confirmDeleteReport.reportDate)}
              </span>{' '}
              along with all{' '}
              <span className="font-semibold text-slate-900">
                {confirmDeleteReport.testCount ?? confirmDeleteReport.tests?.length ?? 0} associated
                test {(confirmDeleteReport.testCount ?? confirmDeleteReport.tests?.length ?? 0) === 1 ? 'reading' : 'readings'}
              </span>
              . Your Dashboard trends will update immediately.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteReport(null)}
                disabled={Boolean(deletingId)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={Boolean(deletingId)}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {deletingId ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    Delete report
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
