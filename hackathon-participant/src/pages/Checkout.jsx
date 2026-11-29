import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import Cart from '../components/Cart'
import ErrorMessage from '../components/ErrorMessage'
import { formatMoney, formatPhone, uuid } from '../lib/format'
import { recordPlacedOrder } from '../lib/session'
import { PAYMENT_METHODS, isValidPaymentMethod } from '../lib/payment'
import { productService } from '../services/productService'
import { orderService, explainOrderError } from '../services/orderService'

export default function Checkout() {
  const { participant, availableItems, unavailableItems, cartTotal, clearCart, refetch } = useApp()
  const navigate = useNavigate()

  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [submitting, setSubmitting] = useState(false)
  const [failure, setFailure] = useState(null)

  // Stable for the lifetime of this checkout attempt: a retry after a lost
  // response re-sends the same id and the database returns the first order.
  const requestId = useRef(uuid())

  const blocked = availableItems.length === 0 || unavailableItems.length > 0

  const placeOrder = async (event) => {
    event.preventDefault()
    if (submitting || blocked || !participant) return

    setSubmitting(true)
    setFailure(null)
    try {
      // 1. Revalidate availability right before ordering. The database checks
      //    again atomically, so this only produces a friendlier message.
      const { data: stock, error: stockError } = await productService.getAvailability(
        availableItems.map((item) => item.productId),
      )
      if (stockError) throw stockError

      const out = new Set((stock ?? []).filter((product) => !product.available).map((product) => product.id))
      if (out.size > 0) {
        refetch(true)
        const names = availableItems.filter((item) => out.has(item.productId)).map((item) => item.product.name)
        setFailure({
          message: `Sorry, ${names.join(', ')} just went out of stock. Remove ${names.length === 1 ? 'it' : 'them'} from your cart to continue.`,
          backToCart: true,
        })
        return
      }

      // 2. Create the order. Prices come from the database, not from here.
      const { data: order, error } = await orderService.createOrder({
        requestId: requestId.current,
        participant,
        paymentMethod,
        items: availableItems,
      })
      if (error) throw error

      clearCart()
      recordPlacedOrder(order.id, participant.teamId)
      navigate(`/order/${order.id}`, { replace: true })
    } catch (error) {
      const explained = explainOrderError(error)
      setFailure({ message: explained.message, backToCart: explained.outOfStock })
      if (explained.outOfStock) refetch(true)
    } finally {
      setSubmitting(false)
    }
  }

  if (!participant || availableItems.length === 0) {
    return (
      <div className="page page--narrow">
        <h1>Checkout</h1>
        <div className="empty">
          <p>{unavailableItems.length > 0 ? 'Everything in your cart just went out of stock.' : 'Your cart is empty.'}</p>
          <Link to="/products" className="btn btn-primary">
            Browse snacks
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="page page--narrow">
      <h1>Checkout</h1>

      <section className="panel">
        <div className="panel__head">
          <h2>Deliver to</h2>
          <Link to="/" className="link">
            Edit
          </Link>
        </div>
        <dl className="details">
          <div>
            <dt>Team</dt>
            <dd>
              {participant.teamId} · {participant.leaderName}
            </dd>
          </div>
          <div>
            <dt>Table</dt>
            <dd>{participant.tableNumber}</dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd>{formatPhone(participant.phone)}</dd>
          </div>
        </dl>
      </section>

      <section className="panel">
        <div className="panel__head">
          <h2>Your order</h2>
          <Link to="/cart" className="link">
            Edit
          </Link>
        </div>
        <Cart />
      </section>

      <form onSubmit={placeOrder} noValidate>
        <section className="panel">
          <h2 className="panel__title">Payment method</h2>
          <div className="payment" role="radiogroup" aria-label="Payment method">
            {PAYMENT_METHODS.map((method) => (
              <label key={method.id} className={`payment__option ${paymentMethod === method.id ? 'payment__option--active' : ''}`}>
                <input
                  type="radio"
                  name="payment"
                  value={method.id}
                  checked={paymentMethod === method.id}
                  onChange={() => setPaymentMethod(method.id)}
                  disabled={submitting}
                />
                <span className="payment__radio" aria-hidden="true" />
                <span className="payment__text">
                  <strong>{method.label}</strong>
                  <small>{method.hint}</small>
                </span>
              </label>
            ))}
          </div>
        </section>

        {failure && (
          <ErrorMessage title="Order not placed" message={failure.message}>
            {failure.backToCart && (
              <Link to="/cart" className="btn btn-ghost">
                Back to cart
              </Link>
            )}
            {!failure.backToCart && (
              <button type="submit" className="btn btn-primary">
                Try again
              </button>
            )}
          </ErrorMessage>
        )}

        <div className="checkout__total">
          <span>Total</span>
          <strong>{formatMoney(cartTotal)}</strong>
        </div>

        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting || blocked || !isValidPaymentMethod(paymentMethod)}>
          {submitting ? 'Placing order…' : `Place order · ${formatMoney(cartTotal)}`}
        </button>
        {unavailableItems.length > 0 && (
          <p className="hint">
            Remove out-of-stock items from your cart to continue. <Link to="/cart">Back to cart</Link>
          </p>
        )}
      </form>
    </div>
  )
}
