import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  ShoppingBag,
  RefreshCw,
  Loader2,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useDeliveryZones } from '../hooks/useDeliveryZones'
import { useCartStore } from '../store/cartStore'
import { useTranslation } from '../hooks/useTranslation'
import { authService } from '../services/authService'
import { deliveryService } from '../services/deliveryService'
import { orderService } from '../services/orderService'
import { loadRazorpayCheckout } from '../utils/razorpay'
import { EmptyState } from '../components/common/EmptyState'
import { formatCurrency } from '../utils/format'

export default function Checkout() {
  const { user, profile, isAuthenticated, isAdmin, loading: authLoading } = useAuth()
  const { t, localize } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const cartItems = useCartStore((state) => state.items)
  const buyNowItem = useCartStore((state) => state.buyNowItem)
  const clearCart = useCartStore((state) => state.clearCart)
  const clearBuyNowItem = useCartStore((state) => state.clearBuyNowItem)

  const isBuyNow = searchParams.get('mode') === 'buynow' && Boolean(buyNowItem)
  const items = isBuyNow ? [buyNowItem] : cartItems

  const subtotal = items.reduce(
    (sum, i) => sum + (Number(i.price) || 0) * (i.quantity || 0),
    0
  )

  const [savedAddresses, setSavedAddresses] = useState([])
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    address_line_1: '',
    address_line_2: '',
    area: '',
    city: '',
    district: '',
    pincode: '',
    state: 'Tamil Nadu',
  })

  const [deliveryResult, setDeliveryResult] = useState(null)
  const [checkingDelivery, setCheckingDelivery] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState('upi')
  const { districts, getDistrictInfo } = useDeliveryZones()
  const { pincodes: districtPincodes, allowsAnyPincode } = getDistrictInfo(form.district)
  const [customPinMode, setCustomPinMode] = useState(false)

  // Checkout payment lifecycle state: idle | creating | modal_open | verifying | success | failed | cancelled
  const [paymentState, setPaymentState] = useState('idle')
  const [paymentMessage, setPaymentMessage] = useState('')
  const [completedOrderNumber, setCompletedOrderNumber] = useState('')

  useEffect(() => {
    if (!user) return
    setForm((prev) => ({
      ...prev,
      full_name:
        prev.full_name || profile?.full_name || user.user_metadata?.full_name || '',
      phone: prev.phone || profile?.phone || '',
    }))
    authService
      .getAddresses(user.id)
      .then((list) => {
        setSavedAddresses(list)
        const def = list.find((a) => a.is_default) || list[0]
        if (def) {
          setForm({
            full_name: def.full_name || '',
            phone: def.phone || def.mobile || '',
            address_line_1: def.address_line_1 || def.address_line1 || '',
            address_line_2: def.address_line_2 || def.address_line2 || '',
            area: def.area || '',
            city: def.city || '',
            district: def.district || '',
            pincode: def.pincode || '',
            state: 'Tamil Nadu',
          })
        }
      })
      .catch(() => { })
  }, [user, profile])

  if (paymentState === 'success' && completedOrderNumber) {
    return (
      <div className="container-app py-12">
        <div className="card-surface mx-auto max-w-lg p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-extrabold text-charcoal">
            Order Confirmed
          </h1>
          <p className="mt-2 text-sm text-muted-brown">
            {paymentMessage || 'Your order has been placed successfully.'}
          </p>
          <p className="mt-3 text-sm font-bold text-charcoal">
            Order #{completedOrderNumber}
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link
              to={`/orders/${completedOrderNumber}`}
              className="btn-primary"
            >
              {t.account.viewDetails}
            </Link>
            <Link to="/shop" className="btn-secondary">
              {t.cart.continueShopping}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (!authLoading && isAuthenticated && !isAdmin && profile && !String(profile.phone || '').trim()) {
    return <Navigate to="/account" state={{ requirePhone: true, from: '/checkout' }} replace />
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

  if (!isAuthenticated) {
    return (
      <div className="container-app py-12">
        <EmptyState
          icon={Lock}
          title={t.checkout.loginRequiredTitle}
          description={t.checkout.loginRequiredDesc}
          action={
            <Link to="/login" state={{ from: '/checkout' }} className="btn-primary">
              {t.nav.login}
            </Link>
          }
        />
      </div>
    )
  }

  const handleSelectSavedAddress = (addr) => {
    setForm({
      full_name: addr.full_name || '',
      phone: addr.phone || addr.mobile || '',
      address_line_1: addr.address_line_1 || addr.address_line1 || '',
      address_line_2: addr.address_line_2 || addr.address_line2 || '',
      area: addr.area || '',
      city: addr.city || '',
      district: addr.district || '',
      pincode: addr.pincode || '',
      state: 'Tamil Nadu',
    })
    setDeliveryResult(null)
    setPaymentState('idle')
    setPaymentMessage('')
  }

  useEffect(() => {
    const cleanDistrict = form.district.trim()
    const cleanPin = form.pincode.trim()
    if (!cleanDistrict || !/^[0-9]{6}$/.test(cleanPin)) {
      setDeliveryResult(null)
      setCheckingDelivery(false)
      return
    }

    let active = true
    setCheckingDelivery(true)
    deliveryService
      .verifyDelivery({
        district: cleanDistrict,
        pincode: cleanPin,
        state: 'Tamil Nadu',
        subtotal,
      })
      .then((res) => {
        if (!active) return
        setDeliveryResult(res)
        if (res.serviceable && !res.codAvailable) {
          setPaymentMethod('upi')
        }
      })
      .catch((err) => {
        if (!active) return
        setDeliveryResult({
          serviceable: false,
          reason: err.message || 'Unable to verify delivery zone.',
        })
      })
      .finally(() => {
        if (active) setCheckingDelivery(false)
      })

    return () => {
      active = false
    }
  }, [form.district, form.pincode, subtotal])

  const handlePlaceOrder = async (e) => {
    e.preventDefault()
    if (!deliveryResult?.serviceable || checkingDelivery) return
    try {
      setPaymentState('creating')
      setPaymentMessage('')

      const orderResponse = await orderService.createRazorpayOrder({
        address: form,
        paymentMethod,
        items: items.map((i) => ({
          variantId: i.variantId,
          quantity: i.quantity,
        })),
      })

      if (orderResponse.mode === 'cod') {
        if (isBuyNow) {
          clearBuyNowItem()
        } else {
          clearCart()
        }
        setCompletedOrderNumber(orderResponse.orderNumber)
        setPaymentState('success')
        setPaymentMessage(
          'Cash on Delivery order confirmed. Payment will be collected upon delivery.'
        )
        return
      }

      // Razorpay Standard Checkout
      const Razorpay = await loadRazorpayCheckout()
      setPaymentState('modal_open')

      const options = {
        key: orderResponse.razorpayKeyId,
        amount: orderResponse.amount,
        currency: orderResponse.currency || 'INR',
        name: 'SR HOMECARE PRODUCTS',
        description: `Order ${orderResponse.orderNumber}`,
        order_id: orderResponse.razorpayOrderId,
        prefill: {
          name: form.full_name,
          email: user?.email || '',
          contact: form.phone,
        },
        theme: {
          color: '#F47B35',
        },
        modal: {
          ondismiss: () => {
            setPaymentState((prev) =>
              prev === 'verifying' || prev === 'success' ? prev : 'cancelled'
            )
            setPaymentMessage(
              'Payment window was closed before completing payment. You can retry whenever ready.'
            )
          },
        },
        handler: async (rzpResponse) => {
          try {
            setPaymentState('verifying')
            setPaymentMessage('Verifying payment signature with server...')
            const verified = await orderService.verifyRazorpayPayment({
              orderId: orderResponse.orderId,
              razorpay_order_id: rzpResponse.razorpay_order_id,
              razorpay_payment_id: rzpResponse.razorpay_payment_id,
              razorpay_signature: rzpResponse.razorpay_signature,
            })
            if (isBuyNow) {
              clearBuyNowItem()
            } else {
              clearCart()
            }
            setCompletedOrderNumber(
              verified.orderNumber || orderResponse.orderNumber
            )
            setPaymentState('success')
            setPaymentMessage('Payment verified and order confirmed.')
          } catch (verifyErr) {
            setPaymentState('failed')
            setPaymentMessage(
              verifyErr.message || 'Payment verification failed. Please contact support or retry.'
            )
          }
        },
      }

      const rzp = new Razorpay(options)
      rzp.on('payment.failed', (resp) => {
        setPaymentState('failed')
        setPaymentMessage(
          resp?.error?.description || 'Payment failed. Please retry.'
        )
      })
      rzp.open()
    } catch (err) {
      setPaymentState('failed')
      setPaymentMessage(err.message || 'Unable to initiate order.')
    }
  }

  const isBusy =
    paymentState === 'creating' ||
    paymentState === 'modal_open' ||
    paymentState === 'verifying'

  const canPlaceOrder =
    !checkingDelivery &&
    deliveryResult?.serviceable &&
    deliveryResult?.meetsMinOrder !== false &&
    ((paymentMethod === 'upi' && deliveryResult.upiAvailable) ||
      (paymentMethod === 'cod' && deliveryResult.codAvailable))

  return (
    <div className="container-app py-8 sm:py-12">
      <h1 className="mb-6 text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">
        {t.checkout.title}
      </h1>

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Address & Delivery */}
        <div className="space-y-6 lg:col-span-7">
          {savedAddresses.length > 0 && (
            <div className="card-surface p-5">
              <h2 className="text-sm font-bold uppercase tracking-wider text-charcoal">
                {t.checkout.savedAddresses}
              </h2>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => handleSelectSavedAddress(addr)}
                    className="rounded-lg border border-sandal-dark bg-cream/60 p-3 text-left text-xs transition-colors hover:border-orange"
                  >
                    <p className="font-bold text-charcoal">{addr.full_name}</p>
                    <p className="text-muted-brown">
                      {addr.area}, {addr.district} - {addr.pincode}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="card-surface p-6">
            <h2 className="text-lg font-bold text-charcoal">
              {t.checkout.shippingAddress}
            </h2>
            <p className="mt-1 text-xs text-muted-brown">
              {t.checkout.tamilNaduOnly}
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-charcoal">
                  {t.checkout.fullName}
                </label>
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-charcoal">
                  {t.checkout.mobile}
                </label>
                <input
                  type="tel"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-sm font-medium text-charcoal">
                  {t.checkout.addressLine1}
                </label>
                <input
                  type="text"
                  required
                  value={form.address_line_1}
                  onChange={(e) =>
                    setForm({ ...form, address_line_1: e.target.value })
                  }
                  className="input-field"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-sm font-medium text-charcoal">
                  {t.checkout.addressLine2}
                </label>
                <input
                  type="text"
                  value={form.address_line_2}
                  onChange={(e) =>
                    setForm({ ...form, address_line_2: e.target.value })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-charcoal">
                  {t.checkout.area}
                </label>
                <input
                  type="text"
                  required
                  value={form.area}
                  onChange={(e) => setForm({ ...form, area: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-charcoal">
                  {t.checkout.city}
                </label>
                <input
                  type="text"
                  required
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-charcoal">
                  {t.checkout.district}
                </label>
                {districts.length > 0 ? (
                  <select
                    required
                    value={form.district}
                    onChange={(e) => {
                      const nextDistrict = e.target.value
                      const info = getDistrictInfo(nextDistrict)
                      const autoPin =
                        info.pincodes.length === 1 && !info.allowsAnyPincode
                          ? info.pincodes[0]
                          : ''
                      setForm({ ...form, district: nextDistrict, pincode: autoPin })
                      setCustomPinMode(false)
                      setDeliveryResult(null)
                    }}
                    className="input-field"
                  >
                    <option value="">Select District</option>
                    {form.district &&
                      !districts.some(
                        (d) => d.toLowerCase() === form.district.trim().toLowerCase()
                      ) && <option value={form.district}>{form.district}</option>}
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
                    value={form.district}
                    onChange={(e) => {
                      setForm({ ...form, district: e.target.value })
                      setDeliveryResult(null)
                    }}
                    placeholder="e.g. Kanchipuram"
                    className="input-field"
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-charcoal">
                  {t.checkout.pincode}
                </label>
                {districtPincodes.length > 0 && !customPinMode ? (
                  <select
                    required
                    value={form.pincode}
                    onChange={(e) => {
                      const val = e.target.value
                      if (val === '__custom__') {
                        setCustomPinMode(true)
                        setForm({ ...form, pincode: '' })
                      } else {
                        setForm({ ...form, pincode: val })
                      }
                      setDeliveryResult(null)
                    }}
                    className="input-field"
                  >
                    <option value="">Select PIN Code</option>
                    {form.pincode &&
                      !districtPincodes.includes(form.pincode) && (
                        <option value={form.pincode}>{form.pincode}</option>
                      )}
                    {districtPincodes.map((pin) => (
                      <option key={pin} value={pin}>
                        {pin}
                      </option>
                    ))}
                    {allowsAnyPincode && (
                      <option value="__custom__">Other PIN in {form.district}...</option>
                    )}
                  </select>
                ) : (
                  <div className="space-y-1">
                    <input
                      type="text"
                      required
                      pattern="[0-9]{6}"
                      value={form.pincode}
                      onChange={(e) => {
                        setForm({ ...form, pincode: e.target.value })
                        setDeliveryResult(null)
                      }}
                      placeholder={
                        form.district && allowsAnyPincode
                          ? `6-digit PIN in ${form.district}`
                          : '6-digit PIN'
                      }
                      className="input-field"
                    />
                    {customPinMode && districtPincodes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomPinMode(false)
                          setForm({ ...form, pincode: '' })
                        }}
                        className="text-xs font-medium text-orange hover:underline"
                      >
                        Choose from listed PIN codes
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-charcoal">
                  {t.checkout.state}
                </label>
                <input
                  type="text"
                  value="Tamil Nadu"
                  disabled
                  className="input-field"
                />
              </div>
            </div>

            {checkingDelivery && (
              <div className="mt-4 flex items-center gap-2 rounded-lg bg-sandal-light/60 p-3 text-xs font-medium text-charcoal">
                <Loader2 className="h-4 w-4 animate-spin text-orange" />
                <span>{t.checkout.checkingDelivery}</span>
              </div>
            )}
          </div>

          {/* Delivery Status & Payment Method */}
          <div className="card-surface p-6">
            <h2 className="text-lg font-bold text-charcoal">
              {t.checkout.paymentMethod}
            </h2>

            {!form.district || !/^[0-9]{6}$/.test(form.pincode.trim()) ? (
              <p className="mt-2 text-xs text-muted-brown">
                Select your district and 6-digit PIN code above to calculate delivery and view payment options.
              </p>
            ) : checkingDelivery && !deliveryResult ? (
              <div className="mt-3 flex items-center gap-2 text-xs text-muted-brown">
                <Loader2 className="h-4 w-4 animate-spin text-orange" />
                <span>{t.checkout.checkingDelivery}</span>
              </div>
            ) : deliveryResult ? (
              deliveryResult.serviceable ? (
                <div className="mt-3 space-y-4">
                  <div className="flex items-start gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      {t.checkout.serviceable} · Delivery:{' '}
                      <strong>{formatCurrency(deliveryResult.deliveryCharge)}</strong>
                    </span>
                  </div>

                  {deliveryResult.meetsMinOrder === false && (
                    <div className="flex items-start gap-2 rounded-lg bg-orange-light/60 p-3 text-sm text-charcoal">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange" />
                      <span>
                        {t.checkout.minOrderNotMet} (
                        {formatCurrency(deliveryResult.minOrderAmount)})
                      </span>
                    </div>
                  )}

                  <div className="space-y-2">
                    {deliveryResult.upiAvailable && (
                      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-sandal-dark p-3">
                        <input
                          type="radio"
                          name="payment_method"
                          checked={paymentMethod === 'upi'}
                          onChange={() => setPaymentMethod('upi')}
                          className="text-orange focus:ring-orange"
                        />
                        <span className="text-sm font-semibold text-charcoal">
                          {t.checkout.upi} (GPAY / cards)
                        </span>
                      </label>
                    )}

                    {deliveryResult.codAvailable ? (
                      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-sandal-dark p-3">
                        <input
                          type="radio"
                          name="payment_method"
                          checked={paymentMethod === 'cod'}
                          onChange={() => setPaymentMethod('cod')}
                          className="text-orange focus:ring-orange"
                        />
                        <span className="text-sm font-semibold text-charcoal">
                          {t.checkout.cod}
                        </span>
                      </label>
                    ) : (
                      <p className="text-xs text-muted-brown">
                        {t.checkout.codUnavailable}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{deliveryResult.reason || t.checkout.notServiceable}</span>
                </div>
              )
            ) : null}
          </div>
        </div>

        {/* Right: Order Summary */}
        <div className="lg:col-span-5">
          <div className="card-surface sticky top-24 p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-charcoal">
                {t.checkout.orderSummary}
              </h2>
              {isBuyNow && (
                <span className="rounded-full bg-orange-light px-2.5 py-0.5 text-xs font-semibold text-orange">
                  Express Buy Now
                </span>
              )}
            </div>

            <div className="mt-4 divide-y divide-sandal">
              {items.map((item) => (
                <div
                  key={item.variantId}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-charcoal">
                      {localize(item.name_en, item.name_ta)}
                    </p>
                    <p className="text-xs text-muted-brown">
                      {localize(item.variantName, item.variantName_ta) || item.size} ×{' '}
                      {item.quantity}
                    </p>
                  </div>
                  <span className="font-semibold text-charcoal">
                    {formatCurrency(item.price * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-2 border-t border-sandal pt-4 text-sm">
              <div className="flex justify-between text-muted-brown">
                <span>{t.cart.subtotal}</span>
                <span>{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted-brown">
                <span>{t.checkout.deliveryCharge}</span>
                <span>
                  {deliveryResult?.serviceable
                    ? formatCurrency(deliveryResult.deliveryCharge)
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between border-t border-sandal pt-2 text-base font-extrabold text-charcoal">
                <span>{t.checkout.totalPayable}</span>
                <span>
                  {deliveryResult?.serviceable
                    ? formatCurrency(deliveryResult.totalAmount)
                    : formatCurrency(subtotal)}
                </span>
              </div>
            </div>

            {/* Payment Status Feedback */}
            {paymentState === 'verifying' && (
              <div className="mt-4 flex items-center gap-2 rounded-lg bg-sandal-light/70 p-3 text-xs font-medium text-charcoal">
                <Loader2 className="h-4 w-4 animate-spin text-orange" />
                <span>{paymentMessage}</span>
              </div>
            )}

            {(paymentState === 'failed' || paymentState === 'cancelled') && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
                <p className="font-bold">
                  {paymentState === 'cancelled'
                    ? 'Payment Cancelled'
                    : 'Payment / Order Error'}
                </p>
                <p className="mt-1">{paymentMessage}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={!canPlaceOrder || isBusy}
              className="btn-primary mt-5 w-full py-3 text-base"
            >
              {paymentState === 'creating' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.checkout.placingOrder}</span>
                </>
              ) : paymentState === 'verifying' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verifying Payment...</span>
                </>
              ) : paymentState === 'failed' || paymentState === 'cancelled' ? (
                <>
                  <RefreshCw className="h-4 w-4" />
                  <span>Retry Payment</span>
                </>
              ) : (
                <span>{t.checkout.placeOrder}</span>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
