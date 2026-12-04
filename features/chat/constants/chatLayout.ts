/** Shared layout tokens for chat UI (theme-aware). */
export const CH = {
  pageShell:
    "chat-page mx-auto flex h-[calc(100dvh-6.5rem)] w-full max-w-full overflow-hidden rounded-none border border-border bg-surface sm:h-[calc(100dvh-7rem)] md:h-[calc(100dvh-4rem)]",
  sidebar:
    "w-full max-w-sm shrink-0 ",
  sidebarHeader: "border-b border-border bg-surface px-4 py-4",
  sidebarTitle: "text-xl font-semibold text-content",
  searchInput:
    "w-full rounded-xl border border-border/80 bg-surface-secondary px-3.5 py-2.5 text-sm text-content placeholder:text-content-tertiary outline-none transition focus:border-border focus:bg-surface focus:ring-0",
  threadRow:
    "group relative flex w-full cursor-pointer items-start gap-3 border-b border-border-subtle px-4 py-3 text-left transition hover:bg-surface",
  threadRowActive: "bg-surface",
  emptyPane: "flex h-full w-full flex-col items-center justify-center  px-6",
  dropdown:
    "absolute z-[120] mt-2 w-65 max-w-[90vw] overflow-hidden rounded-2xl border border-border/70 bg-surface-elevated p-1.5 shadow-[0_12px_40px_rgba(11,20,26,0.14)] animate-[chatFadeIn_140ms_ease-out] sm:w-80",
  dropdownSearch:
    "w-full rounded-xl border border-border/80 bg-surface-secondary px-3.5 py-2.5 text-sm text-content placeholder:text-content-tertiary outline-none focus:border-border focus:bg-surface focus:ring-0",
  windowHeader: "flex items-center justify-between border-b border-border  p-2",
  messageArea: "flex flex-col space-y-3 overflow-y-auto overflow-x-hidden  px-3 py-2 sm:space-y-4 sm:px-4 sm:py-3",
  composer: "border-t border-border  px-2 py-2 sm:px-3 sm:py-3",
  composerInput:
    "min-w-0 flex-1 rounded-full border border-border bg-surface px-3 py-2 text-sm text-content focus:border-primary focus:outline-none",
  sendBtn:
    "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-[#22c55e] text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:w-9",
} as const
