import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BadgeCheck,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  FileUp,
  Languages,
  Loader2,
  Plus,
  Printer,
  Sparkles,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import DoctorVisitBriefModal from '../components/DoctorVisitBriefModal.jsx';
import HealthEventsModal, {
  EVENT_CATEGORY_STYLES,
} from '../components/HealthEventsModal.jsx';
import InterventionImpactCard from '../components/InterventionImpactCard.jsx';
import SimpleBiomarkerView from '../components/SimpleBiomarkerView.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import api, { getApiErrorMessage } from '../services/api.js';
import { buildDoctorVisitBrief } from '../utils/doctorVisitBrief.js';
import { SUPPORTED_LANGUAGES, t } from '../utils/i18n.js';
import { computeTrendForecast } from '../utils/linearRegression.js';
import { stopSpeech } from '../utils/readAloud.js';

const PRIORITY_TESTS = [
  'fasting blood sugar',
  'hemoglobin',
  'vitamin d',
  'hba1c',
  'tsh',
  'total cholesterol',
];

const TIME_RANGES = [
  { key: '6M', label: '6M', months: 6 },
  { key: '1Y', label: '1Y', months: 12 },
  { key: '3Y', label: '3Y', months: 36 },
  { key: 'All', label: 'All', months: null },
];

const INSIGHT_STYLES = [
  {
    label: 'Improved',
    icon: CheckCircle2,
    wrap: 'border-emerald-200/80 bg-emerald-50/50',
    iconWrap: 'bg-emerald-100 text-emerald-700',
    labelColor: 'text-emerald-800',
  },
  {
    label: 'Stable',
    icon: ArrowLeftRight,
    wrap: 'border-teal-200/80 bg-teal-50/50',
    iconWrap: 'bg-teal-100 text-teal-700',
    labelColor: 'text-teal-800',
  },
  {
    label: 'Attention Needed',
    icon: AlertTriangle,
    wrap: 'border-amber-200/80 bg-amber-50/60',
    iconWrap: 'bg-amber-100 text-amber-700',
    labelColor: 'text-amber-800',
  },
];

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function parseDateOnly(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const fallback = new Date(dateStr);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function formatAxisDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function formatMonthYear(dateStr) {
  const d = parseDateOnly(dateStr);
  if (!d) return dateStr || 'Unknown';
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function formatFullDate(dateStr) {
  const d = parseDateOnly(dateStr);
  if (!d) return dateStr || 'Unknown date';
  return d.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function isOutOfRange(value, minNormal, maxNormal) {
  const num = Number(value);
  const hasMin = minNormal !== null && minNormal !== undefined && Number.isFinite(Number(minNormal));
  const hasMax = maxNormal !== null && maxNormal !== undefined && Number.isFinite(Number(maxNormal));
  if (!Number.isFinite(num) || (!hasMin && !hasMax)) return null;
  if (hasMin && num < Number(minNormal)) return 'low';
  if (hasMax && num > Number(maxNormal)) return 'high';
  return 'normal';
}

function getValueStatus(value, minNormal, maxNormal, previousReading = null) {
  const state = isOutOfRange(value, minNormal, maxNormal);
  if (state === null) {
    return {
      label: 'Recorded',
      badgeClass: 'bg-slate-100 text-slate-600 ring-slate-200',
      dotColor: '#0d9488',
      sparkColor: '#64748b',
    };
  }
  if (state === 'low') {
    return {
      label: 'Low',
      badgeClass: 'bg-amber-50 text-amber-700 ring-amber-200',
      dotColor: '#d97706',
      sparkColor: '#d97706',
    };
  }
  if (state === 'high') {
    return {
      label: 'High',
      badgeClass: 'bg-rose-50 text-rose-700 ring-rose-200',
      dotColor: '#e11d48',
      sparkColor: '#e11d48',
    };
  }
  if (previousReading) {
    const prevState = isOutOfRange(
      previousReading.value,
      previousReading.minNormal ?? minNormal,
      previousReading.maxNormal ?? maxNormal
    );
    if (prevState === 'low' || prevState === 'high') {
      return {
        label: 'Improved',
        badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
        dotColor: '#059669',
        sparkColor: '#059669',
      };
    }
  }
  return {
    label: 'Normal',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    dotColor: '#059669',
    sparkColor: '#059669',
  };
}

function formatRangeLabel(minNormal, maxNormal, unit) {
  const hasMin = minNormal !== null && minNormal !== undefined;
  const hasMax = maxNormal !== null && maxNormal !== undefined;
  const suffix = unit ? ` ${unit}` : '';
  if (hasMin && hasMax) return `${minNormal} – ${maxNormal}${suffix}`;
  if (hasMin) return `≥ ${minNormal}${suffix}`;
  if (hasMax) return `≤ ${maxNormal}${suffix}`;
  return 'Not specified';
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sortTestsByPriority(list) {
  return [...list].sort((a, b) => {
    const idxA = PRIORITY_TESTS.indexOf(a.testName.trim().toLowerCase());
    const idxB = PRIORITY_TESTS.indexOf(b.testName.trim().toLowerCase());
    const rankA = idxA === -1 ? 999 : idxA;
    const rankB = idxB === -1 ? 999 : idxB;
    if (rankA !== rankB) return rankA - rankB;
    return a.testName.localeCompare(b.testName);
  });
}

function CustomTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;

  if (point.isForecast) {
  return (
      <div className="min-w-[230px] rounded-xl border border-slate-300 bg-white p-3.5 shadow-xl shadow-slate-900/5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-lg font-bold leading-tight text-slate-900">
            {point.forecast}{' '}
            {point.unit && <span className="text-xs font-medium text-slate-500">{point.unit}</span>}
          </p>
          <span className="inline-flex shrink-0 items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-300">
            +3 mo Forecast
          </span>
        </div>

        <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="font-semibold text-slate-700">{point.fullDate}</span>
          </div>
          <p className="text-[11px] text-slate-500">Projected linear trendline estimate</p>
          {(point.minNormal !== null && point.minNormal !== undefined) ||
          (point.maxNormal !== null && point.maxNormal !== undefined) ? (
            <p className="pt-0.5 text-[11px] text-slate-400">
              Reference: {formatRangeLabel(point.minNormal, point.maxNormal, point.unit)}
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  const displayValue = point.actual !== undefined ? point.actual : point.value;
  if (displayValue === undefined || displayValue === null) return null;
  const status = getValueStatus(displayValue, point.minNormal, point.maxNormal);

  return (
    <div className="min-w-[230px] rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-xl shadow-slate-900/5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-lg font-bold leading-tight text-slate-900">
          {displayValue}{' '}
          {point.unit && <span className="text-xs font-medium text-slate-500">{point.unit}</span>}
        </p>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${status.badgeClass}`}
        >
          {status.label}
        </span>
      </div>

      <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
        <div className="flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="font-semibold text-slate-700">{point.fullDate}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="truncate">{point.hospitalName || 'Lab not specified'}</span>
        </div>
        {point.trend !== undefined && point.trend !== null && (
          <p className="pt-0.5 text-[11px] text-slate-500">
            Trendline: {point.trend}
            {point.unit ? ` ${point.unit}` : ''}
          </p>
        )}
        {(point.minNormal !== null && point.minNormal !== undefined) ||
        (point.maxNormal !== null && point.maxNormal !== undefined) ? (
          <p className="pt-0.5 text-[11px] text-slate-400">
            Reference: {formatRangeLabel(point.minNormal, point.maxNormal, point.unit)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function StatusDot(props) {
  const { cx, cy, payload } = props;
  if (cx === undefined || cy === undefined || !payload) return null;
  if (payload.isForecast) return null;
  const val = payload.actual !== undefined ? payload.actual : payload.value;
  if (val === undefined || val === null) return null;
  const { dotColor } = getValueStatus(val, payload.minNormal, payload.maxNormal);
  return <circle cx={cx} cy={cy} r={5} fill={dotColor} stroke="#ffffff" strokeWidth={2} />;
}

function ForecastEndDot(props) {
  const { cx, cy, payload } = props;
  if (cx === undefined || cy === undefined || !payload?.isForecast) return null;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={5}
      fill="#ffffff"
      stroke="#475569"
      strokeWidth={2.5}
      strokeDasharray="2 1.5"
    />
  );
}

function truncateEventTitle(title, maxLen = 14) {
  if (!title || typeof title !== 'string') return '';
  return title.length > maxLen ? `${title.slice(0, maxLen - 1).trimEnd()}…` : title;
}

function EventReferenceLabel({ viewBox, event, style, onHover, onSelect, isSelected }) {
  if (!viewBox || !Number.isFinite(viewBox.x) || !Number.isFinite(viewBox.y)) return null;
  const labelText = truncateEventTitle(event.title, 14);
  const pillWidth = Math.max(48, labelText.length * 6 + 18);
  const pillHeight = 20;
  const pillX = viewBox.x - pillWidth / 2;
  const pillY = viewBox.y - 22;

  return (
    <g
      style={{ cursor: 'pointer', pointerEvents: 'auto' }}
      onMouseEnter={() => onHover(event)}
      onMouseLeave={() => onHover((prev) => (prev?._id === event._id ? null : prev))}
      onClick={() => onSelect?.(event._id)}
      role="button"
      aria-label={`${event.category}: ${event.title} on ${event.fullDate}`}
    >
      <title>{`${event.title} (${event.category}) — ${event.fullDate}`}</title>
      <rect
        x={pillX}
        y={pillY}
        width={pillWidth}
        height={pillHeight}
        rx={10}
        fill={isSelected ? style.stroke : style.chipBg}
        stroke={style.stroke}
        strokeWidth={isSelected ? 1.5 : 1}
        strokeOpacity={isSelected ? 1 : 0.45}
      />
      <circle
        cx={pillX + 8}
        cy={pillY + pillHeight / 2}
        r={2.5}
        fill={isSelected ? '#ffffff' : style.stroke}
      />
      <text
        x={pillX + 14}
        y={pillY + pillHeight / 2 + 3.5}
        fill={isSelected ? '#ffffff' : style.chipText}
        fontSize={10}
        fontWeight={600}
      >
        {labelText}
      </text>
      {/* Subtle anchor dot on top of the vertical dashed line */}
      <circle
        cx={viewBox.x}
        cy={viewBox.y}
        r={isSelected ? 4 : 3}
        fill={style.stroke}
        stroke="#ffffff"
        strokeWidth={1.5}
      />
    </g>
  );
}

function KpiSparkline({ data, color }) {
  if (!Array.isArray(data) || data.length === 0) {
    return <div className="h-12 w-24 shrink-0" aria-hidden="true" />;
  }

  return (
    <div className="h-12 w-24 shrink-0" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 6, right: 4, left: 4, bottom: 6 }}>
          <YAxis domain={['dataMin', 'dataMax']} hide />
          <Line
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={2}
            dot={data.length === 1 ? { r: 3, fill: color, stroke: '#ffffff', strokeWidth: 1.5 } : false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const chartCardRef = useRef(null);

  const [tests, setTests] = useState([]);
  const [reports, setReports] = useState([]);
  const [loadingTests, setLoadingTests] = useState(true);
  const [testsError, setTestsError] = useState('');

  const [selectedTestName, setSelectedTestName] = useState('');
  const [trendPoints, setTrendPoints] = useState([]);
  const [loadingTrend, setLoadingTrend] = useState(false);
  const [trendError, setTrendError] = useState('');

  const [timeRange, setTimeRange] = useState('All');
  const [refreshKey, setRefreshKey] = useState(0);

  const [insights, setInsights] = useState(null);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [insightsError, setInsightsError] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);

  const [healthEvents, setHealthEvents] = useState([]);
  const [showEvents, setShowEvents] = useState(true);
  const [eventsModalOpen, setEventsModalOpen] = useState(false);
  const [hoveredEvent, setHoveredEvent] = useState(null);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [briefModalOpen, setBriefModalOpen] = useState(false);

  const [viewMode, setViewMode] = useState(() => {
    try {
      const saved = localStorage.getItem('medtrend_view_mode');
      return saved === 'detailed' || saved === 'simple' ? saved : 'simple';
    } catch {
      return 'simple';
    }
  });

  const [language, setLanguage] = useState(() => {
    try {
      const saved = localStorage.getItem('medtrend_language');
      return saved === 'hi' || saved === 'en' ? saved : 'en';
    } catch {
      return 'en';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('medtrend_view_mode', viewMode);
    } catch {
      // Ignore storage errors
    }
  }, [viewMode]);

  useEffect(() => {
    try {
      localStorage.setItem('medtrend_language', language);
    } catch {
      // Ignore storage errors
    }
  }, [language]);

  useEffect(() => {
    stopSpeech();
    return () => stopSpeech();
  }, [viewMode, language, selectedTestName]);

  useEffect(() => {
    const handleReportsChanged = () => {
      setInsights(null);
      setInsightsError('');
      setRefreshKey((k) => k + 1);
    };
    window.addEventListener('medtrend:reports-changed', handleReportsChanged);
  return () => window.removeEventListener('medtrend:reports-changed', handleReportsChanged);
  }, []);

  // Support scrolling to #insights when clicking Insights in sidebar
  useEffect(() => {
    if (location.hash === '#insights' && !loadingTests && tests.length > 0) {
      const el = document.getElementById('insights');
      if (el) {
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
      }
    }
  }, [location.hash, loadingTests, tests.length]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingTests(true);
      setTestsError('');
      try {
        const [testsRes, reportsRes, eventsRes] = await Promise.all([
          api.get('/reports/tests'),
          api.get('/reports'),
          api.get('/events').catch(() => ({ data: [] })),
        ]);
        if (!active) return;

        const list = sortTestsByPriority(Array.isArray(testsRes.data) ? testsRes.data : []);
        const reportList = Array.isArray(reportsRes.data) ? reportsRes.data : [];
        const eventList = Array.isArray(eventsRes.data) ? eventsRes.data : [];

        setTests(list);
        setReports(reportList);
        setHealthEvents(eventList);

        if (list.length > 0) {
          setSelectedTestName((prev) =>
            prev && list.some((t) => t.testName === prev) ? prev : list[0].testName
          );
        } else {
          setSelectedTestName('');
          setTrendPoints([]);
        }
      } catch (err) {
        if (!active) return;
        const msg = getApiErrorMessage(err, 'Could not load your saved lab tests.');
        setTestsError(msg);
        showToast(msg, 'error');
      } finally {
        if (active) setLoadingTests(false);
      }
    })();

  return () => {
      active = false;
    };
  }, [showToast, refreshKey]);

  const fetchTrend = useCallback(
    async (testName) => {
      if (!testName) {
        setTrendPoints([]);
        return;
      }
      setLoadingTrend(true);
      setTrendError('');
      try {
        const { data } = await api.get(`/reports/trends/${encodeURIComponent(testName)}`);
        setTrendPoints(Array.isArray(data) ? data : []);
      } catch (err) {
        const msg = getApiErrorMessage(err, `Failed to load trend data for ${testName}.`);
        setTrendError(msg);
        showToast(msg, 'error');
      } finally {
        setLoadingTrend(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (selectedTestName) {
      fetchTrend(selectedTestName);
    }
  }, [selectedTestName, fetchTrend, refreshKey]);

  // Build chronological sparkline lookup from fetched reports for instant KPI rendering
  const sparklineMap = useMemo(() => {
    const map = new Map();
    const chronologicalReports = [...reports].sort((a, b) =>
      String(a.reportDate || '').localeCompare(String(b.reportDate || ''))
    );

    for (const report of chronologicalReports) {
      if (!Array.isArray(report.tests)) continue;
      for (const t of report.tests) {
        if (!t || typeof t.testName !== 'string') continue;
        const val = Number(t.value);
        if (!Number.isFinite(val)) continue;
        const key = t.testName.trim().toLowerCase();
        if (!map.has(key)) map.set(key, []);
        map.get(key).push({
          date: report.reportDate,
          value: val,
          minNormal: t.minNormal ?? null,
          maxNormal: t.maxNormal ?? null,
        });
      }
    }
    return map;
  }, [reports]);

  const topKpiTests = useMemo(() => {
    const sorted = [...tests].sort((a, b) => {
      const stateA = isOutOfRange(a.value, a.minNormal, a.maxNormal);
      const stateB = isOutOfRange(b.value, b.minNormal, b.maxNormal);

      // Out-of-range tests first (High -> Low -> in-range / unreferenced)
      const attentionRank = (state) => {
        if (state === 'high') return 0;
        if (state === 'low') return 1;
        return 2;
      };
      const attDiff = attentionRank(stateA) - attentionRank(stateB);
      if (attDiff !== 0) return attDiff;

      // Next, prioritize core markers
      const prioA = PRIORITY_TESTS.indexOf(a.testName.trim().toLowerCase());
      const prioB = PRIORITY_TESTS.indexOf(b.testName.trim().toLowerCase());
      const rankA = prioA === -1 ? 999 : prioA;
      const rankB = prioB === -1 ? 999 : prioB;
      if (rankA !== rankB) return rankA - rankB;

      // Next, most frequently recorded tests
      const countA = sparklineMap.get(a.testName.trim().toLowerCase())?.length || 0;
      const countB = sparklineMap.get(b.testName.trim().toLowerCase())?.length || 0;
      if (countB !== countA) return countB - countA;

      return a.testName.localeCompare(b.testName);
    });

    return sorted.slice(0, 4);
  }, [tests, sparklineMap]);

  const handleSelectKpiTest = useCallback((testName) => {
    setSelectedTestName(testName);
    if (chartCardRef.current) {
      chartCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, []);
  const recentReports = useMemo(() => reports.slice(0, 3), [reports]);
  const latestReportDate = useMemo(() => {
    if (reports.length > 0 && reports[0].reportDate) return formatFullDate(reports[0].reportDate);
    if (tests.length > 0 && tests[0].reportDate) return formatFullDate(tests[0].reportDate);
    return null;
  }, [reports, tests]);

  const handleGenerateInsights = useCallback(async () => {
    setLoadingInsights(true);
    setInsightsError('');
    try {
      const { data } = await api.post('/reports/insights');
      const bullets = Array.isArray(data?.bullets) ? data.bullets.slice(0, 3) : [];
      if (bullets.length === 0) {
        throw new Error('No insights were returned.');
      }
      setInsights(bullets);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to generate AI trend insights.');
      setInsightsError(msg);
      showToast(msg, 'error');
    } finally {
      setLoadingInsights(false);
    }
  }, [showToast]);

  const handleExportCsv = useCallback(async () => {
    setExportingCsv(true);
    try {
      const { data } = await api.get('/reports');
      const reportList = Array.isArray(data) ? data : [];

      const rows = [];
      for (const report of reportList) {
        const reportDate = report.reportDate || '';
        const hospital = report.hospitalName || '';
        const reportTests = Array.isArray(report.tests) ? report.tests : [];
        for (const t of reportTests) {
          rows.push({
            date: reportDate,
            hospital,
            testName: t.testName ?? '',
            value: t.value ?? '',
            unit: t.unit ?? '',
            minNormal: t.minNormal ?? '',
            maxNormal: t.maxNormal ?? '',
          });
        }
      }

      if (rows.length === 0) {
        showToast('No saved test readings to export yet.', 'info');
        return;
      }

      rows.sort((a, b) => a.date.localeCompare(b.date) || a.testName.localeCompare(b.testName));

      const header = ['Date', 'Hospital', 'Test Name', 'Value', 'Unit', 'Normal Min', 'Normal Max'];
      const csvLines = [
        header.map(escapeCsvCell).join(','),
        ...rows.map((r) =>
          [r.date, r.hospital, r.testName, r.value, r.unit, r.minNormal, r.maxNormal]
            .map(escapeCsvCell)
            .join(',')
        ),
      ];

      const blob = new Blob([csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'medtrend_summary.csv');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      showToast(`Exported ${rows.length} test readings to medtrend_summary.csv.`, 'success');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Failed to export CSV summary.'), 'error');
    } finally {
      setExportingCsv(false);
    }
  }, [showToast]);

  const selectedSummary = useMemo(
    () => tests.find((t) => t.testName === selectedTestName) || null,
    [tests, selectedTestName]
  );

  const normalizedPoints = useMemo(() => {
    const parsed = trendPoints
      .map((pt, index) => {
        const d = parseDateOnly(pt.date);
        return {
          ...pt,
          rawIndex: index,
          baseTimestamp: d ? d.getTime() : index,
          fullDate: formatFullDate(pt.date),
          value: Number(pt.value),
          minNormal:
            pt.minNormal === null || pt.minNormal === undefined ? null : Number(pt.minNormal),
          maxNormal:
            pt.maxNormal === null || pt.maxNormal === undefined ? null : Number(pt.maxNormal),
        };
      })
      .filter((pt) => Number.isFinite(pt.value))
      .sort((a, b) => a.baseTimestamp - b.baseTimestamp || a.rawIndex - b.rawIndex);

    return parsed.map((pt, idx) => ({
      ...pt,
      timestamp: pt.baseTimestamp + idx,
    }));
  }, [trendPoints]);

  const filteredPoints = useMemo(() => {
    if (timeRange === 'All') return normalizedPoints;
    const rangeConfig = TIME_RANGES.find((r) => r.key === timeRange);
    if (!rangeConfig || !rangeConfig.months) return normalizedPoints;

    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setMonth(cutoff.getMonth() - rangeConfig.months);
    const cutoffMs = cutoff.getTime();

    return normalizedPoints.filter((pt) => pt.baseTimestamp >= cutoffMs);
  }, [normalizedPoints, timeRange]);

  const { refMin, refMax, unitLabel } = useMemo(() => {
    const latestWithRef = [...filteredPoints]
      .reverse()
      .find((p) => p.minNormal !== null || p.maxNormal !== null);
    const fallbackWithRef = [...normalizedPoints]
      .reverse()
      .find((p) => p.minNormal !== null || p.maxNormal !== null);

    const minN =
      latestWithRef?.minNormal ??
      fallbackWithRef?.minNormal ??
      selectedSummary?.minNormal ??
      null;
    const maxN =
      latestWithRef?.maxNormal ??
      fallbackWithRef?.maxNormal ??
      selectedSummary?.maxNormal ??
      null;

    const activeUnit =
      filteredPoints[filteredPoints.length - 1]?.unit ||
      normalizedPoints[normalizedPoints.length - 1]?.unit ||
      selectedSummary?.unit ||
      '';

    return {
      refMin: minN !== null && Number.isFinite(minN) ? minN : null,
      refMax: maxN !== null && Number.isFinite(maxN) ? maxN : null,
      unitLabel: activeUnit,
    };
  }, [filteredPoints, normalizedPoints, selectedSummary]);

  const forecast = useMemo(
    () =>
      computeTrendForecast(filteredPoints, 90, {
        minNormal: refMin,
        maxNormal: refMax,
      }),
    [filteredPoints, refMin, refMax]
  );

  const { yDomain, xDomain, formatYAxisTick, chartData } = useMemo(() => {
    const minN = refMin;
    const maxN = refMax;
    const activeUnit = unitLabel;

    let builtChartData;
    if (forecast) {
      const historicalSeries = forecast.series.slice(0, -1).map((entry, idx) => {
        const meta = filteredPoints[idx] || {};
        return {
          ...meta,
          date: entry.date,
          actual: entry.actual,
          trend: entry.trend,
          timestamp: meta.timestamp ?? (parseDateOnly(entry.date)?.getTime() || idx),
          fullDate: meta.fullDate || formatFullDate(entry.date),
          isForecast: false,
        };
      });

      const forecastEntry = forecast.series[forecast.series.length - 1];
      const forecastDateObj = parseDateOnly(forecastEntry.date);
      const lastHistTs = historicalSeries[historicalSeries.length - 1]?.timestamp || 0;
      const forecastTimestamp = forecastDateObj ? forecastDateObj.getTime() : lastHistTs + 90 * 24 * 60 * 60 * 1000;

      builtChartData = [
        ...historicalSeries,
        {
          date: forecastEntry.date,
          timestamp: forecastTimestamp,
          fullDate: formatFullDate(forecastEntry.date),
          trend: forecastEntry.trend,
          forecast: forecastEntry.forecast,
          unit: activeUnit,
          minNormal: minN,
          maxNormal: maxN,
          isForecast: true,
        },
      ];
    } else {
      builtChartData = filteredPoints.map((pt) => ({
        ...pt,
        actual: pt.value,
        isForecast: false,
      }));
    }

    const vals = [];
    for (const p of builtChartData) {
      if (Number.isFinite(p.actual)) vals.push(p.actual);
      if (Number.isFinite(p.trend)) vals.push(p.trend);
      if (Number.isFinite(p.forecast)) vals.push(p.forecast);
    }
    if (minN !== null && Number.isFinite(minN)) vals.push(minN);
    if (maxN !== null && Number.isFinite(maxN)) vals.push(maxN);

    let computedY = ['auto', 'auto'];
    let isLargeRange = false;
    if (vals.length > 0) {
      const lo = Math.min(...vals);
      const hi = Math.max(...vals);
      const rawSpan = hi - lo;
      isLargeRange = rawSpan >= 20;

      const pad = rawSpan > 0 ? rawSpan * 0.2 : Math.max(Math.abs(hi) * 0.15, 1);
      const rawLower = lo >= 0 ? Math.max(0, lo - pad) : lo - pad;
      const rawUpper = hi + pad;

      computedY = isLargeRange
        ? [Math.floor(rawLower), Math.ceil(rawUpper)]
        : [Math.floor(rawLower * 10) / 10, Math.ceil(rawUpper * 10) / 10];
    }

    const tickFormatter = (val) => {
      const num = Number(val);
      if (!Number.isFinite(num)) return '';
      if (isLargeRange) return String(Math.round(num));
      return Number(num.toFixed(1)).toString();
    };

    let computedX = ['dataMin', 'dataMax'];
    if (builtChartData.length === 1) {
      const t = builtChartData[0].timestamp;
      const oneDay = 24 * 60 * 60 * 1000;
      computedX = [t - oneDay * 15, t + oneDay * 15];
    } else if (builtChartData.length > 1) {
      const minT = builtChartData[0].timestamp;
      const maxT = builtChartData[builtChartData.length - 1].timestamp;
      const padT = Math.max((maxT - minT) * 0.05, 24 * 60 * 60 * 1000);
      computedX = [minT - padT, maxT + padT];
    }

    return {
      yDomain: computedY,
      xDomain: computedX,
      formatYAxisTick: tickFormatter,
      chartData: builtChartData,
    };
  }, [filteredPoints, refMin, refMax, unitLabel, forecast]);

  const handleEventCreated = useCallback((created) => {
    setHealthEvents((prev) =>
      [...prev, created].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
    );
  }, []);

  const handleEventDeleted = useCallback((eventId) => {
    setHealthEvents((prev) => prev.filter((ev) => ev._id !== eventId));
    setHoveredEvent((prev) => (prev?._id === eventId ? null : prev));
  }, []);

  const applicableEvents = useMemo(() => {
    if (healthEvents.length === 0) return [];
    return healthEvents.filter(
      (ev) => !ev.biomarker || ev.biomarker === 'ALL' || ev.biomarker === selectedTestName
    );
  }, [healthEvents, selectedTestName]);

  const visibleEvents = useMemo(() => {
    if (!showEvents || applicableEvents.length === 0) return [];
    const [minX, maxX] = Array.isArray(xDomain) ? xDomain : [];
    const hasNumericBounds = Number.isFinite(minX) && Number.isFinite(maxX);
    if (!hasNumericBounds) return [];

    return applicableEvents
      .map((ev) => {
        const d = parseDateOnly(ev.date);
        if (!d) return null;
        return {
          ...ev,
          biomarker: ev.biomarker || 'ALL',
          timestamp: d.getTime(),
          fullDate: formatFullDate(ev.date),
        };
      })
      .filter((ev) => ev && ev.timestamp >= minX && ev.timestamp <= maxX)
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [showEvents, applicableEvents, xDomain]);

  const doctorBrief = useMemo(() => {
    if (!briefModalOpen || tests.length === 0) return null;

    const chronologicalReports = [...reports].sort((a, b) =>
      String(a.reportDate || '').localeCompare(String(b.reportDate || ''))
    );

    const byKey = new Map();
    for (const report of chronologicalReports) {
      if (!Array.isArray(report.tests)) continue;
      for (const t of report.tests) {
        if (!t || typeof t.testName !== 'string') continue;
        const val = Number(t.value);
        if (!Number.isFinite(val)) continue;
        const key = t.testName.trim().toLowerCase();
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push({
          date: report.reportDate || '',
          value: val,
          hospitalName: report.hospitalName || '',
        });
      }
    }

    const biomarkers = tests.map((t) => {
      const readings = byKey.get(t.testName.trim().toLowerCase()) || [];
      const latestReading = readings[readings.length - 1] || null;
      return {
        testName: t.testName,
        unit: t.unit || '',
        minNormal: t.minNormal ?? null,
        maxNormal: t.maxNormal ?? null,
        latest: {
          value: t.value,
          date: t.reportDate || latestReading?.date || '',
          hospitalName: latestReading?.hospitalName || '',
        },
        readings,
      };
    });

    let dateSpan = null;
    if (chronologicalReports.length > 0) {
      const firstDate = chronologicalReports[0].reportDate;
      const lastDate = chronologicalReports[chronologicalReports.length - 1].reportDate;
      if (firstDate && lastDate) {
        dateSpan =
          firstDate === lastDate
            ? formatMonthYear(firstDate)
            : `${formatMonthYear(firstDate)} – ${formatMonthYear(lastDate)}`;
      }
    }

    return buildDoctorVisitBrief({
      biomarkers,
      events: healthEvents,
      patientName: user?.name || '',
      reportCount: reports.length,
      dateSpan,
    });
  }, [briefModalOpen, tests, reports, healthEvents, user]);

  useEffect(() => {
    setHoveredEvent(null);
  }, [selectedTestName]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {testsError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{testsError}</span>
        </div>
      )}

      {loadingTests ? (
        <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white py-28 text-slate-500">
          <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-emerald-600" />
          Loading your clinical analytics...
        </div>
      ) : tests.length === 0 ? (
        /* Empty State */
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-24 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
            <Activity className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">No saved lab reports yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            Upload PDF or image lab reports from different hospitals and dates to unlock
            longitudinal trend graphs, reference zones, and AI insights.
          </p>
          <Link
            to="/upload"
            className="mt-7 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <FileUp className="h-4 w-4" />
            Upload Your First Reports
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <>
          {/* Accessibility Mode & Language Control Bar */}
          <div className="print-hidden flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2.5 shadow-sm">
            <div
              role="group"
              aria-label="Dashboard view mode"
              className="inline-flex rounded-xl border border-[#E2E8F0] bg-slate-100 p-1"
            >
              <button
                type="button"
                onClick={() => setViewMode('simple')}
                aria-pressed={viewMode === 'simple'}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
                  viewMode === 'simple'
                    ? 'bg-[#0F172A] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('simpleView', language)}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('detailed')}
                aria-pressed={viewMode === 'detailed'}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
                  viewMode === 'detailed'
                    ? 'bg-[#0F172A] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('detailedView', language)}
              </button>
            </div>

            <div className="inline-flex items-center gap-2">
              <Languages className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <div
                role="group"
                aria-label="Display language"
                className="inline-flex rounded-xl border border-[#E2E8F0] bg-slate-100 p-1"
              >
                {SUPPORTED_LANGUAGES.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setLanguage(opt.code)}
                    aria-pressed={language === opt.code}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      language === opt.code
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {viewMode === 'simple' ? (
            <div className="space-y-5">
              {/* Simple Test-Selector Pills */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
                <p className="mb-2.5 text-sm font-semibold text-slate-600">
                  {t('selectTest', language)}
                </p>
                <div className="flex flex-wrap gap-2">
                  {tests.map((test) => {
                    const active = test.testName === selectedTestName;
                    return (
                      <button
                        key={test.testName}
                        type="button"
                        onClick={() => setSelectedTestName(test.testName)}
                        className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                          active
                            ? 'bg-[#0F172A] text-white shadow-sm'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {test.testName}
                      </button>
                    );
                  })}
                </div>
              </div>

              {loadingTrend ? (
                <div className="flex items-center justify-center rounded-2xl border border-[#E2E8F0] bg-white py-24 text-base text-slate-500">
                  <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-emerald-600" />
                  Loading {selectedTestName}...
                </div>
              ) : (
                <SimpleBiomarkerView
                  testName={selectedTestName}
                  points={normalizedPoints}
                  unit={unitLabel}
                  refMin={refMin}
                  refMax={refMax}
                  forecast={computeTrendForecast(normalizedPoints, 90, {
                    minNormal: refMin,
                    maxNormal: refMax,
                  })}
                  events={applicableEvents}
                  lang={language}
                  onSwitchToDetailed={() => setViewMode('detailed')}
                />
              )}
            </div>
          ) : (
            <>
          {/* 1. Top KPI Metric Cards Row (4 columns with inline sparklines) */}
          <section aria-label="Key health metrics">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {topKpiTests.map((test) => {
                const isSelected = test.testName === selectedTestName;
                const series = sparklineMap.get(test.testName.trim().toLowerCase()) || [];
                const previousPoint = series.length >= 2 ? series[series.length - 2] : null;
                const status = getValueStatus(
                  test.value,
                  test.minNormal,
                  test.maxNormal,
                  previousPoint
                );

  return (
                  <button
                    key={test.testName}
                    type="button"
                    onClick={() => handleSelectKpiTest(test.testName)}
                    aria-pressed={isSelected}
                    className={`group flex cursor-pointer flex-col justify-between rounded-xl border bg-white p-5 text-left transition ${
                      isSelected
                        ? 'border-[#0F172A] ring-2 ring-[#0F172A]/15 shadow-md'
                        : 'border-[#E2E8F0] hover:border-slate-300 hover:shadow-md'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="line-clamp-1 text-xs font-semibold uppercase tracking-wide text-slate-500 group-hover:text-slate-700">
                        {test.testName}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${status.badgeClass}`}
                      >
                        {status.label}
                      </span>
                    </div>

                    <div className="mt-3 flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-3xl font-bold tracking-tight text-slate-900">
                          {test.value}
                          {test.unit && (
                            <span className="ml-1 text-xs font-medium text-slate-500">
                              {test.unit}
                            </span>
                          )}
                        </p>
                        <p className="mt-1.5 truncate text-xs text-slate-500">
                          Ref: {formatRangeLabel(test.minNormal, test.maxNormal, test.unit)}
                        </p>
                      </div>
                      <KpiSparkline data={series} color={status.sparkColor} />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Split Layout: 2/3 Main Trend Chart + 1/3 AI Trend Insights */}
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-3">
            {/* Main Chart Card (2/3) */}
            <section
              ref={chartCardRef}
              className="flex flex-col rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5 xl:col-span-2"
            >
              {/* Top Controls Row */}
              <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                      {selectedTestName}
                    </h2>
                    {selectedSummary && (
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
                          getValueStatus(
                            selectedSummary.value,
                            selectedSummary.minNormal,
                            selectedSummary.maxNormal
                          ).badgeClass
                        }`}
                      >
                        Latest: {selectedSummary.value}
                        {selectedSummary.unit ? ` ${selectedSummary.unit}` : ''}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {refMin !== null || refMax !== null
                      ? `Healthy Reference Zone: ${formatRangeLabel(refMin, refMax, unitLabel)}`
                      : 'No reference range specified'}
                  </p>
                </div>

                {/* Range Toggle + Export / Print */}
                <div className="print-hidden flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Chart time range"
                    className="inline-flex rounded-lg border border-[#E2E8F0] bg-slate-100/80 p-0.5"
                  >
                    {TIME_RANGES.map((range) => {
                      const active = timeRange === range.key;
  return (
                        <button
                          key={range.key}
                          type="button"
                          onClick={() => setTimeRange(range.key)}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                            active
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {range.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowEvents((prev) => !prev)}
                    aria-pressed={showEvents}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      showEvents
                        ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100/70'
                        : 'border-[#E2E8F0] bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        showEvents ? 'bg-indigo-500' : 'bg-slate-300'
                      }`}
                    />
                    <span>Show Events</span>
                    {showEvents && visibleEvents.length > 0 && (
                      <span className="ml-0.5 rounded-full bg-indigo-100 px-1.5 py-0.2 text-[10px] text-indigo-700">
                        {visibleEvents.length}
                      </span>
                    )}
                    {!showEvents && healthEvents.length > 0 && (
                      <span className="ml-0.5 rounded-full bg-slate-100 px-1.5 py-0.2 text-[10px] text-slate-500">
                        {healthEvents.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setEventsModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Event</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBriefModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Doctor Brief</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={exportingCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {exportingCsv ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5 text-slate-500" />
                    )}
                    <span className="hidden sm:inline">Export CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5 text-slate-500" />
                    <span className="hidden sm:inline">Print</span>
                  </button>
                </div>
              </div>

              {/* Test-Selector Pills */}
              <div className="print-hidden mt-3 flex flex-wrap gap-1.5">
                {tests.map((test) => {
                  const active = test.testName === selectedTestName;
  return (
                    <button
                      key={test.testName}
                      type="button"
                      onClick={() => setSelectedTestName(test.testName)}
                      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-[#0F172A] text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                      }`}
                    >
                      {test.testName}
                    </button>
                  );
                })}
              </div>

              {trendError && (
                <div
                  role="alert"
                  className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>{trendError}</span>
                </div>
              )}

              {/* Chart Canvas */}
              <div className="mt-3 flex-1">
                {loadingTrend ? (
                  <div className="flex h-[420px] items-center justify-center text-sm text-slate-500">
                    <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
                    Loading {selectedTestName} trend...
                  </div>
                ) : filteredPoints.length === 0 ? (
                  <div className="flex h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center">
                    <p className="text-sm font-semibold text-slate-700">
                      No readings in the selected {timeRange} range.
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Try expanding your window to view older reports for {selectedTestName}.
                    </p>
                    {timeRange !== 'All' && (
                      <button
                        type="button"
                        onClick={() => setTimeRange('All')}
                        className="mt-4 rounded-lg bg-[#0F172A] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                      >
                        Show All Time
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Compact Regression & Forecast Stats Badge */}
                    {forecast && (
                      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-[#E2E8F0] bg-slate-50/80 px-3.5 py-2 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="font-semibold text-slate-800">Trend:</span>
                          <span
                            className={`font-semibold ${
                              forecast.direction === 'Increasing'
                                ? 'text-amber-700'
                                : forecast.direction === 'Decreasing'
                                  ? 'text-sky-700'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {forecast.direction}
                          </span>
                          <span className="text-slate-500">
                            ({forecast.ratePerMonth > 0 ? '+' : ''}
                            {forecast.ratePerMonth}/mo)
                          </span>
                        </span>
                        <span className="hidden h-3.5 w-px bg-slate-300 sm:inline-block" />
                        <span>
                          <span className="font-semibold text-slate-800">+3 mo Forecast:</span>{' '}
                          <span className="font-bold text-slate-900">
                            {forecast.forecastValue}
                            {unitLabel ? ` ${unitLabel}` : ''}
                          </span>
                        </span>
                        <span className="hidden h-3.5 w-px bg-slate-300 sm:inline-block" />
                        <span>
                          <span className="font-semibold text-slate-800">
                            Fit (R<sup>2</sup>):
                          </span>{' '}
                          <span className="font-semibold text-slate-700">{forecast.rSquared}</span>
                        </span>
                      </div>
                    )}

                    {/* Predictive Early Drift Alert / Recovery ETA Banner */}
                    {forecast?.thresholdAlert && (
                      <div
                        role="status"
                        className={`mb-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                          forecast.thresholdAlert.type === 'drift_warning'
                            ? 'border-amber-200 bg-amber-50/80 text-amber-900'
                            : 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                        }`}
                      >
                        {forecast.thresholdAlert.type === 'drift_warning' ? (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        ) : (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        )}
                        <div className="min-w-0">
                          {forecast.thresholdAlert.type === 'drift_warning' ? (
                            <p className="leading-snug">
                              <span className="font-bold">Early Drift Alert:</span> Projected to
                              cross the {forecast.thresholdAlert.boundary} limit (
                              {forecast.thresholdAlert.targetLimit}
                              {unitLabel ? ` ${unitLabel}` : ''}) in ~
                              {forecast.thresholdAlert.monthsAway} months at the current rate.
                            </p>
                          ) : (
                            <p className="leading-snug">
                              <span className="font-bold">Recovery ETA:</span> Projected to re-enter
                              the Healthy Reference Zone ({forecast.thresholdAlert.targetLimit}
                              {unitLabel ? ` ${unitLabel}` : ''}) in ~
                              {forecast.thresholdAlert.monthsAway} months.
                            </p>
                          )}
                          <p
                            className={`mt-0.5 text-[11px] ${
                              forecast.thresholdAlert.type === 'drift_warning'
                                ? 'text-amber-700/80'
                                : 'text-emerald-700/80'
                            }`}
                          >
                            Mathematical OLS trend estimate — not a clinical diagnosis.
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="relative h-[420px] w-full">
                      {hoveredEvent && (
                        <div className="pointer-events-none absolute left-16 top-2 z-20 max-w-[260px] rounded-xl border border-[#E2E8F0] bg-white/95 p-3 shadow-lg backdrop-blur">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold leading-snug text-slate-900">
                              {hoveredEvent.title}
                            </p>
                            <span
                              className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                                (
                                  EVENT_CATEGORY_STYLES[hoveredEvent.category] ||
                                  EVENT_CATEGORY_STYLES.Other
                                ).badgeClass
                              }`}
                            >
                              {hoveredEvent.category}
                            </span>
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3 shrink-0 text-slate-400" />
                              {hoveredEvent.fullDate}
                            </span>
                            {hoveredEvent.biomarker && hoveredEvent.biomarker !== 'ALL' && (
                              <span className="text-slate-400">
                                &bull; {hoveredEvent.biomarker}
                              </span>
                            )}
                          </p>
                          {hoveredEvent.notes && (
                            <p className="mt-1.5 border-t border-slate-100 pt-1.5 text-[11px] leading-snug text-slate-600">
                              {hoveredEvent.notes}
                            </p>
                          )}
                        </div>
                      )}
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart
                          data={chartData}
                          margin={{ top: 28, right: 20, left: 10, bottom: 12 }}
                        >
                          <defs>
                            <linearGradient id="medtrendAreaFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#0d9488" stopOpacity={0.22} />
                              <stop offset="95%" stopColor="#0d9488" stopOpacity={0.01} />
                            </linearGradient>
                          </defs>

                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />

                          {refMin !== null && refMax !== null && (
                            <ReferenceArea
                              y1={refMin}
                              y2={refMax}
                              fill="#10b981"
                              fillOpacity={0.11}
                              stroke="#10b981"
                              strokeOpacity={0.28}
                              strokeDasharray="4 4"
                              ifOverflow="extendDomain"
                              label={{
                                value: 'Healthy Reference Zone',
                                position: 'insideTopRight',
                                fill: '#047857',
                                fontSize: 11,
                                fontWeight: 600,
                              }}
                            />
                          )}

                          {refMin !== null && refMax === null && (
                            <ReferenceLine
                              y={refMin}
                              stroke="#10b981"
                              strokeDasharray="4 4"
                              label={{
                                value: `Healthy Min ${refMin}`,
                                position: 'insideTopRight',
                                fill: '#047857',
                                fontSize: 11,
                              }}
                            />
                          )}

                          {refMax !== null && refMin === null && (
                            <ReferenceLine
                              y={refMax}
                              stroke="#10b981"
                              strokeDasharray="4 4"
                              label={{
                                value: `Healthy Max ${refMax}`,
                                position: 'insideTopRight',
                                fill: '#047857',
                                fontSize: 11,
                              }}
                            />
                          )}

                          {showEvents &&
                            visibleEvents.map((ev) => {
                              const evStyle =
                                EVENT_CATEGORY_STYLES[ev.category] || EVENT_CATEGORY_STYLES.Other;
                              const isSelectedEvent = ev._id === selectedEventId;
                              return (
                                <ReferenceLine
                                  key={ev._id}
                                  x={ev.timestamp}
                                  stroke={evStyle.stroke}
                                  strokeWidth={isSelectedEvent ? 2.5 : 1.5}
                                  strokeDasharray="4 4"
                                  strokeOpacity={isSelectedEvent ? 1 : 0.7}
                                  ifOverflow="hidden"
                                  label={
                                    <EventReferenceLabel
                                      event={ev}
                                      style={evStyle}
                                      onHover={setHoveredEvent}
                                      onSelect={setSelectedEventId}
                                      isSelected={isSelectedEvent}
                                    />
                                  }
                                />
                              );
                            })}

                          <XAxis
                            dataKey="timestamp"
                            type="number"
                            scale="time"
                            domain={xDomain}
                            ticks={
                              filteredPoints.length === 1
                                ? [filteredPoints[0].timestamp]
                                : undefined
                            }
                            tickFormatter={formatAxisDate}
                            tick={{ fontSize: 12, fill: '#64748b' }}
                            tickMargin={10}
                            axisLine={{ stroke: '#cbd5e1' }}
                            tickLine={false}
                          />

                          <YAxis
                            domain={yDomain}
                            padding={{ top: 12, bottom: 12 }}
                            tickFormatter={formatYAxisTick}
                            tick={{ fontSize: 12, fill: '#64748b' }}
                            axisLine={false}
                            tickLine={false}
                            width={60}
                            label={
                              unitLabel
                                ? {
                                    value: unitLabel,
                                    angle: -90,
                                    position: 'insideLeft',
                                    offset: 0,
                                    style: { fill: '#64748b', fontSize: 12, textAnchor: 'middle' },
                                  }
                                : undefined
                            }
                          />

                          <Tooltip content={<CustomTooltip />} />

                          <Area
                            type="monotone"
                            dataKey="actual"
                            stroke="#0d9488"
                            strokeWidth={2.5}
                            fill="url(#medtrendAreaFill)"
                            dot={<StatusDot />}
                            activeDot={{
                              r: 7,
                              fill: '#0d9488',
                              stroke: '#ffffff',
                              strokeWidth: 2,
                            }}
                            connectNulls={false}
                            isAnimationActive={false}
                          />

                          {forecast && (
                            <Line
                              type="linear"
                              dataKey="trend"
                              stroke="#475569"
                              strokeWidth={2}
                              strokeDasharray="6 4"
                              dot={<ForecastEndDot />}
                              activeDot={{
                                r: 5,
                                fill: '#475569',
                                stroke: '#ffffff',
                                strokeWidth: 2,
                              }}
                              isAnimationActive={false}
                            />
                          )}
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Legend + Single-reading hint */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs text-slate-500">
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                          Normal
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
                          Low / Borderline
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
                          High
                        </span>
                        {refMin !== null && refMax !== null && (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-4 rounded border border-emerald-400/50 bg-emerald-500/15" />
                            Healthy Reference Zone
                          </span>
                        )}
                        {forecast && (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-5 border-t-2 border-dashed border-slate-500" />
                            Trend / +3 mo Forecast
                          </span>
                        )}
                        {showEvents && visibleEvents.length > 0 && (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-3.5 border-l-2 border-dashed border-indigo-500" />
                            Health Events ({visibleEvents.length})
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-right">
                        <span>
                          Showing {filteredPoints.length} of {normalizedPoints.length}{' '}
                          {normalizedPoints.length === 1 ? 'reading' : 'readings'}
                        </span>
                        {normalizedPoints.length === 1 && (
                          <span className="text-slate-400">
                            &bull; 1 reading recorded — upload another report with this test to see
                            a trend line.
                          </span>
                        )}
                      </div>
                    </div>
                  </>
                )}

                <InterventionImpactCard
                  events={applicableEvents}
                  readings={normalizedPoints}
                  unit={unitLabel}
                  referenceRange={{ min: refMin, max: refMax }}
                  showEvents={showEvents}
                  selectedEventId={selectedEventId}
                  onSelectEvent={setSelectedEventId}
                />
              </div>
            </section>

            {/* AI Trend Insights Card (1/3) */}
            <section
              id="insights"
              aria-label="AI Trend Insights"
              className="flex flex-col rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 xl:col-span-1"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70">
                    <Sparkles className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-slate-900">
                      AI Trend Insights
                    </h2>
                    <p className="text-xs text-slate-500">
                      {latestReportDate ? `Updated ${latestReportDate}` : 'Across saved reports'}
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGenerateInsights}
                disabled={loadingInsights}
                className="print-hidden mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loadingInsights ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Analyzing trends...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    {insights ? 'Refresh Insights' : 'Generate Insights'}
                  </>
                )}
              </button>

              {insightsError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{insightsError}</span>
                </div>
              )}

              <div className="mt-5 flex-1 space-y-3">
                {insights && insights.length > 0 ? (
                  insights.map((bullet, idx) => {
                    const meta = INSIGHT_STYLES[idx] || INSIGHT_STYLES[1];
                    const Icon = meta.icon;
  return (
                      <div key={meta.label} className={`rounded-xl border p-3.5 ${meta.wrap}`}>
                        <div className="mb-1.5 flex items-center gap-2">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${meta.iconWrap}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span
                            className={`text-xs font-bold uppercase tracking-wide ${meta.labelColor}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-700">{bullet}</p>
                      </div>
                    );
                  })
                ) : (
                  <div className="flex h-full min-h-[210px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
                    <Sparkles className="mb-2.5 h-6 w-6 text-slate-300" />
                    <p className="text-xs font-semibold text-slate-600">
                      Instant plain-English summary
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      Click Generate Insights to highlight what improved, what stayed stable, and
                      what needs attention across your reports.
                    </p>
                  </div>
                )}
              </div>

              <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] leading-snug text-slate-400">
                AI-generated summary for informational purposes only. Not medical advice.
              </p>
            </section>
          </div>

          {/* 3. Recent Reports Quick History Strip */}
          {recentReports.length > 0 && (
            <section
              aria-label="Recent reports quick history"
              className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6"
            >
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-emerald-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Recent Reports Quick History
                  </h2>
                </div>
                <Link
                  to="/reports"
                  className="print-hidden inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 transition hover:text-emerald-800"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {recentReports.map((report) => {
                  const count = report.testCount ?? report.tests?.length ?? 0;
  return (
                    <Link
                      key={report._id}
                      to="/reports"
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-slate-50/70 px-4 py-3 transition hover:border-emerald-300 hover:bg-emerald-50/30"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {report.hospitalName || 'Diagnostic Lab'}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatMonthYear(report.reportDate)} &bull; {count}{' '}
                          {count === 1 ? 'test' : 'tests'}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                        <BadgeCheck className="h-3 w-3" />
                        Verified
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}
            </>
          )}
        </>
      )}

      <HealthEventsModal
        isOpen={eventsModalOpen}
        onClose={() => setEventsModalOpen(false)}
        events={healthEvents}
        biomarkers={tests.map((t) => t.testName)}
        onEventCreated={handleEventCreated}
        onEventDeleted={handleEventDeleted}
      />

      <DoctorVisitBriefModal
        isOpen={briefModalOpen}
        onClose={() => setBriefModalOpen(false)}
        brief={doctorBrief}
      />
    </div>
  );
}
