import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, jsonResponse, matchDeliveryZone } from '../_shared/razorpay.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST' && req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Server Supabase configuration missing.' }, 500)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey)
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {}

    if (req.method === 'GET' || body?.action === 'list_zones') {
      const { data: activeZones, error: listError } = await adminClient
        .from('delivery_zones')
        .select('id, district, pincode, delivery_charge, min_order_amount, upi_allowed, cod_allowed, is_active')
        .eq('is_active', true)
        .order('district', { ascending: true })

      if (listError) {
        return jsonResponse({ error: listError.message }, 500)
      }

      return jsonResponse({ zones: activeZones ?? [] })
    }

    const cleanState = String(body?.state ?? '').trim().toLowerCase()
    const district = String(body?.district ?? '').trim()
    const pincode = String(body?.pincode ?? '').trim()
    const subtotal = Number(body?.subtotal ?? 0)

    if (cleanState !== 'tamil nadu') {
      return jsonResponse({
        serviceable: false,
        reason: 'Delivery is restricted to Tamil Nadu.',
        deliveryCharge: null,
        minOrderAmount: null,
        upiAvailable: false,
        codAvailable: false,
      })
    }

    if (!district || !pincode) {
      return jsonResponse({
        serviceable: false,
        reason: 'District and PIN code are required.',
        deliveryCharge: null,
        minOrderAmount: null,
        upiAvailable: false,
        codAvailable: false,
      })
    }

    const { data: zones, error: zoneError } = await adminClient
      .from('delivery_zones')
      .select('*')
      .eq('is_active', true)

    if (zoneError) {
      return jsonResponse({ error: zoneError.message }, 500)
    }

    const cleanDistrict = district.toLowerCase()
    const matchedZone = matchDeliveryZone(zones ?? [], district, pincode)

    if (!matchedZone) {
      return jsonResponse({
        serviceable: false,
        reason: 'No active delivery zone configured for this district / PIN code.',
        deliveryCharge: null,
        minOrderAmount: null,
        upiAvailable: false,
        codAvailable: false,
      })
    }

    const isKanchipuram = cleanDistrict === 'kanchipuram'
    const deliveryCharge = isKanchipuram ? 20 : Number(matchedZone.delivery_charge ?? 0)
    const minOrderAmount = Number(matchedZone.min_order_amount ?? 0)
    const upiAvailable = matchedZone.upi_allowed !== false
    const codAvailable = isKanchipuram && matchedZone.cod_allowed !== false

    const safeSubtotal = Number.isFinite(subtotal) && subtotal >= 0 ? subtotal : 0

    return jsonResponse({
      serviceable: true,
      zoneId: matchedZone.id,
      district: matchedZone.district,
      deliveryCharge,
      minOrderAmount,
      meetsMinOrder: safeSubtotal >= minOrderAmount,
      upiAvailable,
      codAvailable,
      totalAmount: safeSubtotal + deliveryCharge,
    })
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Server error' }, 500)
  }
})
