import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Activity, CheckCircle2, Printer, X } from 'lucide-react';

function formatBriefDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatRange(minNormal, maxNormal, unit) {
  const hasMin = minNormal !== null && minNormal !== undefined;
  const hasMax = maxNormal !== null && maxNormal !== undefined;
  const suffix = unit ? ` ${unit}` : '';
  if (hasMin && hasMax) return `${minNormal}–${maxNormal}${suffix}`;
  if (hasMin) return `≥ ${minNormal}${suffix}`;
  if (hasMax) return `≤ ${maxNormal}${suffix}`;
  return 'Not specified';
}

function formatSigned(val, decimals = 2) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  const num = Number(val);
  const str = num.toFixed(decimals);
  return num > 0 ? `+${str}` : str;
}

const OUTCOME_BADGES = {
  improved: 'bg-emerald-50 text-emerald-700 ring-emerald-200 print:border-emerald-700',
  worsened: 'bg-amber-50 text-amber-800 ring-amber-200 print:border-amber-700',
  neutral: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export default function DoctorVisitBriefModal({ isOpen, onClose, brief }) {
  useEffect(() => {
    if (!isOpen) return undefined;

    document.body.classList.add('printing-visit-brief');
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.classList.remove('printing-visit-brief');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !brief) return null;

  const handlePrint = () => {
    document.body.classList.add('printing-visit-brief');
    window.print();
  };

  const attentionRows = [
    ...brief.flaggedMarkers.map((m) => ({ ...m, rowType: 'flagged' })),
    ...brief.driftingMarkers.map((m) => ({ ...m, rowType: 'drifting' })),
  ];

  const modalContent = (
    <div
      className="visit-brief-portal-root fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-[2px] sm:p-6 print:static print:inset-auto print:overflow-visible print:bg-white print:p-0 print:backdrop-blur-none"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="doctor-brief-title"
    >
      <div
        className="visit-brief-sheet my-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl print:my-0 print:max-w-none print:rounded-none print:border-none print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Action Bar (hidden on print) */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3 print:hidden">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Print-Ready 1-Page Consultation Summary
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save as PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
              Close
            </button>
          </div>
        </div>

        {/* Printable 1-Page Sheet */}
        <div className="space-y-4 p-6 text-slate-900 sm:p-8 print:space-y-3 print:p-0">
          {/* Header */}
          <header className="flex flex-col justify-between gap-2 border-b-2 border-slate-900 pb-3 sm:flex-row sm:items-end">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white print:border print:border-slate-900 print:bg-white print:text-slate-900">
                  <Activity className="h-4 w-4" />
                </span>
                <h1 id="doctor-brief-title" className="text-xl font-bold tracking-tight text-slate-900">
                  MedTrend — Doctor Visit Brief
                </h1>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Generated {brief.generatedAt}
                {brief.patientName ? ` • Patient: ${brief.patientName}` : ''}
              </p>
            </div>
            <div className="text-left text-xs text-slate-600 sm:text-right">
              <p className="font-semibold text-slate-900">
                {brief.reportCount} {brief.reportCount === 1 ? 'report' : 'reports'} analyzed
              </p>
              {brief.dateSpan && <p>{brief.dateSpan}</p>}
            </div>
          </header>

          {/* Section A: Key Takeaways (Flagged & Drifting Markers) */}
          <section>
            <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
              A. Key Takeaways — Flagged &amp; Drifting Markers
            </h2>

            {attentionRows.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-800 print:border-slate-400 print:bg-white print:text-slate-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 print:text-slate-900" />
                <span>All tracked markers are currently within reference range.</span>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 print:border-slate-400">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-600 print:border-slate-400 print:bg-slate-100">
                      <th className="px-3 py-2">Biomarker</th>
                      <th className="px-2.5 py-2">Latest (Date)</th>
                      <th className="px-2.5 py-2">Ref. Range</th>
                      <th className="px-2.5 py-2">Trend / Recovery ETA</th>
                      <th className="px-3 py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 print:divide-slate-300">
                    {attentionRows.map((m) => {
                      const isFlagged = m.rowType === 'flagged';
                      const statusLabel = isFlagged
                        ? m.status === 'high'
                          ? 'High'
                          : 'Low'
                        : 'Drifting';
                      const statusClass = isFlagged
                        ? m.status === 'high'
                          ? 'bg-rose-50 text-rose-700 ring-rose-200 print:border print:border-rose-700'
                          : 'bg-amber-50 text-amber-800 ring-amber-200 print:border print:border-amber-700'
                        : 'bg-amber-50 text-amber-800 ring-amber-200 print:border print:border-slate-600';

                      return (
                        <tr key={m.testName} className="align-top">
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            <div>{m.testName}</div>
                            {m.hospitalName && (
                              <div className="text-[10px] font-normal text-slate-500">
                                {m.hospitalName}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2">
                            <span className="font-bold text-slate-900">
                              {m.latestValue}
                              {m.unit ? ` ${m.unit}` : ''}
                            </span>
                            {m.latestDate && (
                              <div className="text-[10px] text-slate-500">
                                {formatBriefDate(m.latestDate)}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2 text-slate-600">
                            {formatRange(m.minNormal, m.maxNormal, m.unit)}
                          </td>
                          <td className="px-2.5 py-2 text-slate-700">
                            {m.ratePerMonth !== null ? (
                              <div className="space-y-0.5">
                                <div>
                                  <span className="font-semibold">
                                    {formatSigned(m.ratePerMonth)}
                                    {m.unit ? ` ${m.unit}` : ''}/mo
                                  </span>
                                  {m.rSquared !== null && (
                                    <span className="text-slate-500"> (R² {m.rSquared})</span>
                                  )}
                                  {m.forecastValue !== null && (
                                    <span className="text-slate-500">
                                      {' '}
                                      &bull; +3m: {m.forecastValue}
                                    </span>
                                  )}
                                </div>
                                {m.thresholdAlert?.type === 'recovery_eta' && (
                                  <div className="text-[10px] font-semibold text-emerald-700 print:text-slate-800">
                                    Recovery ETA: ~{m.thresholdAlert.monthsAway} mo
                                  </div>
                                )}
                                {m.thresholdAlert?.type === 'drift_warning' && (
                                  <div className="text-[10px] font-semibold text-amber-700 print:text-slate-800">
                                    Projected to cross {m.thresholdAlert.boundary} limit in ~
                                    {m.thresholdAlert.monthsAway} mo
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[10px] italic text-slate-400">
                                Single reading (no trend yet)
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${statusClass}`}
                            >
                              {statusLabel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Section B: Recent Interventions & Measured Impact */}
          <section>
            <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
              B. Recent Interventions &amp; Measured Impact
            </h2>

            {brief.recentEvents.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-[11px] text-slate-500 print:border-slate-300">
                No medication or lifestyle events logged yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 print:divide-slate-300 print:border-slate-400">
                {brief.recentEvents.map((ev) => (
                  <li
                    key={ev._id}
                    className="flex flex-col gap-1 px-3 py-2 text-[11px] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900">{ev.title}</span>{' '}
                      <span className="text-slate-500">
                        ({formatBriefDate(ev.date)} &bull; {ev.category} &bull; {ev.scope})
                      </span>
                    </div>
                    {ev.impact ? (
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="font-medium text-slate-600">
                          {ev.impact.biomarker}: {formatSigned(ev.impact.preSlopePerMonth)} &rarr;{' '}
                          {formatSigned(ev.impact.postSlopePerMonth)}{' '}
                          {ev.impact.unit ? `${ev.impact.unit}/mo` : '/mo'} (Δ{' '}
                          {formatSigned(ev.impact.slopeDelta)})
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-bold capitalize ring-1 ${
                            OUTCOME_BADGES[ev.impact.outcome] || OUTCOME_BADGES.neutral
                          }`}
                        >
                          {ev.impact.outcome}
                        </span>
                      </div>
                    ) : (
                      <span className="shrink-0 text-[10px] italic text-slate-400">
                        Insufficient pre/post readings
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Section C: Other Tests (In Range & Stable) */}
          {brief.stableMarkers.length > 0 && (
            <section>
              <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
                C. Other Tracked Tests — In Range &amp; Stable ({brief.stableMarkers.length})
              </h2>
              <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-[11px] print:border-slate-400 print:bg-white">
                {brief.stableMarkers.map((m) => (
                  <span
                    key={m.testName}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700 print:border-slate-300"
                  >
                    <span className="font-medium text-slate-900">{m.testName}:</span>
                    <span>
                      {m.latestValue}
                      {m.unit ? ` ${m.unit}` : ''}
                    </span>
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Section D: Suggested Discussion Points */}
          <section>
            <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
              D. Suggested Discussion Points for Your Doctor
            </h2>
            <ul className="list-disc space-y-1 rounded-lg border border-slate-200 bg-white py-2.5 pl-7 pr-4 text-[11px] leading-snug text-slate-800 print:border-slate-400">
              {brief.questions.map((q, idx) => (
                <li key={idx}>{q}</li>
              ))}
            </ul>
          </section>

          {/* Footer Disclaimer */}
          <footer className="border-t border-slate-200 pt-2.5 text-[10px] text-slate-500 print:border-slate-400">
            Mathematical trend summary generated from user-uploaded lab reports. Statistical
            association only — not a clinical diagnosis or medical advice.
          </footer>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
