import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
if (!existsSync('packages/vite-plugin/dist/index.js'))
  execFileSync('pnpm', ['--filter', 'vite-plugin-auxiliary', 'exec', 'tsc', '-p', 'tsconfig.json'], {
    stdio: 'inherit',
  })
process.env.AUXILIARY_DEV = process.cwd()
const studio = process.argv[2] === '--studio'
const command = studio ? ['vite-plugin-auxiliary', 'exec', 'vite', 'studio'] : ['vanilla', 'dev']
execFileSync('pnpm', ['--filter', ...command, ...process.argv.slice(studio ? 3 : 2)], { stdio: 'inherit' })
