export type LegalDocType = 'privacy' | 'terms'

export type LegalBlock =
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | {
      type: 'callout'
      tone: 'info' | 'warning' | 'pending'
      title: string
      text: string
    }
  | {
      type: 'table'
      caption: string
      headers: string[]
      rows: string[][]
    }
  | {
      type: 'links'
      items: { label: string; href: string; external?: boolean; note?: string }[]
    }

export type LegalSection = {
  id: string
  number: number
  title: string
  blocks: LegalBlock[]
}

export type LegalDocument = {
  type: LegalDocType
  title: string
  pageTitle: string
  description: string
  canonicalUrl: string
  version: string
  effectiveDate: string
  lastUpdated: string
  reviewStatus: string
  heroSummary: string
  overviewTitle: string
  overviewSubtitle: string
  overviewItems: { label: string; value: string }[]
  sections: LegalSection[]
}

export const OPSPLUS_SITE = {
  name: 'OpsPlus',
  tagline: 'Detect. Automate. Resolve. Verify.',
  origin: 'https://opspluse.vercel.app',
  privacyUrl: 'https://opspluse.vercel.app/privacy',
  termsUrl: 'https://opspluse.vercel.app/terms',
  operatorType: 'Independent individual developer',
  pricing: 'Free to use',
  stage: 'Beta / early access',
  jurisdiction: 'India',
  legalOperatorPlaceholder:
    '[OWNER CONFIRMATION REQUIRED: Legal operator full name]',
  contactPlaceholder:
    '[OWNER CONFIRMATION REQUIRED: Monitored privacy and support contact email]',
  effectiveDatePlaceholder: 'Pending owner confirmation',
  lastUpdated: '2026-12-21',
  version: '1.0.0-draft.1',
  reviewStatus: 'Draft for owner and legal review — not finalized for publication',
} as const

