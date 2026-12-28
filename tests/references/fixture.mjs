import { copyFile, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { install } from '../site.mjs'
import { seed } from './seed.mjs'

export async function magazine(t) {
  const site = await install(t, 'soundings')
  // This independent trial supplies its own boolean publication rule and IDs.
  await rm(site.file('auxiliary.refs.json'))
  const ids = await seed(site.root)
  for (const name of ['issue.mjs', 'lead.mjs', 'site.mjs']) {
    await copyFile(new URL(name, import.meta.url), site.file(name === 'site.mjs' ? 'vite.config.ts' : name))
  }
  const api = await import(pathToFileURL(site.file('issue.mjs')))
  return { ...site, ids, api }
}
