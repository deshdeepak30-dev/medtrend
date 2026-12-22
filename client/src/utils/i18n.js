export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
];

const DICTIONARY = {
  en: {
    simpleView: 'Simple View',
    detailedView: 'Detailed View',
    inRange: 'In Range',
    watchClosely: 'Watch Closely',
    outOfRange: 'Out of Range',
    recorded: 'Recorded',
    improved: 'Improved',
    worsened: 'Worsened',
    neutral: 'Neutral',
    readAloud: 'Read Aloud',
    stopReading: 'Stop Reading',
    showMath: 'Show Math & Stats',
    hideMath: 'Hide Math & Stats',
    switchToDetailed: 'Open full Detailed View',
    healthyZone: 'Healthy Zone',
    noRefRange: 'No normal range provided on this report.',
    latestReading: 'Latest reading',
    selectTest: 'Choose a test',
    singleReadingNote: 'Only 1 reading recorded so far. Upload another report to see your trend over time.',
    speechUnsupported: 'Read Aloud is not supported in this browser.',
    noHindiVoice: 'No Hindi voice was found on this device. Your browser will try the default voice.',
    trendRate: 'Monthly trend',
    forecast3m: '+3 mo Forecast',
    fitR2: 'Fit (R²)',
    beforeEvent: 'Before event',
    afterEvent: 'After event',
    slopeShift: 'Slope shift',
    disclaimer:
      'Mathematical trend summary from your uploaded lab reports. Not a clinical diagnosis or medical advice.',
  },
  hi: {
    simpleView: 'सरल दृश्य',
    detailedView: 'विस्तृत दृश्य',
    inRange: 'सामान्य (सुरक्षित)',
    watchClosely: 'ध्यान दें',
    outOfRange: 'सामान्य से बाहर (डॉक्टर से सलाह लें)',
    recorded: 'दर्ज किया गया',
    improved: 'सुधार हो रहा है',
    worsened: 'बढ़ रही है चिंता / गिरावट',
    neutral: 'स्थिर',
    readAloud: 'सुनें',
    stopReading: 'रोकें',
    showMath: 'गणित और आँकड़े देखें',
    hideMath: 'गणित और आँकड़े छिपाएँ',
    switchToDetailed: 'पूरा विस्तृत दृश्य खोलें',
    healthyZone: 'सुरक्षित सीमा',
    noRefRange: 'इस रिपोर्ट में सामान्य सीमा नहीं दी गई है।',
    latestReading: 'ताज़ा रिपोर्ट मान',
    selectTest: 'टेस्ट चुनें',
    singleReadingNote: 'अभी केवल 1 रिपोर्ट दर्ज है। समय के साथ बदलाव देखने के लिए एक और रिपोर्ट अपलोड करें।',
    speechUnsupported: 'इस ब्राउज़र में पढ़कर सुनाने की सुविधा उपलब्ध नहीं है।',
    noHindiVoice: 'इस डिवाइस पर हिन्दी आवाज़ उपलब्ध नहीं मिली। ब्राउज़र सामान्य आवाज़ का उपयोग करने की कोशिश करेगा।',
    trendRate: 'मासिक बदलाव',
    forecast3m: '3 माह बाद अनुमान',
    fitR2: 'फिट (R²)',
    beforeEvent: 'घटना से पहले',
    afterEvent: 'घटना के बाद',
    slopeShift: 'रफ़्तार में बदलाव',
    disclaimer:
      'यह आपकी अपलोड की गई लैब रिपोर्ट का गणितीय सारांश है। यह डॉक्टरी निदान या चिकित्सीय सलाह नहीं है।',
  },
};

export function t(key, lang = 'en') {
  const dict = DICTIONARY[lang] || DICTIONARY.en;
  if (Object.prototype.hasOwnProperty.call(dict, key)) {
    return dict[key];
  }
  if (Object.prototype.hasOwnProperty.call(DICTIONARY.en, key)) {
    return DICTIONARY.en[key];
  }
  return key;
}

