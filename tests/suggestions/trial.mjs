// Run through run.sh. No provider, browser, real credential or existing site.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { openFile } from '../../packages/vite-plugin/dist/files.js'
import { acceptsChanges } from '../../packages/vite-plugin/dist/fields.js'
import { operation, recent } from '../../packages/vite-plugin/dist/log.js'
import { openMedia } from '../../packages/vite-plugin/dist/media.js'
import { openRecovery } from '../../packages/vite-plugin/editor/recovery.ts'

assert.equal(process.permission.has('net'), false)
const site = createRequire(process.cwd() + '/package.json')
const sharp = site('sharp')
const { generateText, Output } = site('ai')
const { createAnthropic } = site('@ai-sdk/anthropic')
const { z } = site('zod')
const root = process.cwd() + '/site'
await mkdir(root)
const media = openMedia(root, { sharp })
const asset = { id: 'shore', path: 'original.jpg', credit: 'Private credit' }
const prompt = { title: 'Suggest one short photo title.', caption: 'Suggest one short photo caption.' }
const key = 'synthetic-key-only'
const endpoint = 'https://mock.invalid/v1'
const model = 'claude-sonnet-4-6'
const digest = (data) => createHash('sha256').update(data).digest('hex')
const valid = (text) => typeof text === 'string' && text.trim() && text.length <= 100 &&
  !/[<>\p{Cc}\p{Cf}]/u.test(text)

// The left red half becomes the top half after rotation. Frame only the blue bottom.
const jpeg = await sharp({ create: { width: 160, height: 80, channels: 3, background: 'red' } })
  .composite([{ input: { create: { width: 80, height: 80, channels: 3, background: 'blue' } }, left: 80, top: 0 }])
  .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '12/1 34/1 56/1',
    GPSLongitudeRef: 'W', GPSLongitude: '23/1 45/1 16/1' } })
  .withMetadata({ orientation: 6 }).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer()
const meta = await sharp(jpeg).metadata()
assert.equal(meta.orientation, 6)
assert.ok(meta.exif.includes(Buffer.from(new Uint32Array([12, 1, 34, 1, 56, 1]).buffer)))
await writeFile('site/' + asset.path, jpeg)
const { base } = await media.review(asset, { asset: asset.id })
const defaults = { crop: [0, 0.5, 1, 1], focal: [0.5, 0.75] }

// Treat the raw override and the resolved frame as separate inputs.
async function prepare(state) {
  const { field, file } = state
  const store = openFile(root, { file, fields: [field] })
  const disk = await store.read()
  const before = structuredClone(state)
  const frame = { asset: state.asset, base, ...state.defaults, ...state.override }
  const { outputs: [image] } = await media.render(asset, frame, { widths: [32], format: 'png' })
  const preview = Object.freeze({ endpoint, model, text: prompt[field], sha256: image.sha256,
    png: image.data.toString('base64') })
  let used = false
  async function current() {
    const { original } = await media.inspect(asset)
    return original.sha256 === base.sha256 && (await store.read()).revision === disk.revision &&
      isDeepStrictEqual(state, before)
  }
  async function send(approval, fetch, signal) {
    if (used || approval !== preview || !state.enabled || signal.aborted) return
    used = true
    if (!(await current()) || signal.aborted) return
    const client = createAnthropic({ apiKey: key, baseURL: endpoint, fetch })
    const { output } = await generateText({
      model: client(model), maxRetries: 0, maxOutputTokens: 96, abortSignal: signal,
      telemetry: { isEnabled: false }, providerOptions: { anthropic: { structuredOutputMode: 'outputFormat' } },
      messages: [{ role: 'user', content: [
        { type: 'text', text: preview.text },
        { type: 'file', mediaType: 'image/png', data: image.data },
      ] }],
      output: Output.object({ schema: z.strictObject({ text: z.string() }) }),
    })
    if (!valid(output.text) || signal.aborted) throw Error('Rejected')
    return {
      proposed: output.text,
      async accept(edit, text = output.text) {
        if (!valid(text) || !acceptsChanges(state.rules, false, { [field]: text }) ||
            !(await current()) || signal.aborted) return false
        edit(text)
        return true
      },
    }
  }
  return { preview, send, disk }
}

async function checkRequest({ url, init }, preview) {
  assert.equal(url, preview.endpoint + '/messages')
  assert.equal(init.method, 'POST')
  assert.ok(new Headers(init.headers).get('x-api-key') === key)
  const body = JSON.parse(init.body)
  const png = Buffer.from(body.messages[0].content[1].source.data, 'base64')
  assert.equal(digest(png), preview.sha256)
  assert.ok(isDeepStrictEqual(body, {
    model: preview.model, max_tokens: 96,
    output_config: { format: { type: 'json_schema', schema: {
      $schema: 'http://json-schema.org/draft-07/schema#', type: 'object',
      properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false,
    } } },
    messages: [{ role: 'user', content: [
      { type: 'text', text: preview.text },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: preview.png } },
    ] }],
  }))
  const { width, height, exif, orientation, icc, iptc, xmp } = await sharp(png).metadata()
  assert.deepEqual([width, height, exif, orientation, icc, iptc, xmp],
    [32, 32, undefined, undefined, undefined, undefined, undefined])
  const { channels } = await sharp(png).stats()
  assert.ok(channels[0].max < 25 && channels[1].max < 25 && channels[2].min > 230)
}

