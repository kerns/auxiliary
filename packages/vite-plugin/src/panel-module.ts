import { build } from 'vite'
import { resolve } from 'node:path'
import { projectFile } from './source.js'

// Compile only the module selected by the trusted site config. Inject the editor's
// React and JSX runtime so hooks work in both the packaged and live iframe.
export async function panelModule(root: string, path: string) {
  const entry = resolve(root, path)
  await projectFile(root, entry).checkFile()
  const result = await build({
    root, oxc: { jsx: { development: false } }, configFile: false, envDir: false, publicDir: false, logLevel: 'silent',
    build: {
      write: false, minify: false,
      lib: { entry, name: 'SitePanel', formats: ['iife'] },
      rolldownOptions: {
        external: ['react', 'react/jsx-runtime'],
        output: { globals: { react: 'React', 'react/jsx-runtime': 'jsxRuntime' }, exports: 'default' },
      },
    },
  })
  const bundle = Array.isArray(result) ? result[0] : result
  if (!bundle || !('output' in bundle)) throw Error('Expected a panel module')
  const [chunk, extra] = bundle.output
  if (extra || chunk?.type !== 'chunk') throw Error('Use a single panel module without assets')
  return 'export default function(React,jsxRuntime){\n' + chunk.code + '\nreturn SitePanel\n}'
}
