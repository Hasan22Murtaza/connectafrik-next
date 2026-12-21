"use client";

import { useAuth } from "@/contexts/AuthContext";
import ProductBrowseCard from "@/features/marketplace/components/ProductBrowseCard";
import { BUYING_TABS, BuyingTab } from "@/features/marketplace/constants/marketplaceConstants";
import { MP } from "@/features/marketplace/constants/marketplaceLayout";
import { getCurrencySymbol } from "@/features/marketplace/utils/productFormatting";
import {
  FALLBACK_PRODUCT_IMAGE,
  handleProductImageError,
} from "@/features/marketplace/utils/productImageFallback";
import {
  readRecentlyViewed,
  type RecentListing,
} from "@/features/marketplace/utils/recentlyViewed";
import { apiClient } from "@/lib/api-client";
import {
  BuyingPageShimmer,
  MarketplaceGridShimmer,
  MarketplaceListShimmer,
  useShimmerCount,
} from "@/shared/components/ui/ShimmerLoaders";
import { Product } from "@/shared/types";
import { formatDistanceToNow } from "date-fns";
import {
  ArrowLeft,
  Bookmark,
  Clock,
  Eye,
  LayoutGrid,
  List,
  MessageCircle,
} from '@/shared/icons';
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

interface SavedProduct extends Product {
  saved_at?: string;
}

interface MarketplaceThreadRow {
  id: string;
  name?: string | null;
  title?: string | null;
  product_id?: string | null;
  product?: { id?: string; title?: string; images?: string[] | null } | null;
  last_message_preview?: string | null;
  last_message_at?: string | null;
}

interface ActivityItem {
  id: string;
  type: "saved" | "viewed";
  timestamp: string;
  productId: string;
  title: string;
  image: string | null;
  price: number;
  currency: string;
  subtitle?: string;
}

type ViewMode = "grid" | "list";

