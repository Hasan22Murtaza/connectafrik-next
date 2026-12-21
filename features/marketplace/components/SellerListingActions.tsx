"use client";

import { Product } from "@/shared/types";
import {
  Check,
  ExternalLink,
  MessageCircle,
  MoreHorizontal,
  Pause,
  Pencil,
  RefreshCw,
  Share2,
  Trash2,
  Users,
} from '@/shared/icons';
import React, { useEffect, useRef, useState } from "react";

export type ListingActionMenuItem =
  | "renew"
  | "pending"
  | "view"
  | "list-elsewhere"
  | "edit"
  | "delete"
  | "messages";
interface SellerListingActionsProps {
  isActive: boolean;
  isPending: boolean;
  markingSold?: boolean;
  onMarkAsSold: () => void;
  onShare: () => void;
  onMenuAction: (action: ListingActionMenuItem) => void;
}

const SellerListingActions: React.FC<SellerListingActionsProps> = ({
  isActive,
  isPending,
  markingSold,
  onMarkAsSold,
  onShare,
  onMenuAction,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [menuOpen]);

  const menuItems: {
    action: ListingActionMenuItem;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    destructive?: boolean;
    hidden?: boolean;
  }[] = [
      {
        action: "renew",
        label: "Mark as available",
        icon: RefreshCw,
        hidden: isActive,
      },
      {
        action: "pending",
        label: "Mark as pending",
        icon: Pause,
        hidden: !isActive,
      },
      { action: "view", label: "View listing", icon: ExternalLink },
      {
        action: "list-elsewhere",
        label: "Promote listing",
        icon: Users,
      },
      { action: "edit", label: "Edit listing", icon: Pencil },
      { action: "messages", label: "View messages", icon: MessageCircle },
      { action: "delete", label: "Delete listing", icon: Trash2, destructive: true },

    ];

  const handleMenuClick = (action: ListingActionMenuItem) => {
    setMenuOpen(false);
    onMenuAction(action);
  };

  return (
    <div className="flex items-center gap-1.5 pt-2 mt-2 border-t border-border-subtle">
      {isActive && (
        <button
          type="button"
          onClick={onMarkAsSold}
          disabled={markingSold}
          className="flex-1 min-w-0 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
        >
          <Check className="w-3.5 h-3.5 shrink-0" />
          {markingSold ? "Updating..." : "Mark as sold"}
        </button>
      )}

      {isPending && (
        <span className="flex-1 rounded-lg bg-yellow-50 px-2.5 py-2 text-center text-sm font-medium text-yellow-800 dark:bg-yellow-500/15 dark:text-yellow-300">
          Pending
        </span>
      )}

      {!isActive && !isPending && (
        <button
          type="button"
          onClick={() => onMenuAction("renew")}
          className="flex-1 min-w-0 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-surface-secondary hover:bg-surface-hover text-content text-sm font-semibold transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
          Mark as available
        </button>
      )}

      <button
        type="button"
        onClick={onShare}
        className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-surface-secondary hover:bg-surface-hover text-content text-sm font-semibold transition-colors shrink-0"
      >
        <Share2 className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Share</span>
      </button>

      <div className="relative shrink-0" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          className="flex items-center justify-center w-9 h-9 rounded-lg bg-surface-secondary hover:bg-surface-hover text-content transition-colors"
          aria-label="More listing options"
          aria-expanded={menuOpen}
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>

        {menuOpen && (
          <div className="absolute right-0 bottom-full z-30 mb-2 w-52 rounded-lg border border-border-subtle bg-surface py-1">
            {menuItems
              .filter((item) => !item.hidden)
              .map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.action}
                    type="button"
                    onClick={() => handleMenuClick(item.action)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm text-left transition-colors ${item.destructive
                        ? "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                        : "text-content hover:bg-surface-hover"
                      }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 " />
                    {item.label}
                  </button>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
};

export function getListingState(product: Product) {
  const isPending = !product.is_available && product.stock_quantity > 0;
  const isActive = product.is_available && product.stock_quantity > 0;
  const isSold = !isActive && !isPending;

  let statusLabel = "Active";
  let statusClassName = "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300";

  if (isPending) {
    statusLabel = "Pending";
    statusClassName = "bg-yellow-100 text-yellow-800 dark:bg-yellow-500/15 dark:text-yellow-300";
  } else if (isSold) {
    statusLabel = "Sold";
    statusClassName = "bg-surface-secondary text-content";
  }

  return { isActive, isPending, isSold, statusLabel, statusClassName };
}

export function getListingTip(title: string): string | null {
  if (title.trim().length < 20) {
    return "Tip: Add a longer title";
  }
  return null;
}

export default SellerListingActions;
