import { join } from 'node:path'
import sharp from 'sharp'
import type { Section } from './cards.js'

// macOS CoreText ignores Sharp's fontfile. Keep this setting in the magazine.
if (process.platform === 'darwin') process.env.PANGOCAIRO_BACKEND ??= 'fontconfig'

// One 1200 × 630 print for both a section front and each of its articles.
export async function folio(root: string, art: Buffer, card: { title: string; section: Section }) {
  const ink = '#13333a'
  const paper = '#f8f5eb'
  const sun = '#de542b'
  const fontfile = join(root, 'sharing/DMSerifDisplay-Regular.ttf')
  async function type(value: string, size: number, height: number, color = ink) {
    const text = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    return sharp({ text: {
      text: '<span foreground="' + color + '">' + text + '</span>',
      font: 'DM Serif Display ' + size, fontfile, width: 490, rgba: true, wrap: 'word-char',
    } }).resize({ width: 526, height, fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true })
  }
  const words = Array.from(card.title.trim() || 'Untitled')
  const title = words.length > 120 ? words.slice(0, 119).join('') + '…' : words.join('')
  const headline = await type(title, 88, 328)
  const mark = Buffer.from(`<svg width="530" height="48" xmlns="http://www.w3.org/2000/svg">
    <circle cx="23" cy="21" r="15" fill="${sun}"/>
    <path d="M0 25q6-5 12 0t12 0 12 0 12 0v22H0" fill="${paper}"/>
    <path d="M0 25q6-5 12 0t12 0 12 0 12 0M0 34q6-5 12 0t12 0 12 0 12 0" fill="none" stroke="${ink}" stroke-width="3"/>
    <path d="M252 24H530" stroke="${ink}" stroke-width="2"/>
  </svg>`)
  return sharp({ create: { width: 1200, height: 630, channels: 3, background: paper } }).composite([
    { input: await sharp(art).resize(568, 630).png().toBuffer(), top: 0, left: 632 },
    { input: mark, top: 46, left: 52 },
    { input: (await type('Soundings', 36, 44)).data, top: 54, left: 112 },
    { input: headline.data, top: 315 - Math.floor(headline.info.height / 2), left: 52 },
    ...(title === card.section ? [] : [{ input: (await type(card.section.toUpperCase(), 28, 36, sun)).data, top: 550, left: 52 }]),
  ]).png().toBuffer()
}
