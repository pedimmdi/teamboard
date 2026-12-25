"use client";

import { useLocale } from "@/lib/preferences";
import Link from "next/link";
import { ChatUnreadProvider, ChatUnreadBadge, useChatUnread } from "@/components/chats/chat-unread";
import ChatIcon from "@/components/chats/chat-icon";
import ReportIcon from "@/components/reports/report-icon";
import CalendarIcon from "@/components/calendar/calendar-icon";
import Avatar from "@/components/ui/Avatar";
import BrandWordmark from "@/components/ui/BrandWordmark";
import DesignIcon from "@/components/ui/DesignIcon";
import { PreferencesControls } from "@/components/preferences-controls";
import { RouteFeedback, RouteLoading } from "@/components/route-feedback";
import { DashboardProfiler } from "@/components/ui/dashboard-profiler";
import { BellIcon, NotificationCountProvider, useNotificationCount } from "./notifications/notification-count";
import WorkspaceSwitcher from "./workspace-switcher";
import { useParams, usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  dashboardWorkspaceKey,
  loadDashboardWorkspace,
} from "./dashboard-workspace";

import { useAuth } from "@/lib/auth";
import { websitePath } from "@/lib/website";

import styles from "./dashboard.module.css";
import mobile from "./account-mobile.module.css";

type DashboardLayoutProps = {
  children: ReactNode;
};

function DashboardBrand() {
  const { locale, t } = useLocale();
  return (
    <Link href={websitePath("/", locale)} className={styles.brand} aria-label={t("Public website", "وب‌سایت تیم بورد")}>
      <BrandWordmark locale={locale} />
    </Link>
  );
}

function UserIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="6.5" r="3" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M4.5 16.5C4.5 13.6 6.75 11.5 10 11.5C13.25 11.5 15.5 13.6 15.5 16.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect
        x="4"
        y="8"
        width="12"
        height="9"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M6.5 8V6C6.5 4.07 8.07 2.5 10 2.5C11.93 2.5 13.5 4.07 13.5 6V8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MonitorIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect
        x="2.5"
        y="3"
        width="15"
        height="10"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M7 17H13M10 13V17"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M8 3H4.5C3.67 3 3 3.67 3 4.5V15.5C3 16.33 3.67 17 4.5 17H8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M11 6L15 10L11 14M7.5 10H15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HomeIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M2.5 9 10 2.75 17.5 9M4.5 7.5V17h4v-5h3v5h4V7.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function NavItem({
  href,
  label,
  active,
  icon,
  trailing,
  accessibleLabel,
}: {
  href: string | null;
  label: string;
  active: boolean;
  icon: ReactNode;
  trailing?: ReactNode;
  accessibleLabel?: string;
}) {
  if (!href) {
    return (
      <span
        className={styles.navItem + " " + styles.navItemDisabled}
        aria-disabled="true"
      >
        <span className={styles.navIcon}>{icon}</span>
        <span>{label}</span>
      </span>
    );
  }
  return (
    <Link
      aria-current={active ? "page" : undefined}
      aria-label={accessibleLabel}
      href={href}
      className={`${styles.navItem} ${active ? styles.navItemActive : ""}`}
    >
      <span className={styles.navIcon}>{icon}</span>
      <span>{label}</span>
      {trailing}
    </Link>
  );
}

function WorkspaceNavigation({
  workspaceBase,
  pathname,
  canManageInvitations,
  mobile = false,
}: {
  mobile?: boolean;
  workspaceBase: string | null;
  pathname: string;
  canManageInvitations?: boolean;
}) {
  const { t } = useLocale();
  const { summary } = useChatUnread();
  const dashboardItem = (<NavItem href={workspaceBase ? `${workspaceBase}/dashboard` : "/dashboard"}
        label={t("Dashboard", "داشبورد")} active={pathname === `${workspaceBase}/dashboard`} icon={<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>} />);
  return (
    <>
      {!mobile && dashboardItem}
      <NavItem
        href={workspaceBase ? `${workspaceBase}/projects` : null}
        label={t("Projects", "پروژه‌ها")}
        active={pathname.startsWith(`${workspaceBase}/projects`)}
        icon={<svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M2 5a2 2 0 0 1 2-2h3l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5Z"
            stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>}
      />
      <NavItem
        href={workspaceBase ? `${workspaceBase}/calendar` : null}
        label={t("Calendar", "تقویم")}
        active={pathname === `${workspaceBase}/calendar`}
        icon={<CalendarIcon />}
      />
      {mobile && dashboardItem}
      <NavItem href={workspaceBase ? `${workspaceBase}/chats` : null}
        label={t("Chats", "گفت‌وگوها")} active={pathname === `${workspaceBase}/chats`} icon={<ChatIcon />} trailing={<span className={styles.chatBadge}><ChatUnreadBadge count={summary.unread_count} /></span>} />
      {!mobile && <WorkspaceManagementNavigation workspaceBase={workspaceBase} pathname={pathname} canManageInvitations={canManageInvitations} />}
    </>
  );
}

