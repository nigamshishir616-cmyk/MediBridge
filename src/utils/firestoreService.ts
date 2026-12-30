import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { DonationRequest, MedicineListing, RequestStatus } from '../types';
import { buildSeedListings } from '../data/seedData';
import { parseLocalDate } from './validity';

const LISTINGS_COLLECTION = 'listings';
const REQUESTS_COLLECTION = 'donationRequests';

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return new Date().toISOString();
}

function mapListing(id: string, data: DocumentData): MedicineListing {
  return {
    id,
    donorUid: String(data.donorUid ?? ''),
    name: String(data.name ?? ''),
    genericName: String(data.genericName ?? ''),
    strength: String(data.strength ?? ''),
    form: data.form,
    category: data.category,
    originalIllness: String(data.originalIllness ?? ''),
    quantityPurchased: Number(data.quantityPurchased ?? 0),
    quantityAvailable: Number(data.quantityAvailable ?? 0),
    unitLabel: String(data.unitLabel ?? 'units'),
    expiryDate: String(data.expiryDate ?? ''),
    lotNumber: String(data.lotNumber ?? ''),
    manufacturer: String(data.manufacturer ?? ''),
    storage: data.storage,
    city: String(data.city ?? ''),
    pickupWindow: String(data.pickupWindow ?? ''),
    donorName: String(data.donorName ?? ''),
    donorType: data.donorType,
    preferredRecipient: data.preferredRecipient,
    prescriptionRequired: Boolean(data.prescriptionRequired),
    sealedConfirmed: Boolean(data.sealedConfirmed),
    storageConfirmed: Boolean(data.storageConfirmed),
    labelLegibleConfirmed: Boolean(data.labelLegibleConfirmed),
    notes: String(data.notes ?? ''),
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
    salts: typeof data.salts === 'string' ? data.salts : undefined,
    ocrScanned: typeof data.ocrScanned === 'boolean' ? data.ocrScanned : undefined,
    ocrExtractedExpiry:
      typeof data.ocrExtractedExpiry === 'string' ? data.ocrExtractedExpiry : undefined,
    anomalyLevel: data.anomalyLevel,
    anomalyFlags: Array.isArray(data.anomalyFlags)
      ? data.anomalyFlags.filter((f): f is string => typeof f === 'string').slice(0, 8)
      : [],
    status: data.status,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapRequest(id: string, data: DocumentData): DonationRequest {
  return {
    id,
    listingId: String(data.listingId ?? ''),
    donorUid: String(data.donorUid ?? ''),
    requesterUid: String(data.requesterUid ?? ''),
    listingName: String(data.listingName ?? ''),
    listingStrength: String(data.listingStrength ?? ''),
    unitLabel: String(data.unitLabel ?? 'units'),
    quantityRequested: Number(data.quantityRequested ?? 0),
    recipientName: String(data.recipientName ?? ''),
    recipientType: data.recipientType,
    organizationId: String(data.organizationId ?? ''),
    contactInfo: String(data.contactInfo ?? ''),
    urgency: data.urgency,
    reason: String(data.reason ?? ''),
    rxVerificationStatus: data.rxVerificationStatus,
    rxSummary: typeof data.rxSummary === 'string' ? data.rxSummary : undefined,
    anomalyLevel: data.anomalyLevel,
    anomalyFlags: Array.isArray(data.anomalyFlags)
      ? data.anomalyFlags.filter((f): f is string => typeof f === 'string').slice(0, 8)
      : [],
    status: data.status,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function buildExpiryTimestamp(expiryDate: string): Timestamp {
  const parsed = parseLocalDate(expiryDate);
  if (!parsed) {
    throw new Error('Invalid expiration date format. Use YYYY-MM-DD.');
  }
  // Noon local time avoids timezone boundary dips near the 180-day cutoff
  const noon = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 12, 0, 0);
  return Timestamp.fromDate(noon);
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function sanitizeLot(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-').slice(0, 40);
  return cleaned.length >= 2 ? cleaned : 'LOT-00';
}

export function subscribeListings(
  onData: (listings: MedicineListing[]) => void,
  onError: (message: string) => void
): () => void {
  const q = query(
    collection(db, LISTINGS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapListing(d.id, d.data()));
      onData(items);
    },
    (error) => {
      onError(error.message);
      handleFirestoreError(error, OperationType.LIST, LISTINGS_COLLECTION);
    }
  );
}

export function subscribeUserRequests(
  uid: string,
  onData: (requests: DonationRequest[]) => void,
  onError: (message: string) => void
): () => void {
  let asDonor: DonationRequest[] = [];
  let asRequester: DonationRequest[] = [];

  const emitMerged = () => {
    const map = new Map<string, DonationRequest>();
    for (const r of asDonor) map.set(r.id, r);
    for (const r of asRequester) map.set(r.id, r);
    const merged = Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    onData(merged);
  };

  const donorQuery = query(
    collection(db, REQUESTS_COLLECTION),
    where('donorUid', '==', uid),
    limit(50)
  );
  const requesterQuery = query(
    collection(db, REQUESTS_COLLECTION),
    where('requesterUid', '==', uid),
    limit(50)
  );

  const unsubDonor = onSnapshot(
    donorQuery,
    (snap) => {
      asDonor = snap.docs.map((d) => mapRequest(d.id, d.data()));
      emitMerged();
    },
    (error) => {
      onError(error.message);
      handleFirestoreError(error, OperationType.LIST, REQUESTS_COLLECTION);
    }
  );

  const unsubRequester = onSnapshot(
    requesterQuery,
    (snap) => {
      asRequester = snap.docs.map((d) => mapRequest(d.id, d.data()));
      emitMerged();
    },
    (error) => {
      onError(error.message);
      handleFirestoreError(error, OperationType.LIST, REQUESTS_COLLECTION);
    }
  );

  return () => {
    unsubDonor();
    unsubRequester();
  };
}

export async function createListingDoc(
  user: User,
  listing: MedicineListing
): Promise<string> {
  const docId = sanitizeId(`med_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const path = `${LISTINGS_COLLECTION}/${docId}`;
  const docRef = doc(db, LISTINGS_COLLECTION, docId);

  const payload: Record<string, unknown> = {
    donorUid: user.uid,
    name: clampString(listing.name, 120),
    genericName: clampString(listing.genericName || listing.name, 160),
    strength: clampString(listing.strength, 60),
    form: listing.form,
    category: listing.category,
    originalIllness: clampString(listing.originalIllness, 200),
    quantityPurchased: Math.max(1, Math.min(100000, Math.round(listing.quantityPurchased))),
    quantityAvailable: Math.max(
      1,
      Math.min(Math.round(listing.quantityPurchased), Math.round(listing.quantityAvailable))
    ),
    unitLabel: clampString(listing.unitLabel, 30),
    expiryDate: listing.expiryDate,
    expiryTimestamp: buildExpiryTimestamp(listing.expiryDate),
    lotNumber: sanitizeLot(listing.lotNumber),
    manufacturer: clampString(listing.manufacturer || 'Not specified', 120),
    storage: listing.storage,
    city: clampString(listing.city, 100),
    pickupWindow: clampString(listing.pickupWindow || 'By appointment', 100),
    donorName: clampString(listing.donorName || user.displayName || 'Community Donor', 100),
    donorType: listing.donorType,
    preferredRecipient: listing.preferredRecipient,
    prescriptionRequired: Boolean(listing.prescriptionRequired),
    sealedConfirmed: true,
    storageConfirmed: true,
    labelLegibleConfirmed: true,
    notes: clampString(listing.notes || '', 1000),
    status: 'Available',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (listing.imageUrl) {
    payload.imageUrl = clampString(listing.imageUrl, 300);
  }
  if (listing.salts) {
    payload.salts = clampString(listing.salts, 260);
  }
  if (typeof listing.ocrScanned === 'boolean') {
    payload.ocrScanned = listing.ocrScanned;
  }
  if (listing.ocrExtractedExpiry) {
    payload.ocrExtractedExpiry = clampString(listing.ocrExtractedExpiry, 10);
  }
  if (listing.anomalyLevel) {
    payload.anomalyLevel = listing.anomalyLevel;
  }
  if (Array.isArray(listing.anomalyFlags) && listing.anomalyFlags.length > 0) {
    payload.anomalyFlags = listing.anomalyFlags
      .map((f) => clampString(String(f), 200))
      .slice(0, 8);
  }

  try {
    await setDoc(docRef, payload);
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function seedStarterListings(user: User): Promise<number> {
  const starters = buildSeedListings().slice(0, 6);
  const batch = writeBatch(db);

  for (const item of starters) {
    const docId = sanitizeId(item.id);
    const ref = doc(db, LISTINGS_COLLECTION, docId);
    batch.set(ref, {
      donorUid: user.uid,
      name: clampString(item.name, 120),
      genericName: clampString(item.genericName, 160),
      strength: clampString(item.strength, 60),
      form: item.form,
      category: item.category,
      originalIllness: clampString(item.originalIllness, 200),
      quantityPurchased: item.quantityPurchased,
      quantityAvailable: item.quantityAvailable,
      unitLabel: clampString(item.unitLabel, 30),
      expiryDate: item.expiryDate,
      expiryTimestamp: buildExpiryTimestamp(item.expiryDate),
      lotNumber: sanitizeLot(item.lotNumber),
      manufacturer: clampString(item.manufacturer, 120),
      storage: item.storage,
      city: clampString(item.city, 100),
      pickupWindow: clampString(item.pickupWindow, 100),
      donorName: clampString(item.donorName, 100),
      donorType: item.donorType,
      preferredRecipient: item.preferredRecipient,
      prescriptionRequired: item.prescriptionRequired,
      sealedConfirmed: true,
      storageConfirmed: true,
      labelLegibleConfirmed: true,
      notes: clampString(item.notes, 1000),
      ...(item.imageUrl ? { imageUrl: clampString(item.imageUrl, 300) } : {}),
      status: 'Available',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return starters.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, LISTINGS_COLLECTION);
  }
}

export async function createRequestDoc(
  user: User,
  listing: MedicineListing,
  payload: Omit<DonationRequest, 'id' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  if (!listing.donorUid) {
    throw new Error('Listing donor information is missing.');
  }
  const docId = sanitizeId(`req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const path = `${REQUESTS_COLLECTION}/${docId}`;
  const ref = doc(db, REQUESTS_COLLECTION, docId);

  try {
    await setDoc(ref, {
      listingId: listing.id,
      donorUid: listing.donorUid,
      requesterUid: user.uid,
      listingName: clampString(listing.name, 120),
      listingStrength: clampString(listing.strength, 60),
      unitLabel: clampString(listing.unitLabel, 30),
      quantityRequested: Math.max(1, Math.min(listing.quantityAvailable, Math.round(payload.quantityRequested))),
      recipientName: clampString(payload.recipientName, 120),
      recipientType: payload.recipientType,
      organizationId: clampString(payload.organizationId || '', 60),
      contactInfo: clampString(payload.contactInfo, 160),
      urgency: payload.urgency,
      reason: clampString(payload.reason, 1000),
      ...(payload.rxVerificationStatus
        ? { rxVerificationStatus: payload.rxVerificationStatus }
        : {}),
      ...(payload.rxSummary ? { rxSummary: clampString(payload.rxSummary, 500) } : {}),
      ...(payload.anomalyLevel ? { anomalyLevel: payload.anomalyLevel } : {}),
      ...(Array.isArray(payload.anomalyFlags) && payload.anomalyFlags.length > 0
        ? {
            anomalyFlags: payload.anomalyFlags
              .map((f) => clampString(String(f), 200))
              .slice(0, 8),
          }
        : {}),
      status: 'Pending Review',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Atomically approves a request and deducts quantityAvailable on its parent listing
 * to satisfy the getAfter() invariant in firestore.rules.
 */
export async function approveRequestAtomic(
  request: DonationRequest,
  listing: MedicineListing
): Promise<void> {
  const updatedQty = listing.quantityAvailable - request.quantityRequested;
  if (updatedQty < 0) {
    throw new Error('Not enough remaining units in this lot to approve the request.');
  }
  const nextListingStatus = updatedQty === 0 ? 'Fully Allocated' : listing.status;

  const batch = writeBatch(db);
  batch.update(doc(db, LISTINGS_COLLECTION, listing.id), {
    quantityAvailable: updatedQty,
    status: nextListingStatus,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, REQUESTS_COLLECTION, request.id), {
    status: 'Approved',
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${REQUESTS_COLLECTION}/${request.id}`);
  }
}

export async function updateRequestStatus(
  requestId: string,
  status: Extract<RequestStatus, 'Declined' | 'Handed Off'>
): Promise<void> {
  const path = `${REQUESTS_COLLECTION}/${requestId}`;
  try {
    await updateDoc(doc(db, REQUESTS_COLLECTION, requestId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleListingStatus(listing: MedicineListing): Promise<void> {
  const nextStatus = listing.status === 'Paused' ? 'Available' : 'Paused';
  const path = `${LISTINGS_COLLECTION}/${listing.id}`;
  try {
    await updateDoc(doc(db, LISTINGS_COLLECTION, listing.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteListingDoc(listingId: string): Promise<void> {
  const path = `${LISTINGS_COLLECTION}/${listingId}`;
  try {
    await deleteDoc(doc(db, LISTINGS_COLLECTION, listingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteRequestDoc(requestId: string): Promise<void> {
  const path = `${REQUESTS_COLLECTION}/${requestId}`;
  try {
    await deleteDoc(doc(db, REQUESTS_COLLECTION, requestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
