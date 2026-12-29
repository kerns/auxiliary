import { element } from './element'
import { ChipTrack } from '../editor/ChipTrack'
import { usePreviewTheme } from './PreviewTheme'
import { InlineLayout } from './studies/InlineLayout'
import type { Group } from './studies/layout'
import { PaintField } from './studies/PaintField'
import { EditAction } from '../editor/EditAction'
import { MarkdownField, MarkdownPreview } from './MarkdownField'
import { useState, useRef, useLayoutEffect, useDeferredValue, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Tabs } from '@base-ui/react/tabs'
import { ContextButton } from '../editor/ContextButton'
import { FocusTextArea } from '../editor/FocusField'
import { ChangeDot } from '../editor/ChangeDot'
import { Choice, Toggle } from '../editor/Options'
import { Field } from '@base-ui/react/field'
import {
  SlidersHorizontal,
  RotateCcw,
  Eye,
  EyeOff,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Image,
  Plus,
  Search,
  X,
  ImageOff,
  LoaderCircle,
  Info,
} from 'lucide-react'
import { Ordered } from './Ordered'
import { Shell } from '../editor/Shell'
import { Segments } from '../editor/Segments'
import { FieldInput } from './FieldInput'
import { Input } from '../editor/Input'
import { Button } from '../editor/Button'
import { SaveButton } from '../editor/SaveButton'
import { pictureAt, Art, PickFile, usePictures, type Picture } from './Pictures'
import '../editor/style.css'
import './sketch.css'
import './grid.css'

const titles = ['The ferry home', 'A week on the islands', 'Windward']
const original = {
  title: 'The last light',
  slug: 'the-last-light',
  date: '2026-09-18',
  intro: 'On the outer headland, the lighthouse keeps its own time.',
  body: 'By six the path was empty. Down in the cove the last fishing boat drew a white line through the blue.',
  status: 'Draft',
  cover: { asset: 0, alt: '', caption: 'North head, just before dusk', crop: 'Original' },
  inset: { asset: 0, alt: '', caption: '', crop: 'Square' },
  showInset: false,
  showGallery: false,
  gallery: [
    { asset: 1, caption: 'Low tide', alt: '' },
    { asset: 2, caption: 'Crossing at dusk', alt: '' },
  ],
  featured: true,
  shadow: false,
  width: 'Wide',
  position: 'Below',
  radius: 4,
  mat: '#dfcfad',
  framed: false,
  tags: ['Coast', 'Walking'],
  related: titles.slice(0, 2),
  link: 'https://example.org/atlas',
  email: 'hello@example.org',
  page: 'Journal',
  target: 'Website',
}
type Story = typeof original
const page = window.parent.document
const date = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

function sketchContext(area: string) {
  return { source: 'Auxiliary Studio', sketch: 'Editing panel', area, mode: 'In memory' }
}
function Preview({
  story: s,
  pictures,
  edit,
  storyChanged,
  coverChanged,
}: {
  story: Story
  pictures: Picture[]
  edit: (cover: boolean) => void
  storyChanged: boolean
  coverChanged: boolean
}) {
  const body = useDeferredValue(s.body)
  return createPortal(
    <article>
      <header>
        <span>Soundings</span>
      </header>
      <figure data-size={s.width} data-caption={s.position}>
        <div
          className="cover-art"
          style={{
            borderRadius: s.radius,
            padding: s.framed ? '5%' : 0,
            background: s.mat,
            boxShadow: s.shadow ? '0 12px 25px #0003' : 'none',
          }}
        >
          <Art picture={pictureAt(pictures, s.cover.asset)} alt={s.cover.alt || undefined} crop={s.cover.crop} />
          <EditAction
            subject="cover"
            context={sketchContext('cover')}
            dirty={coverChanged}
            onEdit={() => edit(true)}
          />
        </div>
        {s.position !== 'Hidden' && <figcaption>{s.cover.caption}</figcaption>}
      </figure>
      <div className="story-line">
        <small>
          {s.featured ? 'Featured　·　' : ''}
          {s.date && date.format(new Date(s.date))}
        </small>
        <EditAction
          subject="story"
          context={sketchContext('story')}
          dirty={storyChanged}
          onEdit={() => edit(false)}
        />
      </div>
      <h1>{s.title}</h1>
      <p>{s.intro}</p>
      <MarkdownPreview value={body} />
      {s.showInset && (
        <figure data-size="Column">
          <Art picture={pictureAt(pictures, s.inset.asset)} alt={s.inset.alt || undefined} crop={s.inset.crop} />
          {s.inset.caption && <figcaption>{s.inset.caption}</figcaption>}
        </figure>
      )}
      {s.showGallery && (
        <div className="gallery">
          {s.gallery.map(({ asset, caption, alt }) => (
            <figure key={asset}>
              <Art picture={pictureAt(pictures, asset)} alt={alt || undefined} crop="Square" />
              {caption && <figcaption>{caption}</figcaption>}
            </figure>
          ))}
        </div>
      )}
      <footer>{s.tags.join('　/　')}</footer>
    </article>,
    element('page', page),
  )
}

