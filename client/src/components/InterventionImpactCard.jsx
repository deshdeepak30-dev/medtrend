import { useEffect, useMemo } from 'react';
import { GitCompareArrows, Info } from 'lucide-react';
import { computeInterventionImpact } from '../utils/linearRegression.js';
import { EVENT_CATEGORY_STYLES } from './HealthEventsModal.jsx';

const OUTCOME_STYLES = {
  improved: {
    label: 'Improved',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    accentText: 'text-emerald-700',
  },
  worsened: {
    label: 'Worsened',
    badgeClass: 'bg-amber-50 text-amber-700 ring-amber-200',
    accentText: 'text-amber-700',
  },
  neutral: {
    label: 'Neutral',
    badgeClass: 'bg-slate-100 text-slate-600 ring-slate-200',
    accentText: 'text-slate-700',
  },
};

function parseDateOnly(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const fallback = new Date(dateStr);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function formatShortDate(dateStr) {
  const d = parseDateOnly(dateStr);
  if (!d) return dateStr || 'Unknown date';
  return d.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatSigned(val, decimals = 2) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  const num = Number(val);
  const formatted = num.toFixed(decimals);
  return num > 0 ? `+${formatted}` : formatted;
}

function formatAvg(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  return Number(val).toFixed(1);
}

function pickDefaultEventId(events, readings) {
  if (!Array.isArray(events) || events.length === 0) return '';

  const timestamps = (Array.isArray(readings) ? readings : [])
    .map((r) => parseDateOnly(r.date)?.getTime())
    .filter((t) => Number.isFinite(t));

  if (timestamps.length >= 2) {
    const earliest = Math.min(...timestamps);
    const latest = Math.max(...timestamps);

    // Prefer the most recent event strictly between the earliest and latest reading
    const insideEvents = events
      .map((ev) => ({ id: ev._id, ts: parseDateOnly(ev.date)?.getTime() }))
      .filter((ev) => Number.isFinite(ev.ts) && ev.ts > earliest && ev.ts < latest)
      .sort((a, b) => b.ts - a.ts);

    if (insideEvents.length > 0) {
      return insideEvents[0].id;
    }
  }

  return events[0]._id;
}

export default function InterventionImpactCard({
  events = [],
  readings = [],
  unit = '',
  referenceRange = null,
  showEvents = true,
  selectedEventId = '',
  onSelectEvent,
}) {
  const defaultEventId = useMemo(() => pickDefaultEventId(events, readings), [events, readings]);

  useEffect(() => {
    if (!onSelectEvent) return;
    if (events.length === 0) {
      if (selectedEventId) onSelectEvent('');
      return;
    }
    const stillValid = events.some((ev) => ev._id === selectedEventId);
    if (!stillValid && defaultEventId) {
      onSelectEvent(defaultEventId);
    }
  }, [events, selectedEventId, defaultEventId, onSelectEvent]);

  const activeEvent = useMemo(() => {
    if (events.length === 0) return null;
    return (
      events.find((ev) => ev._id === selectedEventId) ||
      events.find((ev) => ev._id === defaultEventId) ||
      events[0]
    );
  }, [events, selectedEventId, defaultEventId]);

  const impact = useMemo(() => {
    if (!activeEvent) return null;
    return computeInterventionImpact(readings, activeEvent.date, referenceRange);
  }, [readings, activeEvent, referenceRange]);

  if (!showEvents || !activeEvent || !impact) {
    return null;
  }

  const outcomeMeta = OUTCOME_STYLES[impact.outcome] || OUTCOME_STYLES.neutral;
  const eventStyle = EVENT_CATEGORY_STYLES[activeEvent.category] || EVENT_CATEGORY_STYLES.Other;
  const unitSuffix = unit ? ` ${unit}` : '';
  const rateUnit = unit ? `${unit}/mo` : 'units/mo';

  return (
    <section
      aria-label="Before and after intervention impact"
      className="mt-4 rounded-xl border border-[#E2E8F0] bg-slate-50/70 p-4"
    >
      {/* Header + Event Selector */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
            <GitCompareArrows className="h-3.5 w-3.5" />
          </span>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Before / After Intervention Impact
            </h3>
            <p className="text-[11px] text-slate-500">
              Segmented OLS trend comparison around a saved event
            </p>
          </div>
        </div>

        <label className="print-hidden flex items-center gap-2 text-xs text-slate-500">
          <span className="sr-only">Select event marker to analyze</span>
          <select
            value={activeEvent._id}
            onChange={(e) => onSelectEvent?.(e.target.value)}
            className="max-w-[260px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
          >
            {events.map((ev) => (
              <option key={ev._id} value={ev._id}>
                {ev.title} ({formatShortDate(ev.date)})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Content */}
      {impact.status === 'ready' ? (
        <div className="mt-3.5 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {/* Before Event */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Before Event
              </p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {formatSigned(impact.preSlopePerMonth)}{' '}
                <span className="text-[11px] font-medium text-slate-500">{rateUnit}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                n = {impact.preCount} &bull; R<sup>2</sup> = {impact.preR2}
              </p>
            </div>

            {/* After Event */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                After Event
              </p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {formatSigned(impact.postSlopePerMonth)}{' '}
                <span className="text-[11px] font-medium text-slate-500">{rateUnit}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                n = {impact.postCount} &bull; R<sup>2</sup> = {impact.postR2}
              </p>
            </div>

            {/* Slope Shift */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Slope Shift
                </p>
                <span
                  className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${outcomeMeta.badgeClass}`}
                >
                  {outcomeMeta.label}
                </span>
              </div>
              <p className={`mt-1 text-base font-bold ${outcomeMeta.accentText}`}>
                {formatSigned(impact.slopeDelta)}{' '}
                <span className="text-[11px] font-medium text-slate-500">{rateUnit}</span>
              </p>
              {impact.preMean !== null && impact.postMean !== null && (
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Avg: {formatAvg(impact.preMean)} &rarr; {formatAvg(impact.postMean)}
                  {unitSuffix}
                </p>
              )}
            </div>
          </div>

          <p className="text-xs leading-snug text-slate-700">
            Trend shifted by{' '}
            <span className="font-semibold text-slate-900">
              {formatSigned(impact.slopeDelta)} {rateUnit}
            </span>{' '}
            after{' '}
            <span className="font-semibold text-slate-900">&lsquo;{activeEvent.title}&rsquo;</span>{' '}
            ({formatShortDate(activeEvent.date)})
            <span
              className={`ml-1.5 inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 align-middle ${eventStyle.badgeClass}`}
            >
              {activeEvent.category}
            </span>
            .
          </p>
        </div>
      ) : (
        <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-dashed border-slate-200 bg-white px-3.5 py-3 text-xs text-slate-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold text-slate-700">
                {impact.preCount} before / {impact.postCount} after
              </span>
              {impact.preMean !== null && impact.postMean !== null && (
                <span className="text-slate-500">
                  Avg: {formatAvg(impact.preMean)} &rarr; {formatAvg(impact.postMean)}
                  {unitSuffix} ({formatSigned(impact.meanDelta, 1)}
                  {unitSuffix})
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Add more readings on both sides of this event for slope-shift analysis.
            </p>
          </div>
        </div>
      )}

      <p className="mt-2.5 text-[10px] text-slate-400">
        Statistical association only — not proof of causation.
      </p>
    </section>
  );
}
