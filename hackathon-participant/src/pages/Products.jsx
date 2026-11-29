import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import ProductCard from '../components/ProductCard'
import Loading from '../components/Loading'
import ErrorMessage from '../components/ErrorMessage'
import { formatMoney } from '../lib/format'

export default function Products() {
  const { products, loading, error, live, justUnavailable, refetch, cartItems, setQuantity, cartCount, cartTotal, participant } = useApp()

  const quantityByProduct = useMemo(() => new Map(cartItems.map((item) => [item.productId, item.quantity])), [cartItems])

  // In-stock first, then out of stock; original order is kept inside each group.
  const sorted = useMemo(
    () => [...products].sort((a, b) => Number(Boolean(a.available)) === Number(Boolean(b.available)) ? 0 : a.available ? -1 : 1),
    [products],
  )

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Snacks</h1>
          {participant && (
            <p>
              Delivering to <strong>table {participant.tableNumber}</strong> · {participant.teamId}
            </p>
          )}
        </div>
        <span className={`live-dot ${live ? '' : 'live-dot--off'}`} title={live ? 'Live updates on' : 'Reconnecting live updates…'} />
      </header>

      {error ? (
        <ErrorMessage message={error} onRetry={() => refetch()} />
      ) : loading ? (
        <Loading />
      ) : sorted.length === 0 ? (
        <p className="empty">No snacks are available right now. Check back soon.</p>
      ) : (
        <ul className="product-list">
          {sorted.map((product) => (
            <li key={product.id}>
              <ProductCard
                product={product}
                quantity={quantityByProduct.get(product.id) ?? 0}
                onQuantityChange={(quantity) => setQuantity(product.id, quantity)}
                highlight={justUnavailable.has(product.id)}
              />
            </li>
          ))}
        </ul>
      )}

      <div className={`cart-bar ${cartCount > 0 ? 'cart-bar--visible' : ''}`} aria-hidden={cartCount === 0}>
        <div className="cart-bar__info">
          <strong>Cart ({cartCount})</strong>
          <span>{formatMoney(cartTotal)}</span>
        </div>
        <Link to="/cart" className="btn btn-primary" tabIndex={cartCount === 0 ? -1 : 0}>
          View cart
        </Link>
      </div>
    </div>
  )
}
