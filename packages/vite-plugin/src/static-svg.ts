import sax from 'sax'
import { SVGPathData } from 'svg-pathdata'

// Only emit geometry. Never hand the supplied XML to a renderer, even for a thumbnail.
const namespace = 'http://www.w3.org/2000/svg'
const limit = 512 * 1024
const shapes = new Map([
  ['svg', ['viewBox', 'width', 'height', 'xmlns']],
  ['g', []],
  ['path', ['d']],
  ['circle', ['cx', 'cy', 'r']],
  ['ellipse', ['cx', 'cy', 'rx', 'ry']],
  ['rect', ['x', 'y', 'width', 'height', 'rx', 'ry']],
  ['line', ['x1', 'y1', 'x2', 'y2']],
  ['polygon', ['points']],
  ['polyline', ['points']],
])
const paint = /^(?:[a-zA-Z]{1,24}|#(?:[\da-fA-F]{3,4}|[\da-fA-F]{6}|[\da-fA-F]{8}))$/
const styles = new Map([
  ['color', paint],
  ['fill', paint],
  ['stroke', paint],
  ['fill-rule', /^(evenodd|nonzero)$/],
  ['stroke-linecap', /^(round|square|butt)$/],
  ['stroke-linejoin', /^(round|bevel|miter)$/],
])
const numeric = new Set(['opacity', 'fill-opacity', 'stroke-opacity', 'stroke-width', 'stroke-miterlimit'])
function reject(): never {
  throw Error('Export a static SVG with paths, simple shapes and solid colors')
}
function bounded(n: number) {
  if (!Number.isFinite(n) || Math.abs(n) > 1e6) reject()
  return n
}
function number(value: string) {
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) reject()
  return bounded(Number(value))
}
function numbers(value: string) {
  return value
    .trim()
    .split(/[\s,]+/)
    .map(number)
}
function size(value: string) {
  const n = number(value.replace(/px$/, ''))
  if (n <= 0 || n > 16384) reject()
  return n
}

function transforms(value: string) {
  const parts = value.split(/(?<=\))[\s,]*/)
  if (parts.length > 8) reject()
  return parts
    .map((part) => {
      const match = /^(translate|scale|rotate|matrix)\(([^()]+)\)$/.exec(part)
      if (!match?.[2]) reject()
      const args = numbers(match[2])
      const arity = match[1] === 'matrix' ? [6] : match[1] === 'rotate' ? [1, 3] : [1, 2]
      if (!arity.includes(args.length)) reject()
      return match[1] + '(' + args.join(' ') + ')'
    })
    .join(' ')
}

export function staticSvg(bytes: Buffer) {
  if (bytes.length > limit) reject()
  const xml = new TextDecoder('utf-8', { fatal: true })
    .decode(bytes)
    .replace(
      /^<\?xml\s+version=["']1\.0["'](?:\s+encoding=["']utf-8["'])?(?:\s+standalone=["'](?:yes|no)["'])?\s*\?>/i,
      '',
    )
  if (!/^\s*<svg[\s>]/.test(xml) || /[&\x00-\x08\x0b\x0c\x0e-\x1f]|<\?|<!/.test(xml)) reject()
  const parser = sax.parser(true)
  let width = 0,
    height = 0,
    nodes = 0,
    segments = 0
  const stack: string[] = []
  const output: string[] = []
  parser.onerror = reject
  let attributesSeen = 0
  parser.onattribute = () => {
    if (++attributesSeen > 24) reject()
  }
  parser.ontext = (text) => {
    if (text.trim()) reject()
  }
  parser.onopentag = ({ name, attributes }) => {
    const allowed = shapes.get(name)
    if (!allowed || ++nodes > 2048 || stack.length >= 24) reject()
    if (nodes === 1) {
      if (name !== 'svg') reject()
    } else if (name === 'svg' || !['svg', 'g'].includes(stack.at(-1) ?? '')) reject()
    // sax keeps the first duplicate. No permitted attribute value contains '='.
    const tag = xml.slice(parser.startTagPosition - 1, parser.position)
    const entries = Object.entries(attributes)
    if (tag.split('=').length !== entries.length + 1) reject()
    attributesSeen = 0
    stack.push(name)
    output.push('<' + name)
    for (const [key, raw] of entries) {
      if (typeof raw !== 'string') reject()
      let value = raw.trim()
      const style = styles.get(key)
      if (style) {
        if (!style.test(value)) reject()
      } else if (numeric.has(key)) {
        value = String(number(value))
      } else if (key === 'transform') {
        value = transforms(value)
      } else if (name === 'svg' && ['role', 'aria-label', 'version'].includes(key)) continue
      else if (name === 'svg' && key === 'preserveAspectRatio') {
        if (!/^(none|x(Min|Mid|Max)Y(Min|Mid|Max)( (meet|slice))?)$/.test(value)) reject()
      } else if (!allowed.includes(key)) reject()
      else if (name === 'svg') continue
      else if (key === 'd') {
        const path = new SVGPathData(value)
        if (path.commands[0]?.type !== SVGPathData.MOVE_TO) reject()
        segments += path.commands.length
        for (const command of path.commands)
          for (const arg of Object.values(command)) if (typeof arg === 'number') bounded(arg)
        value = path.encode()
      } else if (key === 'points') {
        const points = numbers(value)
        if (points.length < 4 || points.length % 2) reject()
        segments += points.length / 2
        value = points.join(' ')
      } else value = String(number(value))
      if (segments > 16384 || /["&<>]/.test(value)) reject()
      output.push(' ' + key + '="' + value + '"')
    }
    if (name === 'svg') {
      const { xmlns, viewBox, width: w, height: h } = attributes
      if (xmlns !== namespace || (w === undefined) !== (h === undefined)) reject()
      const box = viewBox === undefined ? [0, 0, size(String(w)), size(String(h))] : numbers(String(viewBox))
      if (box.length !== 4 || (box[2] ?? 0) <= 0 || (box[3] ?? 0) <= 0) reject()
      const x = size(String(w ?? box[2])),
        y = size(String(h ?? box[3]))
      width = Math.max(1, Math.round(x))
      height = Math.max(1, Math.round(y))
      output.push(
        ' xmlns="' + namespace + '" viewBox="' + box.join(' ') + '" width="' + x + '" height="' + y + '"',
      )
    } else if (name === 'path' && !attributes.d) reject()
    output.push('>')
  }
  parser.onclosetag = () => output.push('</' + stack.pop() + '>')
  parser.write(xml).close()
  const data = Buffer.from(output.join(''))
  if (!width || stack.length || nodes < 2 || data.length > limit) reject()
  return { data, width, height, format: 'svg' as const }
}
