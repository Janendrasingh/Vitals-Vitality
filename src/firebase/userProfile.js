import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firestoreClient.js";

export const emptyUserProfile = {
  fullName: "",
  age: "",
  weight: "",
  height: "",
  gender: "",
  activity: "",
  goal: "",
  diets: [],
  foodPreferences: [],
  allergies: [],
  customAllergies: [],
  targetWeight: "",
  lifestyleGoal: "Maintain",
  activityScore: 50,
  typicalDay: "",
  onboardingComplete: false,
};

export function normalizeProfile(data = {}) {
  const profileData = data && typeof data === "object" ? data : {};
  return {
    ...emptyUserProfile,
    ...profileData,
    diets: Array.isArray(profileData.diets) ? profileData.diets : [],
    foodPreferences: Array.isArray(profileData.foodPreferences) ? profileData.foodPreferences : [],
    allergies: Array.isArray(profileData.allergies) ? profileData.allergies : [],
    customAllergies: Array.isArray(profileData.customAllergies) ? profileData.customAllergies : [],
    activityScore: Object.hasOwn(profileData, "activityScore")
      ? profileData.activityScore
      : emptyUserProfile.activityScore,
    onboardingComplete: profileData.onboardingComplete === true,
  };
}

function profileDocument(user, profile, createdAtValue) {
  return {
    uid: user.uid,
    email: user.email,
    ...normalizeProfile(profile),
    createdAt: createdAtValue || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function createUserProfileRepository(database, firestore) {
  function requireDatabase() {
    if (!database) throw new Error("Firebase is not configured.");
  }

  async function loadOrCreateUserProfile(user) {
    requireDatabase();
    const profileRef = firestore.doc(database, "users", user.uid);
    const profileSnapshot = await firestore.getDoc(profileRef);

    if (profileSnapshot.exists()) {
      const data = profileSnapshot.data();
      return {
        profile: normalizeProfile(data),
        createdAt: data.createdAt || null,
      };
    }

    const initialProfile = {
      ...emptyUserProfile,
      fullName: user.displayName || "",
    };
    await firestore.setDoc(profileRef, profileDocument(user, initialProfile, firestore.serverTimestamp()));
    const createdSnapshot = await firestore.getDoc(profileRef);
    const createdData = createdSnapshot.data();
    return {
      profile: normalizeProfile(createdData),
      createdAt: createdData.createdAt || null,
    };
  }

  async function saveUserProfile(user, profile, createdAtValue) {
    requireDatabase();
    const profileRef = firestore.doc(database, "users", user.uid);
    await firestore.setDoc(profileRef, profileDocument(user, profile, createdAtValue));
    return createdAtValue;
  }

  return { loadOrCreateUserProfile, saveUserProfile };
}

const repository = createUserProfileRepository(db, {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
});

export const { loadOrCreateUserProfile, saveUserProfile } = repository;
