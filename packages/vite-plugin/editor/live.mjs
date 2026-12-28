import { resolve } from 'node:path'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * @param {import('vite').ViteDevServer} host
 * @param {string} base
 */
export function serveEditor(host, base) {
  if (!host.httpServer) throw Error('Live editing needs a Vite HTTP server')
  const root = import.meta.dirname
  return createServer({
    root,
    base,
    configFile: false,
    envDir: false,
    publicDir: false,
    appType: 'mpa',
    plugins: [react()],
    server: {
      middlewareMode: true,
      hmr: { server: host.httpServer, path: 'refresh' },
      cors: false,
      allowedHosts: host.config.server.allowedHosts,
      fs: {
        allow: [
          root,
          resolve(root, '../src/framing.ts'),
          resolve(root, '../src/article-media.ts'),
          resolve(root, '../src/placements.ts'),
          resolve(root, '../src/image-fields.ts'),
          resolve(root, '../node_modules'),
          resolve(root, '../../../node_modules'),
        ],
      },
    },
  })
}
