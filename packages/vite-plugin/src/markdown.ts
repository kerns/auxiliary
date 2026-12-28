import type { Value } from './fields.js'
import { DuplicateKey } from './errors.js'
import {
  Document,
  isAlias,
  isMap,
  isScalar,
  isSeq,
  parseDocument,
  stringify,
  visit,
  type Pair,
  type Scalar,
  type YAMLSeq,
} from 'yaml'
import {
  emptyValue,
  listRows,
  listValue,
  Refused,
  rowKey,
  sameValue,
  unfit,
  type Described,
  type Row,
  type Rules,
} from './describe.js'

export type Edit = { from: number; to: number; text: string; rank?: number }
/** One field of a file: its value, and how to change it without touching the rest. */
export type Target = {
  value: Value
  from: number
  to: number
  encode(value: Value): string
  missing?: true
  /** Shown but not editable here. The reason is for the person editing. */
  locked?: string
  /** The file can't supply this field. A build stops on it. */
  problem?: string
  /** A described field edits whole lines of its own pair. Undefined means no change. */
  patch?(value: Value): Edit | undefined
}

const direct = 'Edit this YAML value directly in the file'
const directList = 'Edit this list directly in the file'

function some(node: unknown, test: (n: { comment?: string | null; commentBefore?: string | null; tag?: string; anchor?: string }) => unknown) {
  let found = false
  visit(isScalar(node) || isMap(node) || isSeq(node) || isAlias(node) ? node : null, {
    Alias() {
      found = true
    },
    Node(_key, n) {
      if (test(n)) found = true
    },
  })
  return found
}
// An anchor, tag or alias points a value somewhere a rewrite would break.
const tagged = (node: unknown) => some(node, (n) => n.tag || n.anchor)
// A comment on a value's own lines. Rewriting those lines would lose it.
const commented = (node: unknown) => isAlias(node) || some(node, (n) => n.comment || n.commentBefore)

// Sites often read their own front matter with a YAML 1.1 parser, where a plain no, on or 2024-01-01
// is not text. Quote fresh text that either version would read as something else. A key is text
// too: a row key named on would be the key true to that reader.
function legible(made: Document) {
  visit(made, {
    Scalar(key, node) {
      if (typeof node.value !== 'string' || node.type || /\n/.test(node.value)) return
      // As a key, << merges another map into this one for a YAML 1.1 reader.
      if (key === 'key' && node.value === '<<') node.type = 'QUOTE_DOUBLE'
      const plain = (version: '1.1' | '1.2') => new Document(node.value, { version }).toString({ lineWidth: 0 })
      if (plain('1.1') !== plain('1.2')) node.type = 'QUOTE_DOUBLE'
    },
  })
  return made
}

