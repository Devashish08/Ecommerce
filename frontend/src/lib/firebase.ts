import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
  ConfirmationResult,
  Auth
} from 'firebase/auth';
import { devAuthEnabled, devIdToken, devSignOut, onDevAuthChange } from './devAuth';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

// Lazy initialization - only initialize on client side
let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;

const isFirebaseConfigured = (): boolean => {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.appId
  );
};

const getFirebaseApp = (): FirebaseApp => {
  if (typeof window === 'undefined') {
    throw new Error('Firebase can only be initialized on the client side');
  }
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase web config is not configured');
  }
  if (!app) {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
  }
  return app;
};

const getFirebaseAuth = (): Auth => {
  if (!auth) {
    auth = getAuth(getFirebaseApp());
  }
  return auth;
};

const getGoogleProvider = (): GoogleAuthProvider => {
  if (!googleProvider) {
    googleProvider = new GoogleAuthProvider();
  }
  return googleProvider;
};

// Phone Auth helpers
export const setupRecaptcha = (elementId: string): RecaptchaVerifier => {
  return new RecaptchaVerifier(getFirebaseAuth(), elementId, {
    size: 'invisible',
    callback: () => {
      // reCAPTCHA solved
    },
  });
};

export const sendOTP = async (
  phoneNumber: string,
  recaptchaVerifier: RecaptchaVerifier
): Promise<ConfirmationResult> => {
  return signInWithPhoneNumber(getFirebaseAuth(), phoneNumber, recaptchaVerifier);
};

export const signInWithGoogle = async () => {
  return signInWithPopup(getFirebaseAuth(), getGoogleProvider());
};

export const logOut = async () => {
  if (devAuthEnabled()) return devSignOut();
  return signOut(getFirebaseAuth());
};

export const onAuthChange = (callback: (user: FirebaseUser | null) => void) => {
  if (typeof window === 'undefined') {
    // Return a no-op unsubscribe function during SSR
    return () => {};
  }
  if (devAuthEnabled()) return onDevAuthChange(callback);
  if (!isFirebaseConfigured()) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(getFirebaseAuth(), callback);
};

export const getIdToken = async (): Promise<string | null> => {
  if (typeof window === 'undefined') {
    return null;
  }
  if (devAuthEnabled()) return devIdToken();
  if (!isFirebaseConfigured()) {
    return null;
  }
  const firebaseAuth = getFirebaseAuth();
  await firebaseAuth.authStateReady();
  const user = firebaseAuth.currentUser;
  if (!user) return null;
  return user.getIdToken();
};

// Export getters for auth and app (for components that need direct access)
export { getFirebaseAuth as auth, getFirebaseApp as app };
export type { FirebaseUser, ConfirmationResult };
