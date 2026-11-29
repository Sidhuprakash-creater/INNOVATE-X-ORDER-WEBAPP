import QuantityStepper from './QuantityStepper'
import { useApp } from '../context/AppContext'
import { formatMoney } from '../lib/format'

/** Cart lines with totals. In editable mode the stepper changes quantities (0 removes). */
export default function Cart({ editable = false, onQuantityChange }) {
  const { cartItems, cartTotal, unavailableItems } = useApp()

  if (cartItems.length === 0) return <p className="empty">Your cart is empty.</p>

  return (
    <div className="cart">
      <ul className="cart__list">
        {cartItems.map(({ product, quantity, lineTotal: amount, available }) => (
          <li key={product.id} className={`cart__line ${available ? '' : 'cart__line--out'}`}>
            <div className="cart__info">
              <span className="cart__name">{product.name}</span>
              <span className="cart__unit">{formatMoney(product.price)} each</span>
            </div>
            {editable ? (
              <QuantityStepper quantity={quantity} onChange={(next) => onQuantityChange(product.id, next)} />
            ) : (
              <span className="cart__qty">× {quantity}</span>
            )}
            <span className="cart__line-total">{available ? formatMoney(amount) : '—'}</span>
          </li>
        ))}
      </ul>

      {unavailableItems.length > 0 && (
        <p className="cart__warning" role="alert">
          Sorry, {unavailableItems.map((item) => item.product.name).join(', ')} just went out of stock.
          {editable ? ' Remove to continue.' : ''}
        </p>
      )}

      <div className="cart__total">
        <span>Total</span>
        <strong>{formatMoney(cartTotal)}</strong>
      </div>
    </div>
  )
}
