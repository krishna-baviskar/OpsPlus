import mongoose from 'mongoose'
import { checkServerIdentity } from 'node:tls'
import { requiresVerifiedMongoTls } from './tls.ts'

export function openDatabase(uri: string, production = false) {
  if (production && !requiresVerifiedMongoTls(uri))
    throw new Error('Production MongoDB requires verified TLS.')
  return mongoose.createConnection(uri, {
    ...(production
      ? { tls: true, rejectUnauthorized: true, checkServerIdentity }
      : {}),
    serverSelectionTimeoutMS: 4000,
    connectTimeoutMS: 4000,
    socketTimeoutMS: 4000,
    heartbeatFrequencyMS: 2000,
    bufferCommands: false,
    maxPoolSize: 20,
    maxConnecting: 2,
    waitQueueTimeoutMS: 4000,
    maxIdleTimeMS: 60000,
  })
}

export async function databaseReady(
  connection: mongoose.Connection,
  onError?: (error: unknown, reason: string) => void,
): Promise<boolean> {
  if (connection.readyState !== 1 || !connection.db) {
    onError?.(
      undefined,
      connection.readyState !== 1 ? 'disconnected' : 'missing-native-db',
    )
    return false
  }
  try {
    await connection.db.command({ ping: 1 }, { timeoutMS: 1000 })
    return true
  } catch (error) {
    onError?.(error, 'ping-failed')
    return false
  }
}