export const privacyDocument: LegalDocument = {
  type: 'privacy',
  title: 'Privacy Policy',
  pageTitle: 'Privacy Policy | OpsPlus',
  description:
    'How OpsPlus collects, uses, stores, shares, and protects authentication data, organisation and incident records, GitHub integrations, monitoring checks, and technical metadata.',
  canonicalUrl: OPSPLUS_SITE.privacyUrl,
  version: OPSPLUS_SITE.version,
  effectiveDate: OPSPLUS_SITE.effectiveDatePlaceholder,
  lastUpdated: OPSPLUS_SITE.lastUpdated,
  reviewStatus: OPSPLUS_SITE.reviewStatus,
  heroSummary:
    'A plain-language, repository-verified explanation of how OpsPlus handles account, authentication, organisation, incident, monitoring, and GitHub integration data during its free beta.',
  overviewTitle: 'Privacy at a glance',
  overviewSubtitle:
    'This summary highlights key facts verified from the current OpsPlus application. It does not replace the full policy below.',
  overviewItems: [
    {
      label: 'Operator & stage',
      value:
        'Independently operated beta (India), currently free to use. Legal operator name and contact email await owner confirmation.',
    },
    {
      label: 'Sign-in methods',
      value:
        'Email/password (salted scrypt hash), optional Google OAuth (openid email profile), and optional GitHub OAuth (read:user user:email).',
    },
    {
      label: 'Google & GitHub boundaries',
      value:
        'No Gmail, Drive, or Contacts access. GitHub login is separate from the GitHub App used for authorized repository issue sync (no source-code access requested).',
    },
    {
      label: 'Visibility & notes',
      value:
        'Organisation and project data is role-scoped. Internal work notes stay private to eligible roles and are excluded from GitHub sync.',
    },
    {
      label: 'AI & advertising',
      value:
        'No AI/LLM services, advertising trackers, or analytics scripts are currently integrated. Automation uses deterministic rules.',
    },
    {
      label: 'Storage & hosting',
      value:
        'Vercel hosts the web app and API; MongoDB Atlas is used for cloud database storage. Essential cookies and browser storage only.',
    },
  ],
  sections: [
    {
      id: 'introduction',
      number: 1,
      title: 'Introduction',
      blocks: [
        {
          type: 'p',
          text: 'OpsPlus ("Detect. Automate. Resolve. Verify.") is an operational incident management and automation platform available at https://opspluse.vercel.app. It is designed to help engineering teams detect operational issues, manage incidents, connect authorized GitHub repositories, synchronize supported GitHub issues, coordinate investigations, manage projects and organisations, monitor operator-approved HTTPS services, track service-level objectives, and support independent verification before incident closure.',
        },
        {
          type: 'p',
          text: 'This Privacy Policy explains what information OpsPlus collects, why it is processed, where it is stored, who can access it, which external providers are involved, and what privacy controls currently exist. It describes the actual behaviour of the OpsPlus codebase rather than planned or future features.',
        },
        {
          type: 'p',
          text: 'OpsPlus is an independent software project. It is not an official product of, and is not endorsed by or affiliated with, GitHub, Google, Microsoft, ServiceNow, MongoDB, or Vercel.',
        },
        {
          type: 'callout',
          tone: 'pending',
          title: 'Pre-publication review notice',
          text: 'This document is a review draft prepared from an audit of the OpsPlus repository. Several legal and operational facts (including legal operator name, monitored privacy/support email, hosting/database regions, backup schedules, retention periods, and minimum age) are marked for owner confirmation before public finalization.',
        },
      ],
    },
    {
      id: 'service-operator-and-scope',
      number: 2,
      title: 'Service operator and scope',
      blocks: [
        {
          type: 'p',
          text: 'This Privacy Policy applies to the OpsPlus web application hosted at https://opspluse.vercel.app, its backing Express API (/api), and any persistent background worker deployed to execute monitoring checks and queued GitHub synchronization for that service. It does not govern external third-party websites, repositories, or services linked from OpsPlus.',
        },
        {
          type: 'table',
          caption: 'Confirmed and pending operator details',
          headers: ['Detail', 'Status'],
          rows: [
            ['Product name', OPSPLUS_SITE.name],
            ['Operator type', OPSPLUS_SITE.operatorType + ' (confirmed)'],
            ['Legal operator name', OPSPLUS_SITE.legalOperatorPlaceholder],
            ['Jurisdiction', OPSPLUS_SITE.jurisdiction + ' (confirmed)'],
            ['Product stage', OPSPLUS_SITE.stage + ' (confirmed)'],
            ['Pricing', OPSPLUS_SITE.pricing + ' (confirmed)'],
            ['Privacy & support contact', OPSPLUS_SITE.contactPlaceholder],
          ],
        },
        {
          type: 'p',
          text: 'OpsPlus is not currently represented as a registered company and makes no claim of having a corporate headquarters, registration number, physical office address, dedicated data protection officer, or compliance department unless and until confirmed separately by the operator.',
        },
      ],
    },
    {
      id: 'information-we-collect',
      number: 3,
      title: 'Information we collect',
      blocks: [
        {
          type: 'p',
          text: 'Depending on which features you use, OpsPlus processes information across the following categories: account and credential data, optional Google or GitHub authentication identity data, organisation and project membership records, collaborator invitations, incident and operational records, optional GitHub App repository and issue synchronization data, monitoring configurations and check results, technical/diagnostic metadata, and strictly necessary browser storage.',
        },
        {
          type: 'p',
          text: 'Information required to create and authenticate an account or operate an incident workspace is necessary to provide the core service. Optional integrations (Google sign-in, GitHub sign-in, GitHub App repository connections, transactional email recovery, and monitoring destinations) only process data when enabled and used.',
        },
      ],
    },
    {
      id: 'information-provided-directly',
      number: 4,
      title: 'Information provided directly by users',
      blocks: [
        {
          type: 'p',
          text: 'When you register, manage your profile, collaborate in an organisation, or work on incidents, you may provide:',
        },
        {
          type: 'ul',
          items: [
            'Account identity and credentials (required for email/password accounts): full name, email address, password, and a self-selected security question and answer used for password recovery alongside a generated recovery key.',
            'Organisation and project details (optional until creating a workspace): organisation name, identifier (slug), description, website URL, logo URL or marker, team size label, project name, identifier, description, icon, tags, and issue synchronization preferences.',
            'Collaborator invitation details (optional): invited email address, assigned organisation and project roles, and an optional invitation message.',
            'Incident and operational content: short description, detailed description, category, subcategory, service name, environment, impact, urgency, tags, assignment group, assignee selection, internal work notes, resolution code and notes, verification method, test performed, expected and actual results, verification notes, evidence references, and status-change reasons.',
            'GitHub publication fields (optional): repository selection, public issue title, body, labels, assignees, milestone, and explicit public comments submitted through the GitHub bridge.',
            'Monitoring settings (administrator only, optional): service name, description, operator-approved HTTPS endpoint URL, environment, service type, criticality flag, owner group, check interval, timeout, failure/recovery thresholds, and expected HTTP status codes.',
            'Communications: any information you send directly if you contact the operator once a confirmed privacy/support channel is published.',
          ],
        },
        {
          type: 'p',
          text: 'For email/password authentication, OpsPlus normalizes email addresses to lowercase and hashes passwords and security-question answers using salted cryptographic hashing (scrypt) before storing them. Passwords and security-question answers are never stored in plaintext. Generated recovery keys, invitation tokens, and optional email-reset tokens are stored as SHA-256 digests rather than raw values. Self-service signup currently uses a security question and one-time recovery key rather than mandatory email verification. Optional email-based password reset exists only for legacy or previously verified accounts when an email provider is enabled.',
        },
      ],
    },
    {
      id: 'google-authentication-data',
      number: 5,
      title: 'Google Account Authentication',
      blocks: [
        {
          type: 'p',
          text: 'When configured, you may select "Continue with Google" on the login, registration, or invitation screens to authenticate or register using OpenID Connect (OAuth 2.0 with PKCE, state, and nonce verification).',
        },
        {
          type: 'p',
          text: 'OpsPlus requests only the following basic Google identity scopes:',
        },
        {
          type: 'ul',
          items: ['openid', 'email', 'profile'],
        },
        {
          type: 'p',
          text: 'From Google’s signed ID token, OpsPlus validates and reads only: your immutable Google account identifier (sub), verified email address and email verification status (email_verified must be true), display name (name), and HTTPS profile picture URL (picture) when provided. OpsPlus stores those fields along with link and last-login timestamps on your user record to maintain account linkage.',
        },
        {
          type: 'p',
          text: 'Google identity data is used solely to verify your identity, create or locate your OpsPlus account, establish an authenticated OpsPlus session, link Google sign-in to an existing account with explicit confirmation, and support invitation acceptance. OpsPlus does not collect your Google account password and does not store Google OAuth access tokens or refresh tokens in its database.',
        },
        {
          type: 'p',
          text: 'Basic Google authentication in OpsPlus does not request or access Gmail messages, Google Drive files, Google Contacts, Google Calendar, or unrelated Google services.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Google API Services User Data Policy & Limited Use disclosure',
          text: "OpsPlus's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements. Specifically, OpsPlus limits use of Google identity data to providing and improving prominent user-facing authentication and account-management features; does not sell Google user data or use or transfer it for serving ads, retargeting, personalized, or interest-based advertising; does not transfer Google user data to third parties except as necessary to provide the user-facing service (such as infrastructure hosting), for security purposes, to comply with applicable law, or with explicit prior consent; and does not permit humans to read Google user data except with affirmative consent, for security purposes, to comply with applicable law, or as permitted aggregated internal operations.",
        },
        {
          type: 'p',
          text: 'Google has not endorsed, certified, or independently verified OpsPlus. OAuth brand/verification status depends on Google Cloud console review after these pages and domain ownership checks are finalized.',
        },
        {
          type: 'p',
          text: 'You may revoke OpsPlus access from your Google Account permissions at any time, or unlink Google inside OpsPlus under Profile → Connected Accounts provided you retain at least one other active sign-in method (a password or another configured provider). Revoking Google access prevents future Google sign-in until reauthorized.',
        },
        {
          type: 'links',
          items: [
            {
              label: 'Google API Services User Data Policy',
              href: 'https://developers.google.com/terms/api-services-user-data-policy',
              external: true,
            },
            {
              label: 'Google Privacy Policy',
              href: 'https://policies.google.com/privacy',
              external: true,
            },
            {
              label: 'Manage Google Account third-party access',
              href: 'https://myaccount.google.com/permissions',
              external: true,
            },
          ],
        },
      ],
    },
    {
      id: 'github-authentication-data',
      number: 6,
      title: 'GitHub Account Authentication',
      blocks: [
        {
          type: 'p',
          text: 'When configured, you may select "Continue with GitHub" using a separate GitHub OAuth App dedicated solely to user sign-in (distinct from the OpsPlus GitHub App used for repositories). The flow uses state verification and PKCE (S256).',
        },
        {
          type: 'p',
          text: 'GitHub sign-in requests only the following identity scopes:',
        },
        {
          type: 'ul',
          items: ['read:user', 'user:email'],
        },
        {
          type: 'p',
          text: 'Using the short-lived GitHub OAuth token transiently during sign-in (the token is not persisted in MongoDB), OpsPlus reads from GitHub’s /user and /user/emails endpoints: your immutable numeric GitHub user identifier, your display name (falling back to your GitHub username/login if no display name is set), a verified email address (preferring your primary verified email), and your HTTPS avatar URL when available. Because GitHub usernames can change, OpsPlus keys account linkage on your immutable numeric GitHub user ID.',
        },
        {
          type: 'p',
          text: 'Signing in with GitHub is strictly for identity verification, registration, session creation, account linking, and invitation acceptance. It does not grant OpsPlus access to any of your GitHub repositories or source code. You may revoke this OAuth authorization in your GitHub account under Settings → Applications → Authorized OAuth Apps, or unlink it inside OpsPlus under Profile → Connected Accounts when another sign-in method remains available.',
        },
      ],
    },
    {
      id: 'github-app-repository-integration',
      number: 7,
      title: 'GitHub Repository Integration',
      blocks: [
        {
          type: 'p',
          text: 'Separately from GitHub OAuth login, authorized organisation or project administrators may connect specific GitHub repositories through the OpsPlus GitHub App (and legacy single-workspace allowlisted webhooks remain supported where configured by the operator). GitHub OAuth sign-in, GitHub App installation authorization, and repository issue management are separate mechanisms.',
        },
        {
          type: 'p',
          text: 'When requesting short-lived installation access tokens, the OpsPlus API scopes each token to an individual repository ID and requests only:',
        },
        {
          type: 'ul',
          items: [
            'metadata: read — to verify repository identity, name, visibility (public or private), archived status, and whether issues are enabled.',
            'issues: read (for importing/refreshing) or issues: write (when performing enabled bidirectional actions such as creating/editing issues, comments, labels, assignees, milestones, or closing/reopening linked issues).',
          ],
        },
        {
          type: 'p',
          text: 'Installation access tokens are cached only temporarily in server process memory and are not stored in the database. OpsPlus does not request source-code (contents) read or write access, and does not have unrestricted access to all repositories on your GitHub account — only repositories explicitly selected on an installation that you administer.',
        },
        {
          type: 'p',
          text: 'Information accessed and stored for connected repositories includes: repository numeric ID, owner/name, installation ID, webhook delivery identifiers, synchronization job status and history, GitHub issue numeric ID, number, title, body, labels, state, assignees, milestone, author username, URL, timestamps, and synchronized issue comments (comment ID, author username, body, timestamps, and deletion tombstone flag).',
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Bidirectional synchronization and public visibility',
          text: 'When bidirectional synchronization is enabled by a project administrator, OpsPlus may import GitHub issues, create GitHub issues from OpsPlus incidents (after explicit preview confirmation or under an administrator-enabled auto-publication policy template), update shared fields (title, body, labels, assignees, milestone), synchronize configured priority or status labels, publish/edit/delete App-authored comments, and close or reopen linked issues. Content sent to a public GitHub repository may become publicly visible to anyone. Always review outbound content before publishing.',
        },
        {
          type: 'p',
          text: 'Verified boundary for private notes: internal incident work notes (WORK_NOTE_ADDED), resolution notes, and verification evidence are NOT synchronized to GitHub and are excluded from the outbound issue bridge. Internal work notes are also excluded from in-app notifications and are restricted to ADMIN, ENGINEER, and REVIEWER roles (hidden from VIEWER). Outbound public GitHub text passes a best-effort secret-pattern check (blocking obvious connection strings, private-key headers, known token prefixes, and credential assignments), but automated checks cannot detect every sensitive value.',
        },
        {
          type: 'p',
          text: 'Disconnecting a repository or uninstalling the GitHub App stops future synchronization, invalidates further installation use, and preserves historical incident records in OpsPlus. Disconnecting does not delete issues or comments that have already been published on GitHub.',
        },
      ],
    },
    {
      id: 'organisation-and-project-information',
      number: 8,
      title: 'Organisation and project information',
      blocks: [
        {
          type: 'p',
          text: 'OpsPlus supports collaborative multi-organisation workspaces and projects. Stored records include organisation names, slugs, descriptions, websites, logo values, team sizes, member user IDs, membership roles (OWNER, ADMIN, MEMBER) and status (Active, Suspended, Removed), project names, slugs, descriptions, icons, tags, owners, project roles (ADMIN, ENGINEER, REVIEWER, VIEWER), repository links, issue sync policies, invitations (email, inviter, role, project grants, status, expiry, optional message, delivery status), and bounded collaboration activity logs.',
        },
        {
          type: 'p',
          text: 'Organisation owners and admins manage memberships, invitations, and project access within their organisation. Project admins manage assigned projects within delegated boundaries. Members see other organisation members, emails (restricted to organisation/project admins and the member themselves), and project records according to their role. Organisation administrators cannot view your password hash, security question/answer, recovery key, or connected OAuth provider credentials.',
        },
      ],
    },
    {
      id: 'incident-and-operational-information',
      number: 9,
      title: 'Incident and operational information',
      blocks: [
        {
          type: 'p',
          text: 'For operational incident management, OpsPlus stores incident reference numbers (OPS-XXXXXX), source (MANUAL, GITHUB, or MONITORING), short and detailed descriptions, category, subcategory, service name, environment, impact, urgency, computed priority (P1–P4), lifecycle status, tags, reporter/creator/assignee references, assignment group, timestamps (created, updated, first response, resolved, verified, closed, reopened), resolution code and notes, independent verification details and evidence references, linked GitHub metadata, and an activity timeline capped at 200 entries.',
        },
        {
          type: 'p',
          text: 'Incident data is used to operate the workspace, enforce role-based workflows, compute SLA clocks, trigger in-app notifications, and perform explicitly configured GitHub synchronization. Incident data is not automatically anonymized. Do not enter passwords, private keys, API keys, access tokens, or unnecessary sensitive personal information into incidents, notes, or comments.',
        },
      ],
    },
    {
      id: 'monitoring-information',
      number: 10,
      title: 'Monitoring information',
      blocks: [
        {
          type: 'p',
          text: 'When a persistent background worker is deployed and the operator allowlists target URLs via the server-side MONITOR_URLS setting, administrators may configure HTTPS availability checks. OpsPlus stores the service name, description, endpoint URL, environment, service type, criticality flag, owner group, check schedule and thresholds, current health state, consecutive failure/success counts, last check sample (result kind, HTTP status code, latency in milliseconds, timestamp), check history samples (automatically expiring after 30 days via a MongoDB TTL index), and worker heartbeats (expiring after 5 minutes).',
        },
        {
          type: 'p',
          text: 'Monitoring probes validate TLS certificates (TLS 1.2 or higher) and only connect to public IPv4 addresses matching the allowlisted HTTPS URL. OpsPlus does not monitor user devices, private networks, or systems that have not been allowlisted and configured.',
        },
      ],
    },
    {
      id: 'cookies-and-browser-storage',
      number: 11,
      title: 'Cookies and browser storage',
      blocks: [
        {
          type: 'p',
          text: 'OpsPlus is not cookie-free, because session persistence and OAuth CSRF/state protection require strictly necessary cookies. No advertising cookies, cross-site tracking pixels, or third-party analytics scripts (such as Google Analytics, Sentry, PostHog, or Mixpanel) are currently integrated in the codebase.',
        },
        {
          type: 'table',
          caption: 'Verified cookies and browser storage used by OpsPlus',
          headers: ['Mechanism', 'Purpose', 'Category', 'Duration'],
          rows: [
            [
              'HttpOnly session cookie (opsplus-*, __Secure- prefixed in production)',
              'Holds the signed OpsPlus session token scoped strictly to /api/auth/session with SameSite=Strict and Secure in production.',
              'Strictly necessary',
              'Up to 15 minutes or sign-out',
            ],
            [
              'HttpOnly OAuth flow cookies (ops-oauth-*, __Host- prefixed in production)',
              'Binds OAuth initiation, callback state, and pending account-link confirmation to the initiating browser with SameSite=Lax.',
              'Strictly necessary',
              '90 seconds to 10 minutes',
            ],
            [
              'sessionStorage: opsplus-session, opsplus-workspace',
              'Tracks the active tab session ID and selected organisation identifier across page reloads.',
              'Strictly necessary',
              'Current browser tab session',
            ],
            [
              'sessionStorage: opsplus-oauth-invitation',
              'Temporarily preserves an invitation token across an external Google/GitHub login redirect.',
              'Strictly necessary',
              'Removed upon callback completion',
            ],
            [
              'sessionStorage: opsplus:pending:*',
              'Stores a SHA-256-keyed opaque submission UUID so retried incident creation stays idempotent without storing private text.',
              'Strictly necessary',
              'Cleared on acknowledgement or tab close',
            ],
            [
              'sessionStorage: ops-recent-*',
              'Remembers up to four recently selected project slugs per user/organisation in the sidebar.',
              'Functional preference',
              'Current browser tab session',
            ],
            [
              'localStorage: opsplus-theme',
              'Remembers your light or dark theme preference.',
              'Functional preference',
              'Persists until cleared in browser',
            ],
          ],
        },
        {
          type: 'p',
          text: 'Because OpsPlus currently uses only strictly necessary and local functional preference storage (no non-essential tracking or advertising), no marketing cookie consent banner is displayed.',
        },
      ],
    },
    {
      id: 'technical-and-diagnostic-information',
      number: 12,
      title: 'Technical and diagnostic information',
      blocks: [
        {
          type: 'p',
          text: 'During request handling, the Express API processes HTTP request metadata including method, matched route pattern, status code, request duration, generated request ID, sanitized OAuth stage/correlation metadata, and sanitized error categories. Application code is written to avoid logging passwords, authorization headers, cookies, raw OAuth callback query strings, private keys, or database URIs. Structured logs may also be processed by Vercel or the hosting provider, which typically record IP addresses, user-agent/browser metadata, and timestamps at the platform level.',
        },
        {
          type: 'p',
          text: 'The API also reads request IP addresses in memory for login and account rate limiting, and stores a SHA-256 digest of request IP + minute bucket in MongoDB (oauthLimits, auto-expiring after 2 minutes) to enforce OAuth rate limits. This technical information is used for security, abuse prevention, reliability, and troubleshooting.',
        },
      ],
    },
    {
      id: 'how-information-is-used',
      number: 13,
      title: 'How information is used',
      blocks: [
        {
          type: 'ul',
          items: [
            'Account creation, authentication (email/password, Google, GitHub), session issuance, and account recovery.',
            'Organisation and project creation, role-based access enforcement, and collaborator invitation processing.',
            'Incident lifecycle tracking, ownership assignment, private investigation notes, resolution, independent verification, and audit history.',
            'Optional GitHub repository verification, issue importing, webhook deduplication, and explicitly enabled bidirectional issue/comment synchronization.',
            'Optional operator-allowlisted HTTPS service monitoring, outage incident creation, SLA clock tracking, and in-app notifications.',
            'Security protections, rate limiting, abuse prevention, error troubleshooting, and service reliability.',
            'Compliance with applicable legal obligations where required.',
          ],
        },
        {
          type: 'p',
          text: 'OpsPlus does not use user data for advertising, behavioral profiling, data brokerage, or training AI models.',
        },
      ],
    },
    {
      id: 'legal-bases-for-processing',
      number: 14,
      title: 'Legal bases for processing where applicable',
      blocks: [
        {
          type: 'p',
          text: 'Depending on applicable law and your location, OpsPlus processes personal information to provide the service you request (such as creating accounts, authenticating you, and operating workspaces you join), with your explicit authorization where applicable (such as connecting Google or GitHub sign-in, accepting an invitation, or authorizing GitHub App repository sync), for legitimate operational and security purposes where permitted (such as rate limiting, preventing abuse, and preserving audit integrity), and to comply with applicable legal obligations.',
        },
        {
          type: 'p',
          text: 'Acceptance or review of this Privacy Policy is not treated as blanket consent for unrelated future processing. OpsPlus is operated from India; legal applicability under India’s Digital Personal Data Protection Act, 2023 and DPDP Rules, 2025 (and any other jurisdiction’s laws based on user location) requires confirmation and qualified legal review before final publication.',
        },
      ],
    },
    {
      id: 'data-visibility-and-access',
      number: 15,
      title: 'Data visibility and access',
      blocks: [
        {
          type: 'table',
          caption: 'Verified visibility boundaries inside OpsPlus',
          headers: ['Visibility tier', 'Examples', 'Who can access'],
          rows: [
            [
              'Account-private',
              'Password hash, recovery key/answer hash, OAuth subdocuments (Google/GitHub), connected-account status, security events, theme preference',
              'Account holder (only non-secret status/events returned via API). Never exposed to organisation admins or other members.',
            ],
            [
              'Organisation- and project-private',
              'Organisation settings, member roster, invitations, project settings, incidents, SLA clocks, monitors, checks, notifications',
              'Authorized organisation/project members according to role. Member email addresses in Team views are restricted to organisation/project admins and the member themselves.',
            ],
            [
              'Internal investigation notes',
              'Incident work notes (WORK_NOTE_ADDED) and full activity timeline',
              'ADMIN, ENGINEER, and REVIEWER roles within the project. Excluded from VIEWER, notifications, and GitHub synchronization.',
            ],
            [
              'Externally published (GitHub)',
              'Issue titles, bodies, labels, assignees, milestones, and public comments sent through the GitHub bridge',
              'Anyone permitted to view the connected GitHub repository — which means anyone on the internet for public repositories.',
            ],
          ],
        },
      ],
    },
    {
      id: 'information-sharing',
      number: 16,
      title: 'Information sharing',
      blocks: [
        {
          type: 'p',
          text: 'OpsPlus does not sell personal information and does not share user data with advertisers or data brokers. Information is shared only in the following operational contexts:',
        },
        {
          type: 'ul',
          items: [
            'With authorized members and collaborators inside organisations and projects you join, according to role permissions.',
            'With Google or GitHub when you choose to sign in with them or link an account.',
            'With GitHub when an authorized administrator connects a repository or an eligible user publishes/synchronizes issues or comments.',
            'With infrastructure and optional email delivery providers that operate hosting, database, or transactional mail functions for OpsPlus (listed in Section 17).',
            'With public viewers if you or your team intentionally publish issues or comments to a public GitHub repository.',
            'With legal authorities where disclosure is lawfully required.',
          ],
        },
      ],
    },
    {
      id: 'third-party-service-providers',
      number: 17,
      title: 'Third-party service providers',
      blocks: [
        {
          type: 'p',
          text: 'Each external service provider operates under its own terms and privacy practices. Their data retention and regional processing policies are not identical to OpsPlus’s.',
        },
        {
          type: 'table',
          caption: 'Verified and deployment-dependent third-party providers',
          headers: [
            'Provider',
            'Purpose',
            'Relevant data categories',
            'Required / Optional',
            'Official privacy policy',
          ],
          rows: [
            [
              'Vercel',
              'Production hosting and serverless API execution for https://opspluse.vercel.app',
              'Web requests, API traffic, HTTP metadata, platform logs, IP addresses',
              'Required (production deployment)',
              'https://vercel.com/legal/privacy-policy',
            ],
            [
              'MongoDB Atlas',
              'Cloud database hosting (verified TLS required in production; local dev uses Docker MongoDB)',
              'All persisted application records (users, orgs, projects, incidents, GitHub metadata, monitors, checks, notices, OAuth flows)',
              'Required (production database)',
              'https://www.mongodb.com/legal/privacy/privacy-policy',
            ],
            [
              'Google',
              'Optional OpenID Connect sign-in and account linking (openid email profile)',
              'Google account ID, verified email, email verification flag, display name, HTTPS avatar URL',
              'Optional (user-selected)',
              'https://policies.google.com/privacy',
            ],
            [
              'GitHub',
              'Optional OAuth sign-in (read:user user:email) and separately authorized GitHub App repository issue sync & webhooks',
              'Identity: GitHub user ID, username/display name, verified email, avatar URL. App: repo metadata, issues, comments, labels, assignees, milestones, webhooks',
              'Optional (user/admin-selected)',
              'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement',
            ],
            [
              'Resend',
              'Transactional email delivery (invitations, password-reset/security notices for eligible accounts). Disabled by default.',
              'Recipient email address, subject, message body, opaque link tokens (sent only when MAIL_PROVIDER=resend)',
              'Optional (operator-configured)',
              'https://resend.com/legal/privacy-policy',
            ],
            [
              'Background worker host',
              'Persistent Node process for scheduled monitoring and queued outbound GitHub sync (Render Blueprint exists in repository as an unconfirmed proposal)',
              'Same MongoDB database and GitHub App credentials if deployed; monitoring probes',
              'Optional / unconfirmed host [OWNER CONFIRMATION REQUIRED]',
              'Pending confirmation of actual worker host',
            ],
          ],
        },
      ],
    },
    {
      id: 'international-data-processing',
      number: 18,
      title: 'International data processing',
      blocks: [
        {
          type: 'p',
          text: 'Although the OpsPlus operator is based in India, third-party infrastructure providers (Vercel, MongoDB Atlas, Google, GitHub, and, when enabled, Resend) may process and store data in geographic regions outside India depending on deployment configuration and provider routing.',
        },
        {
          type: 'callout',
          tone: 'pending',
          title: 'Owner confirmation required',
          text: 'Actual MongoDB Atlas cluster region(s), Vercel serverless function region(s), worker hosting region (if deployed), and any applicable cross-border transfer arrangements or safeguards have not been verified from the repository alone. OpsPlus does not claim that all data stays exclusively in India, the European Union, or the United States.',
        },
      ],
    },
    {
      id: 'data-retention',
      number: 19,
      title: 'Data retention',
      blocks: [
        {
          type: 'p',
          text: 'Only the following automated expiration periods and array bounds are currently enforced in code:',
        },
        {
          type: 'table',
          caption: 'Verified automated expiry and retention bounds in code',
          headers: ['Data / collection', 'Verified mechanism'],
          rows: [
            [
              'Browser session token & cookie',
              'Expires after 15 minutes (or on sign-out / token-version increment).',
            ],
            [
              'OAuth authorization flows (oauthFlows)',
              'MongoDB TTL expiry: 10 minutes (authorize and pending link steps) or 90 seconds (exchange step), plus query-time expiry checks.',
            ],
            [
              'OAuth rate-limit buckets (oauthLimits)',
              'MongoDB TTL expiry: 2 minutes.',
            ],
            [
              'GitHub App installation grant tickets (githubGrants)',
              'MongoDB TTL expiry: 10 minutes, plus query-time expiry checks.',
            ],
            [
              'GitHub webhook delivery receipts (githubDeliveries)',
              'MongoDB TTL expiry: 30 days.',
            ],
            [
              'Monitoring check samples (checks)',
              'MongoDB TTL expiry: 30 days (2,592,000 seconds).',
            ],
            [
              'Worker heartbeats (heartbeats)',
              'MongoDB TTL expiry: 5 minutes (300 seconds).',
            ],
            [
              'Email reset & invitation tokens (configurable defaults)',
              'Defaults: verification 60 min, password reset 30 min, invitation 7 days (10,080 min).',
            ],
            [
              'Bounded embedded histories',
              'User securityEvents: latest 50–100 entries; incident activity: capped at 200 entries; organisation events: latest 500; project events: latest 100.',
            ],
          ],
        },
        {
          type: 'callout',
          tone: 'pending',
          title: 'Unresolved retention periods',
          text: 'User accounts, organisations, archived projects, incidents, linked GitHub issues/comments, sync job history, notifications, application/platform logs, and database backup retention schedules currently have NO automated hard-deletion retention policy in the repository. Exact retention periods and backup schedules require owner confirmation. OpsPlus does not promise immediate removal from backups.',
        },
      ],
    },
    {
      id: 'data-security',
      number: 20,
      title: 'Data security',
      blocks: [
        {
          type: 'p',
          text: 'The following technical safeguards are implemented in the OpsPlus repository:',
        },
        {
          type: 'ul',
          items: [
            'Transport security: production configuration enforces HTTPS origins, verified TLS certificates with hostname checking for MongoDB connections, and TLS 1.2+ certificate verification for monitoring probes.',
            'Credential protection: passwords and security-question answers are hashed with salted scrypt; recovery keys and email/invitation tokens are stored as SHA-256 digests; OAuth provider tokens are not persisted.',
            'Session & OAuth controls: short-lived (15-minute) signed bearer tokens, token-version invalidation on password reset/change or provider unlink, HttpOnly/SameSite/Secure cookies in production, PKCE (S256), state, and nonce verification.',
            'Access control & isolation: server-side authentication and role-based authorization checks scoped by organisation and project, optimistic version checks for concurrent edits, and independent reviewer enforcement for incident verification.',
            'API hardening & webhooks: Helmet security headers, strict Zod input validation, bounded JSON body sizes, no-store cache headers, CORS origin validation, per-route rate limiting, and raw-body HMAC-SHA256 signature verification for GitHub webhooks.',
            'Monitoring SSRF guards: allowlisted HTTPS URLs only, blocking private, loopback, link-local, and metadata IPv4 ranges.',
            'Sanitized logging: structured logs omit secrets, cookies, authorization headers, callback query strings, and raw provider errors.',
          ],
        },
        {
          type: 'p',
          text: 'No online service can guarantee absolute security or zero risk of unauthorized access. OpsPlus does not hold SOC 2, ISO 27001, HIPAA, PCI DSS, or similar third-party security certifications, and does not provide end-to-end encryption (authorized administrators, server processes, and database infrastructure process operational records in readable form).',
        },
      ],
    },
    {
      id: 'user-privacy-rights',
      number: 21,
      title: 'User privacy rights',
      blocks: [
        {
          type: 'p',
          text: 'Depending on the privacy laws applicable to you (including India’s Digital Personal Data Protection framework as relevant provisions take effect, or other jurisdictional laws where applicable), you may have rights such as requesting access to your personal information, correcting inaccurate details, requesting deletion/erasure, objecting to or restricting certain processing, withdrawing consent where consent is the basis, requesting data portability where applicable, or lodging a complaint with a relevant data protection authority.',
        },
        {
          type: 'p',
          text: 'Self-service capabilities currently available inside OpsPlus include viewing and updating your display name (Profile), updating your password or security question, viewing recent security events, linking or disconnecting Google/GitHub sign-in (keeping at least one usable sign-in method), and disconnecting GitHub repositories (for administrators).',
        },
        {
          type: 'p',
          text: 'Self-service account deletion, automated data export, and automated privacy-request ticketing are NOT currently implemented in OpsPlus. Once the operator confirms and publishes a monitored privacy contact email (Section 28), requests may be submitted through that channel. Specific response timelines are not promised until confirmed against applicable legal requirements.',
        },
      ],
    },
    {
      id: 'account-deletion-and-data-removal',
      number: 22,
      title: 'Account deletion and data removal',
      blocks: [
        {
          type: 'p',
          text: 'Different removal actions in OpsPlus are not interchangeable:',
        },
        {
          type: 'ul',
          items: [
            'Deleting an OpsPlus user account (self-service NOT currently implemented): would require operator handling via the confirmed privacy contact once available, and defining how historical incident references, audit trails, and backups are handled.',
            'Leaving or being removed from an organisation: an owner/admin sets membership status to Removed, revoking access while preserving historical incidents and collaboration logs.',
            'Removing project membership: revokes access to that project only.',
            'Archiving an organisation (OWNER action in Organisation settings): marks the organisation and its projects archived, disables monitors, and marks repositories Disconnected. It does NOT permanently delete stored historical records or GitHub content.',
            'Disconnecting Google or GitHub login: removes the provider subdocument from your user record and ends active sessions, but keeps your OpsPlus account and incident history intact.',
            'Disconnecting a GitHub repository: stops future synchronization, preserves historical incidents and imported records in OpsPlus, and does NOT delete GitHub issues or comments.',
            'Deleting externally published GitHub content: must be performed on GitHub directly (or, for App-authored comments, via the bridge comment-delete action while connected by the original OpsPlus author).',
          ],
        },
        {
          type: 'callout',
          tone: 'pending',
          title: 'Gap noted for owner review',
          text: 'Self-service permanent account deletion, permanent organisation/project deletion, and automated personal-data export are not implemented in this version of OpsPlus.',
        },
      ],
    },
    {
      id: 'integration-disconnection',
      number: 23,
      title: 'Integration disconnection',
      blocks: [
        {
          type: 'p',
          text: 'Users can disconnect Google or GitHub sign-in inside OpsPlus under Profile → Connected Accounts (as long as a password or another configured provider remains enabled) and can also revoke authorization directly in Google Account Permissions or GitHub Authorized OAuth Apps.',
        },
        {
          type: 'p',
          text: 'Administrators can disconnect a connected GitHub repository in Project settings or uninstall/modify the OpsPlus GitHub App directly inside GitHub. Disconnecting stops future imports, outbound jobs, and webhooks (signed installation-removal webhooks automatically mark affected connections Reconnect/Disconnected). Historical incident records and previously published GitHub issues/comments remain intact unless separately removed, and re-enabling synchronization requires reauthorization.',
        },
      ],
    },
    {
      id: 'childrens-privacy',
      number: 24,
      title: "Children's privacy",
      blocks: [
        {
          type: 'p',
          text: 'OpsPlus is an operational incident management and engineering collaboration platform intended for adult professionals, developers, and authorized team members — not for children.',
        },
        {
          type: 'callout',
          tone: 'pending',
          title: 'Owner confirmation required',
          text: 'The intended minimum user age threshold (for example, 18+ under Indian law for children’s data) has not yet been formally confirmed by the operator. OpsPlus does not currently perform age verification or collect verifiable parental consent. Once confirmed, any suspected unauthorized collection of a minor’s personal information should be reported to the confirmed privacy contact email.',
        },
      ],
    },
    {
      id: 'automated-processing-and-ai',
      number: 25,
      title: 'Automated processing and AI usage',
      blocks: [
        {
          type: 'p',
          text: 'OpsPlus does NOT currently integrate any artificial intelligence (AI), large language model (LLM), or machine-learning service, and does not transmit user data to any AI model provider.',
        },
        {
          type: 'p',
          text: 'All automated behaviour currently implemented in OpsPlus is deterministic, rule-based software automation:',
        },
        {
          type: 'ul',
          items: [
            'GitHub webhook ingestion, signature validation, and duplicate prevention by repository and issue ID.',
            'Deterministic issue-to-incident conversion rules and priority computation from impact × urgency (or mapped GitHub labels).',
            'Scheduled HTTPS monitoring checks, consecutive failure/recovery thresholds, automatic outage incident creation, and owner-group routing rules.',
            'Elapsed-time SLA clock tracking (Response and Resolution targets), AT_RISK/BREACHED events, and in-app notifications.',
            'Retry queues with exponential backoff for outbound GitHub synchronization jobs.',
          ],
        },
      ],
    },
    {
      id: 'third-party-links',
      number: 26,
      title: 'Third-party links',
      blocks: [
        {
          type: 'p',
          text: 'OpsPlus contains links to external resources, including GitHub repositories and issues, official documentation, Google and GitHub authentication screens, and provider privacy policies. Clicking external links takes you to third-party services governed by their own policies. OpsPlus is not responsible for the content or privacy practices of external websites.',
        },
      ],
    },
    {
      id: 'changes-to-this-policy',
      number: 27,
      title: 'Changes to this policy',
      blocks: [
        {
          type: 'p',
          text: `This Privacy Policy carries an explicit version identifier (${OPSPLUS_SITE.version}) and maintained revision date (${OPSPLUS_SITE.lastUpdated}). The revision date is updated only when this document is intentionally amended — not automatically on deployment or page load.`,
        },
        {
          type: 'p',
          text: 'When material changes are made, the updated document and version/date will be posted at https://opspluse.vercel.app/privacy. Because outbound transactional email is disabled by default and no broadcast email list exists, OpsPlus does not promise email notification of policy changes unless the operator separately establishes such a process.',
        },
      ],
    },
    {
      id: 'contact-information',
      number: 28,
      title: 'Contact information',
      blocks: [
        {
          type: 'callout',
          tone: 'pending',
          title: 'Confirmed contact channel required before publication',
          text: `Privacy inquiries, data access/correction/deletion requests, integration data questions, and security concerns require a monitored contact email confirmed by the operator: ${OPSPLUS_SITE.contactPlaceholder}. No placeholder or fictional email address is published here.`,
        },
        {
          type: 'p',
          text: 'For security vulnerabilities involving the repository, see the SECURITY.md notice in the project repository regarding GitHub private vulnerability reporting where available. Never include passwords, access tokens, private keys, or sensitive production data in any inquiry.',
        },
      ],
    },
  ],
}

