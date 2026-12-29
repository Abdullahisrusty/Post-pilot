import { useEffect } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft, FileText, RotateCcw, ShieldCheck, UserCheck } from "lucide-react";
import { LEGAL, hasLegalPlaceholders } from "../config/legal";
import { openCookieSettings } from "../lib/consent";
import LegalFooter from "../components/LegalFooter";
import "../landing.css";

export type LegalPageKind = "privacy" | "terms" | "refund" | "grievance";

interface LegalPageProps {
  kind: LegalPageKind;
}

const META: Record<
  LegalPageKind,
  { title: string; subtitle: string; icon: typeof ShieldCheck }
> = {
  privacy: {
    title: "Privacy Policy",
    subtitle: "How we collect, process, store, and protect your data under Indian law (DPDP Act 2023 & IT Rules).",
    icon: ShieldCheck,
  },
  terms: {
    title: "Terms & Conditions",
    subtitle: "Rules for using the studio, AI tools, and social platform integrations.",
    icon: FileText,
  },
  refund: {
    title: "Refund & Cancellation Policy",
    subtitle: "Clear pricing, subscription cancellation, and refund terms with zero hidden charges.",
    icon: RotateCcw,
  },
  grievance: {
    title: "Grievance Redressal",
    subtitle: "Contact details and resolution timeline under Rule 3(2) of the IT (Intermediary Guidelines) Rules, 2021.",
    icon: UserCheck,
  },
};

