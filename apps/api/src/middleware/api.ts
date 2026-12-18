import type { Response } from 'express'
import { z } from 'zod'

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success)
    throw new ApiError(
      400,
      'INVALID_INPUT',
      'Invalid request fields: ' +
        [
          ...new Set(
            result.error.issues.map(
              (issue) => issue.path.join('.') || 'body or query',
            ),
          ),
        ].join(', '),
    )
  return result.data
}

export function send(response: Response, data: unknown, status = 200) {
  response
    .set('Cache-Control', 'no-store')
    .status(status)
    .json({
      success: true,
      data,
      requestId: response.getHeader('X-Request-Id'),
    })
}
