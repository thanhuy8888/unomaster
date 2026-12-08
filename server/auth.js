'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

const DEFAULT_ADMIN = {
  id: 'acc_admin',
  username: 'admin',
  displayName: 'Admin',
  salt: 'abcdef0123456789abcdef0123456789',
  passwordHash: '336ef0ec7f787bf73cb97350351176e49ed424d83508775e65998db1fa36a2c5',
  createdAt: 1717516800,
};

let pool = null;
let dbReady = false;
let dbMode = 'json';
let dbError = null;
let initPromise = null;

// Local JSON fallback store
let accounts = [];
let sessions = {};

function makeId(prefix = '') {
  return prefix + crypto.randomBytes(6).toString('hex');
}

function hashPw(password, salt) {
  return crypto.createHash('sha256').update(String(password) + String(salt)).digest('hex');
}

function normalizeUsername(u) {
  return String(u || '')
    .trim()
    .replace(/[^a-z0-9_.-]/gi, '')
    .toLowerCase()
    .slice(0, 24);
}

function normalizeDisplayName(name, fallback) {
  const clean = String(name || '').trim().slice(0, 18);
  return clean || fallback;
}

function publicAccount(acc) {
  if (!acc) return null;
  return {
    id: acc.id,
    username: acc.username,
    displayName: acc.displayName,
    isGuest: Boolean(acc.isGuest),
  };
}

function loadJsonStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  try {
    if (fs.existsSync(ACCOUNTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
      accounts = Array.isArray(parsed) && parsed.length > 0 ? parsed : [{ ...DEFAULT_ADMIN }];
    } else {
      accounts = [{ ...DEFAULT_ADMIN }];
      saveJsonAccounts();
    }
  } catch {
    accounts = [{ ...DEFAULT_ADMIN }];
    saveJsonAccounts();
  }

  try {
    if (fs.existsSync(SESSIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
      sessions = parsed && typeof parsed === 'object' ? parsed : {};
    }
  } catch {
    sessions = {};
  }
}

function saveJsonAccounts() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts, null, 2), 'utf8');
}

function saveJsonSessions() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(sessions, null, 2), 'utf8');
}

async function initDb() {
  if (dbReady) return dbMode;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const rawUrl = (process.env.DATABASE_URL || '').trim();
    if (rawUrl) {
      try {
        const { Pool } = require('pg');
        const isLocalDb =
          /@(localhost|127\.0\.0\.1)(:|\/)/.test(rawUrl) || /sslmode=disable/i.test(rawUrl);

        // Strip sslmode from query string so pg-connection-string does not override ssl.rejectUnauthorized=false
        let cleanUrl = rawUrl;
        try {
          const parsed = new URL(rawUrl);
          parsed.searchParams.delete('sslmode');
          cleanUrl = parsed.toString();
        } catch {
          // keep rawUrl if non-standard
        }

        pool = new Pool({
          connectionString: cleanUrl,
          ssl: isLocalDb ? false : { rejectUnauthorized: false },
          max: 10,
          idleTimeoutMillis: 25000,
          connectionTimeoutMillis: 6000,
        });

        // Prevent unhandled error crashes when Supabase/Neon pooler drops idle sockets
        pool.on('error', (err) => {
          console.error('[DB] Idle client error:', err.message);
        });

        const withTimeout = (promise, ms) =>
          Promise.race([
            promise,
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error(`PostgreSQL timeout sau ${ms}ms`)), ms)
            ),
          ]);

        await withTimeout(
          pool.query(`
            CREATE TABLE IF NOT EXISTS accounts (
              id VARCHAR(32) PRIMARY KEY,
              username VARCHAR(24) NOT NULL UNIQUE,
              display_name VARCHAR(18) NOT NULL,
              salt VARCHAR(32) NOT NULL,
              password_hash VARCHAR(64) NOT NULL,
              created_at BIGINT NOT NULL
            );
          `),
          7000
        );

        await pool.query(`
          CREATE TABLE IF NOT EXISTS sessions (
            token VARCHAR(64) PRIMARY KEY,
            account_id VARCHAR(32) NOT NULL,
            guest_json TEXT,
            created_at BIGINT NOT NULL
          );
        `);

        await pool.query(
          `INSERT INTO accounts (id, username, display_name, salt, password_hash, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (username) DO NOTHING`,
          [
            DEFAULT_ADMIN.id,
            DEFAULT_ADMIN.username,
            DEFAULT_ADMIN.displayName,
            DEFAULT_ADMIN.salt,
            DEFAULT_ADMIN.passwordHash,
            DEFAULT_ADMIN.createdAt,
          ]
        );

        dbMode = 'postgres';
        dbError = null;
        dbReady = true;
        console.log('[DB] ✅ Đã kết nối PostgreSQL và khởi tạo bảng accounts/sessions.');
        return dbMode;
      } catch (err) {
        dbError = err.message || String(err);
        console.error('[DB] ❌ Lỗi kết nối PostgreSQL, tạm dùng lưu file local:', dbError);
        if (pool) {
          pool.end().catch(() => {});
        }
        pool = null;
      }
    } else {
      dbError = 'DATABASE_URL chưa được cấu hình';
    }

    loadJsonStore();
    dbMode = 'json';
    dbReady = true;
    return dbMode;
  })();

  return initPromise;
}

