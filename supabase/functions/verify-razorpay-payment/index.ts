import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, jsonResponse, hmacSha256Hex, timingSafeEqualHex } from '../_shared/razorpay.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? ''

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey || !razorpayKeySecret) {
      return jsonResponse({ error: 'Server configuration missing.' }, 500)
    }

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

    const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      await req.json()

    if (!orderId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return jsonResponse({ error: 'Missing Razorpay payment verification fields.' }, 400)
    }

    const expectedSig = await hmacSha256Hex(
      razorpayKeySecret,
      `${razorpay_order_id}|${razorpay_payment_id}`
    )

    if (!timingSafeEqualHex(expectedSig, String(razorpay_signature))) {
      return jsonResponse({ error: 'Invalid payment signature.' }, 400)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey)

    const { data: order, error: orderErr } = await adminClient
      .from('orders')
      .select('id, order_number, user_id, payment_status')
      .eq('id', orderId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (orderErr || !order) {
      return jsonResponse({ error: 'Order not found.' }, 404)
    }

    const { data: payment } = await adminClient
      .from('payments')
      .select('id, status, gateway_order_id')
      .eq('order_id', order.id)
      .eq('gateway_order_id', razorpay_order_id)
      .maybeSingle()

    if (!payment) {
      return jsonResponse({ error: 'Matching payment record not found.' }, 404)
    }

    // Idempotent return if already captured (e.g., webhook arrived first)
    if (payment.status === 'captured' || order.payment_status === 'paid') {
      return jsonResponse({
        ok: true,
        alreadyVerified: true,
        orderNumber: order.order_number,
      })
    }

    const now = new Date().toISOString()

    // Atomic transition: only proceed to decrement stock if this call wins the transition to 'captured'
    const { data: claimedPayment, error: claimErr } = await adminClient
      .from('payments')
      .update({
        status: 'captured',
        gateway_payment_id: razorpay_payment_id,
        updated_at: now,
      })
      .eq('id', payment.id)
      .neq('status', 'captured')
      .select('id')
      .maybeSingle()

    if (claimErr) {
      return jsonResponse({ error: claimErr.message }, 500)
    }

    if (!claimedPayment) {
      return jsonResponse({
        ok: true,
        alreadyVerified: true,
        orderNumber: order.order_number,
      })
    }

    await adminClient
      .from('orders')
      .update({
        payment_status: 'paid',
        order_status: 'confirmed',
        updated_at: now,
      })
      .eq('id', order.id)

    // Decrement variant stock
    const { data: orderItems } = await adminClient
      .from('order_items')
      .select('variant_id, quantity')
      .eq('order_id', order.id)

    for (const item of orderItems ?? []) {
      const { data: variant } = await adminClient
        .from('product_variants')
        .select('stock')
        .eq('id', item.variant_id)
        .maybeSingle()
      if (variant) {
        await adminClient
          .from('product_variants')
          .update({ stock: Math.max(0, (variant.stock ?? 0) - item.quantity) })
          .eq('id', item.variant_id)
      }
    }

    return jsonResponse({
      ok: true,
      orderNumber: order.order_number,
    })
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Server error' }, 500)
  }
})
