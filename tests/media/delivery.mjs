import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cloudflareImage, nextImage } from '../../examples/soundings/delivery.js'
import { pictureFrame } from '../../examples/soundings/frame.js'

test('standalone Next.js and Cloudflare delivery retain the same off-center frame', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'aux-delivery-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  execFileSync('npm', [
    'install',
    '--prefix',
    root,
    '--prefer-offline',
    '--ignore-scripts',
    '--no-fund',
    '--no-audit',
    'next@16.5.2',
    'react@19.2.8',
    'react-dom@19.2.8',
  ])
  const { getImageProps } = createRequire(join(root, 'test.cjs'))('next/image')
  const asset = { src: '/photos/sea.webp', width: 1600, height: 900 }
  const frame = pictureFrame(asset, '0.1 0 0.6 1', '0.25 0.75')
  assert.equal(frame.style.transform, 'translate(-25%, -75%)')
  assert.equal(frame.sizes, 'min(180vw, 1880px)')
  const alt = 'Across the sound'
  const cloud = cloudflareImage(asset, alt, frame)
  assert.equal(
    cloud.srcSet,
    [640, 1280, 1600]
      .map((w) => '/cdn-cgi/image/width=' + w + ',format=auto/photos/sea.webp ' + w + 'w')
      .join(', '),
  )
  const next = nextImage(getImageProps, asset, alt, frame)
  assert.ok(next.srcSet.includes(encodeURIComponent(asset.src)))
  for (const props of [cloud, next]) {
    assert.equal(props.alt, alt)
    assert.equal(props.sizes, frame.sizes)
    for (const key of Object.keys(frame.style)) assert.equal(props.style[key], frame.style[key])
  }
  for (const deliver of [cloudflareImage, nextImage.bind(null, getImageProps)]) {
    const svg = deliver({ ...asset, src: '/prints/cove.svg' }, alt, frame)
    assert.equal(svg.src, '/prints/cove.svg')
    assert.equal(svg.srcSet, undefined)
    assert.equal(svg.style.transform, frame.style.transform)
    assert.throws(() => deliver({ ...asset, src: '//outside.example/photo.jpg' }, alt, frame))
    assert.throws(() => deliver({ ...asset, src: '/photos/../private.png' }, alt, frame))
  }
})