function Text({
  label,
  changed,
  value,
  onChange,
  type = 'text',
  multiline = false,
  readOnly = false,
}: {
  label: string
  changed?: boolean
  value: string
  onChange?: (value: string) => void
  type?: string
  multiline?: boolean
  readOnly?: boolean
}) {
  const props = { value, onValueChange: onChange, readOnly }
  return (
    <Field.Root data-slot="field">
      <Field.Label>
        {label}
        <ChangeDot changed={changed} />
      </Field.Label>
      {multiline ? (
        <FocusTextArea label={label} rows={3} {...props} />
      ) : (
        <FieldInput
          type={type}
          label={label.toLowerCase()}
          value={value}
          onChange={onChange}
          readOnly={readOnly}
        />
      )}
      {changed && <Field.Description className="sr-only">Unsaved change</Field.Description>}
    </Field.Root>
  )
}
function Options({
  label,
  changed,
  value,
  options,
  onChange,
}: {
  label: string
  changed?: boolean
  value: string
  options: string[]
  onChange: (value: string) => void
}) {
  return (
    <fieldset>
      <legend>
        {label}
        <ChangeDot changed={changed} />
      </legend>
      <Segments label={label} options={options} value={value} onChange={onChange} />
    </fieldset>
  )
}
function Tool({
  label,
  children,
  onClick,
  disabled,
}: {
  label: string
  children: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </Button>
  )
}
function Library({
  index,
  select,
  pictures,
  add,
  shared,
  changed,
}: ReturnType<typeof usePictures> & {
  changed: boolean
  index: number
  select: (i: number) => void
  shared: boolean
}) {
  const [query, search] = useState('')
  const [group, filter] = useState('All')
  const [order, sort] = useState('Newest')
  const choices = pictures
    .map((print, i) => ({ ...print, i }))
    .filter(
      (p) => (group === 'All' || group === p.group) && p.title.toLowerCase().includes(query.toLowerCase()),
    )
  choices.sort((a, b) => (b.group === 'Local' ? b.i : 0) - (a.group === 'Local' ? a.i : 0))
  if (order === 'Name') choices.sort((a, b) => a.title.localeCompare(b.title))
  return (
    <>
      <PickFile
        label="Add a local picture"
        add={(picture) => {
          // A slow decode must never replace a newer caption or selection.
          add(picture)
          search((now) => (now === query ? '' : now))
          filter((now) => (now === group ? 'All' : now))
        }}
      />
      <div className="search">
        <Search size={16} />
        <Input
          aria-label="Search media"
          placeholder="Search media"
          enterKeyHint="done"
          value={query}
          onValueChange={search}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && query) {
              event.stopPropagation()
              if (event.nativeEvent.isComposing) return
              event.preventDefault()
              search('')
            } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
        />
        {query && (
          <Tool label="Clear search" onClick={() => search('')}>
            <X />
          </Tool>
        )}
      </div>
      <div className="field-grid">
        <Choice
          label="Folder"
          options={['All', 'Coast', 'Islands', 'Local']}
          value={group}
          onChange={filter}
        />
        <Choice label="Sort" options={['Newest', 'Name']} value={order} onChange={sort} />
      </div>
      <div className="tiles">
        {choices.map((p) => (
          <button
            type="button"
            key={p.i}
            aria-label={p.title}
            aria-pressed={p.i === index}
            onClick={() => select(p.i)}
          >
            <Art picture={pictureAt(pictures, p.i)} alt="" />
            {p.title}
            {p.i === index && <Check size={18} />}
          </button>
        ))}
      </div>
      {!choices.length && (
        <div className="row">
          No pictures found
          <Button
            variant="outline"
            onClick={() => {
              search('')
              filter('All')
            }}
          >
            Clear filters
          </Button>
        </div>
      )}
      <div className="row">
        <strong className="field-name">
          {shared ? 'Used twice' : 'Selected picture'}
          <ChangeDot changed={changed} />
        </strong>
        <span className="grow" />
        <Tool
          label="Previous picture"
          onClick={() => select((index + pictures.length - 1) % pictures.length)}
        >
          <ChevronLeft />
        </Tool>
        <Tool label="Next picture" onClick={() => select((index + 1) % pictures.length)}>
          <ChevronRight />
        </Tool>
      </div>
      <div className="large">
        <Art picture={pictureAt(pictures, index)} />
      </div>
    </>
  )
}

