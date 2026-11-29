/* Single Firebase setup shared by the sign-in page and the dashboards.
   A Firebase web API key is public by design; access is controlled by Firestore Security Rules. */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCPfs9IZZ461GWHlH2MpN895QGe0p3hrcM",
  authDomain: "campusone-b3cba.firebaseapp.com",
  projectId: "campusone-b3cba",
  storageBucket: "campusone-b3cba.firebasestorage.app",
  messagingSenderId: "769763549194",
  appId: "1:769763549194:web:2dba1a4e7a7d938eabbff3",
  measurementId: "G-LJNE7RC9ME"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
