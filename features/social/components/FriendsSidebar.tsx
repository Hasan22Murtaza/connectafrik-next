"use client";

import React, {
  createContext,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FiUserPlus, FiUsers } from "react-icons/fi";
import { IoHomeOutline } from "react-icons/io5";
import { LuCake, LuUserCheck } from "react-icons/lu";

export type FriendsSection = "home" | "requests" | "suggestions" | "all" | "birthdays";

interface FriendsSidebarProps {
  activeSection?: FriendsSection | null;
  requestCount?: number;
  onSectionSelect?: (section: FriendsSection) => void;
}

interface FriendsSidebarRequestContextValue {
  requestCount: number;
  setRequestCount: Dispatch<SetStateAction<number>>;
}

const FriendsSidebarRequestContext =
  createContext<FriendsSidebarRequestContextValue | null>(null);

export function FriendsSidebarRequestProvider({ children }: { children: ReactNode }) {
  const [requestCount, setRequestCount] = useState(0);
  const contextValue = useMemo(
    () => ({ requestCount, setRequestCount }),
    [requestCount]
  );

  return (
    <FriendsSidebarRequestContext.Provider value={contextValue}>
      {children}
    </FriendsSidebarRequestContext.Provider>
  );
}

export function useFriendsSidebarRequestCount() {
  const context = useContext(FriendsSidebarRequestContext);
  if (!context) {
    throw new Error("useFriendsSidebarRequestCount must be used within FriendsSidebarRequestProvider");
  }
  return context;
}

const menu: {
  key: FriendsSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: "home", label: "Home", icon: IoHomeOutline },
  { key: "requests", label: "Friend Requests", icon: FiUserPlus },
  { key: "suggestions", label: "Suggestions", icon: LuUserCheck },
  { key: "all", label: "All friends", icon: FiUsers },
  { key: "birthdays", label: "Birthdays", icon: LuCake },
];

const FriendsSidebar: React.FC<FriendsSidebarProps> = ({
  activeSection,
  requestCount,
  onSectionSelect,
}) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestContext = useContext(FriendsSidebarRequestContext);
  const sectionFromUrl = menu.find(({ key }) => key === searchParams.get("tab"))?.key;
  const selectedSection = activeSection ?? sectionFromUrl ?? "all";
  const displayedRequestCount = requestCount ?? requestContext?.requestCount ?? 0;

  const selectSection = (section: FriendsSection) => {
    if (onSectionSelect) {
      onSectionSelect(section);
      return;
    }
    router.replace(`/friends?tab=${section}`, { scroll: false });
  };

  return (
    <aside className="h-full w-full shrink-0 border-r border-gray-200 px-3 py-6 md:w-56">
      <div>
        <h2 className="mb-6 text-xl font-semibold text-content">Friends</h2>
        <nav className="space-y-1" aria-label="Friends navigation">
          {menu.map(({ key, label, icon: Icon }) => {
            const isActive = selectedSection === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => selectSection(key)}
                aria-current={isActive ? "page" : undefined}
                className={`group flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left transition-colors duration-200 ${
                  isActive
                    ? "bg-surface-secondary text-content"
                    : "text-content-secondary hover:bg-gray-50 hover:text-gray-700 dark:hover:bg-surface-hover dark:hover:text-content"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Icon
                    className={`text-md transition-colors ${
                      isActive
                        ? "text-content"
                        : "text-content-secondary group-hover:text-gray-600 dark:group-hover:text-content"
                    }`}
                  />
                  <span>{label}</span>
                </span>
                {displayedRequestCount > 0 && key === "requests" && (
                  <span className="rounded-full bg-primary-600 px-2 py-0.5 text-xs text-white">
                    {displayedRequestCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </aside>
  );
};

export default FriendsSidebar;
