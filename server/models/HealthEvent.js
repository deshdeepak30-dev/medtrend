import mongoose from 'mongoose';

const EVENT_CATEGORIES = ['Medication', 'Diet/Lifestyle', 'Illness/Symptom', 'Other'];

const healthEventSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  date: {
    type: Date,
    required: [true, 'Event date is required'],
  },
  title: {
    type: String,
    required: [true, 'Event title is required'],
    trim: true,
    maxlength: [60, 'Event title must be 60 characters or fewer'],
  },
  category: {
    type: String,
    enum: EVENT_CATEGORIES,
    default: 'Medication',
  },
  notes: {
    type: String,
    trim: true,
    maxlength: [200, 'Notes must be 200 characters or fewer'],
    default: '',
  },
  biomarker: {
    type: String,
    trim: true,
    default: 'ALL',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

healthEventSchema.index({ userId: 1, date: 1 });

export { EVENT_CATEGORIES };
export default mongoose.model('HealthEvent', healthEventSchema);
