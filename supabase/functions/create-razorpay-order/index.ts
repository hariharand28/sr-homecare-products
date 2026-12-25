import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, jsonResponse, matchDeliveryZone } from '../_shared/razorpay.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID') ?? ''
    const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? ''

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Server Supabase configuration missing.' }, 500)
    }

    // 1. Authenticate customer
    const authHeader = req.headers.get('Authorization') ?? ''
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser()

    if (authError || !user) {
      return jsonResponse({ error: 'Authentication required.' }, 401)
    }

    const body = await req.json()
    const items = Array.isArray(body?.items) ? body.items : []
    const address = body?.address ?? {}
    const paymentMethod = body?.paymentMethod === 'cod' ? 'cod' : 'upi'

    if (items.length === 0) {
      return jsonResponse({ error: 'Cart is empty.' }, 400)
    }

    const state = String(address.state ?? '').trim().toLowerCase()
    if (state !== 'tamil nadu') {
      return jsonResponse({ error: 'Delivery is restricted to Tamil Nadu.' }, 400)
    }

    const district = String(address.district ?? '').trim()
    const pincode = String(address.pincode ?? '').trim()
    const phoneDigits = String(address.phone ?? '').replace(/\D/g, '')
    if (!district || !pincode || !address.full_name || !address.phone || !address.address_line_1) {
      return jsonResponse({ error: 'Incomplete delivery address.' }, 400)
    }
    if (!/^[0-9]{6}$/.test(pincode)) {
      return jsonResponse({ error: 'PIN code must be a valid 6-digit number.' }, 400)
    }
    if (phoneDigits.length < 10) {
      return jsonResponse({ error: 'Please provide a valid 10-digit phone number.' }, 400)
    }

    // Aggregate duplicate variantId entries so stock validation cannot be bypassed
    const aggregatedMap = new Map<string, number>()
    for (const rawItem of items) {
      const variantId = String(rawItem?.variantId ?? '').trim()
      const qty = Number(rawItem?.quantity)
      if (!variantId || !Number.isInteger(qty) || qty < 1) {
        return jsonResponse({ error: 'Invalid item quantity.' }, 400)
      }
      aggregatedMap.set(variantId, (aggregatedMap.get(variantId) ?? 0) + qty)
    }
    const normalizedItems = Array.from(aggregatedMap.entries()).map(([variantId, quantity]) => ({
      variantId,
      quantity,
    }))

    const adminClient = createClient(supabaseUrl, serviceRoleKey)

    // 2. Validate variants, prices, and stock from trusted database records
    const variantIds = normalizedItems.map((i) => i.variantId)
    const { data: dbVariants, error: varError } = await adminClient
      .from('product_variants')
      .select(`
        id,
        product_id,
        variant_name_en,
        variant_name_ta,
        price,
        stock,
        is_active,
        products (
          id,
          name_en,
          name_ta,
          is_active
        )
      `)
      .in('id', variantIds)

    if (varError) {
      return jsonResponse({ error: varError.message }, 500)
    }

    let subtotal = 0
    const validatedItems: Array<{
      product_id: string
      variant_id: string
      product_name_en: string
      product_name_ta: string
      variant_name_en: string
      unit_price: number
      quantity: number
      line_total: number
      current_stock: number
    }> = []

    for (const reqItem of normalizedItems) {
      const qty = reqItem.quantity
      const dbVar = (dbVariants ?? []).find((v) => v.id === reqItem.variantId)
      if (!dbVar || !dbVar.is_active || !dbVar.products?.is_active) {
        return jsonResponse({ error: 'One or more products are unavailable.' }, 400)
      }
      const unitPrice = Number(dbVar.price)
      if (dbVar.price === null || Number.isNaN(unitPrice) || unitPrice <= 0) {
        return jsonResponse({ error: 'Product price is not configured.' }, 400)
      }
      if ((dbVar.stock ?? 0) < qty) {
        return jsonResponse(
          { error: `Insufficient stock for ${dbVar.products.name_en} (${dbVar.variant_name_en}).` },
          400
        )
      }

      const lineTotal = unitPrice * qty
      subtotal += lineTotal
      validatedItems.push({
        product_id: dbVar.product_id,
        variant_id: dbVar.id,
        product_name_en: dbVar.products.name_en,
        product_name_ta: dbVar.products.name_ta || dbVar.products.name_en,
        variant_name_en: dbVar.variant_name_en,
        unit_price: unitPrice,
        quantity: qty,
        line_total: lineTotal,
        current_stock: dbVar.stock,
      })
    }

    // 3. Validate delivery zone & compute delivery charge server-side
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
      return jsonResponse({ error: 'Delivery is not available for this location.' }, 400)
    }

    const isKanchipuram = cleanDistrict === 'kanchipuram'
    const deliveryCharge = isKanchipuram ? 20 : Number(matchedZone.delivery_charge ?? 0)
    const minOrderAmount = Number(matchedZone.min_order_amount ?? 0)
    const upiAllowed = matchedZone.upi_allowed !== false
    const codAllowed = isKanchipuram && matchedZone.cod_allowed !== false

    if (subtotal < minOrderAmount) {
      return jsonResponse(
        { error: `Minimum order amount for ${matchedZone.district} is ₹${minOrderAmount}.` },
        400
      )
    }

    if (paymentMethod === 'cod' && !codAllowed) {
      return jsonResponse({ error: 'Cash on Delivery is available only in Kanchipuram.' }, 400)
    }
    if (paymentMethod === 'upi' && !upiAllowed) {
      return jsonResponse({ error: 'UPI payment is not enabled for this delivery zone.' }, 400)
    }

    const total = subtotal + deliveryCharge
    const orderNumber = `SR-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`

    // Ensure a matching public.profiles row exists before inserting into orders
    // (prevents orders_user_id_fkey 500 when a customer has no profile row yet)
    const fallbackName =
      String(address.full_name ?? '').trim() ||
      String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? '').trim() ||
      (user.email ? user.email.split('@')[0] : 'Customer')

    const { error: profileUpsertErr } = await adminClient
      .from('profiles')
      .upsert(
        {
          id: user.id,
          full_name: fallbackName,
          email: user.email ?? null,
          phone: String(address.phone ?? '').trim() || null,
        },
        { onConflict: 'id', ignoreDuplicates: true }
      )

    if (profileUpsertErr) {
      return jsonResponse({ error: profileUpsertErr.message }, 500)
    }

    // 4. COD flow (Kanchipuram only, remains pending until admin records collection)
    if (paymentMethod === 'cod') {
      const { data: order, error: orderErr } = await adminClient
        .from('orders')
        .insert({
          order_number: orderNumber,
          user_id: user.id,
          customer_name: String(address.full_name).trim(),
          customer_phone: String(address.phone).trim(),
          delivery_address: address,
          delivery_district: district,
          delivery_pincode: pincode,
          subtotal,
          delivery_charge: deliveryCharge,
          total,
          payment_method: 'cod',
          payment_status: 'pending',
          order_status: 'confirmed',
          delivery_zone_id: matchedZone.id,
        })
        .select('id, order_number')
        .single()

      if (orderErr) return jsonResponse({ error: orderErr.message }, 500)

      const { error: itemsErr } = await adminClient.from('order_items').insert(
        validatedItems.map(({ current_stock: _cs, ...item }) => ({
          ...item,
          order_id: order.id,
        }))
      )
      if (itemsErr) return jsonResponse({ error: itemsErr.message }, 500)

      const { error: paymentErr } = await adminClient.from('payments').insert({
        order_id: order.id,
        amount: total,
        status: 'pending',
        method: 'cod',
        gateway: 'cod',
      })
      if (paymentErr) return jsonResponse({ error: paymentErr.message }, 500)

      for (const item of validatedItems) {
        await adminClient
          .from('product_variants')
          .update({ stock: Math.max(0, item.current_stock - item.quantity) })
          .eq('id', item.variant_id)
      }

      return jsonResponse({
        mode: 'cod',
        orderId: order.id,
        orderNumber: order.order_number,
        total,
      })
    }

    // 5. Razorpay Test Mode order creation
    if (!razorpayKeyId || !razorpayKeySecret) {
      return jsonResponse({ error: 'Razorpay credentials are not configured on server.' }, 500)
    }

    const amountPaise = Math.round(total * 100)
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${razorpayKeyId}:${razorpayKeySecret}`)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: orderNumber,
        notes: {
          order_number: orderNumber,
          user_id: user.id,
        },
      }),
    })

    const rzpOrder = await rzpRes.json()
    if (!rzpRes.ok || !rzpOrder?.id) {
      return jsonResponse(
        { error: rzpOrder?.error?.description || 'Failed to create Razorpay order.' },
        502
      )
    }

    const { data: order, error: orderErr } = await adminClient
      .from('orders')
      .insert({
        order_number: orderNumber,
        user_id: user.id,
        customer_name: String(address.full_name).trim(),
        customer_phone: String(address.phone).trim(),
        delivery_address: address,
        delivery_district: district,
        delivery_pincode: pincode,
        subtotal,
        delivery_charge: deliveryCharge,
        total,
        payment_method: 'upi',
        payment_status: 'pending',
        order_status: 'pending',
        delivery_zone_id: matchedZone.id,
      })
      .select('id, order_number')
      .single()

    if (orderErr) return jsonResponse({ error: orderErr.message }, 500)

    const { error: itemsErr } = await adminClient.from('order_items').insert(
      validatedItems.map(({ current_stock: _cs, ...item }) => ({
        ...item,
        order_id: order.id,
      }))
    )
    if (itemsErr) return jsonResponse({ error: itemsErr.message }, 500)

    const { error: paymentErr } = await adminClient.from('payments').insert({
      order_id: order.id,
      amount: total,
      status: 'pending',
      method: 'upi',
      gateway: 'razorpay',
      gateway_order_id: rzpOrder.id,
    })
    if (paymentErr) return jsonResponse({ error: paymentErr.message }, 500)

    return jsonResponse({
      mode: 'razorpay',
      orderId: order.id,
      orderNumber: order.order_number,
      razorpayOrderId: rzpOrder.id,
      razorpayKeyId,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency || 'INR',
      total,
    })
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Server error' }, 500)
  }
})
