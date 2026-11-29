/* Route protection for the dashboards.
   The required role comes from <body data-required-role>; the user's role comes only from Firestore users/{uid}.role.
   This controls navigation and the interface. Data security depends on Firestore Security Rules. */
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDocFromServer } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "./firebase-config.js";

const ROUTES = { Student: 'student/dashboard.html', Faculty: 'faculty/dashboard.html', Admin: 'admin/dashboard.html' };
const SIGN_IN = '../auth.html';
const required = document.body.dataset.requiredRole;
const $ = id => document.getElementById(id);
let uid = null;

const lock = () => document.body.classList.remove('is-verified');
const go = url => { lock(); location.replace(url); };

function gate(message) {
  lock();
  $('gate-msg').textContent = message;
  $('gate-actions').hidden = false;
}

/* Returns a valid role, '' for an invalid one, or null when there is no profile. Throws if it cannot be read. */
async function readRole(user) {
  const snap = await getDocFromServer(doc(db, 'users', user.uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  const role = typeof data.role === 'string' ? data.role.trim() : '';
  return Object.hasOwn(ROUTES, role) ? role : '';
}

async function check(user) {
  let role;
  try {
    role = await readRole(user);
  } catch (e) {
    gate('We could not verify your role. Check your connection and try again.');
    return;
  }
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
  /* No profile or invalid role: the sign-in page creates a Student profile or signs out with a message. */
  if (!role) { go(SIGN_IN); return; }
  if (role !== required) { go('../' + ROUTES[role]); return; }
  if (!window.CO || !window.CO.start) { gate('The dashboard could not load. Please try again.'); return; }
  document.body.classList.add('is-verified');
  window.CO.start(role);
  window.CO.icons();
}

/* Fresh server check used before destructive actions. */
if (window.CO) window.CO.verifyRole = async () => {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) return null;
  try { return await readRole(user); } catch (e) { return null; }
};

document.addEventListener('click', async e => {
  if (!e.target.closest('[data-logout]')) return;
  e.preventDefault();
  try {
    await signOut(auth);
    go(SIGN_IN);
  } catch (er) {
    alert('Could not log out. Check your connection and try again.');
  }
});

$('gate-retry').onclick = () => location.reload();
window.addEventListener('pageshow', e => { if (e.persisted) { lock(); location.reload(); } });

onAuthStateChanged(auth, user => {
  if (!user) { go(SIGN_IN); return; }
  if (uid) { if (user.uid !== uid) { lock(); location.reload(); } return; }
  uid = user.uid;
  check(user);
});
