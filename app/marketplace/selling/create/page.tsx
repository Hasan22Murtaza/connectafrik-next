"use client";

import { useAuth } from "@/contexts/AuthContext";
import CreateProductForm from "@/features/marketplace/components/CreateProductForm";
import { CreateListingPageShimmer } from "@/shared/components/ui/ShimmerLoaders";
import { ArrowLeft, Lightbulb, Shield } from '@/shared/icons';
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useEffect, useMemo } from "react";

const CreateListingPageContent: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const editProductId = useMemo(() => {
    const id = searchParams.get("edit")?.trim();
    return id || undefined;
  }, [searchParams]);
  const isEditMode = Boolean(editProductId);
  const pageTitle = isEditMode ? "Edit Listing" : "Create Listing";

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      const redirect = editProductId
        ? `/marketplace/selling/create?edit=${editProductId}`
        : "/marketplace/selling/create";
      router.replace(`/signin?redirect=${encodeURIComponent(redirect)}`);
    }
  }, [user, authLoading, router, editProductId]);

  if (authLoading || !user) {
    return <CreateListingPageShimmer />;
  }

  return (
    <div className="min-h-screen px-4 pb-8">
      <div className="flex gap-4 min-w-0 w-full max-w-screen-2xl mx-auto">
        <aside className="hidden lg:block w-[240px] shrink-0 py-6">
          <button
            type="button"
            onClick={() => router.push("/marketplace")}
            className="flex items-center gap-2 text-content-secondary hover:text-content mb-2 text-sm px-2"
          >
            <ArrowLeft className="w-4 h-4" />
            My Listings
          </button>

        </aside>

        <main className="flex-1 py-6 min-w-0 max-w-3xl">
          <div className="lg:hidden mb-6">
            <button
              type="button"
              onClick={() => router.push("/marketplace/selling")}
              className="flex items-center gap-2 text-content-secondary hover:text-content mb-3 text-sm"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to listings
            </button>
            <h1 className="text-2xl font-bold text-content">{pageTitle}</h1>

          </div>

          <div className="hidden lg:block mb-6">
            <h1 className="text-2xl font-bold text-content">{pageTitle}</h1>

          </div>

          <CreateProductForm
            productId={editProductId}
            onCancel={() => router.push("/marketplace/selling")}
            onSuccess={() => router.push("/marketplace/selling")}
          />
        </main>

        <aside className="hidden xl:block w-[280px] shrink-0 py-6">
          <div className="sticky top-20 space-y-4">
            <div className="rounded-2xl border border-border-subtle bg-surface p-4">
              <div className="flex items-start gap-3">
                <Lightbulb className="w-5 h-5 text-primary-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-semibold text-content text-sm mb-2">Listing tips</h3>
                  <ul className="text-xs text-content-secondary space-y-2">
                    <li>Use clear, well-lit photos from multiple angles.</li>
                    <li>Write a descriptive title with key details.</li>
                    <li>Set a fair price in your local currency.</li>
                    <li>Add your city so nearby buyers can find you.</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-blue-100 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30">
              <div className="flex items-start gap-3">
                <Shield className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-300" />
                <div>
                  <h3 className="mb-1 text-sm font-semibold text-blue-900 dark:text-blue-200">Stay safe</h3>
                  <p className="text-xs leading-relaxed text-blue-800 dark:text-blue-300">
                    Meet in a public place, inspect the item, and arrange payment directly
                    with the buyer. Do not send money in advance.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

const CreateListingPage: React.FC = () => {
  return (
    <Suspense fallback={<CreateListingPageShimmer />}>
      <CreateListingPageContent />
    </Suspense>
  );
};

export default CreateListingPage;
