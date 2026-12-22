import { useEffect, useState } from 'react';
import { Calendar, Loader2, Plus, Trash2, X } from 'lucide-react';
import { useToast } from '../context/ToastContext.jsx';
import api, { getApiErrorMessage } from '../services/api.js';

export const EVENT_CATEGORIES = [
  'Medication',
  'Diet/Lifestyle',
  'Illness/Symptom',
  'Other',
];

export const EVENT_CATEGORY_STYLES = {
  Medication: {
    stroke: '#6366f1',
    badgeClass: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    dotClass: 'bg-indigo-500',
    chipBg: '#eef2ff',
    chipBorder: '#c7d2fe',
    chipText: '#4338ca',
  },
  'Diet/Lifestyle': {
    stroke: '#0d9488',
    badgeClass: 'bg-teal-50 text-teal-700 ring-teal-200',
    dotClass: 'bg-teal-500',
    chipBg: '#f0fdfa',
    chipBorder: '#99f6e4',
    chipText: '#0f766e',
  },
  'Illness/Symptom': {
    stroke: '#d97706',
    badgeClass: 'bg-amber-50 text-amber-700 ring-amber-200',
    dotClass: 'bg-amber-500',
    chipBg: '#fffbeb',
    chipBorder: '#fde68a',
    chipText: '#b45309',
  },
  Other: {
    stroke: '#64748b',
    badgeClass: 'bg-slate-100 text-slate-700 ring-slate-200',
    dotClass: 'bg-slate-500',
    chipBg: '#f8fafc',
    chipBorder: '#cbd5e1',
    chipText: '#475569',
  },
};

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatEventDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return 'Unknown date';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function HealthEventsModal({
  isOpen,
  onClose,
  events,
  biomarkers = [],
  onEventCreated,
  onEventDeleted,
}) {
  const { showToast } = useToast();

  const [date, setDate] = useState(getTodayDateString);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Medication');
  const [biomarker, setBiomarker] = useState('ALL');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setFormError('');
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting && !deletingId) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, submitting, deletingId]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const trimmedTitle = title.trim();
    if (!date) {
      setFormError('Please select an event date.');
      return;
    }
    if (!trimmedTitle) {
      setFormError('Please enter a short event title.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/events', {
        date,
        title: trimmedTitle,
        category,
        biomarker: biomarker || 'ALL',
        notes: notes.trim(),
      });
      onEventCreated(data);
      setTitle('');
      setNotes('');
      setCategory('Medication');
      setBiomarker('ALL');
      showToast('Event marker added to your charts.', 'success');
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to save health event.');
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (eventId) => {
    setDeletingId(eventId);
    try {
      await api.delete(`/events/${eventId}`);
      onEventDeleted(eventId);
      showToast('Event marker deleted.', 'success');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Failed to delete health event.'), 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      onClick={() => !submitting && !deletingId && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="health-events-modal-title"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div>
            <h2 id="health-events-modal-title" className="text-lg font-bold text-slate-900">
              Medication &amp; Lifestyle Events
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Annotate your trend charts with dated interventions to correlate lab changes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700"
            aria-label="Close events modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="event-date"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Date <span className="text-rose-500">*</span>
                </label>
                <input
                  id="event-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>

              <div>
                <label
                  htmlFor="event-category"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Category
                </label>
                <select
                  id="event-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                >
                  {EVENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="event-biomarker"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Applies to
              </label>
              <select
                id="event-biomarker"
                value={biomarker}
                onChange={(e) => setBiomarker(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
              >
                <option value="ALL">All Tests</option>
                {biomarkers.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="event-title"
                  className="text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Title <span className="text-rose-500">*</span>
                </label>
                <span className="text-[11px] text-slate-400">{title.length}/60</span>
              </div>
              <input
                id="event-title"
                type="text"
                required
                maxLength={60}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Started Vitamin D 60k IU"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="event-notes"
                  className="text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Notes <span className="font-normal normal-case text-slate-400">(optional)</span>
                </label>
                <span className="text-[11px] text-slate-400">{notes.length}/200</span>
              </div>
              <textarea
                id="event-notes"
                rows={2}
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Dosage, frequency, or brief context..."
                className="w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving event...
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Save Event Marker
                </>
              )}
            </button>
          </form>

          {/* Saved Events List */}
          <div className="mt-6 border-t border-slate-200 pt-5">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Saved Events ({events.length})
            </h3>

            {events.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-400">
                No events recorded yet. Add your first medication or lifestyle milestone above.
              </p>
            ) : (
              <ul className="space-y-2">
                {events.map((ev) => {
                  const style = EVENT_CATEGORY_STYLES[ev.category] || EVENT_CATEGORY_STYLES.Other;
                  return (
                    <li
                      key={ev._id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-slate-50/70 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-slate-800">
                            {ev.title}
                          </span>
                          <span
                            className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${style.badgeClass}`}
                          >
                            {ev.category}
                          </span>
                          <span className="inline-flex shrink-0 items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
                            {!ev.biomarker || ev.biomarker === 'ALL'
                              ? 'All Tests'
                              : ev.biomarker}
                          </span>
                        </div>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                          <Calendar className="h-3 w-3 shrink-0 text-slate-400" />
                          {formatEventDate(ev.date)}
                        </p>
                        {ev.notes && (
                          <p className="mt-1 text-xs leading-snug text-slate-600">{ev.notes}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDelete(ev._id)}
                        disabled={deletingId === ev._id}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                        aria-label={`Delete event ${ev.title}`}
                      >
                        {deletingId === ev._id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-100"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
