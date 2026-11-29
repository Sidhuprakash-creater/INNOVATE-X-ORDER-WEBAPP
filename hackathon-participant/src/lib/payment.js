/**
 * Payment layer.
 *
 * Nothing is charged when the order is placed. The order is stored with
 * payment_method as chosen and payment_status = "unpaid"; the volunteer
 * collects cash / UPI at the table. No UPI payment is ever reported as
 * successful here because no gateway verifies it.
 *
 * To add a real gateway later: implement `initiatePayment()` (create a payment
 * intent, open the gateway, verify the webhook) and return a verified status
 * from it instead of "unpaid". Nothing else in the app needs to change.
 */
export const PAYMENT_METHODS = [
  { id: 'cash', label: 'Cash', hint: 'Pay the volunteer when your order arrives.' },
  { id: 'upi', label: 'UPI', hint: 'Scan and pay when your order arrives. Nothing is charged now.' },
]

export function getPaymentMethod(id) {
  return PAYMENT_METHODS.find((method) => method.id === id)
}

export function isValidPaymentMethod(id) {
  return Boolean(getPaymentMethod(id))
}

export async function initiatePayment() {
  return { status: 'unpaid' }
}
