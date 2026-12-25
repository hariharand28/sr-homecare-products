import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { MapPin, Package, LogOut, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useTranslation } from '../hooks/useTranslation'
import { authService } from '../services/authService'

export default function Account() {
  const { user, profile, isAdmin, signOut, refreshProfile } = useAuth()
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const requirePhone = Boolean(
    location.state?.requirePhone || (profile && !String(profile.phone || '').trim())
  )
  const redirectAfterSave = location.state?.from || ''

  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    setFullName(
      profile?.full_name || user?.user_metadata?.full_name || ''
    )
    setPhone(profile?.phone || profile?.mobile || '')
  }, [profile, user])

  const handleSave = async (e) => {
    e.preventDefault()
    if (!user) return
    try {
      setSaving(true)
      setError('')
      setSavedMsg('')
      await authService.updateProfile(user.id, {
        full_name: fullName.trim(),
        email: user.email,
        phone: phone.trim(),
      })
      await refreshProfile()
      setSavedMsg(t.account.profileSaved)
      if (redirectAfterSave && phone.trim()) {
        navigate(redirectAfterSave, { replace: true })
      }
    } catch (err) {
      setError(err.message || 'Failed to update profile.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="container-app py-8 sm:py-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">
          {t.account.title}
        </h1>
        <button
          type="button"
          onClick={signOut}
          className="btn-secondary text-sm"
        >
          <LogOut className="h-4 w-4" />
          <span>{t.auth.signOut}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Profile Form */}
        <div className="card-surface p-6 lg:col-span-7">
          <h2 className="text-lg font-bold text-charcoal">{t.account.profile}</h2>
          {requirePhone && !isAdmin && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-orange/40 bg-orange-light/50 p-3 text-xs text-charcoal">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange" />
              <span>
                Please save your mobile number to complete your profile before continuing.
              </span>
            </div>
          )}
          <form onSubmit={handleSave} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-charcoal">
                {t.account.name}
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-charcoal">
                {t.account.email}
              </label>
              <input
                type="email"
                value={user?.email || ''}
                disabled
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-charcoal">
                {t.account.mobile}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                pattern="[0-9+\-\s]{10,15}"
                required
                className="input-field"
              />
            </div>

            {error && (
              <p className="text-sm text-red-600">{error}</p>
            )}
            {savedMsg && (
              <p className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                <span>{savedMsg}</span>
              </p>
            )}

            <div>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? t.account.saving : t.account.saveProfile}
              </button>
            </div>
          </form>
        </div>

        {/* Quick Navigation */}
        <div className="space-y-4 lg:col-span-5">
          <Link
            to="/account/addresses"
            className="card-surface flex items-center justify-between p-5 transition-shadow hover:shadow-card"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-sandal-light text-orange">
                <MapPin className="h-5 w-5" />
              </span>
              <div>
                <h3 className="font-bold text-charcoal">{t.account.addresses}</h3>
                <p className="text-xs text-muted-brown">{t.account.manageAddresses}</p>
              </div>
            </div>
          </Link>

          <Link
            to="/orders"
            className="card-surface flex items-center justify-between p-5 transition-shadow hover:shadow-card"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-sandal-light text-orange">
                <Package className="h-5 w-5" />
              </span>
              <div>
                <h3 className="font-bold text-charcoal">{t.account.orders}</h3>
                <p className="text-xs text-muted-brown">{t.account.viewOrders}</p>
              </div>
            </div>
          </Link>

          {isAdmin && (
            <Link
              to="/admin"
              className="card-surface flex items-center justify-between border-orange/40 bg-orange-light/30 p-5 transition-shadow hover:shadow-card"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange text-white">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-bold text-charcoal">{t.admin.panelTitle}</h3>
                  <p className="text-xs text-muted-brown">{t.nav.admin}</p>
                </div>
              </div>
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
