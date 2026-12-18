import mongoose from 'mongoose'

export function openDatabase(uri: string) {
  return mongoose.createConnection(uri, {
    serverSelectionTimeoutMS: 4000,
    connectTimeoutMS: 4000,
    socketTimeoutMS: 4000,
    heartbeatFrequencyMS: 2000,
    bufferCommands: false,
  })
}

export async function databaseReady(
  connection: mongoose.Connection,
): Promise<boolean> {
  if (connection.readyState !== 1 || !connection.db) return false
  try {
    await connection.db.command({ ping: 1 }, { timeoutMS: 1000 })
    return true
  } catch {
    return false
  }
}
