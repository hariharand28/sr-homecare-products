export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-razorpay-signature',
}

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

export interface DeliveryZoneRow {
  id: string
  district: string | null
  pincode: string | null
  delivery_charge: number | null
  min_order_amount: number | null
  upi_allowed: boolean | null
  cod_allowed: boolean | null
  is_active: boolean | null
}

/**
 * Matches an active delivery zone strictly within the requested district:
 * 1) Exact district + exact PIN code match
 * 2) District-wide rule (null/empty pincode) for that district
 */
export function matchDeliveryZone(
  zones: DeliveryZoneRow[],
  district: string,
  pincode: string
): DeliveryZoneRow | undefined {
  const cleanDistrict = district.trim().toLowerCase()
  const cleanPin = pincode.trim()
  if (!cleanDistrict || !cleanPin) return undefined

  return (
    zones.find(
      (z) =>
        z.district &&
        z.district.trim().toLowerCase() === cleanDistrict &&
        z.pincode &&
        z.pincode.trim() === cleanPin
    ) ||
    zones.find(
      (z) =>
        z.district &&
        z.district.trim().toLowerCase() === cleanDistrict &&
        (!z.pincode || !z.pincode.trim())
    )
  )
}
