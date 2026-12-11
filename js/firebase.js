/**
 * Single place where the Firebase SDK is loaded and initialised.
 * Every other module imports Firebase functions from here, so upgrading the
 * SDK only requires changing the version in the import URLs of this file.
 */
import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, sendPasswordResetEmail, sendEmailVerification, updateProfile, updatePassword,
  reauthenticateWithCredential, EmailAuthProvider, setPersistence, browserLocalPersistence,
  browserSessionPersistence, deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot,
  query, orderBy, where, writeBatch, runTransaction, serverTimestamp, increment, deleteField
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getStorage, ref as storageRef, uploadBytes, getDownloadURL, deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

/** True once the placeholder config has been replaced with a real project. */
export const firebaseReady =
  !!firebaseConfig.apiKey && !String(firebaseConfig.apiKey).startsWith("YOUR_");

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

let firestore;
try {
  // Offline cache shared across tabs: the app keeps working on flaky mobile networks.
  firestore = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  });
} catch (err) {
  console.warn("Firestore offline cache unavailable, using memory cache.", err);
  firestore = getFirestore(app);
}
export const db = firestore;

let storageInstance = null;
try {
  storageInstance = getStorage(app);
} catch (err) {
  console.warn("Firebase Storage is not configured; receipts are disabled.", err);
}
export const storage = storageInstance;

export {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut,
  sendPasswordResetEmail, sendEmailVerification, updateProfile, updatePassword,
  reauthenticateWithCredential, EmailAuthProvider, setPersistence, browserLocalPersistence,
  browserSessionPersistence, deleteUser,
  collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query,
  orderBy, where, writeBatch, runTransaction, serverTimestamp, increment, deleteField,
  storageRef, uploadBytes, getDownloadURL, deleteObject
};
