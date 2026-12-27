import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

/**
 * Cryptographic Firebase ID token verification.
 * Uses only { projectId } — requires zero IAM permissions or service account keys.
 * Never performs Admin SDK Firestore/RTDB writes on Starter Tier projects.
 */
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);

export interface VerifiedCaller {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export async function verifyIdToken(token: string): Promise<VerifiedCaller> {
  const decoded = await adminAuth.verifyIdToken(token);
  return {
    uid: decoded.uid,
    email: decoded.email ?? null,
    emailVerified: decoded.email_verified === true,
  };
}
