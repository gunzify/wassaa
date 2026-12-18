/**
 * Public policy pages.
 *
 * Source of truth is the markdown in `legal/`; `node scripts/build-legal.mjs`
 * renders it into `frontend/public/legal/` and the app serves it same-origin.
 * Keep this base path in step with the generated folder.
 */
export const LEGAL_BASE_URL = '/legal';

export const LEGAL_LINKS = {
  terms: { label: 'Terms of Service', href: `${LEGAL_BASE_URL}/terms.html` },
  privacy: { label: 'Privacy Policy', href: `${LEGAL_BASE_URL}/privacy.html` },
  automatedProfiles: { label: 'Automated profiles', href: `${LEGAL_BASE_URL}/automated-profiles.html` },
} as const;

/** Shared attributes for a policy link that opens away from the app. */
export const LEGAL_LINK_PROPS = {
  target: '_blank',
  rel: 'noopener noreferrer',
} as const;
