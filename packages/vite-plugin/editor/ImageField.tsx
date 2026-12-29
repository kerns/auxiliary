import { usePickerSession } from './PickerSession'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Crop, Replace, X } from 'lucide-react'
import {
  frameKeys,
  mediaSourceFields,
  frameValues,
  pictureKind,
  readFrame,
  recordingKey,
  type ImageAsset,
  type ImageView,
} from '../src/image-fields'
import type { MediaSource } from '../src/placements'
import type { EditorGroup, Values } from '../src/fields'
import { pixels, whole } from '../src/framing'
import { PickerImport, PhotoImport, useImportedFolder } from './PhotoImport'
import { BackHeading, Button } from './Button'
import { ScopedContext } from './ContextButton'
import { ChangeDot } from './ChangeDot'
import { FrameEditor, Framed, previewFrame, type Picture } from './Framing'
import { MediaBrowser, sourceTile, useMediaFilter, type MediaItem } from './MediaBrowser'
import { MediaControls, mediaTypeLabel, useMediaPreview } from './MediaPreview'
import { FolderChoice, ImageFolders, useOrganization } from './ImageFolders'
import { folderKey, readFolders } from '../src/folders'
import { Input } from './Input'
import { LibraryActions } from './Shell'
import { reveal } from './reveal'
import { mediaForTheme } from '../src/theme'
import { Segments } from './Segments'
import { library, libraryLabel, recordLabels, setView, sourcePrefix, useEditorLocation } from './location'
import type { useSession } from './session'
import './image-field.css'

type Session = ReturnType<typeof useSession>
export function source(asset: ImageAsset | NonNullable<ImageAsset['alternate']>, tile = false): Picture {
  const src = (tile && asset.thumbnail) || asset.src
  return {
    ...asset,
    render: (alt = '') => (
      <img
        src={src + '?v=' + asset.revision}
        alt={alt}
        draggable={false}
        loading={tile ? 'lazy' : undefined}
      />
    ),
  }
}

export function imagePreviews(asset: ImageAsset, frame: Parameters<typeof previewFrame>[1]) {
  const crop = previewFrame(asset, frame, 4 / 3)
  const alternate = asset.alternate
  return {
    preview: <Framed picture={source(asset, true)} crop={crop} />,
    ...(alternate && { alternate: {
      theme: alternate.theme,
      preview: <Framed picture={source(alternate, true)} crop={crop} />,
    } }),
  }
}

function framing(values: Values, key: string, asset: ImageAsset) {
  try {
    return readFrame(values, key, asset)
  } catch {
    return null
  }
}

function placementFrame(values: Values, defaults: Values, key: string, asset: ImageAsset) {
  return frameKeys(key).some((k) => values[k])
    ? framing(values, key, asset)
    : framing(defaults, asset.key, asset)
}

export function CardPreview({
  session: { values },
  asset,
  view,
  card,
}: {
  session: Session
  view: ImageView
  asset: ImageAsset
  card: NonNullable<EditorGroup['card']>
}) {
  const frame = placementFrame(values, view.defaults, card.image, asset)
  if (!frame) return null
  const picture = source(asset)
  const title = card.title && values[card.title]
  return (
    <figure className="card-preview" aria-label="Sharing preview">
      <Framed picture={picture} crop={previewFrame(picture, frame, 1200 / 630)} alt={asset.id} />
      <figcaption>
        {title && <strong>{title}</strong>}
        {values[card.description] && <span>{values[card.description]}</span>}
      </figcaption>
    </figure>
  )
}

