import express from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import authMiddleware from '../middleware/authMiddleware.js';
import Report from '../models/Report.js';
import {
  ALLOWED_MIME_TYPES,
  extractReportData,
  generateTrendInsights,
} from '../services/geminiExtractor.js';
import { normalizeBiomarkerName } from '../utils/normalizeBiomarker.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB per file
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `Unsupported file type "${file.mimetype}" for "${file.originalname}". Only PDF, JPEG, and PNG files are allowed.`
        )
      );
    }
  },
});

function handleUpload(req, res, next) {
  upload.array('files', 10)(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ message: `Upload error: ${err.message}` });
    }
    return res.status(400).json({ message: err.message || 'Invalid file upload.' });
  });
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatDateOnly(date) {
  if (!date) return '';
  const d = date instanceof Date ? date : new Date(date);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

// Protect all report routes
router.use(authMiddleware);

// POST /api/reports/extract
// Accepts up to 10 files (field name: "files"), extracts data via Gemini, does NOT save to DB.
router.post('/extract', handleUpload, async (req, res) => {
  try {
    const files = req.files;
    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ message: 'Please upload at least one PDF or image file.' });
    }

    const extractedReports = await Promise.all(
      files.map(async (file) => {
        const data = await extractReportData(file.buffer, file.mimetype);
        return {
          fileName: file.originalname,
          ...data,
        };
      })
    );

    return res.status(200).json(extractedReports);
  } catch (err) {
    console.error('Report extraction error:', err);
    return res.status(500).json({ message: err.message || 'Failed to extract report data.' });
  }
});

// POST /api/reports/save
// Accepts an array of confirmed reports (or { reports: [...] }) and saves them for the logged-in user.
router.post('/save', async (req, res) => {
  try {
    const incoming = Array.isArray(req.body) ? req.body : req.body?.reports;

    if (!Array.isArray(incoming) || incoming.length === 0) {
      return res.status(400).json({ message: 'Request must include a non-empty array of reports.' });
    }

    const docsToInsert = [];

    for (let i = 0; i < incoming.length; i += 1) {
      const report = incoming[i];
      if (!report || typeof report !== 'object') {
        return res.status(400).json({ message: `Report at index ${i} must be an object.` });
      }

      const parsedDate = new Date(report.reportDate);
      if (!report.reportDate || Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ message: `Report at index ${i} has an invalid or missing reportDate.` });
      }

      if (!Array.isArray(report.tests) || report.tests.length === 0) {
        return res.status(400).json({ message: `Report at index ${i} must contain at least one test.` });
      }

      const cleanedTests = [];
      for (let j = 0; j < report.tests.length; j += 1) {
        const t = report.tests[j];
        if (!t || typeof t.testName !== 'string' || t.testName.trim() === '') {
          return res.status(400).json({
            message: `Test at index ${j} in report ${i} is missing a valid testName.`,
          });
        }

        const value = Number(t.value);
        if (t.value === '' || t.value === null || t.value === undefined || !Number.isFinite(value)) {
          return res.status(400).json({
            message: `Test "${t.testName}" in report ${i} must have a numeric value.`,
          });
        }

        const minNormal =
          t.minNormal === null || t.minNormal === undefined || t.minNormal === ''
            ? null
            : Number(t.minNormal);
        const maxNormal =
          t.maxNormal === null || t.maxNormal === undefined || t.maxNormal === ''
            ? null
            : Number(t.maxNormal);

        const incomingTestName = t.testName.trim();
        const rawTestName =
          typeof t.rawTestName === 'string' && t.rawTestName.trim() !== ''
            ? t.rawTestName.trim()
            : incomingTestName;

        cleanedTests.push({
          testName: normalizeBiomarkerName(incomingTestName),
          rawTestName,
          value,
          unit: typeof t.unit === 'string' ? t.unit.trim() : '',
          minNormal: Number.isFinite(minNormal) ? minNormal : null,
          maxNormal: Number.isFinite(maxNormal) ? maxNormal : null,
        });
      }

      docsToInsert.push({
        userId: req.user.id,
        hospitalName: typeof report.hospitalName === 'string' ? report.hospitalName.trim() : '',
        reportDate: parsedDate,
        tests: cleanedTests,
      });
    }

    const saved = await Report.insertMany(docsToInsert);
    return res.status(201).json(saved);
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    console.error('Report save error:', err);
    return res.status(500).json({ message: 'Failed to save reports.' });
  }
});

// GET /api/reports/tests
// Returns unique test names for the logged-in user with latest value, unit, minNormal, maxNormal, and reportDate.
// Read-time safety: legacy reports saved before biomarker normalization have no `rawTestName` and keep their
// original `testName` untouched (no automatic DB migration/mutation). Existing documents continue to group
// case-insensitively by `testName` without throwing.
router.get('/tests', async (req, res) => {
  try {
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);

    const results = await Report.aggregate([
      { $match: { userId: userObjectId } },
      { $unwind: '$tests' },
      { $sort: { reportDate: -1, createdAt: -1 } },
      {
        $group: {
          _id: { $toLower: '$tests.testName' },
          testName: { $first: '$tests.testName' },
          value: { $first: '$tests.value' },
          unit: { $first: '$tests.unit' },
          minNormal: { $first: '$tests.minNormal' },
          maxNormal: { $first: '$tests.maxNormal' },
          reportDate: { $first: '$reportDate' },
        },
      },
      { $sort: { testName: 1 } },
      {
        $project: {
          _id: 0,
          testName: 1,
          value: 1,
          unit: 1,
          minNormal: 1,
          maxNormal: 1,
          reportDate: 1,
        },
      },
    ]);

    return res.status(200).json(
      results.map((item) => ({
        ...item,
        reportDate: formatDateOnly(item.reportDate),
      }))
    );
  } catch (err) {
    console.error('Get tests error:', err);
    return res.status(500).json({ message: 'Failed to retrieve tests.' });
  }
});

