import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { signInWithPassword, linkGoogleAccount } from './local-firebase/auth';

// Routed to local MySQL + Google OAuth 2.0 + Hybrid Password + Disk Storage adapters (no Firebase Cloud dependency)
const app = initializeApp({});
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();

export const loginWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    console.error('Error signing in with Google', error);
    throw error;
  }
};

export const loginWithPassword = async (identifier: string, password: string, tenantId?: string) => {
  const result = await signInWithPassword(identifier, password, tenantId);
  return result;
};

export const linkGoogleWithCurrentAccount = async () => {
  return linkGoogleAccount();
};

export const logout = async () => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error('Error signing out', error);
    throw error;
  }
};