function toFinite(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function formatRangeText(minNormal, maxNormal, unit) {
  const min = toFinite(minNormal);
  const max = toFinite(maxNormal);
  const suffix = unit ? ` ${unit}` : '';
  if (min !== null && max !== null) return `${min}–${max}${suffix}`;
  if (min !== null) return `≥ ${min}${suffix}`;
  if (max !== null) return `≤ ${max}${suffix}`;
  return '';
}

/**
 * Builds localized, plain-language summary text suitable for older adults and
 * Web Speech API read-aloud.
 *
 * @param {{
 *   biomarker: string,
 *   latest: { value: number, unit?: string, date?: string } | null,
 *   refRange?: { min?: number | null, max?: number | null, minNormal?: number | null, maxNormal?: number | null } | null,
 *   trend?: { direction?: string, ratePerMonth?: number, rSquared?: number, forecastValue?: number, thresholdAlert?: object | null } | null,
 *   impact?: { status?: string, outcome?: string, eventTitle?: string, preSlopePerMonth?: number, postSlopePerMonth?: number, slopeDelta?: number } | null,
 *   lang?: 'en' | 'hi'
 * }} params
 */
export function buildPlainSummary({
  biomarker,
  latest,
  refRange = null,
  trend = null,
  impact = null,
  lang = 'en',
}) {
  const isHi = lang === 'hi';
  const name = biomarker || (isHi ? 'यह टेस्ट' : 'This test');
  const val = toFinite(latest?.value);
  const unit = latest?.unit ? ` ${latest.unit}` : '';
  const min = toFinite(refRange?.min ?? refRange?.minNormal);
  const max = toFinite(refRange?.max ?? refRange?.maxNormal);
  const hasMin = min !== null;
  const hasMax = max !== null;
  const rangeStr = formatRangeText(min, max, latest?.unit || '');

  const disclaimer = t('disclaimer', lang);

  if (val === null) {
    return {
      statusKey: 'recorded',
      headline: isHi ? `${name} का कोई मान उपलब्ध नहीं है।` : `No reading available for ${name}.`,
      body: t('noRefRange', lang),
      impactLine: null,
      spokenText: `${name}. ${disclaimer}`,
      disclaimer,
    };
  }

  const isLow = hasMin && val < min;
  const isHigh = hasMax && val > max;
  const hasRef = hasMin || hasMax;

  let statusKey = 'recorded';
  if (hasRef) {
    if (isLow || isHigh) {
      statusKey = 'outOfRange';
    } else if (trend?.thresholdAlert?.type === 'drift_warning') {
      statusKey = 'watchClosely';
    } else {
      statusKey = 'inRange';
    }
  }

  let headline = '';
  let body = '';

  if (statusKey === 'outOfRange') {
    const alert = trend?.thresholdAlert;
    const isRecovering = alert?.type === 'recovery_eta';

    if (isHi) {
      const boundText = isHigh ? 'अधिक' : 'कम';
      headline = `आपका ताज़ा ${name} मान ${val}${unit} है, जो सामान्य सीमा से ${boundText} है।`;
      if (isRecovering && Number.isFinite(alert.monthsAway)) {
        body = `अच्छी बात यह है कि इसमें सुधार हो रहा है। मौजूदा रफ़्तार से यह लगभग ${alert.monthsAway} महीनों में सुरक्षित सीमा (${rangeStr}) में आ सकता है।`;
      } else if (trend) {
        const trendWord =
          (isHigh && trend.direction === 'Decreasing') ||
          (isLow && trend.direction === 'Increasing')
            ? 'धीरे-धीरे सुरक्षित सीमा की ओर बढ़ रहा है।'
            : 'अभी भी सामान्य सीमा से बाहर है। कृपया अपने डॉक्टर से सलाह लें।';
        body = `सुरक्षित सीमा ${rangeStr} है। यह मान ${trendWord}`;
      } else {
        body = `सुरक्षित सीमा ${rangeStr} है। कृपया अगली जाँच और सलाह के लिए अपने डॉक्टर से बात करें।`;
      }
    } else {
      const boundText = isHigh ? 'above' : 'below';
      headline = `Your latest ${name} is ${val}${unit}, which is ${boundText} the healthy range.`;
      if (isRecovering && Number.isFinite(alert.monthsAway)) {
        body = `Encouragingly, it is moving back toward normal and could re-enter the healthy zone (${rangeStr}) in about ${alert.monthsAway} months at the current pace.`;
      } else if (trend) {
        const movingBetter =
          (isHigh && trend.direction === 'Decreasing') ||
          (isLow && trend.direction === 'Increasing');
        body = movingBetter
          ? `The healthy zone is ${rangeStr}. Your readings are slowly improving — consider checking in with your doctor on when to retest.`
          : `The healthy zone is ${rangeStr}. It is worth discussing this result and your next steps with your doctor.`;
      } else {
        body = `The healthy zone is ${rangeStr}. Please review this result with your doctor.`;
      }
    }
  } else if (statusKey === 'watchClosely') {
    const alert = trend?.thresholdAlert;
    const months = alert?.monthsAway;
    if (isHi) {
      headline = `आपका ताज़ा ${name} मान ${val}${unit} है, जो अभी सुरक्षित सीमा में है।`;
      const boundaryWord = alert?.boundary === 'upper' ? 'ऊपरी' : 'निचली';
      body = Number.isFinite(months)
        ? `हालाँकि यह धीरे-धीरे ${boundaryWord} सीमा की ओर बढ़ रहा है और लगभग ${months} महीनों में बाहर जा सकता है। इस पर नज़र रखें।`
        : `हालाँकि इसमें धीरे-धीरे बदलाव दिख रहा है। इसे सुरक्षित सीमा (${rangeStr}) में रखने के लिए ध्यान दें।`;
    } else {
      headline = `Your latest ${name} is ${val}${unit}, which is currently inside the healthy zone.`;
      const boundaryWord = alert?.boundary === 'upper' ? 'upper' : 'lower';
      body = Number.isFinite(months)
        ? `However, it is gently drifting toward the ${boundaryWord} limit and could cross it in about ${months} months. Keep an eye on it.`
        : `However, it is gradually drifting toward the edge of the healthy zone (${rangeStr}).`;
    }
  } else if (statusKey === 'inRange') {
    if (isHi) {
      headline = `आपका ताज़ा ${name} मान ${val}${unit} है, जो सुरक्षित सीमा में है।`;
      if (!trend) {
        body = `सुरक्षित सीमा ${rangeStr} है। ${t('singleReadingNote', lang)}`;
      } else if (trend.direction === 'Stable') {
        body = `आपकी रिपोर्टें लगातार सुरक्षित सीमा (${rangeStr}) में स्थिर बनी हुई हैं।`;
      } else {
        body = `सुरक्षित सीमा ${rangeStr} है और अभी कोई चिंताजनक संकेत नहीं दिख रहा है।`;
      }
    } else {
      headline = `Your latest ${name} is ${val}${unit}, which is safely in the healthy zone.`;
      if (!trend) {
        body = `Healthy zone: ${rangeStr}. ${t('singleReadingNote', lang)}`;
      } else if (trend.direction === 'Stable') {
        body = `Your readings have been steady inside the healthy zone (${rangeStr}).`;
      } else {
        body = `The healthy zone is ${rangeStr}, and your latest reading looks reassuring.`;
      }
    }
  } else {
    // Missing reference range
    if (isHi) {
      headline = `आपका ताज़ा ${name} मान ${val}${unit} दर्ज किया गया है।`;
      body = trend
        ? t('noRefRange', lang)
        : `${t('noRefRange', lang)} ${t('singleReadingNote', lang)}`;
    } else {
      headline = `Your latest ${name} reading is ${val}${unit}.`;
      body = trend
        ? t('noRefRange', lang)
        : `${t('noRefRange', lang)} ${t('singleReadingNote', lang)}`;
    }
  }

  let impactLine = null;
  if (impact && impact.status === 'ready' && impact.eventTitle) {
    if (impact.outcome === 'improved') {
      impactLine = isHi
        ? `"${impact.eventTitle}" शुरू करने के बाद सुधार हो रहा है।`
        : `Getting better after starting "${impact.eventTitle}".`;
    } else if (impact.outcome === 'worsened') {
      impactLine = isHi
        ? `"${impact.eventTitle}" के बाद बदलाव उम्मीद से विपरीत है — डॉक्टर से चर्चा करें।`
        : `Readings shifted away from the healthy zone after "${impact.eventTitle}" — consider discussing with your doctor.`;
    } else {
      impactLine = isHi
        ? `"${impact.eventTitle}" के बाद मान लगभग स्थिर रहे हैं।`
        : `Readings stayed mostly steady after "${impact.eventTitle}".`;
    }
  }

  const spokenParts = [t(statusKey, lang), headline, body];
  if (impactLine) spokenParts.push(impactLine);

  return {
    statusKey,
    headline,
    body,
    impactLine,
    spokenText: spokenParts.join(' '),
    disclaimer,
  };
}
