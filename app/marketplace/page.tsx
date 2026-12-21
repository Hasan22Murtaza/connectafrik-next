"use client";

import { useAuth } from "@/contexts/AuthContext";
import {
  CREATE_LISTING_PATH,
  MarketplaceSort,
  TRADEHUB_CATEGORIES,
} from "@/features/marketplace/constants/marketplaceConstants";
import TradeHubFilterSidebar from "@/features/marketplace/components/TradeHubFilterSidebar";
import MarketplaceHubNav from "@/features/marketplace/components/MarketplaceHubNav";
import ProductBrowseCard from "@/features/marketplace/components/ProductBrowseCard";
import {
  emptyMarketplaceLocationFilter,
  writeStoredMarketplaceFilter,
  type MarketplaceLocationFilter,
} from "@/features/marketplace/utils/marketplaceLocation";
import { MP } from "@/features/marketplace/constants/marketplaceLayout";
import { apiClient } from "@/lib/api-client";
import {
  MarketplaceGridShimmer,
  MarketplacePageShimmer,
  useShimmerCount,
} from "@/shared/components/ui/ShimmerLoaders";
import { Product } from "@/shared/types";
import {
  Filter,
  Plus,
  Search,
  X,
} from "@/shared/icons";
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useCallback, useEffect, useState } from "react";
import ReactPaginate from "react-paginate";
import toast from "react-hot-toast";

const PAGE_SIZE = 12;

const mapSortToApi = (sort: MarketplaceSort): string => {
  const map: Record<MarketplaceSort, string> = {
    newest: "newest",
    oldest: "oldest",
    "price-asc": "price_asc",
    "price-desc": "price_desc",
    featured: "featured",
    nearest: "nearest",
    popular: "popular",
  };
  return map[sort];
};

