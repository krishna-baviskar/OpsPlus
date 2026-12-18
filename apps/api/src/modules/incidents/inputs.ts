import { z } from 'zod'
import { objectId } from '../auth/auth.ts'
import { levels, priorities, sources, statuses } from './policy.ts'

export const categories = [
  'Application',
  'Database',
  'Network',
  'Infrastructure',
  'Authentication',
  'Deployment',
  'Security',
  'Other',
] as const
export const environments = [
  'Production',
  'Staging',
  'Development',
  'Other',
] as const
export const resolutionCodes = [
  'Code Fix',
  'Configuration Fix',
  'Infrastructure Recovery',
  'Workaround',
  'User Guidance',
  'Other',
] as const
export const bounded = (max: number) => z.string().trim().min(1).max(max)
const version = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const ownership = {
  assignmentGroup: z
    .string()
    .trim()
    .regex(/^[\w.-]{1,64}$/)
    .nullable()
    .optional(),
  assignedTo: objectId.nullable().optional(),
}
export const creation = z.strictObject({
  shortDescription: bounded(200),
  description: bounded(10000),
  category: z.enum(categories),
  subcategory: bounded(100).optional(),
  serviceName: bounded(100),
  environment: z.enum(environments),
  impact: levels,
  urgency: levels,
  tags: z.array(bounded(64)).max(30).optional(),
  ...ownership,
})
export const assignment = z
  .strictObject({ expectedVersion: version, ...ownership })
  .refine(
    (input) =>
      input.assignmentGroup !== undefined || input.assignedTo !== undefined,
  )
export const note = z.strictObject({
  expectedVersion: version,
  text: bounded(2000),
})
export const transition = z.strictObject({
  expectedVersion: version,
  toStatus: z.enum(statuses),
  reason: bounded(2000).optional(),
  resolutionCode: z.enum(resolutionCodes).optional(),
  resolutionNotes: bounded(4000).optional(),
})
export const verification = z.strictObject({
  expectedVersion: version,
  method: z.enum(['MANUAL_TEST', 'AUTOMATED_TEST', 'OTHER']),
  testPerformed: bounded(2000),
  expectedResult: bounded(2000),
  actualResult: bounded(2000),
  passed: z.boolean(),
  verificationNotes: bounded(2000).optional(),
  evidenceReferences: z.array(bounded(500)).max(10).optional(),
})
const pageNumber = (max: number, fallback: number) =>
  z
    .string()
    .regex(/^[1-9]\d{0,5}$/)
    .transform(Number)
    .pipe(z.number().int().max(max))
    .default(fallback)
export const listing = z.strictObject({
  page: pageNumber(1000, 1),
  pageSize: pageNumber(100, 20),
  status: z.enum(statuses).optional(),
  priority: z.enum(priorities).optional(),
  source: z.enum(sources).optional(),
  assignedTo: objectId.optional(),
  search: bounded(100).optional(),
  sort: z
    .enum(['createdAt', 'updatedAt', 'incidentNumber'])
    .default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
})
