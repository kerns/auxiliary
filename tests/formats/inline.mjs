// Run separately. Install the official editor only in a disposable directory.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'
const require = createRequire(new URL('../../packages/vite-plugin/package.json', import.meta.url))
const { build } = await import(pathToFileURL(require.resolve('vite')))
const href = '/story/jetty'
const metadata = { id: 'ferry', extra: { sample: '1.20e-5' } }
const run = ['Visit ', 'north', ' pier', ' and ', 'ferry', '.']

function paragraph(portable, plain) {
  if (portable) {
    const marks = [[], ['l', 'strong'], ['l'], [], plain ? ['strong'] : ['m'], []]
    return [
      {
        _type: 'block',
        _key: 'lead',
        style: 'normal',
        markDefs: [
          { _type: 'link', _key: 'l', href },
          ...(plain ? [] : [{ _type: 'harbor', _key: 'm', ...metadata }]),
        ],
        children: run.map((text, i) => ({ _type: 'span', _key: 'abcdef'[i], text, marks: marks[i] })),
      },
    ]
  }
  const link = {
    type: 'link',
    attrs: { href, target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null },
  }
  const bold = { type: 'bold' }
  const marks = [null, [link, bold], [link], null, [plain ? bold : { type: 'harbor', attrs: metadata }], null]
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: run.map((text, i) => ({ type: 'text', text, ...(marks[i] ? { marks: marks[i] } : {}) })),
      },
    ],
  }
}

test('detect metadata loss before editing beside an inline link', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'aux-inline-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const versions = process.env.PTE8 ? ['8.3.0', '19.3.1'] : ['7.12.4', '19.2.8']
  await writeFile(join(root, 'package.json'), '{"private":true}')
  execFileSync(
    'npm',
    [
      'install',
      '--ignore-scripts',
      '--no-fund',
      '--no-audit',
      '--prefer-offline',
      '@portabletext/editor@' + versions[0],
      'react@' + versions[1],
      'react-dom@' + versions[1],
    ],
    { cwd: root },
  )
  await symlink(
    new URL('../../packages/vite-plugin/node_modules/@tiptap', import.meta.url),
    join(root, 'node_modules/@tiptap'),
    'junction',
  )
  await copyFile(new URL('inline.jsx', import.meta.url), join(root, 'inline.jsx'))
  const bundle = await build({
    root,
    configFile: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry: join(root, 'inline.jsx'), name: 'trial', formats: ['iife'] } },
  })
  const script = bundle[0].output[0].code
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch()
    try {
      for (const portable of [true, false]) {
        const modes = portable
          ? ['plain', 'missing', 'declared']
          : ['plain', 'missing', 'strict', 'declared', 'complete']
        for (const mode of modes) {
          const page = await browser.newPage()
          page.setDefaultTimeout(4000)
          const source = paragraph(portable, mode === 'plain')
          await page.setContent('<main></main>')
          await page.addScriptTag({ content: script })
          await page.evaluate(([source, mode]) => window.mount(source, mode), [source, mode])
          await page.waitForFunction(() => window.ready)
          const read = () => page.evaluate(() => window.read())
          const loaded = await read()
          assert.equal(await page.evaluate(() => window.invalid), mode === 'strict')
          if (!portable && ['missing', 'strict', 'declared'].includes(mode)) {
            // Known-loss controls. Never type into or write back an incomplete value.
            const expected = structuredClone(source)
            if (mode === 'declared') delete expected.content[0].content[4].marks[0].attrs.extra
            else delete expected.content[0].content
            assert.deepEqual(loaded, expected)
            assert.notDeepEqual(loaded, source)
          } else {
            assert.deepEqual(loaded, source)
            for (const n of [5, 6]) {
              const input = page.locator('[contenteditable=true]').first()
              await input.focus()
              // Arrow counts differ between browsers at a mark boundary. Check the actual caret.
              await input.evaluate(async (el, n) => {
                const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
                let node
                while ((node = walker.nextNode())) if (node.textContent === 'Visit ') break
                const s = window.getSelection()
                s.collapse(node, n)
                await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
                if (!node || s.anchorNode !== node || s.anchorOffset !== n) throw Error('Caret moved')
              }, n)
              await page.keyboard.type('X')
              const expected = structuredClone(source)
              const leaf = portable ? expected[0].children[0] : expected.content[0].content[0]
              leaf.text = leaf.text.slice(0, n) + 'X' + leaf.text.slice(n)
              assert.deepEqual(await read(), expected)
              await input.press('Backspace')
              assert.deepEqual(await read(), source)
            }
          }
          await page.close()
        }
      }
      t.diagnostic(engine.name() + ' passed with Portable Text ' + versions[0])
    } finally {
      await browser.close()
    }
  }
})
