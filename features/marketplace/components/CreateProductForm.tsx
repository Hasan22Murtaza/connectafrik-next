"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
} from "@/shared/icons";
import { useAuth } from "@/contexts/AuthContext";
import {
  getSubcategoriesForCategory,
  PRODUCT_CATEGORIES,
  PRODUCT_CONDITIONS,
} from "@/features/marketplace/constants/marketplaceConstants";
import { getCurrencyForCountry } from "@/features/marketplace/utils/countryCurrency";
import {
  CONTACT_CHAT_TAG,
  CONTACT_EMAIL_TAG,
  CONTACT_PHONE_TAG,
  DELIVERY_TAG,
  hasTag,
  PICKUP_TAG,
  stripReservedListingTags,
  URGENT_TAG,
} from "@/features/marketplace/utils/listingTags";
import MarketplaceLocationPicker from "@/features/marketplace/components/MarketplaceLocationPicker";
import { apiClient } from "@/lib/api-client";
import { useImageUpload } from "@/shared/hooks/useImageUpload";
import { useProfile } from "@/shared/hooks/useProfile";
import { Product } from "@/shared/types";
import {
  emptyProfileLocation,
  profileLocationFromDb,
  type ProfileLocationValue,
} from "@/shared/types/location";
import { CreateListingFormShimmer } from "@/shared/components/ui/ShimmerLoaders";
import toast from "react-hot-toast";
import Link from "next/link";
import { ArrowDown, Check, ChevronDown } from "lucide-react";
import { FaAngleDoubleDown, FaAngleDown } from "react-icons/fa";

const initialFormData = {
  title: "",
  description: "",
  price: "",
  currency: "USD" as Product["currency"],
  category: PRODUCT_CATEGORIES[0]?.value || "miscellaneous",
  subcategory: "",
  condition: "new",
  country: "",
  tags: "",
  stock_quantity: "1",
  pickupOnly: true,
  deliveryAvailable: false,
  urgentSale: false,
  featuredListing: false,
  contactChat: true,
  contactEmail: false,
  contactPhone: false,
  contactPhoneNumber: "",
};

function formDataFromProduct(product: Product) {
  const tags = Array.isArray(product.tags) ? product.tags : [];
  const userTags = stripReservedListingTags(tags);
  const categoryExists = PRODUCT_CATEGORIES.some((c) => c.value === product.category);

  return {
    title: product.title || "",
    description: product.description || "",
    price: product.price != null ? String(product.price) : "",
    currency: (product.currency || "USD") as Product["currency"],
    category: categoryExists
      ? product.category
      : PRODUCT_CATEGORIES[0]?.value || "miscellaneous",
    subcategory: product.subcategory || "",
    condition: product.condition || "new",
    country: product.country || "",
    tags: userTags.join(", "),
    stock_quantity: String(product.stock_quantity ?? 1),
    pickupOnly: hasTag(tags, PICKUP_TAG) || (!hasTag(tags, DELIVERY_TAG) && !hasTag(tags, PICKUP_TAG)),
    deliveryAvailable:
      hasTag(tags, DELIVERY_TAG) || Boolean(product.shipping_available),
    urgentSale: hasTag(tags, URGENT_TAG),
    featuredListing: Boolean(product.is_featured),
    contactChat: hasTag(tags, CONTACT_CHAT_TAG) || !tags.some((t) => t.startsWith("contact:")),
    contactEmail: hasTag(tags, CONTACT_EMAIL_TAG),
    contactPhone: hasTag(tags, CONTACT_PHONE_TAG) || Boolean(product.contact_phone?.trim()),
    contactPhoneNumber: product.contact_phone || "",
  };
}

function locationFromProduct(product: Product): ProfileLocationValue {
  const label = product.location?.trim() || "";
  return {
    ...emptyProfileLocation(),
    formattedAddress: label,
    address: label,
    city: label,
    country: product.country || "",
    latitude: product.latitude ?? null,
    longitude: product.longitude ?? null,
  };
}

interface CreateProductFormProps {
  /** When set, form loads this listing and saves via PATCH. */
  productId?: string;
  onSuccess?: (productId?: string) => void;
  onCancel?: () => void;
}

const fieldClassName = "input-field !bg-transparent";

const labelClassName = "block text-sm font-semibold text-content mb-2";

const choiceOptionClassName = (isSelected: boolean) =>
  `flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm text-content transition-colors ${
    isSelected
      ? "border-orange-500 bg-transparent"
      : "border-border-subtle bg-transparent hover:border-primary-300"
  }`;

