import { corsHeaders, jsonResponse } from '../_shared/razorpay.ts'
import { requireAdmin } from '../_shared/admin.ts'

const ALLOWED_ORDER_STATUSES = new Set([
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
])

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  try {
    const auth = await requireAdmin(req)
    if (!auth.ok) return auth.response
    const { adminClient } = auth.ctx

    const body = await req.json()
    const orderId = String(body?.orderId ?? '').trim()
    const orderStatus = String(body?.orderStatus ?? '').trim().toLowerCase()

    if (!orderId) {
      return jsonResponse({ error: 'orderId is required.' }, 400)
    }

    if (!ALLOWED_ORDER_STATUSES.has(orderStatus)) {
      return jsonResponse({ error: `Invalid orderStatus: ${orderStatus}` }, 400)
    }

    const { data: existingOrder, error: lookupErr } = await adminClient
      .from('orders')
      .select('id, order_number, order_status, payment_method, payment_status')
      .eq('id', orderId)
      .maybeSingle()

    if (lookupErr) {
      return jsonResponse({ error: lookupErr.message }, 500)
    }
    if (!existingOrder) {
      return jsonResponse({ error: 'Order not found.' }, 404)
    }

    const previousStatus = String(existingOrder.order_status ?? '').toLowerCase()
    if (previousStatus === 'cancelled' && orderStatus !== 'cancelled') {
      return jsonResponse(
        { error: 'Cancelled orders cannot be reopened because stock has been restored.' },
        400
      )
    }

    if (previousStatus === orderStatus) {
      return jsonResponse({
        ok: true,
        order: existingOrder,
        stockRestored: false,
      })
    }

    const now = new Date().toISOString()

    const { data: updatedOrder, error: updateErr } = await adminClient
      .from('orders')
      .update({
        order_status: orderStatus,
        updated_at: now,
      })
      .eq('id', orderId)
      .neq('order_status', orderStatus)
      .select('id, order_number, order_status, payment_status, updated_at')
      .maybeSingle()

    if (updateErr) {
      return jsonResponse({ error: updateErr.message }, 500)
    }

    // Auto-restore stock when transitioning into 'cancelled' if stock was already decremented
    // (COD orders decrement at creation; UPI orders decrement when payment_status === 'paid')
    let stockRestored = false
    const stockWasDecremented =
      String(existingOrder.payment_method ?? '').toLowerCase() === 'cod' ||
      String(existingOrder.payment_status ?? '').toLowerCase() === 'paid'

    if (orderStatus === 'cancelled' && previousStatus !== 'cancelled' && stockWasDecremented && updatedOrder) {
      const { data: orderItems } = await adminClient
        .from('order_items')
        .select('variant_id, quantity')
        .eq('order_id', orderId)

      for (const item of orderItems ?? []) {
        if (!item.variant_id || !item.quantity) continue
        const { data: variant } = await adminClient
          .from('product_variants')
          .select('stock')
          .eq('id', item.variant_id)
          .maybeSingle()
        if (variant) {
          await adminClient
            .from('product_variants')
            .update({
              stock: (variant.stock ?? 0) + Number(item.quantity),
              updated_at: now,
            })
            .eq('id', item.variant_id)
          stockRestored = true
        }
      }
    }

    return jsonResponse({
      ok: true,
      order: updatedOrder ?? existingOrder,
      stockRestored,
    })
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Server error' }, 500)
  }
})
