export function reserved(value: string) {
  if (!/^\/(?!\/)/.test(value)) return false
  // Browsers resolve dot segments before requesting a local path.
  const path = URL.parse(value, 'https://example.invalid/')?.pathname
  return !!path && /^\/_ref(?:\/|$)/i.test(path)
}

// Validation is local. A syntactically valid address need not be reachable.
export function validLink(href: string) {
  if (/[\s<>\\\x00-\x1f\x7f\uD800-\uDFFF]/u.test(href)) return false
  if (/^mailto:/i.test(href)) {
    const [recipients, headers] = href.slice(7).split('?', 2)
    if (href.includes('#')) return false
    return recipients ? recipients.split(',').every(to => /^[^@]+@[^@]+$/.test(to)) : !!headers
  }
  if (/^tel:/i.test(href)) return /^tel:\+?[\d().-]*\d[\d().-]*(?:;ext=\d+)?$/i.test(href)
  if (/^https?:\/\/[^/?#]/i.test(href)) return URL.canParse(href)
  return /^(?:\/(?!\/)|#.)/.test(href) && URL.canParse(href, 'https://example.invalid/')
}
