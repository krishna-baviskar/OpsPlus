import { Schema, type Connection } from 'mongoose'

export const roles = ['ADMIN', 'ENGINEER', 'REVIEWER', 'VIEWER'] as const
export type Role = (typeof roles)[number]

const external = new Schema(
  {
    subject: { type: String, required: true },
    email: String,
    name: String,
    avatar: String,
    linkedAt: Date,
    lastLogin: Date,
  },
  { _id: false },
)
export function userModel(connection: Connection) {
  return connection.model(
    'User',
    new Schema(
      {
        name: { type: String, required: true },
        email: { type: String, required: true, unique: true, lowercase: true },
        selfService: Boolean,
        verifiedAt: Date,
        securityQuestion: { type: String, select: false },
        answerHash: { type: String, select: false },
        recoveryKeyHash: { type: String, select: false },
        verification: { hash: { type: String, select: false }, expires: Date },
        recovery: { hash: { type: String, select: false }, expires: Date },
        securityEvents: { type: [{ action: String, at: Date }], select: false },
        passwordHash: {
          type: String,
          select: false,
          required: function (this: { google?: unknown; github?: unknown }) {
            return !this.google && !this.github
          },
        },
        google: { type: external, select: false },
        github: { type: external, select: false },
        role: { type: String, enum: roles, required: true },
        isActive: { type: Boolean, required: true, default: true },
        tokenVersion: { type: Number, required: true, default: 0 },
      },
      { timestamps: true },
    )
      .index({ 'google.subject': 1 }, { unique: true, sparse: true })
      .index({ 'github.subject': 1 }, { unique: true, sparse: true }),
  )
}
export type Users = ReturnType<typeof userModel>