function WorkspaceManagementNavigation({ workspaceBase, pathname, canManageInvitations }: {
  workspaceBase: string | null;
  pathname: string;
  canManageInvitations?: boolean;
}) {
  const { t } = useLocale();
  return (
    <>
      <NavItem href={workspaceBase ? `${workspaceBase}/reports` : null}
        label={t("Reports", "گزارش‌ها")} active={pathname === `${workspaceBase}/reports`} icon={<ReportIcon />} />
      <NavItem href={workspaceBase ? `${workspaceBase}/members` : null}
        label={t("Members", "اعضا")}
        active={pathname === `${workspaceBase}/members`}
        icon={<DesignIcon name="users" />} />
      {workspaceBase && canManageInvitations && <NavItem href={`${workspaceBase}/invitations`}
        label={t("Invitations", "دعوت‌ها")} active={pathname === `${workspaceBase}/invitations`}
        icon={<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.5" y="4.5" width="15" height="11" rx="2" stroke="currentColor" strokeWidth="1.5" /><path d="m3.5 6 6.5 5 6.5-5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>} />}
      <NavItem
        href={workspaceBase ? `${workspaceBase}/ai-identities` : null}
        label={t("Manage AI identities", "مدیریت هویت‌های هوش مصنوعی")}
        active={pathname.startsWith(`${workspaceBase}/ai-identities`)}
        icon={<DesignIcon name="users" />}
      />
      <NavItem href={workspaceBase ? `${workspaceBase}/settings` : null}
        label={t("Settings", "تنظیمات")} active={pathname === `${workspaceBase}/settings`}
        icon={<DesignIcon name="settings" />} />
    </>
  );
}

function getInitials(firstName: string, lastName: string) {
  const first = firstName.trim().charAt(0);
  const last = lastName.trim().charAt(0);

  return `${first}${last}`.toUpperCase() || "U";
}

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  return (
    <NotificationCountProvider>
      <DashboardProfiler><DashboardShell>{children}</DashboardShell></DashboardProfiler>
    </NotificationCountProvider>
  );
}