export default function LegalPage({ kind }: LegalPageProps) {
  const info = META[kind];
  const Icon = info.icon;
  const g = LEGAL.grievanceOfficer;
  const showPlaceholderWarning = hasLegalPlaceholders();

  useEffect(() => {
    document.title = `${info.title} — ${LEGAL.brandName}`;
    window.scrollTo(0, 0);
  }, [info.title, kind]);

  return (
    <div className="pp-landing-root pp-editorial-sans min-h-[100svh] bg-[#09090a] text-[#e5e5e3]">
      <header className="border-b border-white/10 bg-[#111113]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[920px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-[#f4f2ec] transition hover:bg-white/12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Home</span>
            </Link>
            <Link
              to="/studio"
              className="inline-flex min-h-[34px] items-center rounded-full bg-[#f4f2ec] px-3.5 py-1.5 text-xs font-bold text-[#09090a] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Open Studio
            </Link>
          </div>

          <nav aria-label="Legal sections" className="flex flex-wrap gap-1.5 text-xs">
            {(
              [
                { to: "/privacy", label: "Privacy", active: kind === "privacy" },
                { to: "/terms", label: "Terms", active: kind === "terms" },
                { to: "/refund-policy", label: "Refunds", active: kind === "refund" },
                { to: "/grievance", label: "Grievance", active: kind === "grievance" },
              ] as const
            ).map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`inline-flex min-h-[32px] items-center rounded-full px-3 py-1 font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${
                  item.active
                    ? "bg-white/16 text-white"
                    : "text-[#a1a1aa] hover:bg-white/8 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[920px] px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#f4f2ec]">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-mono text-[11px] tracking-[0.16em] text-[#a1a1aa] uppercase">
              {LEGAL.brandName} · Effective {LEGAL.lastUpdated}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#f4f2ec] sm:text-3xl">
              {info.title}
            </h1>
            <p className="mt-1 text-sm text-[#a1a1aa]">{info.subtitle}</p>
          </div>
        </div>

        {showPlaceholderWarning && (
          <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-amber-300/30 bg-amber-400/10 p-3.5 text-xs leading-relaxed text-amber-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <div>
              <strong className="text-amber-200">Pre-Launch Notice:</strong> Business name,
              registered address, and Grievance Officer fields in{" "}
              <code className="rounded bg-black/30 px-1 py-0.5">src/config/legal.ts</code>{" "}
              currently contain bracketed placeholders. Replace them with verified legal details
              before opening to the public.
            </div>
          </div>
        )}

        <div className="mt-6 space-y-4">
          {kind === "privacy" && (
            <>
              <Section title="1. Operator &amp; Scope">
                This Privacy Policy explains how <strong>{LEGAL.brandName}</strong> (operated as an{" "}
                {LEGAL.businessType.toLowerCase()}, {LEGAL.address}) handles personal data when you
                use our web application, AI advisor, video editor, and social publishing
                integrations, in accordance with India&apos;s Digital Personal Data Protection Act,
                2023 (DPDP Act) and the Information Technology (Reasonable Security Practices and
                Procedures and Sensitive Personal Data or Information) Rules, 2011. For all privacy
                inquiries, contact{" "}
                <a className="text-white underline" href={`mailto:${LEGAL.privacyEmail}`}>
                  {LEGAL.privacyEmail}
                </a>
                .
              </Section>

              <Section title="2. What Data We Collect (Data Minimization)">
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Account Data (only if you sign up):</strong> Name, email address, and a
                    salted PBKDF2-SHA256 password hash (or Google verified email/name via OAuth),
                    plus your 18+ age-confirmation timestamp. You can use local-only Check Idea
                    features without creating an account.
                  </li>
                  <li>
                    <strong>Workspace &amp; Project Metadata:</strong> Video titles, script beats,
                    calendar dates, preferences, and saved idea analysis history you choose to sync.
                  </li>
                  <li>
                    <strong>Connected Social Accounts (Optional):</strong> Only if you explicitly
                    connect YouTube, Instagram, or Facebook via OAuth 2.0 or paste an API token, we
                    store your handle, channel ID, and OAuth tokens <strong>AES-256-GCM encrypted
                    at rest</strong> strictly to fetch channel stats and upload videos you trigger.
                  </li>
                  <li>
                    <strong>Audio for Auto Captions (Transient):</strong> When you click Generate
                    Auto Captions, extracted speech audio is sent transiently to our transcription
                    provider (Groq Whisper) and returned as timestamps—we do not retain audio tracks
                    on our servers. Video trimming, filters, and editor drafts stay in your browser
                    (IndexedDB).
                  </li>
                  <li>
                    <strong>Automatic Data Retention &amp; Purging (Zero Hoarding):</strong>{" "}
                    Expired sign-in sessions, OAuth states, and rate-limit buckets are purged
                    automatically on expiration. Password reset tokens are deleted after
                    expiration or 24 hours after use. Non-identifying SHA-256 salted{" "}
                    <code>security_logs</code> are retained for the mandatory 365-day minimum
                    under India DPDP Rules, 2025 and automatically purged past 370 days.
                  </li>
                </ul>
              </Section>

              <Section title="3. Third-Party Processors &amp; Embeds">
                To deliver requested studio features cleanly, specific data passes to:
                <ul className="mt-2 list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Cloudflare (Pages &amp; D1):</strong> Application hosting, security
                    headers, encrypted token storage, and synced workspace records.
                  </li>
                  <li>
                    <strong>Groq:</strong> Idea scoring, Script Director blueprints, AI Edit
                    commands, and Whisper speech-to-text captions.
                  </li>
                  <li>
                    <strong>Google / YouTube &amp; Meta (Instagram / Facebook):</strong> Only when
                    you explicitly sign in with Google or connect a channel for stats and uploads.
                  </li>
                </ul>
                <p className="mt-2">
                  Third-party YouTube video previews in Clip Video stay blocked until you opt in via{" "}
                  <button
                    type="button"
                    onClick={openCookieSettings}
                    className="font-semibold text-white underline underline-offset-2"
                  >
                    Cookie settings
                  </button>
                  . We do not use third-party ad pixels, session-replay recorders, or marketing
                  cookies.
                </p>
              </Section>

              <Section id="cookies" title="4. Cookies & Local Storage">
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Essential Cookie:</strong> An HTTP-only, SameSite=Lax session cookie
                    used solely to keep you signed in.
                  </li>
                  <li>
                    <strong>Essential Browser Storage:</strong> LocalStorage and IndexedDB for your
                    theme, editor draft recovery, and cookie consent choice.
                  </li>
                  <li>
                    <strong>Optional Embeds:</strong> YouTube embed cookies load only if you enable
                    Embedded Content in Cookie Settings.
                  </li>
                </ul>
              </Section>

              <Section title="5. Age Limit, Consent Withdrawal &amp; Your DPDP Rights">
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>18+ &amp; Parental Consent (DPDP Rule 10):</strong> Cloud accounts are
                    intended for creators aged 18 and above. Users under 18 require verifiable
                    parental consent before cloud processing begins.
                  </li>
                  <li>
                    <strong>Withdraw Consent &amp; Delete My Account:</strong> You can disconnect
                    connected YouTube/Instagram/Facebook accounts at any time under Accounts, or
                    permanently erase your cloud profile, synced projects, history, and encrypted
                    tokens immediately via <strong>Menu → Delete My Account</strong>.
                  </li>
                  <li>
                    <strong>Access, Download My Data &amp; Correction:</strong> Signed-in creators
                    can download a full JSON copy of their stored profile, synced projects, notes,
                    and AI reviews anytime via <strong>Menu → Download My Data</strong>, or email{" "}
                    <a className="text-white underline" href={`mailto:${LEGAL.privacyEmail}`}>
                      {LEGAL.privacyEmail}
                    </a>{" "}
                    to request access, correction, or nominate an individual under the DPDP Act.
                  </li>
                  <li>
                    <strong>Grievance Window &amp; Data Protection Board:</strong> Privacy complaints
                    are addressed within at most <strong>90 days</strong> under DPDP Rules, 2025
                    Rule 14(3) (and faster 15-day targets under IT Rules, 2021). If unresolved, you
                    have the right to escalate a complaint to the{" "}
                    <strong>Data Protection Board of India</strong>.
                  </li>
                </ul>
              </Section>

              <Section title="6. Privacy &amp; Grievance Contact">
                <strong>{g.name}</strong> ({g.designation}) · Email:{" "}
                <a className="text-white underline" href={`mailto:${g.email}`}>
                  {g.email}
                </a>{" "}
                {g.phone ? `· Phone: ${g.phone} ` : ""}· Hours: {g.hours}.
              </Section>
            </>
          )}

          {kind === "terms" && (
            <>
              <Section title="1. Acceptance of Terms &amp; Operator">
                By accessing or using <strong>{LEGAL.brandName}</strong> (effective{" "}
                {LEGAL.lastUpdated}), operated as an {LEGAL.businessType.toLowerCase()}, you agree
                to these Terms &amp; Conditions. If you do not agree, please discontinue use of the
                service. Questions may be sent to{" "}
                <a className="text-white underline" href={`mailto:${LEGAL.supportEmail}`}>
                  {LEGAL.supportEmail}
                </a>
                .
              </Section>

              <Section title="2. Creator Content Ownership &amp; Acceptable Use">
                <p>
                  You retain 100% ownership and copyright over all videos, scripts, audio, captions,
                  and assets you create or upload. {LEGAL.brandName} claims no ownership over your
                  content.
                </p>
                <p className="mt-2">
                  You agree only to upload, edit, and publish media that you have the legal right
                  to use, and not to misuse the platform for unlawful content, spam, automated
                  abuse, or bypassing technical or platform rate limits.
                </p>
              </Section>

              <Section title="3. AI Estimates &amp; Advisory Disclaimer">
                Hook scores, viral clip suggestions, retention curves, generated scripts, captions,
                and projected view bands are automated estimates generated by AI models. They are
                advisory only and do not guarantee algorithmic reach, views, monetization, or
                revenue.
              </Section>

              <Section title="4. Third-Party YouTube &amp; Meta OAuth Terms">
                When you connect YouTube (Google OAuth), Instagram, or Facebook (Meta OAuth),{" "}
                {LEGAL.brandName} requests only the permissions needed to inspect channel metadata
                and upload videos you explicitly trigger. Tokens are encrypted at rest
                (AES-256-GCM) and can be disconnected anytime in Studio → Accounts or your Google /
                Meta security settings. You remain responsible for complying with YouTube&apos;s
                Terms of Service, Google API Services User Data Policy, Meta Platform Terms,
                copyright law, and India&apos;s IT Rules, 2021.
              </Section>

              <Section title="5. Account Deletion, Data Export &amp; Governing Law">
                <p>
                  You may export a JSON copy of your stored workspace data anytime via{" "}
                  <strong>Menu → Download My Data</strong>, or permanently erase your cloud account
                  and connected OAuth tokens via <strong>Menu → Delete My Account</strong> or by
                  emailing{" "}
                  <a className="text-white underline" href={`mailto:${LEGAL.supportEmail}`}>
                    {LEGAL.supportEmail}
                  </a>
                  .
                </p>
                <p className="mt-2">
                  These Terms are governed by the laws of India, with disputes subject to the
                  competent courts in {LEGAL.jurisdictionCity}.
                </p>
              </Section>
            </>
          )}

          {kind === "refund" && (
            <>
              <Section title="1. Transparent Pricing & No Hidden Charges">
                The local creator studio and pre-publish analyzer are available on the Starter
                (Free) tier. Any paid plan pricing, billing interval (monthly or annual), and
                applicable taxes (such as GST, if applicable) are displayed clearly before
                checkout—there are zero hidden fees or surprise auto-add-ons.
              </Section>

              <Section title="2. Cancellation Policy">
                You may cancel a recurring paid subscription at any time before your next billing
                date from your workspace settings or by emailing{" "}
                <a className="text-white underline" href={`mailto:${LEGAL.supportEmail}`}>
                  {LEGAL.supportEmail}
                </a>
                . Cancellation stops future renewals while keeping access active through the end of
                your current paid period.
              </Section>

              <Section title="3. Refund Window & Eligibility">
                In line with the Consumer Protection Act, 2019 and Consumer Protection (E-Commerce)
                Rules, 2020:
                <ul className="mt-2 list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>7-Day Initial Refund Window:</strong> First-time paid plan purchases may
                    be refunded in full within 7 calendar days of charge if the service did not
                    function as described.
                  </li>
                  <li>
                    <strong>Duplicate or Erroneous Charges:</strong> Confirmed duplicate charges or
                    failed-provision charges are refunded 100% to the original payment method.
                  </li>
                  <li>
                    <strong>Processing Time:</strong> Approved refunds are initiated within 5–7
                    business days to your original payment method.
                  </li>
                </ul>
              </Section>
            </>
          )}

          {kind === "grievance" && (
            <>
              <Section title="1. Grievance Officer Details (IT Rules, 2021)">
                <p>
                  In accordance with Rule 3(2) of the Information Technology (Intermediary Guidelines
                  and Digital Media Ethics Code) Rules, 2021 and the DPDP Act, 2023, you may submit
                  complaints regarding content, privacy, billing, or account access to:
                </p>
                <div className="mt-3 rounded-xl border border-white/12 bg-black/25 p-3.5 text-xs leading-relaxed">
                  <div>
                    <strong>Contact:</strong> {g.name}
                  </div>
                  <div>
                    <strong>Role:</strong> {g.designation}
                  </div>
                  <div>
                    <strong>Project:</strong> {LEGAL.brandName} ({LEGAL.businessType})
                  </div>
                  <div>
                    <strong>Location:</strong> {LEGAL.address}
                  </div>
                  <div>
                    <strong>Email:</strong>{" "}
                    <a className="text-white underline" href={`mailto:${g.email}`}>
                      {g.email}
                    </a>
                  </div>
                  {g.phone && (
                    <div>
                      <strong>Phone:</strong> {g.phone}
                    </div>
                  )}
                  <div>
                    <strong>Hours:</strong> {g.hours}
                  </div>
                </div>
              </Section>

              <Section title="2. Acknowledgment & Resolution Timeline">
                Every grievance is acknowledged within <strong>24 hours</strong> of receipt and
                resolved within <strong>15 days</strong> from the date of receipt (or 72 hours for
                urgent takedown / impersonation matters where legally required).
              </Section>
            </>
          )}
        </div>

        <LegalFooter variant="app" />
      </main>
    </div>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="rounded-2xl border border-white/10 bg-[#111113] p-5 text-xs leading-relaxed text-[#d4d4d8] sm:text-[13px]"
    >
      <h2 className="text-sm font-bold text-[#f4f2ec] sm:text-base">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}
