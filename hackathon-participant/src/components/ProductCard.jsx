import QuantityStepper from './QuantityStepper'
import { formatMoney } from '../lib/format'

export default function ProductCard({ product, quantity = 0, onQuantityChange, highlight = false }) {
  const unavailable = !product.available

  const classes = [
    'product-card',
    unavailable ? 'product-card--out' : '',
    highlight ? 'product-card--flash' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <article className={classes}>
      <div className="product-card__thumb">
        {product.image_url ? (
          <img
            src={product.image_url}
            alt=""
            loading="lazy"
            decoding="async"
            onError={(event) => {
              event.currentTarget.style.display = 'none'
            }}
          />
        ) : (
          <span className="product-card__fallback" aria-hidden="true">
            {product.name.charAt(0).toUpperCase()}
          </span>
        )}
      </div>

      <div className="product-card__body">
        <h3 className="product-card__name">{product.name}</h3>
        {product.description && <p className="product-card__desc">{product.description}</p>}

        <div className="product-card__foot">
          <span className="product-card__price">{formatMoney(product.price)}</span>
          {unavailable ? (
            <span className="badge badge--danger">Out of stock</span>
          ) : quantity > 0 ? (
            <QuantityStepper quantity={quantity} onChange={onQuantityChange} />
          ) : (
            <button type="button" className="btn btn-add" onClick={() => onQuantityChange(1)}>
              Add
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
