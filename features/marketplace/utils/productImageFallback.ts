import type { SyntheticEvent } from "react";

export const FALLBACK_PRODUCT_IMAGE = "/assets/images/no-cover.svg";

export const handleProductImageError = (
  event: SyntheticEvent<HTMLImageElement>
) => {
  if (!event.currentTarget.src.endsWith(FALLBACK_PRODUCT_IMAGE)) {
    event.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
  }
};
