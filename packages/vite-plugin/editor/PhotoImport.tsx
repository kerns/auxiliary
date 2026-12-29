import { usePickerSession, type PickerTarget } from './PickerSession'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ImagePlus } from 'lucide-react'
import { object, parseJson, text } from '../src/json'
import { folderKey, readFolders, writeFolders } from '../src/folders'
import type { ImageView } from '../src/image-fields'
import type { useSession } from './session'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { StatusNote } from './StatusNote'

const formats = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
const vector = (file: File) => file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)

// A catalog change reloads the host. A pending receipt is only a warning.
// Only the server-confirmed key can propose a discardable edit to defaults.
const receipt = 'auxiliary:import-folder:'

export function useImportedFolder(
  session: ReturnType<typeof useSession>,
  view: ImageView,
  activate: (folder: string) => void,
) {
  const [recent, reveal] = useState<string>()
  const { disk, ready } = session
  const [notice, warn] = useState<{ message: string; id?: string }>()
  useLayoutEffect(() => {
    if (!disk || !ready || view.key || !view.importRevision) return
    let value: unknown
    try {
      const raw = sessionStorage.getItem(receipt + disk.id)
      if (!raw) return
      value = parseJson(raw)
      if (!object(value) || value.revision === view.importRevision) return
      sessionStorage.removeItem(receipt + disk.id)
    } catch {
      return
    }
    const { key, folder, until } = value
    if (typeof until !== 'number') return
    const asset = view.assets.find((item) => item.key === key)
    if (!asset) {
      if (until >= Date.now())
        warn({ message: 'Import interrupted. Check the library and choose a folder if needed.' })
      return
    }
    if (value.drop && until >= Date.now()) reveal(asset.id)
    if (!view.folders || !text(folder)) return
    const raw = disk.values[folderKey]
    if (typeof raw !== 'string') return
    const next = readFolders(raw)
    if (next.filed.has(asset.id)) return
    if (
      until < Date.now() ||
      !next.folders.has(folder) ||
      session.draft ||
      session.saving ||
      session.error ||
      session.blocked ||
      session.storageError
    ) {
      warn({ id: asset.id, message: 'Photo added without a folder. Choose a folder in Info.' })
      return
    }
    if (value.drop) activate(folder)
    next.filed.set(asset.id, folder)
    session.edit(folderKey, writeFolders(raw, next))
  }, [disk, ready, view, activate])
  const current = session.values[folderKey]
  const filed = notice?.id && typeof current === 'string' && readFolders(current).filed.has(notice.id)
  return { recent, filingNotice: notice && !filed && <StatusNote>{notice.message}</StatusNote> }
}

function upload(file: File, revision: string, report: (fraction: number | undefined) => void) {
  return new Promise<XMLHttpRequest>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/__auxiliary/photo')
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.setRequestHeader('X-Auxiliary', 'editor')
    xhr.setRequestHeader('X-Auxiliary-Public-Copy', 'yes')
    xhr.setRequestHeader('X-Auxiliary-Revision', revision)
    xhr.responseType = 'json'
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total) report(event.loaded / event.total)
    }
    xhr.upload.onload = () => report(undefined)
    xhr.onload = () => resolve(xhr)
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => reject(Error('Upload interrupted'))
    xhr.timeout = 120000
    xhr.send(file)
  })
}

function UploadTile({
  file,
  progress,
  url,
}: {
  file: File
  progress: number | undefined
  url: string | undefined
}) {
  const tile = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    tile.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const phase = progress === undefined ? 'Processing' : 'Uploading'
  return (
    <div ref={tile} className="upload-tile">
      <div className="media-thumb">
        {url ? (
          <img src={url} alt="Uploaded photo" />
        ) : (
          <progress max={1} value={progress} aria-label={phase} />
        )}
      </div>
      <span className="media-text" title={file.name}>
        {file.name}
      </span>
      <small>
        {url ? 'Added' : phase + (progress === undefined ? '…' : ' ' + Math.floor(progress * 100) + '%')}
      </small>
    </div>
  )
}

