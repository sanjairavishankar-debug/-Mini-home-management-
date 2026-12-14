// ============================================================================
// HomeBuddy — Main Application Logic (Firebase Auth + Firestore + 9 Modules)
// Tagline: "One Home. One Family. Everything Organized."
// ============================================================================

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  runTransaction,
  writeBatch,
  increment,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

// ----------------------------------------------------------------------------
// 1. FIREBASE CONFIGURATION
// ----------------------------------------------------------------------------
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCQorwPyEORB2DInpYzr03qYWEVA9wx5t0',
  authDomain: 'homebuddy-93cc9.firebaseapp.com',
  projectId: 'homebuddy-93cc9',
  storageBucket: 'homebuddy-93cc9.firebasestorage.app',
  messagingSenderId: '1013485757634',
  appId: '1:1013485757634:web:4d5a556dd01e944977875b',
  measurementId: 'G-83DTHQYCKX'
};

const FAMILY_ROLES = ['Father', 'Mother', 'Child', 'Brother', 'Sister', 'Other'];

const ROLE_STYLES = {
  Father: { bg: '#dbeafe', ink: '#1d4ed8', emoji: '👨' },
  Mother: { bg: '#fce7f3', ink: '#be185d', emoji: '👩' },
  Child: { bg: '#fef3c7', ink: '#b45309', emoji: '🧒' },
  Brother: { bg: '#dcfce7', ink: '#15803d', emoji: '🧑' },
  Sister: { bg: '#f3e8ff', ink: '#7e22ce', emoji: '👧' },
  Other: { bg: '#e2e8f0', ink: '#334155', emoji: '🙂' }
};

const EXPENSE_COLORS = {
  Groceries: '#34d399',
  Utilities: '#60a5fa',
  Maintenance: '#fbbf24',
  'Kids & School': '#f472b6',
  Health: '#a78bfa',
  Entertainment: '#fb7185',
  Other: '#94a3b8'
};

const ACHIEVEMENT_DEFS = [
  { id: 'first-chore', icon: '🌱', title: 'First Step Helper', desc: 'Complete at least 1 family chore', check: (m, chores) => chores.some((c) => c.status === 'completed') },
  { id: 'five-chores', icon: '⚡', title: 'Chore Streaker', desc: '5+ chores completed by the family', check: (m, chores) => chores.filter((c) => c.status === 'completed').length >= 5 },
  { id: 'points-50', icon: '🌟', title: '50 Points Star', desc: 'A member reaches 50 reward points', check: (members) => members.some((m) => (m.points || 0) >= 50) },
  { id: 'points-100', icon: '👑', title: 'HomeBuddy Champion', desc: 'A member reaches 100 reward points', check: (members) => members.some((m) => (m.points || 0) >= 100) }
];

// ----------------------------------------------------------------------------
// 2. APPLICATION STATE
// ----------------------------------------------------------------------------
const state = {
  isDemoMode: false,
  firebaseReady: false,
  auth: null,
  db: null,
  unsubscribers: [],

  currentUser: null,     // { uid, email, displayName }
  userProfile: null,     // { uid, name, email, familyId, memberId, role, permissionRole }
  family: null,          // { id, name, inviteCode, createdBy }

  members: [],
  chores: [],
  rewards: [],
  redemptions: [],
  rooms: [],
  appliances: [],
  expenses: [],
  events: [],
  messages: [],
  activities: [],

  activeView: 'dashboard',
  choreFilter: 'all',
  messageFilter: 'all',
  expenseMonth: getCurrentMonthISO(),
  calendarCursor: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  pendingConfirmCallback: null
};

// ----------------------------------------------------------------------------
// 3. DOM HELPERS & UTILITIES
// ----------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

