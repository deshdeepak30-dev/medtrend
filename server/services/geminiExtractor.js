import { GoogleGenAI, Type } from '@google/genai';
import { normalizeBiomarkerName } from '../utils/normalizeBiomarker.js';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

const MODEL_NAME = 'gemini-3.5-flash-lite';
const FALLBACK_MODELS = ['gemini-4-hydrogen', 'gemini-3.8-flash'];
const MAX_RETRIES = 1;
const RETRY_DELAY_MS = 500;

const EXTRACTION_PROMPT = `You are a medical lab report parser. Extract structured lab test data from the attached medical report (PDF or image).

Rules:
1. Extract "hospitalName" (the hospital, clinic, or diagnostic laboratory name; return "" if not found).
2. Extract "reportDate" in strict YYYY-MM-DD format (prefer the sample collection or report date; return "" if not found).
3. Extract every quantitative lab test result into "tests":
   - "testName": Standardize common abbreviations and synonyms to their full standard clinical names. Examples:
     * "Hb", "HGB", "Haemoglobin" -> "Hemoglobin"
     * "FBS", "Fasting Glucose", "Glucose Fasting" -> "Fasting Blood Sugar"
     * "PPBS", "Post Prandial Blood Sugar" -> "Post-Prandial Blood Sugar"
     * "RBS" -> "Random Blood Sugar"
     * "HbA1c", "Glycated Hemoglobin", "A1C" -> "HbA1c"
     * "TLC", "WBC Count", "Total Leukocyte Count" -> "WBC"
     * "RBC Count", "Total RBC" -> "RBC"
     * "PLT", "Platelets" -> "Platelet Count"
     * "Chol", "Total Chol" -> "Total Cholesterol"
     * "TG", "Trigs" -> "Triglycerides"
     * "LDL-C" -> "LDL Cholesterol"
     * "HDL-C" -> "HDL Cholesterol"
     * "SGPT", "ALT (SGPT)" -> "ALT (SGPT)"
     * "SGOT", "AST (SGOT)" -> "AST (SGOT)"
     * "Cr", "S. Creatinine", "Serum Creatinine" -> "Creatinine"
     * "Vit D", "25-OH Vitamin D" -> "Vitamin D"
     * "Vit B12", "Cobalamin" -> "Vitamin B12"
     * "Thyroid Stimulating Hormone" -> "TSH"
   - "value": Numeric value ONLY (no units, no symbols like "<", ">", or commas). Skip purely qualitative/text-only tests (e.g., "Negative", "Trace", "Normal").
   - "unit": Unit string exactly as reported (e.g., "g/dL", "mg/dL", "10^3/uL", "%"), or "" if absent.
   - "minNormal": Lower bound of the reference range as a number, or null if not specified (e.g., for "< 200", minNormal is null and maxNormal is 200).
   - "maxNormal": Upper bound of the reference range as a number, or null if not specified (e.g., for "> 40", minNormal is 40 and maxNormal is null).
4. Do not invent or guess values that are not present in the document. Return only valid JSON matching the schema.`;

const reportResponseSchema = {
  type: Type.OBJECT,
  properties: {
    hospitalName: {
      type: Type.STRING,
      description: 'Hospital, clinic, or laboratory name, or empty string if missing.',
    },
    reportDate: {
      type: Type.STRING,
      description: 'Report or collection date in YYYY-MM-DD format, or empty string if missing.',
    },
    tests: {
      type: Type.ARRAY,
      description: 'List of extracted quantitative lab test results.',
      items: {
        type: Type.OBJECT,
        properties: {
          testName: {
            type: Type.STRING,
            description: 'Standardized lab test name.',
          },
          value: {
            type: Type.NUMBER,
            description: 'Numeric test result value only.',
          },
          unit: {
            type: Type.STRING,
            description: 'Unit of measurement, or empty string if missing.',
          },
          minNormal: {
            type: Type.NUMBER,
            nullable: true,
            description: 'Lower bound of reference range, or null if unavailable.',
          },
          maxNormal: {
            type: Type.NUMBER,
            nullable: true,
            description: 'Upper bound of reference range, or null if unavailable.',
          },
        },
        required: ['testName', 'value', 'unit', 'minNormal', 'maxNormal'],
        propertyOrdering: ['testName', 'value', 'unit', 'minNormal', 'maxNormal'],
      },
    },
  },
  required: ['hospitalName', 'reportDate', 'tests'],
  propertyOrdering: ['hospitalName', 'reportDate', 'tests'],
};

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not set.');
  }
  return new GoogleGenAI({ apiKey });
}

function toFiniteNumberOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isNotFoundError(err) {
  if (!err) return false;
  const numericCodes = [err.status, err.statusCode, err.code, err.error?.code];
  if (numericCodes.some((c) => Number(c) === 404)) {
    return true;
  }

  const textStatus = [err.code, err.error?.status, err.statusText]
    .filter((v) => typeof v === 'string')
    .join(' ');
  const message = typeof err.message === 'string' ? err.message : '';
  return /\b(404|NOT_FOUND)\b|model .* not found|is not found/i.test(`${textStatus} ${message}`);
}

function isRetryableError(err) {
  if (!err) return false;
  if (isNotFoundError(err)) return true;

  const numericCodes = [err.status, err.statusCode, err.code, err.error?.code];
  if (numericCodes.some((c) => Number(c) === 503 || Number(c) === 429)) {
    return true;
  }

  const textStatus = [err.code, err.error?.status, err.statusText]
    .filter((v) => typeof v === 'string')
    .join(' ');
  const message = typeof err.message === 'string' ? err.message : '';
  const combined = `${textStatus} ${message}`;

  return /\b(503|429|UNAVAILABLE|RESOURCE_EXHAUSTED)\b|rate[\s-]?limit|too many requests/i.test(
    combined
  );
}

async function generateWithRetryAndFallback(ai, contents, config) {
  const modelSequence = [MODEL_NAME, ...FALLBACK_MODELS];
  let lastError;

  for (let m = 0; m < modelSequence.length; m += 1) {
    const model = modelSequence[m];
    const retriesForModel = MAX_RETRIES;

    for (let attempt = 0; attempt <= retriesForModel; attempt += 1) {
      try {
        return await ai.models.generateContent({ model, contents, config });
      } catch (err) {
        lastError = err;
        if (!isRetryableError(err)) {
          throw err;
        }

        const notFound = isNotFoundError(err);
        const hasMoreRetries = !notFound && attempt < retriesForModel;
        if (hasMoreRetries) {
          console.warn(
            `Gemini model "${model}" returned a transient error (${err.status || err.code || '503/429'}). ` +
              `Retrying in ${RETRY_DELAY_MS}ms (attempt ${attempt + 1}/${MAX_RETRIES})...`
          );
          await sleep(RETRY_DELAY_MS);
        } else if (m < modelSequence.length - 1) {
          console.warn(
            `Gemini model "${model}" ${notFound ? 'returned 404 NOT_FOUND' : `unavailable after ${attempt + 1} attempt(s)`}. ` +
              `Falling back to "${modelSequence[m + 1]}"...`
          );
          break;
        }
      }
    }
  }

  throw lastError;
}

/**
 * Extracts structured lab report data from a PDF or image buffer using Gemini.
 *
 * @param {Buffer} fileBuffer - Raw file bytes.
 * @param {string} mimeType - One of 'application/pdf', 'image/jpeg', 'image/png'.
 * @returns {Promise<{ hospitalName: string, reportDate: string, tests: Array<{ testName: string, value: number, unit: string, minNormal: number|null, maxNormal: number|null }> }>}
 */
