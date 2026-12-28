"use client";

import { MP } from "@/features/marketplace/constants/marketplaceLayout";
import React, { useEffect, useState } from "react";

// ============== Hooks ==============

/** Shimmer count by breakpoint: mobile 4, sm 6, lg 8, 2xl 12. Use for marketplace browse grids. */
export function useShimmerCount() {
  const [count, setCount] = useState(4);
  useEffect(() => {
    const mqSm = window.matchMedia("(min-width: 640px)");
    const mqLg = window.matchMedia("(min-width: 1024px)");
    const mq2xl = window.matchMedia("(min-width: 1536px)");
    const update = () => {
      if (mq2xl.matches) setCount(12);
      else if (mqLg.matches) setCount(8);
      else if (mqSm.matches) setCount(6);
      else setCount(4);
    };
    update();
    mqSm.addEventListener("change", update);
    mqLg.addEventListener("change", update);
    mq2xl.addEventListener("change", update);
    return () => {
      mqSm.removeEventListener("change", update);
      mqLg.removeEventListener("change", update);
      mq2xl.removeEventListener("change", update);
    };
  }, []);
  return count;
}

/** Shimmer count by breakpoint: mobile 2, md 4, lg 6. Use for my-orders grid. */
export function useShimmerCountMd() {
  const [count, setCount] = useState(2);
  useEffect(() => {
    const mqMd = window.matchMedia("(min-width: 768px)");
    const mqLg = window.matchMedia("(min-width: 1024px)");
    const update = () => {
      if (mqLg.matches) setCount(6);
      else if (mqMd.matches) setCount(4);
      else setCount(2);
    };
    update();
    mqMd.addEventListener("change", update);
    mqLg.addEventListener("change", update);
    return () => {
      mqMd.removeEventListener("change", update);
      mqLg.removeEventListener("change", update);
    };
  }, []);
  return count;
}

/** Feed post count: mobile 2, sm 3, lg 4. Use for feed/post lists. */
export function useFeedShimmerCount() {
  const [count, setCount] = useState(2);
  useEffect(() => {
    const mqSm = window.matchMedia("(min-width: 640px)");
    const mqLg = window.matchMedia("(min-width: 1024px)");
    const update = () => {
      if (mqLg.matches) setCount(4);
      else if (mqSm.matches) setCount(3);
      else setCount(2);
    };
    update();
    mqSm.addEventListener("change", update);
    mqLg.addEventListener("change", update);
    return () => {
      mqSm.removeEventListener("change", update);
      mqLg.removeEventListener("change", update);
    };
  }, []);
  return count;
}

// ============== Building blocks ==============

/** Single post card shimmer (group feed / group detail posts). */
export function PostCardShimmer() {
  return (
    <div className="w-full min-w-0 overflow-hidden rounded-2xl border border-border-subtle bg-surface">
      <div className="p-2 sm:p-3 border-b border-gray-100">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full animate-shimmer shrink-0 flex-shrink-0" />
          <div className="h-3 sm:h-4 w-20 sm:w-28 max-w-full animate-shimmer rounded flex-1 min-w-0" />
        </div>
      </div>
      <div className="p-3 sm:p-4 space-y-2 min-w-0">
        <div className="h-4 w-3/4 max-w-[14rem] sm:max-w-xs animate-shimmer rounded" />
        <div className="h-3 w-full max-w-full animate-shimmer rounded" />
        <div className="h-3 w-full max-w-full animate-shimmer rounded" />
        <div className="h-3 w-2/3 max-w-full animate-shimmer rounded" />
        <div className="flex gap-2 sm:gap-4 pt-2 flex-wrap">
          <div className="h-4 w-10 sm:w-12 animate-shimmer rounded shrink-0" />
          <div className="h-4 w-10 sm:w-12 animate-shimmer rounded shrink-0" />
          <div className="h-4 w-10 sm:w-12 animate-shimmer rounded shrink-0" />
        </div>
      </div>
    </div>
  );
}

// ============== Chat dropdown ==============