function isFirebaseConfigured() {
  return (
    FIREBASE_CONFIG.apiKey &&
    !FIREBASE_CONFIG.apiKey.startsWith('YOUR_') &&
    FIREBASE_CONFIG.projectId &&
    !FIREBASE_CONFIG.projectId.startsWith('YOUR_')
  );
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getTodayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getCurrentMonthISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function daysBetween(isoA, isoB) {
  if (!isoA || !isoB) return 9999;
  const a = new Date(`${isoA}T00:00:00`);
  const b = new Date(`${isoB}T00:00:00`);
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatMoney(amount) {
  return `$${Number(amount || 0).toFixed(2)}`;
}

function getInitials(name) {
  const parts = String(name || 'HB').trim().split(/\s+/);
  return (parts[0]?.[0] || 'H') + (parts[1]?.[0] || '');
}

function generateId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'HB';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function setLoader(visible, text = 'Loading HomeBuddy...') {
  const loader = $('global-loader');
  $('loader-message').textContent = text;
  loader.classList.toggle('hidden', !visible);
}

function showAppError(message) {
  $('app-error-text').textContent = message;
  $('app-error-banner').classList.remove('hidden');
}

function clearAppError() {
  $('app-error-banner').classList.add('hidden');
}

function showAuthAlert(type, message) {
  const errEl = $('auth-error');
  const infoEl = $('auth-info');
  errEl.classList.add('hidden');
  infoEl.classList.add('hidden');
  if (!message) return;
  const target = type === 'error' ? errEl : infoEl;
  target.textContent = message;
  target.classList.remove('hidden');
}

function clearFieldErrors(form) {
  form.querySelectorAll('.field-error').forEach((el) => { el.textContent = ''; });
  form.querySelectorAll('.invalid').forEach((el) => { el.classList.remove('invalid'); });
}

function setFieldError(inputId, message) {
  const input = $(inputId);
  const errEl = document.querySelector(`[data-error-for="${inputId}"]`);
  if (input) input.classList.add('invalid');
  if (errEl) errEl.textContent = message;
}

function validateRequiredFields(form, rules) {
  clearFieldErrors(form);
  let valid = true;
  for (const rule of rules) {
    const el = $(rule.id);
    const val = (el?.value ?? '').trim();
    if (rule.required && !val) {
      setFieldError(rule.id, rule.message || 'This field is required.');
      valid = false;
      continue;
    }
    if (rule.minLength && val.length < rule.minLength) {
      setFieldError(rule.id, rule.minLengthMsg || `Must be at least ${rule.minLength} characters.`);
      valid = false;
      continue;
    }
    if (rule.min !== undefined && Number(val) < rule.min) {
      setFieldError(rule.id, rule.minMsg || `Value must be at least ${rule.min}.`);
      valid = false;
      continue;
    }
    if (rule.email && val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      setFieldError(rule.id, 'Please enter a valid email address.');
      valid = false;
      continue;
    }
    if (rule.custom && !rule.custom(val)) {
      setFieldError(rule.id, rule.customMsg || 'Invalid value.');
      valid = false;
    }
  }
  return valid;
}

function openConfirmModal({ title, message, okLabel = 'Delete', onConfirm }) {
  $('confirm-modal-title').textContent = title;
  $('confirm-modal-message').textContent = message;
  $('confirm-ok-btn').textContent = okLabel;
  state.pendingConfirmCallback = onConfirm;
  $('confirm-modal').classList.remove('hidden');
}

function closeConfirmModal() {
  state.pendingConfirmCallback = null;
  $('confirm-modal').classList.add('hidden');
}

function getCurrentMember() {
  if (!state.userProfile) return null;
  return (
    state.members.find((m) => m.id === state.userProfile.memberId) ||
    state.members.find((m) => m.uid && m.uid === state.currentUser?.uid) ||
    null
  );
}

function isAdmin() {
  const member = getCurrentMember();
  return (member?.permissionRole || state.userProfile?.permissionRole) === 'admin';
}

function getMemberById(memberId) {
  return state.members.find((m) => m.id === memberId) || null;
}

// ----------------------------------------------------------------------------
// 4. BUSINESS LOGIC HELPERS (UNIQUE ROLES, STATS, REMINDERS)
// ----------------------------------------------------------------------------
function getAvailableRoles(excludeMemberId = null) {
  const usedRoles = new Set(
    state.members
      .filter((m) => m.id !== excludeMemberId)
      .map((m) => m.role)
  );
  return FAMILY_ROLES.filter((role) => !usedRoles.has(role));
}

function populateRoleSelect(selectEl, currentRole = '', excludeMemberId = null) {
  const available = getAvailableRoles(excludeMemberId);
  selectEl.innerHTML = '';

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = available.length > 0 ? 'Select a unique role...' : 'All roles assigned';
  selectEl.appendChild(placeholder);

  available.forEach((role) => {
    const opt = document.createElement('option');
    opt.value = role;
    opt.textContent = `${ROLE_STYLES[role]?.emoji || ''} ${role}`;
    if (role === currentRole) opt.selected = true;
    selectEl.appendChild(opt);
  });

  return available;
}

function populateMemberSelect(selectEl, placeholderText = 'Select family member...') {
  const previous = selectEl.value;
  selectEl.innerHTML = `<option value="">${escapeHtml(placeholderText)}</option>`;
  state.members.forEach((member) => {
    const opt = document.createElement('option');
    opt.value = member.id;
    opt.textContent = `${member.name} (${member.role})`;
    if (member.id === previous) opt.selected = true;
    selectEl.appendChild(opt);
  });
}

function populateRoomSelect(selectEl) {
  const previous = selectEl.value;
  selectEl.innerHTML = '<option value="">General Home</option>';
  state.rooms.forEach((room) => {
    const opt = document.createElement('option');
    opt.value = room.name;
    opt.textContent = room.name;
    if (room.name === previous) opt.selected = true;
    selectEl.appendChild(opt);
  });
}

function getApplianceStatus(appliance) {
  const today = getTodayISO();
  const warrantyDays = daysBetween(today, appliance.warrantyExpiry);
  const maintDays = daysBetween(today, appliance.nextMaintenance);

  let warrantyBadge = { text: 'Under Warranty', cls: 'pastel-green' };
  if (warrantyDays < 0) warrantyBadge = { text: 'Warranty Expired', cls: 'pastel-danger' };
  else if (warrantyDays <= 30) warrantyBadge = { text: `Warranty (${warrantyDays}d left)`, cls: 'pastel-yellow' };

  let maintBadge = { text: 'Maint. Up to Date', cls: 'pastel-blue', needsAttention: false };
  if (maintDays < 0) maintBadge = { text: `Overdue ${Math.abs(maintDays)}d`, cls: 'pastel-danger', needsAttention: true };
  else if (maintDays === 0) maintBadge = { text: 'Service Due Today', cls: 'pastel-yellow', needsAttention: true };
  else if (maintDays <= 14) maintBadge = { text: `Service in ${maintDays}d`, cls: 'pastel-yellow', needsAttention: true };

  return { warrantyBadge, maintBadge };
}

function getAllUpcomingEvents() {
  const today = getTodayISO();
  const currentYear = new Date().getFullYear();
  const list = [...state.events];

  // Auto-generate upcoming birthday events from family member birthdays
  state.members.forEach((member) => {
    if (!member.birthday) return;
    const [, mm, dd] = member.birthday.split('-');
    if (!mm || !dd) return;
    let nextBday = `${currentYear}-${mm}-${dd}`;
    if (nextBday < today) nextBday = `${currentYear + 1}-${mm}-${dd}`;
    list.push({
      id: `bday_${member.id}`,
      title: `${member.name}'s Birthday`,
      type: 'Birthday',
      date: nextBday,
      time: '',
      reminderDays: 7,
      notes: `${member.role}'s birthday celebration`,
      isAutoBirthday: true
    });
  });

  return list.sort((a, b) => a.date.localeCompare(b.date));
}

function formatFriendlyFirebaseError(err) {
  const code = err?.code || '';
  if (code.includes('email-already-in-use')) return 'An account with this email already exists.';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return 'Incorrect email or password. Please check and try again.';
  }
  if (code.includes('weak-password')) return 'Password must be at least 6 characters long.';
  if (code.includes('network-request-failed')) return 'Network error. Please check your internet connection.';
  if (code.includes('permission-denied')) return 'You do not have permission for this action.';
  return err?.message || 'Something went wrong. Please try again.';
}

// ----------------------------------------------------------------------------
// 5. DATA ACCESS LAYER (FIRESTORE + IN-MEMORY DEMO SANDBOX)
// ----------------------------------------------------------------------------
function familyCol(name) {
  return collection(state.db, 'families', state.family.id, name);
}

function familyDoc(colName, docId) {
  return doc(state.db, 'families', state.family.id, colName, docId);
}

async function logActivity(text, category = 'General') {
  const item = {
    id: generateId('act'),
    text,
    category,
    actorName: getCurrentMember()?.name || state.userProfile?.name || 'Family Member',
    createdAtISO: new Date().toISOString()
  };

  if (state.isDemoMode) {
    state.activities.unshift(item);
    state.activities = state.activities.slice(0, 20);
    return;
  }

  try {
    await addDoc(familyCol('activity'), {
      ...item,
      createdAt: serverTimestamp()
    });
  } catch (err) {
    console.warn('Activity log skipped:', err);
  }
}

async function createRecord(colName, data) {
  if (state.isDemoMode) {
    const newItem = { id: generateId(colName.slice(0, 3)), ...data, createdAtISO: new Date().toISOString() };
    state[colName].unshift(newItem);
    renderAll();
    return newItem.id;
  }
  const ref = await addDoc(familyCol(colName), {
    ...data,
    createdAt: serverTimestamp()
  });
  return ref.id;
}

async function updateRecord(colName, id, updates) {
  if (state.isDemoMode) {
    const idx = state[colName].findIndex((item) => item.id === id);
    if (idx !== -1) state[colName][idx] = { ...state[colName][idx], ...updates };
    renderAll();
    return;
  }
  await updateDoc(familyDoc(colName, id), updates);
}

async function deleteRecord(colName, id) {
  if (state.isDemoMode) {
    state[colName] = state[colName].filter((item) => item.id !== id);
    renderAll();
    return;
  }
  await deleteDoc(familyDoc(colName, id));
}

// ----------------------------------------------------------------------------
// 6. AUTHENTICATION & FAMILY ONBOARDING
// ----------------------------------------------------------------------------
async function initFirebase() {
  if (!isFirebaseConfigured()) {
    $('firebase-config-banner').classList.remove('hidden');
    setLoader(false);
    showScreen('auth');
    return;
  }

  try {
    const app = initializeApp(FIREBASE_CONFIG);
    state.auth = getAuth(app);
    state.db = getFirestore(app);
    state.firebaseReady = true;
    $('firebase-config-banner').classList.add('hidden');

    onAuthStateChanged(state.auth, async (user) => {
      detachListeners();
      if (!user) {
        resetFamilyData();
        state.currentUser = null;
        state.userProfile = null;
        setLoader(false);
        showScreen('auth');
        return;
      }

      state.currentUser = {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName || user.email?.split('@')[0] || 'Family Member'
      };

      setLoader(true, 'Loading your family space...');
      try {
        await loadUserAndFamily(user.uid);
      } catch (err) {
        console.error(err);
        showAuthAlert('error', formatFriendlyFirebaseError(err));
        showScreen('auth');
      } finally {
        setLoader(false);
      }
    });
  } catch (err) {
    console.error('Firebase init failed:', err);
    $('firebase-config-banner').classList.remove('hidden');
    setLoader(false);
    showScreen('auth');
  }
}

async function loadUserAndFamily(uid) {
  const userSnap = await getDoc(doc(state.db, 'users', uid));
  if (!userSnap.exists() || !userSnap.data().familyId) {
    state.userProfile = userSnap.exists() ? userSnap.data() : {
      uid,
      name: state.currentUser.displayName,
      email: state.currentUser.email,
      familyId: null
    };
    $('onboarding-user-name').textContent = state.userProfile.name || state.currentUser.displayName;
    showScreen('onboarding');
    return;
  }

  state.userProfile = { uid, ...userSnap.data() };
  const famSnap = await getDoc(doc(state.db, 'families', state.userProfile.familyId));
  if (!famSnap.exists()) {
    showScreen('onboarding');
    return;
  }

  state.family = { id: famSnap.id, ...famSnap.data() };
  subscribeToFamilyData(state.family.id);
  showScreen('app');
}

function subscribeToFamilyData(familyId) {
  detachListeners();

  const listenCol = (colName, stateKey, sortField = null) => {
    const colRef = collection(state.db, 'families', familyId, colName);
    const q = sortField ? query(colRef, orderBy(sortField, 'desc')) : colRef;
    const unsub = onSnapshot(
      q,
      (snap) => {
        state[stateKey] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        renderAll();
      },
      (err) => {
        console.error(`Listener error on ${colName}:`, err);
        showAppError(`Real-time sync error (${colName}): ${formatFriendlyFirebaseError(err)}`);
      }
    );
    state.unsubscribers.push(unsub);
  };

  const famUnsub = onSnapshot(doc(state.db, 'families', familyId), (snap) => {
    if (snap.exists()) {
      state.family = { id: snap.id, ...snap.data() };
      renderShellHeader();
    }
  });
  state.unsubscribers.push(famUnsub);

  listenCol('members', 'members');
  listenCol('chores', 'chores');
  listenCol('rewards', 'rewards');
  listenCol('redemptions', 'redemptions', 'createdAtISO');
  listenCol('rooms', 'rooms');
  listenCol('appliances', 'appliances');
  listenCol('expenses', 'expenses', 'date');
  listenCol('events', 'events');
  listenCol('messages', 'messages', 'createdAtISO');
  listenCol('activity', 'activities', 'createdAtISO');
}

function detachListeners() {
  state.unsubscribers.forEach((unsub) => unsub());
  state.unsubscribers = [];
}

function resetFamilyData() {
  state.family = null;
  state.members = [];
  state.chores = [];
  state.rewards = [];
  state.redemptions = [];
  state.rooms = [];
  state.appliances = [];
  state.expenses = [];
  state.events = [];
  state.messages = [];
  state.activities = [];
}

// ----------------------------------------------------------------------------
// 7. DEMO PREVIEW SANDBOX (IN-MEMORY ONLY — NEVER LOCALSTORAGE)
// ----------------------------------------------------------------------------
function launchDemoSandbox() {
  state.isDemoMode = true;
  const today = getTodayISO();
  const inTwoDays = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const inFiveDays = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10);
  const currentMonth = getCurrentMonthISO();

  state.currentUser = { uid: 'demo_father', email: 'rajesh@homebuddy.demo', displayName: 'Rajesh Sharma' };
  state.userProfile = {
    uid: 'demo_father',
    name: 'Rajesh Sharma',
    email: 'rajesh@homebuddy.demo',
    familyId: 'demo_family',
    memberId: 'mem_father',
    role: 'Father',
    permissionRole: 'admin'
  };
  state.family = { id: 'demo_family', name: 'The Sharma Home', inviteCode: 'HB842M', createdBy: 'demo_father' };

  state.members = [
    { id: 'mem_father', name: 'Rajesh Sharma', role: 'Father', permissionRole: 'admin', email: 'rajesh@homebuddy.demo', birthday: '1982-04-12', points: 65, uid: 'demo_father' },
    { id: 'mem_mother', name: 'Priya Sharma', role: 'Mother', permissionRole: 'admin', email: 'priya@homebuddy.demo', birthday: inFiveDays, points: 85, uid: 'demo_mother' },
    { id: 'mem_brother', name: 'Aarav Sharma', role: 'Brother', permissionRole: 'member', email: '', birthday: '2011-09-20', points: 45, uid: null },
    { id: 'mem_sister', name: 'Ananya Sharma', role: 'Sister', permissionRole: 'member', email: '', birthday: '2014-01-15', points: 55, uid: null }
  ];

  state.chores = [
    { id: 'ch_1', title: 'Water balcony plants', assignedToId: 'mem_sister', assignedToName: 'Ananya Sharma', assignedToRole: 'Sister', dueDate: today, priority: 'Medium', room: 'Balcony Garden', points: 15, notes: 'Check soil moisture first', status: 'pending', pointsAwarded: false },
    { id: 'ch_2', title: 'Sort recycling & trash', assignedToId: 'mem_brother', assignedToName: 'Aarav Sharma', assignedToRole: 'Brother', dueDate: inTwoDays, priority: 'High', room: 'Kitchen', points: 20, notes: 'Before 8 PM pickup', status: 'pending', pointsAwarded: false },
    { id: 'ch_3', title: 'Load evening dishwasher', assignedToId: 'mem_father', assignedToName: 'Rajesh Sharma', assignedToRole: 'Father', dueDate: today, priority: 'Low', room: 'Kitchen', points: 15, notes: '', status: 'completed', pointsAwarded: true },
    { id: 'ch_4', title: 'Organize family bookshelf', assignedToId: 'mem_mother', assignedToName: 'Priya Sharma', assignedToRole: 'Mother', dueDate: today, priority: 'Medium', room: 'Living Room', points: 25, notes: '', status: 'completed', pointsAwarded: true }
  ];

  state.rewards = [
    { id: 'rw_1', title: 'Choose Friday Movie Night', cost: 40, icon: '🎬', desc: 'Pick any family movie + popcorn!' },
    { id: 'rw_2', title: 'Sunday Ice Cream Treat', cost: 60, icon: '🍦', desc: 'Favorite scoop after dinner' },
    { id: 'rw_3', title: 'Extra 45m Weekend Gaming', cost: 50, icon: '🎮', desc: 'After finishing homework' }
  ];

  state.redemptions = [
    { id: 'rd_1', rewardTitle: 'Choose Friday Movie Night', memberName: 'Ananya Sharma', cost: 40, createdAtISO: new Date(Date.now() - 86400000).toISOString() }
  ];

  state.rooms = [
    { id: 'rm_1', name: 'Living Room', type: '🛋️ Living Room', assignedToId: 'mem_mother', frequency: 'Daily', status: 'Clean & Ready', lastCleaned: today, notes: 'Vacuum sofa cushions weekly' },
    { id: 'rm_2', name: 'Kitchen', type: '🍳 Kitchen', assignedToId: 'mem_father', frequency: 'Daily', status: 'Needs Cleaning', lastCleaned: today, notes: 'Wipe stove and sanitize sink' },
    { id: 'rm_3', name: 'Balcony Garden', type: '🌿 Garden / Balcony', assignedToId: 'mem_sister', frequency: 'Weekly', status: 'Clean & Ready', lastCleaned: today, notes: 'Trim dry leaves' }
  ];

  state.appliances = [
    { id: 'ap_1', name: 'LG Front-Load Washer', brand: 'LG TurboWash 8kg', room: 'Utility Room', purchaseDate: '2024-03-10', warrantyExpiry: '2027-03-10', nextMaintenance: inFiveDays, notes: 'Run tub-clean cycle & clean drain filter' },
    { id: 'ap_2', name: 'Samsung Smart Fridge', brand: 'Samsung TwinCool', room: 'Kitchen', purchaseDate: '2023-06-15', warrantyExpiry: nextMonth, nextMaintenance: nextMonth, notes: 'Vacuum rear condenser coils' }
  ];

  state.expenses = [
    { id: 'ex_1', title: 'Weekly Fresh Groceries', amount: 112.5, category: 'Groceries', date: `${currentMonth}-04`, paidById: 'mem_mother' },
    { id: 'ex_2', title: 'Electricity & Water Bill', amount: 88.0, category: 'Utilities', date: `${currentMonth}-08`, paidById: 'mem_father' },
    { id: 'ex_3', title: 'School Art Supplies', amount: 34.0, category: 'Kids & School', date: `${currentMonth}-10`, paidById: 'mem_mother' },
    { id: 'ex_4', title: 'Plumbing Tap Washer Fix', amount: 45.0, category: 'Maintenance', date: `${currentMonth}-12`, paidById: 'mem_father' }
  ];

  state.events = [
    { id: 'ev_1', title: 'Family Picnic at Lake Park', type: 'Family Event', date: inTwoDays, time: '10:30', reminderDays: 3, notes: 'Pack sandwiches and frisbee' },
    { id: 'ev_2', title: 'Dental Checkup — Aarav', type: 'Appointment', date: inFiveDays, time: '16:00', reminderDays: 1, notes: 'SmileCare Clinic' }
  ];

  state.messages = [
    { id: 'mg_1', senderId: 'mem_mother', senderName: 'Priya Sharma', senderRole: 'Mother', type: 'Announcement', text: 'Family movie night is moved to Saturday at 7:30 PM!', fulfilled: false, createdAtISO: new Date(Date.now() - 7200000).toISOString() },
    { id: 'mg_2', senderId: 'mem_brother', senderName: 'Aarav Sharma', senderRole: 'Brother', type: 'Household Need', text: 'We are out of oat milk and dishwashing liquid.', fulfilled: false, createdAtISO: new Date(Date.now() - 3600000).toISOString() },
    { id: 'mg_3', senderId: 'mem_father', senderName: 'Rajesh Sharma', senderRole: 'Father', type: 'Chat', text: 'Great job finishing the living room cleanup everyone!', fulfilled: false, createdAtISO: new Date(Date.now() - 1200000).toISOString() }
  ];

  state.activities = [
    { id: 'act_1', text: 'Priya Sharma completed "Organize family bookshelf" (+25 pts)', category: 'Chores', createdAtISO: new Date(Date.now() - 5400000).toISOString() },
    { id: 'act_2', text: 'Ananya Sharma redeemed "Choose Friday Movie Night"', category: 'Rewards', createdAtISO: new Date(Date.now() - 86400000).toISOString() }
  ];

  $('demo-mode-pill').classList.remove('hidden');
  showScreen('app');
  renderAll();
}

