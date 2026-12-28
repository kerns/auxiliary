import { constants, copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { auxiliary } from '../dist/index.js'

export default defineConfig(({ command }) => {
  if (command !== 'serve') throw Error('Studio is development only')
  const root = import.meta.dirname
  const origin = process.env.AUXILIARY_PREVIEW_ORIGIN
  try {
    copyFileSync(resolve(root, 'starter.md'), resolve(root, 'sample.md'), constants.COPYFILE_EXCL)
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error
  }
  const editor = auxiliary({
    file: 'sample.md',
    editorPaths: ['/'],
    fields: ['title', 'body', 'featured', 'cover'],
    editor: {
      fields: [
        'title',
        { key: 'featured', label: 'Featured story' },
        { key: 'cover', label: 'Illustration', choices: ['Night crossing', 'North head', 'Cold morning'] },
        'body',
      ],
    },
  })
  return {
    root,
    // The sample's editor middleware has a different base and dependency graph.
    cacheDir: resolve(root, '../node_modules/.vite-studio'),
    publicDir: false,
    envDir: false,
    plugins: [react(), editor],
    server: {
      host: '127.0.0.1',
      port: 3032,
      strictPort: true,
      cors: false,
      allowedHosts: origin ? [new URL(origin).hostname] : [],
      fs: {
        allow: [
          root,
          resolve(root, '../editor'),
          resolve(root, '../node_modules'),
          resolve(root, '../../../node_modules'),
        ],
      },
    },
  }
})
