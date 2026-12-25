import { Navigate, useLocation, Link } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTranslation } from '../../hooks/useTranslation'
import { LoadingSpinner } from './LoadingSpinner'

export function ProtectedRoute({ children, requireAdmin = false }) {
  const { isAuthenticated, isAdmin, profile, loading } = useAuth()
  const { t } = useTranslation()
  const location = useLocation()

  if (loading) {
    return <LoadingSpinner fullPage />
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  if (
    !requireAdmin &&
    !isAdmin &&
    profile &&
    !String(profile.phone || '').trim() &&
    location.pathname !== '/account'
  ) {
    return (
      <Navigate
        to="/account"
        state={{ requirePhone: true, from: location.pathname }}
        replace
      />
    )
  }

  if (requireAdmin && !isAdmin) {
    return (
      <div className="container-app py-16">
        <div className="card-surface mx-auto max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-orange-light text-orange">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-charcoal">
            {t.admin.unauthorizedTitle}
          </h1>
          <p className="mt-2 text-sm text-muted-brown">
            {t.admin.unauthorizedDesc}
          </p>
          <div className="mt-6">
            <Link to="/" className="btn-primary">
              {t.admin.nav.backToStore}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return children
}
