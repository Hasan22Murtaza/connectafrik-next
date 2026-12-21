import { useAuth } from '@/contexts/AuthContext'
import { confirmDelivery } from '@/features/marketplace/services/commissionService'
import { AlertCircle, CheckCircle, Package, X } from '@/shared/icons'
import React, { useState } from 'react'
import toast from 'react-hot-toast'

interface ConfirmDeliveryModalProps {
  orderId: string
  orderNumber: string
  productTitle: string
  sellerName: string
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
}

const ConfirmDeliveryModal: React.FC<ConfirmDeliveryModalProps> = ({
  orderId,
  orderNumber,
  productTitle,
  sellerName,
  isOpen,
  onClose,
  onSuccess
}) => {
  const { user } = useAuth()
  const [trackingNumber, setTrackingNumber] = useState('')
  const [isConfirming, setIsConfirming] = useState(false)
  const [confirmed, setConfirmed] = useState(false)

  if (!isOpen || !user) return null

  const handleConfirm = async () => {
    setIsConfirming(true)
    try {
      const result = await confirmDelivery(
        orderId,
        user.id,
        trackingNumber || undefined
      )

      if (result.success) {
        setConfirmed(true)
        const message =
          (result as { message?: string }).message ||
          'Delivery confirmed! Seller will receive payment after the hold period.'
        toast.success(message)
        setTimeout(() => {
          onSuccess()
          onClose()
        }, 2000)
      }
    } catch (error) {
      console.error('Error confirming delivery:', error)
      toast.error('Failed to confirm delivery. Please try again.')
    } finally {
      setIsConfirming(false)
    }
  }

  const handleClose = () => {
    if (!isConfirming) {
      setConfirmed(false)
      setTrackingNumber('')
      onClose()
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={handleClose}>
      <div className="mx-auto w-full max-w-xl overflow-hidden rounded-2xl border border-border-subtle bg-surface" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="border-b border-border px-6 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Package className="w-5 h-5 text-primary-600" />
            <h2 className="text-xl font-semibold text-content">Confirm Delivery</h2>
          </div>
          <button
            onClick={handleClose}
            disabled={isConfirming}
            className="text-content-tertiary hover:text-content-secondary transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {!confirmed ? (
            <>
              {/* Order Info */}
              <div className=" rounded-lg p-4 mb-6">
                <div className="space-y-2 text-sm">
                  <div>
                    <span className="text-content-secondary">Order #</span>
                    <span className="ml-2 font-medium text-content">{orderNumber}</span>
                  </div>
                  <div>
                    <span className="text-content-secondary">Product:</span>
                    <span className="ml-2 font-medium text-content">{productTitle}</span>
                  </div>
                  <div>
                    <span className="text-content-secondary">Seller:</span>
                    <span className="ml-2 font-medium text-content">{sellerName}</span>
                  </div>
                </div>
              </div>

              {/* Warning */}
              <div className="mb-6 rounded-xl border border-yellow-200 bg-yellow-50 p-4 dark:border-yellow-800 dark:bg-yellow-950/30">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-yellow-600 dark:text-yellow-300" />
                  <div>
                    <p className="mb-1 text-sm font-medium text-yellow-900 dark:text-yellow-200">
                      Important: Only confirm if you received your order
                    </p>
                    <p className="text-xs text-yellow-700 dark:text-yellow-300">
                      Confirming delivery will release payment to the seller. This action cannot be undone.
                    </p>
                  </div>
                </div>
              </div>

              {/* Tracking Number (Optional) */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-content mb-2">
                  Tracking Number (Optional)
                </label>
                <input
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="Enter tracking number if available"
                  disabled={isConfirming}
                  className="w-full px-4 py-2 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              {/* Confirmation Checklist */}
              <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30">
                <p className="mb-2 text-sm font-medium text-blue-900 dark:text-blue-200">Before confirming:</p>
                <ul className="space-y-1 text-xs text-blue-700 dark:text-blue-300">
                  <li className="flex items-start gap-2">
                    <span className="mt-0.5">✓</span>
                    <span>I have physically received the product</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-0.5">✓</span>
                    <span>The product matches the description and is in good condition</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-0.5">✓</span>
                    <span>I am satisfied with this order</span>
                  </li>
                </ul>
              </div>

              {/* Action Buttons */}
              <div className="flex space-x-3">
                <button
                  onClick={handleClose}
                  disabled={isConfirming}
                  className="flex-1 px-6 py-3 border border-border rounded-lg text-content font-medium hover:bg-surface-hover transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirm}
                  disabled={isConfirming}
                  className="flex-1 px-6 py-3 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isConfirming ? (
                    <>
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Confirming...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-5 h-5" />
                      <span>Confirm Delivery</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            /* Success State */
            <div className="text-center py-8">
              <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-500/15">
                <CheckCircle className="h-8 w-8 text-green-600 dark:text-green-300" />
              </div>
              <h3 className="text-xl font-semibold text-content mb-2">
                Delivery Confirmed!
              </h3>
              <p className="text-content-secondary mb-1">
                Payment is being processed and will be released to the seller.
              </p>
              <p className="text-sm text-content-secondary">
                Thank you for shopping on CribsTalk!
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default ConfirmDeliveryModal