const change = {
  crop: (s) => { s.defaults.crop[0] = 0.1 },
  focus: (s) => { s.defaults.focal[0] = 0.4 },
  override: (s) => { s.override = structuredClone(s.defaults) },
  draft: (s) => { s.value = 'New typing' },
  rules: (s) => { s.rules = [{ key: s.field, choices: ['Blue water'] }] },
  target: (s) => { s.file = 'other.json' },
  field: (s) => { s.field = 'title' },
  asset: (s) => { s.asset = 'other' },
  revision: (s) => writeFile('site/' + s.file, s.source + ' \n'),
  replacement: () => writeFile('site/' + asset.path, Buffer.concat([jpeg, Buffer.from('new')])),
}
const invalid = ['invalid', '{"text":3}', '{"text":"x","id":"other"}',
  ...[' ', '<script>run()</script>', 'x\ny', 'x'.repeat(101)].map((text) => JSON.stringify({ text }))]
for (const scenario of ['title', 'caption', ...Object.keys(change), 'disabled', 'cancel', 'timeout', '429', ...invalid]) {
  test(invalid.includes(scenario) ? 'invalid reply ' + invalid.indexOf(scenario) : scenario, async () => {
    const field = scenario === 'title' ? 'title' : 'caption'
    const file = scenario === 'title' ? 'asset.json' : scenario === 'caption' ? 'placement.json' : 'other-use.json'
    const source = `{ "id":"shore", "${field}":"Initial", "credit":"Private credit", "alt":"Unchanged" }\n`
    await writeFile('site/' + file, source)
    await writeFile('site/' + asset.path, jpeg)
    const state = { field, file, source, asset: asset.id, defaults: structuredClone(defaults),
      rules: [{ key: field }], value: 'Unsaved typing', enabled: scenario !== 'disabled' }
    const { preview, send, disk } = await prepare(state)
    const controller = new AbortController()
    const signal = scenario === 'timeout' ? AbortSignal.timeout(100) : controller.signal
    const requests = []
    const fetch = async (url, init) => {
      requests.push({ url, init })
      await change[scenario]?.(state)
      if (scenario === 'cancel') controller.abort()
      if (scenario === 'timeout') await new Promise((resolve) => setTimeout(resolve, 120))
      if (scenario === '429') return Response.json({ type: 'error',
        error: { type: 'rate_limit_error', message: key } }, { status: 429 })
      const text = invalid.includes(scenario) ? scenario : '{"text":"Blue water"}'
      return Response.json({ id: 'msg_mock', type: 'message', role: 'assistant', model,
        content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } })
    }
    assert.equal(await send({ ...preview, text: 'Changed' }, fetch, signal), undefined)
    assert.equal(requests.length, 0)
    const ask = () => operation(root, 'suggest', file, () => send(preview, fetch, signal))
    if (scenario === 'disabled') {
      assert.equal(await send(preview, fetch, signal), undefined)
      return assert.equal(requests.length, 0)
    }
    const fails = invalid.includes(scenario) || ['429', 'cancel', 'timeout'].includes(scenario)
    const result = fails ? await assert.rejects(ask) : await ask()
    assert.equal(await send(preview, fetch, signal), undefined)
    assert.equal(requests.length, 1)
    await checkRequest(requests[0], preview)
    if (scenario === 'cancel' || scenario === 'timeout') assert.ok(requests[0].init.signal.aborted)
    const expected = scenario === 'revision' ? source + ' \n' : source
    assert.equal(await readFile('site/' + file, 'utf8'), expected)
    assert.equal(state.value, scenario === 'draft' ? 'New typing' : 'Unsaved typing')
    if (fails) return
    if (scenario in change)
      return assert.equal(await result.accept(() => assert.fail('Overwrote newer work')), false)

    // Same draft operation for typing, acceptance and Undo. Only Save calls the writer.
    const tab = new AbortController()
    const recovery = await openRecovery(file, [field], tab.signal)
    const edit = (value) => {
      recovery.write({ revision: disk.revision, original: disk.data, value: { [field]: value } })
      state.value = value
    }
    edit(state.value)
    const undo = []
    const replace = (text) => {
      const prior = state.value
      undo.push(() => state.value === text && edit(prior))
      edit(text)
    }
    assert.equal(await result.accept(replace, '<img>'), false)
    assert.equal(await result.accept(replace), true)
    assert.equal(state.value, 'Blue water')
    undo.pop()()
    assert.equal(state.value, 'Unsaved typing')
    assert.equal(await result.accept(replace, result.proposed + ' at dusk'), true)
    assert.equal(state.value, 'Blue water at dusk')
    edit('Later typing')
    assert.equal(undo.pop()(), false)
    assert.equal(state.value, 'Later typing')
    assert.equal(await result.accept(replace), false)
    edit('Unsaved typing')
    assert.equal(await result.accept(replace, result.proposed + ' at dusk'), true)
    tab.abort()
    assert.equal(await readFile('site/' + file, 'utf8'), source)
  })
}

test('operation logs exclude prompts, image, key, errors, drafts and replies', async () => {
  const events = await recent(root)
  assert.ok(events.some((e) => e.action === 'suggest' && e.result === 'error'))
  assert.ok(events.some((e) => e.action === 'suggest' && e.result === 'ok'))
  for (const secret of [key, ...Object.values(prompt), 'Blue water', 'typing', 'Private credit', 'iVBOR', 'rate_limit'])
    assert.ok(!JSON.stringify(events).includes(secret))
})