function Gallery({
  pictures,
  value,
  onChange,
  saved,
}: {
  saved: Story['gallery']
  pictures: Picture[]
  value: Story['gallery']
  onChange: (v: Story['gallery']) => void
}) {
  function name(index: number) {
    return (
      pictureAt(pictures, index).title +
      (pictures.some((p, i) => i !== index && p.title === pictureAt(pictures, index).title) ? ' · ' + (index + 1) : '')
    )
  }
  return (
    <div className="group">
      <Ordered
        identify={(item) => item.asset}
        items={value}
        name={(item) => name(item.asset)}
        onChange={onChange}
      >
        {(item) => {
          const prior = saved.find((other) => other.asset === item.asset)
          function patch(update: Partial<typeof item>) {
            onChange(value.map((other) => (other === item ? { ...item, ...update } : other)))
          }
          return (
            <details>
              <summary>
                <Art picture={pictureAt(pictures, item.asset)} alt="" />
                {item.caption || 'Edit details'}
              </summary>
              <div className="group">
                <Text
                  label="Alt text"
                  changed={prior?.alt !== item.alt}
                  value={item.alt}
                  onChange={(alt) => patch({ alt })}
                />
                <Text
                  label="Caption"
                  changed={prior?.caption !== item.caption}
                  value={item.caption}
                  onChange={(caption) => patch({ caption })}
                />
              </div>
            </details>
          )
        }}
      </Ordered>
      <div className="tiles">
        {pictures.map((picture, asset) =>
          value.some((item) => item.asset === asset) ? null : (
            <button
              key={asset}
              type="button"
              aria-label={'Add ' + name(asset)}
              onClick={() => onChange([...value, { asset, alt: '', caption: '' }])}
            >
              <Art picture={picture} alt="" />+ {name(asset)}
            </button>
          ),
        )}
      </div>
    </div>
  )
}

const storyLabels = {
  title: 'Title',
  status: 'Status',
  date: 'Date',
  cover: 'Cover',
  featured: 'Featured story',
  intro: 'Introduction',
  body: 'Body',
  slug: 'Address',
}
type StoryKey = keyof typeof storyLabels
const initialLayout: Group<StoryKey>[] = [
  {
    fields: [
      { field: 'title', width: 'full' },
      { field: 'status', width: 'half' },
      { field: 'date', width: 'half' },
      { field: 'cover', width: 'full' },
      { field: 'featured', width: 'half' },
      { field: 'intro', width: 'full' },
      { field: 'body', width: 'full' },
      { field: 'slug', width: 'full' },
    ],
  },
]

