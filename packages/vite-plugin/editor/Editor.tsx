import { parseJson } from '../src/json'
import { Pencil } from 'lucide-react'
import { LinkContext } from './LinkContext'
import { AdminContext, nextReview } from './Admin'
import { mediaRows } from '../src/article-media'
import { readBuffer, storeBuffer } from './placementBuffer'
import { PickerSession } from './PickerSession'
import { placements } from '../src/placements'
import { fieldValue, type Values } from '../src/fields'
import { listRows, listValue, type Described } from '../src/describe'
import { missingOrder } from '../src/picks'
import { frameKeys, mediaSourceFields, type ImageView } from '../src/image-fields'
import { Fragment, lazy, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { Field } from '@base-ui/react/field'
import { ArticleField } from './ArticleField'
import { recordContext } from './agentContext'
import { CopyScope, FieldScope, ScopedContext } from './ContextButton'
import { StatusNote } from './StatusNote'
import { Button } from './Button'
import type { Comparison } from './DraftDiff'
import { ReviewChanges } from './ReviewChanges'
import { ConfirmAction } from './ConfirmAction'
import { setView, adminURL, library, navigateAdmin, recordLabels, useEditorLocation } from './location'
import { MediaLoading } from './Spinner'
import { ChangeDot } from './ChangeDot'
import { FieldLayout, InputChangeDot, Section } from './FieldLayout'
import { FocusField, FocusTextArea } from './FocusField'
import { Choice, Toggle } from './Options'
import { NativePicker } from './NativePicker'
import { Input } from './Input'
import { SaveButton } from './SaveButton'
import { EntryNotice, Shell } from './Shell'
import type { useSession } from './session'

function MissingUse({ session }: Props) {
  const [cleared, clear] = useState(false)
  const { disk, values } = session
  if (cleared || !disk || !session.ready) return null
  const edit = readBuffer(disk.id)
  if (!edit) return null
  const value = values[edit.field]
  try {
    if (
      edit.field === disk.images?.collection &&
      (edit.destination === undefined || disk.images.destinations !== undefined) &&
      typeof value === 'string' &&
      mediaRows(value, !!disk.newline).some((row) => row.key === edit.key && row.ref === edit.ref)
    )
      return null
  } catch {
    /* Leave the text available even if the collection no longer parses. */
  }
  return (
    <section className="conflict">
      <strong>This use has changed</strong>
      <p>Copy any changes you want to keep</p>
      {edit.caption !== undefined && <p>Caption · {edit.caption}</p>}
      {edit.alt !== undefined && <p>Alt text · {edit.alt}</p>}
      {edit.decorative !== undefined && <p>Decorative · {edit.decorative ? 'Yes' : 'No'}</p>}
      {edit.destination !== undefined && <p>Destination · {edit.destination || 'None'}</p>}
      {edit.view !== undefined && <p>View · {edit.view}</p>}
      <ConfirmAction
        label="Discard these changes"
        question="Discard the edits to this use?"
        confirm="Discard"
        onConfirm={() => {
          storeBuffer(disk.id)
          clear(true)
        }}
      />
    </section>
  )
}

function panelLines(value: string) {
  try { return JSON.stringify(parseJson(value), null, 2) }
  catch { return value }
}

function PlainDiff({ before, after, heading }: Comparison) {
  return (
    <>
      {heading && <strong>{heading}</strong>}
      <del>{before}</del>
      <ins>{after}</ins>
    </>
  )
}
const DraftDiff = lazy<ComponentType<Comparison>>(() =>
  import('./DraftDiff').catch(() => ({ default: PlainDiff })),
)
const SitePanel = lazy(() => import('./SitePanel'))
const CollectionField = lazy(() => import('./CollectionField'))
const InlineField = lazy(() => import('./BlockText').then(module => ({ default: module.InlineField }))
  .catch(() => ({ default: ({ fallback, change }: Parameters<typeof import('./BlockText').InlineField>[0]) => <>{fallback(change)}</> })))
const LinkField = lazy(() => import('./LinkField'))
const ListField = lazy(() => import('./ListField'))
const RecordOrder = lazy(() => import('./RecordOrder'))
const PickField = lazy(() => import('./PickField'))
const ImageField = lazy(() => import('./ImageField'))
type Props = {
  inline?: boolean
  session: ReturnType<typeof useSession>
  // Internal layout trial. Controls and file actions stay with this editor.
  layout?: (controls: ReadonlyMap<string, ReactNode>) => ReactNode
}

function changeLabel(key: string, images?: ImageView) {
  if (key === 'body') return 'Article'
  if (images && !images.key && !images.collection) {
    if (key === 'mediaFolders') return 'Media folders'
    const suffix = key.match(/(Credit|Title|Crop|Focus|Base)$/)?.[0]
    const asset = suffix && images.assets.find((a) => a.key === key.slice(0, -suffix.length))
    const source = images.sources?.find(item => mediaSourceFields(item).includes(key))
    if (source) return source.label + ' · ' + suffix
    if (asset) return asset.id + ' · ' + (suffix === 'Base' ? 'Original revision' : suffix)
  }
  return key
}

// One row per line, so a comparison shows which rows came, went or moved.
function listLines(value: string | boolean, rule: Described & { kind: 'list' }) {
  const rows = listRows(value, rule)
  if (!rows) return String(value)
  return rows
    .map((row) =>
      typeof row === 'string'
        ? row
        : Object.entries(row)
            .map(([key, v]) => (rule.of?.[key]?.label ?? key) + ': ' + v)
            .join(' · '),
    )
    .join('\n')
}

function itemCount(value: string) {
  try {
    const count = placements(value, 'read').length
    return count === 1 ? '1 item' : count + ' items'
  } catch {
    return 'Check the source'
  }
}

function StoredEdits({
  copies,
  label,
  note,
}: {
  copies?: Values[] | undefined
  label: string
  note: string
}) {
  if (!copies?.length) return null
  return (
    <Section label={label} expanded={false}>
      <div className="conflict">
        <p>{note}</p>
        {copies.map((copy, i) => (
          <div key={i}>
            {Object.entries(copy).map(([field, value]) => (
              <div key={field}>
                <small>{field}</small>
                <p>{value === '' ? <em>Empty</em> : String(value)}</p>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Section>
  )
}

function Unsaved() {
  return (
    <>
      <span>Unsaved</span>
      <ChangeDot changed />
    </>
  )
}

export default function Editor({ session, layout, inline = false }: Props) {
  const [entryBusy, setEntryBusy] = useState(false)
  const checkArticle = useRef<() => boolean>(null)
  const { record, url, admin, page, mode } = useEditorLocation()
  const { disk, draft, conflict, saving, error, values } = session
  const queue = !inline && admin && url.searchParams.get('aux_section') === 'changes' &&
    !readBuffer(disk?.id) && !session.withheld?.length
  const [submitted, track] = useState<{ id: string; url: URL }>()
  const id = disk?.id
  // Only an acknowledged dialog submit can advance. A vanished draft alone
  // may mean recovery, a route change, a discard or another tab's work.
  useEffect(() => {
    if (!submitted || saving) return
    if (submitted.url !== url || submitted.id !== id || !session.saved || draft || error ||
      session.storageError || session.saveError || readBuffer(id)) {
      track(undefined)
      return
    }
    let live = true
    void nextReview(submitted.id).then((next) => {
      if (!live) return
      track(undefined)
      if (!readBuffer(id)) navigateAdmin(next, true)
    })
    return () => { live = false }
  }, [submitted, saving, url, id, session.saved, draft, error, session.storageError, session.saveError])
  const images = disk?.images
  const edits =
    disk && draft
      ? disk.fields.filter(
          ({ key }) => Object.hasOwn(draft.value, key) && disk.values[key] !== draft.value[key],
        )
      : []
  const overlaps = new Set(
    conflict && disk && draft ? edits.filter(({ key }) => disk.values[key] !== draft.original[key]) : [],
  )
  const imageField = images && (
    <Suspense key={disk?.id} fallback={<MediaLoading />}>
      <ImageField session={session} view={images} inline={inline} />
    </Suspense>
  )
  const discardChanges = disk && (draft || (admin && !inline && disk.entry)) && (
    <ConfirmAction
      key={disk.id}
      label={conflict || inline ? 'Discard changes' : 'Discard'}
      question={record ? `Discard changes to ${recordLabels.get(record)}?` : 'Discard changes?'}
      description={<>All unsaved changes to <strong>{disk.path}</strong> will be lost.</>}
      confirm="Discard changes"
      disabled={saving || !draft}
      onConfirm={() => {
        session.reconcile(false)
        if (queue) navigateAdmin(adminURL(page), true)
      }}
    />
  )
  function discardField(key: string, label = 'Discard field edit') {
    const name = disk?.fields.find(field => field.key === key)?.label ?? changeLabel(key, images)
    return disk && (
      <ConfirmAction
        key={disk.id}
        variant="outline"
        label={label}
        question="Discard field edit?"
        description={<>Unsaved changes to <strong>{name}</strong> in <strong>{disk.path}</strong> will be lost.</>}
        confirm="Discard changes"
        disabled={saving}
        onConfirm={() => session.useFileValue(key)}
      />
    )
  }
  // What a described field adds under its control: why it is read-only here, or why it can't be saved yet.
  // The control keeps its place either way, so a row someone has open stays open when a note appears.
  function noted(key: string, control: ReactNode, discard = false) {
    const why = session.locked(key)
    const stuck = session.stranded(key)
    const invalid = session.invalid(key)
    return (
      <Fragment key={key}>
        {control}
        {stuck ? (
          <p role="alert">This edit no longer fits the field. Copy what you need, then discard it</p>
        ) : why ? (
          <p className="field-note">{why}</p>
        ) : (
          invalid && <p role="alert">{invalid}</p>
        )}
        {(stuck || why || invalid) && (
          <div className="button-group">
            <ScopedContext subject="field issue" context={{ fields: [key], issue: stuck ? 'stranded' : why ? 'locked' : 'validation' }} />
            {(stuck || (!why && invalid && discard)) && discardField(key)}
          </div>
        )}
      </Fragment>
    )
  }
  const sequences = disk?.fields.filter(field => field.orderBy) ?? []
  function members(field: NonNullable<typeof disk>['fields'][number]) {
    const { described, orderBy } = field
    if (!described || described.kind !== 'list' || !described.from || !orderBy) return []
    const picks = disk?.picks
    const items = picks && Object.hasOwn(picks, described.from) ? (picks[described.from] ?? []) : []
    if (orderBy === 'manual') return items
    const mode = values[orderBy.field]
    if (mode === orderBy.manual) return items
    const orders = disk?.orders?.[described.from]
    const ids = typeof mode === 'string' && orders && Object.hasOwn(orders, mode) && orders[mode]
    if (!ids) return undefined
    const byId = new Map(items.map(item => [item.id, item]))
    return ids.flatMap(id => byId.get(id) ?? [])
  }
  function select(key: string, value: string) {
    const changes: Values = { [key]: value }
    const seeds: string[] = []
    for (const field of sequences) {
      const by = field.orderBy
      if (field.curated || !by || by === 'manual' || by.field !== key || session.locked(field.key)) continue
      if (by.manual === value && values[field.key] === '[]') {
        const visible = members(field)
        if (visible?.length) {
          changes[field.key] = listValue(visible.map(item => item.id))
          seeds.push(field.key)
        }
      } else if (by.manual !== value && draft?.seeded?.includes(field.key) &&
          draft.original[field.key] === '[]' && disk?.values[field.key] === '[]') {
        changes[field.key] = '[]'
      }
    }
    session.editMany(changes, seeds)
  }
  const controls = disk?.fields.map((field) => {
    const { key, label, choices, wrap, blocks, described, orderBy } = field
    if (images && key === images.key) return imageField
    if (images && (images.key ? frameKeys(images.key).includes(key) : !images.collection)) return null
    if (images?.collection === key && !disk.newline)
      return (
        <Suspense key={key} fallback={<MediaLoading />}>
          <div className="group">
            <span className="field-label">
              {label ?? key} <ChangeDot changed={values[key] !== disk.values[key]} />
            </span>
            <CollectionField
              view={images}
              value={String(fieldValue(values, key))}
              onChange={(v) => session.edit(key, v)}
            />
          </div>
        </Suspense>
      )
    const current = fieldValue(values, key)
    const name = label ?? key
    const changed = current !== disk.values[key]
    const locked = !!session.locked(key) || session.stranded(key)
    if (field.panel && typeof current === 'string') return noted(key,
      <Suspense fallback={<MediaLoading />}><SitePanel key={disk.id} name={field.panel} value={current} saved={String(disk.values[key])}
        disabled={locked} edit={next => session.edit(key, next)} /></Suspense>)
    if (orderBy && described?.kind === 'list' && described.from && !session.stranded(key)) {
      if (inline) return <p key={key}>Open this page to manage {name}</p>
      const ids = listRows(current, described)
      const items = members(field)
      if (!items) return noted(key, <p role="alert">This order is unavailable for {name}</p>)
      if (ids) return noted(key, (
        <Suspense fallback={null}>
          <RecordOrder key={disk.id + ':' + key} label={name} items={items} entryPages={disk.entryPages}
            from={described.from} order={{
              name: key, orderField: orderBy === 'manual' ? undefined : orderBy.field,
              curated: !!field.curated, saved: ids.filter((id) => typeof id === 'string'),
              changed, disabled: locked, manual: orderBy === 'manual' || values[orderBy.field] === orderBy.manual,
              onChange: next => session.edit(key, listValue(next)),
            }}
            onBusy={setEntryBusy}
            render={entry => <Editor inline session={entry} />} />
        </Suspense>
      ))
    }
    if (
      described &&
      (described.kind === 'text' || described.kind === 'list') &&
      described.from !== undefined &&
      typeof current === 'string' &&
      // An edit made when the field was something else, or rows a pick can't hold, are shown as
      // they are, to copy from. A pick would show them as nothing.
      !session.stranded(key) &&
      (described.kind === 'text' || listRows(current, described))
    )
      return noted(
        key,
        <Suspense key={key} fallback={null}>
          <PickField
            name={key}
            label={name}
            rule={{ ...described, from: described.from }}
            value={current}
            items={disk.picks && Object.hasOwn(disk.picks, described.from) ? disk.picks[described.from] : undefined}
            changed={changed}
            disabled={locked}
            onChange={(v) => session.edit(key, v)}
            action={!inline && described.kind === 'text' && disk.panels?.map(panel => {
              if (panel.from !== described.from || panel.id !== current || !recordLabels.has(panel.record)) return null
              const action = 'Edit ' + recordLabels.get(panel.record)
              return (
                <Button key={panel.record} variant="ghost" size="icon" className="touch-target" aria-label={action} title={action}
                  disabled={session.stayOnPage}
                  onClick={() => setView(mode === 'full' ? 'full' : 'panel', undefined, { record: panel.record })}>
                  <Pencil aria-hidden="true" />
                </Button>
              )
            })}
          />
        </Suspense>,
      )
    if (described?.kind === 'text' && described.link && typeof current === 'string' && !locked)
      return noted(key, (
        <Suspense key={disk.id + ':' + key} fallback={null}>
          <LinkField name={key} label={name} value={current} changed={changed} required={!!described.required}
            onChange={(v) => session.edit(key, v)} />
        </Suspense>
      ))
    if (described?.kind === 'list' && typeof current === 'string') {
      const list = noted(
        key,
        <Suspense key={disk.id + ':' + key} fallback={null}>
          <ListField
            name={key}
            label={name}
            rule={described}
            value={current}
            changed={changed}
            hideLabel={field.expandable}
            disabled={locked}
            onChange={(v) => session.edit(key, v)}
          />
        </Suspense>,
      )
      if (!field.expandable) return list
      return (
        <FocusField
          key={key}
          label={name}
          focusKey={inline ? undefined : key}
          panel={{ changed, attention: !!(conflict || error || session.storageError || session.saveError) }}
        >
          {list}
        </FocusField>
      )
    }
    if (typeof current === 'boolean')
      return noted(
        key,
        <Toggle
          key={key}
          label={name}
          changed={changed}
          value={current}
          disabled={locked}
          onChange={(v) => session.edit(key, v)}
        />,
      )
    if (choices && described) {
      const condition = field.disabledWhen
      const inactive = !!condition && values[condition.field] === condition.equals
      const lists = sequences.filter(({ orderBy }) => orderBy && orderBy !== 'manual' && orderBy.field === key)
      const available = (option: string) => !missingOrder(lists, key, option, disk.orders)
      return noted(
        key,
        <Choice
          key={key}
          label={name}
          changed={changed}
          value={current}
          options={choices.filter(available)}
          emptyLabel={field.emptyLabel}
          clearable={described.kind === 'choice' && !described.required && available('')}
          disabled={locked || inactive || (lists.length > 0 && (saving || entryBusy))}
          onChange={(v) => select(key, v)}
        />,
        true,
      )
    }
    if (choices)
      return (
        <div className="group" key={key}>
          <Choice
            label={name}
            changed={changed}
            value={current}
            options={choices}
            onChange={(v) => session.edit(key, v)}
          />
          {session.unavailable?.key === key && (
            <>
              <p role="alert">Choose a current option for {name}</p>
              <div className="button-group">
                <ScopedContext subject="field issue" context={{ issue: 'unavailable choice' }} />
                {discardField(key)}
              </div>
            </>
          )}
        </div>
      )
    const prose = key === 'body' && !!disk.newline
    const mixed = prose && session.mixed
    const article = !described && blocks && prose && !mixed
    const lineBreak = session.multiline(key)
    const control = {
      value: prose ? current.replace(/\r\n/g, '\n') : current,
      onValueChange: (text: string) => session.edit(key, text),
      readOnly: mixed || locked,
      autoComplete: 'off',
    }
    const formatted = described?.kind === 'text' && described.format
    const textarea = (onValueChange = control.onValueChange, undo?: () => void) => (
      <FocusTextArea
        key="control"
        focusKey={inline ? undefined : key}
        label={label ?? (prose ? 'Markdown' : key)}
        aria-invalid={lineBreak || undefined}
        autoFocus={!!undo}
        message={
          undo ? (
            <div className="line-break">
              Editing Markdown source
              <Button variant="outline" onClick={undo}>Undo change</Button>
            </div>
          ) : lineBreak && (
            <div className="line-break">
              <span role="alert">Use one line</span>
              <div className="button-group">
                <ScopedContext subject="field issue" context={{ issue: 'line break' }} />
                <Button
                  variant="outline"
                  onClick={() => session.edit(key, current.replace(/[\r\n]+/g, ' '))}
                >
                  Join lines
                </Button>
              </div>
            </div>
          )
        }
        {...control}
        onValueChange={onValueChange}
      />
    )
    const source = (
      <Field.Root key={key} data-slot="field" data-aux-field={key}>
        <Field.Label className={article ? 'sr-only' : undefined}>
          {label ?? (prose ? 'Markdown' : key === 'title' ? 'Title' : key)}
          <InputChangeDot changed={changed} />
        </Field.Label>
        {/* Keep the focused control mounted when help is inserted above it during HMR. */}
        {formatted && !locked ? (
          <Suspense fallback={<span role="status">Loading editor…</span>}>
            <InlineField
              paragraphs={formatted === 'paragraphs'}
              key={disk.id + ':' + key}
              label={name}
              focusKey={inline ? undefined : key}
              value={current}
              change={control.onValueChange}
              fallback={textarea}
            />
          </Suspense>
        ) : formatted || prose || wrap || lineBreak || (described?.kind === 'text' && described.long) || (described && /[\r\n]/.test(current)) ? (
          textarea()
        ) : field.input ? (
          <NativePicker
            key="control"
            kind={field.input}
            label={name}
            required={described?.kind === 'text' && !!described.required}
            {...control}
          />
        ) : (
          <Input key="control" {...control} />
        )}
        {changed && <Field.Description className="sr-only">Unsaved change</Field.Description>}
        {mixed && (
          <>
            <p role="alert">Edit this file directly to preserve its line endings</p>
            <ScopedContext subject="field issue" context={{ issue: 'mixed line endings' }} />
          </>
        )}
      </Field.Root>
    )
    if (described) return noted(key, source)
    if (article)
      return (
        <ArticleField
          key={disk.id}
          checkArticle={checkArticle}
          source={source}
          media={images?.collection === key ? images : undefined}
          value={control.value}
          changed={!field.group && changed}
          onChange={control.onValueChange}
        />
      )
    return source
  })
  function renderFields() {
    if (!disk || !controls) return null
    if (images && !images.key && !images.collection) return imageField
    const scoped = disk.fields.map(({ key, group, expandable }, i) => controls[i] && (
      <FieldScope key={key} context={{
        fields: [key],
        ...(expandable && group && { group: group.label, ...(group.contextFiles && { contextFiles: group.contextFiles }) }),
        ...(disk.newline && key === 'body' && { format: 'Markdown' }),
      }}>
        {controls[i]}
      </FieldScope>
    ))
    if (!layout && !disk.fields.some((field) => field.group || field.width || field.dark)) return scoped
    const byKey = new Map(disk.fields.map(({ key }, i) => [key, scoped[i]]))
    return layout ? layout(byKey) : <FieldLayout key={disk.id} session={session} controls={byKey} />
  }
  const comparison = (patch?: boolean) => disk && draft && edits.length > 0 && (
    <>
      {patch === undefined && <div className="diff-legend">
        <span>− On disk</span>
        <span>+ Your changes</span>
      </div>}
      {edits.map((field) => {
        const { key, label } = field
        const file = fieldValue(disk.values, key)
        const folderField = key === 'mediaFolders' && images?.folders && !images.key && !images.collection
        const proposed =
          folderField && session.mergedFolders !== undefined
            ? session.mergedFolders
            : fieldValue(draft.value, key)
        const rule = field.described
        const asText = (value: string | boolean) =>
          field.panel && typeof value === 'string' ? panelLines(value) : typeof file !== typeof proposed
            ? JSON.stringify(value)
            : rule?.kind === 'list'
              ? listLines(value, rule)
              : String(value)
        return (
          <div key={key} className={patch === undefined ? 'diff-field' : 'review-field'}>
            {patch === undefined && <strong>{label ?? changeLabel(key, images)}</strong>}
            {overlaps.has(field) && <small>Changed in both</small>}
            {rule && overlaps.has(field) && patch === undefined && (
              // Keeping an edit replaces the whole field. Let one described field give way without losing the others.
              discardField(key, 'Use the file’s version')
            )}
            {patch === undefined && key === images?.collection && !disk.newline && (
              <small>
                File · {itemCount(String(file))} / Unsaved · {itemCount(String(proposed))}
              </small>
            )}
            <div
              className="draft-diff"
              tabIndex={patch === undefined ? 0 : undefined}
              role="group"
              aria-label="On disk compared with your changes"
            >
              <DraftDiff
                {...(patch !== undefined && { patch, heading: label ?? changeLabel(key, images) })}
                before={asText(file)}
                after={asText(proposed)}
                media={
                  folderField
                    ? 'folders'
                    : key === images?.collection
                      ? disk.newline
                        ? 'article'
                        : 'collection'
                      : undefined
                }
              />
            </div>
          </div>
        )
      })}
    </>
  )
  const needsReview = conflict || session.folderConflict || session.typeChanged
  function save() {
    void session.save(checkArticle.current?.() === false ? 'Check the article in Markdown before saving' : undefined)
  }
  const collection = !inline && session.ready && disk?.collection
  const entries = collection && disk?.picks && Object.hasOwn(disk.picks, collection) && disk.picks[collection]
  const content = (
    <>
        {disk?.target && <MissingUse key={'usage:' + disk.id} session={session} />}
        <StoredEdits
          copies={session.withheld}
          label="Unsaved changes to unavailable fields"
          note="These edits are still in this browser. They haven’t been applied. Copy any text you need."
        />
        {session.ready ? (
          disk && (images?.key || images?.collection) ? (
            <PickerSession key={disk.id} session={session}>
              {renderFields()}
            </PickerSession>
          ) : (
            renderFields()
          )
        ) : (
          !error &&
          (record && record === library ? (
            <MediaLoading />
          ) : (
            <div role="status" className="loading-fields">
              <span className="sr-only">Loading fields</span>
            </div>
          ))
        )}
        {collection && disk && (entries ? (
          <Suspense fallback={null}>
            <RecordOrder key={disk.id} label="Collection" from={collection} items={entries}
              entryPages={disk.entryPages} onBusy={setEntryBusy}
              render={entry => <Editor inline session={entry} />} />
          </Suspense>
        ) : <p role="alert">Couldn’t load the collection</p>)}
        <StoredEdits
          copies={session.earlier}
          label="Earlier edits at this file path"
          note="Check which record these belong to before copying any text"
        />
        {session.storageError && <StatusNote>{session.storageError}</StatusNote>}
        {(error || session.saveError) && <StatusNote>{error || session.saveError}</StatusNote>}
        {(session.storageError || error || session.saveError) && (
          <ScopedContext subject="editor issue" context={{ issue: session.storageError ? 'recovery' : error ? 'read' : 'save' }} />
        )}
        {disk && draft && needsReview && (
          <section className="conflict draft-review">
            <ScopedContext subject="conflict" context={{ fields: edits.map(({ key }) => key), issue: 'conflict' }} />
            {conflict && <strong>Changed on disk</strong>}
            {session.folderConflict && (
              <p role="alert">
                Check the folder changes below. Copy any edits you need before discarding changes.
              </p>
            )}
            {session.typeChanged && (
              <p role="alert">An edit no longer fits its field. Copy what you need before discarding it</p>
            )}
            {conflict && !session.typeChanged && !overlaps.size && <p>The file changed outside your edits</p>}
            {edits.length > 0 && (
              <Section label="View changes" expanded={!!overlaps.size} lazy>
                <Suspense fallback={<small>Comparing…</small>}>{comparison()}</Suspense>
              </Section>
            )}
            {conflict && (
              <div className="draft-actions button-group">
                {discardChanges}
                <Button
                  variant="outline"
                  disabled={!session.ready || !!session.blocked}
                  onClick={() => session.reconcile(true)}
                >
                  Keep my edit
                </Button>
              </div>
            )}
          </section>
        )}
    </>
  )
  const agent = disk && recordContext(disk.path, disk.fields.map(({ key }) => key), disk.entry, !!draft)
  const linked = <LinkContext.Provider value={disk?.links}>{content}</LinkContext.Provider>
  const context = session.ready && disk
    ? { id: disk.id, target: disk.target, revision: disk.revision, field: disk.images?.collection }
    : undefined
  // Only the outer editor owns the form. Both entry buttons must save their own session.
  const saveEntry = inline ? save : undefined
  const disabled = !draft || conflict || !!error || !!session.blocked
  const review =
    draft &&
    (!needsReview && disk && edits.length ? (
      <ReviewChanges key={disk.id} path={disk.path} fields={edits.map(({ key }) => key)}
        queue={queue} discard={discardChanges}
        onClose={() => {
          if (queue) navigateAdmin(adminURL(page), true)
        }}
        saving={saving} disabled={disabled} saveEntry={saveEntry}
        error={error || session.saveError || (session.blocked ? 'Check the marked fields before saving' : '')}>
        {comparison}
      </ReviewChanges>
    ) : (
      <>
        <EntryNotice><span className="status"><Unsaved /></span></EntryNotice>
        <span className="status">{conflict ? 'File changed' : <Unsaved />}</span>
      </>
    ))
  const actions = (publish?: ReactNode) => (
    <>
      {!conflict && discardChanges}
      <SaveButton
        idleAction={!draft && publish}
        action={sequences.length || collection ? 'Save page' : 'Save'}
        saveEntry={saveEntry}
        saving={saving}
        saved={session.saved}
        disabled={disabled}
      />
    </>
  )
  const editor = inline ? (
    <div className="entry-fields" onKeyDown={event => {
      if ((event.metaKey || event.ctrlKey) && event.key === 's') {
        event.preventDefault()
        event.stopPropagation()
        save()
      } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) {
        event.preventDefault()
      }
    }}>
      {linked}
      <div className="editor-actions entry-actions" role="group" aria-label="Entry changes">
        {review}
        <div className="actions button-group">{actions()}</div>
      </div>
    </div>
  ) : (
    <Shell
      title={typeof values.title === 'string' ? values.title : undefined}
      context={agent}
      dirty={!!draft}
      draftPages={disk?.draftPages}
      stayOnPage={session.stayOnPage || entryBusy}
      onSave={(fromReview) => {
        if (queue && fromReview && disk && !saving) track({ id: disk.id, url })
        save()
      }}
      apart={review}
      actions={actions}
    >
      {linked}
    </Shell>
  )
  return (
    <AdminContext.Provider value={context}>
      <CopyScope.Provider value={agent}>{editor}</CopyScope.Provider>
    </AdminContext.Provider>
  )
}