export default function ImageField({ session, view, inline = false }: { session: Session; view: ImageView; inline?: boolean }) {
  const location = useEditorLocation()
  const { mode, item, admin, inbox } = location
  // The URL addresses the page. A row's picker and crop close with that row.
  const picker = usePickerSession()
  const [local, setLocal] = useState<{ focus: string; tab?: 'edit' } | undefined>(
    inline && picker?.resume?.cover && view.key ? { focus: view.key } : undefined,
  )
  const { focus, tab } = inline ? local ?? {} : location
  function show(target?: { focus: string; tab?: 'edit' }) {
    if (inline) setLocal(target)
    else setView(mode, target)
  }
  const { assets, key, uses, defaults } = view
  const [uploading, lock] = useState(false)
  const [uploaded] = useState(picker?.resume?.cover ? picker.resume.recent : undefined)
  const { values, disk, editMany } = session
  const metadata = key ? defaults : values
  const card = key && disk?.fields.find((field) => field.key === key && field.group?.card?.image === key)
  // The placement picker receives only approved defaults. Library edits must
  // have a registered free-text field, even when a value exists on disk.
  const fieldKeys = new Set(disk?.fields.map(field => field.key))
  const editable = new Set(disk?.fields.filter(field => !field.choices).map(field => field.key))
  function textField(field: string) {
    const value = metadata[field]
    return typeof value === 'string' && (key || editable.has(field)) ? value : undefined
  }
  function title(item: ImageAsset | MediaSource) {
    const field = 'key' in item ? item.key + 'Title' : mediaSourceFields(item)[0]
    return textField(field)?.trim() || ('key' in item ? item.id : item.label)
  }
  const [previous, remember] = useState<{ id: string; top: number; order: string[] }>()
  const organization = useOrganization()
  const filters = useMediaFilter(previous?.id)
  const target = useRef<HTMLDivElement>(null)
  const usedIn = useRef<HTMLElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const origin = useRef<{ key: string; top?: number }>(undefined)
  const asset = assets.find((a) => (key ? a.id === values[key] : item === a.key))
  const { filingNotice, recent } = useImportedFolder(session, view, organization.activate)
  const name = key ?? asset?.key
  const crop = !!name && tab === 'edit' && (key ? focus === key : item === name)
  const picking = key && focus === key && !crop
  const heading = useRef<HTMLDivElement>(null)
  const browsing = !key && !!item && !crop
  // Reveal the heading once. Scrolling the entire form for each item moves the
  // browse buttons when the next item has more metadata or saved uses.
  useLayoutEffect(() => {
    if (browsing && heading.current) reveal(heading.current)
  }, [browsing])
  useLayoutEffect(() => {
    if (picker?.resume?.cover) picker.finish(!!picking || !asset)
  }, [picker?.resume])
  const go = (next?: string) => next ? setView(mode, { item: next }) : show()
  const changed = (name: string) =>
    [name, ...frameKeys(name), name + 'Credit', name + 'Title'].some((k) => values[k] !== disk?.values[k])
  useLayoutEffect(() => {
    if (!key && !item && previous) {
      const { id, top } = previous
      const root = target.current
      const main = root?.closest('main')
      const tiles = Array.from(root?.querySelectorAll<HTMLButtonElement>('[data-media-id]') ?? [])
      const tile =
        tiles.find((button) => button.dataset.mediaId === id) ??
        tiles[Math.min(previous.order.indexOf(id), tiles.length - 1)]
      const info = tile?.parentElement?.querySelector<HTMLButtonElement>('.item-info')
      const destination = info ?? tile ?? root?.querySelector<HTMLElement>('.empty-media')
      remember(undefined)
      if (main) main.scrollTop = top
      destination?.focus({ preventScroll: true })
      const visible = info ? tile?.parentElement : destination
      visible?.scrollIntoView({ block: 'nearest' })
    }
    const button = action.current
    if (key && picking) {
      origin.current ??= { key } // Direct link with no previous position.
      button?.focus({ preventScroll: true })
    } else {
      const from = origin.current
      origin.current = undefined
      if (from && from.key === key && !focus && button) {
        button.focus({ preventScroll: true })
        // A shorter search result can clamp the scroll position while the field is away.
        const main = button.closest('main')
        if (main && from.top !== undefined)
          main.scrollTop += button.getBoundingClientRect().top - main.getBoundingClientRect().top - from.top
        button.scrollIntoView({ block: 'nearest' })
      }
    }
    if (tab === 'usage' && usedIn.current) {
      usedIn.current.focus({ preventScroll: true })
      usedIn.current.scrollIntoView({ block: 'start' })
    } else if (name && (crop || focus === name))
      target.current?.scrollIntoView({ block: 'nearest' })
  }, [name, crop, focus, item, tab, picking, key])

  function choose(a: ImageAsset) {
    if (!key) return go(a.key)
    if (a.id !== values[key]) {
      const frame = framing(defaults, a.key, a)
      if (!frame) return
      editMany({ [key]: a.id, ...frameValues(key, a, {}) })
    }
    go()
  }

  const folders =
    view.folders && !session.folderConflict && !session.typeChanged
      ? readFolders(metadata[folderKey])
      : undefined
  const saved = folders && !key && disk ? readFolders(disk.values[folderKey]) : undefined
  const moved = (id: string) =>
    !!saved &&
    (saved.filed.get(id) !== folders?.filed.get(id) || saved.trash.get(id) !== folders?.trash.get(id))
  const sources = key ? [] : (view.sources ?? [])
  // A sharing card publishes the primary file in both themes. Start its crop there too.
  const published = card && asset?.alternate ? (asset.alternate.theme === 'dark' ? 'light' : 'dark') : undefined
  const preview = useMediaPreview(item ?? asset?.id, published)
  const selectedSource = sources.find((p) => item === sourcePrefix + p.id)
  function controls(id: string, kind: MediaItem['kind']) {
    const routes = new Map(
      assets
        .filter((a) => folders?.trash.get(a.id) !== a.key || a.id === id)
        .map((item) => [item.id, item.key]),
    )
    for (const source of sources) {
      const key = recordingKey(source)
      if (!key || folders?.trash.get(source.id) !== key || source.id === id)
        routes.set(source.id, sourcePrefix + source.id)
    }
    const order = previous?.order.filter((item) => routes.has(item)) ?? [...routes.keys()]
    const index = order.indexOf(id)
    function neighbor(offset: number) {
      const item = order[index + offset]
      if (index < 0 || item === undefined) return
      return () => {
        remember({ id: item, top: previous?.top ?? 0, order })
        go(routes.get(item))
      }
    }
    return <MediaControls kind={kind} previous={neighbor(-1)} next={neighbor(1)} />
  }
  function usage(id: string) {
    const places = uses.filter((u) => u.id === id)
    if (!places.length && !view.incompleteUses && tab !== 'usage') return null
    // A file registers one collection field. Ordinals are display only.
    const counts = new Map<string, number>()
    const ordinals = places.map(({ page, placement }) => {
      if (!placement) return
      const n = (counts.get(page) ?? 0) + 1
      counts.set(page, n)
      return n
    })
    return (
      <div className="media-uses">
        <strong ref={usedIn} role="heading" aria-level={3} tabIndex={-1}>
          Appears in{!view.incompleteUses && places.length > 0 && ' (' + new Set(places.map(place => place.page)).size + ')'}
        </strong>
        {!places.length && !view.incompleteUses && <small>No saved uses</small>}
        {view.incompleteUses && <small>Some saved uses may be missing</small>}
        {places.map((u, index) => (
          <Button
            variant="ghost"
            disabled={u.trashed}
            key={JSON.stringify([u.page, u.key, u.placement])}
            onClick={() =>
              setView(
                mode,
                u.placement ? { focus: u.key, use: u.placement, ref: id } : { focus: u.key, tab: 'edit' },
                u.page.startsWith('@')
                  ? { record: u.page.slice(1) }
                  : { page: admin && u.target ? u.target : u.page },
              )
            }
          >
            {u.page.startsWith('@')
              ? recordLabels.get(u.page.slice(1))
              : u.page.startsWith(':')
                ? u.page.slice(u.page.indexOf(':', 1) + 1)
                : u.page}
            {u.placement && ' · ' + u.key}
            {u.placement && (counts.get(u.page) ?? 0) > 1 && ' · ' + ordinals[index]}
            {u.trashed ? ' · In Trash' : <ChevronRight data-icon="inline-end" />}
          </Button>
        ))}
      </div>
    )
  }
  function sourceContext(source: MediaSource) {
    const { id, kind } = source
    const fields = mediaSourceFields(source).filter(key => editable.has(key))
    return { catalog: 'auxiliary.images.json', fields, media: { id, kind } }
  }
  function libraryChanged(item: ImageAsset | MediaSource) {
    return moved(item.id) || ('key' in item
      ? changed(item.key)
      : mediaSourceFields(item).some(field => values[field] !== disk?.values[field]))
  }
  function imageContext(image: ImageAsset, placement?: string) {
    const key = placement ?? image.key
    const keys = [key, ...frameKeys(key), ...(placement ? [key + 'Alt', key + 'Caption'] : [key + 'Title', key + 'Credit'])]
    return {
      catalog: 'auxiliary.images.json',
      media: { id: image.id, kind: pictureKind(image.src), key: image.key },
      fields: keys.filter(key => fieldKeys.has(key)),
      ...(placement && { placement: { field: placement } }),
    }
  }
  function libraryHeading(entry: ImageAsset | MediaSource) {
    const label = title(entry)
    const image = 'key' in entry
    return (
      <div ref={heading} className="media-heading">
        <BackHeading
          destination={libraryLabel}
          changed={libraryChanged(entry)}
          label={'Back to ' + libraryLabel}
          onClick={() => go()}
        >
          {label}
        </BackHeading>
        <div className="button-group">
          {entry.alternate && preview.toggle(entry.id, label)}
          <ScopedContext subject={label} context={image ? imageContext(entry) : sourceContext(entry)} />
        </div>
        <Segments
          label="Media details"
          options={['Metadata', 'Edit'] as const}
          value={crop ? 'Edit' : 'Metadata'}
          disabled={image ? undefined : 'Edit'}
          onChange={choice => {
            if (image) setView(mode, choice === 'Metadata' ? { item: entry.key } : { item: entry.key, tab: 'edit' })
          }}
        />
      </div>
    )
  }
  function libraryDetails(entry: ImageAsset | MediaSource, visual: ReactNode, facts: ReactNode) {
    const image = 'key' in entry
    const kind = image ? pictureKind(entry.src) : entry.kind
    const [display, credit] = image ? [entry.key + 'Title', entry.key + 'Credit'] : mediaSourceFields(entry)
    function input(field: string, label: string, fallback = '') {
      const value = textField(field)
      return (
        <label>
          {label}
          <Input
            key={field}
            value={value ?? fallback}
            disabled={value === undefined}
            placeholder={fallback}
            onValueChange={text => session.edit(field, text)}
          />
        </label>
      )
    }
    return (
      <div className="media-details">
        <div className="media-preview">
          {visual}
          {controls(entry.id, kind)}
        </div>
        <div className="media-info">
          {input(display, 'Display title', image ? entry.id : entry.label)}
          {folders && <FolderChoice folders={folders} session={session} id={entry.id} />}
          {input(credit, 'Credit')}
          <dl>
            <dt>Type</dt>
            <dd>{mediaTypeLabel(kind)}</dd>
            <dt>ID</dt>
            <dd>{entry.id}</dd>
            {facts}
          </dl>
          {usage(entry.id)}
        </div>
      </div>
    )
  }
  if (selectedSource) {
    const tile = sourceTile(selectedSource)
    return (
      <div className="image-field media-library">
        {filingNotice}
        {libraryHeading(selectedSource)}
        {libraryDetails(
          selectedSource,
          preview.thumbnail(tile),
          selectedSource.views && (
            <>
              <dt>Views</dt>
              <dd>{selectedSource.views.map(view => view.label).join(', ')}</dd>
            </>
          ),
        )}
      </div>
    )
  }

  const empty = key && view.optional && values[key] === ''
  const label = disk?.fields.find((f) => f.key === key)?.label ?? key
  function openPicker(button: HTMLButtonElement) {
    if (!key) return
    const main = button.closest('main')
    if (main) origin.current = { key, top: button.getBoundingClientRect().top - main.getBoundingClientRect().top }
    show({ focus: key })
  }
  if (empty && !picking)
    return (
      <div className="image-bar button-group" data-empty>
        <strong>{label} <ChangeDot changed={changed(key)} /></strong>
        <Button ref={action} variant="outline" onClick={e => openPicker(e.currentTarget)}>Choose image</Button>
      </div>
    )

  if (!asset || !name || picking) {
    const owners = new Map<string, Set<string>>()
    for (const a of [...assets, ...sources]) {
      for (const value of [title(a), a.id]) {
        const label = value.normalize('NFC').toLowerCase()
        const ids = owners.get(label) ?? new Set<string>()
        owners.set(label, ids.add(a.id))
      }
    }
    function tileLabel(item: ImageAsset | MediaSource) {
      const label = title(item)
      const ambiguous = (owners.get(label.normalize('NFC').toLowerCase())?.size ?? 0) > 1
      return ambiguous && label !== item.id ? label + ' · ' + item.id : label
    }
    const totals = new Map<string, number>()
    for (const { id } of uses) totals.set(id, (totals.get(id) ?? 0) + 1)
    const reveal = key ? uploaded : recent
    const first = reveal && assets.find((a) => a.id === reveal)
    const ordered = first ? [first, ...assets.filter((a) => a !== first)] : assets
    const items = ordered.map((a): MediaItem => {
      const frame = framing(metadata, a.key, a)
      const count = totals.get(a.id) ?? 0
      return {
        id: a.id,
        context: key ? undefined : imageContext(a),
        label: tileLabel(a),
        trashed: folders?.trash.get(a.id) === a.key,
        kind: pictureKind(a.src),
        ...imagePreviews(a, frame ?? {}),
        changed: !key && libraryChanged(a),
        disabled: !!key && !frame && values[key] !== a.id,
        detail: !frame
          ? 'Review crop'
          : key
            ? undefined
            : count === 1
              ? '1 use'
              : count
                ? count + ' uses'
                : view.incompleteUses
                  ? 'Unknown'
                  : 'Unused',
      }
    })
    for (const source of sources) {
      items.push({
        ...sourceTile(source, folders?.trash),
        label: tileLabel(source),
        context: sourceContext(source),
        changed: libraryChanged(source),
        detail: mediaTypeLabel(source.kind),
      })
    }
    const browse = (id: string, group: MediaItem[], destination?: 'usage') => {
      // Keep the folder or filtered grid stable as titles and folder assignments change.
      if (!key) {
        const order = group.map((item) => item.id)
        remember({ id, order, top: target.current?.closest('main')?.scrollTop ?? 0 })
      }
      const match = assets.find((a) => a.id === id)
      if (destination) return setView(mode, { item: match?.key ?? sourcePrefix + id, tab: destination })
      if (match) choose(match)
      else if (!key) go(sourcePrefix + id)
    }
    const reason = session.saving
      ? 'Saving library changes…'
      : organization.panel
        ? 'Finish organizing media first'
        : session.draft
          ? 'Save or discard library changes first'
          : !session.ready || session.blocked || session.error
            ? 'Check library changes first'
            : ''
    if (!key && inbox) {
      if (!view.importRevision) return <p role="status">Image import unavailable</p>
      const added = assets.find((asset) => asset.id === recent)
      return (
        <div className="admin-inbox">
          {filingNotice}
          <PhotoImport
            key="inbox"
            revision={view.importRevision}
            reason={reason}
            reviewDrop
            record={disk?.id}
          >
            {(addImage) => (
              <div className="inbox-drop">
                <strong>Drop an image to review</strong>
                {addImage}
              </div>
            )}
          </PhotoImport>
          {added && (
            <div className="inbox-added">
              {source(added, true).render()}
              <span role="status">Image added</span>
              <div className="button-group">
                <ScopedContext subject={title(added)} context={imageContext(added)} />
                <Button variant="outline" onClick={() => go(added.key)}>
                  View in library
                </Button>
              </div>
            </div>
          )}
        </div>
      )
    }
    const browser = (addImage?: ReactNode, uploadTile?: ReactNode, importing = false) =>
      !key && folders ? (
        <ImageFolders
          state={organization}
          importing={importing}
          folders={folders}
          filters={filters}
          items={items}
          session={session}
          onOpen={browse}
          addImage={addImage}
          uploadTile={uploadTile}
        />
      ) : (
        <MediaBrowser
          folders={folders}
          filters={filters}
          items={items}
          selected={key ? [String(values[key])] : undefined}
          onChoose={(id, group) => browse(id, group)}
          addImage={key || !addImage ? addImage : <LibraryActions inert={importing}>{addImage}</LibraryActions>}
          uploadTile={uploadTile}
        />
      )
    return (
      <div
        ref={target}
        className={key ? 'image-field' : 'image-field media-library'}
        onKeyDown={(event) => {
          if (!uploading && picking && (asset || empty) && event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.stopPropagation()
            event.preventDefault()
            go()
          }
        }}
      >
        {key && (
          <div className="image-bar button-group">
            <strong>{label}</strong>
            {(asset || empty) && (
              <Button ref={action} disabled={uploading} variant="ghost" onClick={() => go()}>
                Cancel
              </Button>
            )}
          </div>
        )}
        {filingNotice}
        {key ? (
          <PickerImport target={{ cover: true }} lock={lock}>
            {browser}
          </PickerImport>
        ) : view.importRevision ? (
          <PhotoImport
            revision={view.importRevision}
            reason={reason}
            record={disk?.id}
            folders={folders?.folders}
            active={organization.active}
            onAdded={go}
          >
            {browser}
          </PhotoImport>
        ) : (
          browser()
        )}
      </div>
    )
  }
  const rendition = mediaForTheme(asset, preview.themeFor(asset.id))
  const switchPreview = key && asset.alternate && preview.toggle(asset.id, title(asset))
  const picture = source(rendition)
  const custom = !!key && frameKeys(name).some((k) => values[k])
  const frame = key ? placementFrame(values, defaults, key, asset) : framing(values, name, asset)
  const filename = rendition.src.split('/').pop()
  const kind = pictureKind(asset.src)
  const review = !frame && (key && !custom ? (
    <Button
      variant="outline"
      onClick={() => setView(mode, { item: asset.key, tab: 'edit' }, { record: library })}
    >
      Review in library
    </Button>
  ) : (
    <>
      Review this crop against the original
      <Button variant="outline" onClick={() => editMany(frameValues(name, asset, {}))}>
        Clear framing
      </Button>
    </>
  ))
  let cropSize = 'Full image'
  if (frame?.crop && frame.crop.some((edge, i) => edge !== whole[i])) {
    if (kind === 'SVG') {
      const [left, top, right, bottom] = frame.crop
      cropSize = [right - left, bottom - top].map((n) => Number((n * 100).toFixed(1)) + '%').join(' × ')
    } else {
      const { width, height } = pixels(frame.crop, asset)
      cropSize = width + ' × ' + height
    }
  }
  return (
    <div ref={target} className={key ? 'image-field' : 'image-field media-library'}>
      {filingNotice}
      {card && <span className="field-name">{card.label ?? name}</span>}
      {!key ? (
        libraryHeading(asset)
      ) : (
        <div className="image-bar button-group">
          <strong className="media-name" title={title(asset)}>
            <span>{card ? title(asset) : label}</span> <ChangeDot changed={changed(name)} />
          </strong>
          {(!card || crop) && switchPreview}
          <ScopedContext subject={title(asset) + ' placement'} context={imageContext(asset, key)} />
          <Button
            ref={action}
            variant="ghost"
            size="icon"
            title="Replace"
            aria-label="Replace"
            onClick={e => openPicker(e.currentTarget)}
          >
            <Replace />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Adjust for this use"
            aria-label="Adjust for this use"
            aria-pressed={crop}
            onClick={() => show(crop ? undefined : { focus: name, tab: 'edit' })}
          >
            <Crop />
          </Button>
          {view.optional && (
            <Button
              variant="ghost"
              size="icon"
              title="Remove image"
              aria-label="Remove image"
              onClick={() => {
                editMany({ [key]: '', ...frameValues(key, asset, {}) })
                go()
                requestAnimationFrame(() => action.current?.focus({ preventScroll: true }))
              }}
            >
              <X />
            </Button>
          )}
        </div>
      )}
      {!frame ? (
        key || crop ? (
          <div role="alert">
            <Framed picture={picture} alt={asset.id} />
            {review}
          </div>
        ) : (
          libraryDetails(
            asset,
            <Framed picture={picture} alt={asset.id} />,
            <><dt>Crop</dt><dd role="alert">{review}</dd></>,
          )
        )
      ) : crop ? (
        <>
          <FrameEditor
            key={asset.key}
            picture={picture}
            initial={frame}
            onChange={(next) => {
              // An explicit full image differs from following a shared crop.
              const original = key && !next.crop && !next.focal
              editMany(frameValues(name, asset, original ? { crop: whole } : next))
            }}
          />
          {custom && (
            <Button variant="outline" onClick={() => editMany(frameValues(name, asset, {}))}>
              Use library defaults
            </Button>
          )}
        </>
      ) : key ? (
        !card && <Framed picture={picture} crop={frame.crop} alt={asset.id} />
      ) : (
        libraryDetails(
          asset,
          <Framed picture={picture} crop={frame.crop} alt={asset.id} />,
          <>
            <dt>File</dt>
            <dd className="media-text" title={filename}>{filename}</dd>
            {kind !== 'SVG' && (
              <>
                <dt>Original</dt>
                <dd>{asset.width} × {asset.height}</dd>
              </>
            )}
            <dt>Crop</dt>
            <dd>{cropSize}</dd>
            <dt>Focal point</dt>
            <dd>{frame.focal ? frame.focal.map(n => Math.round(n * 100) + '%').join(', ') : 'Automatic'}</dd>
          </>,
        )
      )}
      {key && values[key] !== disk?.values[key] && (values[key + 'Alt'] || values[key + 'Caption']) && (
        <small role="status">Check the alt text and caption for this picture</small>
      )}
    </div>
  )
}
