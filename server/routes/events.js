import express from 'express';
import mongoose from 'mongoose';
import authMiddleware from '../middleware/authMiddleware.js';
import HealthEvent, { EVENT_CATEGORIES } from '../models/HealthEvent.js';

const router = express.Router();

function formatDateOnly(date) {
  if (!date) return '';
  const d = date instanceof Date ? date : new Date(date);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

function serializeEvent(event) {
  return {
    _id: event._id,
    date: formatDateOnly(event.date),
    title: event.title,
    category: event.category,
    notes: event.notes || '',
    biomarker: event.biomarker || 'ALL',
    createdAt: event.createdAt,
  };
}

// Protect all event routes
router.use(authMiddleware);

// GET /api/events — fetch logged-in user's events sorted chronologically (date: 1)
router.get('/', async (req, res) => {
  try {
    const events = await HealthEvent.find({ userId: req.user.id })
      .sort({ date: 1, createdAt: 1 })
      .lean();

    return res.status(200).json(events.map(serializeEvent));
  } catch (err) {
    console.error('Get events error:', err);
    return res.status(500).json({ message: 'Failed to retrieve health events.' });
  }
});

// POST /api/events — validate and save a new event for req.user.id
router.post('/', async (req, res) => {
  try {
    const { date, title, category, notes, biomarker } = req.body ?? {};

    if (!date) {
      return res.status(400).json({ message: 'Event date is required.' });
    }
    const parsedDate = new Date(date);
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ message: 'Event date is invalid.' });
    }

    const cleanedTitle = typeof title === 'string' ? title.trim() : '';
    if (!cleanedTitle) {
      return res.status(400).json({ message: 'Event title is required.' });
    }
    if (cleanedTitle.length > 60) {
      return res.status(400).json({ message: 'Event title must be 60 characters or fewer.' });
    }

    const cleanedCategory =
      category === undefined || category === null || category === ''
        ? 'Medication'
        : String(category).trim();
    if (!EVENT_CATEGORIES.includes(cleanedCategory)) {
      return res.status(400).json({
        message: `Category must be one of: ${EVENT_CATEGORIES.join(', ')}.`,
      });
    }

    const cleanedNotes = typeof notes === 'string' ? notes.trim() : '';
    if (cleanedNotes.length > 200) {
      return res.status(400).json({ message: 'Notes must be 200 characters or fewer.' });
    }

    const cleanedBiomarker =
      typeof biomarker === 'string' && biomarker.trim() !== '' ? biomarker.trim() : 'ALL';

    const created = await HealthEvent.create({
      userId: req.user.id,
      date: parsedDate,
      title: cleanedTitle,
      category: cleanedCategory,
      notes: cleanedNotes,
      biomarker: cleanedBiomarker,
    });

    return res.status(201).json(serializeEvent(created));
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    console.error('Create event error:', err);
    return res.status(500).json({ message: 'Failed to create health event.' });
  }
});

// DELETE /api/events/:id — delete an event scoped to req.user.id
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid event ID.' });
    }

    const deleted = await HealthEvent.findOneAndDelete({
      _id: id,
      userId: req.user.id,
    });

    if (!deleted) {
      return res.status(404).json({ message: 'Event not found.' });
    }

    return res.status(200).json({
      message: 'Event deleted successfully.',
      id: deleted._id,
    });
  } catch (err) {
    console.error('Delete event error:', err);
    return res.status(500).json({ message: 'Failed to delete health event.' });
  }
});

export default router;
