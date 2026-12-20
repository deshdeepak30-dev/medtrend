import mongoose from 'mongoose';

const testResultSchema = new mongoose.Schema(
  {
    testName: {
      type: String,
      required: [true, 'Test name is required'],
      trim: true,
    },
    // Preserves the original extracted/submitted label for data lineage.
    // Existing reports saved before normalization will omit this field (read safely as undefined / '').
    rawTestName: {
      type: String,
      trim: true,
      default: '',
    },
    value: {
      type: Number,
      required: [true, 'Test value is required'],
    },
    unit: {
      type: String,
      trim: true,
      default: '',
    },
    minNormal: {
      type: Number,
      default: null,
    },
    maxNormal: {
      type: Number,
      default: null,
    },
  },
  { _id: false }
);

const reportSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    hospitalName: {
      type: String,
      trim: true,
      default: '',
    },
    reportDate: {
      type: Date,
      required: [true, 'Report date is required'],
    },
    tests: {
      type: [testResultSchema],
      default: [],
    },
  },
  { timestamps: true }
);

reportSchema.index({ userId: 1, reportDate: 1 });

export default mongoose.model('Report', reportSchema);
