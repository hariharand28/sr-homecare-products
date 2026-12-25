import { supabase, isSupabaseConfigured } from '../lib/supabase'

export const deliveryService = {
  async getActiveZones() {
    if (!isSupabaseConfigured || !supabase) return []
    const { data, error } = await supabase
      .from('delivery_zones')
      .select('*')
      .eq('is_active', true)
      .order('district', { ascending: true })

    if (!error && Array.isArray(data) && data.length > 0) {
      return data
    }

    // Fallback to Edge Function when RLS blocks direct customer/guest reads on delivery_zones
    const { data: fnData, error: fnError } = await supabase.functions.invoke(
      'calculate-delivery',
      { body: { action: 'list_zones' } }
    )
    if (!fnError && Array.isArray(fnData?.zones)) {
      return fnData.zones
    }

    if (error) throw error
    return data || []
  },

  /**
   * Authoritative delivery calculation must be performed by the backend.
   * Calls the `calculate-delivery` Supabase Edge Function if deployed,
   * and falls back to reading configured `delivery_zones` ONLY for preview
   * while clearly marking whether server verification is available.
   */
  async verifyDelivery({ district, pincode, state, subtotal }) {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase is not configured.')
    }

    // Attempt backend Edge Function first
    const { data: fnData, error: fnError } = await supabase.functions.invoke(
      'calculate-delivery',
      {
        body: { district, pincode, state, subtotal },
      }
    )

    if (!fnError && fnData) {
      return {
        ...fnData,
        serverVerified: true,
      }
    }

    // If Edge Function is not yet deployed, query delivery_zones to inform UI
    // while flagging that authoritative server verification is pending.
    const cleanState = (state || '').trim().toLowerCase()
    if (cleanState !== 'tamil nadu') {
      return {
        serviceable: false,
        reason: 'Delivery is restricted to Tamil Nadu.',
        deliveryCharge: null,
        minOrderAmount: null,
        upiAvailable: false,
        codAvailable: false,
        serverVerified: false,
      }
    }

    const cleanPin = (pincode || '').trim()
    const cleanDistrict = (district || '').trim().toLowerCase()

    const { data: zones, error: zoneError } = await supabase
      .from('delivery_zones')
      .select('*')
      .eq('is_active', true)

    if (zoneError) throw zoneError

    const matchedZone =
      (zones || []).find(
        (z) =>
          z.district &&
          z.district.trim().toLowerCase() === cleanDistrict &&
          z.pincode &&
          z.pincode.trim() === cleanPin
      ) ||
      (zones || []).find(
        (z) =>
          z.district &&
          z.district.trim().toLowerCase() === cleanDistrict &&
          (!z.pincode || !z.pincode.trim())
      )

    if (!matchedZone) {
      return {
        serviceable: false,
        reason: 'No active delivery zone configured for this district / PIN code.',
        deliveryCharge: null,
        minOrderAmount: null,
        upiAvailable: false,
        codAvailable: false,
        serverVerified: false,
      }
    }

    const isKanchipuram = cleanDistrict === 'kanchipuram'
    const deliveryCharge = isKanchipuram ? 20 : Number(matchedZone.delivery_charge ?? 0)
    const minOrderAmount = Number(matchedZone.min_order_amount ?? 0)
    const upiAvailable = matchedZone.upi_allowed !== false
    const codAvailable = isKanchipuram && matchedZone.cod_allowed !== false

    return {
      serviceable: true,
      zoneId: matchedZone.id,
      district: matchedZone.district,
      deliveryCharge,
      minOrderAmount,
      meetsMinOrder: Number(subtotal) >= minOrderAmount,
      upiAvailable,
      codAvailable,
      totalAmount: Number(subtotal) + deliveryCharge,
      serverVerified: false,
    }
  },
}
