"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Bot,
  CalendarClock,
  Cpu,
  FileText,
  FolderKanban,
  FolderOpen,
  Inbox,
  Languages,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  UserPlus,
  Users,
  Workflow,
} from "lucide-react";
import { cn, timeAgo } from "@/lib/utils";
import { translator, type DictKey, type Locale } from "@/lib/i18n";

type NavItem = { href: string; labelKey: DictKey; icon: React.ComponentType<{ className?: string }> };

const GROUPS: { titleKey: DictKey; items: NavItem[] }[] = [
  {
    titleKey: "nav.workspace",
    items: [
      { href: "/chat", labelKey: "nav.chats", icon: MessageSquare },
      { href: "/projects", labelKey: "nav.projects", icon: FolderKanban },
      { href: "/agents", labelKey: "nav.agents", icon: Bot },
      { href: "/tasks", labelKey: "nav.tasks", icon: ListChecks },
      { href: "/approvals", labelKey: "nav.approvals", icon: ShieldCheck },
    ],
  },
  {
    titleKey: "nav.business",
    items: [
      { href: "/crm", labelKey: "nav.crm", icon: Users },
      { href: "/crm/pipeline", labelKey: "nav.pipeline", icon: Workflow },
      { href: "/research", labelKey: "nav.research", icon: Search },
      { href: "/leadgen", labelKey: "nav.leadgen", icon: UserPlus },
      { href: "/inbox", labelKey: "nav.inbox", icon: Inbox },
      { href: "/follow-ups", labelKey: "nav.followups", icon: CalendarClock },
      { href: "/proposals", labelKey: "nav.proposals", icon: FileText },
      { href: "/creative", labelKey: "nav.creative", icon: Sparkles },
      { href: "/analytics", labelKey: "nav.analytics", icon: BarChart3 },
    ],
  },
  {
    titleKey: "nav.system",
    items: [
      { href: "/knowledge", labelKey: "nav.knowledge", icon: BookOpen },
      { href: "/files", labelKey: "nav.files", icon: FolderOpen },
      { href: "/integrations", labelKey: "nav.integrations", icon: Plug },
      { href: "/models", labelKey: "nav.models", icon: Cpu },
      { href: "/admin", labelKey: "nav.admin", icon: LayoutDashboard },
      { href: "/settings", labelKey: "nav.settings", icon: Users },
    ],
  },
];

export type ShellUser = {
  name: string;
  email: string;
  role: string;
  orgName: string;
};

export type ShellConversation = { id: string; title: string; updatedAt: string };