export async function extractReportData(fileBuffer, mimeType) {
  if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
    throw new Error('Invalid or empty file buffer.');
  }

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error(
      `Unsupported MIME type "${mimeType}". Allowed types: ${Array.from(ALLOWED_MIME_TYPES).join(', ')}.`
    );
  }

  const ai = getClient();

  const response = await generateWithRetryAndFallback(
    ai,
    [
      {
        inlineData: {
          mimeType,
          data: fileBuffer.toString('base64'),
        },
      },
      { text: EXTRACTION_PROMPT },
    ],
    {
      responseMimeType: 'application/json',
      responseSchema: reportResponseSchema,
    }
  );

  const rawText = response.text;
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned malformed JSON.');
  }

  const normalizedTests = Array.isArray(parsed.tests)
    ? parsed.tests
        .filter((t) => t && typeof t.testName === 'string' && t.testName.trim() !== '')
        .map((t) => {
          const value = Number(t.value);
          if (!Number.isFinite(value)) return null;
          const rawTestName = t.testName.trim();
          return {
            testName: normalizeBiomarkerName(rawTestName),
            rawTestName,
            value,
            unit: typeof t.unit === 'string' ? t.unit.trim() : '',
            minNormal: toFiniteNumberOrNull(t.minNormal),
            maxNormal: toFiniteNumberOrNull(t.maxNormal),
          };
        })
        .filter(Boolean)
    : [];

  return {
    hospitalName: typeof parsed.hospitalName === 'string' ? parsed.hospitalName.trim() : '',
    reportDate: typeof parsed.reportDate === 'string' ? parsed.reportDate.trim() : '',
    tests: normalizedTests,
  };
}

const INSIGHTS_PROMPT = `You are a helpful health-data summarizer. Given a patient's longitudinal medical lab test history as JSON, write a concise 3-bullet plain-English summary covering:
1. Bullet 1 (What improved): Highlight lab values that moved closer to or into the healthy reference range over time. If most tests only have a single reading, note that more reports over time will reveal trends.
2. Bullet 2 (What is stable/normal): Summarize key tests that remain consistently within their normal reference ranges.
3. Bullet 3 (What still needs attention): Flag values that remain out of range, worsened over time, or warrant discussing with a clinician. If all values look normal, clearly say so.

Rules:
- Return exactly 3 short, friendly, plain-English bullet strings (1–2 sentences each).
- Do NOT diagnose medical conditions or prescribe treatments.
- Mention specific test names and key numbers/units only from the provided JSON; never invent values.
- Do NOT include bullet symbols (•, -) or numbering prefixes like "1." inside the strings.`;

const insightsResponseSchema = {
  type: Type.OBJECT,
  properties: {
    bullets: {
      type: Type.ARRAY,
      description:
        'Exactly 3 concise plain-English bullet points: [what improved, what is stable/normal, what still needs attention].',
      items: {
        type: Type.STRING,
      },
    },
  },
  required: ['bullets'],
  propertyOrdering: ['bullets'],
};

/**
 * Generates a concise 3-bullet plain-English longitudinal trend summary via Gemini.
 *
 * @param {Array<{ testName: string, unit: string, minNormal: number|null, maxNormal: number|null, history: Array<{ date: string, value: number }> }>} testSummaries
 * @returns {Promise<{ bullets: [string, string, string] }>}
 */
export async function generateTrendInsights(testSummaries) {
  if (!Array.isArray(testSummaries) || testSummaries.length === 0) {
    throw new Error('No lab test readings available to analyze.');
  }

  const ai = getClient();
  const response = await generateWithRetryAndFallback(
    ai,
    [
      { text: INSIGHTS_PROMPT },
      { text: `Patient lab history JSON:\n${JSON.stringify(testSummaries)}` },
    ],
    {
      responseMimeType: 'application/json',
      responseSchema: insightsResponseSchema,
    }
  );

  const rawText = response.text;
  if (!rawText) {
    throw new Error('Gemini returned an empty insights response.');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned malformed JSON for insights.');
  }

  const cleaned = Array.isArray(parsed.bullets)
    ? parsed.bullets
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
    : [];

  if (cleaned.length === 0) {
    throw new Error('Gemini did not return any insight bullet points.');
  }

  const defaults = [
    'Upload additional reports over time to reveal clearer improvement trends.',
    'Other recorded markers appear stable based on available reference ranges.',
    'Review any out-of-range or missing reference values with your healthcare provider.',
  ];

  const bullets = [0, 1, 2].map((idx) => cleaned[idx] || defaults[idx]);
  return { bullets };
}

export {
  ALLOWED_MIME_TYPES,
  FALLBACK_MODELS,
  MAX_RETRIES,
  MODEL_NAME,
  RETRY_DELAY_MS,
  generateWithRetryAndFallback,
  getClient,
  isNotFoundError,
  isRetryableError,
};
