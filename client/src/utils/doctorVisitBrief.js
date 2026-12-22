import {
  computeInterventionImpact,
  computeTrendForecast,
} from './linearRegression.js';

function toFiniteNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function getLatestStatus(value, minNormal, maxNormal) {
  const num = toFiniteNumber(value);
  const min = toFiniteNumber(minNormal);
  const max = toFiniteNumber(maxNormal);
  if (num === null || (min === null && max === null)) return 'recorded';
  if (min !== null && num < min) return 'low';
  if (max !== null && num > max) return 'high';
  return 'normal';
}

function parseDateValue(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return 0;
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  const parsed = new Date(dateStr).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function isEventApplicable(event, testName) {
  if (!event) return false;
  return !event.biomarker || event.biomarker === 'ALL' || event.biomarker === testName;
}

function buildQuestions({ flaggedMarkers, driftingMarkers, stableMarkers, recentEvents, reportCount }) {
  const questions = [];

  // 1. Flagged markers with an improving post-event slope
  const improvingFlagged = flaggedMarkers.find(
    (m) => m.interventionImpact && m.interventionImpact.outcome === 'improved'
  );
  if (improvingFlagged) {
    const evTitle = improvingFlagged.matchedEvent?.title || 'my recent change';
    questions.push(
      `My ${improvingFlagged.testName} is still outside range (${improvingFlagged.latestValue}${improvingFlagged.unit ? ` ${improvingFlagged.unit}` : ''}) but appears to be improving after "${evTitle}" — should I continue this approach and when should I retest?`
    );
  }

  // 2. Flagged marker that is worsened or lacks an improving post-event trend
  const unimprovedFlagged = flaggedMarkers.find((m) => m !== improvingFlagged);
  if (unimprovedFlagged) {
    const statusWord = unimprovedFlagged.status === 'high' ? 'above' : 'below';
    questions.push(
      `My latest ${unimprovedFlagged.testName} (${unimprovedFlagged.latestValue}${unimprovedFlagged.unit ? ` ${unimprovedFlagged.unit}` : ''}) is ${statusWord} the reference range — would you recommend any adjustments, further evaluation, or a follow-up test timeline?`
    );
  }

  // 3. Drifting / Watch marker inside range
  if (driftingMarkers.length > 0 && questions.length < 4) {
    const d = driftingMarkers[0];
    const boundary = d.thresholdAlert?.boundary || 'reference';
    const eta = d.thresholdAlert?.monthsAway;
    const etaClause = Number.isFinite(eta) ? ` (projected in ~${eta} months)` : '';
    questions.push(
      `${d.testName} is currently in range but trending toward the ${boundary} limit${etaClause} — are there diet/lifestyle changes or earlier monitoring you recommend?`
    );
  }

  // 4. Recent intervention correlation check
  if (recentEvents.length > 0 && questions.length < 3) {
    const ev = recentEvents[0];
    const scopeLabel = ev.scope === 'All Tests' ? 'my overall panel' : ev.scope;
    questions.push(
      `Given "${ev.title}" (${ev.date}), is there an optimal interval to recheck ${scopeLabel} to assess the response?`
    );
  }

  // 5. Healthy / stable fallback questions so 2-4 concise discussion points always exist
  if (flaggedMarkers.length === 0 && driftingMarkers.length === 0) {
    questions.push(
      'All tracked markers are currently within reference range — what routine retesting schedule would you recommend going forward?'
    );
  }

  if (questions.length < 2) {
    const hasSingleReading = [...flaggedMarkers, ...driftingMarkers, ...stableMarkers].some(
      (m) => m.readingCount === 1
    );
    if (hasSingleReading) {
      questions.push(
        'Several markers only have one recorded reading so far — which ones would be most useful to repeat at my next lab panel?'
      );
    } else if (reportCount > 1) {
      questions.push(
        'Since these reports span multiple visits/labs, are there any lab-to-lab range differences we should keep in mind when comparing trends?'
      );
    } else {
      questions.push(
        'Are there any additional preventive screening tests you would recommend adding to my next lab panel?'
      );
    }
  }

  return questions.slice(0, 4);
}

/**
 * Builds a structured, print-ready 1-page Doctor Visit Brief using existing
 * OLS linear regression and segmented intervention impact utilities.
 *
 * @param {{
 *   biomarkers: Array<{
 *     testName: string,
 *     unit?: string,
 *     minNormal?: number | null,
 *     maxNormal?: number | null,
 *     latest: { value: number, date: string, hospitalName?: string },
 *     readings: Array<{ date: string, value: number, hospitalName?: string }>
 *   }>,
 *   events?: Array<{ _id?: string, date: string, title: string, category?: string, biomarker?: string }>,
 *   patientName?: string,
 *   reportCount?: number,
 *   dateSpan?: string | null
 * }} params
 */
export function buildDoctorVisitBrief({
  biomarkers = [],
  events = [],
  patientName = '',
  reportCount = 0,
  dateSpan = null,
}) {
  const safeBiomarkers = Array.isArray(biomarkers) ? biomarkers : [];
  const safeEvents = Array.isArray(events)
    ? [...events].sort((a, b) => parseDateValue(b.date) - parseDateValue(a.date))
    : [];

  const flaggedMarkers = [];
  const driftingMarkers = [];
  const stableMarkers = [];
  const impactByEventId = new Map();

  for (const bm of safeBiomarkers) {
    if (!bm || !bm.testName || !bm.latest) continue;

    const unit = bm.unit || '';
    const minNormal = toFiniteNumber(bm.minNormal);
    const maxNormal = toFiniteNumber(bm.maxNormal);
    const latestValue = toFiniteNumber(bm.latest.value);
    if (latestValue === null) continue;

    const readings = Array.isArray(bm.readings) ? bm.readings : [];
    const status = getLatestStatus(latestValue, minNormal, maxNormal);

    // Reuse existing OLS linear regression (returns null for < 2 valid points)
    const forecast = computeTrendForecast(readings, 90, {
      minNormal,
      maxNormal,
    });

    // Find most recent applicable event that produces a valid segmented OLS comparison
    let matchedEvent = null;
    let interventionImpact = null;
    const applicableEvents = safeEvents.filter((ev) => isEventApplicable(ev, bm.testName));

    for (const ev of applicableEvents) {
      const impact = computeInterventionImpact(readings, ev.date, {
        min: minNormal,
        max: maxNormal,
      });
      if (impact.status === 'ready') {
        matchedEvent = ev;
        interventionImpact = impact;
        const evKey = ev._id || `${ev.date}|${ev.title}`;
        // Store first/strongest match for Section B (prioritize scoped events or flagged/drifting markers)
        if (
          !impactByEventId.has(evKey) ||
          ev.biomarker === bm.testName ||
          (status !== 'normal' && status !== 'recorded')
        ) {
          impactByEventId.set(evKey, {
            biomarker: bm.testName,
            unit,
            ...impact,
          });
        }
        break;
      }
    }

    const entry = {
      testName: bm.testName,
      unit,
      minNormal,
      maxNormal,
      latestValue,
      latestDate: bm.latest.date || '',
      hospitalName: bm.latest.hospitalName || '',
      readingCount: readings.length,
      status, // 'high' | 'low' | 'normal' | 'recorded'
      ratePerMonth: forecast ? forecast.ratePerMonth : null,
      direction: forecast ? forecast.direction : null,
      rSquared: forecast ? forecast.rSquared : null,
      forecastValue: forecast ? forecast.forecastValue : null,
      thresholdAlert: forecast ? forecast.thresholdAlert : null,
      matchedEvent,
      interventionImpact,
    };

    if (status === 'high' || status === 'low') {
      flaggedMarkers.push(entry);
    } else if (status === 'normal' && forecast?.thresholdAlert?.type === 'drift_warning') {
      driftingMarkers.push(entry);
    } else {
      stableMarkers.push(entry);
    }
  }

  // Sort flagged High first, then Low, then alphabetically
  flaggedMarkers.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'high' ? -1 : 1;
    return a.testName.localeCompare(b.testName);
  });

  // Sort drifting soonest boundary crossing first
  driftingMarkers.sort((a, b) => {
    const ma = a.thresholdAlert?.monthsAway ?? 999;
    const mb = b.thresholdAlert?.monthsAway ?? 999;
    return ma - mb;
  });

  stableMarkers.sort((a, b) => a.testName.localeCompare(b.testName));

  // Up to 6 most recent saved Event Markers
  const recentEvents = safeEvents.slice(0, 6).map((ev) => {
    const evKey = ev._id || `${ev.date}|${ev.title}`;
    const scope = !ev.biomarker || ev.biomarker === 'ALL' ? 'All Tests' : ev.biomarker;
    return {
      _id: ev._id || evKey,
      date: ev.date || '',
      title: ev.title || 'Event',
      category: ev.category || 'Other',
      scope,
      impact: impactByEventId.get(evKey) || null,
    };
  });

  const questions = buildQuestions({
    flaggedMarkers,
    driftingMarkers,
    stableMarkers,
    recentEvents,
    reportCount,
  });

  const generatedAt = new Date().toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return {
    generatedAt,
    patientName: typeof patientName === 'string' ? patientName.trim() : '',
    reportCount: Number.isFinite(Number(reportCount)) ? Number(reportCount) : 0,
    dateSpan: dateSpan || null,
    flaggedMarkers,
    driftingMarkers,
    stableMarkers,
    recentEvents,
    questions,
  };
}
