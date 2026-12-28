import assert from 'node:assert/strict'
import { test } from 'node:test'
import { staticSvg } from '../packages/vite-plugin/dist/static-svg.js'

const wrap = (body, extra = '') =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ' + extra + '>' + body + '</svg>'
const shape = '<path fill="none" stroke="currentColor" d="M2 4 L18 21 Z"/>'
test('static vectors are rebuilt from bounded geometry and rejected as a whole on unsupported input', () => {
  const svg = staticSvg(
    Buffer.from('<?xml version="1.0" encoding="UTF-8"?>' + wrap(shape, 'aria-label="private"')),
  )
  assert.ok(!svg.data.includes('private'))
  assert.deepEqual(staticSvg(svg.data), svg)
  for (const input of [
    wrap(shape, 'onload="x"'),
    wrap(shape, 'xmlns:x="urn:x"'),
    wrap(shape, 'height="10" width="0"'),
    wrap(shape, 'viewBox="0 0 2 2"'),
    wrap(shape, 'style="fill:red"'),
    wrap(shape, 'fill="url(#other)"'),
    wrap(shape + '<foreignObject/>'),
    wrap(shape + '<image href="x"/>'),
    wrap(shape + '<use/>'),
    wrap(shape + '<animate/>'),
    wrap(shape + '<script/>'),
    wrap(shape + '<?xml-stylesheet?>'),
    wrap(shape + '<![CDATA[x]]>'),
    '<!DOCTYPE svg>' + wrap(shape),
    wrap(shape + '&#65;'),
    wrap(shape) + wrap(shape),
    wrap(shape) + 'junk',
    wrap('<g>'.repeat(25) + shape + '</g>'.repeat(25)),
    wrap('<circle/>'.repeat(2048)),
    wrap('<path d="M1e999 10"/>'),
    wrap('<path d="M1 3L"/>'),
    wrap('<path d="M0 0' + 'H1'.repeat(16384) + '"/>'),
    wrap(shape + ' '.repeat(512 * 1024)),
    Buffer.from(wrap(shape), 'utf16le'),
    Buffer.concat([Buffer.from(wrap(shape)), Buffer.from([255])]),
  ])
    assert.throws(() => staticSvg(Buffer.from(input)), String(input).slice(0, 120))
})
