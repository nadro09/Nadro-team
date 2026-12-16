export type LeadScoreInput = {
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  country?: string | null;
  socials?: Record<string, string> | null;
  site?: {
    reachable?: boolean;
    hasViewport?: boolean;
    hasBooking?: boolean;
    title?: string;
    copyrightYear?: number | null;
    https?: boolean;
  } | null;
  industry?: string | null;
};

/**
 * Deterministic lead score (0-100). Every point is traceable to a stored fact,
 * so the CRM can explain why a lead ranks where it does.
 */
export function scoreLead(input: LeadScoreInput): {
  score: number;
  breakdown: Record<string, number>;
} {
  const b: Record<string, number> = {};

  b.reachableSite = input.site?.reachable ? 18 : input.website ? 6 : 0;
  b.mobileReady = input.site?.hasViewport ? 8 : 0;
  b.secureSite = input.site?.https ? 5 : 0;
  b.booking = input.site?.hasBooking ? 6 : 0;
  b.outdatedSite =
    input.site && input.site.reachable && input.site.copyrightYear
      ? input.site.copyrightYear < new Date().getFullYear() - 1
        ? 10
        : 0
      : 0;
  b.phone = input.phone ? 12 : 0;
  b.email = input.email ? 10 : 0;
  b.location = input.city || input.country ? 6 : 0;
  const socials = input.socials ?? {};
  b.socialPresence = Math.min(15, Object.keys(socials).length * 6);
  b.industryFit = input.industry ? 10 : 0;

  const score = Math.max(
    0,
    Math.min(
      100,
      Object.values(b).reduce((sum, v) => sum + v, 0),
    ),
  );
  return { score, breakdown: b };
}