// ----------------------------------------------------------------------------
// 8. SCREEN & VIEW NAVIGATION
// ----------------------------------------------------------------------------
function showScreen(screen) {
  $('auth-view').classList.toggle('hidden', screen !== 'auth');
  $('onboarding-view').classList.toggle('hidden', screen !== 'onboarding');
  $('app-shell').classList.toggle('hidden', screen !== 'app');
}

function switchModuleView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.module-view').forEach((el) => {
    el.classList.toggle('hidden', el.id !== `view-${viewName}`);
    el.classList.toggle('active', el.id === `view-${viewName}`);
  });
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  const titles = {
    dashboard: 'Dashboard',
    family: 'Family Management',
    chores: 'My Chores',
    rewards: 'Rewards & Leaderboard',
    rooms: 'Rooms & Cleaning',
    appliances: 'Household Appliances',
    expenses: 'Expenses & Budget',
    calendar: 'Family Calendar',
    messages: 'Family Messages'
  };
  $('topbar-view-title').textContent = titles[viewName] || 'HomeBuddy';
  closeMobileSidebar();
}

function closeMobileSidebar() {
  $('sidebar').classList.remove('open');
  $('sidebar-backdrop').classList.add('hidden');
}

// ----------------------------------------------------------------------------
// 9. RENDERING ALL 9 MODULES
// ----------------------------------------------------------------------------
function renderAll() {
  if (!state.family) return;
  renderShellHeader();
  renderDropdownDependencies();
  renderDashboard();
  renderFamilyModule();
  renderChoresModule();
  renderRewardsModule();
  renderRoomsModule();
  renderAppliancesModule();
  renderExpensesModule();
  renderCalendarModule();
  renderMessagesModule();
}

function renderShellHeader() {
  const member = getCurrentMember();
  const displayName = member?.name || state.userProfile?.name || 'Family Member';
  const roleLabel = member ? `${member.role} • ${member.permissionRole === 'admin' ? 'Admin' : 'Member'}` : (state.userProfile?.role || 'Member');

  $('topbar-family-name').textContent = state.family?.name || 'My Family Home';
  $('sidebar-invite-code').textContent = state.family?.inviteCode || '------';
  $('topbar-user-name').textContent = displayName;
  $('topbar-user-role').textContent = roleLabel;
  $('topbar-user-avatar').textContent = getInitials(displayName).toUpperCase();
}

function renderDropdownDependencies() {
  // Unique role dropdown (respecting member edit mode!)
  const editingMemberId = $('member-edit-id').value || null;
  const editingMember = editingMemberId ? getMemberById(editingMemberId) : null;
  const available = populateRoleSelect($('member-role'), editingMember?.role || '', editingMemberId);

  const noteEl = $('role-availability-note');
  if (available.length === 0) {
    noteEl.textContent = 'All 6 unique family roles are assigned. Delete or edit a member to free a role.';
    $('member-submit-btn').disabled = !editingMemberId;
  } else {
    noteEl.textContent = `${available.length} role(s) available: ${available.join(', ')}`;
    $('member-submit-btn').disabled = false;
  }

  populateMemberSelect($('chore-assignee'), 'Assign to family member...');
  populateMemberSelect($('room-assignee'), 'Select cleaning lead...');
  populateMemberSelect($('expense-paid-by'), 'Paid by...');
  populateRoomSelect($('chore-room'));
}

// --- 1. Dashboard ---
function renderDashboard() {
  const member = getCurrentMember();
  const name = member?.name || state.userProfile?.name || 'Friend';
  $('dashboard-welcome-heading').textContent = `Welcome home, ${name}!`;
  $('dashboard-welcome-sub').textContent = `${state.family.name} — Here is your live household overview.`;

  const pendingChores = state.chores.filter((c) => c.status !== 'completed');
  const completedChores = state.chores.filter((c) => c.status === 'completed');
  const today = getTodayISO();
  const upcomingEvents = getAllUpcomingEvents().filter((e) => e.date >= today);

  $('stat-members').textContent = String(state.members.length);
  $('stat-pending-chores').textContent = String(pendingChores.length);
  $('stat-completed-chores').textContent = String(completedChores.length);
  $('stat-upcoming-events').textContent = String(upcomingEvents.length);

  // Sidebar badges
  const choresBadge = $('nav-chores-badge');
  choresBadge.textContent = String(pendingChores.length);
  choresBadge.classList.toggle('hidden', pendingChores.length === 0);

  const totalChores = state.chores.length;
  const rate = totalChores ? Math.round((completedChores.length / totalChores) * 100) : 0;
  $('dashboard-chore-rate').textContent = `${rate}% (${completedChores.length}/${totalChores})`;
  $('dashboard-chore-progress').style.width = `${rate}%`;

  const actList = $('dashboard-activity-list');
  if (state.activities.length === 0) {
    actList.innerHTML = '<div class="empty-state"><div class="empty-emoji">✨</div><p>No recent activity yet. Add a chore or event to get started!</p></div>';
  } else {
    actList.innerHTML = state.activities.slice(0, 6).map((act) => {
      const time = act.createdAtISO ? new Date(act.createdAtISO).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      return `
        <div class="activity-item">
          <span>${escapeHtml(act.text)}</span>
          <span class="activity-time">${escapeHtml(time)}</span>
        </div>`;
    }).join('');
  }

  // Household Snapshot
  const monthExpenses = state.expenses
    .filter((e) => (e.date || '').startsWith(getCurrentMonthISO()))
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const topLeader = [...state.members].sort((a, b) => (b.points || 0) - (a.points || 0))[0];
  const dueAppliances = state.appliances.filter((a) => getApplianceStatus(a).maintBadge.needsAttention);
  const nextEvent = upcomingEvents[0];

  $('dashboard-snapshot').innerHTML = `
    <div class="snapshot-item">
      <span>🏆 Points Leader</span>
      <strong>${topLeader ? `${escapeHtml(topLeader.name)} (${topLeader.points || 0} pts)` : 'No members yet'}</strong>
    </div>
    <div class="snapshot-item">
      <span>💰 This Month Spending</span>
      <strong>${formatMoney(monthExpenses)}</strong>
    </div>
    <div class="snapshot-item">
      <span>🧺 Appliance Reminders</span>
      <strong>${dueAppliances.length} needing attention</strong>
    </div>
    <div class="snapshot-item">
      <span>📅 Next Event</span>
      <strong>${nextEvent ? `${escapeHtml(nextEvent.title)} (${formatDate(nextEvent.date)})` : 'Nothing scheduled'}</strong>
    </div>
  `;
}