export const termsDocument: LegalDocument = {
  type: 'terms',
  title: 'Terms of Service',
  pageTitle: 'Terms of Service | OpsPlus',
  description:
    'Terms governing access to and use of the OpsPlus free beta incident management platform, accounts, organisations, GitHub integration, monitoring, acceptable use, and service limitations.',
  canonicalUrl: OPSPLUS_SITE.termsUrl,
  version: OPSPLUS_SITE.version,
  effectiveDate: OPSPLUS_SITE.effectiveDatePlaceholder,
  lastUpdated: OPSPLUS_SITE.lastUpdated,
  reviewStatus: OPSPLUS_SITE.reviewStatus,
  heroSummary:
    'Clear, accurate terms describing authorized use, account responsibilities, organisation roles, GitHub synchronization boundaries, service limitations, and unresolved legal-review items for the free OpsPlus beta.',
  overviewTitle: 'Terms at a glance',
  overviewSubtitle:
    'These highlights summarize key responsibilities for using OpsPlus. Please review the complete Terms of Service below.',
  overviewItems: [
    {
      label: 'Beta & free pricing',
      value:
        'OpsPlus is currently free to use in beta / early access. No paid plans or billing flows exist.',
    },
    {
      label: 'Authorized accounts',
      value:
        'Use accurate details, protect your credentials and recovery key, and never share accounts or paste secrets into incidents.',
    },
    {
      label: 'Authorized repositories',
      value:
        'Connect only GitHub repositories you have permission to administer. GitHub login does not grant repository access.',
    },
    {
      label: 'Bidirectional sync',
      value:
        'Enabled sync can create or update GitHub issues and comments. Public repo content becomes publicly visible. Internal notes stay private.',
    },
    {
      label: 'No guarantees / safety limits',
      value:
        'OpsPlus is a software workflow tool — not an emergency, cybersecurity, or guaranteed uptime service. Independent verification is a workflow step, not a perfection guarantee.',
    },
    {
      label: 'Jurisdiction & review',
      value:
        'Operated by an individual developer in India. Operator name, contact email, liability limits, and dispute venue await owner/legal confirmation.',
    },
  ],
  sections: [
    {
      id: 'introduction-and-agreement',
      number: 1,
      title: 'Introduction and agreement',
      blocks: [
        {
          type: 'p',
          text: 'These Terms of Service ("Terms") govern access to and use of the OpsPlus web application at https://opspluse.vercel.app and its associated API and optional worker services. OpsPlus is a free beta operational incident management platform.',
        },
        {
          type: 'p',
          text: 'Viewing public informational pages (including the landing page, Privacy Policy, and Terms of Service) does not itself create an obligation to register or submit data. These Terms are intended to apply when you register an account, authenticate, accept an invitation, or use workspace features. Formal in-app acceptance tracking (recording accepted Terms version per user and onboarding acceptance for new social-login accounts) is noted for owner review before final publication.',
        },
        {
          type: 'callout',
          tone: 'pending',
          title: 'Pre-publication legal review notice',
          text: 'This document is a review draft grounded in the actual OpsPlus codebase. Operator identity, contact email, minimum age, liability allocations, and dispute-resolution terms remain subject to owner confirmation and qualified legal review before final public enforcement.',
        },
      ],
    },
    {
      id: 'service-operator',
      number: 2,
      title: 'Service operator',
      blocks: [
        {
          type: 'p',
          text: `OpsPlus is operated as an ${OPSPLUS_SITE.operatorType.toLowerCase()} project based in ${OPSPLUS_SITE.jurisdiction} (${OPSPLUS_SITE.stage}, ${OPSPLUS_SITE.pricing.toLowerCase()}). Legal operator full name: ${OPSPLUS_SITE.legalOperatorPlaceholder}. Support/legal contact: ${OPSPLUS_SITE.contactPlaceholder}.`,
        },
        {
          type: 'p',
          text: 'OpsPlus is not an official product of GitHub, Google, Microsoft, ServiceNow, MongoDB, or Vercel, and no corporate entity, registration number, or physical office address is claimed.',
        },
      ],
    },
    {
      id: 'description-of-the-service',
      number: 3,
      title: 'Description of the service',
      blocks: [
        {
          type: 'p',
          text: 'Depending on deployment configuration, OpsPlus provides:',
        },
        {
          type: 'ul',
          items: [
            'Manual, GitHub-webhook, and monitoring-triggered incident tracking with priority calculation (impact × urgency) and optimistic version checks.',
            'Organisation and project workspaces with role-based permissions (OWNER, ADMIN, MEMBER at organisation level; ADMIN, ENGINEER, REVIEWER, VIEWER at project level) and collaborator invitations.',
            'Private investigation work notes (restricted to eligible roles), resolution recording, independent reviewer verification, closure, and administrator reopening.',
            'Optional GitHub App repository connection, issue importing, webhook deduplication, and policy-controlled bidirectional synchronization.',
            'Optional operator-allowlisted HTTPS availability monitoring (requiring a separate background worker), SLA response/resolution clocks, in-app notifications, and bounded audit histories.',
          ],
        },
        {
          type: 'p',
          text: 'OpsPlus is an engineering workflow tool. It does not replace professional cybersecurity monitoring, emergency response systems, medical/safety-critical alerting, or formal regulatory compliance programs.',
        },
      ],
    },
    {
      id: 'eligibility',
      number: 4,
      title: 'Eligibility',
      blocks: [
        {
          type: 'p',
          text: 'You must be legally capable of agreeing to these Terms under applicable law and authorized to act on behalf of any organisation or GitHub repository you connect.',
        },
        {
          type: 'callout',
          tone: 'pending',
          title: 'Owner confirmation required',
          text: 'Any specific minimum age requirement (e.g., 18+) must be confirmed by the operator before publication. No automated age-verification check is currently implemented.',
        },
      ],
    },
    {
      id: 'account-registration',
      number: 5,
      title: 'Account registration',
      blocks: [
        {
          type: 'p',
          text: 'You may register using an email address and password (with a security question/answer and saved one-time recovery key), or through an enabled optional identity provider ("Continue with Google" or "Continue with GitHub"). You are not required to create a password if you register exclusively through Google or GitHub, though you may optionally set one later under Profile → Connected Accounts.',
        },
        {
          type: 'p',
          text: 'You agree to provide accurate account information, maintain control of your authentication methods, and refrain from impersonating another person or registering using unauthorized identities.',
        },
      ],
    },
    {
      id: 'authentication-and-account-security',
      number: 6,
      title: 'Authentication and account security',
      blocks: [
        {
          type: 'p',
          text: 'You are responsible for safeguarding your password, saved recovery key, security answer, and linked Google or GitHub accounts, avoiding credential sharing, reviewing connected login methods, and promptly notifying the operator (via the confirmed contact channel once published) if you suspect unauthorized access.',
        },
        {
          type: 'p',
          text: 'Do not place passwords, access tokens, API keys, private keys, or database connection strings inside incident titles, descriptions, notes, or comments. OpsPlus maintains reasonable technical safeguards described in the Privacy Policy, and these Terms do not shift responsibility onto users for security failures solely attributable to the operator’s obligations under applicable law.',
        },
      ],
    },
    {
      id: 'organisation-ownership',
      number: 7,
      title: 'Organisation ownership',
      blocks: [
        {
          type: 'p',
          text: 'Authorized users may create OpsPlus organisations and act as OWNER or appoint ADMIN members. Organisation administrators are responsible for inviting only authorized collaborators, assigning appropriate roles, managing project access, reviewing GitHub automation policies, connecting only authorized repositories, and suspending or removing access promptly when appropriate.',
        },
        {
          type: 'p',
          text: 'You must hold actual authority to administer any real-world organisation you represent inside OpsPlus. Creating an organisation workspace inside OpsPlus does not grant legal ownership of, or trademark rights to, any real-world business or brand name.',
        },
      ],
    },
    {
      id: 'collaborator-responsibilities',
      number: 8,
      title: 'Collaborator responsibilities',
      blocks: [
        {
          type: 'p',
          text: 'Invited collaborators must sign in with their own authorized account matching the invited email address, access only assigned organisations and projects, respect assigned roles, safeguard confidential information, avoid unauthorized external publication of incident data, and follow applicable organisation policies. Access may be modified, suspended, or revoked by authorized administrators at any time; permanent access to an organisation is not guaranteed.',
        },
      ],
    },
    {
      id: 'project-permissions',
      number: 9,
      title: 'Project permissions',
      blocks: [
        {
          type: 'p',
          text: 'Access inside OpsPlus projects is governed by project role assignments (ADMIN, ENGINEER, REVIEWER, VIEWER) alongside organisation-level roles (OWNER, ADMIN, MEMBER). Users must not attempt to bypass role boundaries, view unauthorized projects, or perform actions reserved for administrators or independent reviewers.',
        },
      ],
    },
    {
      id: 'github-integration-authorization',
      number: 10,
      title: 'GitHub integration authorization',
      blocks: [
        {
          type: 'p',
          text: 'Connecting a GitHub repository via the OpsPlus GitHub App requires that you are both an OpsPlus project/organisation administrator and a GitHub administrator for that repository. You must not connect repositories without permission, circumvent GitHub access controls, misrepresent repository ownership, reuse another organisation’s installation credentials, or execute unauthorized repository operations.',
        },
        {
          type: 'p',
          text: 'Repository operations are limited to granted GitHub App installation permissions (currently metadata:read and issues:read/write — no source code access) and OpsPlus authorization checks. Your use of GitHub remains subject to GitHub’s own terms and policies.',
        },
      ],
    },
    {
      id: 'bidirectional-synchronization',
      number: 11,
      title: 'Bidirectional synchronization',
      blocks: [
        {
          type: 'p',
          text: 'Where bidirectional synchronization is enabled, OpsPlus may create linked GitHub issues, update supported fields (title, body, labels, assignees, milestone), apply configured priority or lifecycle labels, publish/edit/delete App-authored comments, and close or reopen linked issues. Administrators and authorized users are responsible for reviewing synchronization policies and verifying outbound previews before publication.',
        },
        {
          type: 'p',
          text: 'Content published to a public GitHub repository may become publicly visible to anyone. External edits or closures on GitHub are reflected in linked issue projections and may flag review notices, without automatically bypassing OpsPlus’s independent verification workflow. Synchronization is queued asynchronously and is NOT guaranteed to be instantaneous — network failures, GitHub API rate limits, permission changes, revoked installations, conflicts, or worker unavailability may delay or interrupt synchronization.',
        },
      ],
    },
    {
      id: 'user-generated-content',
      number: 12,
      title: 'User-generated content',
      blocks: [
        {
          type: 'p',
          text: 'You are responsible for ensuring you have the legal right and authority to submit any incident descriptions, investigation notes, resolution summaries, verification notes, comments, project details, monitoring configurations, or repository metadata you enter into OpsPlus.',
        },
        {
          type: 'p',
          text: 'Do not submit stolen or unlawfully obtained data, unauthorized confidential information, unnecessary sensitive personal information, passwords, access tokens, private keys, malicious code or payloads, or content infringing third-party intellectual property or privacy rights.',
        },
      ],
    },
    {
      id: 'data-ownership-and-processing-permissions',
      number: 13,
      title: 'Data ownership and limited processing permissions',
      blocks: [
        {
          type: 'p',
          text: 'You and your organisation retain applicable rights and ownership in the content you submit to OpsPlus. OpsPlus does not claim ownership of your incidents, notes, GitHub repositories, issues, comments, or source code.',
        },
        {
          type: 'p',
          text: 'To operate OpsPlus, you grant the operator a limited, non-exclusive permission solely to host, store, display to authorized workspace members, process for operational workflows (such as SLA tracking, notifications, and audit history), synchronize explicitly authorized fields to connected GitHub repositories, maintain service reliability, and create necessary backups while the content remains in the service. OpsPlus does not claim perpetual, irrevocable, or unrestricted commercial rights over your content.',
        },
      ],
    },
    {
      id: 'acceptable-use',
      number: 14,
      title: 'Acceptable use',
      blocks: [
        {
          type: 'p',
          text: 'You agree to use OpsPlus only for lawful, authorized operational purposes — such as managing authorized incidents, collaborating with authorized team members, monitoring operator-approved endpoints, connecting authorized GitHub repositories, tracking SLA objectives, and coordinating incident resolution and verification — and in compliance with applicable laws and third-party provider terms.',
        },
      ],
    },
    {
      id: 'prohibited-activities',
      number: 15,
      title: 'Prohibited activities',
      blocks: [
        {
          type: 'p',
          text: 'You must not:',
        },
        {
          type: 'ul',
          items: [
            'Access accounts, organisations, projects, or repositories without authorization, or steal/share credentials.',
            'Circumvent role checks, OAuth bindings, CSRF/state checks, webhook signatures, or rate limits.',
            'Upload or distribute malware or malicious payloads.',
            'Configure or abuse monitoring probes to target unauthorized systems or disrupt third-party services.',
            'Spam, harass, impersonate others, or unlawfully collect personal information.',
            'Publish confidential or sensitive information externally without authority.',
            'Abuse GitHub APIs through OpsPlus or intentionally degrade OpsPlus availability.',
            'Use OpsPlus for any unlawful activity.',
          ],
        },
        {
          type: 'p',
          text: 'Nothing in these Terms is intended to prohibit legitimate, explicitly authorized security testing performed with prior permission of the operator. No bug bounty program is offered. Suspected vulnerabilities should be reported responsibly via the channel noted in SECURITY.md (GitHub private vulnerability reporting where available) or the confirmed contact email once published.',
        },
      ],
    },
    {
      id: 'monitoring-and-automation-responsibilities',
      number: 16,
      title: 'Monitoring and automation responsibilities',
      blocks: [
        {
          type: 'p',
          text: 'Monitoring targets must be explicitly allowlisted and authorized HTTPS endpoints. Administrators must configure intervals, thresholds, owner groups, and automation rules responsibly. Automated monitoring may generate availability alerts, incident records, recovery events, SLA escalations, and notifications, all of which can be affected by network conditions, DNS/TLS issues, configuration mistakes, third-party outages, monitoring intervals, rate limits, or worker downtime. OpsPlus does not guarantee detection of every outage or service degradation.',
        },
      ],
    },
    {
      id: 'incident-management-limitations',
      number: 17,
      title: 'Incident management limitations',
      blocks: [
        {
          type: 'p',
          text: 'OpsPlus provides workflow tooling only. It does not independently guarantee that every incident will be detected, correctly classified or prioritized, assigned, resolved, notified, synchronized to GitHub, or closed within SLA targets. You and your organisation remain solely responsible for operational decisions, customer communications, incident remediation, and confirming real-world recovery.',
        },
      ],
    },
    {
      id: 'independent-verification',
      number: 18,
      title: 'Independent verification',
      blocks: [
        {
          type: 'p',
          text: 'OpsPlus enforces a workflow rule preventing the user who resolved an incident from acting as its verifier (requiring an authorized ADMIN or REVIEWER other than the resolver). A "VERIFIED" status records an authorized workflow decision and supplied test evidence within OpsPlus; it does NOT prove that a system is permanently secure, defect-free, or compliant with any standard. Closing a linked GitHub issue externally does not mark an OpsPlus incident resolved or verified.',
        },
      ],
    },
    {
      id: 'service-availability',
      number: 19,
      title: 'Service availability',
      blocks: [
        {
          type: 'p',
          text: 'As a free beta service operated by an individual developer, OpsPlus does not promise 100% uptime and does NOT offer a contractual service availability SLA. Availability may be interrupted by maintenance, deployments, software defects, capacity limits, database outages, network failures, Vercel or MongoDB Atlas disruptions, worker unavailability, or Google/GitHub outages or API limits. OpsPlus’s internal SLA tracking feature measures deadlines for your team’s incidents — it is NOT an uptime commitment by OpsPlus itself.',
        },
      ],
    },
    {
      id: 'third-party-services',
      number: 20,
      title: 'Third-party services',
      blocks: [
        {
          type: 'p',
          text: 'OpsPlus depends on external services including Vercel, MongoDB Atlas, Google (optional sign-in), GitHub (optional sign-in and repository integration), and Resend (optional transactional email when configured), plus any separately hosted background worker. Each provider maintains its own terms, privacy policies, and availability limits. The OpsPlus operator does not control those external providers. Nothing in these Terms excludes responsibilities that cannot lawfully be excluded.',
        },
      ],
    },
    {
      id: 'intellectual-property',
      number: 21,
      title: 'Intellectual property',
      blocks: [
        {
          type: 'p',
          text: 'The OpsPlus application code, branding, interface design, and original documentation are reserved by the operator unless covered by a separately granted license. The repository does not currently include a root LICENSE file and marks the package private; these Terms apply to the hosted OpsPlus service and do not override any open-source license that may later be published for specific source code.',
        },
        {
          type: 'p',
          text: 'Third-party open-source packages used in OpsPlus (such as React, Vite, Express, Mongoose, TanStack Query, Zod, Pino, jose, Lucide, Tailwind CSS, and Recharts) remain subject to their respective open-source licenses. Google, GitHub, ServiceNow, MongoDB, and Vercel names and marks belong to their respective owners and imply no endorsement or partnership.',
        },
      ],
    },
    {
      id: 'fees-and-subscriptions',
      number: 22,
      title: 'Fees and subscriptions',
      blocks: [
        {
          type: 'p',
          text: `OpsPlus is currently ${OPSPLUS_SITE.pricing.toLowerCase()} during its ${OPSPLUS_SITE.stage.toLowerCase()}. No paid subscription plans, payment processors, billing cycles, trials, automatic renewals, or refund terms are currently active or implemented.`,
        },
        {
          type: 'p',
          text: 'If paid tiers or pricing are ever introduced in the future, they would require separate advance notice, updated terms, and explicit user action before any charge could apply.',
        },
      ],
    },
    {
      id: 'suspension-and-termination',
      number: 23,
      title: 'Suspension and termination',
      blocks: [
        {
          type: 'p',
          text: 'Subject to applicable law, the operator may restrict, suspend, or terminate access to protect platform security, respond to compromised accounts, stop unauthorized access or abuse, address unlawful activity, enforce applicable terms, or comply with legal orders. In the current codebase, account deactivation is controlled by an administrator/database flag (isActive), and no formal automated moderation queue or in-app appeal portal currently exists. Where appropriate and feasible, reasonable notice or recovery guidance will be provided.',
        },
      ],
    },
    {
      id: 'account-deletion',
      number: 24,
      title: 'Account deletion and termination effects',
      blocks: [
        {
          type: 'p',
          text: 'Stopping use of OpsPlus does not automatically erase stored records. Deleting an OpsPlus account (not yet self-service), leaving or being removed from an organisation, archiving an organisation, removing project membership, disconnecting a GitHub repository, and revoking Google/GitHub authorization each have distinct effects described in Sections 22 and 23 of the Privacy Policy. OpsPlus cannot delete content that remains hosted on GitHub or other external platforms outside its control.',
        },
      ],
    },
    {
      id: 'service-changes',
      number: 25,
      title: 'Service changes',
      blocks: [
        {
          type: 'p',
          text: 'Because OpsPlus is in active beta development, features, interfaces, supported integrations, and operational limits may change over time. Material changes that negatively affect user access, data processing, or core availability will be communicated where reasonably practicable prior to taking effect, subject to security emergencies and applicable legal requirements. Planned or experimental features are not guaranteed until released.',
        },
      ],
    },
    {
      id: 'disclaimers',
      number: 26,
      title: 'Disclaimers',
      blocks: [
        {
          type: 'p',
          text: 'To the extent permitted by applicable law, the free beta OpsPlus service is provided "as is" and "as available." Software may contain defects, encounter outages, or behave differently across operational environments, and OpsPlus is not represented as fit for every operational, regulatory, or safety-critical environment. Nothing in OpsPlus constitutes legal, medical, financial, cybersecurity certification, or emergency-response advice. Nothing in these Terms disclaims obligations or warranties that cannot lawfully be disclaimed.',
        },
      ],
    },
    {
      id: 'limitation-of-liability',
      number: 27,
      title: 'Limitation of liability',
      blocks: [
        {
          type: 'p',
          text: 'To the extent permitted by applicable law, the operator will not be liable for indirect, incidental, special, or consequential losses arising from use of the free beta service, outages of third-party providers (such as Vercel, MongoDB Atlas, Google, GitHub, or Resend), user misconfiguration of synchronization or monitoring rules, or unauthorized disclosure caused by content users intentionally publish to public repositories. Nothing in these Terms excludes or limits liability where exclusion or limitation is prohibited by applicable law (including liability for fraud or statutory obligations that cannot be waived).',
        },
        {
          type: 'callout',
          tone: 'pending',
          title: 'Owner and legal review required',
          text: 'No monetary liability cap, mandatory arbitration clause, class-action waiver, or indemnification clause is included here. Any such terms require explicit owner approval and qualified legal review before final publication.',
        },
      ],
    },
    {
      id: 'applicable-law-and-dispute-resolution',
      number: 28,
      title: 'Applicable law and dispute resolution',
      blocks: [
        {
          type: 'p',
          text: `OpsPlus is operated by an independent individual developer in ${OPSPLUS_SITE.jurisdiction}. The relevance and applicability of Indian law — including India’s Digital Personal Data Protection Act, 2023 and Digital Personal Data Protection Rules, 2025 (with phased substantive compliance milestones) and applicable consumer-protection or information-technology laws — as well as any obligations arising from users located outside India require confirmation and qualified legal review.`,
        },
        {
          type: 'callout',
          tone: 'pending',
          title: 'Owner and legal review required',
          text: 'No exclusive court venue, city jurisdiction, or arbitration agreement is designated in this draft. Final governing-law and dispute-resolution wording must be approved by the operator and qualified legal counsel before publication.',
        },
      ],
    },
    {
      id: 'changes-to-these-terms',
      number: 29,
      title: 'Changes to these terms',
      blocks: [
        {
          type: 'p',
          text: `These Terms carry an explicit version identifier (${OPSPLUS_SITE.version}) and maintained revision date (${OPSPLUS_SITE.lastUpdated}). The revision date is updated only when these Terms are intentionally revised, not automatically on deployment or page render. Historical versions should be preserved in version control if acceptance tracking is introduced. Material revisions will be presented clearly for review before any renewed acceptance is requested.`,
        },
      ],
    },
    {
      id: 'contact-information',
      number: 30,
      title: 'Contact information',
      blocks: [
        {
          type: 'callout',
          tone: 'pending',
          title: 'Confirmed contact channel required before publication',
          text: `Questions regarding these Terms, support inquiries, or legal notices require a monitored contact email confirmed by the operator: ${OPSPLUS_SITE.contactPlaceholder}. No fictional email or physical office address is published here.`,
        },
      ],
    },
  ],
}

export const legalDocuments: Record<LegalDocType, LegalDocument> = {
  privacy: privacyDocument,
  terms: termsDocument,
}
