import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

export async function captureContext(control, denied = false) {
  await control.evaluate((_, denied) => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text) => {
          if (denied) throw Error('Clipboard unavailable')
          window.copied = text
        },
      },
    })
  }, denied)
  return async () => {
    const text = await control.evaluate(() => window.copied)
    const ending = '\n\nRequest: '
    assert.ok(text.endsWith(ending))
    return JSON.parse(text.slice(0, -ending.length))
  }
}

export async function install(t, example = 'vanilla') {
  const root = await mkdtemp(join(tmpdir(), 'aux-site-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const file = (path) => join(root, path)
  const npm = (...args) =>
    execFileSync('npm', args, {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, npm_config_loglevel: 'error' },
    })
  const archive = npm('pack', resolve('packages/vite-plugin'), '--silent').trim()
  await cp(resolve('examples', example), root, {
    recursive: true,
    filter: (path) => !['node_modules', 'dist', 'auxiliary.generated.d.ts'].includes(basename(path)) &&
      !basename(path).startsWith('.'),
  })
  const manifest = JSON.parse(await readFile(file('package.json'), 'utf8'))
  manifest.devDependencies['vite-plugin-auxiliary'] = 'file:./' + archive
  await writeFile(file('package.json'), JSON.stringify(manifest))
  const flags = ['--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline']
  npm('install', ...flags)
  const skill = 'skills/auxiliary/SKILL.md'
  assert.deepEqual(
    await readFile(file('node_modules/vite-plugin-auxiliary/' + skill)),
    await readFile(resolve('packages/vite-plugin', skill)),
  )
  const local = createRequire(file('package.json'))
  const { createServer } = await import(pathToFileURL(local.resolve('vite')))
  return { root, file, npm, flags, createServer }
}

// Exercise nested sections in disposable installs without imposing them on the magazine.
export async function groupedSoundings(t) {
  const site = await install(t, 'soundings')
  const config = site.file('vite.config.ts')
  const source = await readFile(config, 'utf8')
  const marker = 'const origin = process.env.AUXILIARY_PREVIEW_ORIGIN'
  assert.ok(source.includes(marker))
  await writeFile(config, source.replaceAll('collapsible: false', 'collapsible: true').replace(marker, `
    const fields = article.editor.fields
    const field = key => fields.find(item => (typeof item === 'string' ? item : item.key) === key)
    article.editor.fields = [
      { label: 'Story', fields: [field('title'), field('intro')] },
      { label: 'Details', fields: [field('author'), field('collection'), field('date'), ...coverFields] },
      { label: 'Article', fields: [field('body')] },
      fields.find(item => item.label === 'Sharing'),
    ]
    ${marker}`))
  return site
}
