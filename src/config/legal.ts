import { BRAND_NAME } from "./brand";

/**
 * Single source of truth for legal / business identity details shown in the
 * footer, legal pages, and grievance section.
 *
 * Every value wrapped in [square brackets] is a PLACEHOLDER. Replace all of
 * them with your real, verified details before public launch. Do not publish
 * placeholder text: Indian law (IT Rules 2021, Consumer Protection
 * (E-Commerce) Rules 2020, DPDP Act 2023) expects real contact details.
 */
export const LEGAL = {
  brandName: BRAND_NAME,
  businessName: "[Registered business / proprietor name]",
  businessType: "[Sole proprietorship / LLP / Pvt Ltd]",
  address: "[Registered address, City, State, PIN code, India]",
  supportEmail: "[support@yourdomain.com]",
  privacyEmail: "[privacy@yourdomain.com]",
  jurisdictionCity: "[Your city]",
  grievanceOfficer: {
    name: "[Grievance Officer full name]",
    designation: "Grievance Officer",
    email: "[grievance@yourdomain.com]",
    phone: "[+91 XXXXX XXXXX]",
    hours: "Monday to Friday, 10:00 to 18:00 IST",
  },
  lastUpdated: "27 December 2026",
  policyVersion: "2026-12-27",
};

/** True if a legal value is still an unfilled [placeholder]. */
export function isPlaceholder(value: string): boolean {
  return /^\[.*\]$/.test(value.trim());
}

/** True while any business / grievance field is still a placeholder. */
export function hasLegalPlaceholders(): boolean {
  const g = LEGAL.grievanceOfficer;
  return [
    LEGAL.businessName,
    LEGAL.address,
    LEGAL.supportEmail,
    g.name,
    g.email,
    g.phone,
  ].some(isPlaceholder);
}
