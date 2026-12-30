import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { firebaseApp, useFirebaseEmulators } from "./client.js";

export const db = firebaseApp ? getFirestore(firebaseApp) : null;

if (db && useFirebaseEmulators) {
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