// --- 2. Family Management ---
function renderFamilyModule() {
  $('family-count-pill').textContent = `${state.members.length} / ${FAMILY_ROLES.length} Roles`;
  const container = $('family-members-list');
  const canManage = isAdmin();

  if (state.members.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-emoji">👨‍👩‍👧‍👦</div><p>No family members added yet.</p></div>';
    return;
  }

  container.innerHTML = state.members.map((member) => {
    const style = ROLE_STYLES[member.role] || ROLE_STYLES.Other;
    const isSelf = member.id === getCurrentMember()?.id;
    return `
      <div class="item-card">
        <div class="member-avatar-circle" style="background:${style.bg}; color:${style.ink}">
          ${style.emoji}
        </div>
        <div class="item-main">
          <div class="item-title-row">
            <span class="item-title">${escapeHtml(member.name)}</span>
            <span class="pill" style="background:${style.bg}; color:${style.ink}">${escapeHtml(member.role)}</span>
            <span class="pill ${member.permissionRole === 'admin' ? 'pastel-lavender' : 'pastel-blue'}">
              ${member.permissionRole === 'admin' ? 'Admin' : 'Member'}
            </span>
            ${isSelf ? '<span class="pill pastel-green">You</span>' : ''}
          </div>
          <div class="item-meta">
            <span>⭐ ${member.points || 0} pts</span>
            ${member.birthday ? `<span>🎂 ${formatDate(member.birthday)}</span>` : ''}
            ${member.email ? `<span>✉️ ${escapeHtml(member.email)}</span>` : ''}
          </div>
        </div>
        ${canManage ? `
          <div class="item-actions">
            <button type="button" class="btn btn-soft btn-sm" data-action="edit-member" data-id="${escapeHtml(member.id)}">Edit</button>
            ${!isSelf ? `<button type="button" class="btn btn-ghost btn-sm" data-action="delete-member" data-id="${escapeHtml(member.id)}">Delete</button>` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

// --- 3. My Chores ---
function renderChoresModule() {
  const currentMember = getCurrentMember();
  let filtered = [...state.chores];

  if (state.choreFilter === 'mine' && currentMember) {
    filtered = filtered.filter((c) => c.assignedToId === currentMember.id);
  } else if (state.choreFilter === 'pending') {
    filtered = filtered.filter((c) => c.status !== 'completed');
  } else if (state.choreFilter === 'completed') {
    filtered = filtered.filter((c) => c.status === 'completed');
  }

  const pending = filtered.filter((c) => c.status !== 'completed').sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  const completed = filtered.filter((c) => c.status === 'completed');

  const renderChoreCard = (chore) => {
    const assignee = getMemberById(chore.assignedToId);
    const assigneeName = assignee ? assignee.name : (chore.assignedToName || 'Unassigned');
    const assigneeRole = assignee ? assignee.role : (chore.assignedToRole || '');
    const isDone = chore.status === 'completed';
    const priorityCls = chore.priority === 'High' ? 'pastel-pink' : chore.priority === 'Low' ? 'pastel-blue' : 'pastel-yellow';

    return `
      <div class="item-card chore-card ${isDone ? 'completed' : ''}">
        <button type="button" class="chore-checkbox ${isDone ? 'checked' : ''}" data-action="toggle-chore" data-id="${escapeHtml(chore.id)}" aria-label="Toggle chore completion">
          ${isDone ? '✓' : ''}
        </button>
        <div class="item-main">
          <div class="item-title-row">
            <span class="item-title">${escapeHtml(chore.title)}</span>
            <span class="pill ${priorityCls}">${escapeHtml(chore.priority || 'Medium')}</span>
            <span class="pill pastel-lavender">+${Number(chore.points || 10)} pts</span>
          </div>
          <div class="item-meta">
            <span>👤 Responsible: <strong>${escapeHtml(assigneeName)}</strong>${assigneeRole ? ` (${escapeHtml(assigneeRole)})` : ''}</span>
            <span>📅 Due: ${formatDate(chore.dueDate)}</span>
            ${chore.room ? `<span>🛋️ ${escapeHtml(chore.room)}</span>` : ''}
          </div>
          ${chore.notes ? `<p class="muted-sm" style="margin-top:4px">${escapeHtml(chore.notes)}</p>` : ''}
        </div>
        <div class="item-actions">
          <button type="button" class="btn btn-soft btn-sm" data-action="edit-chore" data-id="${escapeHtml(chore.id)}">Edit</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="delete-chore" data-id="${escapeHtml(chore.id)}">Delete</button>
        </div>
      </div>
    `;
  };

  const container = $('chores-list');
  if (filtered.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-emoji">✅</div><p>No chores match this filter. Add a chore using the form!</p></div>';
    return;
  }

  let html = '';
  if (pending.length > 0) {
    html += `<div><div class="chore-group-heading">Pending Tasks (${pending.length})</div><div class="cards-list">${pending.map(renderChoreCard).join('')}</div></div>`;
  }
  if (completed.length > 0) {
    html += `<div><div class="chore-group-heading">Completed Tasks (${completed.length})</div><div class="cards-list">${completed.map(renderChoreCard).join('')}</div></div>`;
  }
  container.innerHTML = html;
}

// --- 4. Rewards ---
function renderRewardsModule() {
  const sorted = [...state.members].sort((a, b) => (b.points || 0) - (a.points || 0));
  const currentMember = getCurrentMember();
  $('my-points-pill').textContent = `Your Points: ${currentMember?.points || 0}`;

  const medals = ['🥇', '🥈', '🥉'];
  const lbEl = $('rewards-leaderboard');
  if (sorted.length === 0) {
    lbEl.innerHTML = '<div class="empty-state"><p>Add family members to start tracking points.</p></div>';
  } else {
    lbEl.innerHTML = sorted.map((m, idx) => {
      const doneCount = state.chores.filter((c) => c.assignedToId === m.id && c.status === 'completed').length;
      return `
        <div class="leader-row ${idx === 0 ? 'rank-1' : ''}">
          <span class="leader-rank">${medals[idx] || `#${idx + 1}`}</span>
          <div>
            <strong>${escapeHtml(m.name)}</strong>
            <div class="muted-sm">${escapeHtml(m.role)} • ${doneCount} chores done</div>
          </div>
          <span class="leader-points">${m.points || 0} pts</span>
        </div>
      `;
    }).join('');
  }

  // Achievements
  $('achievements-grid').innerHTML = ACHIEVEMENT_DEFS.map((ach) => {
    const unlocked = ach.check(state.members, state.chores);
    return `
      <div class="achievement-card ${unlocked ? 'unlocked' : ''}">
        <div class="achievement-icon">${ach.icon}</div>
        <h4>${escapeHtml(ach.title)}</h4>
        <p>${escapeHtml(ach.desc)}</p>
        <span class="pill ${unlocked ? 'pastel-green' : 'pastel-blue'}" style="margin-top:6px">
          ${unlocked ? 'Unlocked!' : 'Locked'}
        </span>
      </div>
    `;
  }).join('');

  // Rewards catalog
  const catalogEl = $('rewards-catalog');
  if (state.rewards.length === 0) {
    catalogEl.innerHTML = '<div class="empty-state"><div class="empty-emoji">🎁</div><p>No rewards created yet. Create a family reward on the left!</p></div>';
  } else {
    catalogEl.innerHTML = state.rewards.map((rw) => {
      const canRedeem = currentMember && (currentMember.points || 0) >= Number(rw.cost || 0);
      return `
        <div class="item-card">
          <div class="item-main">
            <div class="item-title-row">
              <span class="item-title">${escapeHtml(rw.icon || '🎁')} ${escapeHtml(rw.title)}</span>
              <span class="pill pastel-yellow">${rw.cost} pts</span>
            </div>
            ${rw.desc ? `<p class="muted-sm">${escapeHtml(rw.desc)}</p>` : ''}
          </div>
          <div class="item-actions">
            <button type="button" class="btn btn-primary btn-sm" data-action="redeem-reward" data-id="${escapeHtml(rw.id)}" ${canRedeem ? '' : 'disabled'}>
              Redeem
            </button>
            ${isAdmin() ? `<button type="button" class="btn btn-ghost btn-sm" data-action="delete-reward" data-id="${escapeHtml(rw.id)}">Delete</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  // Redemptions
  const redEl = $('redemptions-list');
  if (state.redemptions.length === 0) {
    redEl.innerHTML = '<p class="muted-sm">No rewards redeemed yet.</p>';
  } else {
    redEl.innerHTML = state.redemptions.slice(0, 6).map((rd) => `
      <div class="activity-item">
        <span>🎉 <strong>${escapeHtml(rd.memberName)}</strong> redeemed <em>${escapeHtml(rd.rewardTitle)}</em></span>
        <span class="pill pastel-lavender">-${rd.cost} pts</span>
      </div>
    `).join('');
  }
}

// --- 5. Rooms ---
function renderRoomsModule() {
  $('rooms-count-pill').textContent = `${state.rooms.length} Rooms`;
  const container = $('rooms-list');
  if (state.rooms.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-emoji">🛋️</div><p>No rooms added yet.</p></div>';
    return;
  }

  container.innerHTML = state.rooms.map((room) => {
    const lead = getMemberById(room.assignedToId);
    const statusCls = room.status === 'Clean & Ready' ? 'pastel-green' : room.status === 'Needs Cleaning' ? 'pastel-yellow' : 'pastel-pink';
    return `
      <div class="room-card">
        <div class="item-title-row">
          <span class="item-title">${escapeHtml(room.name)}</span>
          <span class="pill ${statusCls}">${escapeHtml(room.status)}</span>
        </div>
        <div class="muted-sm">${escapeHtml(room.type || 'Room')} • ${escapeHtml(room.frequency || 'Weekly')}</div>
        <div class="item-meta">
          <span>👤 Lead: <strong>${escapeHtml(lead?.name || 'Unassigned')}</strong></span>
          <span>🧹 Last cleaned: ${formatDate(room.lastCleaned)}</span>
        </div>
        ${room.notes ? `<p class="muted-sm">${escapeHtml(room.notes)}</p>` : ''}
        <div class="room-card-footer">
          <button type="button" class="btn btn-soft btn-sm" data-action="clean-room" data-id="${escapeHtml(room.id)}">Mark Cleaned</button>
          <div class="item-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-action="edit-room" data-id="${escapeHtml(room.id)}">Edit</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="delete-room" data-id="${escapeHtml(room.id)}">Delete</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// --- 6. Appliances ---
function renderAppliancesModule() {
  $('appliances-count-pill').textContent = `${state.appliances.length} Items`;
  const attentionList = state.appliances.filter((a) => getApplianceStatus(a).maintBadge.needsAttention);

  const badge = $('nav-appliances-badge');
  badge.textContent = String(attentionList.length);
  badge.classList.toggle('hidden', attentionList.length === 0);

  const banner = $('appliance-reminders-banner');
  if (attentionList.length > 0) {
    banner.innerHTML = `<strong>Maintenance Reminders:</strong> ${attentionList.map((a) => `${escapeHtml(a.name)} (${getApplianceStatus(a).maintBadge.text})`).join(' • ')}`;
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }

  const container = $('appliances-list');
  if (state.appliances.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="empty-emoji">🧺</div><p>No household appliances recorded yet.</p></div>';
    return;
  }

  container.innerHTML = state.appliances.map((app) => {
    const { warrantyBadge, maintBadge } = getApplianceStatus(app);
    return `
      <div class="item-card">
        <div class="item-main">
          <div class="item-title-row">
            <span class="item-title">${escapeHtml(app.name)}</span>
            <span class="pill ${warrantyBadge.cls}">${escapeHtml(warrantyBadge.text)}</span>
            <span class="pill ${maintBadge.cls}">${escapeHtml(maintBadge.text)}</span>
          </div>
          <div class="item-meta">
            ${app.brand ? `<span>🏷️ ${escapeHtml(app.brand)}</span>` : ''}
            ${app.room ? `<span>📍 ${escapeHtml(app.room)}</span>` : ''}
            <span>🛒 Purchased: ${formatDate(app.purchaseDate)}</span>
            <span>🛡️ Warranty: ${formatDate(app.warrantyExpiry)}</span>
            <span>🔧 Next Service: ${formatDate(app.nextMaintenance)}</span>
          </div>
          ${app.notes ? `<p class="muted-sm" style="margin-top:4px">${escapeHtml(app.notes)}</p>` : ''}
        </div>
        <div class="item-actions">
          <button type="button" class="btn btn-soft btn-sm" data-action="service-appliance" data-id="${escapeHtml(app.id)}">Serviced</button>
          <button type="button" class="btn btn-soft btn-sm" data-action="edit-appliance" data-id="${escapeHtml(app.id)}">Edit</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="delete-appliance" data-id="${escapeHtml(app.id)}">Delete</button>
        </div>
      </div>
    `;
  }).join('');
}

// --- 7. Expenses ---
function renderExpensesModule() {
  $('expense-month-filter').value = state.expenseMonth;
  const monthItems = state.expenses.filter((e) => (e.date || '').startsWith(state.expenseMonth));
  const monthTotal = monthItems.reduce((s, e) => s + Number(e.amount || 0), 0);
  const allTotal = state.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

  const byCategory = {};
  monthItems.forEach((e) => {
    byCategory[e.category] = (byCategory[e.category] || 0) + Number(e.amount || 0);
  });
  const sortedCats = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);

  $('expense-month-total').textContent = formatMoney(monthTotal);
  $('expense-all-total').textContent = formatMoney(allTotal);
  $('expense-top-cat').textContent = sortedCats[0] ? `${sortedCats[0][0]} (${formatMoney(sortedCats[0][1])})` : '—';
  $('expense-count-pill').textContent = `${state.expenses.length} Entries`;

  // Category Breakdown Bar Chart
  const chartEl = $('expense-chart-container');
  if (sortedCats.length === 0) {
    chartEl.innerHTML = '<p class="muted-sm">No expenses logged for this month yet.</p>';
  } else {
    const maxCat = sortedCats[0][1] || 1;
    chartEl.innerHTML = sortedCats.map(([cat, total]) => {
      const pct = Math.max(4, Math.round((total / maxCat) * 100));
      const color = EXPENSE_COLORS[cat] || '#60a5fa';
      return `
        <div class="chart-bar-row">
          <span><strong>${escapeHtml(cat)}</strong></span>
          <div class="chart-bar-track">
            <div class="chart-bar-fill" style="width:${pct}%; background:${color}"></div>
          </div>
          <span style="text-align:right; font-weight:700">${formatMoney(total)}</span>
        </div>
      `;
    }).join('');
  }

  // 6-Month Trend Chart
  const months = [];
  const baseDate = new Date(`${state.expenseMonth}-01T00:00:00`);
  for (let i = 5; i >= 0; i--) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth() - i, 1);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const total = state.expenses
      .filter((e) => (e.date || '').startsWith(iso))
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    months.push({ label: d.toLocaleDateString(undefined, { month: 'short' }), total });
  }
  const maxTrend = Math.max(...months.map((m) => m.total), 1);
  $('expense-trend-chart').innerHTML = months.map((m) => {
    const heightPct = m.total > 0 ? Math.max(10, Math.round((m.total / maxTrend) * 100)) : 4;
    return `
      <div class="trend-col">
        <span class="trend-amount">${m.total > 0 ? `$${Math.round(m.total)}` : '$0'}</span>
        <div class="trend-bar" style="height:${heightPct}%"></div>
        <span class="trend-label">${escapeHtml(m.label)}</span>
      </div>
    `;
  }).join('');

  // Transactions list
  const listEl = $('expenses-list');
  const sortedExpenses = [...state.expenses].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (sortedExpenses.length === 0) {
    listEl.innerHTML = '<div class="empty-state"><div class="empty-emoji">💰</div><p>No expenses recorded yet.</p></div>';
    return;
  }
  listEl.innerHTML = sortedExpenses.map((ex) => {
    const payer = getMemberById(ex.paidById);
    return `
      <div class="item-card">
        <div class="item-main">
          <div class="item-title-row">
            <span class="item-title">${escapeHtml(ex.title)}</span>
            <span class="pill pastel-green">${formatMoney(ex.amount)}</span>
            <span class="pill pastel-blue">${escapeHtml(ex.category)}</span>
          </div>
          <div class="item-meta">
            <span>📅 ${formatDate(ex.date)}</span>
            <span>👤 Paid by: ${escapeHtml(payer?.name || 'Family')}</span>
          </div>
        </div>
        <div class="item-actions">
          <button type="button" class="btn btn-soft btn-sm" data-action="edit-expense" data-id="${escapeHtml(ex.id)}">Edit</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="delete-expense" data-id="${escapeHtml(ex.id)}">Delete</button>
        </div>
      </div>
    `;
  }).join('');
}

// --- 8. Calendar ---
function renderCalendarModule() {
  const allEvents = getAllUpcomingEvents();
  const today = getTodayISO();

  // Active reminders banner
  const activeReminders = allEvents.filter((ev) => {
    const remDays = Number(ev.reminderDays ?? -1);
    if (remDays < 0) return false;
    const diff = daysBetween(today, ev.date);
    return diff >= 0 && diff <= remDays;
  });

  const remBanner = $('calendar-reminders-banner');
  if (activeReminders.length > 0) {
    remBanner.innerHTML = `<strong>Upcoming Reminders:</strong> ${activeReminders.map((ev) => {
      const diff = daysBetween(today, ev.date);
      const when = diff === 0 ? 'Today!' : diff === 1 ? 'Tomorrow' : `in ${diff} days`;
      return `${escapeHtml(ev.title)} (${when})`;
    }).join(' • ')}`;
    remBanner.classList.remove('hidden');
  } else {
    remBanner.classList.add('hidden');
  }

  // Monthly Calendar Grid
  const cursor = state.calendarCursor;
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  $('cal-month-label').textContent = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevDays = new Date(year, month, 0).getDate();

  const eventDotColors = {
    Birthday: '#ec4899',
    'Family Event': '#3b82f6',
    Appointment: '#10b981',
    'School / Work': '#8b5cf6',
    Reminder: '#f59e0b'
  };

  let cellsHtml = '';
  for (let i = 0; i < 42; i++) {
    let cellDate;
    let isOther = false;
    if (i < firstDay) {
      const d = prevDays - firstDay + 1 + i;
      cellDate = new Date(year, month - 1, d);
      isOther = true;
    } else if (i >= firstDay + daysInMonth) {
      const d = i - (firstDay + daysInMonth) + 1;
      cellDate = new Date(year, month + 1, d);
      isOther = true;
    } else {
      cellDate = new Date(year, month, i - firstDay + 1);
    }

    const iso = `${cellDate.getFullYear()}-${String(cellDate.getMonth() + 1).padStart(2, '0')}-${String(cellDate.getDate()).padStart(2, '0')}`;
    const dayEvents = allEvents.filter((ev) => ev.date === iso);
    const dotsHtml = dayEvents.slice(0, 4).map((ev) => `<span class="cal-dot" title="${escapeHtml(ev.title)}" style="background:${eventDotColors[ev.type] || '#3b82f6'}"></span>`).join('');

    cellsHtml += `
      <div class="cal-cell ${isOther ? 'other-month' : ''} ${iso === today ? 'today' : ''}" data-cal-date="${iso}" title="Click to set event date to ${iso}">
        <span class="cal-day-num">${cellDate.getDate()}</span>
        <div class="cal-dots">${dotsHtml}</div>
      </div>
    `;
  }
  $('calendar-grid').innerHTML = cellsHtml;

  // Upcoming Birthdays & Events list
  const upcoming = allEvents.filter((ev) => ev.date >= today);
  $('upcoming-events-pill').textContent = `${upcoming.length} Upcoming`;

  const listEl = $('events-list');
  if (allEvents.length === 0) {
    listEl.innerHTML = '<div class="empty-state"><div class="empty-emoji">📅</div><p>No family events scheduled yet.</p></div>';
    return;
  }

  listEl.innerHTML = allEvents.map((ev) => {
    const diff = daysBetween(today, ev.date);
    const badge = diff === 0 ? 'Today!' : diff === 1 ? 'Tomorrow' : diff > 1 ? `In ${diff}d` : 'Past';
    const badgeCls = diff === 0 ? 'pastel-pink' : diff > 0 ? 'pastel-yellow' : 'pastel-blue';
    return `
      <div class="item-card">
        <div class="item-main">
          <div class="item-title-row">
            <span class="item-title">${ev.type === 'Birthday' ? '🎂 ' : ''}${escapeHtml(ev.title)}</span>
            <span class="pill ${badgeCls}">${badge}</span>
            <span class="pill pastel-lavender">${escapeHtml(ev.type)}</span>
          </div>
          <div class="item-meta">
            <span>📅 ${formatDate(ev.date)}${ev.time ? ` at ${escapeHtml(ev.time)}` : ''}</span>
            ${Number(ev.reminderDays) >= 0 ? `<span>🔔 Reminder: ${ev.reminderDays == 0 ? 'Same day' : `${ev.reminderDays}d before`}</span>` : ''}
          </div>
          ${ev.notes ? `<p class="muted-sm" style="margin-top:4px">${escapeHtml(ev.notes)}</p>` : ''}
        </div>
        ${!ev.isAutoBirthday ? `
          <div class="item-actions">
            <button type="button" class="btn btn-soft btn-sm" data-action="edit-event" data-id="${escapeHtml(ev.id)}">Edit</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="delete-event" data-id="${escapeHtml(ev.id)}">Delete</button>
          </div>
        ` : '<span class="pill pastel-pink">Family Birthday</span>'}
      </div>
    `;
  }).join('');
}

// --- 9. Messages ---
function renderMessagesModule() {
  const currentMember = getCurrentMember();
  let list = [...state.messages].sort((a, b) => (a.createdAtISO || '').localeCompare(b.createdAtISO || ''));
  if (state.messageFilter !== 'all') {
    list = list.filter((m) => m.type === state.messageFilter);
  }

  const stream = $('messages-stream');
  if (list.length === 0) {
    stream.innerHTML = '<div class="empty-state"><div class="empty-emoji">💬</div><p>No messages yet. Say hello or post a household need below!</p></div>';
    return;
  }

  stream.innerHTML = list.map((msg) => {
    const isMine = currentMember && msg.senderId === currentMember.id;
    const typeCls = msg.type === 'Announcement' ? 'announcement' : msg.type === 'Household Need' ? 'need' : '';
    const pillCls = msg.type === 'Announcement' ? 'pastel-pink' : msg.type === 'Household Need' ? 'pastel-yellow' : 'pastel-blue';
    const time = msg.createdAtISO ? new Date(msg.createdAtISO).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

    return `
      <div class="msg-bubble ${isMine ? 'mine' : ''} ${typeCls}">
        <div class="msg-header">
          <div>
            <span class="msg-sender">${escapeHtml(msg.senderName)}</span>
            <span class="muted-sm">(${escapeHtml(msg.senderRole || 'Member')})</span>
            <span class="pill ${pillCls}">${escapeHtml(msg.type)}</span>
            ${msg.type === 'Household Need' && msg.fulfilled ? '<span class="pill pastel-green">Got it ✓</span>' : ''}
          </div>
          <div class="item-actions">
            <span class="activity-time">${escapeHtml(time)}</span>
            ${msg.type === 'Household Need' ? `
              <button type="button" class="btn-chip" data-action="toggle-need" data-id="${escapeHtml(msg.id)}">
                ${msg.fulfilled ? 'Reopen' : 'Mark Got It'}
              </button>` : ''}
            ${(isMine || isAdmin()) ? `
              <button type="button" class="btn-chip" data-action="delete-message" data-id="${escapeHtml(msg.id)}">Delete</button>` : ''}
          </div>
        </div>
        <p class="msg-text" style="${msg.fulfilled ? 'text-decoration:line-through;opacity:0.7' : ''}">${escapeHtml(msg.text)}</p>
      </div>
    `;
  }).join('');
  stream.scrollTop = stream.scrollHeight;
}

// ----------------------------------------------------------------------------
// 10. FORM HANDLERS & EVENT WIRING
// ----------------------------------------------------------------------------
function bindEvents() {
  // Auth tabs
  $('tab-login').addEventListener('click', () => {
    $('tab-login').classList.add('active');
    $('tab-signup').classList.remove('active');
    $('login-form').classList.remove('hidden');
    $('signup-form').classList.add('hidden');
    showAuthAlert('', '');
  });

  $('tab-signup').addEventListener('click', () => {
    $('tab-signup').classList.add('active');
    $('tab-login').classList.remove('active');
    $('signup-form').classList.remove('hidden');
    $('login-form').classList.add('hidden');
    showAuthAlert('', '');
  });

  // Login Submit
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthAlert('', '');
    const ok = validateRequiredFields(e.target, [
      { id: 'login-email', required: true, email: true, message: 'Email is required.' },
      { id: 'login-password', required: true, message: 'Password is required.' }
    ]);
    if (!ok) return;

    if (!state.firebaseReady) {
      showAuthAlert('error', 'Firebase is not configured yet. Add your firebaseConfig in script.js or click "Launch Interactive Demo" below.');
      return;
    }

    const btn = $('login-submit-btn');
    btn.disabled = true;
    try {
      await signInWithEmailAndPassword(state.auth, $('login-email').value.trim(), $('login-password').value);
    } catch (err) {
      showAuthAlert('error', formatFriendlyFirebaseError(err));
    } finally {
      btn.disabled = false;
    }
  });

  // Forgot Password
  $('forgot-password-btn').addEventListener('click', async () => {
    showAuthAlert('', '');
    const email = $('login-email').value.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFieldError('login-email', 'Enter your email above to receive a reset link.');
      return;
    }
    if (!state.firebaseReady) {
      showAuthAlert('error', 'Configure Firebase in script.js to use password reset.');
      return;
    }
    try {
      await sendPasswordResetEmail(state.auth, email);
      showAuthAlert('info', `Password reset link sent to ${email}.`);
    } catch (err) {
      showAuthAlert('error', formatFriendlyFirebaseError(err));
    }
  });

  // Signup Submit
  $('signup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthAlert('', '');
    const ok = validateRequiredFields(e.target, [
      { id: 'signup-name', required: true, message: 'Please enter your name.' },
      { id: 'signup-email', required: true, email: true, message: 'Please enter your email.' },
      { id: 'signup-password', required: true, minLength: 6, minLengthMsg: 'Password must be at least 6 characters.' },
      {
        id: 'signup-confirm',
        required: true,
        custom: (val) => val === $('signup-password').value,
        customMsg: 'Passwords do not match.'
      }
    ]);
    if (!ok) return;

    if (!state.firebaseReady) {
      showAuthAlert('error', 'Firebase is not configured yet. Add your firebaseConfig in script.js or launch Demo Mode below.');
      return;
    }

    const btn = $('signup-submit-btn');
    btn.disabled = true;
    try {
      const name = $('signup-name').value.trim();
      const email = $('signup-email').value.trim();
      const cred = await createUserWithEmailAndPassword(state.auth, email, $('signup-password').value);
      await updateProfile(cred.user, { displayName: name });
      await setDoc(doc(state.db, 'users', cred.user.uid), {
        uid: cred.user.uid,
        name,
        email,
        familyId: null,
        createdAt: serverTimestamp()
      });
    } catch (err) {
      showAuthAlert('error', formatFriendlyFirebaseError(err));
    } finally {
      btn.disabled = false;
    }
  });

  // Demo Mode button
  $('demo-mode-btn').addEventListener('click', launchDemoSandbox);

  // Onboarding: Create Family
  $('create-family-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('onboarding-error').classList.add('hidden');
    const ok = validateRequiredFields(e.target, [
      { id: 'create-family-name', required: true, message: 'Family name is required.' },
      { id: 'create-family-role', required: true, message: 'Select your unique role.' }
    ]);
    if (!ok) return;

    setLoader(true, 'Creating your family space...');
    try {
      const famName = $('create-family-name').value.trim();
      const role = $('create-family-role').value;
      const birthday = $('create-family-birthday').value;
      const inviteCode = generateInviteCode();
      const familyRef = doc(collection(state.db, 'families'));
      const memberRef = doc(collection(state.db, 'families', familyRef.id, 'members'));
      const userName = state.userProfile?.name || state.currentUser.displayName;

      const batch = writeBatch(state.db);
      batch.set(familyRef, {
        name: famName,
        inviteCode,
        createdBy: state.currentUser.uid,
        createdAt: serverTimestamp()
      });
      batch.set(doc(state.db, 'inviteCodes', inviteCode), {
        familyId: familyRef.id,
        familyName: famName
      });
      batch.set(memberRef, {
        name: userName,
        role,
        email: state.currentUser.email,
        birthday,
        permissionRole: 'admin',
        points: 0,
        uid: state.currentUser.uid,
        createdAt: serverTimestamp()
      });
      batch.set(doc(state.db, 'families', familyRef.id, 'roles', role), {
        memberId: memberRef.id,
        uid: state.currentUser.uid
      });
      batch.set(doc(state.db, 'users', state.currentUser.uid), {
        uid: state.currentUser.uid,
        name: userName,
        email: state.currentUser.email,
        familyId: familyRef.id,
        memberId: memberRef.id,
        role,
        permissionRole: 'admin'
      }, { merge: true });

      await batch.commit();
      await loadUserAndFamily(state.currentUser.uid);
    } catch (err) {
      $('onboarding-error').textContent = formatFriendlyFirebaseError(err);
      $('onboarding-error').classList.remove('hidden');
    } finally {
      setLoader(false);
    }
  });

  // Onboarding: Check Invite Code & Filter Available Roles
  let checkedInvite = null;
  $('check-invite-btn').addEventListener('click', async () => {
    $('onboarding-error').classList.add('hidden');
    clearFieldErrors($('join-family-form'));
    const code = $('join-invite-code').value.trim().toUpperCase();
    if (!code) {
      setFieldError('join-invite-code', 'Enter an invitation code.');
      return;
    }

    try {
      const codeSnap = await getDoc(doc(state.db, 'inviteCodes', code));
      if (!codeSnap.exists()) {
        setFieldError('join-invite-code', 'Invalid invitation code. Please check with your family admin.');
        $('join-family-role').disabled = true;
        $('join-family-submit').disabled = true;
        return;
      }

      const { familyId, familyName } = codeSnap.data();
      const rolesSnap = await getDocs(collection(state.db, 'families', familyId, 'roles'));
      const taken = new Set(rolesSnap.docs.map((d) => d.id));
      const available = FAMILY_ROLES.filter((r) => !taken.has(r));

      checkedInvite = { familyId, familyName, code };
      const previewEl = $('join-family-preview');
      previewEl.textContent = `Found "${familyName}"! ${available.length} role(s) available.`;
      previewEl.classList.remove('hidden');

      const sel = $('join-family-role');
      sel.innerHTML = '<option value="">Choose your role...</option>';
      available.forEach((r) => {
        const opt = document.createElement('option');
        opt.value = r;
        opt.textContent = `${ROLE_STYLES[r]?.emoji || ''} ${r}`;
        sel.appendChild(opt);
      });
      sel.disabled = available.length === 0;
      $('join-family-submit').disabled = available.length === 0;
    } catch (err) {
      $('onboarding-error').textContent = formatFriendlyFirebaseError(err);
      $('onboarding-error').classList.remove('hidden');
    }
  });

  // Onboarding: Join Family Submit
  $('join-family-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!checkedInvite) {
      setFieldError('join-invite-code', 'Click "Check Code" first.');
      return;
    }
    const role = $('join-family-role').value;
    if (!role) {
      setFieldError('join-family-role', 'Select an available role.');
      return;
    }

    setLoader(true, 'Joining family...');
    try {
      const { familyId } = checkedInvite;
      const userName = state.userProfile?.name || state.currentUser.displayName;
      const birthday = $('join-family-birthday').value;
      const permissionRole = (role === 'Father' || role === 'Mother') ? 'admin' : 'member';

      await runTransaction(state.db, async (tx) => {
        const roleRef = doc(state.db, 'families', familyId, 'roles', role);
        const roleSnap = await tx.get(roleRef);
        if (roleSnap.exists()) {
          throw new Error(`The role "${role}" was just claimed by another member. Please choose a different role.`);
        }
        const memberRef = doc(collection(state.db, 'families', familyId, 'members'));
        tx.set(roleRef, { memberId: memberRef.id, uid: state.currentUser.uid });
        tx.set(memberRef, {
          name: userName,
          role,
          email: state.currentUser.email,
          birthday,
          permissionRole,
          points: 0,
          uid: state.currentUser.uid,
          createdAt: serverTimestamp()
        });
        tx.set(doc(state.db, 'users', state.currentUser.uid), {
          uid: state.currentUser.uid,
          name: userName,
          email: state.currentUser.email,
          familyId,
          memberId: memberRef.id,
          role,
          permissionRole
        }, { merge: true });
      });

      await loadUserAndFamily(state.currentUser.uid);
    } catch (err) {
      $('onboarding-error').textContent = formatFriendlyFirebaseError(err);
      $('onboarding-error').classList.remove('hidden');
    } finally {
      setLoader(false);
    }
  });

  // Sign out buttons
  const handleSignOut = async () => {
    detachListeners();
    resetFamilyData();
    if (state.isDemoMode) {
      state.isDemoMode = false;
      state.currentUser = null;
      state.userProfile = null;
      $('demo-mode-pill').classList.add('hidden');
      showScreen('auth');
      return;
    }
    await signOut(state.auth);
  };
  $('logout-btn').addEventListener('click', handleSignOut);
  $('onboarding-logout-btn').addEventListener('click', handleSignOut);

  // Copy Invite Code
  $('copy-invite-btn').addEventListener('click', async () => {
    const code = state.family?.inviteCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      $('copy-invite-btn').textContent = 'Copied!';
      setTimeout(() => { $('copy-invite-btn').textContent = 'Copy'; }, 1500);
    } catch {
      $('copy-invite-btn').textContent = code;
    }
  });

  // Sidebar navigation + quick jumps
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchModuleView(btn.dataset.view));
  });
  document.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => switchModuleView(btn.dataset.jump));
  });
  $('sidebar-toggle-btn').addEventListener('click', () => {
    $('sidebar').classList.add('open');
    $('sidebar-backdrop').classList.remove('hidden');
  });
  $('sidebar-close-btn').addEventListener('click', closeMobileSidebar);
  $('sidebar-backdrop').addEventListener('click', closeMobileSidebar);
  $('dismiss-app-error').addEventListener('click', clearAppError);

  // Confirm Modal
  $('confirm-cancel-btn').addEventListener('click', closeConfirmModal);
  $('confirm-ok-btn').addEventListener('click', async () => {
    const cb = state.pendingConfirmCallback;
    closeConfirmModal();
    if (cb) await cb();
  });

  // --------------------------------------------------------------------------
  // MODULE FORM SUBMISSIONS
  // --------------------------------------------------------------------------

  // 2. Family Member Form (NO success popups; enforces unique roles!)
  $('family-member-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!isAdmin()) {
      showAppError('Only family Admins can add or edit family members.');
      return;
    }
    const editId = $('member-edit-id').value;
    const ok = validateRequiredFields(e.target, [
      { id: 'member-name', required: true, message: 'Member name is required.' },
      { id: 'member-role', required: true, message: 'Select a unique family role.' },
      { id: 'member-email', required: false, email: true }
    ]);
    if (!ok) return;

    const name = $('member-name').value.trim();
    const role = $('member-role').value;
    const birthday = $('member-birthday').value;
    const permissionRole = $('member-permission').value;
    const email = $('member-email').value.trim();

    // Enforce unique role rule
    const duplicate = state.members.find((m) => m.role === role && m.id !== editId);
    if (duplicate) {
      setFieldError('member-role', `The role "${role}" is already assigned to ${duplicate.name}.`);
      return;
    }

    try {
      if (editId) {
        const existing = getMemberById(editId);
        if (state.isDemoMode) {
          await updateRecord('members', editId, { name, role, birthday, permissionRole, email });
        } else {
          await runTransaction(state.db, async (tx) => {
            if (existing && existing.role !== role) {
              const newRoleRef = doc(state.db, 'families', state.family.id, 'roles', role);
              const newRoleSnap = await tx.get(newRoleRef);
              if (newRoleSnap.exists()) throw new Error(`Role "${role}" is already assigned.`);
              tx.delete(doc(state.db, 'families', state.family.id, 'roles', existing.role));
              tx.set(newRoleRef, { memberId: editId, uid: existing.uid || null });
            }
            tx.update(familyDoc('members', editId), { name, role, birthday, permissionRole, email });
          });
        }
        await logActivity(`Updated family member ${name} (${role})`, 'Family');
      } else {
        if (state.isDemoMode) {
          await createRecord('members', { name, role, birthday, permissionRole, email, points: 0, uid: null });
        } else {
          await runTransaction(state.db, async (tx) => {
            const roleRef = doc(state.db, 'families', state.family.id, 'roles', role);
            const roleSnap = await tx.get(roleRef);
            if (roleSnap.exists()) throw new Error(`Role "${role}" is already assigned.`);
            const memberRef = doc(collection(state.db, 'families', state.family.id, 'members'));
            tx.set(roleRef, { memberId: memberRef.id, uid: null });
            tx.set(memberRef, {
              name,
              role,
              birthday,
              permissionRole,
              email,
              points: 0,
              uid: null,
              createdAt: serverTimestamp()
            });
          });
        }
        await logActivity(`Added ${name} as ${role}`, 'Family');
      }
      resetMemberForm();
    } catch (err) {
      showAppError(formatFriendlyFirebaseError(err));
    }
  });

  $('member-cancel-btn').addEventListener('click', resetMemberForm);

  // 3. Chore Form (NO success popups!)
  $('chore-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateRequiredFields(e.target, [
      { id: 'chore-title', required: true, message: 'Chore title is required.' },
      { id: 'chore-assignee', required: true, message: 'Please assign this chore to a family member.' },
      { id: 'chore-due-date', required: true, message: 'Please select a due date.' },
      { id: 'chore-points', required: true, min: 1, minMsg: 'Points must be at least 1.' }
    ]);
    if (!ok) return;

    const editId = $('chore-edit-id').value;
    const assignedToId = $('chore-assignee').value;
    const assignee = getMemberById(assignedToId);
    const payload = {
      title: $('chore-title').value.trim(),
      assignedToId,
      assignedToName: assignee?.name || 'Family Member',
      assignedToRole: assignee?.role || '',
      dueDate: $('chore-due-date').value,
      points: Number($('chore-points').value),
      priority: $('chore-priority').value,
      room: $('chore-room').value,
      notes: $('chore-notes').value.trim()
    };

    try {
      if (editId) {
        await updateRecord('chores', editId, payload);
        await logActivity(`Updated chore "${payload.title}"`, 'Chores');
      } else {
        await createRecord('chores', { ...payload, status: 'pending', pointsAwarded: false });
        await logActivity(`Assigned "${payload.title}" to ${payload.assignedToName}`, 'Chores');
      }
      resetChoreForm();
    } catch (err) {
      showAppError(formatFriendlyFirebaseError(err));
    }
  });

  $('chore-cancel-btn').addEventListener('click', resetChoreForm);

  $('chore-filter-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-pill');
    if (!btn) return;
    state.choreFilter = btn.dataset.filter;
    document.querySelectorAll('#chore-filter-tabs .filter-pill').forEach((p) => p.classList.toggle('active', p === btn));
    renderChoresModule();
  });

  // 4. Reward Form
  $('reward-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!isAdmin()) {
      showAppError('Only family Admins can create new rewards.');
      return;
    }
    const ok = validateRequiredFields(e.target, [
      { id: 'reward-title', required: true, message: 'Reward title is required.' },
      { id: 'reward-cost', required: true, min: 5, minMsg: 'Minimum 5 points required.' }
    ]);
    if (!ok) return;

    try {
      const title = $('reward-title').value.trim();
      await createRecord('rewards', {
        title,
        cost: Number($('reward-cost').value),
        icon: $('reward-icon').value,
        desc: $('reward-desc').value.trim()
      });
      await logActivity(`Added reward "${title}"`, 'Rewards');
      e.target.reset();
      $('reward-cost').value = '50';
    } catch (err) {
      showAppError(formatFriendlyFirebaseError(err));
    }
  });

  // 5. Room Form
  $('room-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateRequiredFields(e.target, [
      { id: 'room-name', required: true, message: 'Room name is required.' },
      { id: 'room-assignee', required: true, message: 'Assign a cleaning lead.' }
    ]);
    if (!ok) return;

    const editId = $('room-edit-id').value;
    const payload = {
      name: $('room-name').value.trim(),
      type: $('room-type').value,
      assignedToId: $('room-assignee').value,
      frequency: $('room-frequency').value,
      status: $('room-status').value,
      notes: $('room-notes').value.trim()
    };

    try {
      if (editId) {
        await updateRecord('rooms', editId, payload);
      } else {
        await createRecord('rooms', { ...payload, lastCleaned: getTodayISO() });
        await logActivity(`Added room "${payload.name}"`, 'Rooms');
      }
      resetRoomForm();
    } catch (err) {
      showAppError(formatFriendlyFirebaseError(err));
    }
  });
  $('room-cancel-btn').addEventListener('click', resetRoomForm);

  // 6. Appliance Form
  $('appliance-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateRequiredFields(e.target, [
      { id: 'appliance-name', required: true, message: 'Appliance name is required.' },
      { id: 'appliance-purchase', required: true, message: 'Purchase date is required.' },
      { id: 'appliance-warranty', required: true, message: 'Warranty date is required.' },
      { id: 'appliance-maintenance', required: true, message: 'Maintenance date is required.' }
    ]);
    if (!ok) return;

    const editId = $('appliance-edit-id').value;
    const payload = {
      name: $('appliance-name').value.trim(),
      brand: $('appliance-brand').value.trim(),
      room: $('appliance-room').value.trim(),
      purchaseDate: $('appliance-purchase').value,
      warrantyExpiry: $('appliance-warranty').value,
      nextMaintenance: $('appliance-maintenance').value,
      notes: $('appliance-notes').value.trim()
    };

    try {
      if (editId) {
        await updateRecord('appliances', editId, payload);
      } else {
        await createRecord('appliances', payload);
        await logActivity(`Added appliance "${payload.name}"`, 'Appliances');
      }
      resetApplianceForm();
    } catch (err) {
      showAppError(formatFriendlyFirebaseError(err));
    }
  });
  $('appliance-cancel-btn').addEventListener('click', resetApplianceForm);

  // 7. Expense Form
  $('expense-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateRequiredFields(e.target, [
      { id: 'expense-title', required: true, message: 'Description is required.' },
      { id: 'expense-amount', required: true, min: 0.01, minMsg: 'Amount must be greater than 0.' },
      { id: 'expense-date', required: true, message: 'Date is required.' },
      { id: 'expense-paid-by', required: true, message: 'Select who paid.' }
    ]);
    if (!ok) return;

    const editId = $('expense-edit-id').value;
    const payload = {
      title: $('expense-title').value.trim(),
      amount: Number($('expense-amount').value),
      category: $('expense-category').value,
      date: $('expense-date').value,
      paidById: $('expense-paid-by').value
    };

    try {
      if (editId) {
        await updateRecord('expenses', editId, payload);
      } else {
        await createRecord('expenses', payload);
        await logActivity(`Logged expense "${payload.title}" (${formatMoney(payload.amount)})`, 'Expenses');
      }
      resetExpenseForm();
    } catch (err) {
      showAppError(formatFriendlyFirebaseError(err));
    }
  });
  $('expense-cancel-btn').addEventListener('click', resetExpenseForm);
  $('expense-month-filter').addEventListener('change', (e) => {
    state.expenseMonth = e.target.value || getCurrentMonthISO();
    renderExpensesModule();
  });

  // 8. Calendar & Event Form
  $('event-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateRequiredFields(e.target, [
      { id: 'event-title', required: true, message: 'Event title is required.' },
      { id: 'event-date', required: true, message: 'Event date is required.' }
    ]);
    if (!ok) return;

    const editId = $('event-edit-id').value;
    const payload = {
      title: $('event-title').value.trim(),
      type: $('event-type').value,
      reminderDays: Number($('event-reminder').value),
      date: $('event-date').value,
      time: $('event-time').value,
      notes: $('event-notes').value.trim()
    };

    try {
      if (editId) {
        await updateRecord('events', editId, payload);
      } else {
        await createRecord('events', payload);
        await logActivity(`Scheduled "${payload.title}" on ${formatDate(payload.date)}`, 'Calendar');
      }
      resetEventForm();
    } catch (err) {
      showAppError(formatFriendlyFirebaseError(err));
    }
  });
  $('event-cancel-btn').addEventListener('click', resetEventForm);

  $('cal-prev-btn').addEventListener('click', () => {
    state.calendarCursor = new Date(state.calendarCursor.getFullYear(), state.calendarCursor.getMonth() - 1, 1);
    renderCalendarModule();
  });
  $('cal-next-btn').addEventListener('click', () => {
    state.calendarCursor = new Date(state.calendarCursor.getFullYear(), state.calendarCursor.getMonth() + 1, 1);
    renderCalendarModule();
  });
  $('cal-today-btn').addEventListener('click', () => {
    const now = new Date();
    state.calendarCursor = new Date(now.getFullYear(), now.getMonth(), 1);
    renderCalendarModule();
  });
  $('calendar-grid').addEventListener('click', (e) => {
    const cell = e.target.closest('.cal-cell');
    if (!cell) return;
    $('event-date').value = cell.dataset.calDate;
    $('event-title').focus();
  });

  // 9. Messages Form
  $('message-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = validateRequiredFields(e.target, [
      { id: 'message-text', required: true, message: 'Write a message before sending.' }
    ]);
    if (!ok) return;

    const member = getCurrentMember();
    try {
      await createRecord('messages', {
        senderId: member?.id || state.currentUser?.uid || 'unknown',
        senderName: member?.name || state.userProfile?.name || 'Family Member',
        senderRole: member?.role || state.userProfile?.role || 'Member',
        type: $('message-type').value,
        text: $('message-text').value.trim(),
        fulfilled: false,
        createdAtISO: new Date().toISOString()
      });
      $('message-text').value = '';
    } catch (err) {
      showAppError(formatFriendlyFirebaseError(err));
    }
  });

  $('message-filter-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-pill');
    if (!btn) return;
    state.messageFilter = btn.dataset.filter;
    document.querySelectorAll('#message-filter-tabs .filter-pill').forEach((p) => p.classList.toggle('active', p === btn));
    renderMessagesModule();
  });

  // --------------------------------------------------------------------------
  // DELEGATED LIST ITEM ACTIONS (EDIT, DELETE, TOGGLE, REDEEM)
  // --------------------------------------------------------------------------
  document.querySelector('.main-content').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    try {
      if (action === 'edit-member') {
        const m = getMemberById(id);
        if (!m) return;
        $('member-edit-id').value = m.id;
        $('member-name').value = m.name;
        populateRoleSelect($('member-role'), m.role, m.id);
        $('member-birthday').value = m.birthday || '';
        $('member-permission').value = m.permissionRole || 'member';
        $('member-email').value = m.email || '';
        $('family-form-title').textContent = 'Edit Family Member';
        $('member-submit-btn').textContent = 'Update Member';
        $('member-submit-btn').disabled = false;
        $('member-cancel-btn').classList.remove('hidden');
      }

      if (action === 'delete-member') {
        const m = getMemberById(id);
        if (!m) return;
        openConfirmModal({
          title: 'Delete Family Member?',
          message: `Remove ${m.name} (${m.role}) from the family? Their role "${m.role}" will become available again.`,
          onConfirm: async () => {
            if (state.isDemoMode) {
              await deleteRecord('members', id);
            } else {
              const batch = writeBatch(state.db);
              batch.delete(familyDoc('members', id));
              if (m.role) batch.delete(doc(state.db, 'families', state.family.id, 'roles', m.role));
              await batch.commit();
            }
            if ($('member-edit-id').value === id) resetMemberForm();
            await logActivity(`Removed ${m.name} (${m.role})`, 'Family');
          }
        });
      }

      if (action === 'toggle-chore') {
        await toggleChoreCompletion(id);
      }

      if (action === 'edit-chore') {
        const c = state.chores.find((x) => x.id === id);
        if (!c) return;
        $('chore-edit-id').value = c.id;
        $('chore-title').value = c.title;
        $('chore-assignee').value = c.assignedToId || '';
        $('chore-due-date').value = c.dueDate || '';
        $('chore-points').value = c.points || 10;
        $('chore-priority').value = c.priority || 'Medium';
        $('chore-room').value = c.room || '';
        $('chore-notes').value = c.notes || '';
        $('chore-form-title').textContent = 'Edit Chore';
        $('chore-submit-btn').textContent = 'Save Chore';
        $('chore-cancel-btn').classList.remove('hidden');
      }

      if (action === 'delete-chore') {
        const c = state.chores.find((x) => x.id === id);
        openConfirmModal({
          title: 'Delete Chore?',
          message: `Delete "${c?.title || 'this chore'}"?`,
          onConfirm: async () => {
            await deleteRecord('chores', id);
            if ($('chore-edit-id').value === id) resetChoreForm();
          }
        });
      }

      if (action === 'redeem-reward') {
        const rw = state.rewards.find((r) => r.id === id);
        const me = getCurrentMember();
        if (!rw || !me) return;
        if ((me.points || 0) < Number(rw.cost)) {
          showAppError('Not enough points to redeem this reward yet!');
          return;
        }
        openConfirmModal({
          title: 'Redeem Reward?',
          message: `Spend ${rw.cost} points to redeem "${rw.title}"?`,
          okLabel: 'Redeem',
          onConfirm: async () => {
            if (state.isDemoMode) {
              me.points = Math.max(0, (me.points || 0) - Number(rw.cost));
              state.redemptions.unshift({
                id: generateId('rd'),
                rewardTitle: rw.title,
                memberName: me.name,
                cost: rw.cost,
                createdAtISO: new Date().toISOString()
              });
              renderAll();
            } else {
              const batch = writeBatch(state.db);
              batch.update(familyDoc('members', me.id), { points: increment(-Number(rw.cost)) });
              const redRef = doc(familyCol('redemptions'));
              batch.set(redRef, {
                rewardTitle: rw.title,
                memberId: me.id,
                memberName: me.name,
                cost: Number(rw.cost),
                createdAtISO: new Date().toISOString(),
                createdAt: serverTimestamp()
              });
              await batch.commit();
            }
            await logActivity(`${me.name} redeemed "${rw.title}"`, 'Rewards');
          }
        });
      }

      if (action === 'delete-reward') {
        const rw = state.rewards.find((r) => r.id === id);
        openConfirmModal({
          title: 'Delete Reward?',
          message: `Delete reward "${rw?.title || ''}"?`,
          onConfirm: async () => deleteRecord('rewards', id)
        });
      }

      if (action === 'clean-room') {
        await updateRecord('rooms', id, { status: 'Clean & Ready', lastCleaned: getTodayISO() });
        const rm = state.rooms.find((r) => r.id === id);
        await logActivity(`Marked "${rm?.name}" as Clean & Ready`, 'Rooms');
      }

      if (action === 'edit-room') {
        const rm = state.rooms.find((r) => r.id === id);
        if (!rm) return;
        $('room-edit-id').value = rm.id;
        $('room-name').value = rm.name;
        $('room-type').value = rm.type || '🛋️ Living Room';
        $('room-assignee').value = rm.assignedToId || '';
        $('room-frequency').value = rm.frequency || 'Weekly';
        $('room-status').value = rm.status || 'Clean & Ready';
        $('room-notes').value = rm.notes || '';
        $('room-form-title').textContent = 'Edit Room';
        $('room-submit-btn').textContent = 'Save Room';
        $('room-cancel-btn').classList.remove('hidden');
      }

      if (action === 'delete-room') {
        const rm = state.rooms.find((r) => r.id === id);
        openConfirmModal({
          title: 'Delete Room?',
          message: `Remove "${rm?.name || 'this room'}" from tracking?`,
          onConfirm: async () => deleteRecord('rooms', id)
        });
      }

      if (action === 'service-appliance') {
        const next90 = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
        await updateRecord('appliances', id, { nextMaintenance: next90 });
        const app = state.appliances.find((a) => a.id === id);
        await logActivity(`Serviced "${app?.name}" (next due ${formatDate(next90)})`, 'Appliances');
      }

      if (action === 'edit-appliance') {
        const app = state.appliances.find((a) => a.id === id);
        if (!app) return;
        $('appliance-edit-id').value = app.id;
        $('appliance-name').value = app.name;
        $('appliance-brand').value = app.brand || '';
        $('appliance-room').value = app.room || '';
        $('appliance-purchase').value = app.purchaseDate || '';
        $('appliance-warranty').value = app.warrantyExpiry || '';
        $('appliance-maintenance').value = app.nextMaintenance || '';
        $('appliance-notes').value = app.notes || '';
        $('appliance-form-title').textContent = 'Edit Appliance';
        $('appliance-submit-btn').textContent = 'Save Appliance';
        $('appliance-cancel-btn').classList.remove('hidden');
      }

      if (action === 'delete-appliance') {
        const app = state.appliances.find((a) => a.id === id);
        openConfirmModal({
          title: 'Delete Appliance?',
          message: `Remove "${app?.name || 'this appliance'}"?`,
          onConfirm: async () => deleteRecord('appliances', id)
        });
      }

      if (action === 'edit-expense') {
        const ex = state.expenses.find((x) => x.id === id);
        if (!ex) return;
        $('expense-edit-id').value = ex.id;
        $('expense-title').value = ex.title;
        $('expense-amount').value = ex.amount;
        $('expense-category').value = ex.category;
        $('expense-date').value = ex.date;
        $('expense-paid-by').value = ex.paidById || '';
        $('expense-form-title').textContent = 'Edit Expense';
        $('expense-submit-btn').textContent = 'Save Expense';
        $('expense-cancel-btn').classList.remove('hidden');
      }

      if (action === 'delete-expense') {
        const ex = state.expenses.find((x) => x.id === id);
        openConfirmModal({
          title: 'Delete Expense?',
          message: `Delete "${ex?.title || 'this expense'}"?`,
          onConfirm: async () => deleteRecord('expenses', id)
        });
      }

      if (action === 'edit-event') {
        const ev = state.events.find((x) => x.id === id);
        if (!ev) return;
        $('event-edit-id').value = ev.id;
        $('event-title').value = ev.title;
        $('event-type').value = ev.type;
        $('event-reminder').value = String(ev.reminderDays ?? 1);
        $('event-date').value = ev.date;
        $('event-time').value = ev.time || '';
        $('event-notes').value = ev.notes || '';
        $('event-form-title').textContent = 'Edit Family Event';
        $('event-submit-btn').textContent = 'Save Event';
        $('event-cancel-btn').classList.remove('hidden');
      }

      if (action === 'delete-event') {
        const ev = state.events.find((x) => x.id === id);
        openConfirmModal({
          title: 'Delete Event?',
          message: `Delete event "${ev?.title || ''}"?`,
          onConfirm: async () => deleteRecord('events', id)
        });
      }

      if (action === 'toggle-need') {
        const msg = state.messages.find((m) => m.id === id);
        if (msg) await updateRecord('messages', id, { fulfilled: !msg.fulfilled });
      }

      if (action === 'delete-message') {
        openConfirmModal({
          title: 'Delete Message?',
          message: 'Remove this message from the family board?',
          onConfirm: async () => deleteRecord('messages', id)
        });
      }
    } catch (err) {
      showAppError(formatFriendlyFirebaseError(err));
    }
  });
}

