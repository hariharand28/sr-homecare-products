import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export const useCartStore = create(
  persist(
    (set, get) => ({
      items: [],
      buyNowItem: null,

      setBuyNowItem: (item, quantity = 1) => {
        if (!item?.variantId) return { ok: false, reason: 'invalid_variant' }
        const maxStock = typeof item.stock === 'number' ? item.stock : 0
        if (maxStock <= 0) return { ok: false, reason: 'out_of_stock' }

        const clampedQty = Math.min(Math.max(1, quantity), maxStock)
        set({
          buyNowItem: {
            ...item,
            quantity: clampedQty,
          },
        })
        return { ok: true, quantity: clampedQty }
      },

      clearBuyNowItem: () => set({ buyNowItem: null }),

      addItem: (item, quantity = 1) => {
        if (!item?.variantId) return { ok: false, reason: 'invalid_variant' }
        const maxStock = typeof item.stock === 'number' ? item.stock : 0
        if (maxStock <= 0) return { ok: false, reason: 'out_of_stock' }

        const currentItems = get().items
        const existingIndex = currentItems.findIndex(
          (i) => i.variantId === item.variantId
        )

        if (existingIndex > -1) {
          const existing = currentItems[existingIndex]
          const nextQty = Math.min(existing.quantity + quantity, maxStock)
          if (nextQty === existing.quantity && existing.quantity >= maxStock) {
            return { ok: false, reason: 'max_stock' }
          }
          const updated = [...currentItems]
          updated[existingIndex] = {
            ...existing,
            ...item,
            quantity: nextQty,
          }
          set({ items: updated })
          return { ok: true, quantity: nextQty }
        }

        const initialQty = Math.min(Math.max(1, quantity), maxStock)
        set({
          items: [
            ...currentItems,
            {
              ...item,
              quantity: initialQty,
            },
          ],
        })
        return { ok: true, quantity: initialQty }
      },

      updateQuantity: (variantId, quantity) => {
        const currentItems = get().items
        if (quantity <= 0) {
          set({ items: currentItems.filter((i) => i.variantId !== variantId) })
          return
        }
        set({
          items: currentItems.map((item) => {
            if (item.variantId !== variantId) return item
            const maxStock = typeof item.stock === 'number' ? item.stock : item.quantity
            const clamped = Math.min(Math.max(1, quantity), Math.max(1, maxStock))
            return { ...item, quantity: clamped }
          }),
        })
      },

      removeItem: (variantId) => {
        set({
          items: get().items.filter((i) => i.variantId !== variantId),
        })
      },

      clearCart: () => set({ items: [] }),

      getItemCount: () =>
        get().items.reduce((sum, item) => sum + (item.quantity || 0), 0),

      getSubtotal: () =>
        get().items.reduce(
          (sum, item) => sum + (Number(item.price) || 0) * (item.quantity || 0),
          0
        ),
    }),
    {
      name: 'sr-homecare-cart',
    }
  )
)
