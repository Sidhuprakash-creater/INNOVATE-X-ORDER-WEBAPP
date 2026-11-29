import { Link } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import Cart from '../components/Cart'

export default function CartPage() {
  const { cartCount, unavailableItems, setQuantity } = useApp()
  const blocked = unavailableItems.length > 0

  if (cartCount === 0) {
    return (
      <div className="page page--narrow">
        <h1>Your order</h1>
        <div className="empty">
          <p>Your cart is empty.</p>
          <Link to="/products" className="btn btn-primary">
            Browse snacks
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="page page--narrow">
      <h1>Your order</h1>
      <Cart editable onQuantityChange={setQuantity} />
      <Link
        to="/checkout"
        className="btn btn-primary btn-block btn-lg"
        aria-disabled={blocked}
        onClick={(event) => blocked && event.preventDefault()}
      >
        Continue
      </Link>
    </div>
  )
}
