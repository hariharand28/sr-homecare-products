import { useEffect, useMemo, useState } from 'react'
import { deliveryService } from '../services/deliveryService'

/**
 * Loads active Tamil Nadu delivery zones and derives available districts
 * and PIN codes for select dropdowns.
 */
export function useDeliveryZones() {
  const [zones, setZones] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    deliveryService
      .getActiveZones()
      .then((data) => {
        if (active) setZones(data || [])
      })
      .catch(() => {
        if (active) setZones([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const districts = useMemo(() => {
    const map = new Map()
    for (const z of zones) {
      const name = String(z.district ?? '').trim()
      if (!name) continue
      const key = name.toLowerCase()
      if (!map.has(key)) {
        map.set(key, name)
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b))
  }, [zones])

  const getDistrictInfo = (district) => {
    const clean = String(district ?? '').trim().toLowerCase()
    if (!clean) {
      return { pincodes: [], allowsAnyPincode: false }
    }
    const matching = zones.filter(
      (z) => String(z.district ?? '').trim().toLowerCase() === clean
    )
    const pinSet = new Set()
    let allowsAnyPincode = false
    for (const z of matching) {
      const pin = String(z.pincode ?? '').trim()
      if (pin) {
        pinSet.add(pin)
      } else {
        allowsAnyPincode = true
      }
    }
    return {
      pincodes: Array.from(pinSet).sort((a, b) => a.localeCompare(b)),
      allowsAnyPincode,
    }
  }

  return {
    zones,
    districts,
    loading,
    getDistrictInfo,
  }
}
