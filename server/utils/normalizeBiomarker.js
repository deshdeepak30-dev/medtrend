/**
 * Canonical biomarker alias dictionary mapping normalized keys (lowercase,
 * hyphens/underscores collapsed to single spaces) to MedTrend's standard
 * clinical display names.
 *
 * Keys are kept aligned with EXTRACTION_PROMPT and Dashboard PRIORITY_TESTS
 * so newly normalized records match existing saved reports cleanly.
 */
const CANONICAL_GROUPS = [
  // Hematology
  {
    canonical: 'Hemoglobin',
    aliases: ['hemoglobin', 'hb', 'hgb', 'haemoglobin', 'hgb blood', 'hb total', 'total hemoglobin'],
  },
  {
    canonical: 'WBC',
    aliases: [
      'wbc',
      'tlc',
      'total leucocyte count',
      'total leukocyte count',
      'wbc count',
      'white blood cell',
      'white blood cell count',
      'white blood cells',
      'leukocytes',
      'leucocytes',
    ],
  },
  {
    canonical: 'RBC',
    aliases: [
      'rbc',
      'rbc count',
      'total rbc',
      'total rbc count',
      'red blood cell',
      'red blood cell count',
      'red blood cells',
      'erythrocytes',
    ],
  },
  {
    canonical: 'Platelet Count',
    aliases: ['platelet count', 'platelets', 'platelet', 'plt', 'thrombocytes', 'thrombocyte count'],
  },

  // Metabolic / Diabetes
  {
    canonical: 'HbA1c',
    aliases: [
      'hba1c',
      'glycated hemoglobin',
      'glycated haemoglobin',
      'glycosylated hemoglobin',
      'glycosylated haemoglobin',
      'hemoglobin a1c',
      'haemoglobin a1c',
      'a1c',
    ],
  },
  {
    canonical: 'Fasting Blood Sugar',
    aliases: [
      'fasting blood sugar',
      'fasting blood glucose',
      'fbs',
      'fbg',
      'fasting glucose',
      'glucose fasting',
      'blood sugar fasting',
      'blood glucose fasting',
      'plasma glucose fasting',
      'fasting plasma glucose',
      'fpg',
    ],
  },
  {
    canonical: 'Post-Prandial Blood Sugar',
    aliases: [
      'post prandial blood sugar',
      'post prandial glucose',
      'post prandial blood glucose',
      'ppbs',
      'ppbg',
      'blood sugar pp',
      'glucose pp',
      'glucose post prandial',
      'pp blood sugar',
      'pp blood glucose',
      '2 hour post prandial glucose',
    ],
  },
  {
    canonical: 'Random Blood Sugar',
    aliases: [
      'random blood sugar',
      'random blood glucose',
      'rbs',
      'glucose random',
      'blood sugar random',
      'blood glucose random',
    ],
  },

  // Lipids
  {
    canonical: 'Total Cholesterol',
    aliases: [
      'total cholesterol',
      'cholesterol total',
      'serum cholesterol',
      's. cholesterol',
      's cholesterol',
      'cholesterol',
      'chol',
      'total chol',
    ],
  },
  {
    canonical: 'LDL Cholesterol',
    aliases: [
      'ldl cholesterol',
      'ldl',
      'ldl c',
      'ldl chol',
      'low density lipoprotein',
      'low density lipoprotein cholesterol',
      'direct ldl',
      'serum ldl',
    ],
  },
  {
    canonical: 'HDL Cholesterol',
    aliases: [
      'hdl cholesterol',
      'hdl',
      'hdl c',
      'hdl chol',
      'high density lipoprotein',
      'high density lipoprotein cholesterol',
      'direct hdl',
      'serum hdl',
    ],
  },
  {
    canonical: 'Triglycerides',
    aliases: [
      'triglycerides',
      'triglyceride',
      'tg',
      'trigs',
      'serum triglycerides',
      's. triglycerides',
      's triglycerides',
    ],
  },

  // Thyroid
  {
    canonical: 'TSH',
    aliases: [
      'tsh',
      'serum tsh',
      's. tsh',
      's tsh',
      'thyroid stimulating hormone',
      'tsh ultrasensitive',
      'ultrasensitive tsh',
      'tsh 3rd generation',
    ],
  },
  {
    canonical: 'Free T3',
    aliases: [
      'free t3',
      'ft3',
      'f t3',
      'free triiodothyronine',
      'triiodothyronine free',
      'serum free t3',
    ],
  },
  {
    canonical: 'Free T4',
    aliases: [
      'free t4',
      'ft4',
      'f t4',
      'free thyroxine',
      'thyroxine free',
      'serum free t4',
    ],
  },

  // Liver, Kidney & Vitamins
  {
    canonical: 'Creatinine',
    aliases: [
      'creatinine',
      's. creatinine',
      's creatinine',
      'serum creatinine',
      'cr',
      'creat',
    ],
  },
  {
    canonical: 'Uric Acid',
    aliases: [
      'uric acid',
      'serum uric acid',
      's. uric acid',
      's uric acid',
      'urate',
    ],
  },
  {
    canonical: 'Vitamin D',
    aliases: [
      'vitamin d',
      'vit d',
      '25 oh vitamin d',
      '25 oh vit d',
      '25 hydroxy vitamin d',
      '25 hydroxyvitamin d',
      'vitamin d total',
      'vitamin d 25 hydroxy',
      '25 oh d',
      '25 ohd',
      'cholecalciferol',
    ],
  },
  {
    canonical: 'Vitamin B12',
    aliases: [
      'vitamin b12',
      'vit b12',
      'b12',
      'cobalamin',
      'cyanocobalamin',
      'serum vitamin b12',
      's. vitamin b12',
      's vitamin b12',
    ],
  },
];

function canonicalizeKey(input) {
  return input
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripParentheticalNotes(input) {
  return input.replace(/\([^)]*\)/g, ' ');
}

const BIOMARKER_ALIASES = Object.freeze(
  CANONICAL_GROUPS.reduce((acc, group) => {
    for (const alias of group.aliases) {
      acc[canonicalizeKey(alias)] = group.canonical;
    }
    return acc;
  }, {})
);

/**
 * Normalizes a raw lab test label to MedTrend's canonical biomarker name.
 *
 * Matching strategy:
 * 1. Lowercase, normalize hyphens/underscores to spaces, collapse whitespace.
 * 2. Check exact alias dictionary lookup.
 * 3. If unmatched, strip parenthetical method/sample notes (e.g. "(Colorimetric)")
 *    and retry lookup.
 * 4. Fall back to the neatly trimmed original string (with collapsed whitespace).
 *
 * @param {string} rawName
 * @returns {string}
 */
export function normalizeBiomarkerName(rawName) {
  if (typeof rawName !== 'string') return '';
  const trimmed = rawName.replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';

  const exactKey = canonicalizeKey(trimmed);
  if (Object.prototype.hasOwnProperty.call(BIOMARKER_ALIASES, exactKey)) {
    return BIOMARKER_ALIASES[exactKey];
  }

  const strippedKey = canonicalizeKey(stripParentheticalNotes(trimmed));
  if (strippedKey && Object.prototype.hasOwnProperty.call(BIOMARKER_ALIASES, strippedKey)) {
    return BIOMARKER_ALIASES[strippedKey];
  }

  return trimmed;
}

export { BIOMARKER_ALIASES };