async function toggleChoreCompletion(choreId) {
  const chore = state.chores.find((c) => c.id === choreId);
  if (!chore) return;

  const completing = chore.status !== 'completed';
  const pts = Number(chore.points || 10);
  const assignee = getMemberById(chore.assignedToId);

  if (state.isDemoMode) {
    chore.status = completing ? 'completed' : 'pending';
    if (completing && !chore.pointsAwarded) {
      if (assignee) assignee.points = (assignee.points || 0) + pts;
      chore.pointsAwarded = true;
    } else if (!completing && chore.pointsAwarded) {
      if (assignee) assignee.points = Math.max(0, (assignee.points || 0) - pts);
      chore.pointsAwarded = false;
    }
    renderAll();
  } else {
    const batch = writeBatch(state.db);
    batch.update(familyDoc('chores', choreId), {
      status: completing ? 'completed' : 'pending',
      pointsAwarded: completing
    });
    if (assignee && completing && !chore.pointsAwarded) {
      batch.update(familyDoc('members', assignee.id), { points: increment(pts) });
    } else if (assignee && !completing && chore.pointsAwarded) {
      batch.update(familyDoc('members', assignee.id), { points: increment(-pts) });
    }
    await batch.commit();
  }

  if (completing) {
    await logActivity(`${assignee?.name || chore.assignedToName} completed "${chore.title}" (+${pts} pts)`, 'Chores');
  }
}