export default function Sketch() {
  // The sketch opens already docked. Later gestures keep the shell's motion.
  useLayoutEffect(() => {
    window.frameElement?.getAnimations().forEach((animation) => animation.finish())
  }, [])
  const catalog = usePictures()
  const [placement, place] = useState('Cover')
  const [story, setStory] = useState(original)
  const [history, record] = useState<[Story, ...Story[]]>([original])
  const [tab, go] = useState('Story')
  const [layout, setLayout] = useState(initialLayout)
  const [arranging, arrange] = useState(false)
  const theme = usePreviewTheme()
  const [saving, busy] = useState(false)
  const [saved, confirm] = useState(false)
  const [compare, setCompare] = useState(false)
  const [tag, setTag] = useState('')

  const changed = (key: keyof Story) => JSON.stringify(story[key]) !== JSON.stringify(history[0][key])
  const changes = (Object.keys(story) as (keyof Story)[]).filter(changed)
  const dirty = changes.length > 0
  const coverKeys: (keyof Story)[] = ['cover', 'width', 'position', 'shadow', 'radius', 'mat', 'framed']
  const change =
    <K extends keyof Story>(key: K) =>
    (value: Story[K]) => {
      setCompare(false)
      setStory((s) => ({ ...s, [key]: value }))
      confirm(false)
    }
  const bind = <K extends keyof Story>(key: K) => ({
    changed: changed(key),
    value: story[key],
    onChange: change(key),
  })
  const slot = placement === 'Cover' ? 'cover' : 'inset'
  const selected = story[slot]
  function placementField<K extends keyof typeof selected>(key: K) {
    return {
      changed: selected[key] !== history[0][slot][key],
      value: selected[key],
      onChange: (value: (typeof selected)[K]) => change(slot)({ ...selected, [key]: value }),
    }
  }
  function editCover() {
    place('Cover')
    chooseTab('Media')
  }
  const invalid = !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(story.slug)
  function save() {
    if (!dirty || invalid || saving) return
    setCompare(false)
    record([story, ...history])
    busy(true)
    setTimeout(() => {
      busy(false)
      confirm(true)
    }, 450)
  }
  const nextStory = titles.find((x) => !story.related.includes(x))
  const tagTrack = useRef<HTMLDivElement>(null)
  function addTag() {
    const next = tag.trim()
    if (next && !story.tags.includes(next)) {
      change('tags')([...story.tags, next])
      requestAnimationFrame(() => {
        const track = tagTrack.current
        if (track) track.scrollLeft = track.scrollWidth
      })
    }
    setTag('')
  }
  function chooseTab(next: string) {
    arrange(false)
    go(next)
    document.querySelector('.shell > main')?.scrollTo(0, 0)
  }
  const controls = {
    title: <Text label="Title" {...bind('title')} />,
    status: <Choice label="Status" options={['Draft', 'Scheduled', 'Published']} {...bind('status')} />,
    date: <Text label={story.status === 'Scheduled' ? 'Publish on' : 'Date'} type="date" {...bind('date')} />,
    cover: (
      <div className="group">
        <span className="field-name">
          Cover
          <ChangeDot changed={changed('cover')} />
        </span>
        <button type="button" className="pick" onClick={editCover}>
          <Art picture={pictureAt(catalog.pictures, story.cover.asset)} alt="" />
          <span>{pictureAt(catalog.pictures, story.cover.asset).title}</span>
          <ChevronRight size={16} />
        </button>
      </div>
    ),
    featured: <Toggle label="Featured story" {...bind('featured')} />,
    intro: <Text label="Introduction" multiline {...bind('intro')} />,
    body: <MarkdownField changed={changed('body')} value={story.body} change={change('body')} />,
    slug: <Text label="Address" {...bind('slug')} />,
  }
  return (
    <>
      <Shell
        context={sketchContext('story')}
        preview={(show) => (
          <Preview
            story={compare && dirty ? history[0] : story}
            pictures={catalog.pictures}
            storyChanged={changes.some((k) => !coverKeys.includes(k))}
            coverChanged={changes.some((k) => coverKeys.includes(k))}
            edit={(cover) => {
              show()
              setCompare(false)
              if (cover) editCover()
              else chooseTab('Story')
              requestAnimationFrame(() =>
                document.querySelector<HTMLElement>('.tabs [aria-selected=true]')?.focus(),
              )
            }}
          />
        )}
        dirty={dirty}
        onSave={save}
        apart={
          <div className="row">
            {theme.toggle}
            <Tool label="More options and history" onClick={() => chooseTab('More')}>
              <Clock3 />
            </Tool>
            {dirty ? (
              <Button
                variant="ghost"
                size="icon"
                title={compare ? 'Show draft' : 'Show saved page'}
                aria-label={compare ? 'Show draft' : 'Show saved page'}
                aria-pressed={compare}
                onClick={() => setCompare(!compare)}
              >
                {compare ? <EyeOff /> : <Eye />}
              </Button>
            ) : (
              <span className="note" title="Changes last until reload">
                Sketch
              </span>
            )}
          </div>
        }
        actions={
          <>
            {dirty && (
              <Button
                variant="ghost"
                onClick={() => {
                  setCompare(false)
                  setStory(history[0])
                }}
              >
                Discard
              </Button>
            )}
            <SaveButton disabled={!dirty || invalid} saving={saving} saved={saved && !dirty} />
          </>
        }
      >
        {compare && dirty && (
          <Button variant="outline" onClick={() => setCompare(false)}>
            Viewing saved page · Back to draft
          </Button>
        )}
        <Tabs.Root value={tab} onValueChange={(value) => chooseTab(String(value))}>
          <div className="sketch-navigation">
            <Tabs.List aria-label="Editor views" className="tabs">
              {['Story', 'Layout', 'Media', 'More'].map((x) => (
                <Tabs.Tab value={x} key={x}>
                  {x}
                </Tabs.Tab>
              ))}
            </Tabs.List>
            {arranging && (
              <Tool label="Reset layout" onClick={() => setLayout(initialLayout)}>
                <RotateCcw />
              </Tool>
            )}
            {tab === 'Story' && (
              <Tool
                label={arranging ? 'Finish arranging' : 'Arrange fields'}
                onClick={() => arrange(!arranging)}
              >
                {arranging ? <Check /> : <SlidersHorizontal />}
              </Tool>
            )}
          </div>
          <Tabs.Panel value="Story" keepMounted>
            <InlineLayout
              groups={layout}
              fullWidth={(key) => key === 'body'}
              setGroups={setLayout}
              arranging={arranging}
              control={(key) => controls[key]}
              label={(key) => storyLabels[key]}
              changed={changed}
            />
            {invalid && <span role="alert">Use lowercase letters, numbers and single hyphens</span>}
          </Tabs.Panel>
          <Tabs.Panel value="Layout">
            <div className="large">
              <Art picture={pictureAt(catalog.pictures, story.cover.asset)} alt="" />
            </div>
            <Options label="Picture size" options={['Small', 'Column', 'Wide']} {...bind('width')} />
            <Options label="Caption" options={['Below', 'Above', 'Hidden']} {...bind('position')} />
            {story.position !== 'Hidden' && (
              <Text
                label="Caption text"
                changed={story.cover.caption !== history[0].cover.caption}
                value={story.cover.caption}
                onChange={(caption) => change('cover')({ ...story.cover, caption })}
              />
            )}
            <label className="group">
              <span>
                Corners · {story.radius} px
                <ChangeDot changed={changed('radius')} />
              </span>
              <input
                type="range"
                min="0"
                max="36"
                value={story.radius}
                onChange={(e) => change('radius')(Number(e.target.value))}
              />
            </label>
            <div className="field-grid">
              <Toggle label="Shadow" {...bind('shadow')} />
              <Toggle label="Background" {...bind('framed')} />
            </div>
            {story.framed && <PaintField clearable label="Frame" {...bind('mat')} />}
            <Button variant="outline" onClick={editCover}>
              <Image data-icon="inline-start" />
              Change picture
            </Button>
          </Tabs.Panel>
          <Tabs.Panel value="Media">
            <Options
              label="Placement"
              options={['Cover', 'In story', 'Gallery']}
              value={placement}
              onChange={place}
            />
            {placement === 'Gallery' && (
              <>
                <Toggle label="Show gallery" {...bind('showGallery')} />
                {story.showGallery && (
                  <span className="field-name">
                    Pictures
                    <ChangeDot changed={changed('gallery')} />
                  </span>
                )}
                {story.showGallery && (
                  <Gallery saved={history[0].gallery} pictures={catalog.pictures} {...bind('gallery')} />
                )}
              </>
            )}
            {placement !== 'Gallery' && slot === 'inset' && (
              <Toggle label="Show below the story" {...bind('showInset')} />
            )}
            {placement !== 'Gallery' && (slot === 'cover' || story.showInset) && (
              <>
                <Library
                  {...catalog}
                  changed={placementField('asset').changed}
                  index={selected.asset}
                  select={placementField('asset').onChange}
                  shared={story.showInset && story.cover.asset === story.inset.asset}
                />
                <div className="placement-details">
                  <Text label="Alt text" {...placementField('alt')} />
                </div>
                <Text label="Caption" {...placementField('caption')} />
                <Options label="Crop" options={['Original', 'Wide', 'Square']} {...placementField('crop')} />
                {slot === 'cover' && (
                  <Button variant="outline" onClick={() => chooseTab('Layout')}>
                    Picture layout
                    <ArrowUpRight data-icon="inline-end" />
                  </Button>
                )}
              </>
            )}
          </Tabs.Panel>
          <Tabs.Panel value="More">
            <div className="group">
              <label htmlFor="tag">
                Tags
                <ChangeDot changed={changed('tags')} />
              </label>
              {story.tags.length > 0 && (
                <ChipTrack ref={tagTrack} label="Tags" spacing="standard" className="chips">
                  {story.tags.map((x) => (
                    <Button
                      key={x}
                      variant="outline"
                      aria-label={'Remove ' + x}
                      onClick={() => change('tags')(story.tags.filter((t) => t !== x))}
                    >
                      {x}
                      <X data-icon="inline-end" />
                    </Button>
                  ))}
                </ChipTrack>
              )}
              <div className="row">
                <Input
                  id="tag"
                  placeholder="New tag"
                  value={tag}
                  onValueChange={setTag}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addTag()
                    }
                  }}
                />
                <Tool label="Add tag" onClick={addTag} disabled={!tag.trim()}>
                  <Plus />
                </Tool>
              </div>
            </div>
            <Options label="Link to" options={['Website', 'Page', 'Email']} {...bind('target')} />
            {story.target === 'Page' ? (
              <Choice label="Page" options={['Home', 'Journal', 'About']} {...bind('page')} />
            ) : story.target === 'Email' ? (
              <Text label="Email" {...bind('email')} />
            ) : (
              <Text label="URL" {...bind('link')} />
            )}
            <div className="group">
              <span className="field-name">
                Related stories
                <ChangeDot changed={changed('related')} />
              </span>
              <Ordered
                identify={(x) => x}
                items={story.related}
                name={(x) => x}
                onChange={change('related')}
              />
              {nextStory && (
                <Button variant="outline" onClick={() => change('related')([...story.related, nextStory])}>
                  <Plus data-icon="inline-start" />
                  Add story
                </Button>
              )}
            </div>
            <div className="group history">
              Save history
              {history.map((item, i) => (
                <div className="row item" key={history.length - i}>
                  <span className="grow">
                    {history.length - i} · {item.title}
                  </span>
                  <Button
                    variant="ghost"
                    disabled={item === story}
                    onClick={() => {
                      setCompare(false)
                      setStory(item)
                      confirm(false)
                    }}
                  >
                    Restore
                  </Button>
                </div>
              ))}
            </div>
            <details>
              <summary>Control states</summary>
              <div className="group">
                <Text label="Read only" readOnly value="story-04" />
                <div className="row item">
                  <ImageOff size={16} />
                  Missing picture
                </div>
                <div className="row item">
                  <LoaderCircle size={16} className="spinner" />
                  Loading choices
                </div>
                <div className="row">
                  <Info size={16} />
                  No matches
                </div>
                <div className="row">
                  <Button disabled>Unavailable</Button>
                  <Button variant="outline" onClick={() => chooseTab('Story')}>
                    Back to story
                  </Button>
                </div>
              </div>
            </details>
            <div className="row">
              <ContextButton context={sketchContext('story')} /> Copy context
            </div>
          </Tabs.Panel>
        </Tabs.Root>
        {invalid && tab !== 'Story' && (
          <Button variant="outline" onClick={() => chooseTab('Story')}>
            Check story address
          </Button>
        )}
        <small className="note">Sketch · Changes last until reload</small>
      </Shell>
    </>
  )
}
