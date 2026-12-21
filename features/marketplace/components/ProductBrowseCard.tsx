import { useAuth } from "@/contexts/AuthContext";
import { apiClient } from "@/lib/api-client";
import {
  Heart
} from "@/shared/icons";
import { Product } from "@/shared/types";
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { PRODUCT_CONDITIONS } from "../constants/marketplaceConstants";
import { hasTag, URGENT_TAG } from "../utils/listingTags";
import {
  formatProductLocation,
  formatProductPrice,
  isJustListed,
} from "../utils/productFormatting";
import {
  FALLBACK_PRODUCT_IMAGE,
  handleProductImageError,
} from "../utils/productImageFallback";

interface ProductBrowseCardProps {
  product: Product;
  onView: (productId: string) => void;
  handleUnsave?: () => void;
}

const ProductBrowseCard: React.FC<ProductBrowseCardProps> = ({
  product,
  onView,
  handleUnsave,
}) => {
  const [isSaved, setIsSaved] = useState<boolean>(Boolean(product.is_saved));
  const mainImage = product.images?.[0] || FALLBACK_PRODUCT_IMAGE;
  const location = formatProductLocation(product);
  const conditionLabel =
    PRODUCT_CONDITIONS.find((item) => item.value === product.condition)?.label ||
    product.condition;
  const isPending = !product.is_available && product.stock_quantity > 0;
  const isSold = product.stock_quantity === 0;
  const justListed = isJustListed(product.created_at);
  const isUrgent = hasTag(product.tags, URGENT_TAG);
  const showStatusOverlay = isSold || isPending;
  const { user } = useAuth();

  useEffect(() => {
    setIsSaved(Boolean(product.is_saved));
  }, [product.id, product.is_saved]);


  const handleSave = async () => {
    if (!user) {
      toast.error("Please sign in to save products");
      return;
    }

    try {
      const res = await apiClient.post<{ saved: boolean }>(
        `/api/marketplace/${product.id}/save`
      );
      setIsSaved(res.saved);
      toast.success(res.saved ? "Added to saved items" : "Removed from saved items");
    } catch {
      toast.error("Failed to update saved status");
    }
  };

  const handleUnsaveClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (handleUnsave) {
      void handleUnsave();
      return;
    }
    void handleSave();
  };


  return (
    <article
      className="group cursor-pointer overflow-hidden rounded-2xl border border-border-subtle bg-surface transition-colors duration-200 hover:border-border hover:bg-surface-hover"
      onClick={() => onView(product.id)}
      aria-label={`${product.title} - ${formatProductPrice(product)}`}
    >
      <div className="relative aspect-square overflow-hidden bg-surface-secondary">
        <img
          src={mainImage}
          alt={product.title}
          loading="lazy"
          onError={handleProductImageError}
          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
        />
        <button
          type="button"
          onClick={handleUnsaveClick}
          className={`absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full border transition-colors active:scale-95 ${isSaved
              ? "border-primary-600 bg-primary-600 text-white"
              : "border-border-subtle bg-surface/95 text-content hover:bg-surface"
            }`}
          aria-label={isSaved ? "Unsave" : "Save"}
        >
          <Heart className={`w-4 h-4 ${isSaved ? "fill-current" : ""}`} />
        </button>

        {!showStatusOverlay && (
          <div className="absolute top-2 left-2 flex flex-col items-start gap-1 z-10">
            {justListed && (
              <span className="rounded-full border border-border-subtle bg-surface/95 px-2 py-1 text-[10px] font-semibold text-content">
                Just listed
              </span>
            )}
            {product.is_featured && (
              <span className="rounded-full bg-primary-600 px-2 py-1 text-[10px] font-semibold text-white">
                Featured
              </span>
            )}
            {isUrgent && (
              <span className="rounded-full bg-red-600 px-2 py-1 text-[10px] font-semibold text-white">
                Urgent
              </span>
            )}
          </div>
        )}

        {showStatusOverlay && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <span className="bg-surface text-content text-xs font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
              {isSold ? "Sold" : "Pending"}
            </span>
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-1.5 px-3 py-3">
        <p className="truncate text-base font-bold leading-tight text-content">
          {formatProductPrice(product)}
        </p>
        <h3 className="line-clamp-2 text-sm leading-snug text-content">
          {product.title}
        </h3>
        {location && (
          <p className="truncate text-xs text-content-secondary">{location}</p>
        )}
        {conditionLabel && (
          <p className="truncate text-xs text-content-tertiary">{conditionLabel}</p>
        )}
      </div>
    </article>
  );
};

export default ProductBrowseCard;
