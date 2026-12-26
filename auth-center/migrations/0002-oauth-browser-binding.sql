-- Migration 0002: bind each OAuth state transaction to the browser that initiated it.
-- Apply once to an existing central-admin-auth D1 database.
ALTER TABLE oauth_transactions ADD COLUMN browser_binding_hash TEXT;