export function AppShell({
  user,
  conversations,
  locale,
  children,
}: {
  user: ShellUser;
  conversations: ShellConversation[];
  locale: Locale;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState("");
  const pathname = usePathname();
  const router = useRouter();
  const t = translator(locale);

  useEffect(() => {
    setCollapsed(localStorage.getItem("chwix-sidebar") === "collapsed");
  }, []);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem("chwix-sidebar", next ? "collapsed" : "open");
  }

  const filtered = useMemo(
    () =>
      conversations.filter((c) =>
        c.title.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [conversations, query],
  );

  const nav = (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("flex items-center gap-2 px-3 py-3", collapsed && "justify-center")}>
        <Link href="/chat" className="flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-chwix font-display text-lg font-bold text-ink">
            C
          </span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate font-display text-[15px] leading-4">CHWIX AI</span>
              <span className="block truncate text-[10px] uppercase tracking-[0.16em] text-muted dark:text-night-muted">
                Agency OS
              </span>
            </span>
          )}
        </Link>
      </div>

      <div className={cn("px-3 pb-2", collapsed && "px-2")}>
        <Link
          href="/chat?new=1"
          onClick={() => setMobileOpen(false)}
          className={cn(
            "flex w-full items-center gap-2 rounded-xl bg-chwix px-3 py-2 text-sm font-semibold text-ink transition hover:bg-chwix-deep",
            collapsed && "justify-center px-2",
          )}
          title={t("nav.newChat")}
        >
          <Plus className="h-4 w-4" />
          {!collapsed && <span>{t("nav.newChat")}</span>}
        </Link>
      </div>

      {!collapsed && (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute inset-y-0 start-2.5 my-auto h-3.5 w-3.5 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("nav.search")}
              className="input h-8 ps-8 text-[13px]"
            />
          </div>
        </div>
      )}

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {filtered.length > 0 && !collapsed && (
          <div className="mb-2">
            <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted dark:text-night-muted">
              {t("nav.chats")}
            </p>
            <ul className="space-y-0.5">
              {filtered.slice(0, 8).map((c) => {
                const active = pathname === `/chat/${c.id}`;
                return (
                  <li key={c.id}>
                    <Link
                      href={`/chat/${c.id}`}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[13px] transition",
                        active
                          ? "bg-black/[0.06] font-medium dark:bg-white/10"
                          : "text-muted hover:bg-black/[0.04] hover:text-ink dark:text-night-muted dark:hover:bg-white/5 dark:hover:text-night-ink",
                      )}
                    >
                      <span className="truncate">{c.title}</span>
                      <span className="shrink-0 text-[10px] opacity-70">{timeAgo(c.updatedAt)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {GROUPS.map((group) => (
          <div key={group.titleKey} className="mb-2">
            {!collapsed && (
              <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted dark:text-night-muted">
                {t(group.titleKey)}
              </p>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active =
                  pathname === item.href ||
                  (item.href !== "/chat" && pathname.startsWith(item.href + "/")) ||
                  (item.href === "/crm" && pathname === "/crm");
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      title={t(item.labelKey)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition",
                        collapsed && "justify-center",
                        active
                          ? "bg-black/[0.06] font-medium text-ink dark:bg-white/10 dark:text-night-ink"
                          : "text-muted hover:bg-black/[0.04] hover:text-ink dark:text-night-muted dark:hover:bg-white/5 dark:hover:text-night-ink",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate">{t(item.labelKey)}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-line p-2 dark:border-night-line">
        <div className={cn("flex items-center gap-2 rounded-xl px-2 py-1.5", collapsed && "justify-center")}>
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-white dark:bg-chwix dark:text-ink">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          {!collapsed && (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{user.name}</span>
              <span className="block truncate text-[10px] uppercase tracking-wide text-muted dark:text-night-muted">
                {user.role} · {user.orgName}
              </span>
            </span>
          )}
        </div>
        {!collapsed && (
          <div className="mt-1 flex items-center gap-1">
            <ThemeToggle />
            <LocaleToggle locale={locale} />
            <button
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                router.push("/login");
              }}
              className="btn-quiet ms-auto px-2 py-1 text-[12px]"
              title={t("common.signOut")}
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside
        className={cn(
          "hidden shrink-0 border-e border-line bg-ivory/80 backdrop-blur transition-all dark:border-night-line dark:bg-night-panel/60 md:block",
          collapsed ? "w-[64px]" : "w-[264px]",
        )}
      >
        {nav}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-[280px] border-e border-line bg-ivory dark:border-night-line dark:bg-night-bg">
            {nav}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3 dark:border-night-line md:px-4">
          <button className="btn-quiet p-1.5 md:hidden" onClick={() => setMobileOpen(true)} aria-label="Menu">
            <Menu className="h-4 w-4" />
          </button>
          <button className="btn-quiet hidden p-1.5 md:inline-flex" onClick={toggleCollapsed} aria-label="Toggle sidebar">
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
          <span className="truncate text-[12px] text-muted dark:text-night-muted">
            {user.orgName} <span className="mx-1 opacity-40">/</span> CHWIX AI
          </span>
          <div className="ms-auto flex items-center gap-1 md:hidden">
            <ThemeToggle />
          </div>
        </header>
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</main>
      </div>
    </div>
  );
}

function ThemeToggle() {
  return (
    <button
      className="btn-quiet p-1.5"
      aria-label="Toggle theme"
      onClick={() => {
        const root = document.documentElement;
        const dark = root.classList.toggle("dark");
        localStorage.setItem("chwix-theme", dark ? "dark" : "light");
      }}
    >
      <Sun className="h-3.5 w-3.5 dark:hidden" />
      <Moon className="hidden h-3.5 w-3.5 dark:block" />
    </button>
  );
}

function LocaleToggle({ locale }: { locale: Locale }) {
  const router = useRouter();
  return (
    <button
      className="btn-quiet gap-1 p-1.5 text-[11px]"
      aria-label="Switch language"
      onClick={() => {
        const next = locale === "ar" ? "en" : "ar";
        document.cookie = `chwix_locale=${next}; path=/; max-age=31536000`;
        router.refresh();
      }}
    >
      <Languages className="h-3.5 w-3.5" />
      {locale === "ar" ? "EN" : "AR"}
    </button>
  );
}
