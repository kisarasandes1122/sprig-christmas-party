import { memo, useState } from 'react'
import type { Layout } from '../../lib/masonry'
import { formatPhotoTime, type GalleryPhoto, photoUrl } from '../../lib/photosApi'
import { Sparkle } from '../Sparkle'

type Props = {
  layout: Layout
  byId: Record<string, GalleryPhoto>
  fresh: Record<string, true>
  onOpen: (id: string) => void
}

/** Masonry grid: columns come from the sticky layout, tiles reserve their space from width/height. */
export function Gallery({ layout, byId, fresh, onOpen }: Props) {
  return (
    <div className="flex items-start gap-2 sm:gap-3">
      {layout.columns.map((col, i) => (
        <ul key={i} className="flex min-w-0 flex-1 flex-col gap-2 sm:gap-3" aria-label={i === 0 ? 'Photos' : undefined}>
          {col.map((id) => byId[id] && (
            <li key={id}>
              <Tile photo={byId[id]} fresh={!!fresh[id]} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      ))}
    </div>
  )
}

const Tile = memo(function Tile({ photo, fresh, onOpen }: { photo: GalleryPhoto; fresh: boolean; onOpen: (id: string) => void }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'error'>('loading')
  const w = photo.width ?? 4
  const h = photo.height ?? 3
  const ratio = Math.min(4, Math.max(0.25, w / h))
  const who = photo.uploader_name ? `by ${photo.uploader_name}` : 'by a guest'
  return (
    <button
      type="button"
      onClick={() => onOpen(photo.id)}
      className={`photo-tile group relative block w-full overflow-hidden rounded-xl border-2 border-navy bg-silver focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-electric ${fresh ? 'sparkle-in' : ''}`}
      style={{ aspectRatio: ratio, containIntrinsicSize: `auto ${Math.round(200 / ratio)}px` }}
      aria-label={`Open photo ${who}, ${formatPhotoTime(photo.created_at)}`}
    >
      {state === 'loading' && <span className="photo-skeleton absolute inset-0" aria-hidden="true" />}
      {state === 'error' ? (
        <span className="absolute inset-0 flex items-center justify-center text-2xl" aria-hidden="true">📷</span>
      ) : (
        <img
          src={photoUrl(photo.thumb_path)}
          alt=""
          width={w}
          height={h}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setState('loaded')}
          onError={() => setState('error')}
          className={`absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-300 group-hover:scale-[1.03] ${state === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      {fresh && (
        <span className="pointer-events-none absolute top-1 right-1" aria-hidden="true">
          <Sparkle size={26} color="white" twinkle={false} className="sparkle-burst" />
        </span>
      )}
    </button>
  )
})
