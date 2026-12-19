import mongoose, { Schema, Document } from 'mongoose';
import { ATTEMPT_STATUS } from '../constants';

export interface IClientEvent {
  event: string;
  timestamp: Date;
  details?: string;
}

export interface IProgrammingDraft {
  questionId: mongoose.Types.ObjectId;
  language: string;
  sourceCode: string;
  lastSavedAt: Date;
}

export interface IKeystrokeSnapshot {
  timestamp: Date;
  questionId: string;
  sourceLength: number;
  wpm?: number;
  pasteDetected?: boolean;
  codeSnippet?: string;
}

export interface IVivaRecord {
  question: string;
  studentResponse: string;
  score: number;
  feedback: string;
}

export interface IWebcamSnapshot {
  timestamp: Date;
  imageData: string;
  faceCount?: number;
  faceStatus?: string;
}

export interface IProctorAlert {
  id: string;
  message: string;
  senderName: string;
  sentAt: Date;
  acknowledged?: boolean;
}

export interface IExamAttempt extends Document {
  examId: mongoose.Types.ObjectId;
  studentId?: mongoose.Types.ObjectId;
  studentInfo: {
    name: string;
    email: string;
    rollNo?: string;
  };
  attemptNumber: number;
  startedAt: Date;
  expiresAt: Date; // Authoritative server expiry
  submittedAt?: Date;
  status: 'in_progress' | 'submitted' | 'timed_out' | 'evaluated';
  timeSpentSeconds: number;
  ipAddress?: string;
  userAgent?: string;
  isSEB?: boolean;
  clientEvents: IClientEvent[];
  programmingDrafts: IProgrammingDraft[];
  keystrokeSnapshots?: IKeystrokeSnapshot[];
  vivaRecords?: IVivaRecord[];
  webcamSnapshots?: IWebcamSnapshot[];
  proctorAlerts?: IProctorAlert[];
  submissionToken: string; // Token used to verify idempotent submission
  createdAt: Date;
  updatedAt: Date;
}

const clientEventSchema = new Schema<IClientEvent>(
  {
    event: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    details: { type: String },
  },
  { _id: false }
);

const programmingDraftSchema = new Schema<IProgrammingDraft>(
  {
    questionId: { type: Schema.Types.ObjectId, ref: 'Question', required: true },
    language: { type: String, required: true },
    sourceCode: { type: String, default: '' },
    lastSavedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const examAttemptSchema = new Schema<IExamAttempt>(
  {
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', index: true },
    studentInfo: {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, lowercase: true, trim: true },
      rollNo: { type: String, trim: true },
    },
    attemptNumber: { type: Number, default: 1 },
    startedAt: { type: Date, default: Date.now, required: true },
    expiresAt: { type: Date, required: true, index: true },
    submittedAt: { type: Date },
    status: {
      type: String,
      enum: Object.values(ATTEMPT_STATUS),
      default: ATTEMPT_STATUS.IN_PROGRESS,
      index: true,
    },
    timeSpentSeconds: { type: Number, default: 0 },
    ipAddress: { type: String },
    userAgent: { type: String },
    isSEB: { type: Boolean, default: false },
    clientEvents: [clientEventSchema],
    programmingDrafts: [programmingDraftSchema],
    keystrokeSnapshots: [
      {
        timestamp: { type: Date, default: Date.now },
        questionId: { type: String, required: true },
        sourceLength: { type: Number, default: 0 },
        wpm: { type: Number, default: 0 },
        pasteDetected: { type: Boolean, default: false },
        codeSnippet: { type: String },
      },
    ],
    vivaRecords: [
      {
        question: { type: String, required: true },
        studentResponse: { type: String, required: true },
        score: { type: Number, default: 0 },
        feedback: { type: String },
      },
    ],
    webcamSnapshots: [
      {
        timestamp: { type: Date, default: Date.now },
        imageData: { type: String, required: true },
        faceCount: { type: Number },
        faceStatus: { type: String },
      },
    ],
    proctorAlerts: [
      {
        id: { type: String, required: true },
        message: { type: String, required: true },
        senderName: { type: String, default: 'Exam Proctor' },
        sentAt: { type: Date, default: Date.now },
        acknowledged: { type: Boolean, default: false },
      },
    ],
    submissionToken: { type: String, required: true, unique: true, index: true },
  },
  { timestamps: true }
);

examAttemptSchema.index({ examId: 1, 'studentInfo.email': 1 });

export const ExamAttempt = mongoose.model<IExamAttempt>('ExamAttempt', examAttemptSchema);