function DashboardShell({ children }: DashboardLayoutProps) {
  const { locale, t, formatNumber } = useLocale();
  const { count } = useNotificationCount();
  const moreMenu = useRef<HTMLDetailsElement>(null);
  const moreTrigger = useRef<HTMLElement>(null);
  const signOutDestination = useRef<string | null>(null);
  const [signOutState, setSignOutState] = useState<"idle" | "pending" | "error">("idle");
  const inbox = "/dashboard/notifications";
  const unread = t(`${formatNumber(count ?? 0)} unread`, `${formatNumber(count ?? 0)} خوانده‌نشده`);
  const notificationsLabel = count
    ? t(`Notifications, ${unread}`, `اعلان‌ها، ${unread}`)
    : t("Notifications", "اعلان‌ها");
  const badge = count ? (
    <span className={styles.notificationBadge} aria-hidden="true">
      {count > 99 ? `${formatNumber(99)}+` : formatNumber(count)}
    </span>
  ) : null;
  const pathname = usePathname();
  const dashboardEntry = pathname === "/dashboard";
  const { slug: routeSlug } = useParams<{ slug?: string }>();
  const [activeWorkspace, setActiveWorkspace] = useState<{
    userId: number;
    slug: string;
    canManageInvitations: boolean;
  } | null>(null);
  const router = useRouter();
  const { user, accessToken, isAuthenticated, isLoading, sessionUnavailable, retrySession, logout } = useAuth();
  const userId = user?.id;
  const slug =
    routeSlug ||
    (activeWorkspace?.userId === userId ? activeWorkspace?.slug : undefined);
  const workspaceBase = slug
    ? "/dashboard/workspaces/" + encodeURIComponent(slug)
    : null;
  const canManageInvitations = Boolean(activeWorkspace?.canManageInvitations &&
    activeWorkspace.userId === userId && activeWorkspace.slug === slug);

  useEffect(() => {
    if (!accessToken || userId === undefined || dashboardEntry) return;
    let cancelled = false;
    const key = dashboardWorkspaceKey(userId);
    let savedSlug: string | null = null;
    try {
      savedSlug = localStorage.getItem(key) || sessionStorage.getItem(key);
    } catch {}
    loadDashboardWorkspace(accessToken, routeSlug, savedSlug)
      .then((workspace) => {
        if (cancelled) return;
        setActiveWorkspace(workspace ? {
          userId, slug: workspace.slug,
          canManageInvitations: workspace.role === "owner" || workspace.role === "admin",
        } : null);
        try {
          if (workspace) {sessionStorage.setItem(key, workspace.slug); localStorage.setItem(key, workspace.slug);}
          else {sessionStorage.removeItem(key); localStorage.removeItem(key);}
        } catch {}
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [accessToken, userId, routeSlug, dashboardEntry]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !sessionUnavailable) {
      router.replace(signOutDestination.current ?? "/login");
    }
  }, [isAuthenticated, isLoading, router, sessionUnavailable]);

  useEffect(() => {
    if (moreMenu.current) moreMenu.current.open = false;
  }, [pathname]);

  if (isLoading) {
    return <main><RouteLoading label={t("Checking your session…", "در حال بررسی نشست شما…")} /></main>;
  }

  if (sessionUnavailable) {
    return <main><RouteFeedback
      title={t("Couldn’t check your session", "بررسی نشست انجام نشد")}
      description={t("TeamBoard couldn’t reach the account service. Try again to continue.", "ارتباط با سرویس حساب کاربری برقرار نشد. برای ادامه دوباره تلاش کنید.")}
      onRetry={retrySession}
    /></main>;
  }

  if (!isAuthenticated || !user) return null;
  if (dashboardEntry) return <main>{children}</main>;

  const initials = getInitials(user.first_name, user.last_name);

  const isProfile = pathname === "/dashboard/profile";
  const isSecurity = pathname.startsWith("/dashboard/security");
  const isSessions = pathname === "/dashboard/sessions";
  const home = websitePath("/", locale);

  const handleLogout = async () => {
    if (signOutDestination.current) return;
    signOutDestination.current = home;
    setSignOutState("pending");
    try {
      await logout();
      router.replace(home);
    } catch {
      signOutDestination.current = null;
      setSignOutState("error");
    }
  };
  const sessionActions = (
    <div className={styles.sessionActions}>
      <NavItem href={home} label={t("Home", "خانه")} active={false} icon={<HomeIcon />} />
      <button
        type="button"
        className={styles.signOutButton}
        onClick={handleLogout}
        disabled={signOutState === "pending"}
      >
        <span className={styles.navIcon}><LogoutIcon /></span>
        <span>{t("Sign out", "خروج از حساب")}</span>
      </button>
      {signOutState === "error" && (
        <p className={styles.signOutError} role="alert">{t("Could not sign out. Try again.", "خروج از حساب انجام نشد. دوباره تلاش کنید.")}</p>
      )}
    </div>
  );

  return (
    <ChatUnreadProvider slug={slug}>
    <div className={styles.dashboard}>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarTop}>
          <DashboardBrand />

          <WorkspaceSwitcher slug={slug} />

          <nav className={styles.navigation} aria-label={t("Workspace", "فضای کاری")}>
            <div className={styles.sectionLabel}>{t("WORKSPACE", "فضای کاری")}</div>

            <WorkspaceNavigation canManageInvitations={canManageInvitations}
              workspaceBase={workspaceBase}
              pathname={pathname}
            />
            <NavItem
              href={inbox}
              label={t("Notifications", "اعلان‌ها")}
              active={pathname === inbox}
              icon={<BellIcon />}
              trailing={badge}
              accessibleLabel={notificationsLabel}
            />
            <div className={styles.sectionLabel}>{t("ACCOUNT", "حساب کاربری")}</div>

            <NavItem
              href="/dashboard/profile"
              label={t("Profile", "نمایه")}
              active={isProfile}
              icon={<UserIcon />}
            />

            <NavItem
              href="/dashboard/security"
              label={t("Security", "امنیت")}
              active={isSecurity}
              icon={<LockIcon />}
            />

            <NavItem
              href="/dashboard/sessions"
              label={t("Sessions", "نشست‌ها")}
              active={isSessions}
              icon={<MonitorIcon />}
            />
          </nav>
        </div>

        <div className={styles.sidebarBottom}>
          <nav aria-label={t("Website and session", "وب‌سایت و نشست کاربری")}>
            {sessionActions}
          </nav>
          <PreferencesControls compact expanded />
          <div className={styles.userSummary}>
            <Avatar
              className={styles.smallAvatar}
              src={user.avatar}
              fallback={initials}
            />

            <div className={styles.userSummaryText}>
              <div className={styles.userName} dir="auto">
                {[user.first_name, user.last_name].filter(Boolean).join(" ") || user.email.split("@")[0]}
              </div>
              <div className={styles.userEmail}><bdi>{user.email}</bdi></div>
            </div>
          </div>
        </div>
      </aside>

      <header className={styles.mobileHeader}>
        <DashboardBrand />
        <div className={styles.mobileHeaderActions}>
          <PreferencesControls compact />
          <Link
            href={inbox}
            className={styles.mobileLogoutButton}
            aria-label={notificationsLabel}
            aria-current={pathname === inbox ? "page" : undefined}
          >
            <BellIcon />
            {badge}
          </Link>
        </div>
        <div className={styles.mobileWorkspace}>
          <WorkspaceSwitcher slug={slug} mobile />
          {workspaceBase && (
            <details ref={moreMenu} className={styles.mobileMore}
              onKeyDown={(event) => {
                if (event.key === "Escape" && event.currentTarget.open) {
                  event.currentTarget.open = false;
                  moreTrigger.current?.focus();
                }
              }}>
              <summary ref={moreTrigger}>
                {t("More", "بیشتر")}
                <DesignIcon name="more-horizontal" />
              </summary>
              <nav className={styles.moreItems} aria-label={t("Workspace options", "گزینه‌های فضای کاری")}>
                <WorkspaceManagementNavigation workspaceBase={workspaceBase} pathname={pathname} canManageInvitations={canManageInvitations} />
              </nav>
            </details>
          )}
        </div>
      </header>

      <main className={isSessions ? `${styles.main} ${mobile.sessionsMain}` : styles.main}>
        {children}
        {(isProfile || pathname === "/dashboard/security") && (
          <nav
            className={styles.mobileAccountNav}
            aria-label={t("Account navigation", "ناوبری حساب کاربری")}
          >
            <NavItem
              href="/dashboard/profile"
              label={t("Profile", "نمایه")}
              active={isProfile}
              icon={<UserIcon />}
            />
            <NavItem
              href="/dashboard/security"
              label={t("Security", "امنیت")}
              active={isSecurity}
              icon={<LockIcon />}
            />
            <NavItem
              href="/dashboard/sessions"
              label={t("Sessions", "نشست‌ها")}
              active={isSessions}
              icon={<MonitorIcon />}
            />
            {sessionActions}
          </nav>
        )}
      </main>

      <nav className={styles.mobileTabBar} aria-label={t("Dashboard", "داشبورد")}>
        <WorkspaceNavigation mobile
          workspaceBase={workspaceBase}
          pathname={pathname}
        />
        <NavItem
          href="/dashboard/profile"
          label={t("Account", "حساب")} accessibleLabel={t("Account", "حساب کاربری")}
          active={isProfile || isSecurity || isSessions}
          icon={<UserIcon />}
        />
      </nav>
    </div>
    </ChatUnreadProvider>
  );
}
