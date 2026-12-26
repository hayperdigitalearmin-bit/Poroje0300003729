PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS admin_users (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('owner','admin','operator','viewer')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  public_url TEXT,
  repository_url TEXT,
  status_note TEXT NOT NULL DEFAULT 'وضعیت زنده تأیید نشده',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_transactions (
  id TEXT PRIMARY KEY,
  state_hash TEXT NOT NULL UNIQUE,
  nonce TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  return_path TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  browser_binding_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_transactions_expiry ON oauth_transactions(expires_at);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL REFERENCES admin_users(email),
  role TEXT NOT NULL,
  csrf_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expiry ON admin_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_email ON admin_sessions(email);

CREATE TABLE IF NOT EXISTS login_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_events_created ON audit_events(created_at);

INSERT OR IGNORE INTO projects (slug,name,public_url,repository_url,status_note,created_at) VALUES
('daramadsazan','Daramadsazan','https://www.daramadsaza.ing.ng','https://github.com/ehsannamjoo1365/daramadsazan','دامنه مقصد اعلام شده؛ سلامت و استقرار زنده هنوز بررسی نشده',unixepoch()),
('aiverse-wallet','AIVerse Wallet','', 'https://github.com/ehsannamjoo1365/aiverse-wallet','فقط watch-only؛ نشانی عمومی و استقرار تأیید نشده',unixepoch()),
('social-ai-hub','Social AI Hub','https://bestapplicationes.atwebpages.com','https://github.com/ehsannamjoo1365/best-app/tree/main/social-ai-hub','نشانی میزبانی اعلام شده؛ محصول/استقرار تأیید نشده',unixepoch()),
('social-growth-hub','Social Growth Hub',NULL,'https://github.com/ehsannamjoo1365/best-app/tree/main/social-growth-platform','نشانی عمومی تأیید نشده',unixepoch()),
('telegram-hub','Telegram Hub',NULL,'https://github.com/ehsannamjoo1365/best-app/tree/main/telegram-cloudflare','نشانی Worker تأیید نشده',unixepoch()),
('telegram-mini-app','Telegram Mini App',NULL,'https://github.com/ehsannamjoo1365/best-app','مسیر مستقل و استقرار فعلی تأیید نشده',unixepoch()),
('robert-telegram','Robert Telegram',NULL,'https://github.com/ehsannamjoo1365/Robert-telegram-01','username عمومی تأیید نشده',unixepoch()),
('telegram-group-manager','Telegram Group Manager',NULL,'https://github.com/ehsannamjoo1365/telegram-group-01','username عمومی تأیید نشده',unixepoch()),
('telegram-robot-02','Telegram Robot 02',NULL,'https://github.com/ehsannamjoo1365/telegram-robot-02','username عمومی تأیید نشده',unixepoch()),
('telegram-market-bot','Telegram Market Bot',NULL,'https://github.com/ehsannamjoo1365/best-app/tree/main/telegram-market-bot','username عمومی تأیید نشده',unixepoch()),
('video-project','Video Project',NULL,NULL,'مخزن و نشانی عمومی مشخص نشده',unixepoch()),
('secret-hub','Secret Hub',NULL,NULL,'مخزن و نشانی عمومی مشخص نشده',unixepoch()),
('arminehsan-site','Arminehsan website','https://arminehsanshoop.atwebpages.com',NULL,'دامنه اعلام شده؛ وضعیت زنده بررسی نشده',unixepoch());
