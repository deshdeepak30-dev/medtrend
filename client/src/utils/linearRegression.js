const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseDate(dateInput) {
  if (dateInput instanceof Date) {
    return Number.isNaN(dateInput.getTime()) ? null : new Date(dateInput.getTime());
  }
  if (typeof dateInput !== 'string') return null;

  const trimmed = dateInput.trim();
  const isoDateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const year = Number(isoDateOnly[1]);
    const month = Number(isoDateOnly[2]) - 1;
    const day = Number(isoDateOnly[3]);
    const localDate = new Date(year, month, day);
    return Number.isNaN(localDate.getTime()) ? null : localDate;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateOnly(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function roundTo(num, decimals) {
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

function toFiniteNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function computeThresholdAlert({
  n,
  slope,
  intercept,
  rSquared,
  ratePerMonth,
  latestValue,
  lastX,
  referenceRange,
}) {
  if (
    n < 2 ||
    !Number.isFinite(rSquared) ||
    rSquared < 0.45 ||
    !Number.isFinite(ratePerMonth) ||
    Math.abs(ratePerMonth) < 0.01 ||
    !Number.isFinite(slope) ||
    slope === 0 ||
    !Number.isFinite(intercept) ||
    !Number.isFinite(latestValue) ||
    !Number.isFinite(lastX)
  ) {
    return null;
  }

  const refMin = toFiniteNumber(referenceRange?.minNormal);
  const refMax = toFiniteNumber(referenceRange?.maxNormal);
  const hasMin = refMin !== null;
  const hasMax = refMax !== null;

  if (!hasMin && !hasMax) {
    return null;
  }

  const inRange = (!hasMin || latestValue >= refMin) && (!hasMax || latestValue <= refMax);

  // Case A: Currently Normal, drifting toward a reference boundary
  if (inRange) {
    let targetLimit = null;
    let boundary = null;
    let days = null;

    if (slope > 0 && hasMax) {
      targetLimit = refMax;
      boundary = 'upper';
      days = (refMax - intercept) / slope - lastX;
    } else if (slope < 0 && hasMin) {
      targetLimit = refMin;
      boundary = 'lower';
      days = (refMin - intercept) / slope - lastX;
    }

    if (Number.isFinite(days) && days > 0 && days <= 365) {
      const monthsAway = Number((days / 30).toFixed(1));
      if (Number.isFinite(monthsAway) && monthsAway >= 0) {
        return {
          type: 'drift_warning',
          targetLimit,
          monthsAway,
          boundary,
        };
      }
    }
    return null;
  }

  // Case B: Currently Abnormal, trending back toward the healthy reference zone
  let targetLimit = null;
  let days = null;

  if (hasMax && latestValue > refMax && slope < 0) {
    targetLimit = refMax;
    days = (refMax - intercept) / slope - lastX;
  } else if (hasMin && latestValue < refMin && slope > 0) {
    targetLimit = refMin;
    days = (refMin - intercept) / slope - lastX;
  }

  if (Number.isFinite(days) && days > 0 && days <= 365) {
    const monthsAway = Number((days / 30).toFixed(1));
    if (Number.isFinite(monthsAway) && monthsAway >= 0) {
      return {
        type: 'recovery_eta',
        targetLimit,
        monthsAway,
      };
    }
  }

  return null;
}

/**
 * Computes an Ordinary Least Squares (OLS) linear regression trendline and
 * +forecastDays projection from historical biomarker readings.
 *
 * @param {Array<{ date: string | Date, value: number | string }>} points
 * @param {number} [forecastDays=90]
 * @param {{ minNormal?: number | null, maxNormal?: number | null }} [referenceRange={}]
 * @returns {{
 *   slope: number,
 *   intercept: number,
 *   rSquared: number,
 *   ratePerMonth: number,
 *   direction: 'Stable' | 'Increasing' | 'Decreasing',
 *   forecastDate: string,
 *   forecastValue: number,
 *   thresholdAlert:
 *     | { type: 'drift_warning', targetLimit: number, monthsAway: number, boundary: 'upper' | 'lower' }
 *     | { type: 'recovery_eta', targetLimit: number, monthsAway: number }
 *     | null,
 *   series: Array<{ date: string, actual?: number, trend: number, forecast?: number }>
 * } | null}
 */
export function computeTrendForecast(points, forecastDays = 90, referenceRange = {}) {
  if (!Array.isArray(points) || points.length < 2) {
    return null;
  }

  const valid = points
    .map((pt, index) => {
      if (!pt || pt.value === '' || pt.value === null || pt.value === undefined) return null;
      const dateObj = parseDate(pt.date);
      const value = Number(pt.value);
      if (!dateObj || !Number.isFinite(value)) return null;
      return {
        index,
        dateObj,
        date: typeof pt.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(pt.date.trim())
          ? pt.date.trim()
          : formatDateOnly(dateObj),
        timestamp: dateObj.getTime(),
        value,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.timestamp - b.timestamp || a.index - b.index);

  if (valid.length < 2) {
    return null;
  }

  const t0 = valid[0].timestamp;
  const lastTimestamp = valid[valid.length - 1].timestamp;
  if (lastTimestamp === t0) {
    return null;
  }

  const n = valid.length;
  const xs = valid.map((pt) => (pt.timestamp - t0) / MS_PER_DAY);
  const ys = valid.map((pt) => pt.value);

  const meanX = xs.reduce((sum, x) => sum + x, 0) / n;
  const meanY = ys.reduce((sum, y) => sum + y, 0) / n;

  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    sxx += dx * dx;
    sxy += dx * (ys[i] - meanY);
  }

  if (sxx === 0) {
    return null;
  }

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;

  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i += 1) {
    const predicted = slope * xs[i] + intercept;
    ssTot += (ys[i] - meanY) ** 2;
    ssRes += (ys[i] - predicted) ** 2;
  }

  const rawRSquared = ssTot === 0 ? 1 : Math.max(0, Math.min(1, 1 - ssRes / ssTot));
  const rSquared = roundTo(rawRSquared, 2);

  const ratePerMonth = roundTo(slope * 30, 2);
  let direction = 'Decreasing';
  if (Math.abs(ratePerMonth) < 0.01) {
    direction = 'Stable';
  } else if (ratePerMonth > 0) {
    direction = 'Increasing';
  }

  const forecastDateObj = new Date(lastTimestamp + forecastDays * MS_PER_DAY);
  const forecastDate = formatDateOnly(forecastDateObj);
  const forecastX = (forecastDateObj.getTime() - t0) / MS_PER_DAY;
  const forecastValue = roundTo(slope * forecastX + intercept, 2);

  const series = valid.map((pt, i) => ({
    date: pt.date,
    actual: pt.value,
    trend: roundTo(slope * xs[i] + intercept, 2),
  }));

  series.push({
    date: forecastDate,
    trend: forecastValue,
    forecast: forecastValue,
  });

  const thresholdAlert = computeThresholdAlert({
    n,
    slope,
    intercept,
    rSquared,
    ratePerMonth,
    latestValue: ys[n - 1],
    lastX: xs[n - 1],
    referenceRange,
  });

  return {
    slope,
    intercept,
    rSquared,
    ratePerMonth,
    direction,
    forecastDate,
    forecastValue,
    thresholdAlert,
    series,
  };
}
