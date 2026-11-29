import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useProducts } from '../hooks/useProducts'
import { ensureParticipantSession, getActiveTeamProfile, saveTeamProfile } from '../lib/session'
import { lineTotal } from '../lib/format'

const AppContext = createContext(null)

export const MAX_QUANTITY = 20

export function AppProvider({ children }) {
  const [participant, setParticipantState] = useState(() => getActiveTeamProfile())

  const setParticipant = useCallback((next) => {
    if (!next) {
      setParticipantState(null)
      try {
        localStorage.removeItem('hackathon_active_profile')
      } catch {}
      return
    }
    const saved = saveTeamProfile(next)
    setParticipantState(saved)
  }, [])
  const [cart, setCart] = useState([]) // [{ productId, quantity }]
  const [session, setSession] = useState({ status: 'starting', error: null })
  const productsState = useProducts()
  const { products } = productsState

  const startSession = useCallback(() => {
    setSession({ status: 'starting', error: null })
    ensureParticipantSession()
      .then(() => setSession({ status: 'ready', error: null }))
      .catch((error) => setSession({ status: 'error', error: error.message || String(error) }))
  }, [])

  useEffect(() => {
    startSession()
  }, [startSession])

  /** Set one product's quantity (0 removes it). Invalid values are clamped. */
  const setQuantity = useCallback((productId, quantity) => {
    const next = Math.max(0, Math.min(MAX_QUANTITY, Math.floor(Number(quantity) || 0)))
    setCart((prev) => {
      const exists = prev.some((line) => line.productId === productId)
      if (!exists) return next === 0 ? prev : [...prev, { productId, quantity: next }]
      if (next === 0) return prev.filter((line) => line.productId !== productId)
      return prev.map((line) => (line.productId === productId ? { ...line, quantity: next } : line))
    })
  }, [])

  const clearCart = useCallback(() => setCart([]), [])

  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products])

  const cartItems = useMemo(
    () =>
      cart.flatMap((line) => {
        const product = byId.get(line.productId)
        return product
          ? [{ productId: line.productId, quantity: line.quantity, product, lineTotal: lineTotal(product.price, line.quantity), available: Boolean(product.available) }]
          : []
      }),
    [cart, byId],
  )

  const availableItems = useMemo(() => cartItems.filter((item) => item.available), [cartItems])
  const unavailableItems = useMemo(() => cartItems.filter((item) => !item.available), [cartItems])
  const cartCount = cartItems.reduce((count, item) => count + item.quantity, 0)
  // Out-of-stock lines stay visible (with a warning) but are not charged.
  const cartTotal = availableItems.reduce((sum, item) => sum + item.lineTotal, 0)

  const value = useMemo(
    () => ({
      participant,
      setParticipant,
      session,
      retrySession: startSession,
      cartItems,
      availableItems,
      unavailableItems,
      cartCount,
      cartTotal,
      setQuantity,
      clearCart,
      ...productsState,
    }),
    [participant, session, startSession, cartItems, availableItems, unavailableItems, cartCount, cartTotal, setQuantity, clearCart, productsState],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used inside <AppProvider>')
  return context
}
