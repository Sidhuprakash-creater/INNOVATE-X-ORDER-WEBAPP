import { useEffect, useState } from 'react'
import { productService } from '../services/productService'

const initialForm = (product) => ({
  name: product?.name ?? '',
  description: product?.description ?? '',
  price: product?.price ?? '',
  image_url: product?.image_url ?? '',
  available: product?.available ?? true,
})

/** Add / edit product dialog. `product` is null when adding. */
export default function ProductForm({ product, onClose, onSaved }) {
  const editing = Boolean(product?.id)
  const [form, setForm] = useState(() => initialForm(product))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState(null)
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState(product?.image_url ?? '')
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const update = (event) => {
    const { name, value, type, checked } = event.target
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const pickImage = (event) => {
    const file = event.target.files?.[0]
    setImageFile(null)
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setErrors((prev) => ({ ...prev, image_url: 'Choose an image file (jpg, png, webp…).' }))
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrors((prev) => ({ ...prev, image_url: 'Image is too large (max 5 MB).' }))
      return
    }
    setErrors((prev) => ({ ...prev, image_url: undefined }))
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
  }

  // Upload the picked file (if any) and return the final image URL.
  const resolveImageUrl = async () => {
    if (!imageFile) return form.image_url.trim()
    setUploading(true)
    const { data, error } = await productService.uploadImage(imageFile)
    setUploading(false)
    if (error) throw error
    return data.publicUrl
  }

  const submit = async (event) => {
    event.preventDefault()
    const price = Number(form.price)

    const found = {}
    if (!form.name.trim()) found.name = 'Name is required.'
    if (form.name.trim().length > 80) found.name = 'Name is too long (max 80 characters).'
    if (form.price === '' || !Number.isFinite(price) || price < 0) found.price = 'Enter a valid price (0 or more).'
    const typedUrl = form.image_url.trim()
    if (!imageFile && typedUrl && !/^https?:\/\/\S+$/i.test(typedUrl)) {
      found.image_url = 'Enter a full http(s) URL, or leave it blank.'
    }
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSaving(true)
    setFailure(null)
    try {
      const imageUrl = await resolveImageUrl()
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        price: Math.round(price * 100) / 100,
        image_url: imageUrl || null,
        available: form.available,
      }
      const { error } = editing ? await productService.update(product.id, payload) : await productService.create(payload)
      if (error) {
        setFailure(error.message)
        return
      }
      onSaved()
    } catch (uploadError) {
      setFailure(uploadError.message || 'Could not upload the image.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={editing ? 'Edit product' : 'Add product'}>
      <div className="modal__backdrop" onClick={onClose} />
      <form className="modal__card" onSubmit={submit} noValidate>
        <h2>{editing ? 'Edit product' : 'Add product'}</h2>

        <label className="field">
          <span className="field__label">Name</span>
          <input name="name" className={`input ${errors.name ? 'input--error' : ''}`} value={form.name} onChange={update} maxLength={80} />
          {errors.name && <span className="field__error">{errors.name}</span>}
        </label>

        <label className="field">
          <span className="field__label">Description</span>
          <input name="description" className="input" value={form.description} onChange={update} maxLength={200} />
        </label>

        <div className="modal__row">
          <label className="field">
            <span className="field__label">Price (₹)</span>
            <input
              name="price"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              className={`input ${errors.price ? 'input--error' : ''}`}
              value={form.price}
              onChange={update}
            />
            {errors.price && <span className="field__error">{errors.price}</span>}
          </label>

          <label className="field field--checkbox">
            <span className="field__label">Available</span>
            <span className="checkbox">
              <input name="available" type="checkbox" checked={form.available} onChange={update} />
              <span>{form.available ? 'Yes' : 'No (out of stock)'}</span>
            </span>
          </label>
        </div>

        <label className="field">
          <span className="field__label">Photo (optional)</span>
          <input name="image_file" type="file" accept="image/*" className="input" onChange={pickImage} />
          {imagePreview && (
            <img
              src={imagePreview}
              alt="Preview"
              style={{ marginTop: 8, maxWidth: '100%', maxHeight: 140, borderRadius: 8, objectFit: 'cover' }}
            />
          )}
          {errors.image_url && <span className="field__error">{errors.image_url}</span>}
        </label>

        <label className="field">
          <span className="field__label">…or paste an image URL</span>
          <input
            name="image_url"
            type="url"
            className={`input ${errors.image_url ? 'input--error' : ''}`}
            value={form.image_url}
            onChange={(event) => {
              setImageFile(null)
              setImagePreview(event.target.value)
              update(event)
            }}
            placeholder="https://…/sandwich.jpg"
          />
          {errors.image_url && <span className="field__error">{errors.image_url}</span>}
        </label>

        {failure && (
          <p className="form-error" role="alert">
            Could not save. {failure}
          </p>
        )}

        <div className="modal__actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add product'}
          </button>
        </div>
      </form>
    </div>
  )
}