function getDbStatus() {
  return dbMode;
}

function getDbError() {
  return dbError;
}

function rowToAccount(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    salt: row.salt,
    passwordHash: row.password_hash,
    createdAt: Number(row.created_at),
  };
}

async function findByUsername(username) {
  await initDb();
  const norm = normalizeUsername(username);
  if (pool) {
    const res = await pool.query('SELECT * FROM accounts WHERE username = $1 LIMIT 1', [norm]);
    return rowToAccount(res.rows[0]);
  }
  return accounts.find((a) => a.username === norm) || null;
}

async function findById(id) {
  await initDb();
  if (pool) {
    const res = await pool.query('SELECT * FROM accounts WHERE id = $1 LIMIT 1', [id]);
    return rowToAccount(res.rows[0]);
  }
  return accounts.find((a) => a.id === id) || null;
}

async function createSession(accountId, guestAccount = null) {
  await initDb();
  const token = crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  if (pool) {
    await pool.query(
      'INSERT INTO sessions (token, account_id, guest_json, created_at) VALUES ($1, $2, $3, $4)',
      [token, accountId, guestAccount ? JSON.stringify(guestAccount) : null, now]
    );
    return token;
  }
  sessions[token] = guestAccount
    ? { accountId, guestAccount, createdAt: now }
    : { accountId, createdAt: now };
  saveJsonSessions();
  return token;
}

async function getAccountByToken(token) {
  await initDb();
  if (!token || typeof token !== 'string') return null;

  if (pool) {
    const res = await pool.query('SELECT * FROM sessions WHERE token = $1 LIMIT 1', [token]);
    const row = res.rows[0];
    if (!row) return null;
    if (row.guest_json) {
      try {
        return JSON.parse(row.guest_json);
      } catch {
        return null;
      }
    }
    return findById(row.account_id);
  }

  const sess = sessions[token];
  if (!sess) return null;
  if (sess.guestAccount) return sess.guestAccount;
  return findById(sess.accountId);
}

async function destroySession(token) {
  await initDb();
  if (!token) return;
  if (pool) {
    await pool.query('DELETE FROM sessions WHERE token = $1', [token]);
    return;
  }
  if (sessions[token]) {
    delete sessions[token];
    saveJsonSessions();
  }
}

async function register({ username, password, displayName }) {
  await initDb();
  const norm = normalizeUsername(username);
  const pw = String(password || '');
  const dName = normalizeDisplayName(displayName, norm);

  if (norm.length < 3) {
    throw new Error('Username cần ít nhất 3 ký tự (chữ, số, _, ., -).');
  }
  if (pw.length < 6) {
    throw new Error('Mật khẩu cần ít nhất 6 ký tự.');
  }
  if (await findByUsername(norm)) {
    throw new Error('Username đã tồn tại.');
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const acc = {
    id: makeId('acc_'),
    username: norm,
    displayName: dName,
    salt,
    passwordHash: hashPw(pw, salt),
    createdAt: Math.floor(Date.now() / 1000),
  };

  if (pool) {
    await pool.query(
      `INSERT INTO accounts (id, username, display_name, salt, password_hash, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [acc.id, acc.username, acc.displayName, acc.salt, acc.passwordHash, acc.createdAt]
    );
  } else {
    accounts.push(acc);
    saveJsonAccounts();
  }

  const token = await createSession(acc.id);
  return { account: publicAccount(acc), token };
}

async function login({ username, password }) {
  await initDb();
  const norm = normalizeUsername(username);
  const pw = String(password || '');
  const acc = await findByUsername(norm);
  if (!acc || hashPw(pw, acc.salt) !== acc.passwordHash) {
    throw new Error('Sai username hoặc mật khẩu.');
  }
  const token = await createSession(acc.id);
  return { account: publicAccount(acc), token };
}

async function loginGuest({ displayName }) {
  await initDb();
  const suffix = crypto.randomInt(100, 999);
  const dName = normalizeDisplayName(displayName, `Khách ${suffix}`);
  const id = makeId('gst_');
  const guestAccount = {
    id,
    username: id,
    displayName: dName,
    isGuest: true,
    createdAt: Math.floor(Date.now() / 1000),
  };
  const token = await createSession(id, guestAccount);
  return { account: publicAccount(guestAccount), token };
}

module.exports = {
  makeId,
  initDb,
  getDbStatus,
  getDbError,
  publicAccount,
  getAccountByToken,
  destroySession,
  register,
  login,
  loginGuest,
};
