import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Plus } from 'lucide-react'
import '../editor/touch-target.css'
import { Button } from '../editor/Button'
import { StatusNote } from '../editor/StatusNote'
import { Print, prints } from './Print'

type LocalFile = { title: string; group: string; url: string }
type Local = LocalFile & { kind: 'Image' | 'SVG'; width: number; height: number }
type Recording = LocalFile & ({ kind: 'Video'; poster: string } | { kind: 'Audio' })
export type Picture = (typeof prints)[number] | Local

export function pictureAt(pictures: Picture[], index: number) {
  const picture = pictures[index]
  if (!picture) throw Error('Missing picture ' + index)
  return picture
}

export function usePictures() {
  return useFiles<Picture>(prints)
}

export function useLocalMedia() {
  return useFiles<Local | Recording>([])
}

function useFiles<T>(initial: T[]) {
  const [pictures, set] = useState(initial)
  // History may still need a replaced picture. Only the catalog owns the URLs.
  const urls = useRef(new Set<string>())
  useEffect(
    () => () => {
      for (const url of urls.current) URL.revokeObjectURL(url)
      urls.current.clear()
    },
    [],
  )
  function add(picture: T & LocalFile) {
    urls.current.add(picture.url)
    set((all) => [...all, picture])
  }
  return { pictures, add }
}

export function Art({
  picture,
  alt,
  crop = 'Original',
}: {
  picture: Picture
  alt?: string | undefined
  crop?: string
}) {
  return 'url' in picture ? (
    <img src={picture.url} alt={alt ?? picture.title} data-crop={crop} />
  ) : (
    <Print index={prints.indexOf(picture)} alt={alt} crop={crop} />
  )
}

const formats = ['image/jpeg', 'image/webp', 'image/avif', 'image/png']
const mediaFormats = [
  ...formats,
  'image/svg+xml',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/mp4',
  'audio/x-m4a',
]

async function readRecording(url: string, audio: boolean) {
  const player = document.createElement(audio ? 'audio' : 'video')
  player.muted = true
  if (player instanceof HTMLVideoElement) player.playsInline = true
  player.preload = 'auto'
  let timer = 0
  try {
    await new Promise<void>((resolve, reject) => {
      timer = window.setTimeout(reject, 10000)
      player.onerror = reject
      player.onloadeddata = () => resolve()
      player.src = url
    })
    if (!(player instanceof HTMLVideoElement)) return { kind: 'Audio' as const }
    const { videoWidth: width, videoHeight: height } = player
    if (!width || !height) throw Error('Missing video frame')
    const poster = document.createElement('canvas')
    const scale = Math.min(1, 420 / Math.max(width, height))
    poster.width = Math.max(1, Math.round(width * scale))
    poster.height = Math.max(1, Math.round(height * scale))
    poster.getContext('2d')?.drawImage(player, 0, 0, poster.width, poster.height)
    return { kind: 'Video' as const, poster: poster.toDataURL('image/jpeg') }
  } finally {
    clearTimeout(timer)
    player.removeAttribute('src')
    player.load()
  }
}

async function readImage(url: string, svg: boolean) {
  // Local SVGs stay in an image context. Never insert their markup into the page.
  const img = new Image()
  img.src = url
  await img.decode()
  return {
    kind: svg ? ('SVG' as const) : ('Image' as const),
    width: img.naturalWidth || 300,
    height: img.naturalHeight || 150,
  }
}

type PickProps = { label?: string; title?: string } & (
  | { media?: false; remember?: boolean; add: (picture: Local, digest: string) => void }
  | { media: true; add: (file: Local | Recording) => void }
)

export function PickFile(props: PickProps) {
  const { media, label = 'Choose a local picture', title } = props
  const remember = !media && props.remember
  const accepted = media ? mediaFormats : formats
  const Icon = media ? Plus : ImagePlus
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, report] = useState('')
  async function pick(file: File) {
    if (busy) return
    report('')
    if (!accepted.includes(file.type))
      return report(
        media
          ? 'Choose a JPEG, PNG, WebP, AVIF, SVG, MP4, WebM, MP3, M4A or WAV'
          : 'Choose a JPEG, PNG, WebP or AVIF',
      )
    const video = file.type.startsWith('video/')
    const audio = file.type.startsWith('audio/')
    if (!video && !audio && file.size > 12 * 1024 * 1024) return report('Choose a picture under 12 MB')
    setBusy(true)
    const url = URL.createObjectURL(file)
    let added = false
    try {
      const fileInfo = { title: file.name, group: 'Local', url }
      if (props.media && (audio || video)) {
        const recording = await readRecording(url, audio)
        if (!ref.current) return
        props.add({ ...fileInfo, ...recording })
        added = true
        return
      }
      const info = await readImage(url, file.type === 'image/svg+xml')
      if (!ref.current) return
      if (info.kind === 'Image' && info.width * info.height > 24000000)
        return report('Choose a picture up to 24 megapixels')
      const digest = remember
        ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), (n) =>
            n.toString(16).padStart(2, '0'),
          ).join('')
        : ''
      if (!ref.current) return
      props.add({ ...fileInfo, ...info }, digest)
      added = true
    } catch {
      report(
        audio
          ? 'Couldn’t play this audio'
          : video
            ? 'Couldn’t play this video'
            : 'Couldn’t open this picture',
      )
    } finally {
      if (!added) URL.revokeObjectURL(url)
      setBusy(false)
    }
  }
  return (
    <div
      className="group"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const file = e.dataTransfer.files[0]
        if (file) void pick(file)
      }}
    >
      <input
        type="file"
        ref={ref}
        hidden
        accept={accepted.join(',')}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void pick(file)
        }}
      />
      <Button
        className="touch-target"
        variant="outline"
        title={title}
        disabled={busy}
        onClick={() => ref.current?.click()}
      >
        <Icon data-icon="inline-start" />
        {busy ? 'Opening…' : label}
      </Button>
      <small className="note">
        {remember
          ? 'Reselect the same file to reopen saved crops in this browser'
          : 'Stays in this tab until reload'}
      </small>
      {error && <StatusNote>{error}</StatusNote>}
    </div>
  )
}