const ThemedCheckbox = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <span className="relative inline-flex h-4 w-4 shrink-0">
    <input
      {...props}
      type="checkbox"
      className="peer absolute inset-0 z-10 h-4 w-4 cursor-pointer opacity-0"
    />
    <span className="pointer-events-none absolute inset-0 rounded border-2 border-border bg-transparent transition-colors peer-hover:border-orange-400 peer-checked:border-orange-500 peer-checked:bg-orange-500 peer-focus-visible:ring-2 peer-focus-visible:ring-orange-500/30 peer-focus-visible:ring-offset-0" />
    <Check
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 m-auto h-3 w-3 text-white opacity-0 transition-opacity peer-checked:opacity-100"
      strokeWidth={3}
    />
  </span>
);

const CreateProductForm: React.FC<CreateProductFormProps> = ({
  productId,
  onSuccess,
  onCancel,
}) => {
  const { user } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const isEditMode = Boolean(productId);
  const [loading, setLoading] = useState(false);
  const [loadingProduct, setLoadingProduct] = useState(isEditMode);
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [previewImages, setPreviewImages] = useState<string[]>([]);
  const [formData, setFormData] = useState(initialFormData);
  const [listingLocation, setListingLocation] = useState<ProfileLocationValue>(
    emptyProfileLocation()
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hydratedProductIdRef = useRef<string | null>(null);
  const onCancelRef = useRef(onCancel);
  const { uploadMultipleImages, uploadProgress } = useImageUpload();

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  const listingCurrency = useMemo(
    () => getCurrencyForCountry(profile?.country),
    [profile?.country]
  );

  const subcategoryOptions = useMemo(
    () => getSubcategoriesForCategory(formData.category),
    [formData.category]
  );

  useEffect(() => {
    if (!productId || !user) return;

    let cancelled = false;

    const loadProduct = async () => {
      try {
        setLoadingProduct(true);
        const res = await apiClient.get<{ data: Product }>(`/api/marketplace/${productId}`);
        const product = res.data;
        if (!product || cancelled) return;

        if (product.seller_id && product.seller_id !== user.id) {
          toast.error("You can only edit your own listings");
          onCancelRef.current?.();
          return;
        }

        const nextForm = formDataFromProduct(product);
        const images = Array.isArray(product.images) ? product.images.filter(Boolean) : [];

        setFormData(nextForm);
        setUploadedImages(images);
        setPreviewImages(images);
        setListingLocation(locationFromProduct(product));
        hydratedProductIdRef.current = productId;
      } catch (error: unknown) {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : "Failed to load listing for editing";
        toast.error(message);
        onCancelRef.current?.();
      } finally {
        if (!cancelled) setLoadingProduct(false);
      }
    };

    void loadProduct();
    return () => {
      cancelled = true;
    };
  }, [productId, user]);

  useEffect(() => {
    if (!profile) return;
    setFormData((prev) => ({
      ...prev,
      currency: listingCurrency.code,
      country: profile.country || "",
    }));
    // Don't overwrite listing location after hydrating an existing product.
    if (hydratedProductIdRef.current) return;
    setListingLocation((prev) => {
      const hasSelection =
        prev.city?.trim() || prev.formattedAddress?.trim() || prev.country?.trim();
      if (hasSelection) return prev;
      return profileLocationFromDb(profile);
    });
  }, [profile, listingCurrency.code]);

  useEffect(() => {
    setFormData((prev) => {
      const stillValid = subcategoryOptions.some((s) => s.value === prev.subcategory);
      if (stillValid) return prev;
      // While loading an existing product, keep subcategory until options catch up.
      if (loadingProduct && prev.subcategory) return prev;
      return { ...prev, subcategory: subcategoryOptions[0]?.value || "" };
    });
  }, [subcategoryOptions, loadingProduct]);

  const isUploading = uploadProgress.status === "uploading";
  const hasSignupCountry = Boolean(profile?.country?.trim());
  const canSubmit =
    !loading &&
    !loadingProduct &&
    !profileLoading &&
    hasSignupCountry &&
    !isUploading &&
    uploadedImages.length > 0 &&
    formData.title.trim() &&
    formData.description.trim() &&
    formData.price &&
    formData.category &&
    formData.subcategory &&
    (formData.pickupOnly || formData.deliveryAvailable);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    if (uploadedImages.length + files.length > 5) {
      toast.error("Maximum 5 images allowed");
      return;
    }

    const previews = files.map((file) => URL.createObjectURL(file));
    setPreviewImages((prev) => [...prev, ...previews]);

    try {
      const urls = await uploadMultipleImages(files);
      setUploadedImages((prev) => [...prev, ...urls]);
      toast.success(`${files.length} image(s) uploaded`);
    } catch {
      toast.error("Failed to upload images");
      setPreviewImages((prev) => prev.slice(0, -files.length));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeImage = (index: number) => {
    setUploadedImages((prev) => prev.filter((_, i) => i !== index));
    setPreviewImages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      toast.error(
        isEditMode
          ? "You must be logged in to update a listing"
          : "You must be logged in to create a listing"
      );
      return;
    }

    if (uploadedImages.length === 0) {
      toast.error("Please upload at least one product image");
      return;
    }

    if (!formData.subcategory) {
      toast.error("Please select a subcategory");
      return;
    }

    if (!formData.pickupOnly && !formData.deliveryAvailable) {
      toast.error("Select pickup and/or delivery");
      return;
    }

    try {
      setLoading(true);

      const tags = formData.tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);

      const locationLabel =
        listingLocation.city?.trim() ||
        listingLocation.formattedAddress?.trim() ||
        null;

      const payload = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        price: parseFloat(formData.price),
        category: formData.category,
        subcategory: formData.subcategory,
        condition: formData.condition,
        location: locationLabel,
        latitude: listingLocation.latitude ?? undefined,
        longitude: listingLocation.longitude ?? undefined,
        images: uploadedImages,
        tags,
        stock_quantity: parseInt(formData.stock_quantity, 10) || 1,
        pickup_only: formData.pickupOnly,
        delivery_available: formData.deliveryAvailable,
        shipping_available: formData.deliveryAvailable,
        urgent_sale: formData.urgentSale,
        is_featured: formData.featuredListing,
        contact_chat: formData.contactChat,
        contact_email: formData.contactEmail,
        contact_phone_pref: formData.contactPhone,
        contact_phone: formData.contactPhoneNumber.trim() || undefined,
      };

      if (isEditMode && productId) {
        await apiClient.patch(`/api/marketplace/${productId}`, payload);
        toast.success("Listing updated successfully!");
        onSuccess?.(productId);
      } else {
        const res = await apiClient.post<{ data: { id: string } }>(
          "/api/marketplace",
          payload
        );
        toast.success("Listing published successfully!");
        onSuccess?.(res.data?.id);
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : isEditMode
            ? "Failed to update listing"
            : "Failed to create listing";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  if (loadingProduct) {
    return <CreateListingFormShimmer />;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-6 rounded-2xl border border-border-subtle bg-surface p-4 sm:p-6">
        {profileLoading ? (
          <div className="text-sm text-content-secondary">Loading your profile…</div>
        ) : !hasSignupCountry ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            Add your signup country in{" "}
            <Link href="/profile" className="font-semibold text-primary-600 hover:underline">
              profile settings
            </Link>{" "}
            before {isEditMode ? "updating" : "publishing"} a listing.
          </div>
        ) : null}

        <div>
          <label className={labelClassName}>
            Photos <span className="text-primary-600">*</span>
          </label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp"
            multiple
            onChange={handleImageSelect}
            className="hidden"
          />

          {previewImages.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {previewImages.map((preview, index) => (
                <div key={index} className="relative group aspect-square">
                  <img
                    src={preview}
                    alt={`Preview ${index + 1}`}
                    className="w-full h-full object-cover rounded-xl border border-border"
                  />
                  <button
                    type="button"
                    onClick={() => removeImage(index)}
                    className="absolute top-2 right-2 p-1.5 bg-black/60 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label="Remove image"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  {index === 0 && (
                    <span className="absolute bottom-2 left-2 bg-primary-600 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full">
                      Cover
                    </span>
                  )}
                </div>
              ))}
              {previewImages.length < 5 && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="aspect-square rounded-xl border-2 border-dashed border-border hover:border-primary-400 hover:bg-primary-50/50 flex flex-col items-center justify-center gap-1 transition-colors disabled:opacity-50"
                >
                  <ImagePlus className="w-6 h-6 text-content-tertiary" />
                  <span className="text-xs text-content-secondary">Add</span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="w-full py-8 rounded-xl border-2 border-dashed border-border  hover:border-primary-400 hover:bg-primary-50/40 transition-colors flex flex-col items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-6 h-6 text-primary-600 animate-spin" />
                  <span className="text-sm font-medium text-content">
                    Uploading… {Math.round(uploadProgress.progress)}%
                  </span>
                </>
              ) : (
                <>
                  <Upload className="w-6 h-6 text-content-tertiary" />
                  <span className="text-sm font-medium text-content">Upload photos</span>
                  <span className="text-xs text-content-secondary">Up to 5 images · JPG, PNG, GIF, WebP</span>
                </>
              )}
            </button>
          )}
        </div>

        <div>
          <label className={labelClassName} htmlFor="title">
            Title <span className="text-primary-600">*</span>
          </label>
          <input
            id="title"
            type="text"
            required
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            placeholder="e.g., Solid wood dining table, seats 6"
            className={fieldClassName}
            maxLength={120}
          />
        </div>

        <div>
          <label className={labelClassName} htmlFor="description">
            Description <span className="text-primary-600">*</span>
          </label>
          <textarea
            id="description"
            required
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            placeholder="Materials, size, condition, and anything buyers should know"
            rows={4}
            className={`${fieldClassName} resize-y min-h-[100px]`}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className={labelClassName} htmlFor="price">
                Price <span className="text-primary-600">*</span>
              </label>
              <span className="text-xs font-semibold text-primary-600 shrink-0">
                {listingCurrency.label}
              </span>
            </div>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-medium text-content-secondary">
                {listingCurrency.symbol}
              </span>
              <input
                id="price"
                type="number"
                required
                step="0.01"
                min="0"
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                placeholder="0.00"
                className={`${fieldClassName} !pl-8`}
                disabled={!hasSignupCountry}
              />
            </div>
          </div>
          <div>
            <label className={labelClassName} htmlFor="stock">
              Stock <span className="text-primary-600">*</span>
            </label>
            <input
              id="stock"
              type="number"
              required
              min="1"
              value={formData.stock_quantity}
              onChange={(e) => setFormData({ ...formData, stock_quantity: e.target.value })}
              className={fieldClassName}
              disabled={!hasSignupCountry}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClassName} htmlFor="category">
              Category <span className="text-primary-600">*</span>
            </label>
            <div className="relative">
            <select
              id="category"
              required
              value={formData.category}
              onChange={(e) =>
                setFormData({ ...formData, category: e.target.value, subcategory: "" })
              }
              className={`${fieldClassName}  appearance-none `}
            >
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
              <ChevronDown className=" absolute top-1/2 -translate-y-1/2 right-4 w-4 h-4"/>

            </div>
          </div>
          <div>
            <label className={labelClassName} htmlFor="subcategory">
              Subcategory <span className="text-primary-600">*</span>
            </label>
            <div className="relative">
            <select
              id="subcategory"
              required
              value={formData.subcategory}
              onChange={(e) => setFormData({ ...formData, subcategory: e.target.value })}
              className={`${fieldClassName} appearance-none`}
            >
              {subcategoryOptions.length === 0 ? (
                <option value="">No subcategories</option>
              ) : (
                subcategoryOptions.map((sub) => (
                  <option key={sub.value} value={sub.value}>
                    {sub.label}
                  </option>
                ))
              )}
            </select>

              <ChevronDown className=" absolute top-1/2 -translate-y-1/2 right-4 w-4 h-4"/>
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className={labelClassName} htmlFor="condition">
              Condition <span className="text-primary-600">*</span>
            </label>
            <div className="relative">
            <select
              id="condition"
              required
              value={formData.condition}
              onChange={(e) => setFormData({ ...formData, condition: e.target.value })}
              className={`${fieldClassName} appearance-none`}
            >
              {PRODUCT_CONDITIONS.map((cond) => (
                <option key={cond.value} value={cond.value}>
                  {cond.label}
                </option>
              ))}
            </select>
              <ChevronDown className=" absolute top-1/2 -translate-y-1/2 right-4 w-4 h-4"/>

            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClassName}>Location</label>
            <MarketplaceLocationPicker
              location={listingLocation}
              onLocationChange={setListingLocation}
              showRadius={false}
              triggerVariant="field"
              disabled={!hasSignupCountry}
            />
          </div>
          <div>
            <label className={labelClassName}>Country</label>
            <div className="rounded-lg border border-border-subtle bg-surface px-4 py-3 text-sm text-content">
              {profile?.country || "-"}
            </div>
          </div>
        </div>

        <div>
          <p className={labelClassName}>
            Pickup / delivery <span className="text-primary-600">*</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className={`${choiceOptionClassName(formData.pickupOnly)} cursor-pointer`}>
              <ThemedCheckbox
                checked={formData.pickupOnly}
                onChange={(e) => setFormData({ ...formData, pickupOnly: e.target.checked })}
              />
              Pickup only
            </label>
            <label className={`${choiceOptionClassName(formData.deliveryAvailable)} cursor-pointer`}>
              <ThemedCheckbox
                checked={formData.deliveryAvailable}
                onChange={(e) =>
                  setFormData({ ...formData, deliveryAvailable: e.target.checked })
                }
              />
              Delivery available
            </label>
          </div>
        </div>

        <div>
          <p className={labelClassName}>Options</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className={`${choiceOptionClassName(formData.urgentSale)} cursor-pointer`}>
              <ThemedCheckbox
                checked={formData.urgentSale}
                onChange={(e) => setFormData({ ...formData, urgentSale: e.target.checked })}
              />
              Urgent sale
            </label>
            <label className={`${choiceOptionClassName(formData.featuredListing)} cursor-pointer`}>
              <ThemedCheckbox
                checked={formData.featuredListing}
                onChange={(e) =>
                  setFormData({ ...formData, featuredListing: e.target.checked })
                }
              />
              Featured listing
            </label>
          </div>
        </div>

        <div>
          <p className={labelClassName}>Contact</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <label className={`${choiceOptionClassName(formData.contactChat)} cursor-pointer`}>
              <ThemedCheckbox
                checked={formData.contactChat}
                onChange={(e) => setFormData({ ...formData, contactChat: e.target.checked })}
              />
              Chat
            </label>
            <label className={`${choiceOptionClassName(formData.contactEmail)} cursor-pointer`}>
              <ThemedCheckbox
                checked={formData.contactEmail}
                onChange={(e) => setFormData({ ...formData, contactEmail: e.target.checked })}
              />
              Email
            </label>
            <label className={`${choiceOptionClassName(formData.contactPhone)} cursor-pointer`}>
              <ThemedCheckbox
                checked={formData.contactPhone}
                onChange={(e) => setFormData({ ...formData, contactPhone: e.target.checked })}
              />
              Phone
            </label>
          </div>
          {formData.contactPhone && (
            <input
              type="tel"
              value={formData.contactPhoneNumber}
              onChange={(e) =>
                setFormData({ ...formData, contactPhoneNumber: e.target.value })
              }
              placeholder="Phone number"
              className={`${fieldClassName} mt-3`}
            />
          )}
        </div>

        <div>
          <label className={labelClassName} htmlFor="tags">
            Tags
          </label>
          <input
            id="tags"
            type="text"
            value={formData.tags}
            onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
            placeholder="handmade, local, vintage"
            className={fieldClassName}
          />
        </div>

        <div className="rounded-xl border border-border-subtle bg-surface-secondary/60 p-4">
          <p className="text-sm font-semibold text-content mb-3">Preview</p>
          <div className="flex gap-3 items-start">
            <div className="w-20 h-20 rounded-xl overflow-hidden bg-surface-secondary shrink-0 border border-border">
              {previewImages[0] ? (
                <img src={previewImages[0]} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-content-tertiary px-2 text-center">
                  No photo
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-lg font-bold text-content">
                {formData.price.trim()
                  ? `${listingCurrency.symbol}${Number(formData.price).toLocaleString()}`
                  : "Price"}
              </p>
              <p className="text-sm font-semibold text-content line-clamp-2">
                {formData.title.trim() || "Title"}
              </p>
              <p className="text-xs text-content-secondary mt-1">
                {PRODUCT_CONDITIONS.find((item) => item.value === formData.condition)?.label ||
                  "Condition"}
                {listingLocation.city || listingLocation.formattedAddress
                  ? ` · ${listingLocation.city || listingLocation.formattedAddress}`
                  : ""}
              </p>
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 z-10 -mx-4 px-4 py-4 bg-surface/95 backdrop-blur border-t border-border-subtle sm:static sm:mx-0 sm:px-0 sm:py-0 sm:bg-transparent sm:border-0 sm:backdrop-blur-none">
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-6 py-3 rounded-xl border border-border text-content font-semibold text-sm hover:bg-surface-hover transition-colors"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={!canSubmit}
              className="px-8 py-3 rounded-xl bg-primary-600 text-white font-semibold text-sm hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {isEditMode ? "Saving…" : "Publishing…"}
                </>
              ) : isEditMode ? (
                "Save changes"
              ) : (
                "Publish listing"
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
};

export default CreateProductForm;
