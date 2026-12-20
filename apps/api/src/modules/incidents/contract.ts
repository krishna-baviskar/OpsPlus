// Browser-safe incident form values. Keep server authorization outside this module.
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
export { priority } from './policy.ts'
export const incidentLimits = {
  summary: 200,
  description: 10000,
  service: 100,
  subcategory: 100,
} as const
