import { build } from 'rolldown'
import { readFile } from 'node:fs/promises'

// The Express builder discovers app.js before index.js in prebuilt output.
// Only expose the request handler, never the factory, server or worker.
const { dependencies } = JSON.parse(
  await readFile(new URL('./package.json', import.meta.url), 'utf8'),
)
await build({
  input: 'src/index.ts',
  platform: 'node',
  external: Object.keys(dependencies),
  output: {
    file: 'dist/vercel/index.mjs',
    format: 'esm',
    codeSplitting: false,
  },
})