const MarketplacePage: React.FC = () => {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);

  const [searchTerm, setSearchTerm] = useState(searchParams.get("q") || "");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(
    searchParams.get("category") || ""
  );
  const [selectedSubcategory, setSelectedSubcategory] = useState("");
  const [selectedCondition, setSelectedCondition] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [postedWithinDays, setPostedWithinDays] = useState("");
  const [pickupOnly, setPickupOnly] = useState(false);
  const [deliveryAvailable, setDeliveryAvailable] = useState(false);
  const [urgentSale, setUrgentSale] = useState(false);
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [locationFilter, setLocationFilter] = useState<MarketplaceLocationFilter>(
    emptyMarketplaceLocationFilter
  );
  const [sortBy, setSortBy] = useState<MarketplaceSort>("newest");
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);

  const goToCreateListing = () => {
    if (!user) {
      router.push(`/signin?redirect=${CREATE_LISTING_PATH}`);
      return;
    }
    router.push(CREATE_LISTING_PATH);
  };

  const shimmerCount = useShimmerCount();

  const handleLocationFilterChange = useCallback(
    (patch: Partial<MarketplaceLocationFilter>) => {
      setLocationFilter((prev) => {
        const next = { ...prev, ...patch };
        writeStoredMarketplaceFilter(next);
        return next;
      });
    },
    []
  );

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    const category = searchParams.get("category") || "";
    setSelectedCategory((current) => (current === category ? current : category));
  }, [searchParams]);

  const selectCategory = (value: string) => {
    setSelectedCategory(value);
    setSelectedSubcategory("");
    const params = new URLSearchParams();
    if (value) params.set("category", value);
    if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());
    const qs = params.toString();
    router.replace(qs ? `/marketplace?${qs}` : "/marketplace", { scroll: false });
  };

  const fetchProducts = useCallback(async () => {
    try {
      setLoading(true);

      const params: Record<string, string | number | boolean> = {
        page,
        limit: PAGE_SIZE,
        sort: mapSortToApi(sortBy),
      };

      if (selectedCategory) params.category = selectedCategory;
      if (selectedSubcategory) params.subcategory = selectedSubcategory;
      if (selectedCondition) params.condition = selectedCondition;
      if (minPrice.trim()) params.min_price = minPrice.trim();
      if (maxPrice.trim()) params.max_price = maxPrice.trim();
      if (postedWithinDays) params.posted_within_days = postedWithinDays;
      if (pickupOnly) params.pickup_only = true;
      if (deliveryAvailable) params.delivery_available = true;
      if (urgentSale) params.urgent = true;
      if (featuredOnly) params.featured = true;
      if (locationFilter.location.country) {
        params.country = locationFilter.location.country;
      }
      if (
        locationFilter.location.latitude != null &&
        locationFilter.location.longitude != null
      ) {
        params.lat = locationFilter.location.latitude;
        params.lng = locationFilter.location.longitude;
        params.radius_km = locationFilter.radiusKm;
      }
      if (debouncedSearch) params.search = debouncedSearch;

      const res = await apiClient.get<{
        data: Product[];
        hasMore?: boolean;
        pageCount?: number;
        total?: number;
      }>("/api/marketplace", params);

      setProducts(res.data || []);
      const nextPageCount =
        typeof res.pageCount === "number" && res.pageCount > 0
          ? res.pageCount
          : res.hasMore
            ? page + 2
            : Math.max(1, page + 1);
      setPageCount(nextPageCount);
    } catch {
      toast.error("Failed to load listings");
    } finally {
      setLoading(false);
    }
  }, [
    page,
    selectedCategory,
    selectedSubcategory,
    selectedCondition,
    minPrice,
    maxPrice,
    postedWithinDays,
    pickupOnly,
    deliveryAvailable,
    urgentSale,
    featuredOnly,
    locationFilter,
    debouncedSearch,
    sortBy,
  ]);

  useEffect(() => {
    setPage(0);
  }, [
    selectedCategory,
    selectedSubcategory,
    selectedCondition,
    minPrice,
    maxPrice,
    postedWithinDays,
    pickupOnly,
    deliveryAvailable,
    urgentSale,
    featuredOnly,
    locationFilter,
    debouncedSearch,
    sortBy,
  ]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const handleViewProduct = (productId: string) => {
    router.push(`/marketplace/${productId}`);
  };

  const clearFilters = () => {
    setSearchTerm("");
    setSelectedCategory("");
    setSelectedSubcategory("");
    setSelectedCondition("");
    setMinPrice("");
    setMaxPrice("");
    setPostedWithinDays("");
    setPickupOnly(false);
    setDeliveryAvailable(false);
    setUrgentSale(false);
    setFeaturedOnly(false);
    const resetLocation = emptyMarketplaceLocationFilter();
    setLocationFilter(resetLocation);
    writeStoredMarketplaceFilter(resetLocation);
    setSortBy("newest");
    router.replace("/marketplace", { scroll: false });
  };

  const hasActiveFilters =
    searchTerm ||
    selectedCategory ||
    selectedSubcategory ||
    selectedCondition ||
    minPrice ||
    maxPrice ||
    postedWithinDays ||
    pickupOnly ||
    deliveryAvailable ||
    urgentSale ||
    featuredOnly ||
    Boolean(locationFilter.location.country || locationFilter.location.city) ||
    sortBy !== "newest";

  const renderFilters = (onClose?: () => void) => (
    <TradeHubFilterSidebar
      filters={{
        category: selectedCategory,
        subcategory: selectedSubcategory,
        condition: selectedCondition,
        minPrice,
        maxPrice,
        postedWithinDays,
        pickupOnly,
        deliveryAvailable,
        urgentSale,
        featuredOnly,
      }}
      onChange={(patch) => {
        if (patch.category !== undefined) selectCategory(patch.category);
        if (patch.subcategory !== undefined) {
          setSelectedSubcategory(patch.subcategory);
        }
        if (patch.condition !== undefined) setSelectedCondition(patch.condition);
        if (patch.minPrice !== undefined) setMinPrice(patch.minPrice);
        if (patch.maxPrice !== undefined) setMaxPrice(patch.maxPrice);
        if (patch.postedWithinDays !== undefined) {
          setPostedWithinDays(patch.postedWithinDays);
        }
        if (patch.pickupOnly !== undefined) setPickupOnly(patch.pickupOnly);
        if (patch.deliveryAvailable !== undefined) {
          setDeliveryAvailable(patch.deliveryAvailable);
        }
        if (patch.urgentSale !== undefined) setUrgentSale(patch.urgentSale);
        if (patch.featuredOnly !== undefined) setFeaturedOnly(patch.featuredOnly);
      }}
      sortBy={sortBy}
      onSortChange={setSortBy}
      location={locationFilter.location}
      radiusKm={locationFilter.radiusKm}
      onLocationChange={(location) => handleLocationFilterChange({ location })}
      onLocationFilterApply={(location, radiusKm) =>
        handleLocationFilterChange({ location, radiusKm })
      }
      onClear={clearFilters}
      hasActiveFilters={Boolean(hasActiveFilters)}
      onCloseMobile={onClose}
    />
  );

  const renderEmptyState = () => (
    <div className="text-center py-16 px-4">
      <p className="text-content-secondary mb-2">No listings found</p>
      <p className="text-sm text-content-tertiary mb-4">
        Try adjusting your filters or create a new listing
      </p>
      {hasActiveFilters && (
        <button onClick={clearFilters} className="text-primary-600 text-sm font-medium">
          Clear all filters
        </button>
      )}
    </div>
  );

  return (
    <div className={MP.page}>
      <div className={MP.shell}>
        <aside className="hidden border-r border-border-subtle bg-surface md:sticky md:top-16 md:flex md:h-[calc(100vh-4rem)] md:w-[240px] md:shrink-0 md:flex-col md:self-start md:overflow-hidden">
          <div className="shrink-0 px-4 pt-3">
            <MarketplaceHubNav
              activeHub="browse"
              user={user}
              onCreateListing={goToCreateListing}
            />
          </div>
          <div className="flex flex-1 min-h-0 flex-col border-t border-border-subtle overflow-hidden">
            {renderFilters()}
          </div>
        </aside>

        {isFilterDrawerOpen && (
          <div className="md:hidden">
            <div
              className="fixed inset-0 z-40 bg-black/50"
              onClick={() => setIsFilterDrawerOpen(false)}
              aria-hidden
            />
            <div
              className="fixed inset-x-0 bottom-0 z-50 flex h-[min(85dvh,720px)] flex-col overflow-hidden rounded-t-2xl border-t border-border-subtle bg-surface"
              role="dialog"
              aria-modal="true"
              aria-label="TradeHub filters"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-border-subtle px-4 py-3">
                <span className="font-semibold text-sm text-content">Filters</span>
                <button
                  type="button"
                  onClick={() => setIsFilterDrawerOpen(false)}
                  aria-label="Close filters"
                  className="flex h-10 w-10 items-center justify-center rounded-full text-content-secondary transition-colors hover:bg-surface-hover hover:text-content"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
                {renderFilters(() => setIsFilterDrawerOpen(false))}
              </div>
            </div>
          </div>
        )}

        <main className={MP.mainBrowse}>
          <div className="pb-20 md:pb-0">
            <div className="mb-4 flex flex-col gap-3 sm:mb-5 md:flex-row md:items-center md:justify-between">
              <h1 className={`${MP.pageTitleLg} truncate`}>Today&apos;s picks</h1>

              <div className="flex w-full min-w-0 flex-wrap gap-2 md:w-auto md:flex-nowrap">
                <button
                  type="button"
                  onClick={() => setIsFilterDrawerOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/80 bg-surface px-3 py-2 text-sm font-medium text-content transition-colors hover:bg-surface-hover md:hidden"
                  aria-label="Open filters"
                >
                  <Filter className="w-4 h-4" />
                  Filters
                </button>

                <div className="relative min-w-0 flex-1 md:w-64 lg:w-72">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-content-tertiary" />
                  <input
                    className="w-full rounded-full border border-border/80 bg-surface py-2.5 pl-10 pr-4 text-sm text-content placeholder:text-content-tertiary transition-colors focus:border-border focus:outline-none focus:ring-0"
                    placeholder="Search TradeHub"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    aria-label="Search TradeHub"
                  />
                </div>
                <div className="hidden md:block">
                  {user && (
                    <button
                      onClick={goToCreateListing}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-[9px] text-sm font-semibold text-white transition-colors hover:bg-primary-700"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create Listing
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-3 scrollbar-hide">
              <button
                type="button"
                onClick={() => selectCategory("")}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30 ${selectedCategory === ""
                  ? "border-transparent bg-surface-tertiary text-content dark:bg-surface-hover"
                  : "border-border-subtle bg-surface text-content-secondary hover:bg-surface-hover hover:text-content"
                }`}
              >
                All
              </button>
              {TRADEHUB_CATEGORIES.map((category) => (
                <button
                  key={category.value}
                  type="button"
                  onClick={() => selectCategory(category.value)}
                  className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30 ${selectedCategory === category.value
                    ? "border-transparent bg-surface-tertiary text-content dark:bg-surface-hover"
                    : "border-border-subtle bg-surface text-content-secondary hover:bg-surface-hover hover:text-content"
                  }`}
                >
                  {category.label}
                </button>
              ))}
            </div>

            {loading ? (
              <MarketplaceGridShimmer count={shimmerCount} />
            ) : products.length === 0 ? (
              renderEmptyState()
            ) : (
              <>
                <div className={MP.productGrid}>
                  {products.map((product) => (
                    <ProductBrowseCard
                      key={product.id}
                      product={product}
                      onView={handleViewProduct}
                    />
                  ))}
                </div>

                {(pageCount > 1 || page > 0) && (
                  <div className="mb-2 mt-8 flex justify-end">
                    <ReactPaginate
                      breakLabel="..."
                      nextLabel="Next"
                      previousLabel="Prev"
                      onPageChange={({ selected }) => {
                        setPage(selected);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      pageRangeDisplayed={3}
                      marginPagesDisplayed={1}
                      pageCount={pageCount}
                      forcePage={page}
                      renderOnZeroPageCount={null}
                      containerClassName="marketplace-paginate"
                      pageClassName="marketplace-paginate__item"
                      pageLinkClassName="marketplace-paginate__link"
                      activeClassName="marketplace-paginate__item--active"
                      previousClassName="marketplace-paginate__item"
                      nextClassName="marketplace-paginate__item"
                      previousLinkClassName="marketplace-paginate__link marketplace-paginate__link--nav"
                      nextLinkClassName="marketplace-paginate__link marketplace-paginate__link--nav"
                      disabledClassName="marketplace-paginate__item--disabled"
                      breakClassName="marketplace-paginate__item"
                      breakLinkClassName="marketplace-paginate__link marketplace-paginate__link--break"
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {user && (
        <button
          onClick={goToCreateListing}
          className="fixed bottom-14 right-5 z-20 flex h-12 w-12 items-center justify-center rounded-full border border-primary-700/20 bg-primary-600 text-white transition-colors hover:bg-primary-700 sm:hidden"
          aria-label="Create Listing"
        >
          <Plus className="w-5 h-5" />
        </button>
      )}
    </div>
  );
};

const MarketplacePageWrapper: React.FC = () => {
  return (
    <Suspense fallback={<MarketplacePageShimmer />}>
      <MarketplacePage />
    </Suspense>
  );
};

export default MarketplacePageWrapper;
