import { getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";

const environment = import.meta.env || {};
export const useFirebaseEmulators = environment.VITE_USE_FIREBASE_EMULATORS === "true";
const emulatorProjectId = "demo-vitals-and-vitality";

if (useFirebaseEmulators && environment.VITE_FIREBASE_PROJECT_ID !== emulatorProjectId) {
  throw new Error(`Firebase Emulator mode requires project ID "${emulatorProjectId}".`);
}

const requiredConfig = {
  apiKey: environment.VITE_FIREBASE_API_KEY,
  authDomain: environment.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: environment.VITE_FIREBASE_PROJECT_ID,
  appId: environment.VITE_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Object.values(requiredConfig).every(
  (value) => typeof value === "string" && value.trim().length > 0
);

export const firebaseApp = isFirebaseConfigured
  ? getApps()[0] || initializeApp({
      ...requiredConfig,
      storageBucket: environment.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: environment.VITE_FIREBASE_MESSAGING_SENDER_ID,
    })
  : null;

export const auth = firebaseApp ? getAuth(firebaseApp) : null;

if (auth && useFirebaseEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
}