/** Single row: avatar circle + name + subtitle, optional right-side block (for call/chat buttons). */
function ChatDropdownShimmerRow({
  showActions = false,
  surface = "light",
}: {
  showActions?: boolean
  surface?: "light" | "dark"
}) {
  const pulse = surface === "dark" ? "bg-[#2a3942] animate-pulse" : "animate-shimmer"
  return (
    <div className="flex items-center justify-between rounded-lg py-2">
      <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
        <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex-shrink-0 ${pulse}`} />
        <div className="min-w-0 space-y-1.5">
          <div className={`h-3.5 w-24 sm:w-32 max-w-full rounded ${pulse}`} />
          <div className={`h-3 w-16 sm:w-24 max-w-full rounded ${pulse}`} />
        </div>
      </div>
      {showActions && (
        <div className="flex items-center space-x-2 flex-shrink-0">
          <div className={`w-8 h-8 rounded-full ${pulse}`} />
        </div>
      )}
    </div>
  );
}

/** List of chat/call dropdown rows. Use for Messenger or Calls dropdown loading. */
export function ChatDropdownShimmer({
  mode,
  count = 4,
  surface = "light",
}: {
  mode: "chat" | "call"
  count?: number
  surface?: "light" | "dark"
}) {
  return (
    <div className="space-y-2 sm:space-y-3 max-h-64 sm:max-h-80 overflow-hidden">
      {Array.from({ length: count }).map((_, i) => (
        <ChatDropdownShimmerRow
          key={i}
          showActions={mode === "call"}
          surface={surface}
        />
      ))}
    </div>
  );
}

// ============== Groups ==============

/** Feed post shimmer: mimics group header + post card. Count by screen: 2 / 3 / 4 */
export function GroupsFeedShimmer() {
  const count = useFeedShimmerCount();
  return (
    <div className="space-y-2.5 w-full min-w-0">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="w-full min-w-0 overflow-hidden rounded-2xl border border-border-subtle bg-surface"
        >
          <div className="p-2 sm:p-3 border-b border-gray-100">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full animate-shimmer shrink-0 flex-shrink-0" />
              <div className="h-3 sm:h-4 w-20 sm:w-28 max-w-full animate-shimmer rounded flex-1 min-w-0" />
            </div>
          </div>
          <div className="p-3 sm:p-4 space-y-2 min-w-0">
            <div className="h-4 w-3/4 max-w-[14rem] sm:max-w-xs animate-shimmer rounded" />
            <div className="h-3 w-full max-w-full animate-shimmer rounded" />
            <div className="h-3 w-full max-w-full animate-shimmer rounded" />
            <div className="h-3 w-2/3 max-w-full animate-shimmer rounded" />
            <div className="flex gap-2 sm:gap-4 pt-2 flex-wrap">
              <div className="h-4 w-10 sm:w-12 animate-shimmer rounded shrink-0" />
              <div className="h-4 w-10 sm:w-12 animate-shimmer rounded shrink-0" />
              <div className="h-4 w-10 sm:w-12 animate-shimmer rounded shrink-0" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Group card grid shimmer. Pass count from useShimmerCount(). */
export function GroupsGridShimmer({ count }: { count: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface">
          <div className="h-28 sm:h-40 w-full animate-shimmer rounded-t-xl flex-shrink-0" />
          <div className="p-3 sm:p-4 space-y-2 min-w-0">
            <div className="h-5 w-3/4 max-w-full animate-shimmer rounded" />
            <div className="h-3 w-full max-w-full animate-shimmer rounded" />
            <div className="h-3 w-4/5 max-w-full animate-shimmer rounded" />
            <div className="flex gap-2 pt-2 flex-wrap">
              <div className="h-6 w-12 sm:w-14 animate-shimmer rounded-full shrink-0" />
              <div className="h-6 w-12 sm:w-14 animate-shimmer rounded-full shrink-0" />
            </div>
            <div className="h-8 sm:h-9 w-full max-w-full animate-shimmer rounded-lg mt-3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Feed of post shimmers for group detail. Pass count from useFeedShimmerCount(). */
export function GroupPostsFeedShimmer({ count }: { count: number }) {
  return (
    <div className="space-y-3 sm:space-y-4 w-full min-w-0">
      {Array.from({ length: count }).map((_, i) => (
        <PostCardShimmer key={i} />
      ))}
    </div>
  );
}

/** Full-page shimmer for group detail initial load. */
export function GroupDetailPageShimmer() {
  const feedCount = useFeedShimmerCount();
  return (
    <div className="min-h-screen  max-w-full 2xl:max-w-screen-2xl mx-auto w-full min-w-0 overflow-x-hidden">
      <div className="relative w-full">
        <div className="w-full h-40 sm:h-80 animate-shimmer" />
      </div>
      <div className="w-full min-w-0 border-b border-border-subtle bg-surface">
        <div className="px-3 sm:px-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="h-5 sm:h-6 w-32 sm:w-48 max-w-full animate-shimmer rounded min-w-0 flex-shrink" />
              <div className="h-3 sm:h-4 w-20 sm:w-24 animate-shimmer rounded hidden sm:block shrink-0" />
            </div>
            <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
              <div className="h-9 w-16 sm:w-20 animate-shimmer rounded-lg shrink-0" />
              <div className="h-9 w-20 sm:w-24 animate-shimmer rounded-lg shrink-0" />
            </div>
          </div>
          <div className="flex border-t border-gray-200 overflow-x-auto gap-2 py-2 scrollbar-hide min-w-0">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-9 w-14 sm:w-20 animate-shimmer rounded shrink-0 flex-shrink-0" />
            ))}
          </div>
        </div>
      </div>
      <div className=" py-4 sm:py-6 w-full min-w-0">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          <div className="lg:col-span-7 space-y-4 min-w-0 w-full">
            <GroupPostsFeedShimmer count={feedCount} />
          </div>
          <div className="lg:col-span-5 space-y-4 min-w-0 w-full">
            <div className="rounded-2xl border border-border-subtle bg-surface p-3 sm:p-4 lg:sticky lg:top-24">
              <div className="h-5 w-24 sm:w-28 max-w-full animate-shimmer rounded mb-3 sm:mb-4" />
              <div className="space-y-3">
                <div className="h-4 w-full max-w-full animate-shimmer rounded" />
                <div className="h-4 w-full max-w-full animate-shimmer rounded" />
                <div className="h-4 w-3/4 max-w-full animate-shimmer rounded" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============== Marketplace / TradeHub ==============

function SellingNavShimmer() {
  return (
    <>
      <div className="h-4 w-20 animate-shimmer rounded mb-3" />
      <div className="h-7 w-24 animate-shimmer rounded mb-3" />
      <div className="h-10 w-full animate-shimmer rounded-lg mb-3" />
      <div className="border-t border-border pt-2 space-y-2">
        {[1, 2].map((i) => (
          <div key={i} className="h-10 w-full animate-shimmer rounded-lg" />
        ))}
      </div>
    </>
  );
}

/** Browse product card grid. Matches ProductBrowseCard + MP.productGrid. */
export function MarketplaceGridShimmer({ count }: { count: number }) {
  return (
    <div className={MP.productGrid}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="overflow-hidden rounded-2xl border border-border-subtle bg-surface"
        >
          <div className="aspect-square w-full animate-shimmer" />
          <div className="flex flex-col gap-2 px-3 pt-2.5 pb-3">
            <div className="h-5 w-16 animate-shimmer rounded" />
            <div className="h-4 w-full animate-shimmer rounded" />
            <div className="h-3 w-2/3 animate-shimmer rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Horizontal listing row used on selling / buying list views. */
export function MarketplaceListShimmer({ count = 5 }: { count?: number }) {
  return (
    <div className={MP.listStack}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`${MP.card} ${MP.cardPadding}`}>
          <div className="flex gap-2">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg animate-shimmer shrink-0" />
            <div className="flex-1 min-w-0 space-y-2 py-0.5">
              <div className="h-5 w-20 animate-shimmer rounded" />
              <div className="h-4 w-3/4 max-w-sm animate-shimmer rounded" />
              <div className="h-3 w-40 animate-shimmer rounded" />
            </div>
          </div>
          <div className="flex gap-2 mt-3 pt-2 border-t border-border-subtle">
            <div className="h-9 flex-1 animate-shimmer rounded-lg" />
            <div className="h-9 w-20 animate-shimmer rounded-lg shrink-0" />
            <div className="h-9 w-9 animate-shimmer rounded-lg shrink-0" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Full-page shimmer for TradeHub browse Suspense fallback. */
export function MarketplacePageShimmer() {
  const count = useShimmerCount();
  return (
    <div className={MP.page}>
      <div className={MP.shell}>
        <aside className="hidden md:flex md:flex-col md:sticky md:top-16 md:h-[calc(100vh-4rem)] md:w-[280px] md:shrink-0 md:self-start bg-surface px-4 pt-3">
          <div className="h-8 w-28 animate-shimmer rounded mb-4" />
          <div className="space-y-2 mb-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 w-full animate-shimmer rounded-lg" />
            ))}
          </div>
          <div className="border-t border-border-subtle pt-3 space-y-2">
            <div className="h-5 w-16 animate-shimmer rounded mb-2" />
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-9 w-full animate-shimmer rounded-lg" />
            ))}
          </div>
        </aside>
        <main className={MP.mainBrowse}>
          <div className="flex flex-col gap-3 mb-3 md:flex-row md:items-center md:justify-between">
            <div className="h-7 w-40 animate-shimmer rounded" />
            <div className="h-10 w-full md:w-72 animate-shimmer rounded-full" />
          </div>
          <div className="flex gap-2 overflow-hidden mb-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-8 w-20 animate-shimmer rounded-full shrink-0" />
            ))}
          </div>
          <MarketplaceGridShimmer count={count} />
        </main>
      </div>
    </div>
  );
}

export function SellerDashboardContentShimmer() {
  return (
    <div className="space-y-6 max-w-4xl">
      <div className={`${MP.card} p-4 sm:p-5`}>
        <div className="h-6 w-28 animate-shimmer rounded mb-3" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="flex items-start gap-3 rounded-xl border border-border-subtle p-4"
            >
              <div className="w-6 h-6 rounded animate-shimmer shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-32 animate-shimmer rounded" />
                <div className="h-8 w-12 animate-shimmer rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className={`${MP.card} p-4 sm:p-5`}>
        <div className="flex items-center justify-between mb-3">
          <div className="h-6 w-36 animate-shimmer rounded" />
          <div className="hidden sm:block h-8 w-40 animate-shimmer rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex items-start gap-3 rounded-xl border border-border-subtle p-4"
            >
              <div className="w-6 h-6 rounded animate-shimmer shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-28 animate-shimmer rounded" />
                <div className="h-8 w-10 animate-shimmer rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SellerDashboardPageShimmer() {
  return (
    <div className={MP.page}>
      <div className={MP.shellFull}>
        <aside className={`hidden lg:block ${MP.sidebarFull}`}>
          <SellingNavShimmer />
        </aside>
        <main className={MP.main}>
          <div className="lg:hidden mb-4 space-y-3">
            <div className="h-4 w-20 animate-shimmer rounded" />
            <div className="h-7 w-28 animate-shimmer rounded" />
            <div className="flex gap-2">
              <div className="h-8 w-28 animate-shimmer rounded-full" />
              <div className="h-8 w-24 animate-shimmer rounded-full" />
            </div>
          </div>
          <SellerDashboardContentShimmer />
        </main>
      </div>
    </div>
  );
}

export function SellerListingsContentShimmer() {
  return (
    <>
      <div className={`${MP.statsGrid} mb-4`}>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className={`${MP.card} ${MP.cardPadding}`}>
            <div className="h-3 w-24 animate-shimmer rounded mb-2" />
            <div className="h-7 w-10 animate-shimmer rounded" />
          </div>
        ))}
      </div>
      <div className={`${MP.card} ${MP.cardPadding} mb-4`}>
        <div className="h-10 w-full max-w-md animate-shimmer rounded-md" />
      </div>
      <MarketplaceListShimmer count={4} />
    </>
  );
}

export function SellerListingsPageShimmer() {
  return (
    <div className={MP.page}>
      <div className={MP.shellFull}>
        <aside className={`hidden lg:block ${MP.sidebarFull}`}>
          <SellingNavShimmer />
          <div className="border-t border-border my-4" />
          <div className="h-5 w-16 animate-shimmer rounded mb-3" />
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-9 w-full animate-shimmer rounded-lg" />
            ))}
          </div>
        </aside>
        <main className={MP.main}>
          <div className="h-7 w-36 animate-shimmer rounded mb-4" />
          <SellerListingsContentShimmer />
        </main>
      </div>
    </div>
  );
}

export function BuyingPageShimmer() {
  const count = useShimmerCount();
  return (
    <div className={MP.page}>
      <div className={MP.shellFull}>
        <aside className={`hidden lg:block ${MP.sidebarFull}`}>
          <div className="h-4 w-20 animate-shimmer rounded mb-3" />
          <div className="h-7 w-24 animate-shimmer rounded mb-3" />
          <div className="border-t border-border pt-2 space-y-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 w-full animate-shimmer rounded-lg" />
            ))}
          </div>
        </aside>
        <main className={MP.main}>
          <div className="lg:hidden mb-3 space-y-3">
            <div className="h-4 w-20 animate-shimmer rounded" />
            <div className="h-7 w-24 animate-shimmer rounded" />
            <div className="flex gap-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-8 w-24 animate-shimmer rounded-full shrink-0" />
              ))}
            </div>
          </div>
          <div className="hidden lg:flex items-center justify-between mb-4">
            <div className="h-7 w-40 animate-shimmer rounded" />
            <div className="h-9 w-20 animate-shimmer rounded-lg" />
          </div>
          <MarketplaceGridShimmer count={count} />
        </main>
      </div>
    </div>
  );
}

export function CreateListingFormShimmer() {
  return (
    <div className="bg-surface rounded-2xl border border-border-subtle p-4 sm:p-6 space-y-5">
      <div>
        <div className="h-4 w-16 animate-shimmer rounded mb-2" />
        <div className="h-32 w-full animate-shimmer rounded-xl" />
      </div>
      {[1, 2].map((i) => (
        <div key={i}>
          <div className="h-4 w-20 animate-shimmer rounded mb-2" />
          <div className="h-11 w-full animate-shimmer rounded-lg" />
        </div>
      ))}
      <div>
        <div className="h-4 w-24 animate-shimmer rounded mb-2" />
        <div className="h-24 w-full animate-shimmer rounded-lg" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i}>
            <div className="h-4 w-16 animate-shimmer rounded mb-2" />
            <div className="h-11 w-full animate-shimmer rounded-lg" />
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-3 pt-2">
        <div className="h-11 w-24 animate-shimmer rounded-xl" />
        <div className="h-11 w-36 animate-shimmer rounded-xl" />
      </div>
    </div>
  );
}

export function CreateListingPageShimmer() {
  return (
    <div className="min-h-screen px-4 pb-8">
      <div className="flex gap-4 min-w-0 w-full max-w-screen-2xl mx-auto">
        <aside className="hidden lg:block w-[240px] shrink-0 py-6">
          <div className="h-4 w-24 animate-shimmer rounded" />
        </aside>
        <main className="flex-1 py-6 min-w-0 max-w-3xl">
          <div className="h-8 w-44 animate-shimmer rounded mb-6" />
          <CreateListingFormShimmer />
        </main>
      </div>
    </div>
  );
}

/** Friend/request/suggestion card grid shimmer. Pass count (e.g. useShimmerCount() * 2 for 4/8/12). */
export function FriendsGridShimmer({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-6 gap-3 sm:gap-4 w-full min-w-0">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-white rounded-lg shadow-sm overflow-hidden w-full min-w-0 flex flex-col"
        >
          <div className="w-full aspect-square animate-shimmer flex-shrink-0" />
          <div className="p-3 sm:p-4 space-y-2 min-w-0">
            <div className="h-4 w-3/4 max-w-full animate-shimmer rounded" />
            <div className="h-3 w-1/2 max-w-full animate-shimmer rounded" />
            <div className="flex gap-2 pt-2">
              <div className="h-8 w-1/2 max-w-full animate-shimmer rounded flex-shrink-0" />
              <div className="h-8 w-1/2 max-w-full animate-shimmer rounded flex-shrink-0" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function BirthdayListShimmer({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3 [--shimmer-from:#f3f4f6] [--shimmer-mid:#e5e7eb]" aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-2xl border border-border-subtle bg-surface p-3.5 sm:gap-4 sm:p-4"
        >
          <div className="h-12 w-12 shrink-0 animate-shimmer rounded-2xl sm:h-14 sm:w-14" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-2/3 max-w-48 animate-shimmer rounded" />
            <div className="h-3 w-1/3 max-w-24 animate-shimmer rounded" />
          </div>
          <div className="h-10 w-10 shrink-0 animate-shimmer rounded-xl" />
          <div className="h-10 w-9 shrink-0 animate-shimmer rounded-xl" />
        </div>
      ))}
    </div>
  );
}

export function BirthdayGridShimmer({ count = 8 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-3 [--shimmer-from:#f3f4f6] [--shimmer-mid:#e5e7eb] lg:grid-cols-4"
      aria-hidden="true"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex min-h-[148px] flex-col gap-4 rounded-2xl border border-border-subtle bg-surface p-4"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="h-12 w-12 shrink-0 animate-shimmer rounded-2xl sm:h-14 sm:w-14" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-3/4 max-w-40 animate-shimmer rounded" />
              <div className="h-3 w-1/2 max-w-28 animate-shimmer rounded" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="h-10 w-10 animate-shimmer rounded-xl" />
            <div className="h-10 w-9 animate-shimmer rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function FriendProfileCardsShimmer({
  count = 8,
  className = "grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4",
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div className={`${className} w-full min-w-0 [--shimmer-from:#f3f4f6] [--shimmer-mid:#e5e7eb]`}>
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex h-full flex-col overflow-hidden rounded-2xl border border-black/5 bg-white dark:border-white/10 dark:bg-surface"
        >
          <div className="aspect-[1.8/1] w-full animate-shimmer" />
          <div className="relative z-10 -mt-7 ml-4 h-14 w-14 shrink-0 rounded-full border-[3px] border-white bg-surface-tertiary animate-shimmer dark:border-surface" />
          <div className="flex flex-1 flex-col px-4 pb-4 pt-2">
            <div className="h-4 w-3/4 animate-shimmer rounded" />
            <div className="mt-2 h-3 w-1/2 animate-shimmer rounded" />
            <div className="mt-4 h-3 w-2/3 animate-shimmer rounded" />
            <div className="mt-auto space-y-2 pt-5">
              <div className="h-10 w-full animate-shimmer rounded-full" />
              <div className="h-10 w-full animate-shimmer rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Full-page shimmer for marketplace product detail loading. */
export function ProductDetailPageShimmer() {
  return (
    <div className="min-h-screen bg-surface pb-28 lg:pb-12">
      <div className="lg:hidden h-12 border-b border-border-subtle px-3 flex items-center justify-between">
        <div className="w-8 h-8 rounded-full animate-shimmer" />
        <div className="h-4 w-20 animate-shimmer rounded" />
        <div className="flex gap-2">
          <div className="w-8 h-8 rounded-full animate-shimmer" />
          <div className="w-8 h-8 rounded-full animate-shimmer" />
        </div>
      </div>
      <div className="max-w-6xl mx-auto w-full">
        <div className="hidden lg:block px-4 pt-4 pb-2">
          <div className="h-4 w-24 animate-shimmer rounded" />
        </div>
        <div className="lg:grid lg:grid-cols-12">
          <div className="lg:col-span-7 min-w-0">
            <div className="aspect-[4/3] animate-shimmer sm:aspect-[16/10] lg:mx-4 lg:aspect-[4/3] lg:rounded-2xl" />
            <div className="px-4 pt-5 space-y-3 lg:px-6">
              <div className="h-9 w-36 animate-shimmer rounded" />
              <div className="h-6 w-full max-w-md animate-shimmer rounded" />
              <div className="h-4 w-2/3 animate-shimmer rounded" />
              <div className="h-4 w-1/2 animate-shimmer rounded" />
            </div>
            <div className="mx-4 lg:mx-6 border-t border-border mt-6 pt-6">
              <div className="h-5 w-20 animate-shimmer rounded mb-4" />
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full animate-shimmer shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-32 animate-shimmer rounded" />
                  <div className="h-3 w-24 animate-shimmer rounded" />
                </div>
              </div>
            </div>
            <div className="mx-4 lg:mx-6 border-t border-border mt-6 pt-6 space-y-2">
              <div className="h-5 w-28 animate-shimmer rounded mb-3" />
              <div className="h-3 w-full animate-shimmer rounded" />
              <div className="h-3 w-full animate-shimmer rounded" />
              <div className="h-3 w-3/4 animate-shimmer rounded" />
            </div>
          </div>
          <div className="hidden lg:block lg:col-span-5 px-4 pt-2 space-y-3">
            <div className="h-10 w-40 animate-shimmer rounded" />
            <div className="h-6 w-full animate-shimmer rounded" />
            <div className="h-12 w-full animate-shimmer rounded-xl mt-6" />
            <div className="h-12 w-full animate-shimmer rounded-xl" />
          </div>
        </div>
      </div>
      <div className="lg:hidden fixed bottom-0 inset-x-0 border-t border-border-subtle bg-surface px-3 py-2.5 flex gap-2">
        <div className="flex-1 h-12 animate-shimmer rounded-xl" />
        <div className="flex-1 h-12 animate-shimmer rounded-xl" />
      </div>
    </div>
  );
}

// ============== My Orders ==============

/** Order card grid shimmer. Pass count from useShimmerCountMd(). */
export function MyOrdersGridShimmer({ count }: { count: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-1.5 sm:gap-2 w-full min-w-0">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-white rounded-lg border border-gray-100 overflow-hidden w-full min-w-0 flex flex-col"
        >
          <div className="relative">
            <div className="w-full h-36 animate-shimmer rounded-t-lg flex-shrink-0" />
            <div className="absolute top-1.5 right-1.5">
              <div className="h-4 w-14 animate-shimmer rounded-full" />
            </div>
          </div>
          <div className="px-3 pt-1.5 min-w-0">
            <div className="h-3.5 w-3/4 max-w-full animate-shimmer rounded mb-1.5" />
            <div className="h-3 w-1/2 max-w-full animate-shimmer rounded" />
          </div>
          <div className="p-3 min-w-0">
            <div className="grid grid-cols-2 gap-1.5 sm:gap-2 mb-2">
              <div className="h-3 w-full animate-shimmer rounded" />
              <div className="h-3 w-full animate-shimmer rounded" />
              <div className="h-3 w-full animate-shimmer rounded" />
              <div className="h-3 w-full animate-shimmer rounded" />
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-gray-100">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-full animate-shimmer shrink-0" />
                <div className="h-3 w-16 max-w-full animate-shimmer rounded" />
              </div>
              <div className="h-3 w-20 animate-shimmer rounded shrink-0" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** List-style shimmer matching the redesigned My Orders page. */
export function MyOrdersListShimmer({ count }: { count: number }) {
  return (
    <div className="flex flex-col gap-3 sm:gap-4 w-full min-w-0">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex gap-3 sm:gap-5 p-4 sm:p-5 bg-surface rounded-2xl shadow-sm ring-1 ring-border-subtle w-full min-w-0"
        >
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl animate-shimmer shrink-0" />
          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className="h-4 w-3/4 max-w-xs animate-shimmer rounded" />
                <div className="h-3 w-40 max-w-full animate-shimmer rounded" />
              </div>
              <div className="h-5 w-20 animate-shimmer rounded-full shrink-0" />
            </div>
            <div className="flex gap-3">
              <div className="h-3 w-12 animate-shimmer rounded" />
              <div className="h-3 w-16 animate-shimmer rounded" />
              <div className="h-3 w-24 animate-shimmer rounded" />
            </div>
            <div className="hidden sm:flex items-center gap-1 pt-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <React.Fragment key={n}>
                  <div className="w-2 h-2 rounded-full animate-shimmer" />
                  {n < 5 && <div className="flex-1 h-px max-w-8 animate-shimmer" />}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Full-page shimmer for order detail loading. */
export function OrderDetailPageShimmer() {
  return (
    <div className="min-h-screen  w-full min-w-0 overflow-x-hidden">
      <div className="w-full max-w-full 2xl:max-w-screen-2xl mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-6">
        <div className="h-4 w-28 animate-shimmer rounded mb-4" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
          <div className="lg:col-span-8 space-y-3 sm:space-y-4 min-w-0">
            <div className="flex gap-3">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg animate-shimmer shrink-0" />
              <div className="flex-1 space-y-2 min-w-0">
                <div className="h-4 w-3/4 max-w-full animate-shimmer rounded" />
                <div className="h-3.5 w-1/2 max-w-full animate-shimmer rounded" />
              </div>
            </div>
            <div className="bg-surface rounded-xl ring-1 ring-border-subtle p-3 sm:p-4 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex gap-3">
                  <div className="w-6 h-6 rounded-full animate-shimmer shrink-0" />
                  <div className="space-y-1.5 flex-1 pt-0.5">
                    <div className="h-3.5 w-32 animate-shimmer rounded" />
                    <div className="h-3 w-20 animate-shimmer rounded" />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-4 space-y-3 sm:space-y-4 min-w-0">
            <div className="bg-surface rounded-xl ring-1 ring-border-subtle p-3 sm:p-4 space-y-2.5">
              <div className="h-4 w-28 animate-shimmer rounded" />
              <div className="h-3.5 w-full animate-shimmer rounded" />
              <div className="h-3.5 w-full animate-shimmer rounded" />
              <div className="h-5 w-2/3 animate-shimmer rounded pt-1" />
            </div>
            <div className="bg-surface rounded-xl ring-1 ring-border-subtle p-3 sm:p-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full animate-shimmer shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 w-28 animate-shimmer rounded" />
                  <div className="h-3 w-16 animate-shimmer rounded" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============== Reels ==============

const REEL_TILE_ASPECTS = [
  "aspect-[9/16]",
  "aspect-[4/5]",
  "aspect-square",
  "aspect-[3/4]",
  "aspect-[9/14]",
  "aspect-[5/6]",
] as const;

/** Masonry reel-card grid shimmer (For You list, Explore, Saved, Liked, Reposted). */
export function ReelsGridShimmer({ count = 12 }: { count?: number }) {
  return (
    <div
      className="columns-3 gap-2 px-2.5 pt-2 sm:columns-4 sm:gap-2.5 sm:px-4 lg:columns-5 lg:px-5 xl:columns-6 2xl:columns-7 [column-fill:_balance]"
      aria-hidden
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="mb-2.5 break-inside-avoid sm:mb-3">
          <div
            className={`w-full overflow-hidden rounded-xl animate-shimmer ${REEL_TILE_ASPECTS[i % REEL_TILE_ASPECTS.length]}`}
          />
        </div>
      ))}
    </div>
  );
}

/** Compact row of shimmer tiles for infinite-scroll “load more”. */
export function ReelsGridLoadMoreShimmer({ count = 3 }: { count?: number }) {
  return (
    <div className="flex justify-center gap-2 px-2.5 py-4 sm:px-4" aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-20 w-14 animate-shimmer rounded-lg sm:h-24 sm:w-16" />
      ))}
    </div>
  );
}

/** Full analytics dashboard shimmer matching ReelsAnalyticsPanel layout. */
export function ReelsAnalyticsShimmer() {
  return (
    <div className="space-y-6" aria-hidden>
      {/* Overview banner */}
      <div className="rounded-2xl bg-surface-secondary px-4 py-5 ring-1 ring-border sm:px-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2.5 flex-1 min-w-0">
            <div className="h-3 w-16 animate-shimmer rounded" />
            <div className="h-8 w-48 max-w-full animate-shimmer rounded sm:h-9" />
            <div className="h-4 w-72 max-w-full animate-shimmer rounded" />
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="h-9 w-32 animate-shimmer rounded-full" />
            <div className="h-9 w-28 animate-shimmer rounded-full" />
          </div>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="rounded-2xl bg-surface-secondary px-3.5 py-3.5 ring-1 ring-border sm:px-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="h-3 w-12 animate-shimmer rounded" />
              <div className="h-3.5 w-3.5 animate-shimmer rounded" />
            </div>
            <div className="mt-3 h-7 w-10 animate-shimmer rounded" />
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Engagement mix */}
        <div className="rounded-2xl bg-surface-secondary/60 p-4 ring-1 ring-border lg:col-span-2 sm:p-5">
          <div className="mb-4 space-y-1.5">
            <div className="h-4 w-28 animate-shimmer rounded" />
            <div className="h-3 w-40 animate-shimmer rounded" />
          </div>
          <div className="space-y-3.5">
            {[72, 48, 28, 56].map((w, i) => (
              <div key={i}>
                <div className="mb-1.5 flex items-center justify-between">
                  <div className="h-3 w-14 animate-shimmer rounded" />
                  <div className="h-3 w-16 animate-shimmer rounded" />
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-secondary ring-1 ring-border/60">
                  <div className="h-full animate-shimmer rounded-full" style={{ width: `${w}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Top reels */}
        <div className="rounded-2xl bg-surface-secondary/60 p-4 ring-1 ring-border lg:col-span-3 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="space-y-1.5">
              <div className="h-4 w-20 animate-shimmer rounded" />
              <div className="h-3 w-24 animate-shimmer rounded" />
            </div>
            <div className="h-3 w-12 animate-shimmer rounded" />
          </div>
          <div className="-mx-1 divide-y divide-border/70">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-2 py-2">
                <div className="h-3 w-5 animate-shimmer rounded shrink-0" />
                <div className="h-14 w-10 shrink-0 animate-shimmer rounded-lg" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="h-3.5 w-28 max-w-full animate-shimmer rounded" />
                  <div className="h-3 w-36 max-w-full animate-shimmer rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Full-screen vertical player shimmer (For You / Following feed / My videos / detail). */
export function ReelsVerticalFeedShimmer({
  variant = "light",
}: {
  variant?: "light" | "dark"
}) {
  const dark = variant === "dark"
  return (
    <div
      className={`${
        dark
          ? "flex min-h-[calc(100dvh-3.5rem)] flex-col items-center justify-center lg:min-h-[calc(100dvh-4.5rem)]"
          : "fixed inset-0 z-40 flex items-center justify-center overflow-hidden lg:static lg:z-auto lg:min-h-[calc(100dvh-4.5rem)]"
      } ${dark ? "bg-black" : "bg-surface"}`}
      aria-hidden
    >
      <div
        className={`flex min-h-[100dvh] w-full items-center justify-center lg:min-h-[calc(100dvh-4.5rem)] ${
          dark ? "px-4" : "lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-x-5 lg:px-8 lg:pb-8 lg:pt-6"
        }`}
      >
        {!dark && (
          <div className="hidden min-w-0 justify-self-end self-end pb-1 lg:flex lg:w-full lg:max-w-[260px] lg:flex-col">
            <div className="flex items-center gap-2">
              <div className="h-10 w-10 animate-shimmer rounded-full" />
              <div className="space-y-2">
                <div className="h-3.5 w-28 animate-shimmer rounded" />
                <div className="h-3 w-20 animate-shimmer rounded" />
              </div>
            </div>
            <div className="mt-4 h-3 w-full animate-shimmer rounded" />
            <div className="mt-2 h-3 w-4/5 animate-shimmer rounded" />
          </div>
        )}

        <div
          className={`relative overflow-hidden bg-black ${
            dark
              ? "aspect-[9/16] max-h-[min(78dvh,720px)] w-full max-w-[420px] rounded-2xl ring-1 ring-white/10"
              : "h-[100dvh] w-full lg:aspect-[9/16] lg:h-[min(82dvh,720px)] lg:w-auto lg:rounded-2xl lg:shadow-xl lg:ring-1 lg:ring-black/10"
          }`}
        >
          <div className="absolute inset-0 animate-pulse bg-white/[0.04]" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/70" />
          <div className={`absolute bottom-0 inset-x-0 space-y-3 p-4 ${dark ? "" : "lg:hidden"}`}>
            <div className="flex items-center gap-2">
              <div className="h-9 w-9 animate-shimmer rounded-full bg-white/20" />
              <div className="h-3.5 w-28 animate-shimmer rounded bg-white/20" />
            </div>
            <div className="h-3 w-3/4 max-w-xs animate-shimmer rounded bg-white/20" />
            <div className="h-3 w-1/2 max-w-[12rem] animate-shimmer rounded bg-white/20" />
          </div>
          <div className={`absolute right-3 bottom-24 flex flex-col gap-4 ${dark ? "" : "lg:hidden"}`}>
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 w-10 animate-shimmer rounded-full bg-white/20" />
            ))}
          </div>
        </div>
        {!dark && (
          <div className="hidden min-w-0 justify-self-start self-end pb-1 lg:flex lg:flex-col lg:items-center lg:gap-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 w-10 animate-shimmer rounded-full" />
            ))}
          </div>
        )}
      </div>
      {!dark && (
        <div className="fixed bottom-0 left-0 right-0 z-[46] border-t border-border bg-surface/95 px-2 pb-[calc(0.4rem+env(safe-area-inset-bottom))] pt-1 lg:hidden">
          <div className="mx-auto grid max-w-lg grid-cols-5 items-end gap-0.5">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex h-10 items-center justify-center">
                <div
                  className={`animate-pulse ${
                    i === 3
                      ? "h-10 w-10 rounded-full bg-[var(--african-orange)]/40"
                      : "h-4 w-12 rounded bg-surface-tertiary"
                  }`}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Comments panel list shimmer. */
export function ReelCommentsShimmer({ count = 5 }: { count?: number }) {
  return (
    <div className="divide-y divide-border/40 px-3 py-2" aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex gap-3 py-3">
          <div className="h-9 w-9 shrink-0 animate-shimmer rounded-full" />
          <div className="min-w-0 flex-1 space-y-2 pt-0.5">
            <div className="h-3 w-24 animate-shimmer rounded" />
            <div className="h-3 w-full max-w-sm animate-shimmer rounded" />
            <div className="h-3 w-2/3 max-w-xs animate-shimmer rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Horizontal reels strip shimmer (home feed). */
export function ReelsStripShimmer() {
  return (
    <div className="rounded-xl border border-border overflow-hidden shadow-md " aria-hidden>
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <div className="flex items-center gap-2">
          <div className="h-5 w-5 animate-shimmer rounded" />
          <div className="h-4 w-24 animate-shimmer rounded" />
        </div>
        <div className="h-8 w-8 animate-shimmer rounded-full" />
      </div>
      <div className="flex gap-3 overflow-hidden px-4 pb-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-[180px] w-[100px] shrink-0 animate-shimmer rounded-xl sm:h-[200px] sm:w-[112px]" />
        ))}
      </div>
    </div>
  );
}
