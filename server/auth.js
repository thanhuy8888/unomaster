'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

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

const DEFAULT_ACCOUNTS = [
  {
    id: 'acc_admin',
    username: 'admin',
    displayName: 'Admin',
    salt: 'abcdef0123456789abcdef0123456789',
    passwordHash: '336ef0ec7f787bf73cb97350351176e49ed424d83508775e65998db1fa36a2c5',
    createdAt: 1717516800,
  },
];

let accounts = [];
let sessions = {};

function loadStore() {
  try {
    if (fs.existsSync(ACCOUNTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
      if (Array.isArray(parsed) && parsed.length > 0) {
        accounts = parsed;
      } else {
        accounts = [...DEFAULT_ACCOUNTS];
        saveAccounts();
      }
    } else {
      accounts = [...DEFAULT_ACCOUNTS];
      saveAccounts();
    }
  } catch {
    accounts = [...DEFAULT_ACCOUNTS];
    saveAccounts();
  }

  try {
    if (fs.existsSync(SESSIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        sessions = parsed;
      }
    }
  } catch {
    sessions = {};
  }
}

function saveAccounts() {
  fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts, null, 2), 'utf8');
}

function saveSessions() {
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(sessions, null, 2), 'utf8');
}

loadStore();

function publicAccount(acc) {
  if (!acc) return null;
  return {
    id: acc.id,
    username: acc.username,
    displayName: acc.displayName,
    isGuest: Boolean(acc.isGuest),
  };
}

function findByUsername(username) {
  const norm = normalizeUsername(username);
  return accounts.find((a) => a.username === norm) || null;
}

function findById(id) {
  return accounts.find((a) => a.id === id) || null;
}

function createSession(accountId) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions[token] = {
    accountId,
    createdAt: Date.now(),
  };
  saveSessions();
  return token;
}

function getAccountByToken(token) {
  if (!token || typeof token !== 'string') return null;
  const sess = sessions[token];
  if (!sess) return null;
  if (sess.guestAccount) return sess.guestAccount;
  return findById(sess.accountId);
}

function destroySession(token) {
  if (token && sessions[token]) {
    delete sessions[token];
    saveSessions();
  }
}

function register({ username, password, displayName }) {
  const norm = normalizeUsername(username);
  const pw = String(password || '');
  const dName = normalizeDisplayName(displayName, norm);

  if (norm.length < 3) {
    throw new Error('Username cần ít nhất 3 ký tự (chữ, số, _, ., -).');
  }
  if (pw.length < 6) {
    throw new Error('Mật khẩu cần ít nhất 6 ký tự.');
  }
  if (findByUsername(norm)) {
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
  accounts.push(acc);
  saveAccounts();
  const token = createSession(acc.id);
  return { account: publicAccount(acc), token };
}

function login({ username, password }) {
  const norm = normalizeUsername(username);
  const pw = String(password || '');
  const acc = findByUsername(norm);
  if (!acc || hashPw(pw, acc.salt) !== acc.passwordHash) {
    throw new Error('Sai username hoặc mật khẩu.');
  }
  const token = createSession(acc.id);
  return { account: publicAccount(acc), token };
}

function loginGuest({ displayName }) {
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
  const token = crypto.randomBytes(24).toString('hex');
  sessions[token] = {
    accountId: id,
    guestAccount,
    createdAt: Date.now(),
  };
  saveSessions();
  return { account: publicAccount(guestAccount), token };
}

module.exports = {
  makeId,
  publicAccount,
  getAccountByToken,
  destroySession,
  register,
  login,
  loginGuest,
};
