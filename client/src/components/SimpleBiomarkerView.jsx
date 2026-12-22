import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Square,
  Volume2,
} from 'lucide-react';
import {
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { buildPlainSummary, t } from '../utils/i18n.js';
import { computeInterventionImpact } from '../utils/linearRegression.js';
import { speakText, stopSpeech } from '../utils/readAloud.js';

const STATUS_UI = {
  inRange: {
    icon: CheckCircle2,
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    dotColor: '#059669',
    cardBorder: 'border-emerald-200',
  },
  watchClosely: {
    icon: AlertCircle,
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    dotColor: '#d97706',
    cardBorder: 'border-amber-200',
  },
  outOfRange: {
    icon: AlertTriangle,
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
    dotColor: '#e11d48',
    cardBorder: 'border-rose-200',
  },
  recorded: {
    icon: Info,
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    dotColor: '#0d9488',
    cardBorder: 'border-slate-200',
  },
};

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatSimpleDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function formatFullDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatSigned(val, decimals = 2) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  const num = Number(val);
  const str = num.toFixed(decimals);
  return num > 0 ? `+${str}` : str;
}

function SimpleDot(props) {
  const { cx, cy, payload, refMin, refMax } = props;
  if (cx === undefined || cy === undefined || !payload) return null;
  const val = Number(payload.value);
  let fill = '#0d9488';
  if (refMin !== null && val < refMin) fill = '#e11d48';
  else if (refMax !== null && val > refMax) fill = '#e11d48';
  else if (refMin !== null || refMax !== null) fill = '#059669';
  return <circle cx={cx} cy={cy} r={7} fill={fill} stroke="#ffffff" strokeWidth={2.5} />;
}

function SimpleTooltip({ active, payload, unit }) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 shadow-lg">
      <p className="text-lg font-bold text-slate-900">
        {pt.value} {unit}
      </p>
      <p className="text-sm font-medium text-slate-600">{formatFullDate(pt.date)}</p>
    </div>
  );
}

