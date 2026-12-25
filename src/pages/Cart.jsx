import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  ArrowRight,
  Truck,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react'
import { AssetImage } from '../components/common/AssetImage'
import { EmptyState } from '../components/common/EmptyState'
import { getProductImageUrl } from '../lib/supabase'
import { deliveryService } from '../services/deliveryService'
import { useCartStore } from '../store/cartStore'
import { useDeliveryZones } from '../hooks/useDeliveryZones'
import { useTranslation } from '../hooks/useTranslation'
import { formatCurrency } from '../utils/format'

export default function Cart() {
  const { t, localize } = useTranslation()
  const items = useCartStore((state) => state.items)
  const updateQuantity = useCartStore((state) => state.updateQuantity)
  const removeItem = useCartStore((state) => state.removeItem)
  const clearCart = useCartStore((state) => state.clearCart)

  const subtotal = items.reduce(
    (sum, item) => sum + (Number(item.price) || 0) * (item.quantity || 0),
    0
  )

  const [deliveryDistrict, setDeliveryDistrict] = useState('')
  const [deliveryPin, setDeliveryPin] = useState('')
  const [customPinMode, setCustomPinMode] = useState(false)
  const [checkingDelivery, setCheckingDelivery] = useState(false)
  const [deliveryCheck, setDeliveryCheck] = useState(null)
  const [deliveryError, setDeliveryError] = useState('')
  const { districts, getDistrictInfo } = useDeliveryZones()
  const { pincodes: districtPincodes, allowsAnyPincode } = getDistrictInfo(deliveryDistrict)

  const handleCheckDelivery = async (e) => {
    e.preventDefault()
    if (!deliveryDistrict.trim() || !deliveryPin.trim()) return
    try {
      setCheckingDelivery(true)
      setDeliveryError('')
      const res = await deliveryService.verifyDelivery({
        district: deliveryDistrict.trim(),
        pincode: deliveryPin.trim(),
        state: 'Tamil Nadu',
        subtotal,
      })
      setDeliveryCheck(res)
    } catch (err) {
      setDeliveryError(err.message || 'Unable to check delivery availability.')
    } finally {
      setCheckingDelivery(false)
    }
  }

  if (items.length === 0) {
    return (
      <div className="container-app py-12">
        <EmptyState
          icon={ShoppingBag}
          title={t.cart.emptyTitle}
          description={t.cart.emptyDesc}
          action={
            <Link to="/shop" className="btn-primary">
              {t.cart.continueShopping}
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="container-app py-8 sm:py-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">
          {t.cart.title}
        </h1>
        <button
          type="button"
          onClick={clearCart}
          className="text-sm font-medium text-muted-brown hover:text-red-600"
        >
          {t.cart.clearCart}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Cart Items */}
        <div className="space-y-3.5 lg:col-span-8">
          {items.map((item) => {
            const name = localize(item.name_en, item.name_ta)
            const maxStock = typeof item.stock === 'number' ? item.stock : item.quantity
            const atMax = item.quantity >= maxStock

            return (
              <div
                key={item.variantId}
                className="card-surface flex flex-col gap-4 p-4 sm:flex-row sm:items-center"
              >
                <Link
                  to={`/product/${item.productSlug}`}
                  className="h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-sandal-light/40"
                >
                  <AssetImage
                    src={getProductImageUrl(item.imagePath)}
                    alt={name}
                    className="h-full w-full object-cover"
                  />
                </Link>

                <div className="min-w-0 flex-1">
                  <Link
                    to={`/product/${item.productSlug}`}
                    className="text-base font-bold text-charcoal hover:text-orange"
                  >
                    {name}
                  </Link>
                  <p className="mt-0.5 text-sm text-muted-brown">
                    {t.cart.variant}: {localize(item.variantName, item.variantName_ta) || item.size}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-charcoal">
                    {formatCurrency(item.price)}
                  </p>
                  {atMax && (
                    <p className="mt-1 text-xs text-orange">
                      {t.cart.stockLimitNote} ({maxStock})
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                  <div className="inline-flex items-center rounded-lg border border-sandal-dark bg-white">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                      className="p-2 text-charcoal hover:bg-cream"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[36px] text-center text-sm font-bold text-charcoal">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                      disabled={atMax}
                      className="p-2 text-charcoal hover:bg-cream disabled:opacity-40"
                      aria-label="Increase quantity"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-base font-extrabold text-charcoal">
                      {formatCurrency((Number(item.price) || 0) * item.quantity)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(item.variantId)}
                      className="rounded-lg p-1.5 text-muted-brown hover:bg-red-50 hover:text-red-600"
                      aria-label={t.cart.remove}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Summary */}
        <div className="lg:col-span-4">
          <div className="card-surface sticky top-24 p-5 sm:p-6">
            <h2 className="text-lg font-bold text-charcoal">
              {t.checkout.orderSummary}
            </h2>
            <div className="mt-4 flex items-center justify-between border-t border-sandal pt-4">
              <span className="text-sm font-medium text-muted-brown">
                {t.cart.subtotal}
              </span>
              <span className="text-xl font-extrabold text-charcoal">
                {formatCurrency(subtotal)}
              </span>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-muted-brown">
              {t.cart.subtotalNote}
            </p>

            {/* Early Delivery & COD Checker */}
            <div className="mt-4 border-t border-sandal pt-4">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-charcoal">
                <Truck className="h-3.5 w-3.5 text-orange" />
                <span>Check Delivery &amp; COD</span>
              </div>
              <form onSubmit={handleCheckDelivery} className="mt-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  {districts.length > 0 ? (
                    <select
                      required
                      value={deliveryDistrict}
                      onChange={(e) => {
                        const nextDistrict = e.target.value
                        const info = getDistrictInfo(nextDistrict)
                        const autoPin =
                          info.pincodes.length === 1 && !info.allowsAnyPincode
                            ? info.pincodes[0]
                            : ''
                        setDeliveryDistrict(nextDistrict)
                        setDeliveryPin(autoPin)
                        setCustomPinMode(false)
                        setDeliveryCheck(null)
                      }}
                      className="input-field py-1.5 text-xs"
                    >
                      <option value="">Select District</option>
                      {districts.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      placeholder="District (e.g. Kanchipuram)"
                      value={deliveryDistrict}
                      onChange={(e) => {
                        setDeliveryDistrict(e.target.value)
                        setDeliveryCheck(null)
                      }}
                      className="input-field py-1.5 text-xs"
                    />
                  )}

                  {districtPincodes.length > 0 && !customPinMode ? (
                    <select
                      required
                      value={deliveryPin}
                      onChange={(e) => {
                        const val = e.target.value
                        if (val === '__custom__') {
                          setCustomPinMode(true)
                          setDeliveryPin('')
                        } else {
                          setDeliveryPin(val)
                        }
                        setDeliveryCheck(null)
                      }}
                      className="input-field py-1.5 text-xs"
                    >
                      <option value="">Select PIN</option>
                      {districtPincodes.map((pin) => (
                        <option key={pin} value={pin}>
                          {pin}
                        </option>
                      ))}
                      {allowsAnyPincode && (
                        <option value="__custom__">Other PIN...</option>
                      )}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      pattern="[0-9]{6}"
                      placeholder="6-digit PIN"
                      value={deliveryPin}
                      onChange={(e) => {
                        setDeliveryPin(e.target.value)
                        setDeliveryCheck(null)
                      }}
                      className="input-field py-1.5 text-xs"
                    />
                  )}
                </div>
                <button
                  type="submit"
                  disabled={checkingDelivery}
                  className="btn-secondary w-full py-1.5 text-xs"
                >
                  {checkingDelivery ? 'Checking...' : 'Check Availability'}
                </button>
              </form>

              {deliveryError && (
                <p className="mt-2 text-xs text-red-600">{deliveryError}</p>
              )}

              {deliveryCheck && (
                <div
                  className={`mt-2.5 rounded-lg p-2.5 text-xs ${
                    deliveryCheck.serviceable
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {deliveryCheck.serviceable ? (
                    <div className="space-y-1">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Delivery: {formatCurrency(deliveryCheck.deliveryCharge)} · Est.
                          Total: {formatCurrency(deliveryCheck.totalAmount)}
                        </span>
                      </p>
                      <p>
                        UPI: <strong>{deliveryCheck.upiAvailable ? 'Yes' : 'No'}</strong> ·
                        COD: <strong>{deliveryCheck.codAvailable ? 'Yes' : 'No'}</strong>
                      </p>
                      {deliveryCheck.meetsMinOrder === false && (
                        <p className="text-orange">
                          Min order: {formatCurrency(deliveryCheck.minOrderAmount)}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{deliveryCheck.reason || 'Not serviceable'}</span>
                    </p>
                  )}
                </div>
              )}
            </div>

            <Link
              to="/checkout"
              className="btn-primary mt-5 w-full py-3 text-base"
            >
              <span>{t.cart.proceedToCheckout}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>

            <Link
              to="/shop"
              className="btn-secondary mt-2.5 w-full py-2.5 text-sm"
            >
              {t.cart.continueShopping}
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