const BuyingPageContent: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const activeTab = (searchParams.get("tab") as BuyingTab) || "activity";

  const [savedItems, setSavedItems] = useState<SavedProduct[]>([]);
  const [threads, setThreads] = useState<MarketplaceThreadRow[]>([]);
  const [recentItems, setRecentItems] = useState<RecentListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const shimmerCount = useShimmerCount();

  const buyerName =
    (user?.user_metadata?.full_name as string | undefined) ||
    user?.email?.split("@")[0] ||
    "Buyer";
  const buyerAvatar = user?.user_metadata?.avatar_url as string | undefined;

  const fetchBuyingData = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);
      const [savedRes, threadsRes] = await Promise.all([
        apiClient.get<{ data: SavedProduct[] }>("/api/marketplace/saved", {
          limit: 50,
        }),
        apiClient
          .get<{ data: MarketplaceThreadRow[] }>("/api/chat/threads", {
            category: "marketplace",
            limit: 30,
          })
          .catch(() => ({ data: [] as MarketplaceThreadRow[] })),
      ]);

      setSavedItems(savedRes.data || []);
      setThreads(threadsRes.data || []);
      setRecentItems(readRecentlyViewed());
    } catch {
      toast.error("Failed to load buying data");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/signin?redirect=/marketplace/buying");
      return;
    }
    fetchBuyingData();
  }, [user, authLoading, router, fetchBuyingData]);

  useEffect(() => {
    if (searchParams.get("tab") === "orders") {
      router.replace("/marketplace/buying?tab=inbox");
    }
  }, [searchParams, router]);

  const activityItems = useMemo<ActivityItem[]>(() => {
    const savedActivities: ActivityItem[] = savedItems.map((product) => ({
      id: `saved-${product.id}`,
      type: "saved",
      timestamp: product.saved_at || product.created_at,
      productId: product.id,
      title: product.title,
      image: product.images?.[0] || null,
      price: product.price,
      currency: product.currency,
      subtitle: "Saved",
    }));

    const viewedActivities: ActivityItem[] = recentItems.map((item) => ({
      id: `viewed-${item.id}`,
      type: "viewed",
      timestamp: item.viewed_at,
      productId: item.id,
      title: item.title,
      image: item.image,
      price: item.price,
      currency: item.currency,
      subtitle: "Viewed",
    }));

    return [...savedActivities, ...viewedActivities].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [savedItems, recentItems]);

  const setTab = (tab: BuyingTab) => {
    router.push(`/marketplace/buying?tab=${tab}`);
  };

  const handleUnsave = async (productId: string) => {
    try {
      await apiClient.post(`/api/marketplace/${productId}/save`);
      setSavedItems((prev) => prev.filter((p) => p.id !== productId));
      toast.success("Removed from saved items");
    } catch {
      toast.error("Failed to update saved item");
    }
  };

  const renderActivityRow = (item: ActivityItem) => (
    <button
      key={item.id}
      type="button"
      onClick={() => router.push(`/marketplace/${item.productId}`)}
      className={MP.listRow}
    >
      <div className={MP.listThumb}>
        <img
          src={item.image || FALLBACK_PRODUCT_IMAGE}
          alt={item.title}
          className="w-full h-full object-cover"
          onError={handleProductImageError}
        />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-bold text-content">
          {item.price === 0
            ? "FREE"
            : `${getCurrencySymbol(item.currency)}${item.price.toLocaleString()}`}
        </p>
        <p className="text-sm text-content line-clamp-2 mt-0.5">{item.title}</p>
        <p className="text-xs text-content-secondary mt-1">
          {item.subtitle} · {formatDistanceToNow(new Date(item.timestamp), { addSuffix: true })}
        </p>
      </div>
    </button>
  );

  const renderActivityCard = (item: ActivityItem) => (
    <button
      key={item.id}
      type="button"
      onClick={() => router.push(`/marketplace/${item.productId}`)}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface text-left transition-colors hover:border-border hover:bg-surface-hover"
    >
      <div className="aspect-square bg-surface-secondary overflow-hidden">
        <img
          src={item.image || FALLBACK_PRODUCT_IMAGE}
          alt={item.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
          onError={handleProductImageError}
        />
      </div>
      <div className="min-w-0 p-3 sm:p-4">
        <p className="text-sm text-content line-clamp-1 mt-0.5">{item.title}</p>
        <p className="font-bold text-content text-sm">
          {item.price === 0
            ? "FREE"
            : `${getCurrencySymbol(item.currency)}${item.price.toLocaleString()}`}
        </p>
        <p className="text-xs text-content-secondary mt-1 line-clamp-1">
          {item.subtitle} · {formatDistanceToNow(new Date(item.timestamp), { addSuffix: true })}
        </p>
      </div>
    </button>
  );

  const renderSavedRow = (product: SavedProduct) => (
    <div key={product.id} className="relative group">
      <button
        type="button"
        onClick={() => router.push(`/marketplace/${product.id}`)}
        className={MP.listRow}
      >
        <div className={MP.listThumb}>
          <img
            src={product.images?.[0] || FALLBACK_PRODUCT_IMAGE}
            alt={product.title}
            className="w-full h-full object-cover"
            onError={handleProductImageError}
          />
        </div>
        <div className="flex-1 min-w-0 pr-8">
          <p className="font-bold text-content">
            {product.price === 0
              ? "FREE"
              : `${getCurrencySymbol(product.currency)}${product.price.toLocaleString()}`}
          </p>
          <p className="text-sm text-content line-clamp-2 mt-0.5">{product.title}</p>
          <p className="text-xs text-content-secondary mt-1">Saved</p>
        </div>
      </button>
      {/* <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleUnsave(product.id);
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full border border-border-subtle bg-surface/95 p-1.5 text-primary-600 transition-colors hover:bg-surface-hover"
        aria-label="Remove from saved"
      >
        <Bookmark className="w-4 h-4 fill-current" />
      </button> */}
    </div>
  );

  const renderTabContent = () => {
    if (loading) {
      if (activeTab === "inbox" || viewMode === "list") {
        return <MarketplaceListShimmer count={5} />;
      }
      return <MarketplaceGridShimmer count={shimmerCount} />;
    }

    if (activeTab === "activity") {
      if (activityItems.length === 0) {
        return (
          <div className="text-center py-16 bg-surface rounded-xl border border-border-subtle">
            <Clock className="w-12 h-12 text-content-tertiary mx-auto mb-4" />
            <p className="text-content-secondary mb-2">No recent activity yet</p>
            <p className="text-sm text-content-tertiary mb-4">
              Listings you view or save will show up here
            </p>
            <button onClick={() => router.push("/marketplace")} className="btn-primary hover:!shadow-none">
              Browse marketplace
            </button>
          </div>
        );
      }
      return viewMode === "grid" ? (
        <div className={MP.productGridCompact}>{activityItems.map(renderActivityCard)}</div>
      ) : (
        <div className={MP.listStack}>{activityItems.map(renderActivityRow)}</div>
      );
    }

    if (activeTab === "saved") {
      if (savedItems.length === 0) {
        return (
          <div className="text-center py-16 bg-surface rounded-xl border border-border-subtle">
            <Bookmark className="w-12 h-12 text-content-tertiary mx-auto mb-4" />
            <p className="text-content-secondary mb-2">No saved items</p>
            <button onClick={() => router.push("/marketplace")} className="btn-primary hover:!shadow-none">
              Browse TradeHub
            </button>
          </div>
        );
      }
      return viewMode === "grid" ? (
        <div className={MP.productGridCompact}>
          {savedItems.map((product) => (
            <div key={product.id} className="relative group">
              <ProductBrowseCard
                product={product}
                onView={(id) => router.push(`/marketplace/${id}`)}
                handleUnsave={() => handleUnsave(product.id)}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className={MP.listStack}>{savedItems.map(renderSavedRow)}</div>
      );
    }

    if (activeTab === "inbox") {
      if (threads.length === 0) {
        return (
          <div className="text-center py-16 bg-surface rounded-xl border border-border-subtle">
            <MessageCircle className="w-12 h-12 text-content-tertiary mx-auto mb-4" />
            <p className="text-content-secondary mb-2">No seller conversations yet</p>
            <p className="text-sm text-content-tertiary mb-4">
              Message a seller from a listing to start a chat
            </p>
            <button onClick={() => router.push("/marketplace")} className="btn-primary hover:!shadow-none">
              Browse marketplace
            </button>
          </div>
        );
      }

      return (
        <div className={MP.listStack}>
          {threads.map((thread) => {
            const productId = thread.product_id || thread.product?.id;
            const title =
              thread.product?.title || thread.title || thread.name || "Marketplace chat";
            const image = thread.product?.images?.[0] || FALLBACK_PRODUCT_IMAGE;
            return (
              <div key={thread.id} className={MP.listRow}>
                <button
                  type="button"
                  onClick={() => router.push(`/chat/${encodeURIComponent(thread.id)}`)}
                  className="flex flex-1 items-center gap-2 min-w-0 text-left"
                >
                  <div className={MP.listThumb}>
                    <img
                      src={image}
                      alt=""
                      className="w-full h-full object-cover"
                      onError={handleProductImageError}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-content line-clamp-1">{title}</p>
                    <p className="text-xs text-content-secondary line-clamp-2 mt-1">
                      {thread.last_message_preview || "Open conversation"}
                    </p>
                  </div>
                </button>
                {productId && (
                  <button
                    type="button"
                    onClick={() => router.push(`/marketplace/${productId}`)}
                    className="shrink-0 text-xs font-semibold text-primary-600 px-2"
                  >
                    Open listing
                  </button>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (activeTab === "recent") {
      if (recentItems.length === 0) {
        return (
          <div className="text-center py-16 bg-surface rounded-xl border border-border-subtle">
            <Eye className="w-12 h-12 text-content-tertiary mx-auto mb-4" />
            <p className="text-content-secondary mb-2">No recently viewed listings</p>
            <button onClick={() => router.push("/marketplace")} className="btn-primary hover:!shadow-none">
              Browse marketplace
            </button>
          </div>
        );
      }

      return viewMode === "grid" ? (
        <div className={MP.productGridCompact}>
          {recentItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => router.push(`/marketplace/${item.id}`)}
              className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface text-left transition-colors hover:border-border hover:bg-surface-hover"
            >
              <div className="aspect-square bg-surface-secondary overflow-hidden">
                <img
                  src={item.image || FALLBACK_PRODUCT_IMAGE}
                  alt={item.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  onError={handleProductImageError}
                />
              </div>
              <div className="min-w-0 p-3 sm:p-4">
                <p className="font-bold text-content text-sm">
                  {item.price === 0
                    ? "FREE"
                    : `${getCurrencySymbol(item.currency)}${item.price.toLocaleString()}`}
                </p>
                <p className="text-sm text-content line-clamp-2 mt-0.5">{item.title}</p>
                {item.location && (
                  <p className="text-xs text-content-secondary mt-1 line-clamp-1">{item.location}</p>
                )}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className={MP.listStack}>
          {recentItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => router.push(`/marketplace/${item.id}`)}
              className={MP.listRow}
            >
              <div className={MP.listThumb}>
                <img
                  src={item.image || FALLBACK_PRODUCT_IMAGE}
                  alt={item.title}
                  className="w-full h-full object-cover"
                  onError={handleProductImageError}
                />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-content">
                  {item.price === 0
                    ? "FREE"
                    : `${getCurrencySymbol(item.currency)}${item.price.toLocaleString()}`}
                </p>
                <p className="text-sm text-content line-clamp-2 mt-0.5">{item.title}</p>
              </div>
            </button>
          ))}
        </div>
      );
    }

    return null;
  };

  const tabTitle =
    BUYING_TABS.find((t) => t.value === activeTab)?.label || "Recent activity";

  const viewToggle = (
    <div className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-border-subtle bg-surface-secondary p-1">
      <button
        type="button"
        onClick={() => setViewMode("grid")}
        className={`flex h-9 w-9 items-center justify-center rounded-lg border border-transparent transition-colors ${
          viewMode === "grid"
            ? "border-primary-200 bg-primary-50 text-primary-700 dark:border-primary-500/30 dark:bg-primary-50/15 dark:text-primary-300"
            : "text-content-secondary hover:text-content"
        }`}
        aria-label="Grid view"
        aria-pressed={viewMode === "grid"}
      >
        <LayoutGrid className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => setViewMode("list")}
        className={`flex h-9 w-9 items-center justify-center rounded-lg border border-transparent transition-colors ${
          viewMode === "list"
            ? "border-primary-200 bg-primary-50 text-primary-700 dark:border-primary-500/30 dark:bg-primary-50/15 dark:text-primary-300"
            : "text-content-secondary hover:text-content"
        }`}
        aria-label="List view"
        aria-pressed={viewMode === "list"}
      >
        <List className="w-4 h-4" />
      </button>
    </div>
  );

  if (authLoading) {
    return <BuyingPageShimmer />;
  }

  return (
    <div className={MP.page}>
      <div className={MP.shellFull}>
        <aside className={`hidden lg:block ${MP.sidebarFull}`}>
          <button
            type="button"
            onClick={() => router.push("/marketplace")}
            className={`${MP.backLink} mb-2`}
          >
            <ArrowLeft className="w-4 h-4" />
            TradeHub
          </button>

          <div className={MP.sidebarTitleBlock}>
            <h2 className={MP.sidebarTitle}>Buying</h2>
          </div>

          <nav className={MP.sidebarNav}>
            <ul className={MP.navList}>
              {BUYING_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.value;
                return (
                  <li key={tab.value}>
                    <button
                      type="button"
                      onClick={() => setTab(tab.value)}
                      className={`${MP.navItem} ${isActive ? MP.navItemActive : MP.navItemInactive
                        }`}
                    >
                      <Icon className={`${MP.navIcon} ${isActive ? MP.navIconActive : ""}`} />
                      {tab.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

        </aside>

        <main className={MP.main}>
          <div className="lg:hidden mb-3">
            <button
              type="button"
              onClick={() => router.push("/marketplace")}
              className={`${MP.backLink} mb-2`}
            >
              <ArrowLeft className="w-4 h-4" />
              TradeHub
            </button>
            <h1 className={MP.pageTitle}>Buying</h1>
          </div>

          <div className="lg:hidden flex items-center gap-2 mb-3">
            <div className="flex gap-1.5 overflow-x-auto pb-2 scrollbar-hide flex-1">
              {BUYING_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setTab(tab.value)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${activeTab === tab.value
                      ? "border-primary-200 bg-primary-50 text-primary-700 dark:border-primary-500/30 dark:bg-primary-50/15 dark:text-primary-300"
                      : "border-transparent bg-surface-secondary text-content-secondary hover:text-content"
                    }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {viewToggle}
          </div>

          <div className="hidden lg:flex items-center justify-between mb-4">
            <h1 className={MP.pageTitle}>{tabTitle}</h1>
            {viewToggle}
          </div>

          {renderTabContent()}
        </main>

  
      </div>
    </div>
  );
};

const BuyingPage: React.FC = () => (
  <Suspense fallback={<BuyingPageShimmer />}>
    <BuyingPageContent />
  </Suspense>
);

export default BuyingPage;