export default function SimpleBiomarkerView({
  testName,
  points = [],
  unit = '',
  refMin = null,
  refMax = null,
  forecast = null,
  events = [],
  lang = 'en',
  onSwitchToDetailed,
}) {
  const [speaking, setSpeaking] = useState(false);
  const [speechNotice, setSpeechNotice] = useState('');
  const [showMath, setShowMath] = useState(false);

  const latestPoint = points.length > 0 ? points[points.length - 1] : null;

  // Pick the most recent applicable event with a valid segmented OLS comparison
  const latestImpact = useMemo(() => {
    if (!Array.isArray(events) || events.length === 0 || points.length < 2) return null;
    const sorted = [...events].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    for (const ev of sorted) {
      const res = computeInterventionImpact(points, ev.date, { min: refMin, max: refMax });
      if (res.status === 'ready') {
        return {
          ...res,
          eventTitle: ev.title,
          eventDate: ev.date,
        };
      }
    }
    return null;
  }, [events, points, refMin, refMax]);

  const summary = useMemo(
    () =>
      buildPlainSummary({
        biomarker: testName,
        latest: latestPoint ? { value: latestPoint.value, unit, date: latestPoint.date } : null,
        refRange: { min: refMin, max: refMax },
        trend: forecast,
        impact: latestImpact,
        lang,
      }),
    [testName, latestPoint, unit, refMin, refMax, forecast, latestImpact, lang]
  );

  // Stop speech when biomarker or language changes, or on unmount
  useEffect(() => {
    stopSpeech();
    setSpeaking(false);
    setSpeechNotice('');
    return () => stopSpeech();
  }, [testName, lang]);

  const handleToggleSpeech = () => {
    if (speaking) {
      stopSpeech();
      setSpeaking(false);
      return;
    }

    setSpeechNotice('');
    const result = speakText(summary.spokenText, lang, {
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });

    if (!result.ok && result.reason === 'unsupported') {
      setSpeaking(false);
      setSpeechNotice(t('speechUnsupported', lang));
    } else if (result.warning === 'no_hindi_voice') {
      setSpeechNotice(t('noHindiVoice', lang));
    }
  };

  const chartData = useMemo(
    () =>
      points.map((pt, idx) => ({
        index: idx,
        date: pt.date,
        label: formatSimpleDate(pt.date),
        value: Number(pt.value),
      })),
    [points]
  );

  const { yDomain, healthyLabel, formatYTick } = useMemo(() => {
    const vals = chartData.map((d) => d.value);
    if (refMin !== null) vals.push(refMin);
    if (refMax !== null) vals.push(refMax);

    let domain = ['auto', 'auto'];
    let isLarge = false;
    if (vals.length > 0) {
      const lo = Math.min(...vals);
      const hi = Math.max(...vals);
      const span = hi - lo;
      isLarge = span >= 20;
      const pad = span > 0 ? span * 0.25 : Math.max(Math.abs(hi) * 0.15, 1);
      const low = lo >= 0 ? Math.max(0, lo - pad) : lo - pad;
      const high = hi + pad;
      domain = isLarge
        ? [Math.floor(low), Math.ceil(high)]
        : [Math.floor(low * 10) / 10, Math.ceil(high * 10) / 10];
    }

    const rangeText =
      refMin !== null && refMax !== null
        ? `${refMin}–${refMax}`
        : refMin !== null
          ? `≥ ${refMin}`
          : refMax !== null
            ? `≤ ${refMax}`
            : '';

    return {
      yDomain: domain,
      healthyLabel: rangeText ? `${t('healthyZone', lang)} (${rangeText})` : t('healthyZone', lang),
      formatYTick: (v) => {
        const n = Number(v);
        if (!Number.isFinite(n)) return '';
        return isLarge ? String(Math.round(n)) : Number(n.toFixed(1)).toString();
      },
    };
  }, [chartData, refMin, refMax, lang]);

  const statusMeta = STATUS_UI[summary.statusKey] || STATUS_UI.recorded;
  const StatusIcon = statusMeta.icon;

  return (
    <div className="space-y-5">
      {/* Plain-Language Summary Card */}
      <div
        className={`rounded-2xl border-2 bg-white p-5 sm:p-6 shadow-sm ${statusMeta.cardBorder}`}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">{testName}</h2>
              <span
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-base font-bold ${statusMeta.badgeClass}`}
              >
                <StatusIcon className="h-5 w-5 shrink-0" />
                {t(summary.statusKey, lang)}
              </span>
            </div>

            <p className="text-lg font-semibold leading-relaxed text-slate-900 sm:text-xl">
              {summary.headline}
            </p>
            <p className="text-base leading-relaxed text-slate-700 sm:text-lg">{summary.body}</p>
          </div>

          <button
            type="button"
            onClick={handleToggleSpeech}
            className={`print-hidden inline-flex shrink-0 items-center justify-center gap-2.5 rounded-2xl px-5 py-3.5 text-base font-bold shadow-sm transition ${
              speaking
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'bg-[#0F172A] text-white hover:bg-slate-800'
            }`}
          >
            {speaking ? (
              <>
                <Square className="h-5 w-5 fill-current" />
                {t('stopReading', lang)}
              </>
            ) : (
              <>
                <Volume2 className="h-5 w-5" />
                {t('readAloud', lang)}
              </>
            )}
          </button>
        </div>

        {speechNotice && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-sm text-amber-900">
            {speechNotice}
          </p>
        )}

        <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-500">
          {summary.disclaimer}
        </p>
      </div>

      {/* Simplified High-Contrast Graph */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-sm">
        {chartData.length === 0 ? (
          <p className="py-16 text-center text-base text-slate-500">
            {t('singleReadingNote', lang)}
          </p>
        ) : (
          <div className="h-[360px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 34, right: 28, left: 10, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />

                {refMin !== null && refMax !== null && (
                  <ReferenceArea
                    y1={refMin}
                    y2={refMax}
                    fill="#10b981"
                    fillOpacity={0.14}
                    stroke="#10b981"
                    strokeOpacity={0.35}
                    strokeDasharray="4 4"
                    ifOverflow="extendDomain"
                    label={{
                      value: healthyLabel,
                      position: 'insideTopRight',
                      fill: '#047857',
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  />
                )}

                {refMin !== null && refMax === null && (
                  <ReferenceLine
                    y={refMin}
                    stroke="#059669"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    label={{
                      value: healthyLabel,
                      position: 'insideTopRight',
                      fill: '#047857',
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  />
                )}

                {refMax !== null && refMin === null && (
                  <ReferenceLine
                    y={refMax}
                    stroke="#059669"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    label={{
                      value: healthyLabel,
                      position: 'insideTopRight',
                      fill: '#047857',
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  />
                )}

                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 13, fill: '#334155', fontWeight: 600 }}
                  tickMargin={12}
                  axisLine={{ stroke: '#94a3b8' }}
                  tickLine={false}
                />

                <YAxis
                  domain={yDomain}
                  tickFormatter={formatYTick}
                  tick={{ fontSize: 13, fill: '#334155', fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />

                <Tooltip content={<SimpleTooltip unit={unit} />} />

                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="#0f766e"
                  strokeWidth={3.5}
                  dot={<SimpleDot refMin={refMin} refMax={refMax} />}
                  activeDot={{ r: 9, fill: '#0f766e', stroke: '#ffffff', strokeWidth: 3 }}
                  isAnimationActive={false}
                >
                  <LabelList
                    dataKey="value"
                    position="top"
                    offset={14}
                    style={{ fill: '#0f172a', fontSize: 14, fontWeight: 700 }}
                  />
                </Line>
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {chartData.length === 1 && (
          <p className="mt-2 text-center text-base font-medium text-slate-600">
            {t('singleReadingNote', lang)}
          </p>
        )}
      </div>

      {/* Simplified Intervention Card */}
      {summary.impactLine && latestImpact && (
        <div
          className={`flex items-start gap-3 rounded-2xl border p-5 text-base font-semibold sm:text-lg ${
            latestImpact.outcome === 'improved'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : latestImpact.outcome === 'worsened'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-slate-50 text-slate-800'
          }`}
        >
          {latestImpact.outcome === 'improved' ? (
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
          ) : latestImpact.outcome === 'worsened' ? (
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
          ) : (
            <Info className="mt-0.5 h-6 w-6 shrink-0 text-slate-500" />
          )}
          <div>
            <span className="mr-2 inline-block rounded-full bg-white/80 px-2.5 py-0.5 text-sm font-bold ring-1 ring-black/10">
              {t(latestImpact.outcome, lang)}
            </span>
            <span>{summary.impactLine}</span>
          </div>
        </div>
      )}

      {/* Collapsible Math & Stats Drawer */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowMath((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 transition hover:text-slate-900"
          >
            <span>{showMath ? t('hideMath', lang) : t('showMath', lang)}</span>
            {showMath ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {onSwitchToDetailed && (
            <button
              type="button"
              onClick={onSwitchToDetailed}
              className="text-sm font-semibold text-emerald-700 hover:text-emerald-800"
            >
              {t('switchToDetailed', lang)} &rarr;
            </button>
          )}
        </div>

        {showMath && (
          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 text-sm sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500">{t('trendRate', lang)}</p>
              <p className="mt-1 font-bold text-slate-900">
                {forecast ? `${formatSigned(forecast.ratePerMonth)} ${unit}/mo` : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500">{t('forecast3m', lang)}</p>
              <p className="mt-1 font-bold text-slate-900">
                {forecast ? `${forecast.forecastValue} ${unit}` : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500">{t('fitR2', lang)}</p>
              <p className="mt-1 font-bold text-slate-900">
                {forecast ? forecast.rSquared : '—'}
              </p>
            </div>

            {latestImpact && (
              <>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    {t('beforeEvent', lang)}
                  </p>
                  <p className="mt-1 font-bold text-slate-900">
                    {formatSigned(latestImpact.preSlopePerMonth)} {unit}/mo (n={latestImpact.preCount})
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    {t('afterEvent', lang)}
                  </p>
                  <p className="mt-1 font-bold text-slate-900">
                    {formatSigned(latestImpact.postSlopePerMonth)} {unit}/mo (n={latestImpact.postCount})
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    {t('slopeShift', lang)}
                  </p>
                  <p className="mt-1 font-bold text-slate-900">
                    {formatSigned(latestImpact.slopeDelta)} {unit}/mo
                  </p>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
