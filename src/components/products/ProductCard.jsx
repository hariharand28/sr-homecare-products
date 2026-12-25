import { useState, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ShoppingBag, Check, Zap } from 'lucide-react'
import { AssetImage } from '../common/AssetImage'
import { getProductImageUrl } from '../../lib/supabase'
import { useCartStore } from '../../store/cartStore'
import { useTranslation } from '../../hooks/useTranslation'
import { formatCurrency } from '../../utils/format'

export function ProductCard({ product }) {
  const { t, localize } = useTranslation()
  const navigate = useNavigate()
  const addItem = useCartStore((state) => state.addItem)
  const setBuyNowItem = useCartStore((state) => state.setBuyNowItem)
  const [justAdded, setJustAdded] = useState(false)
  const [feedback, setFeedback] = useState('')

  const activeVariants = product.variants || []

  const defaultVariant = useMemo(() => {
    return (
      activeVariants.find((v) => (v.stock ?? 0) > 0 && v.price !== null) ||
      activeVariants[0] ||
      null
    )
  }, [activeVariants])

  const [selectedVariantId, setSelectedVariantId] = useState(defaultVariant?.id || null)

  const selectedVariant =
    activeVariants.find((v) => v.id === selectedVariantId) || defaultVariant

  const productName = localize(product.name_en, product.name_ta)
  const categoryName = product.category
    ? localize(product.category.name_en, product.category.name_ta)
    : ''

  const hasPrice =
    selectedVariant &&
    selectedVariant.price !== null &&
    selectedVariant.price !== undefined &&
    !Number.isNaN(Number(selectedVariant.price))

  const inStock = selectedVariant && (selectedVariant.stock ?? 0) > 0
  const canAddToCart = Boolean(selectedVariant && hasPrice && inStock)

  const buildCartPayload = () => ({
    productId: product.id,
    productSlug: product.slug,
    variantId: selectedVariant.id,
    name_en: product.name_en,
    name_ta: product.name_ta,
    variantName: selectedVariant.variant_name_en || '',
    variantName_ta: selectedVariant.variant_name_ta || '',
    price: Number(selectedVariant.price),
    stock: Number(selectedVariant.stock),
    imagePath: product.primaryImage,
    categoryName_en: product.category?.name_en || '',
    categoryName_ta: product.category?.name_ta || '',
  })

  const handleAddToCart = () => {
    if (!canAddToCart) return
    const result = addItem(buildCartPayload(), 1)

    if (result.ok) {
      setJustAdded(true)
      setFeedback('')
      setTimeout(() => setJustAdded(false), 1600)
    } else if (result.reason === 'max_stock') {
      setFeedback(t.shop.maxStockReached)
      setTimeout(() => setFeedback(''), 2200)
    }
  }

  const handleBuyNow = () => {
    if (!canAddToCart) return
    const result = setBuyNowItem(buildCartPayload(), 1)
    if (result.ok) {
      navigate('/checkout?mode=buynow')
    }
  }

  return (
    <article className="card-surface flex h-full flex-col overflow-hidden transition-shadow duration-150 hover:shadow-card">
      <Link
        to={`/product/${product.slug}`}
        className="relative block aspect-square w-full overflow-hidden bg-sandal-light/30"
      >
        <AssetImage
          src={getProductImageUrl(product.primaryImage)}
          alt={productName}
          className="h-full w-full object-cover transition-transform duration-200 hover:scale-[1.02]"
        />
        {!product.hasAvailableVariant && (
          <span className="absolute left-2.5 top-2.5 rounded-md bg-charcoal/85 px-2 py-0.5 text-[11px] font-semibold text-white">
            {t.shop.outOfStock}
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        {categoryName && (
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-brown">
            {categoryName}
          </span>
        )}

        <Link
          to={`/product/${product.slug}`}
          className="mt-1 line-clamp-2 text-sm font-bold text-charcoal hover:text-orange sm:text-base"
        >
          {productName}
        </Link>

        {/* Price */}
        <div className="mt-2">
          {hasPrice ? (
            <div className="flex items-baseline gap-1.5">
              {activeVariants.length > 1 && !selectedVariantId && (
                <span className="text-xs text-muted-brown">{t.shop.startingAt}</span>
              )}
              <span className="text-base font-extrabold text-charcoal sm:text-lg">
                {formatCurrency(selectedVariant.price)}
              </span>
            </div>
          ) : (
            <span className="text-xs font-medium text-muted-brown">
              {t.shop.priceUnavailable}
            </span>
          )}
        </div>

        {/* Variant Selector Pills */}
        {activeVariants.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {activeVariants.map((variant) => {
              const label = localize(variant.variant_name_en, variant.variant_name_ta)
              const isSelected = selectedVariant?.id === variant.id
              const variantOutOfStock = (variant.stock ?? 0) <= 0
              return (
                <button
                  key={variant.id}
                  type="button"
                  onClick={() => setSelectedVariantId(variant.id)}
                  className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                    isSelected
                      ? 'border-charcoal bg-charcoal text-white'
                      : 'border-sandal-dark bg-cream/60 text-charcoal hover:border-charcoal/50'
                  } ${variantOutOfStock ? 'opacity-50' : ''}`}
                >
                  {label}
                </button>
              )
            })}
          </div>
        )}

        {feedback && (
          <p className="mt-2 text-xs font-medium text-orange">{feedback}</p>
        )}

        <div className="mt-auto pt-3.5 flex flex-col gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleAddToCart}
              disabled={!canAddToCart}
              className="btn-secondary flex-1 px-2.5 py-2 text-xs"
            >
              {justAdded ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>{t.shop.addedToCart}</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>
                    {!inStock
                      ? t.shop.outOfStock
                      : !hasPrice
                      ? t.shop.unavailable
                      : t.shop.addToCart}
                  </span>
                </>
              )}
            </button>

            {canAddToCart && (
              <button
                type="button"
                onClick={handleBuyNow}
                className="btn-primary flex-1 px-2.5 py-2 text-xs"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Buy Now</span>
              </button>
            )}
          </div>

          <Link
            to={`/product/${product.slug}`}
            className="text-center text-xs font-medium text-muted-brown hover:text-charcoal hover:underline"
          >
            {t.shop.viewProduct}
          </Link>
        </div>
      </div>
    </article>
  )
}