// GET /api/reports/trends/:testName
// Returns chronological data points (oldest to newest) for a given test name for the logged-in user.
router.get('/trends/:testName', async (req, res) => {
  try {
    const testName = decodeURIComponent(req.params.testName || '').trim();
    if (!testName) {
      return res.status(400).json({ message: 'Test name is required.' });
    }

    const userObjectId = new mongoose.Types.ObjectId(req.user.id);
    const nameMatcher = new RegExp(`^${escapeRegex(testName)}$`, 'i');

    const points = await Report.aggregate([
      { $match: { userId: userObjectId } },
      { $unwind: '$tests' },
      { $match: { 'tests.testName': nameMatcher } },
      { $sort: { reportDate: 1, createdAt: 1 } },
      {
        $project: {
          _id: 0,
          date: '$reportDate',
          value: '$tests.value',
          unit: '$tests.unit',
          hospitalName: '$hospitalName',
          minNormal: '$tests.minNormal',
          maxNormal: '$tests.maxNormal',
        },
      },
    ]);

    return res.status(200).json(
      points.map((pt) => ({
        ...pt,
        date: formatDateOnly(pt.date),
      }))
    );
  } catch (err) {
    console.error('Get trends error:', err);
    return res.status(500).json({ message: 'Failed to retrieve test trends.' });
  }
});

// POST /api/reports/insights
// Groups the logged-in user's saved test readings chronologically and asks Gemini for a 3-bullet summary.
router.post('/insights', async (req, res) => {
  try {
    const reports = await Report.find({ userId: req.user.id })
      .sort({ reportDate: 1, createdAt: 1 })
      .lean();

    if (!reports.length) {
      return res.status(400).json({
        message: 'Upload at least one lab report before generating AI trend insights.',
      });
    }

    const grouped = new Map();

    for (const report of reports) {
      const dateStr = formatDateOnly(report.reportDate);
      if (!Array.isArray(report.tests)) continue;

      for (const t of report.tests) {
        if (!t || typeof t.testName !== 'string' || !t.testName.trim()) continue;
        const numericVal = Number(t.value);
        if (!Number.isFinite(numericVal)) continue;

        const key = t.testName.trim().toLowerCase();
        if (!grouped.has(key)) {
          grouped.set(key, {
            testName: t.testName.trim(),
            unit: typeof t.unit === 'string' ? t.unit.trim() : '',
            minNormal: t.minNormal ?? null,
            maxNormal: t.maxNormal ?? null,
            history: [],
          });
        }

        const entry = grouped.get(key);
        entry.testName = t.testName.trim();
        if (t.unit) entry.unit = t.unit.trim();
        if (t.minNormal !== null && t.minNormal !== undefined) entry.minNormal = t.minNormal;
        if (t.maxNormal !== null && t.maxNormal !== undefined) entry.maxNormal = t.maxNormal;
        entry.history.push({ date: dateStr, value: numericVal });
      }
    }

    const testSummaries = Array.from(grouped.values());
    if (testSummaries.length === 0) {
      return res.status(400).json({
        message: 'No numeric lab test readings found to analyze.',
      });
    }

    const insights = await generateTrendInsights(testSummaries);
    return res.status(200).json(insights);
  } catch (err) {
    console.error('Trend insights error:', err);
    return res.status(500).json({
      message: err.message || 'Failed to generate AI trend insights.',
    });
  }
});

// GET /api/reports
// Returns all saved reports for the logged-in user, newest first, including test count and rows.
router.get('/', async (req, res) => {
  try {
    const reports = await Report.find({ userId: req.user.id })
      .sort({ reportDate: -1, createdAt: -1 })
      .lean();

    const formatted = reports.map((report) => ({
      _id: report._id,
      hospitalName: report.hospitalName || '',
      reportDate: formatDateOnly(report.reportDate),
      testCount: Array.isArray(report.tests) ? report.tests.length : 0,
      tests: Array.isArray(report.tests)
        ? report.tests.map((t) => ({
            ...t,
            // Read-time fallback so legacy records saved before normalization still expose a predictable lineage field.
            rawTestName: t.rawTestName || t.testName || '',
          }))
        : [],
      createdAt: report.createdAt,
    }));

    return res.status(200).json(formatted);
  } catch (err) {
    console.error('Get reports error:', err);
    return res.status(500).json({ message: 'Failed to retrieve saved reports.' });
  }
});

// DELETE /api/reports/:id
// Deletes a report (and its embedded test readings) owned by the logged-in user.
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid report ID.' });
    }

    const deleted = await Report.findOneAndDelete({
      _id: id,
      userId: req.user.id,
    });

    if (!deleted) {
      return res.status(404).json({ message: 'Report not found.' });
    }

    return res.status(200).json({
      message: 'Report deleted successfully.',
      id: deleted._id,
    });
  } catch (err) {
    console.error('Delete report error:', err);
    return res.status(500).json({ message: 'Failed to delete report.' });
  }
});

export default router;
