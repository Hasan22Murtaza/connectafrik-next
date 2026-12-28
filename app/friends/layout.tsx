import { Suspense } from "react";
import { getNoIndexMetadata } from '@/lib/seo'
import FriendsSidebar, {
  FriendsSidebarRequestProvider,
} from "@/features/social/components/FriendsSidebar";

export const metadata = getNoIndexMetadata()

export default function FriendsLayout({ children }: { children: React.ReactNode }) {
  return (
    <FriendsSidebarRequestProvider>
      <div className="mx-auto flex min-h-screen gap-6  pb-20 sm:pb-8">
        <aside className="fixed top-[55px] hidden h-[calc(100dvh-73px)] shrink-0 self-start overflow-y-auto bg-background md:block">
          <Suspense
            fallback={
              <div className="h-full w-56 border-r border-border-subtle px-3 py-6">
                <div className="mb-6 h-7 w-24 animate-pulse rounded bg-surface-tertiary" />
                <div className="space-y-4">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <div key={index} className="h-10 animate-pulse rounded-lg bg-surface-tertiary" />
                  ))}
                </div>
              </div>
            }
          >
            <FriendsSidebar />
          </Suspense>
        </aside>
        <main className="flex-1 max-w-full py-3 px-4 sm:py-6 md:ml-56">
          {children}
        </main>
      </div>
    </FriendsSidebarRequestProvider>
  );
}
