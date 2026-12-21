"use client";

import {
  getStripeConnectStatus,
  startStripeConnectOnboarding,
} from "@/features/marketplace/services/adminService";
import { AlertCircle, CheckCircle, CreditCard, ExternalLink } from '@/shared/icons';
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";

const StripeConnectSettings: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);

  const loadStatus = async () => {
    try {
      setLoading(true);
      const data = await getStripeConnectStatus();
      setStatus(data);
    } catch {
      toast.error("Failed to load Stripe Connect status");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const { url } = await startStripeConnectOnboarding();
      window.location.href = url;
    } catch {
      toast.error("Failed to start Stripe Connect onboarding");
      setConnecting(false);
    }
  };

  if (loading) {
    return (
      <div className="animate-pulse rounded-2xl border border-border-subtle bg-surface p-4 sm:p-6">
        <div className="h-6 bg-surface-tertiary rounded w-1/2 mb-4" />
        <div className="h-20 bg-surface-tertiary rounded" />
      </div>
    );
  }

  const enabled = Boolean(status?.enabled);
  const onboarded = Boolean(status?.stripe_connect_onboarded);
  const payoutsEnabled = Boolean(status?.stripe_connect_payouts_enabled);
  const reserveBalance = Number(status?.seller_reserve_balance ?? 0);

  return (
    <div className="rounded-2xl border border-border-subtle bg-surface">
    <div className="border-b border-border-subtle p-4 sm:p-6">
        <div className="flex items-center gap-3">
          <CreditCard className="w-6 h-6 text-indigo-600" />
          <div>
            <h2 className="text-xl font-semibold text-content">Stripe Connect</h2>
            <p className="text-sm text-content-secondary mt-1">
              Receive payouts directly to your Stripe account.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-6">
        {!enabled && (
          <div className="rounded-xl border border-yellow-200 bg-yellow-50 p-4 text-sm text-yellow-800 dark:border-yellow-800 dark:bg-yellow-950/30 dark:text-yellow-200">
            Stripe Connect is not configured on this platform yet.
          </div>
        )}

        {onboarded && payoutsEnabled ? (
          <div className="flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 p-4 dark:border-green-900 dark:bg-green-950/30">
            <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-green-600 dark:text-green-300" />
            <div>
              <p className="font-medium text-green-800 dark:text-green-200">Stripe Connect active</p>
              <p className="mt-1 text-sm text-green-700 dark:text-green-300">
                Your account is ready to receive international payouts after delivery confirmation.
              </p>
            </div>
          </div>
        ) : onboarded ? (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
            <p className="text-sm text-amber-800 dark:text-amber-200">
              Onboarding submitted - Stripe is verifying your account. Check back shortly.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
            Connect your Stripe account to receive payouts after delivery confirmation.
          </div>
        )}

        {reserveBalance !== 0 && (
          <div className="text-sm text-content-secondary">
            Seller reserve balance:{" "}
            <span className="font-medium">${reserveBalance.toLocaleString()}</span>
            <span className="text-content-tertiary ml-1">(chargeback protection)</span>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          {enabled && (
            <button
              onClick={handleConnect}
              disabled={connecting}
              className="btn-primary flex items-center gap-2 hover:!shadow-none disabled:opacity-50"
            >
              <ExternalLink className="w-4 h-4" />
              {onboarded ? "Update Stripe account" : "Connect with Stripe"}
            </button>
          )}
          <button
            onClick={loadStatus}
            disabled={loading}
            className="px-4 py-2 border border-border rounded-lg text-sm hover:bg-surface-hover"
          >
            Refresh status
          </button>
        </div>
      </div>
    </div>
  );
};

export default StripeConnectSettings;
