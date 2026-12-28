import { readFile } from 'node:fs/promises'

const react = `
import { createContext, createElement, useContext, useMemo, useSyncExternalStore } from 'react'
const Content = createContext(view())
export function ContentProvider({ path, record, children }) {
  const store = useMemo(() => view(path, record), [path, record])
  return createElement(Content.Provider, { value: store }, children)
}
export function useContent() {
  const store = useContext(Content)
  return useSyncExternalStore(store.subscribe, store.read, store.read)
}
`

// A preview reply can arrive synchronously. Finish hydration first and
// let an owner disposed in the same turn cancel the subscription.
const deferred = `
function afterMount(store, notify, schedule = queueMicrotask) {
  let active = true
  let stop
  schedule(() => {
    if (!active) return
    stop = store.subscribe(notify)
    // The initial refresh can synchronously dispose the owner.
    if (!active) stop()
  })
  return () => { active = false; stop?.() }
}
`

const svelte = `
import { readable } from 'svelte/store'
${deferred}
export function page(path) {
  const store = view(path)
  const read = () => store.read().pages[path]
  return readable(read(), set => afterMount(store, () => set(read())))
}
`

const solid = `
import { createSignal, onCleanup } from 'solid-js'
${deferred}
export function page(path) {
  const store = view(path)
  const read = () => store.read().pages[path]
  const [value, set] = createSignal(read())
  onCleanup(afterMount(store, () => set(read())))
  return value
}
`

const vue = `
import { onMounted, onScopeDispose, shallowRef } from 'vue'
${deferred}
export function usePage(path) {
  const store = view(path)
  const read = () => store.read().pages[path]
  const page = shallowRef(read())
  onScopeDispose(afterMount(store, () => { page.value = read() }, onMounted))
  return page
}
`

const bindings = { react, svelte, solid, vue }
export function reader(source: string) {
  for (const key of ['react', 'svelte', 'solid', 'vue'] as const)
    if (source === 'virtual:aux/' + key) return key
  return undefined
}

// Literal HMR dependencies let Vite stop updates here. Only emit imports
// available in this host. Never include event handling in a production build.
export async function liveModule(
  framework: keyof typeof bindings, dev: boolean, client: boolean, multi: boolean, entries: boolean,
) {
  const sources = [
    ['pages', multi ? 'pages' : 'page'],
    ['records', framework === 'react' && multi ? 'records' : ''],
    ['links', framework === 'react' && entries ? 'links' : ''],
  ] as const
  const lines: string[] = []
  for (const [key, name] of sources)
    lines.push(name ? `import ${key} from 'virtual:aux/${name}'` : `const ${key} = {}`)
  // Only the browser owns preview subscriptions. An SSR accept boundary
  // can leave the server runner serving an old snapshot after a file edit.
  const accepts = dev && client
  lines.push(`const data = { pages: ${multi ? 'pages' : "{'/': pages}"}, records, links }`,
    `export ${accepts && multi ? 'let' : 'const'} routes = Object.keys(data.pages)`)
  if (accepts) {
    lines.push(await readFile(new URL('./live-view.js', import.meta.url), 'utf8'),
      `const { view, update, dispose } = createLive(data, ${multi})`, 'if (import.meta.hot) {',
      'import.meta.hot.dispose(dispose)')
    for (const [key, name] of sources) {
      if (!name) continue
      const value = name === 'page' ? "{'/': next.default}" : 'next.default'
      const routes = name === 'pages' ? 'routes = Object.keys(next.default)' : ''
      lines.push(`import.meta.hot.accept('virtual:aux/${name}', next => {
  if (!next) return
  ${routes}
  update({ ${key}: ${value} })
})`)
    }
    lines.push('}', bindings[framework])
  } else if (framework === 'svelte') {
    lines.push("import { readable } from 'svelte/store'", 'export function page(path) { return readable(data.pages[path]) }')
  } else if (framework === 'vue') {
    lines.push("import { shallowRef } from 'vue'", 'export function usePage(path) { return shallowRef(data.pages[path]) }')
  } else if (framework === 'solid') {
    lines.push('export function page(path) { return () => data.pages[path] }')
  } else {
    lines.push('const content = { ...data, saved: data.pages }',
      'export function ContentProvider({ children }) { return children }',
      'export function useContent() { return content }')
  }
  if (framework === 'react') lines.push('export function usePage(path) { return useContent().pages[path] }',
    'export function useRecord(key) { return useContent().records[key] }')
  return lines.join('\n')
}
