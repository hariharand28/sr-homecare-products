import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, MapPin, Plus, Pencil, Trash2 } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useDeliveryZones } from '../hooks/useDeliveryZones'
import { useTranslation } from '../hooks/useTranslation'
import { authService } from '../services/authService'
import { LoadingSpinner } from '../components/common/LoadingSpinner'
import { EmptyState } from '../components/common/EmptyState'

const EMPTY_FORM = {
  id: null,
  full_name: '',
  phone: '',
  address_line_1: '',
  address_line_2: '',
  area: '',
  city: '',
  district: '',
  pincode: '',
  state: 'Tamil Nadu',
  is_default: false,
}

export default function Addresses() {
  const { user } = useAuth()
  const { t } = useTranslation()

  const [addresses, setAddresses] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { districts, getDistrictInfo } = useDeliveryZones()
  const { pincodes: districtPincodes, allowsAnyPincode } = getDistrictInfo(form.district)
  const [customPinMode, setCustomPinMode] = useState(false)

  const loadAddresses = async () => {
    if (!user) return
    try {
      setLoading(true)
      const list = await authService.getAddresses(user.id)
      setAddresses(list)
    } catch (err) {
      setError(err.message || 'Unable to load addresses.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAddresses()
  }, [user])

  const handleEdit = (addr) => {
    setForm({
      id: addr.id,
      full_name: addr.full_name || '',
      phone: addr.phone || addr.mobile || '',
      address_line_1: addr.address_line_1 || addr.address_line1 || '',
      address_line_2: addr.address_line_2 || addr.address_line2 || '',
      area: addr.area || '',
      city: addr.city || '',
      district: addr.district || '',
      pincode: addr.pincode || '',
      state: 'Tamil Nadu',
      is_default: Boolean(addr.is_default),
    })
    setShowForm(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!user) return
    try {
      setSaving(true)
      setError('')
      await authService.saveAddress(user.id, {
        ...form,
        state: 'Tamil Nadu',
      })
      setForm(EMPTY_FORM)
      setShowForm(false)
      await loadAddresses()
    } catch (err) {
      setError(err.message || 'Failed to save address.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (!user) return
    try {
      await authService.deleteAddress(user.id, id)
      await loadAddresses()
    } catch (err) {
      setError(err.message || 'Failed to delete address.')
    }
  }

  const handleSetDefault = async (addr) => {
    if (!user) return
    try {
      await authService.saveAddress(user.id, { ...addr, is_default: true })
      await loadAddresses()
    } catch (err) {
      setError(err.message || 'Failed to set default address.')
    }
  }

  return (
    <div className="container-app py-8 sm:py-12">
      <Link
        to="/account"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-brown hover:text-charcoal"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>{t.account.title}</span>
      </Link>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">
          {t.account.addresses}
        </h1>
        <button
          type="button"
          onClick={() => {
            setForm(EMPTY_FORM)
            setShowForm((prev) => !prev)
          }}
          className="btn-primary"
        >
          <Plus className="h-4 w-4" />
          <span>{t.account.addAddress}</span>
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="card-surface mb-6 p-6">
          <h2 className="text-lg font-bold text-charcoal">
            {form.id ? t.account.editAddress : t.account.addAddress}
          </h2>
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
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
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
                  }}
                  className="input-field"
                >
                  <option value="">Select PIN Code</option>
                  {form.pincode && !districtPincodes.includes(form.pincode) && (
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
                    onChange={(e) => setForm({ ...form, pincode: e.target.value })}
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
            <div className="flex items-center gap-2 pt-6">
              <input
                id="addr_default"
                type="checkbox"
                checked={form.is_default}
                onChange={(e) =>
                  setForm({ ...form, is_default: e.target.checked })
                }
                className="h-4 w-4 rounded border-sandal-dark text-orange focus:ring-orange"
              />
              <label htmlFor="addr_default" className="text-sm font-medium text-charcoal">
                {t.account.setDefault}
              </label>
            </div>
          </div>

          <div className="mt-5 flex gap-3">
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? t.account.saving : t.account.saveProfile}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="btn-secondary"
            >
              {t.nav.close}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : addresses.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title={t.account.noAddresses}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {addresses.map((addr) => (
            <div key={addr.id} className="card-surface flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-charcoal">{addr.full_name}</h3>
                  {addr.is_default && (
                    <span className="rounded-md bg-orange-light px-2 py-0.5 text-xs font-semibold text-orange">
                      {t.account.defaultBadge}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-muted-brown">
                  {addr.phone || addr.mobile}
                </p>
                <p className="mt-2 text-sm text-charcoal">
                  {addr.address_line_1 || addr.address_line1}
                  {(addr.address_line_2 || addr.address_line2) &&
                    `, ${addr.address_line_2 || addr.address_line2}`}
                </p>
                <p className="text-sm text-charcoal">
                  {addr.area}, {addr.city}
                </p>
                <p className="text-sm text-muted-brown">
                  {addr.district}, {addr.state || 'Tamil Nadu'} - {addr.pincode}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-sandal pt-3">
                {!addr.is_default && (
                  <button
                    type="button"
                    onClick={() => handleSetDefault(addr)}
                    className="text-xs font-semibold text-orange hover:underline"
                  >
                    {t.account.setDefault}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleEdit(addr)}
                  className="ml-auto inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-charcoal hover:bg-cream"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>{t.account.editAddress}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(addr.id)}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.account.deleteAddress}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
