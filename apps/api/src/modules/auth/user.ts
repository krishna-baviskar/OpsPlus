import { Schema, type Connection } from 'mongoose'

export const roles = ['ADMIN', 'ENGINEER', 'REVIEWER', 'VIEWER'] as const
export type Role = (typeof roles)[number]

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
        passwordHash: { type: String, required: true, select: false },
        role: { type: String, enum: roles, required: true },
        isActive: { type: Boolean, required: true, default: true },
        tokenVersion: { type: Number, required: true, default: 0 },
      },
      { timestamps: true },
    ),
  )
}
export type Users = ReturnType<typeof userModel>
