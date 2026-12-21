/** Shared layout and spacing tokens for consistent marketplace UI. */
export const MP = {
  page: "min-h-screen  px-0 sm:px-0 ",
  shell: "flex gap-0 min-w-0 w-full",

  sidebar:
    "w-[280px] shrink-0 py-3 px-4 bg-surface  lg:sticky lg:top-18 lg:self-start lg:max-h-screen lg:overflow-y-auto",
  sidebarFull:
    "w-[280px] shrink-0 py-3 px-4 bg-surface lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:overflow-y-auto scrollbar-hover",
  shellFull: "flex gap-0 min-w-0 w-full min-h-[calc(100vh-4rem)]",
  sidebarRight:
    "w-[280px] shrink-0 py-4 px-4 lg:sticky lg:top-18 lg:self-start lg:max-h-screen lg:overflow-y-auto",
  sidebarBrowse:
    "hidden md:block sticky md:relative inset-y-0 left-0 z-20 w-[280px] shrink-0 py-3 px-4  sm:top-0 top-20 md:h-screen md:self-start md:overflow-y-auto scrollbar-hover",
  filterDrawer:
    "fixed inset-y-0 left-0 z-50 w-[min(100vw-48px,360px)] max-w-[360px] border-r border-border-subtle bg-surface flex flex-col transform transition-transform duration-300 ease-out",
  filterDrawerOpen: "translate-x-0",
  filterDrawerClosed: "-translate-x-full",

  main: "min-w-0 flex-1 px-3 py-4 sm:px-4",
  mainBrowse: "min-w-0 w-full flex-1 px-3 py-4 sm:px-4",

  productGrid:
    "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4",
  productGridCompact:
    "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4",
  sellerGrid: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 sm:gap-2",
  statsGrid: "grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-2",

  listStack: "space-y-1.5",
  listRow:
    "w-full flex items-center gap-3 p-3 bg-surface rounded-xl border border-border-subtle hover:bg-surface-hover transition-colors text-left",
  listThumb: "w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden bg-surface-secondary shrink-0",

  navList: "space-y-1",
  navItem:
    "group w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg transition-colors duration-200 text-sm cursor-pointer",
  navItemActive: "bg-surface-secondary text-content",
  navItemInactive:
    "text-content-secondary hover:bg-gray-50 hover:text-gray-700 dark:hover:bg-surface-hover dark:hover:text-content",
  navIcon: "w-4 h-4 shrink-0",
  navIconActive: "text-content",
  navIconInactive: "text-content-secondary",

  sidebarTitleBlock: "mb-3 px-1",
  sidebarTitle: "text-xl font-semibold text-content leading-tight",
  sidebarNav: "border-t border-border pt-2",

  section: "mb-4",
  sectionTitle: "text-sm font-semibold text-content mb-2",
  sectionDivider: "border-t border-border my-4",

  filterHeader: "flex items-center justify-between mb-2 px-1",
  filterTitle: "text-sm font-semibold text-content",
  filterClear: "text-primary-600 text-sm font-medium hover:underline",
  filterSectionBtn:
    "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-surface-secondary hover:bg-surface-hover text-sm font-semibold text-content transition-colors",
  filterOptionsList: "mt-1 mb-2 space-y-0.5",
  filterOption:
    "flex items-center gap-2.5 py-1.5 px-2.5 rounded-lg hover:bg-surface-hover cursor-pointer text-sm text-content",
  filterRadio:
    "h-4 w-4 cursor-pointer appearance-none rounded-full border-2 border-border bg-surface transition-colors hover:border-orange-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/30 focus-visible:ring-offset-0 checked:border-orange-500 checked:bg-[radial-gradient(circle,_white_0_32%,_#f97316_36%)]",

  card: "bg-surface rounded-xl border border-border-subtle",
  cardPadding: "p-2.5",

  sidebarRightStack: "space-y-2 sticky top-4",
  sidebarRightCard: "bg-surface rounded-xl border border-border-subtle",
  sidebarRightPadding: "p-3",

  searchInput:
    "w-full px-3 py-2 pl-9 bg-surface-input hover:bg-surface-hover focus-visible:bg-surface-hover border border-border rounded-full focus:border-border focus:ring-0 focus:outline-none transition-colors text-sm text-content placeholder:text-content-tertiary",
  selectInput:
    "w-full px-2.5 py-2 bg-surface-input hover:bg-surface-hover border-0 rounded-lg text-sm text-content focus:ring-2 focus:ring-orange-500 focus:outline-none cursor-pointer",

  backLink: "flex items-center gap-1.5 text-content-secondary hover:text-content text-sm",
  pageTitle: "text-xl font-bold text-content",
  pageTitleLg: "text-xl sm:text-2xl font-bold text-content",

  createListingBtn:
    "w-full mt-4 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-primary-50 text-primary-600 font-semibold text-sm hover:bg-primary-100 transition-colors dark:bg-primary-50/15",
  createListingBtnTop:
    "w-full mb-3 flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-primary-50 text-primary-600 font-semibold text-sm hover:bg-primary-100 transition-colors dark:bg-primary-50/15",
  createListingBtnInline:
    "w-full flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-primary-50 text-primary-600 font-semibold text-sm hover:bg-primary-100 transition-colors dark:bg-primary-50/15",
  sidebarHeader: "flex items-center justify-between mb-4",
  settingsBtn:
    "rounded-full p-2 text-content-secondary transition-colors hover:bg-surface-hover hover:text-content",

  headerRow: "flex items-center justify-between mb-3 flex-wrap gap-2",
  headerActions: "flex items-center gap-1.5 flex-wrap",
} as const;
