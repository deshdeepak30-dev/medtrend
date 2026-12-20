import { useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  FileImage,
  FileText,
  Hospital,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../context/ToastContext.jsx';
import api, { getApiErrorMessage } from '../services/api.js';

const MAX_FILES = 10;
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function makeId(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toInputValue(val) {
  return val === null || val === undefined ? '' : String(val);
}

function toOptionalNumber(val) {
  if (val === '' || val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export default function UploadReport() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [extractedReports, setExtractedReports] = useState([]);

  const addFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    setErrorBanner('');
    const rejected = [];
    const valid = [];

    for (const file of incoming) {
      if (!ALLOWED_MIME_TYPES.has(file.type)) {
        rejected.push(`${file.name} (unsupported type; use PDF, JPG, or PNG)`);
        continue;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        rejected.push(`${file.name} (exceeds 15 MB limit)`);
        continue;
      }
      valid.push(file);
    }

    setSelectedFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}-${f.size}-${f.lastModified}`));
      const uniqueNew = valid.filter((f) => !existingKeys.has(`${f.name}-${f.size}-${f.lastModified}`));
      const combined = [...prev, ...uniqueNew];

      if (combined.length > MAX_FILES) {
        rejected.push(`Only the first ${MAX_FILES} files were kept (max ${MAX_FILES} per batch).`);
        return combined.slice(0, MAX_FILES);
      }
      return combined;
    });

    if (rejected.length > 0) {
      const message = `Some files were skipped: ${rejected.join(', ')}`;
      setErrorBanner(message);
      showToast(message, 'error', 6000);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleFileInputChange = (e) => {
    addFiles(e.target.files);
    // Reset so selecting the same file again triggers onChange.
    e.target.value = '';
  };

  const removeFile = (index) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const clearFiles = () => {
    setSelectedFiles([]);
    setErrorBanner('');
  };

  const handleExtract = async () => {
    if (selectedFiles.length === 0) {
      showToast('Please select at least one lab report file first.', 'error');
      return;
    }

    setErrorBanner('');
    setExtracting(true);

    try {
      const formData = new FormData();
      selectedFiles.forEach((file) => formData.append('files', file));

      const { data } = await api.post('/reports/extract', formData);

      if (!Array.isArray(data) || data.length === 0) {
        throw new Error('No report data could be extracted from the uploaded files.');
      }

      const editableReports = data.map((report) => ({
        localId: makeId('report'),
        fileName: report.fileName || 'Uploaded Report',
        hospitalName: report.hospitalName || '',
        reportDate: report.reportDate || '',
        tests: Array.isArray(report.tests)
          ? report.tests.map((t) => ({
              localId: makeId('test'),
              testName: t.testName || '',
              value: toInputValue(t.value),
              unit: t.unit || '',
              minNormal: toInputValue(t.minNormal),
              maxNormal: toInputValue(t.maxNormal),
            }))
          : [],
      }));

      setExtractedReports(editableReports);
      showToast(
        `Extracted ${editableReports.length} ${editableReports.length === 1 ? 'report' : 'reports'}. Please review before saving.`,
        'success'
      );
    } catch (err) {
      const message = getApiErrorMessage(err, 'Failed to extract data from the uploaded reports.');
      setErrorBanner(message);
      showToast(message, 'error', 6000);
    } finally {
      setExtracting(false);
    }
  };

  const updateReportField = (reportId, field, value) => {
    setExtractedReports((prev) =>
      prev.map((report) => (report.localId === reportId ? { ...report, [field]: value } : report))
    );
  };

  const removeReport = (reportId) => {
    setExtractedReports((prev) => prev.filter((report) => report.localId !== reportId));
  };

  const updateTestField = (reportId, testId, field, value) => {
    setExtractedReports((prev) =>
      prev.map((report) => {
        if (report.localId !== reportId) return report;
        return {
          ...report,
          tests: report.tests.map((test) =>
            test.localId === testId ? { ...test, [field]: value } : test
          ),
        };
      })
    );
  };

  const deleteTestRow = (reportId, testId) => {
    setExtractedReports((prev) =>
      prev.map((report) => {
        if (report.localId !== reportId) return report;
        return {
          ...report,
          tests: report.tests.filter((test) => test.localId !== testId),
        };
      })
    );
  };

  const addTestRow = (reportId) => {
    setExtractedReports((prev) =>
      prev.map((report) => {
        if (report.localId !== reportId) return report;
        return {
          ...report,
          tests: [
            ...report.tests,
            {
              localId: makeId('test'),
              testName: '',
              value: '',
              unit: '',
              minNormal: '',
              maxNormal: '',
            },
          ],
        };
      })
    );
  };

  const handleSaveAll = async () => {
    setErrorBanner('');

    if (extractedReports.length === 0) {
      showToast('No reports available to save.', 'error');
      return;
    }

    const payload = [];
    for (let i = 0; i < extractedReports.length; i += 1) {
      const report = extractedReports[i];
      const label = report.fileName || `Report ${i + 1}`;

      if (!report.reportDate) {
        const msg = `Please select a Report Date for "${label}".`;
        setErrorBanner(msg);
        showToast(msg, 'error');
        return;
      }

      if (report.tests.length === 0) {
        const msg = `"${label}" has no tests. Add a test row or remove the report.`;
        setErrorBanner(msg);
        showToast(msg, 'error');
        return;
      }

      const cleanedTests = [];
      for (let j = 0; j < report.tests.length; j += 1) {
        const t = report.tests[j];
        if (!t.testName.trim()) {
          const msg = `Row ${j + 1} in "${label}" is missing a Test Name.`;
          setErrorBanner(msg);
          showToast(msg, 'error');
          return;
        }
        const numericValue = Number(t.value);
        if (t.value === '' || !Number.isFinite(numericValue)) {
          const msg = `Test "${t.testName}" in "${label}" must have a valid numeric value.`;
          setErrorBanner(msg);
          showToast(msg, 'error');
          return;
        }
        cleanedTests.push({
          testName: t.testName.trim(),
          value: numericValue,
          unit: t.unit.trim(),
          minNormal: toOptionalNumber(t.minNormal),
          maxNormal: toOptionalNumber(t.maxNormal),
        });
      }

      payload.push({
        hospitalName: report.hospitalName.trim(),
        reportDate: report.reportDate,
        tests: cleanedTests,
      });
    }

    setSaving(true);
    try {
      await api.post('/reports/save', payload);
      showToast(
        `Saved ${payload.length} ${payload.length === 1 ? 'report' : 'reports'} to your dashboard!`,
        'success'
      );
      navigate('/dashboard');
    } catch (err) {
      const message = getApiErrorMessage(err, 'Failed to save reports. Please try again.');
      setErrorBanner(message);
      showToast(message, 'error', 6000);
    } finally {
      setSaving(false);
    }
  };

  const totalTests = extractedReports.reduce((sum, r) => sum + r.tests.length, 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6">
        <p className="text-sm text-slate-500">
          Upload up to 10 PDF or image reports from any hospital or date. Review the AI-extracted
          results before saving them to your longitudinal timeline.
        </p>
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <p className="flex-1">{errorBanner}</p>
          <button
            type="button"
            onClick={() => setErrorBanner('')}
            className="rounded p-0.5 text-rose-500 hover:bg-rose-100 hover:text-rose-700"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Upload Box */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => !extracting && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !extracting) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition ${
            isDragging
              ? 'border-teal-500 bg-teal-50/70'
              : 'border-slate-300 bg-slate-50/70 hover:border-teal-400 hover:bg-teal-50/30'
          } ${extracting ? 'pointer-events-none opacity-60' : ''}`}
        >
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-teal-600 shadow-sm ring-1 ring-slate-200">
            <UploadCloud className="h-7 w-7" />
          </div>
          <p className="text-base font-semibold text-slate-900">
            Drag &amp; drop lab reports here, or{' '}
            <span className="text-teal-600 underline decoration-teal-300 underline-offset-2">
              browse files
            </span>
          </p>
          <p className="mt-1.5 text-sm text-slate-500">
            Supports PDF, JPG, and PNG &bull; Up to {MAX_FILES} files (max 15 MB each)
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
            onChange={handleFileInputChange}
            className="hidden"
          />
        </div>

        {/* Selected Files List */}
        {selectedFiles.length > 0 && (
          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700">
                Selected Files ({selectedFiles.length}/{MAX_FILES})
              </h2>
              <button
                type="button"
                onClick={clearFiles}
                disabled={extracting}
                className="text-xs font-medium text-slate-500 transition hover:text-rose-600 disabled:opacity-50"
              >
                Clear all
              </button>
            </div>

            <ul className="grid gap-2.5 sm:grid-cols-2">
              {selectedFiles.map((file, idx) => {
                const isPdf = file.type === 'application/pdf';
                return (
                  <li
                    key={`${file.name}-${file.size}-${file.lastModified}`}
                    className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        isPdf ? 'bg-rose-100 text-rose-600' : 'bg-sky-100 text-sky-600'
                      }`}
                    >
                      {isPdf ? <FileText className="h-4 w-4" /> : <FileImage className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-800">{file.name}</p>
                      <p className="text-xs text-slate-500">{formatBytes(file.size)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      disabled={extracting}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 disabled:opacity-50"
                      aria-label={`Remove ${file.name}`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                Test names are automatically standardized (e.g., &ldquo;Hb&rdquo; &rarr;
                &ldquo;Hemoglobin&rdquo;).
              </p>
              <button
                type="button"
                onClick={handleExtract}
                disabled={extracting || saving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-500/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {extracting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Extracting with AI...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Extract Data with AI
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {extracting && (
          <div className="mt-5 flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-teal-600" />
            <div>
              <p className="font-semibold">
                Analyzing {selectedFiles.length} {selectedFiles.length === 1 ? 'report' : 'reports'}{' '}
                with Gemini AI...
              </p>
              <p className="text-xs text-teal-700">
                This usually takes a few seconds per file. Please keep this tab open.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Review & Confirm Section */}
      {extractedReports.length > 0 && (
        <section className="mt-10 space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Ready for review
              </div>
              <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                Review &amp; Confirm
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Verify each hospital name, report date, and extracted value below. Edit any cell or
                delete incorrect rows before saving.
              </p>
            </div>
            <p className="text-sm font-medium text-slate-600">
              {extractedReports.length} {extractedReports.length === 1 ? 'report' : 'reports'} &bull;{' '}
              {totalTests} {totalTests === 1 ? 'test' : 'tests'}
            </p>
          </div>

          {extractedReports.map((report, reportIdx) => (
            <div
              key={report.localId}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              {/* Report Header */}
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white">
                      {reportIdx + 1}
                    </span>
                    <span className="text-sm font-semibold text-slate-800">{report.fileName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeReport(report.localId)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove report
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <Hospital className="h-3.5 w-3.5" />
                      Hospital / Lab Name
                    </label>
                    <input
                      type="text"
                      value={report.hospitalName}
                      onChange={(e) =>
                        updateReportField(report.localId, 'hospitalName', e.target.value)
                      }
                      placeholder="e.g., Apollo Diagnostics"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10"
                    />
                  </div>
                  <div>
                    <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <Calendar className="h-3.5 w-3.5" />
                      Report Date <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={report.reportDate}
                      onChange={(e) =>
                        updateReportField(report.localId, 'reportDate', e.target.value)
                      }
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:ring-4 ${
                        report.reportDate
                          ? 'border-slate-300 focus:border-teal-500 focus:ring-teal-500/10'
                          : 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/10'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Editable Tests Table */}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3">Test Name</th>
                      <th className="w-32 px-3 py-3">Value</th>
                      <th className="w-28 px-3 py-3">Unit</th>
                      <th className="w-28 px-3 py-3">Normal Min</th>
                      <th className="w-28 px-3 py-3">Normal Max</th>
                      <th className="w-16 px-4 py-3 text-right">Delete</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.tests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-sm text-slate-400">
                          No tests in this report. Add a row below or remove this report.
                        </td>
                      </tr>
                    ) : (
                      report.tests.map((test) => (
                        <tr key={test.localId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5">
                            <input
                              type="text"
                              value={test.testName}
                              onChange={(e) =>
                                updateTestField(
                                  report.localId,
                                  test.localId,
                                  'testName',
                                  e.target.value
                                )
                              }
                              placeholder="e.g., Hemoglobin"
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              step="any"
                              value={test.value}
                              onChange={(e) =>
                                updateTestField(
                                  report.localId,
                                  test.localId,
                                  'value',
                                  e.target.value
                                )
                              }
                              placeholder="0.0"
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              value={test.unit}
                              onChange={(e) =>
                                updateTestField(
                                  report.localId,
                                  test.localId,
                                  'unit',
                                  e.target.value
                                )
                              }
                              placeholder="g/dL"
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              step="any"
                              value={test.minNormal}
                              onChange={(e) =>
                                updateTestField(
                                  report.localId,
                                  test.localId,
                                  'minNormal',
                                  e.target.value
                                )
                              }
                              placeholder="—"
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              step="any"
                              value={test.maxNormal}
                              onChange={(e) =>
                                updateTestField(
                                  report.localId,
                                  test.localId,
                                  'maxNormal',
                                  e.target.value
                                )
                              }
                              placeholder="—"
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15"
                            />
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => deleteTestRow(report.localId, test.localId)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                              aria-label={`Delete ${test.testName || 'test'} row`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-3">
                <button
                  type="button"
                  onClick={() => addTestRow(report.localId)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add test row
                </button>
              </div>
            </div>
          ))}

          {/* Confirm & Save Action Bar */}
          <div className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
            <p className="text-sm text-slate-600">
              Ready to save{' '}
              <span className="font-semibold text-slate-900">
                {extractedReports.length} {extractedReports.length === 1 ? 'report' : 'reports'}
              </span>{' '}
              containing{' '}
              <span className="font-semibold text-slate-900">
                {totalTests} {totalTests === 1 ? 'test' : 'tests'}
              </span>
              .
            </p>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={saving || extracting}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving reports...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Save All Reports to Dashboard
                </>
              )}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
