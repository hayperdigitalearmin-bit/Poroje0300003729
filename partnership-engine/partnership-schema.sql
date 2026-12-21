PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS partnership_project_profiles (
  project_slug TEXT PRIMARY KEY REFERENCES projects(slug),
  product_stage TEXT NOT NULL DEFAULT 'unknown',
  verified_capabilities_json TEXT NOT NULL DEFAULT '[]',
  target_segments_json TEXT NOT NULL DEFAULT '[]',
  priority_roles_json TEXT NOT NULL DEFAULT '[]',
  value_proposition TEXT,
  budget_cap_minor INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partner_organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  website TEXT,
  organization_type TEXT NOT NULL,
  public_contact_url TEXT,
  public_business_email TEXT,
  source_url TEXT NOT NULL,
  source_checked_at INTEGER NOT NULL,
  country TEXT,
  evidence_note TEXT NOT NULL,
  risk_level TEXT NOT NULL DEFAULT 'unknown' CHECK (risk_level IN ('low','medium','high','blocked','unknown')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partner_people (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES partner_organizations(id),
  full_name TEXT,
  professional_title TEXT,
  professional_profile_url TEXT,
  public_work_contact TEXT,
  source_url TEXT NOT NULL,
  source_checked_at INTEGER NOT NULL,
  evidence_note TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partnership_opportunities (
  id TEXT PRIMARY KEY,
  project_slug TEXT NOT NULL REFERENCES projects(slug),
  organization_id TEXT REFERENCES partner_organizations(id),
  person_id TEXT REFERENCES partner_people(id),
  opportunity_type TEXT NOT NULL,
  role_or_program TEXT NOT NULL,
  fit_score INTEGER NOT NULL CHECK (fit_score BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'discovered' CHECK (status IN ('discovered','researching','shortlisted','draft_ready','awaiting_owner','contacted','responded','meeting','proposal','negotiation','contract_review','signed','onboarding','active','rejected','suppressed','closed')),
  proposed_model TEXT,
  expected_value_note TEXT,
  risk_note TEXT,
  source_urls_json TEXT NOT NULL DEFAULT '[]',
  next_action TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_partnership_project_status ON partnership_opportunities(project_slug,status,fit_score);

CREATE TABLE IF NOT EXISTS partnership_messages (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES partnership_opportunities(id),
  message_type TEXT NOT NULL CHECK (message_type IN ('intro','follow_up_1','follow_up_2','proposal','reply_draft')),
  channel TEXT NOT NULL,
  recipient_channel TEXT,
  subject TEXT,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','awaiting_approval','approved','sent','failed','cancelled')),
  approval_id TEXT,
  sent_at INTEGER,
  provider_message_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partnership_approvals (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES partnership_opportunities(id),
  action_type TEXT NOT NULL CHECK (action_type IN ('send_message','publish_announcement','accept_terms','sign_contract','spend_money','grant_access','transfer_ip','equity_or_revenue_share')),
  summary TEXT NOT NULL,
  exact_payload_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','expired','executed')),
  approved_by TEXT,
  approved_at INTEGER,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partnership_contracts (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES partnership_opportunities(id),
  version INTEGER NOT NULL,
  document_url TEXT,
  document_hash TEXT,
  contract_type TEXT NOT NULL,
  jurisdiction TEXT,
  value_summary TEXT,
  ip_terms_summary TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','awaiting_owner_signature','signed_by_all','active','terminated','rejected')),
  owner_approval_id TEXT REFERENCES partnership_approvals(id),
  signed_document_url TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(opportunity_id,version)
);

CREATE TABLE IF NOT EXISTS partnership_suppressions (
  id TEXT PRIMARY KEY,
  channel_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  source TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partnership_activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_slug TEXT REFERENCES projects(slug),
  opportunity_id TEXT REFERENCES partnership_opportunities(id),
  actor TEXT NOT NULL,
  event_type TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partnership_daily_runs (
  id TEXT PRIMARY KEY,
  run_date TEXT NOT NULL,
  project_slug TEXT NOT NULL REFERENCES projects(slug),
  status TEXT NOT NULL,
  prospects_reviewed INTEGER NOT NULL DEFAULT 0,
  shortlisted INTEGER NOT NULL DEFAULT 0,
  drafts_created INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  started_at INTEGER NOT NULL,
  completed_at INTEGER,
  UNIQUE(run_date,project_slug)
);
