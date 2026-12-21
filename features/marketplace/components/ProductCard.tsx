import React from 'react'
import { MapPin, Bookmark, Eye, Package, MessageCircle, Share2 } from '@/shared/icons'
import { Product } from '@/shared/types'
import {
  FALLBACK_PRODUCT_IMAGE,
  handleProductImageError,
} from '@/features/marketplace/utils/productImageFallback'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'react-hot-toast'
import { useAuth } from '@/contexts/AuthContext'

interface ProductCardProps {
  product: Product
  onSave?: (productId: string) => void
  onView: (productId: string) => void
  onPurchaseSuccess?: () => void
}

const ProductCard: React.FC<ProductCardProps> = ({ product, onSave, onView }) => {
  const { user } = useAuth()

  const getCurrencySymbol = (currency: string) => {
    const symbols: Record<string, string> = {
      USD: '$',
      GHS: '₵',
      NGN: '₦',
      KES: 'KSh',
      ZAR: 'R',
      XOF: 'CFA',
      XAF: 'FCFA'
    }
    return symbols[currency] || currency
  }

  const getConditionColor = (condition: string) => {
    const colors: Record<string, string> = {
      'new': 'bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300',
      'like-new': 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
      'good': 'bg-yellow-100 text-yellow-700 dark:bg-yellow-500/15 dark:text-yellow-300',
      'fair': 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300',
      'for-parts': 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
    }
    return colors[condition] || 'bg-surface-secondary text-content'
  }

  const handleShareProduct = async (e: React.MouseEvent) => {
    e.stopPropagation()

    const shareUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/marketplace/${product.id}`
    const shareText = `Check out this product: ${product.title} - ${getCurrencySymbol(product.currency)}${product.price.toLocaleString()}`

    // Try native share API first (mobile)
    if (navigator.share) {
      try {
        await navigator.share({
          title: product.title,
          text: shareText,
          url: shareUrl
        })
        toast.success('Product shared!')
      } catch (error) {
        // User cancelled or share failed
        if ((error as Error).name !== 'AbortError') {
          console.error('Error sharing:', error)
        }
      }
    } else {
      // Fallback: copy to clipboard
      try {
        await navigator.clipboard.writeText(shareUrl)
        toast.success('Product link copied to clipboard!')
      } catch (error) {
        console.error('Error copying to clipboard:', error)
        toast.error('Failed to copy link')
      }
    }
  }

  const mainImage = product.images?.[0] || FALLBACK_PRODUCT_IMAGE
  const isOutOfStock = product.stock_quantity === 0
  const isUnavailable = !product.is_available
  const isOwnProduct = user?.id === product.seller?.id

  return (
    <div
      className="group cursor-pointer overflow-hidden rounded-2xl border border-border-subtle bg-surface transition-colors duration-200 hover:border-border hover:bg-surface-hover focus-within:ring-2 focus-within:ring-primary-500"
      onClick={() => onView(product.id)}
      role="article"
      aria-label={`${product.title} - ${getCurrencySymbol(product.currency)}${product.price.toLocaleString()}`}
    >
      {/* Product Image */}
      <div className="relative h-48 overflow-hidden bg-surface-secondary">
        <img
          src={mainImage}
          alt={product.title}
          loading="lazy"
          onError={handleProductImageError}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        />

        {/* Featured Badge */}
        {product.is_featured && (
          <div className="absolute top-2 left-2 bg-yellow-400 text-yellow-900 px-2 py-1 rounded-full text-xs font-bold flex items-center space-x-1">
            <span>⭐</span>
            <span>Featured</span>
          </div>
        )}

        {/* Save Button */}
        {onSave && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              onSave(product.id)
            }}
            className={`absolute right-2 top-2 rounded-full border border-border-subtle p-2 transition-colors ${
              product.is_saved
                ? 'bg-primary-600 text-white'
                : 'bg-surface text-content-secondary transition-colors hover:bg-surface-hover hover:text-content'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${product.is_saved ? 'fill-current' : ''}`} />
          </button>
        )}

        {/* Condition Badge */}
        <div className={`absolute top-2 left-2 px-2 py-1 rounded text-xs font-medium ${getConditionColor(product.condition)}`}>
          {product.condition === 'like-new'
            ? 'Like New'
            : product.condition === 'for-parts'
              ? 'For Parts'
              : product.condition.charAt(0).toUpperCase() + product.condition.slice(1)}
        </div>

        {/* Stock Status */}
        {isOutOfStock && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <span className="bg-red-500 text-white px-4 py-2 rounded-lg font-semibold">SOLD OUT</span>
          </div>
       )}

        {/* Unavailable Status */}
        {!isOutOfStock && isUnavailable && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <span className="bg-red-500 text-white px-4 py-2 rounded-lg font-semibold">UNAVAILABLE</span>
          </div>
        )} 

        {/* Share Button */}
        <button
          onClick={handleShareProduct}
          className="absolute right-2 top-12 rounded-full border border-border-subtle bg-surface p-2 text-content-secondary transition-colors hover:bg-surface-hover hover:text-content"
          aria-label="Share product"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Product Details */}
      <div className="p-4">
        {/* Title */}
        <div className='pb-1'>
        <h3 className="text-lg font-semibold text-content line-clamp-1 hover:underline transition-colors">
          {product.title}
        </h3>
          <span className="text-xs text-content-tertiary">
              {formatDistanceToNow(new Date(product.created_at), { addSuffix: true })}
          </span>
          </div>

        {/* Price */}
        <div className="flex items-center justify-between mb-3">
          <div>
            <span className="text-2xl font-bold text-primary-600">
              {getCurrencySymbol(product.currency)}{product.price.toLocaleString()}
            </span>
            <span className="text-sm text-content-secondary ml-1">{product.currency}</span>
          </div>
          {product.stock_quantity > 0 && product.stock_quantity <= 5 && (
            <div className="flex items-center space-x-1 text-xs text-orange-600">
              <Package className="w-3 h-3" />
              <span>Only {product.stock_quantity} left</span>
            </div>
          )}
        </div>

        {/* Location & Stats */}
        <div className="flex items-center space-x-2 text-xs text-content-secondary mb-3">
          {product.location && (
            <div className="flex items-center space-x-1">
              <MapPin className="w-3 h-3" />
              <span>{product.location}, {product.country}</span>
            </div>
          )}
          <div className="flex items-center space-x-3">
            <div className="flex items-center space-x-1">
              <Eye className="w-3 h-3" />
              <span>{product.views_count}</span>
            </div>
            {product.saves_count > 0 && (
              <div className="flex items-center space-x-1">
                <Bookmark className="w-3 h-3" />
                <span>{product.saves_count}</span>
              </div>
            )}
          </div>
        </div>

     

       

        {/* Action Buttons */}
        <div className="flex gap-4  justify-between items-center border-t border-border-subtle pt-2">
           {/* Seller Info */}
        {product.seller && (
          <div className="flex items-center justify-between ">
            <div className="flex items-center space-x-2">
              {product.seller.avatar_url ? (
                <div className="w-8 h-8 rounded-full bg-surface-tertiary flex items-center justify-center overflow-hidden">
                <img
                  src={product.seller.avatar_url}
                  alt={product.seller.full_name}
                  className="w-full h-full rounded-full object-cover bg-surface-tertiary"
                />
              </div>
              ) : (
                <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center">
                  <span className="text-xs font-medium text-primary-600">
                    {product.seller.full_name.charAt(0)}
                  </span>
                </div>
              )}
              <span className="text-xs text-content font-semibold truncate w-20">{product.seller.full_name}</span>
            </div>
          
          </div>
        )}
          <button
            onClick={(e) => {
              e.stopPropagation()
              onView(product.id)
            }}
            className="py-2 px-3 rounded-lg flex items-center justify-center space-x-1 transition-colors text-sm bg-primary-600 text-white hover:bg-primary-700"
            aria-label={isOwnProduct ? 'Your listing' : 'View listing'}
          >
            <MessageCircle className="w-4 h-4" />
            <span>{isOwnProduct ? 'Your listing' : 'Message'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default ProductCard