type Destination = { folder: string; label: string }

type RenderGrid = (addImage?: ReactNode, uploadTile?: ReactNode) => ReactNode

export function PickerImport({
  target,
  lock,
  children,
}: {
  target: PickerTarget
  lock: (busy: boolean) => void
  children: RenderGrid
}) {
  const picker = usePickerSession()
  if (!picker) return children()
  return (
    <PhotoImport
      revision={picker.revision}
      reason={picker.reason}
      placement={{ start: () => picker.start(target), lock }}
    >
      {children}
    </PhotoImport>
  )
}

export function PhotoImport({
  revision,
  reason,
  placement,
  reviewDrop = false,
  record,
  folders,
  active = '',
  onAdded,
  children,
}: {
  revision: string
  reason: string
  placement?: { start: () => Promise<(key?: string) => void>; lock: (busy: boolean) => void }
  reviewDrop?: boolean
  record?: string | undefined
  folders?: ReadonlyMap<string, string> | undefined
  active?: string
  onAdded?: (key: string) => void
  children: (addImage: ReactNode, uploadTile: ReactNode, importing: boolean) => ReactNode
}) {
  // A native drop must see the latest selection and page draft.
  const drop = useEffectEvent((files: FileList, id: string) => choose(files, id, !reviewDrop))
  const placing = !!placement
  const pending = useRef(false)
  const action = useRef<HTMLButtonElement>(null)
  const restore = useRef(false)
  const description = useId()
  const [addedRevision, setAddedRevision] = useState<string>()
  const added = revision === addedRevision
  const input = useRef<HTMLInputElement>(null)
  const chooserFolder = useRef('')
  const [picked, setPicked] = useState<{ file: File; url: string; to: Destination | undefined }>()
  const [busy, setBusy] = useState(false)
  const [uploaded, setUploaded] = useState<string>()
  const [dropped, setDropped] = useState<File>()
  const [progress, report] = useState<number>()
  const [stalled, stall] = useState(false)
  const importing = !!picked || busy || added
  const lock = placement?.lock
  useLayoutEffect(() => {
    lock?.(importing)
    return () => lock?.(false)
  }, [lock, importing])
  useEffect(() => {
    if (!added) return
    stall(false)
    const timer = setTimeout(() => stall(true), 5000)
    return () => clearTimeout(timer)
  }, [added])
  const [error, setError] = useState('')
  useLayoutEffect(() => {
    if (error && !picked)
      input.current?.parentElement?.querySelector('.status-note')?.scrollIntoView({ block: 'nearest' })
  }, [error, picked])
  useEffect(
    () => () => {
      if (picked?.url) URL.revokeObjectURL(picked.url)
    },
    [picked],
  )

  function cancel() {
    if (busy) return
    restore.current = true
    setPicked(undefined)
    setError('')
  }

  useLayoutEffect(() => {
    if (restore.current) action.current?.focus({ preventScroll: true })
    restore.current = false
  }, [picked])

  useLayoutEffect(() => {
    if (!picked && !busy && !added) return
    const guard = (event: Event) => event.preventDefault()
    window.parent.addEventListener('auxiliary:before-navigate', guard)
    if (!added) window.parent.addEventListener('beforeunload', guard)
    return () => {
      window.parent.removeEventListener('auxiliary:before-navigate', guard)
      window.parent.removeEventListener('beforeunload', guard)
    }
  }, [picked, added, busy])

  // External files use the whole library canvas. A folder under the pointer
  // overrides the current filter. Internal moves use pointer capture instead.
  useEffect(() => {
    const main = input.current?.closest<HTMLElement>(placing ? '.collection-dialog, .image-field' : 'main')
    if (!main) return
    const controller = new AbortController()
    const { signal } = controller
    let over: HTMLElement | undefined
    function clear() {
      over?.removeAttribute('data-file-over')
      over = undefined
      main?.removeAttribute('data-file-blocked')
    }
    const drag = (event: DragEvent) => {
      const transfer = event.dataTransfer
      if (!transfer?.types.includes('Files') || !(event.target instanceof Element)) return
      event.preventDefault()
      // Ignore the modal backdrop and dialogs over an inline cover picker.
      if (
        placing &&
        (event.target.matches('dialog') || event.target.closest('dialog') !== main.closest('dialog'))
      ) {
        clear()
        transfer.dropEffect = 'none'
        return
      }
      const tile = placing ? null : event.target.closest<HTMLElement>('.folder-shelf [data-drop]')
      const id = tile?.dataset.drop ?? active
      const blocked =
        picked || added || pending.current || document.documentElement.hasAttribute('data-aux-hold')
      const valid = !blocked && !reason && (!id || (record && folders?.has(id)))
      transfer.dropEffect = valid ? 'copy' : 'none'
      if (event.type === 'drop') {
        clear()
        if (valid) drop(transfer.files, id)
        return
      }
      const next = valid ? (tile ?? main) : undefined
      if (over !== next) {
        clear()
        over = next
        over?.setAttribute('data-file-over', '')
      }
      main.toggleAttribute('data-file-blocked', !!reason && !blocked)
    }
    for (const name of ['dragenter', 'dragover', 'drop'] as const)
      main.addEventListener(name, drag, { signal })
    main.addEventListener(
      'dragleave',
      (event) => {
        if (!(event.relatedTarget instanceof Node && main.contains(event.relatedTarget))) clear()
      },
      { signal },
    )
    window.addEventListener('blur', clear, { signal })
    window.addEventListener('dragend', clear, { signal })
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') clear()
      },
      { signal },
    )
    return () => {
      controller.abort()
      clear()
    }
  }, [active, folders, record, picked, added, reason, placing])

  function choose(files: FileList | null, folder: string, immediate = false) {
    if (reason || picked || added || pending.current || !files?.length) return
    const label = folders?.get(folder)
    const to = folder && label && record ? { folder, label } : undefined
    if (folder && !to) return setError('Choose an available folder')
    const file = files[0]
    if (files.length !== 1 || !file) return setError('Choose one photo at a time')
    const supported = file.type ? formats.includes(file.type) : /\.(jpe?g|png|webp|svg)$/i.test(file.name)
    if (!supported || !file.size) return setError('Choose a JPG, PNG, WebP or SVG')
    if (vector(file) && file.size > 512 * 1024) return setError('Choose an SVG up to 512 KiB')
    if (file.size > 16 * 1024 * 1024) return setError('Choose an image up to 16 MiB')
    setError('')
    if (immediate) return void add(file, to, true)
    setPicked({ file, to, url: vector(file) ? '' : URL.createObjectURL(file) })
  }

  async function add(file: File, to: Destination | undefined, immediate = false) {
    if (reason || pending.current) return
    const intent = { folder: to?.folder, drop: immediate || reviewDrop, revision, until: Date.now() + 150000 }
    const token = (to || immediate || reviewDrop) && record ? receipt + record : undefined
    if (token) {
      try {
        sessionStorage.setItem(token, JSON.stringify(intent))
      } catch {
        return setError('Couldn’t track this import. Enable tab storage or use Add image without a folder.')
      }
    }
    pending.current = true
    if (immediate) {
      setUploaded(undefined)
      setDropped(file)
      report(0)
    }
    setBusy(true)
    setError('')
    let success = false
    let finish: ((key?: string) => void) | undefined
    try {
      if (placement) {
        try {
          finish = await placement.start()
        } catch {
          return setError('Enable tab storage to upload from this picker')
        }
        if (!input.current) return
      }
      const result = await upload(file, revision, report)
      if (result.status !== 200 && token) sessionStorage.removeItem(token)
      if (result.status === 409) return setError('Library changed. Reload before adding another photo')
      if (result.status === 429) return setError('Another photo is being added. Try again shortly')
      if (result.status !== 200)
        return setError(
          vector(file)
            ? 'Export a static SVG with paths, simple shapes and solid colors'
            : 'Couldn’t add this photo. Try a still JPEG, PNG or WebP up to 50 megapixels',
        )
      const body: unknown = result.response
      if (!object(body) || !text(body.key) || !text(body.src)) throw Error()
      if (!input.current) return
      if (token) sessionStorage.setItem(token, JSON.stringify({ ...intent, key: body.key }))
      finish?.(body.key)
      success = true
      if (placing) setDropped(file)
      setUploaded(body.src)
      setAddedRevision(revision)
      setPicked(undefined)
      if (!immediate) onAdded?.(body.key)
    } catch {
      // If the editor is still here, the warning below already covers an uncertain write.
      if (token && input.current) {
        try {
          sessionStorage.removeItem(token)
        } catch {
          // Storage may have become unavailable during the request.
        }
      }
      setError('Connection interrupted. Check the library before trying again')
    } finally {
      if (!success) {
        try {
          finish?.()
        } catch {
          /* The hint expires even if storage is unavailable. */
        }
        setDropped(undefined)
      }
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <div className="photo-import">
      <small role="status" className={added && stalled ? undefined : 'sr-only'}>
        {added
          ? stalled
            ? 'Photo added. Reload if the library doesn’t refresh.'
            : 'Photo added'
          : dropped
            ? progress === undefined
              ? 'Processing photo'
              : 'Uploading photo'
            : picked
              ? reason
              : ''}
      </small>
      <input
        hidden
        ref={input}
        type="file"
        accept={formats.join(',')}
        disabled={!!reason || busy || added}
        aria-label="Choose a photo"
        onChange={({ currentTarget }) => {
          choose(currentTarget.files, chooserFolder.current)
          currentTarget.value = ''
        }}
      />
      {picked && (
        <Dialog title="Add image" cancel={cancel} width={340} className="photo-confirm">
          <div className="photo-preview">
            {picked.url ? <img alt="Selected photo" src={picked.url} /> : <ImagePlus aria-hidden="true" />}
            <div>
              <strong className="media-text" title={picked.file.name}>{picked.file.name}</strong>
              <p>The full image will be public, even if you crop it.</p>
              {picked.to && <small>Save afterward to keep it in {picked.to.label}.</small>}
            </div>
          </div>
          {(error || reason) && <StatusNote>{error || reason}</StatusNote>}
          <div className="actions button-group">
            <Button data-dialog-focus disabled={busy} variant="outline" onClick={cancel}>Cancel</Button>
            <Button disabled={busy || !!reason} onClick={() => add(picked.file, picked.to)}>
              {busy ? 'Adding…' : 'Add image'}
            </Button>
          </div>
        </Dialog>
      )}
      {error && !picked && <StatusNote>{error}</StatusNote>}
      <div inert={importing} data-uploading={!!dropped || undefined}>
        {children(
          <span className="add-image">
            <Button
              variant={reviewDrop ? 'outline' : 'ghost'}
              size={reviewDrop ? 'default' : 'icon-field'}
              aria-label="Add image"
              ref={action}
              aria-describedby={description}
              focusableWhenDisabled
              disabled={!!reason}
              onClick={() => {
                if (reason) return
                chooserFolder.current = active
                input.current?.click()
              }}
            >
              <ImagePlus data-icon={reviewDrop ? 'inline-start' : undefined} />
              {reviewDrop && 'Add image'}
            </Button>
            <small id={description}>
              {reason || (
                <>
                  <span>JPG, PNG, WebP</span>
                  <span>16 MiB max</span>
                  <span>SVG</span>
                  <span>512 KiB max</span>
                </>
              )}
            </small>
          </span>,
          dropped && (busy || added) ? (
            <UploadTile file={dropped} progress={progress} url={uploaded} />
          ) : null,
          importing,
        )}
      </div>
    </div>
  )
}
