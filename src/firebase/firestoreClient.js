import { getFirestore } from "firebase/firestore";
import { firebaseApp } from "./client.js";

export const db = firebaseApp ? getFirestore(firebaseApp) : null;
