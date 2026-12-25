import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { jsonResponse, hmacSha256Hex, timingSafeEqualHex } from '../_shared/razorpay.ts'

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? ''

    if (!supabaseUrl || !serviceRoleKey || !webhookSecret) {
      return jsonResponse({ error: 'Webhook configuration missing.' }, 500)
    }

    const rawBody = await req.text()
    const signature = req.headers.get('x-razorpay-signature') ?? ''

    if (!signature) {
      return jsonResponse({ error: 'Missing webhook signature.' }, 401)
    }

    const expectedSig = await hmacSha256Hex(webhookSecret, rawBody)
    if (!timingSafeEqualHex(expectedSig, signature)) {
      return jsonResponse({ error: 'Invalid webhook signature.' }, 401)
    }

    const event = JSON.parse(rawBody)
    const eventType = event?.event as string
    const paymentEntity = event?.payload?.payment?.entity
    const orderEntity = event?.payload?.order?.entity

    const gatewayOrderId: string | undefined =
      paymentEntity?.order_id || orderEntity?.id
    const gatewayPaymentId: string | undefined = paymentEntity?.id

    if (!gatewayOrderId) {
      return jsonResponse({ ok: true, ignored: true })
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey)
    const { data: payment } = await adminClient
      .from('payments')
      .select('id, order_id, status')
      .eq('gateway_order_id', gatewayOrderId)
      .maybeSingle()

    if (!payment) {
      return jsonResponse({ ok: true, notFound: true })
    }

    const now = new Date().toISOString()

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      // Atomic idempotency guard: only decrement stock if this webhook wins the transition to 'captured'
      const { data: claimedPayment, error: claimErr } = await adminClient
        .from('payments')
        .update({
          status: 'captured',
          gateway_payment_id: gatewayPaymentId ?? null,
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
        return jsonResponse({ ok: true, duplicate: true })
      }

      await adminClient
        .from('orders')
        .update({
          payment_status: 'paid',
          order_status: 'confirmed',
          updated_at: now,
        })
        .eq('id', payment.order_id)

      const { data: orderItems } = await adminClient
        .from('order_items')
        .select('variant_id, quantity')
        .eq('order_id', payment.order_id)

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

      return jsonResponse({ ok: true, processed: eventType })
    }

    if (eventType === 'payment.failed') {
      if (payment.status === 'captured') {
        return jsonResponse({ ok: true, ignoredAlreadyCaptured: true })
      }

      await adminClient
        .from('payments')
        .update({
          status: 'failed',
          gateway_payment_id: gatewayPaymentId ?? null,
          updated_at: now,
        })
        .eq('id', payment.id)

      await adminClient
        .from('orders')
        .update({
          payment_status: 'failed',
          updated_at: now,
        })
        .eq('id', payment.order_id)

      return jsonResponse({ ok: true, processed: 'payment.failed' })
    }

    return jsonResponse({ ok: true, ignored: eventType })
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Webhook error' }, 500)
  }
})