// Several lines on one line: JSON text is a YAML double-quoted scalar. Escape what YAML calls unprintable.
const oneLine = (value: string) =>
  JSON.stringify(value).replace(
    /[\u007f-\u009f\u2028\u2029]/g,
    (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'),
  )

// Keep Markdown opaque. Only an opening fence on the first line introduces
// metadata. A later horizontal rule belongs to the prose.
export function markdownFields(text: string, rules?: Rules) {
  const opening = /^---[ \t]*\r?\n/.exec(text)
  // Never publish a misplaced header as ordinary prose.
  if (!opening && /^\s*---[ \t]*(?:\r|\n)/.test(text))
    throw Error('Start front matter on the first line with LF or CRLF')
  const start = opening?.[0].length ?? 0
  const rest = text.slice(start)
  const end = start ? /(?:^|\n)(---[ \t]*(?:\r?\n|$))/.exec(rest) : null
  if (start && !end) throw Error('Missing closing front matter fence')
  const bodyStart = end ? start + end.index + end[0].length : 0
  const fence = end?.[1] ?? ''
  const header = end ? text.slice(start, bodyStart - fence.length) : ''
  const doc = parseDocument(header, { version: '1.2' })
  if (doc.errors.some(error => error.code === 'DUPLICATE_KEY'))
    throw new DuplicateKey('Expected unambiguous YAML front matter')
  if (doc.errors.length || doc.warnings.length || (doc.contents && !isMap(doc.contents)))
    throw Error('Expected unambiguous YAML front matter')
  if (doc.has('body')) throw Error('The body field is reserved for Markdown prose')

  const pairs = isMap(doc.contents) ? doc.contents.items : []
  const flow = isMap(doc.contents) && doc.contents.flow === true
  const newline = opening?.[0].endsWith('\r\n') ? '\r\n' : '\n'
  const order = [...(rules?.keys() ?? [])]
  // A key is its exact text. YAML's true and "true" are different keys.
  const find = (key: string) => pairs.find((pair) => isScalar(pair.key) && pair.key.value === key)
  const lineStart = (at: number) => header.lastIndexOf('\n', at - 1) + 1

  const lineEnd = (at: number) => {
    const next = header.indexOf('\n', at)
    return next < 0 ? header.length : next + 1
  }
  // "key:" with nothing after it. YAML hands it every comment line that follows. Only the ones
  // indented under it are its own: a comment at the margin reads as the next key's.
  function bare(pair: Pair) {
    const { key, value } = pair
    if (!isScalar(key) || !key.range || !isScalar(value) || value.value !== null || !value.range) return undefined
    if (value.range[0] !== value.range[1]) return undefined
    const line = lineEnd(key.range[1])
    let end = line
    while (end < header.length && /^[ \t]+#/.test(header.slice(end, lineEnd(end)))) end = lineEnd(end)
    return { end, noted: end > line || /^:[ \t]*#/.test(header.slice(key.range[1], line)) }
  }

  // Where a top-level pair's last line ends. A new key can follow any pair, whatever its value is.
  function after(pair: Pair) {
    const value = pair.value
    if (flow || !(isScalar(value) || isSeq(value) || isMap(value) || isAlias(value)) || !value.range)
      throw new Refused(direct)
    const empty = bare(pair)
    if (empty) return empty.end
    let to = value.range[2]
    if (to !== header.length && header[to - 1] !== '\n') {
      // An empty value ends at the colon. Take the rest of its line.
      const tail = /^[ \t]*\r?\n/.exec(header.slice(to))
      if (!tail) throw new Refused(direct)
      to += tail[0].length
    }
    return to
  }

  // The whole lines one top-level pair occupies, or a refusal when they aren't only its own.
  function lines(pair: Pair) {
    const key = pair.key
    const value = pair.value
    if (!isScalar(key) || !key.range || key.anchor || key.tag || flow) throw new Refused(direct)
    if (key.type !== 'PLAIN' && key.type !== 'QUOTE_DOUBLE' && key.type !== 'QUOTE_SINGLE') throw new Refused(direct)
    if (isAlias(value)) throw new Refused(direct)
    const from = key.range[0]
    if (lineStart(from) !== from || /[\r\n]/.test(header.slice(from, key.range[1]))) throw new Refused(direct)
    return { from, to: after(pair), key: header.slice(key.range[0], key.range[1]) }
  }

  // A comment directly above a key reads as that key's. Removing the key would hand it to the next one.
  function above(pair: Pair) {
    const key = pair.key
    if (!isScalar(key) || !key.range) return true
    return !!key.commentBefore || /(?:^|\n)[ \t]*#[^\n]*\n$/.test(header.slice(0, lineStart(key.range[0])))
  }
  // A comment on the pair's own lines. After an empty value that is one on the key's line, or indented under it.
  function beside(pair: Pair) {
    if (isScalar(pair.key) && pair.key.comment) return true
    const empty = bare(pair)
    return empty ? empty.noted : commented(pair.value)
  }

  function keyText(key: string) {
    const made = key === '<<' ? '"<<"' : legible(new Document(key)).toString({ lineWidth: 0 }).trimEnd()
    if (/[\r\n]/.test(made)) throw new Refused(direct)
    return made
  }

  function pairText(key: string, value: string | boolean, style?: Scalar.Type) {
    const made = new Document({ k: value })
    const node = made.get('k', true)
    if (isScalar(node) && typeof value === 'string' && /\n/.test(value)) node.type = style ?? 'BLOCK_LITERAL'
    return (key + legible(made).toString({ lineWidth: 0 }).slice(1)).replace(/\n/g, newline)
  }

  // After the nearest described key before this one that the file has, else after the last key.
  // Never before a key: a comment above it would change owner.
  function insertion(rank: number, made: string): Edit {
    if (!start) throw new Refused('Add front matter to this file first')
    if (flow) throw new Refused(direct)
    const prior = order.slice(0, rank).reverse().map(find).find((pair) => pair !== undefined) ?? pairs.at(-1)
    // Front matter with no keys but something in it, a comment or an end marker, has no safe place.
    if (!prior && header.trim()) throw new Refused(direct)
    const at = prior ? after(prior) : header.length
    return { from: start + at, to: start + at, text: made, rank }
  }

  // Whole lines of one pair. With keep, an empty value stays as a line: a comment above still has its key.
  function scalarPatch(key: string, rule: Described, rank: number, pair: Pair | undefined, keep = false) {
    return (value: Value): Edit | undefined => {
      // Off and empty are how an absent key reads, so that is how they are stored.
      const empty = value === '' || value === false
      if (!pair) return empty ? undefined : insertion(rank, pairText(keyText(key), value))
      const node = pair.value
      if (!isScalar(node)) throw new Refused(direct)
      if (node.value === value || (node.value === null && value === emptyValue(rule))) return undefined
      if (tagged(node) || beside(pair)) throw new Refused(direct)
      const own = lines(pair)
      if (empty && !keep) return { from: start + own.from, to: start + own.to, text: '', rank }
      const block = node.type === 'BLOCK_LITERAL' || node.type === 'BLOCK_FOLDED' ? node.type : undefined
      return { from: start + own.from, to: start + own.to, text: pairText(own.key, value, block), rank }
    }
  }

  // An alias reads as the value it points at. It is shown, and never rewritten.
  const real = (node: unknown) => (isAlias(node) ? node.resolve(doc) : node)

  // Read a row from its nodes. Converting to objects first would merge distinct keys.
  function rowOf(entry: unknown, rule: Described & { kind: 'list' }) {
    const item = real(entry)
    if (!rule.of) return isScalar(item) && typeof item.value === 'string' ? { row: item.value, strict: true } : undefined
    if (!isMap(item)) return undefined
    const row: Record<string, string | boolean> = {}
    let strict = true
    for (const pair of item.items) {
      const key = isScalar(pair.key) && typeof pair.key.value === 'string' ? pair.key.value : undefined
      const sub = key !== undefined && Object.hasOwn(rule.of, key) ? rule.of[key] : undefined
      if (key === undefined || !sub) {
        strict = false
        continue
      }
      const held = real(pair.value)
      const v = isScalar(held) ? held.value : undefined
      // "label:" with nothing after it reads as a key left out. The list is shown, and left alone.
      if (v === null && !Object.hasOwn(row, key)) {
        strict = false
        continue
      }
      if (Object.hasOwn(row, key) || (sub.kind === 'switch' ? typeof v !== 'boolean' : typeof v !== 'string'))
        return undefined
      if (typeof v === 'string' || typeof v === 'boolean') row[key] = v
    }
    return { row, strict }
  }

  // A list this editor may rewrite: block style, one item after another from
  // the line after its key, each starting "- " at the same indent, nothing else.
  function tiles(pair: Pair, seq: YAMLSeq) {
    if (seq.flow || tagged(seq) || commented(seq) || !seq.range || !isScalar(pair.key) || !pair.key.range) return undefined
    const first = seq.items[0]
    if (!first) return undefined
    const indent = seq.range[0] - lineStart(seq.range[0])
    if (!/^:[ \t]*\r?\n$/.test(header.slice(pair.key.range[1], lineStart(seq.range[0])))) return undefined
    const slices: string[] = []
    let at = lineStart(seq.range[0])
    for (const item of seq.items) {
      if (!(isScalar(item) || isMap(item)) || !item.range || (isMap(item) && item.flow)) return undefined
      const [from, , to] = item.range
      if (lineStart(from) !== at || header.slice(at, from) !== ' '.repeat(indent) + '- ') return undefined
      if (header[to - 1] !== '\n') return undefined
      slices.push(header.slice(at, to))
      at = to
    }
    return at === seq.range[2] ? { indent, slices } : undefined
  }

  function listField(key: string, rule: Described & { kind: 'list' }, rank: number, pair: Pair | undefined): Target {
    const none = { from: 0, to: 0, encode: () => { throw new Refused(directList) } }
    const node = real(pair?.value)
    const empty = !pair || (isScalar(node) && node.value === null)
    const rows: Row[] = []
    let source: { indent: number; slices: string[] } | undefined
    if (pair && empty && (tagged(node) || beside(pair))) return { ...none, value: '[]', locked: directList }
    // A pick of several may be stored as its one ID. It reads as a list of one, and is written as a list.
    const one =
      rule.from !== undefined && pair && isScalar(node) && typeof node.value === 'string' && !/[\r\n]/.test(node.value)
        ? node.value
        : undefined
    if (one !== undefined && pair) {
      if (one.trim()) rows.push(one)
      // With a comment, an anchor or an alias its lines aren't only its own: it is shown, and left alone.
      if (!one.trim() || isAlias(pair.value) || tagged(node) || beside(pair))
        return { ...none, value: listValue(rows), locked: directList }
    } else if (!empty) {
      if (!isSeq(node)) return { ...none, value: '[]', locked: directList, problem: 'Expected a list for "' + key + '"' }
      let strict = true
      for (const item of node.items) {
        const read = rowOf(item, rule)
        if (!read) return { ...none, value: '[]', locked: directList, problem: 'Unsupported row in "' + key + '"' }
        if (!read.strict || (typeof read.row === 'string' ? /[\r\n]/.test(read.row) : Object.values(read.row).some((v) => typeof v === 'string' && /[\r\n]/.test(v))))
          strict = false
        rows.push(read.row)
      }
      source = node.items.length ? tiles(pair, node) : undefined
      // An empty list is only rewritable when it is exactly "[]" with nothing around it.
      const emptyList =
        !node.items.length && !tagged(node) && !commented(node) && !!node.range && header.slice(node.range[0], node.range[1]) === '[]'
      if (!strict || isAlias(pair.value) || (!source && !emptyList))
        return { ...none, value: listValue(rows), locked: directList }
    }
    const value = listValue(rows)
    return {
      ...none,
      value,
      patch(next: Value): Edit | undefined {
        const proposed = listRows(next, rule)
        if (!proposed) throw new Refused('Check the rows of "' + key + '"')
        if (sameValue(rule, next, value)) return undefined
        if (!pair) {
          return proposed.length ? insertion(rank, keyText(key) + ':' + newline + listText(proposed, [], [], 2)) : undefined
        }
        const own = lines(pair)
        const at = { from: start + own.from, to: start + own.to, rank }
        // With a comment above, an emptied list keeps its key.
        if (!proposed.length) return { ...at, text: above(pair) ? own.key + ': []' + newline : '' }
        return { ...at, text: own.key + ':' + newline + listText(proposed, rows, source?.slices ?? [], source?.indent ?? 2) }
      },
    }
  }

  // An untouched row keeps its own text. A new or changed row is written fresh at the same indent.
  function listText(proposed: readonly Row[], current: readonly Row[], slices: readonly string[], indent: number) {
    const want = proposed.map(rowKey)
    const have = slices.length === current.length ? current.map(rowKey) : []
    const kept = new Map<number, number>()
    const used = new Set<number>()
    const keep = (to: number, from: number) => {
      kept.set(to, from)
      used.add(from)
    }
    // Rows before and after the change keep their own text, position for position. That settles
    // one edit, insert, removal or move exactly, whatever other rows read the same.
    let head = 0
    while (head < have.length && head < want.length && have[head] === want[head]) keep(head, head++)
    let tail = 0
    while (
      tail < have.length - head &&
      tail < want.length - head &&
      have[have.length - 1 - tail] === want[want.length - 1 - tail]
    ) {
      tail++
      keep(want.length - tail, have.length - tail)
    }
    // Between them, rows still in the same order keep theirs. Past a few thousand changed rows
    // this is skipped, and a row keeps the text of the first row that reads the same.
    const n = have.length - head - tail
    const m = want.length - head - tail
    if (n * m <= 4_000_000) {
      const size = m + 1
      const table = new Uint32Array((n + 1) * size)
      const equal = (i: number, j: number) => have[head + i - 1] === want[head + j - 1]
      for (let i = 1; i <= n; i++)
        for (let j = 1; j <= m; j++)
          table[i * size + j] = equal(i, j)
            ? (table[(i - 1) * size + j - 1] ?? 0) + 1
            : Math.max(table[(i - 1) * size + j] ?? 0, table[i * size + j - 1] ?? 0)
      for (let i = n, j = m; i > 0 && j > 0; ) {
        if (equal(i, j)) keep(head + --j, head + --i)
        else if ((table[(i - 1) * size + j] ?? 0) >= (table[i * size + j - 1] ?? 0)) i--
        else j--
      }
    }
    // A row that moved keeps the text of a row that reads the same.
    want.forEach((row, to) => {
      if (kept.has(to)) return
      const from = have.findIndex((item, i) => item === row && !used.has(i))
      if (from >= 0) keep(to, from)
    })
    return proposed
      .map((row, to) => {
        const slice = slices[kept.get(to) ?? -1]
        if (slice !== undefined) return slice
        return legible(new Document([row]))
          .toString({ lineWidth: 0 })
          .split('\n')
          .map((line) => (line ? ' '.repeat(indent) + line : line))
          .join(newline)
      })
      .join('')
  }

  // One decision, made on reading: a pair whose lines aren't only its own is shown and left alone.
  function describedField(key: string, rule: Described): Target {
    const target = readField(key, rule)
    const pair = find(key)
    if (!pair || target.locked) return target
    try {
      lines(pair)
      return target
    } catch (error) {
      if (!(error instanceof Refused)) throw error
      const why = rule.kind === 'list' ? directList : direct
      const encode = () => {
        throw new Refused(why)
      }
      return { value: target.value, from: 0, to: 0, encode, locked: why, ...(target.problem && { problem: target.problem }) }
    }
  }

  function readField(key: string, rule: Described): Target {
    const rank = order.indexOf(key)
    const pair = find(key)
    const none = { from: 0, to: 0, encode: () => { throw new Refused(direct) } }
    if (rule.kind === 'list') return listField(key, rule, rank, pair)
    const node = real(pair?.value)
    if (!pair || (isScalar(node) && node.value === null)) {
      const held = !!pair && (tagged(node) || beside(pair))
      return {
        ...none,
        value: emptyValue(rule),
        ...(held ? { locked: direct } : { patch: scalarPatch(key, rule, rank, pair, !!pair && above(pair)) }),
      }
    }
    const value = isScalar(node) ? node.value : undefined
    if (rule.kind === 'switch' ? typeof value !== 'boolean' : typeof value !== 'string')
      return {
        ...none,
        value: emptyValue(rule),
        locked: direct,
        problem: 'Expected ' + (rule.kind === 'switch' ? 'true or false' : 'text') + ' for "' + key + '"',
      }
    if (typeof value !== 'string' && typeof value !== 'boolean') throw new Refused(direct)
    const why = tagged(pair.value) ? direct : typeof value === 'string' ? unfit(rule, value) : undefined
    if (why) return { ...none, value, locked: why }
    const single = scalarField(key, node)
    const source = header.slice(single.from - start, single.to - start)
    // A comment beside the value holds it to its line.
    const pinned = beside(pair)
    if (pinned && /[\r\n]/.test(source)) return { ...none, value, locked: direct }
    const keep = above(pair)
    const whole = scalarPatch(key, rule, rank, pair, keep)
    const inPlace = (text: string): Edit => ({ from: single.from, to: single.to, text, rank })
    // Plain text replaces plain text as plain text, unless YAML would then read it as something
    // else: an edit changes the words, not how the file writes them.
    const id = rule.kind === 'text' && isScalar(node) && node.type === 'PLAIN'
    const one = (next: Value) => {
      const quoted = single.encode(next)
      if (!id || typeof next !== 'string' || !next) return quoted
      const plain = legible(new Document(next)).toString({ lineWidth: 0 }).replace(/\n$/, '')
      // Plain only where one line of it reads back as the same text, a comment after it or not.
      return !/[\r\n]/.test(plain) && parseDocument('k: ' + plain + ' # c\n').get('k') === next ? plain : quoted
    }
    return {
      ...single,
      patch(next: Value): Edit | undefined {
        if (next === value) return undefined
        const multi = typeof next === 'string' && /\n/.test(next)
        // JSON text is a YAML double-quoted scalar, so several lines fit on the one line the comment is on.
        if (pinned) return inPlace(typeof next === 'string' && multi ? oneLine(next) : one(next))
        // Off and empty leave the file, unless a comment above would lose its key.
        if (((next === '' || next === false) && !keep) || multi || /[\r\n]/.test(source)) return whole(next)
        // One line replacing one line changes only the value, as it always has.
        return inPlace(one(next))
      },
    }
  }

  function scalarField(key: string, node = doc.get(key, true)) {
    if (!isScalar(node) || (typeof node.value !== 'string' && typeof node.value !== 'boolean') || !node.range)
      throw Error('Expected text or boolean field "' + key + '"')
    const [from, to] = node.range
    return {
      value: node.value,
      from: start + from,
      to: start + to,
      encode(value: Value) {
        if (
          node.anchor ||
          node.tag ||
          /[\r\n]/.test(header.slice(from, to)) ||
          (typeof value === 'string' && /[\r\n]/.test(value))
        )
          throw Error(direct)
        if (typeof value === 'boolean') return String(value)
        return stringify(value, { defaultStringType: 'QUOTE_DOUBLE', lineWidth: 0 }).trimEnd()
      },
    }
  }

  const field = (key: string): Target => {
    if (key === 'body') {
      // An empty document may end immediately after the closing fence.
      const separator = end && !fence.endsWith('\n') ? (opening?.[0].endsWith('\r\n') ? '\r\n' : '\n') : ''
      return {
        value: text.slice(bodyStart),
        from: bodyStart,
        to: text.length,
        encode: (value: Value) => separator + value,
      }
    }
    const rule = rules?.get(key)
    return rule ? describedField(key, rule) : scalarField(key)
  }
  // Field lookup takes text keys. Leave out others instead of renaming them.
  const entries = (): [string, unknown][] => [
    ...pairs.flatMap(({ key, value }): [string, unknown][] =>
      isScalar(key) && typeof key.value === 'string'
        ? [[key.value, isScalar(value) ? value.value : undefined]]
        : [],
    ),
    ['body', text.slice(bodyStart)],
  ]
  // Every comment in the front matter, wherever the YAML library files it.
  function comments() {
    const found: (string | null | undefined)[] = [doc.commentBefore, doc.comment]
    visit(doc, {
      Node(_key, node) {
        found.push(node.commentBefore, node.comment)
      },
    })
    return found
      .flatMap((comment) => (comment ?? '').split('\n'))
      .filter(Boolean)
      .sort()
  }
  // The comment lines directly above a key, as written. That is whose they read as.
  function over(at: number) {
    let from = at
    while (from > 0 && /^[ \t]*#/.test(header.slice(lineStart(from - 1), from))) from = lineStart(from - 1)
    return header.slice(from, at)
  }
  // To prove an edit moved nothing else: no comment is gained or lost anywhere, and every other
  // top-level pair reads from the same source text under the same comment lines.
  const others = (changed: ReadonlySet<string>) => [
    ...comments(),
    ...pairs.flatMap((pair) => {
      const key = isScalar(pair.key) ? pair.key : undefined
      const value = pair.value
      if (!key?.range) return ['?']
      if (typeof key.value === 'string' && changed.has(key.value)) return []
      const to =
        bare(pair)?.end ??
        ((isScalar(value) || isSeq(value) || isMap(value) || isAlias(value)) && value.range ? value.range[2] : key.range[2])
      return [over(lineStart(key.range[0])) + header.slice(key.range[0], to)]
    }),
  ]
  return { field, entries, others, hasFrontMatter: !!opening }
}
