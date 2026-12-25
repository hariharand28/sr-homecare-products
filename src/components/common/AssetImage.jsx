import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { PRODUCT_PLACEHOLDER_PATH } from '../../lib/supabase'

/**
 * Displays an image with graceful fallback if the asset file is missing
 * (e.g. before the user uploads custom artwork to public/assets/).
 */
export function AssetImage({
  src,
  alt,
  className = '',
  fallbackSrc = PRODUCT_PLACEHOLDER_PATH,
  fallbackNode = null,
  loading = 'lazy',
}) {
  const [status, setStatus] = useState('loading')
  const [activeSrc, setActiveSrc] = useState(src || fallbackSrc)

  useEffect(() => {
    setActiveSrc(src || fallbackSrc)
    setStatus('loading')
  }, [src, fallbackSrc])

  const handleError = () => {
    if (activeSrc !== fallbackSrc && fallbackSrc) {
      setActiveSrc(fallbackSrc)
    } else {
      setStatus('failed_both')
    }
  }

  if (status === 'failed_both' || !activeSrc) {
    if (fallbackNode) return fallbackNode
    return (
      <div
        className={`flex flex-col items-center justify-center bg-sandal-light/50 text-muted-brown ${className}`}
        role="img"
        aria-label={alt || 'Product image placeholder'}
      >
        <ImageOff className="h-7 w-7 opacity-50" />
      </div>
    )
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading={loading}
      onError={handleError}
      className={className}
    />
  )
}