// Form Reset Helpers
function resetMemberForm() {
  $('family-member-form').reset();
  clearFieldErrors($('family-member-form'));
  $('member-edit-id').value = '';
  $('family-form-title').textContent = 'Add Family Member';
  $('member-submit-btn').textContent = 'Add Member';
  $('member-cancel-btn').classList.add('hidden');
  renderDropdownDependencies();
}

function resetChoreForm() {
  $('chore-form').reset();
  clearFieldErrors($('chore-form'));
  $('chore-edit-id').value = '';
  $('chore-due-date').value = getTodayISO();
  $('chore-points').value = '15';
  $('chore-form-title').textContent = 'Add Household Chore';
  $('chore-submit-btn').textContent = 'Add Chore';
  $('chore-cancel-btn').classList.add('hidden');
}

function resetRoomForm() {
  $('room-form').reset();
  clearFieldErrors($('room-form'));
  $('room-edit-id').value = '';
  $('room-form-title').textContent = 'Add Home Room';
  $('room-submit-btn').textContent = 'Add Room';
  $('room-cancel-btn').classList.add('hidden');
}

function resetApplianceForm() {
  $('appliance-form').reset();
  clearFieldErrors($('appliance-form'));
  $('appliance-edit-id').value = '';
  $('appliance-form-title').textContent = 'Add Household Appliance';
  $('appliance-submit-btn').textContent = 'Add Appliance';
  $('appliance-cancel-btn').classList.add('hidden');
}

function resetExpenseForm() {
  $('expense-form').reset();
  clearFieldErrors($('expense-form'));
  $('expense-edit-id').value = '';
  $('expense-date').value = getTodayISO();
  $('expense-form-title').textContent = 'Add Household Expense';
  $('expense-submit-btn').textContent = 'Add Expense';
  $('expense-cancel-btn').classList.add('hidden');
}

function resetEventForm() {
  $('event-form').reset();
  clearFieldErrors($('event-form'));
  $('event-edit-id').value = '';
  $('event-date').value = getTodayISO();
  $('event-form-title').textContent = 'Add Family Event';
  $('event-submit-btn').textContent = 'Save Event';
  $('event-cancel-btn').classList.add('hidden');
}

// ----------------------------------------------------------------------------
// 11. BOOTSTRAP
// ----------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  $('chore-due-date').value = getTodayISO();
  $('expense-date').value = getTodayISO();
  $('event-date').value = getTodayISO();
  $('expense-month-filter').value = state.expenseMonth;
  bindEvents();
  initFirebase();
});
