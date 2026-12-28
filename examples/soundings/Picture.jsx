import { createContext, useContext } from 'react'
import candidates from 'virtual:soundings/photos'
import { pictureFrame } from './frame.js'
import { illustrations } from './catalog.js'
import { assets } from './auxiliary.images.json'

export const MagazineTheme = createContext('')
export const ImageDefaults = createContext({})

// Cover the magazine's responsive slot with the approved area of the original.
// Position the focal point at the same relative location inside that slot.
/** @param {{ story: AuxiliaryContent.Entry | AuxiliaryContent.Fixed['/about'], priority?: boolean, slot?: string }} props */
export default function Picture({ story, priority, slot }) {
  const theme = useContext(MagazineTheme)
  const defaults = useContext(ImageDefaults)
  const asset = assets.find(({ id }) => id === story.cover)
  if (!asset) return null
  const custom = story.coverCrop || story.coverFocus
  const crop = custom ? story.coverCrop : defaults[asset.key + 'Crop']
  const focus = custom ? story.coverFocus : defaults[asset.key + 'Focus']
  const { sizes, style } = pictureFrame(asset, crop, focus, slot)
  const srcSet = candidates[asset.src]
  return (
    <picture className="print">
      {asset.alternate && (
        <source
          media={theme ? (theme === asset.alternate.theme ? 'all' : 'not all') : `(prefers-color-scheme: ${asset.alternate.theme})`}
          srcSet={asset.alternate.src}
        />
      )}
      <img
        src={asset.src}
        loading={priority === undefined ? undefined : priority ? 'eager' : 'lazy'}
        alt={story.decorative ? '' : story.coverAlt || (illustrations.includes(asset.id) ? asset.id : '')}
        width={asset.width}
        height={asset.height}
        style={style}
        sizes={srcSet ? sizes : undefined}
        srcSet={srcSet}
      />
    </picture>
  )
}
