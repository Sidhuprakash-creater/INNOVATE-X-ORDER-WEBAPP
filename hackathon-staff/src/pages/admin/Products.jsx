import { useState } from 'react'
import { useRealtimeProducts } from '../../hooks/useRealtimeProducts'
import { productService } from '../../services/productService'
import { useAuth } from '../../lib/auth'
import PageHeader from '../../components/PageHeader'
import ProductToggle from '../../components/ProductToggle'
import ProductForm from '../../components/ProductForm'
import Loading from '../../components/Loading'
import ErrorMessage from '../../components/ErrorMessage'
import { LiveStatus } from '../../components/StatusBadge'
import { formatMoney } from '../../lib/format'

export default function AdminProducts() {
  // Route guard + RLS: only admins can write products.
  const { profile } = useAuth()
  const { data, loading, error, stale, live, refetch, setData } = useRealtimeProducts()
  const [editing, setEditing] = useState(null) // 'new' | product | null
  const [busyIds, setBusyIds] = useState(() => new Set())
  const [notice, setNotice] = useState(null)

  const canEdit = profile?.role === 'admin'

  const setBusy = (id, on) =>
    setBusyIds((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  /** One click flips availability; the UI updates at once and rolls back on failure. */
  const toggle = async (product) => {
    const next = !product.available
    setBusy(product.id, true)
    setNotice(null)
    setData((list) => (list ? list.map((item) => (item.id === product.id ? { ...item, available: next } : item)) : list))

    const { error } = await productService.update(product.id, { available: next })
    setBusy(product.id, false)
    if (error) {
      setData((list) => (list ? list.map((item) => (item.id === product.id ? { ...item, available: product.available } : item)) : list))
      setNotice(`Could not update ${product.name}. ${error.message}`)
      return
    }
    refetch(true) // pick up updated_at even if Realtime is down
  }

  /** Permanently delete a product after confirmation. */
  const remove = async (product) => {
    if (!window.confirm(`Delete "${product.name}"? It will be removed for all participants immediately.`)) return
    setBusy(product.id, true)
    setNotice(null)
    const snapshot = data
    setData((list) => (list ? list.filter((item) => item.id !== product.id) : list))

    const { data: deleted, error } = await productService.remove(product.id)
    setBusy(product.id, false)
    if (error || !deleted || deleted.length === 0) {
      setData(snapshot)
      const hint =
        !error || error.code === '23503'
          ? ' Run supabase/migrations/0004_volunteer_assignment.sql in Supabase SQL Editor to enable product deletion.'
          : ''
      setNotice(`Could not delete ${product.name}. ${error?.message || 'Blocked by database permissions.'}${hint}`)
      return
    }
    refetch(true)
  }

  const products = data ?? []

  return (
    <section className="page">
      <PageHeader title="Products" subtitle="Flip a switch to take a snack off the menu — participants see it instantly.">
        <LiveStatus live={live} />
        {canEdit && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
            Add product
          </button>
        )}
      </PageHeader>

      {notice && (
        <div className="notice notice--danger" role="alert">
          {notice}
        </div>
      )}
      {stale && <div className="notice">Live updates are reconnecting — showing the latest loaded data.</div>}

      {error ? (
        <ErrorMessage message={error} onRetry={() => refetch()} />
      ) : data === null ? (
        <Loading />
      ) : products.length === 0 ? (
        <div className="empty">
          <p>No products yet.</p>
          {canEdit && (
            <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
              Add your first product
            </button>
          )}
        </div>
      ) : (
        <ul className={`product-admin ${loading ? 'is-refreshing' : ''}`}>
          {products.map((product) => (
            <li key={product.id} className={`product-admin__row ${product.available ? '' : 'product-admin__row--out'}`}>
              <div className="product-admin__thumb" aria-hidden="true">
                {product.image_url ? (
                  <img src={product.image_url} alt="" loading="lazy" decoding="async" onError={(event) => (event.currentTarget.style.display = 'none')} />
                ) : (
                  product.name.charAt(0).toUpperCase()
                )}
              </div>
              <div className="product-admin__info">
                <strong>{product.name}</strong>
                <span className="muted">{product.description || '—'}</span>
              </div>
              <span className="product-admin__price">{formatMoney(product.price)}</span>
              <div className="product-admin__actions">
                <span className={`badge ${product.available ? 'badge--success' : 'badge--danger'}`}>
                  {product.available ? 'Available' : 'Out of stock'}
                </span>
                <ProductToggle available={product.available} disabled={!canEdit || busyIds.has(product.id)} onChange={() => toggle(product)} />
                <button type="button" className="btn btn-ghost btn-sm" disabled={!canEdit || busyIds.has(product.id)} onClick={() => setEditing(product)}>
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: 'var(--danger)' }}
                  disabled={!canEdit || busyIds.has(product.id)}
                  onClick={() => remove(product)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <ProductForm
          product={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            refetch(true)
          }}
        />
      )}
    </section>
  )
}
