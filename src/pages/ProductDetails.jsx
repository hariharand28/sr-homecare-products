import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Minus, Plus, ShoppingBag, Check, Package, Zap } from 'lucide-react'
import { AssetImage } from '../components/common/AssetImage'
import { LoadingSpinner } from '../components/common/LoadingSpinner'
import { EmptyState } from '../components/common/EmptyState'
import { ProductCard } from '../components/products/ProductCard'
import { getProductImageUrl } from '../lib/supabase'
import { productService } from '../services/productService'
import { useCartStore } from '../store/cartStore'
import { useTranslation } from '../hooks/useTranslation'
import { formatCurrency } from '../utils/format'

export default function ProductDetails() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const { t, localize } = useTranslation()
  const addItem = useCartStore((state) => state.addItem)
  const setBuyNowItem = useCartStore((state) => state.setBuyNowItem)

  const [product, setProduct] = useState(null)
  const [related, setRelated] = useState([])
  const [selectedVariantId, setSelectedVariantId] = useState(null)
  const [activeImagePath, setActiveImagePath] = useState(null)
  const [quantity, setQuantity] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [justAdded, setJustAdded] = useState(false)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        setLoading(true)
        setError('')
        const prod = await productService.getProductBySlug(slug)
        if (!active) return
        setProduct(prod)

        if (prod) {
          const firstValid =
            prod.variants.find((v) => (v.stock ?? 0) > 0 && v.price !== null) ||
            prod.variants[0] ||
            null
          setSelectedVariantId(firstValid?.id || null)
          setActiveImagePath(prod.primaryImage || null)
          setQuantity(1)

          if (prod.category_id) {
            const rel = await productService.getRelatedProducts(
              prod.category_id,
              prod.id,
              4
            )
            if (active) setRelated(rel)
          }
        }
      } catch (err) {
        if (active) setError(err.message || t.shop.errorLoading)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [slug, t.shop.errorLoading])

  if (loading) return <LoadingSpinner fullPage label={t.shop.loading} />

  if (error || !product) {
    return (
      <div className="container-app py-12">
        <EmptyState
          icon={Package}
          title={t.product.notFoundTitle}
          description={error || t.product.notFoundDesc}
          action={
            <Link to="/shop" className="btn-primary">
              {t.product.backToShop}
            </Link>
          }
        />
      </div>
    )
  }

  const productName = localize(product.name_en, product.name_ta)
  const productDesc = localize(product.description_en, product.description_ta)
  const categoryName = product.category
    ? localize(product.category.name_en, product.category.name_ta)
    : ''

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) ||
    product.variants[0] ||
    null

  const hasPrice =
    selectedVariant &&
    selectedVariant.price !== null &&
    selectedVariant.price !== undefined &&
    !Number.isNaN(Number(selectedVariant.price))

  const maxStock = selectedVariant ? Number(selectedVariant.stock ?? 0) : 0
  const inStock = maxStock > 0
  const canAdd = Boolean(selectedVariant && hasPrice && inStock)

  const handleVariantChange = (variant) => {
    setSelectedVariantId(variant.id)
    setQuantity(1)
    setFeedback('')
  }

  const buildCartPayload = () => ({
    productId: product.id,
    productSlug: product.slug,
    variantId: selectedVariant.id,
    name_en: product.name_en,
    name_ta: product.name_ta,
    variantName: selectedVariant.variant_name_en || '',
    variantName_ta: selectedVariant.variant_name_ta || '',
    price: Number(selectedVariant.price),
    stock: maxStock,
    imagePath: product.primaryImage,
    categoryName_en: product.category?.name_en || '',
    categoryName_ta: product.category?.name_ta || '',
  })

  const handleAddToCart = () => {
    if (!canAdd) return
    const result = addItem(buildCartPayload(), quantity)

    if (result.ok) {
      setJustAdded(true)
      setFeedback('')
      setTimeout(() => setJustAdded(false), 1800)
    } else if (result.reason === 'max_stock') {
      setFeedback(t.shop.maxStockReached)
    }
  }

  const handleBuyNow = () => {
    if (!canAdd) return
    const result = setBuyNowItem(buildCartPayload(), quantity)
    if (result.ok) {
      navigate('/checkout?mode=buynow')
    }
  }

  return (
    <div className="container-app py-8 sm:py-12">
      <Link
        to="/shop"
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted-brown hover:text-charcoal"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>{t.product.backToShop}</span>
      </Link>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Image Gallery */}
        <div className="space-y-3 lg:col-span-6">
          <div className="card-surface aspect-square overflow-hidden bg-sandal-light/30">
            <AssetImage
              src={getProductImageUrl(activeImagePath || product.primaryImage)}
              alt={productName}
              loading="eager"
              className="h-full w-full object-cover"
            />
          </div>

          {product.images.length > 1 && (
            <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-5">
              {product.images.map((img) => {
                const isSelected =
                  (activeImagePath || product.primaryImage) === img.image_path
                return (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setActiveImagePath(img.image_path)}
                    className={`aspect-square overflow-hidden rounded-lg border-2 bg-white transition-colors ${
                      isSelected ? 'border-orange' : 'border-sandal'
                    }`}
                  >
                    <AssetImage
                      src={getProductImageUrl(img.image_path)}
                      alt={productName}
                      className="h-full w-full object-cover"
                    />
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Product Info */}
        <div className="lg:col-span-6">
          {categoryName && (
            <Link
              to={`/category/${product.category?.slug}`}
              className="text-xs font-bold uppercase tracking-wider text-orange hover:underline"
            >
              {categoryName}
            </Link>
          )}

          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-charcoal sm:text-3xl">
            {productName}
          </h1>

          {/* Price */}
          <div className="mt-4">
            {hasPrice ? (
              <p className="text-2xl font-extrabold text-charcoal sm:text-3xl">
                {formatCurrency(selectedVariant.price)}
              </p>
            ) : (
              <p className="text-sm font-medium text-muted-brown">
                {t.shop.priceUnavailable}
              </p>
            )}
          </div>

          {/* Variants */}
          <div className="mt-6">
            <label className="block text-sm font-semibold text-charcoal">
              {t.product.variants}
            </label>
            {product.variants.length === 0 ? (
              <p className="mt-2 text-sm text-muted-brown">{t.shop.unavailable}</p>
            ) : (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {product.variants.map((variant) => {
                  const isSelected = selectedVariant?.id === variant.id
                  const label = localize(variant.variant_name_en, variant.variant_name_ta)
                  const out = (variant.stock ?? 0) <= 0
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => handleVariantChange(variant)}
                      className={`rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors ${
                        isSelected
                          ? 'border-charcoal bg-charcoal text-white'
                          : 'border-sandal-dark bg-white text-charcoal hover:border-charcoal/50'
                      } ${out ? 'opacity-50' : ''}`}
                    >
                      <span>{label}</span>
                      {variant.price !== null && variant.price !== undefined && (
                        <span className="ml-1.5 opacity-80">
                          ({formatCurrency(variant.price)})
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Stock Status */}
          {selectedVariant && (
            <p className="mt-3 text-sm font-medium">
              {inStock ? (
                <span className="text-emerald-700">
                  {t.shop.inStock} ({maxStock} {t.product.stockAvailable})
                </span>
              ) : (
                <span className="text-red-600">{t.shop.outOfStock}</span>
              )}
            </p>
          )}

          {/* Quantity + Add to Cart */}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="inline-flex w-fit items-center rounded-lg border border-sandal-dark bg-white">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={!canAdd || quantity <= 1}
                className="p-2.5 text-charcoal hover:bg-cream disabled:opacity-40"
                aria-label="Decrease quantity"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-[44px] text-center text-sm font-bold text-charcoal">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
                disabled={!canAdd || quantity >= maxStock}
                className="p-2.5 text-charcoal hover:bg-cream disabled:opacity-40"
                aria-label="Increase quantity"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddToCart}
              disabled={!canAdd}
              className="btn-secondary flex-1 py-3 text-base"
            >
              {justAdded ? (
                <>
                  <Check className="h-5 w-5" />
                  <span>{t.shop.addedToCart}</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="h-5 w-5" />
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

            <button
              type="button"
              onClick={handleBuyNow}
              disabled={!canAdd}
              className="btn-primary flex-1 py-3 text-base"
            >
              <Zap className="h-5 w-5" />
              <span>Buy Now</span>
            </button>
          </div>

          {feedback && (
            <p className="mt-2 text-sm font-medium text-orange">{feedback}</p>
          )}

          {/* Description */}
          <div className="mt-8 border-t border-sandal pt-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-charcoal">
              {t.product.description}
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-brown sm:text-base">
              {productDesc || t.product.noDescription}
            </p>
          </div>
        </div>
      </div>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="mt-14 border-t border-sandal pt-10">
          <h2 className="mb-6 text-xl font-bold text-charcoal sm:text-2xl">
            {t.product.relatedProducts}
          </h2>
          <div className="grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
