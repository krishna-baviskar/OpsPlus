import { z } from 'zod'

export const levels = z.union([z.literal(1), z.literal(2), z.literal(3)])
export const priorities = ['P1', 'P2', 'P3', 'P4'] as const
export const statuses = [
  'NEW',
  'IN_PROGRESS',
  'ON_HOLD',
  'RESOLVED',
  'VERIFIED',
  'CLOSED',
  'CANCELED',
] as const
export const sources = ['MANUAL', 'GITHUB', 'MONITORING'] as const
export type Status = (typeof statuses)[number]
export type Source = (typeof sources)[number]

const priorityMatrix = {
  1: { 1: 'P1', 2: 'P2', 3: 'P3' },
  2: { 1: 'P2', 2: 'P3', 3: 'P4' },
  3: { 1: 'P3', 2: 'P4', 3: 'P4' },
} as const

export function priority(impact: number, urgency: number) {
  return priorityMatrix[levels.parse(impact)][levels.parse(urgency)]
}

export const transitions: Record<Status, readonly Status[]> = {
  NEW: ['IN_PROGRESS', 'CANCELED'],
  IN_PROGRESS: ['ON_HOLD', 'RESOLVED'],
  ON_HOLD: ['IN_PROGRESS'],
  RESOLVED: ['VERIFIED', 'IN_PROGRESS'],
  VERIFIED: ['CLOSED'],
  CLOSED: ['IN_PROGRESS'],
  CANCELED: [],
}

export function githubSeverity(labels: string[]): 1 | 2 | 3 {
  const values = new Set(
    labels.flatMap((label) => {
      switch (label.toLowerCase()) {
        case 'critical':
        case 'high-priority':
          return [1 as const]
        case 'medium-priority':
          return [2 as const]
        case 'low-priority':
          return [3 as const]
        default:
          return []
      }
    }),
  )
  return values.size === 1 ? (values.values().next().value ?? 2) : 2
}
