import { Schema, type Connection } from 'mongoose'
import { categories, environments, resolutionCodes } from './inputs.ts'
import { priorities, sources, statuses } from './policy.ts'

const userReference = {
  type: Schema.Types.ObjectId,
  ref: 'User',
  default: null,
}
const activity = new Schema(
  {
    eventId: { type: String, required: true },
    action: { type: String, required: true },
    actorType: { type: String, enum: ['USER', 'SYSTEM'], required: true },
    actorId: { type: String, required: true },
    fromStatus: { type: String, enum: statuses },
    toStatus: { type: String, enum: statuses },
    timestamp: { type: Date, required: true },
    details: Schema.Types.Mixed,
  },
  { _id: false },
)

const github = new Schema(
  {
    repositoryId: { type: Number, required: true },
    repositoryFullName: { type: String, required: true },
    issueId: { type: Number, required: true },
    issueNumber: { type: Number, required: true },
    issueUrl: { type: String, required: true },
    issueAuthor: { type: String, required: true },
    deliveryId: { type: String, required: true },
  },
  { _id: false },
)

export function incidentModels(connection: Connection) {
  const schema = new Schema(
    {
      organisationId: { type: String, immutable: true },
      projectId: { type: String, immutable: true, default: 'default' },
      incidentNumber: {
        type: String,
        required: true,
        unique: true,
        immutable: true,
      },
      source: { type: String, required: true, enum: sources, immutable: true },
      version: { type: Number, required: true, default: 0 },
      shortDescription: { type: String, required: true },
      description: { type: String, required: true },
      category: { type: String, enum: categories, required: true },
      subcategory: String,
      serviceName: { type: String, required: true },
      environment: { type: String, enum: environments, required: true },
      impact: { type: Number, enum: [1, 2, 3], required: true },
      urgency: { type: Number, enum: [1, 2, 3], required: true },
      priority: { type: String, enum: priorities, required: true },
      status: { type: String, enum: statuses, required: true },
      tags: [String],
      reportedBy: userReference,
      createdBy: userReference,
      assignedTo: userReference,
      assignmentGroup: { type: String, default: null },
      firstResponseAt: Date,
      resolvedAt: Date,
      verifiedAt: Date,
      closedAt: Date,
      reopenedAt: Date,
      resolutionCode: { type: String, enum: resolutionCodes },
      resolutionNotes: String,
      resolvedBy: userReference,
      verificationStatus: {
        type: String,
        enum: ['PENDING', 'PASSED', 'FAILED'],
        default: 'PENDING',
      },
      verificationMethod: String,
      testPerformed: String,
      expectedResult: String,
      actualResult: String,
      verificationNotes: String,
      verifiedBy: userReference,
      evidenceReferences: [String],
      github,
      githubLease: { type: String, select: false },
      githubUntil: { type: Date, select: false },
      githubReservation: { type: String, select: false },
      bridge: { type: Schema.Types.Mixed, select: false },
      githubRequest: { type: String, select: false },
      githubDirty: { type: Boolean, select: false },
      githubRevision: { type: Number, select: false },
      notifiedVersion: { type: Number, select: false },
      monitorId: String,
      signalId: String,
      activity: { type: [activity], select: false },
    },
    { timestamps: true, versionKey: false },
  )
  schema.index(
    { 'github.repositoryId': 1, 'github.issueId': 1 },
    {
      name: 'github_issue_identity',
      unique: true,
      partialFilterExpression: {
        'github.repositoryId': { $type: 'number' },
        'github.issueId': { $type: 'number' },
      },
    },
  )
  schema.index(
    { monitorId: 1 },
    {
      unique: true,
      partialFilterExpression: {
        monitorId: { $type: 'string' },
        status: {
          $in: statuses.filter((s) => s !== 'CLOSED' && s !== 'CANCELED'),
        },
      },
    },
  )
  schema.index({ githubReservation: 1 }, { unique: true, sparse: true })
  schema.index({ githubRequest: 1 }, { unique: true, sparse: true })
  schema.index({ 'bridge.state': 1, 'bridge.next': 1 }, { sparse: true })
  schema.index(
    { githubDirty: 1 },
    { partialFilterExpression: { githubDirty: true } },
  )
  schema.index({ 'bridge.key': 1 }, { unique: true, sparse: true })
  schema.index({ projectId: 1, createdAt: -1, _id: -1 })
  schema.index({ projectId: 1, status: 1, createdAt: -1 })
  schema.index({ signalId: 1 }, { unique: true, sparse: true })
  schema.index({ createdAt: -1, _id: -1 })
  schema.index({ status: 1, createdAt: -1, _id: -1 })
  schema.index({ priority: 1, status: 1, createdAt: -1 })
  schema.index({ assignedTo: 1, status: 1, createdAt: -1 })
  schema.index({ source: 1, createdAt: -1, _id: -1 })
  schema.index({ updatedAt: -1, _id: -1 })
  schema.index({ shortDescription: 'text' })

  return {
    incidents: connection.model('Incident', schema),
    counters: connection.model(
      'IncidentCounter',
      new Schema(
        {
          _id: { type: String, required: true },
          sequence: { type: Number, required: true },
        },
        { versionKey: false },
      ),
    ),
  }
}
export type IncidentModels = ReturnType<typeof incidentModels>
