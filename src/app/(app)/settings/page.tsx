import { Building2, KeyRound, Lock, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { PageBody } from "@/components/page-body";
import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { titleCase } from "@/lib/utils";
import { changePassword, updateOrganization, updateProfile } from "./actions";

export const metadata = { title: "Settings · CHWIX AI" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const SAVED_MESSAGES: Record<string, string> = {
  profile: "Your profile was updated.",
  password: "Your password was changed.",
  organization: "Organisation name updated.",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const saved = one(params.saved);
  const error = one(params.error);
  const isManager = user.role === "owner" || user.role === "admin";

  return (
    <PageBody>
      <PageHeader
        eyebrow="Settings"
        title="Settings"
        subtitle="Manage your profile, password and organisation."
      />

      {saved && SAVED_MESSAGES[saved] ? (
        <div className="mb-4">
          <Notice tone="success" title="Saved">
            {SAVED_MESSAGES[saved]}
          </Notice>
        </div>
      ) : null}
      {error ? (
        <div className="mb-4">
          <Notice tone="error" title="Something went wrong">
            {error}
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card as="section">
            <h2 className="mb-4 flex items-center gap-2 font-display text-lg">
              <UserRound size={17} className="text-chwix-deep" /> Profile
            </h2>
            <form action={updateProfile} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="s-name">
                    Name
                  </label>
                  <input
                    id="s-name"
                    name="name"
                    required
                    maxLength={120}
                    defaultValue={user.name}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="s-email">
                    Email
                  </label>
                  <input
                    id="s-email"
                    name="email"
                    type="email"
                    required
                    defaultValue={user.email}
                    className="input"
                  />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="s-locale">
                  Language
                </label>
                <select id="s-locale" name="locale" defaultValue={user.locale} className="input">
                  <option value="en">English (en)</option>
                  <option value="ar">العربية (ar)</option>
                </select>
              </div>
              <button type="submit" className="btn-primary">
                Save profile
              </button>
            </form>
          </Card>

          <Card as="section">
            <h2 className="mb-4 flex items-center gap-2 font-display text-lg">
              <KeyRound size={17} className="text-chwix-deep" /> Change password
            </h2>
            <form action={changePassword} className="space-y-3">
              <div>
                <label className="label" htmlFor="s-current">
                  Current password
                </label>
                <input
                  id="s-current"
                  name="currentPassword"
                  type="password"
                  required
                  autoComplete="current-password"
                  className="input"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="s-new">
                    New password
                  </label>
                  <input
                    id="s-new"
                    name="newPassword"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    className="input"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="s-confirm">
                    Confirm new password
                  </label>
                  <input
                    id="s-confirm"
                    name="confirmPassword"
                    type="password"
                    required
                    autoComplete="new-password"
                    className="input"
                  />
                </div>
              </div>
              <button type="submit" className="btn-primary">
                <Lock size={15} /> Update password
              </button>
            </form>
          </Card>

          {isManager ? (
            <Card as="section">
              <h2 className="mb-4 flex items-center gap-2 font-display text-lg">
                <Building2 size={17} className="text-chwix-deep" /> Organisation
              </h2>
              <p className="mb-3 text-xs text-muted dark:text-night-muted">
                Only owners and admins can rename the organisation. The slug is fixed.
              </p>
              <form action={updateOrganization} className="flex flex-wrap items-end gap-3">
                <div className="min-w-56 flex-1">
                  <label className="label" htmlFor="s-org">
                    Organisation name
                  </label>
                  <input
                    id="s-org"
                    name="name"
                    required
                    maxLength={160}
                    defaultValue={user.orgName}
                    className="input"
                  />
                </div>
                <button type="submit" className="btn-primary">
                  Save organisation
                </button>
              </form>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card as="section">
            <h2 className="mb-3 flex items-center gap-2 font-display text-base">
              <ShieldCheck size={16} className="text-chwix-deep" /> Account
            </h2>
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted dark:text-night-muted">Role</dt>
                <dd>
                  <Badge>{titleCase(user.role)}</Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted dark:text-night-muted">Organisation</dt>
                <dd className="font-medium">{user.orgName}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted dark:text-night-muted">Org slug</dt>
                <dd className="font-mono text-xs">{user.orgSlug}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted dark:text-night-muted">Language</dt>
                <dd className="font-medium">{user.locale === "ar" ? "العربية (ar)" : "English (en)"}</dd>
              </div>
            </dl>
          </Card>

          <Notice tone="info" title="Signing out">
            <span className="inline-flex items-start gap-1.5">
              <LogOut size={14} className="mt-0.5 shrink-0" />
              Use the <strong>Sign out</strong> button in the sidebar to end your session. Changing
              your password does not sign out other sessions.
            </span>
          </Notice>
        </div>
      </div>
    </PageBody>
  );
}