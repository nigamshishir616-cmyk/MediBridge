import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  DonationRequest,
  DosageForm,
  HandoffMethod,
  MedicineCategory,
  MedicineListing,
  RequestStatus,
} from '../types';
import { CATEGORY_IMAGES, buildSeedListings } from '../data/seedData';
import { db, handleFirestoreError, OperationType } from '../firebase';

const ALLOWED_HANDOFF_OPTIONS: HandoffMethod[] = [
  'Hospital Pickup',
  'Donor Drop-off',
  'Community Pharmacy Hub',
];

function clampStr(value: string | undefined, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

function isoDateToTimestamp(isoDate: string): Timestamp {
  const safe = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : '2099-01-01';
  return Timestamp.fromDate(new Date(`${safe}T23:59:59Z`));
}

function timestampToIso(value: unknown, fallback = new Date().toISOString()): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return fallback;
}

function imageForFormOrCategory(form: DosageForm, category: MedicineCategory): string {
  if (form === 'Inhaler' || category === 'Respiratory') return CATEGORY_IMAGES.inhaler;
  if (form === 'Liquid Bottle' || category === 'Chronic Care' || category === 'IV & Hydration') {
    return CATEGORY_IMAGES.bottles;
  }
  if (form === 'Test Strips Box' || category === 'Diabetes') return CATEGORY_IMAGES.boxes;
  return CATEGORY_IMAGES.blisters;
}

function sanitizeId(raw: string, prefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 80);
  return cleaned.length >= 2 ? cleaned : `${prefix}-${Date.now()}`;
}

export function generatePickupCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `MB-${out}`;
}

function mapDocToListing(id: string, data: Record<string, unknown>): MedicineListing {
  const form = (data.form as DosageForm) || 'Tablets';
  const category = (data.category as MedicineCategory) || 'Pain & Fever';
  const rawImage = typeof data.imageUrl === 'string' ? data.imageUrl : '';
  const safeImage =
    rawImage.startsWith('http://') ||
    rawImage.startsWith('https://') ||
    rawImage.startsWith('/')
      ? rawImage
      : imageForFormOrCategory(form, category);

  const rawHandoff = Array.isArray(data.handoffOptions)
    ? data.handoffOptions.filter((v): v is HandoffMethod =>
        ALLOWED_HANDOFF_OPTIONS.includes(v as HandoffMethod)
      )
    : undefined;

  return {
    id,
    name: String(data.name ?? ''),
    genericName: String(data.genericName ?? ''),
    salts: typeof data.salts === 'string' ? data.salts : undefined,
    strength: String(data.strength ?? ''),
    form,
    category,
    originalIllness: String(data.originalIllness ?? ''),
    quantityPurchased: Number(data.quantityPurchased ?? 0),
    quantityAvailable: Number(data.quantityAvailable ?? 0),
    unitLabel: String(data.unitLabel ?? 'units'),
    expiryDate: String(data.expiryDate ?? ''),
    lotNumber: String(data.lotNumber ?? ''),
    manufacturer: String(data.manufacturer ?? ''),
    storage: (data.storage as MedicineListing['storage']) || 'Room Temperature (15–25°C)',
    city: String(data.city ?? ''),
    pickupWindow: String(data.pickupWindow ?? ''),
    pickupAddress: typeof data.pickupAddress === 'string' ? data.pickupAddress : undefined,
    handoffOptions: rawHandoff && rawHandoff.length > 0 ? rawHandoff : undefined,
    donorName: String(data.donorName ?? ''),
    donorType: (data.donorType as MedicineListing['donorType']) || 'Individual',
    donorUid: typeof data.donorUid === 'string' ? data.donorUid : undefined,
    preferredRecipient:
      (data.preferredRecipient as MedicineListing['preferredRecipient']) || 'Anyone in Need',
    prescriptionRequired: Boolean(data.prescriptionRequired),
    sealedConfirmed: Boolean(data.sealedConfirmed),
    storageConfirmed: Boolean(data.storageConfirmed),
    labelLegibleConfirmed: Boolean(data.labelLegibleConfirmed),
    notes: String(data.notes ?? ''),
    imageUrl: safeImage,
    ocrScanned: typeof data.ocrScanned === 'boolean' ? data.ocrScanned : undefined,
    ocrExtractedExpiry:
      typeof data.ocrExtractedExpiry === 'string' ? data.ocrExtractedExpiry : undefined,
    anomalyLevel: data.anomalyLevel as MedicineListing['anomalyLevel'],
    anomalyFlags: Array.isArray(data.anomalyFlags)
      ? data.anomalyFlags.filter((f): f is string => typeof f === 'string')
      : undefined,
    status: (data.status as MedicineListing['status']) || 'Available',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: data.updatedAt ? timestampToIso(data.updatedAt) : undefined,
  };
}

function mapDocToRequest(id: string, data: Record<string, unknown>): DonationRequest {
  return {
    id,
    listingId: String(data.listingId ?? ''),
    donorUid: typeof data.donorUid === 'string' ? data.donorUid : undefined,
    requesterUid: typeof data.requesterUid === 'string' ? data.requesterUid : undefined,
    listingName: String(data.listingName ?? ''),
    listingStrength: String(data.listingStrength ?? ''),
    unitLabel: String(data.unitLabel ?? 'units'),
    quantityRequested: Number(data.quantityRequested ?? 0),
    recipientName: String(data.recipientName ?? ''),
    recipientType: (data.recipientType as DonationRequest['recipientType']) || 'Community Clinic',
    organizationId: String(data.organizationId ?? ''),
    contactInfo: String(data.contactInfo ?? ''),
    urgency: (data.urgency as DonationRequest['urgency']) || 'Routine',
    reason: String(data.reason ?? ''),
    handoffMethod: data.handoffMethod as HandoffMethod | undefined,
    preferredPickupDate:
      typeof data.preferredPickupDate === 'string' ? data.preferredPickupDate : undefined,
    preferredPickupSlot:
      typeof data.preferredPickupSlot === 'string' ? data.preferredPickupSlot : undefined,
    pickupLocationNote:
      typeof data.pickupLocationNote === 'string' ? data.pickupLocationNote : undefined,
    pickupCode: typeof data.pickupCode === 'string' ? data.pickupCode : undefined,
    rxVerificationStatus: data.rxVerificationStatus as DonationRequest['rxVerificationStatus'],
    rxSummary: typeof data.rxSummary === 'string' ? data.rxSummary : undefined,
    anomalyLevel: data.anomalyLevel as DonationRequest['anomalyLevel'],
    anomalyFlags: Array.isArray(data.anomalyFlags)
      ? data.anomalyFlags.filter((f): f is string => typeof f === 'string')
      : undefined,
    status: (data.status as RequestStatus) || 'Pending Review',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function buildListingWritePayload(
  listing: MedicineListing,
  donorUid: string
): Record<string, unknown> {
  const safeQtyPurchased = Math.max(1, Math.min(1000000, Math.round(listing.quantityPurchased)));
  const safeQtyAvailable = Math.max(
    1,
    Math.min(safeQtyPurchased, Math.round(listing.quantityAvailable))
  );

  const payload: Record<string, unknown> = {
    name: clampStr(listing.name, 140),
    genericName: clampStr(listing.genericName || listing.name, 160),
    strength: clampStr(listing.strength, 60),
    form: listing.form,
    category: listing.category,
    originalIllness: clampStr(listing.originalIllness, 200),
    quantityPurchased: safeQtyPurchased,
    quantityAvailable: safeQtyAvailable,
    unitLabel: clampStr(listing.unitLabel, 30),
    expiryDate: clampStr(listing.expiryDate, 10),
    expiryTimestamp: isoDateToTimestamp(listing.expiryDate),
    lotNumber: clampStr(listing.lotNumber.toUpperCase(), 60),
    manufacturer: clampStr(listing.manufacturer || 'Not specified', 120),
    storage: listing.storage,
    city: clampStr(listing.city, 100),
    pickupWindow: clampStr(listing.pickupWindow || 'By appointment', 120),
    donorName: clampStr(listing.donorName, 100),
    donorType: listing.donorType,
    donorUid,
    preferredRecipient: listing.preferredRecipient,
    prescriptionRequired: Boolean(listing.prescriptionRequired),
    sealedConfirmed: Boolean(listing.sealedConfirmed),
    storageConfirmed: Boolean(listing.storageConfirmed),
    labelLegibleConfirmed: Boolean(listing.labelLegibleConfirmed),
    notes: clampStr(listing.notes, 1000),
    status: 'Available',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (listing.salts && listing.salts.trim().length > 0) {
    payload.salts = clampStr(listing.salts, 260);
  }
  if (listing.pickupAddress && listing.pickupAddress.trim().length > 0) {
    payload.pickupAddress = clampStr(listing.pickupAddress, 200);
  }
  if (listing.handoffOptions && listing.handoffOptions.length > 0) {
    const validOptions = Array.from(
      new Set(
        listing.handoffOptions.filter((opt) => ALLOWED_HANDOFF_OPTIONS.includes(opt))
      )
    ).slice(0, 3);
    if (validOptions.length > 0) {
      payload.handoffOptions = validOptions;
    }
  }
  // Never store base64 blobs in Firestore; only store short safe URLs if <= 400 chars
  if (
    listing.imageUrl &&
    listing.imageUrl.length <= 400 &&
    !listing.imageUrl.startsWith('data:')
  ) {
    payload.imageUrl = listing.imageUrl;
  }
  if (typeof listing.ocrScanned === 'boolean') {
    payload.ocrScanned = listing.ocrScanned;
  }
  if (listing.ocrExtractedExpiry && listing.ocrExtractedExpiry.trim().length > 0) {
    payload.ocrExtractedExpiry = clampStr(listing.ocrExtractedExpiry, 20);
  }
  if (listing.anomalyLevel) {
    payload.anomalyLevel = listing.anomalyLevel;
  }
  if (listing.anomalyFlags && listing.anomalyFlags.length > 0) {
    payload.anomalyFlags = listing.anomalyFlags
      .slice(0, 10)
      .map((f) => clampStr(f, 240));
  }

  return payload;
}

export function subscribeListings(
  currentUid: string | null,
  onUpdate: (listings: MedicineListing[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const publicMap = new Map<string, MedicineListing>();
  const ownMap = new Map<string, MedicineListing>();

  const emit = () => {
    const merged = new Map<string, MedicineListing>(publicMap);
    ownMap.forEach((item, id) => merged.set(id, item));
    const list = Array.from(merged.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    onUpdate(list);
  };

  const publicQuery = query(
    collection(db, 'listings'),
    where('status', 'in', ['Available', 'Fully Allocated']),
    limit(100)
  );

  const unsubPublic = onSnapshot(
    publicQuery,
    (snapshot) => {
      publicMap.clear();
      snapshot.forEach((docSnap) => {
        publicMap.set(docSnap.id, mapDocToListing(docSnap.id, docSnap.data()));
      });
      emit();
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, 'listings');
      } catch {
        // Already logged cleanly
      }
    }
  );

  let unsubOwn: (() => void) | null = null;
  if (currentUid) {
    const ownQuery = query(
      collection(db, 'listings'),
      where('donorUid', '==', currentUid),
      limit(50)
    );
    unsubOwn = onSnapshot(
      ownQuery,
      (snapshot) => {
        ownMap.clear();
        snapshot.forEach((docSnap) => {
          ownMap.set(docSnap.id, mapDocToListing(docSnap.id, docSnap.data()));
        });
        emit();
      },
      (error) => {
        if (onError) onError(error);
        try {
          handleFirestoreError(error, OperationType.LIST, 'listings');
        } catch {
          // Already logged cleanly
        }
      }
    );
  }

  return () => {
    unsubPublic();
    if (unsubOwn) unsubOwn();
  };
}

export function subscribeUserRequests(
  uid: string,
  onUpdate: (requests: DonationRequest[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const donorMap = new Map<string, DonationRequest>();
  const requesterMap = new Map<string, DonationRequest>();

  const emit = () => {
    const merged = new Map<string, DonationRequest>(donorMap);
    requesterMap.forEach((req, id) => merged.set(id, req));
    const list = Array.from(merged.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    onUpdate(list);
  };

  const donorQuery = query(
    collection(db, 'donationRequests'),
    where('donorUid', '==', uid),
    limit(100)
  );
  const requesterQuery = query(
    collection(db, 'donationRequests'),
    where('requesterUid', '==', uid),
    limit(100)
  );

  const unsubDonor = onSnapshot(
    donorQuery,
    (snapshot) => {
      donorMap.clear();
      snapshot.forEach((docSnap) => {
        donorMap.set(docSnap.id, mapDocToRequest(docSnap.id, docSnap.data()));
      });
      emit();
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, 'donationRequests');
      } catch {
        // Already logged cleanly
      }
    }
  );

  const unsubRequester = onSnapshot(
    requesterQuery,
    (snapshot) => {
      requesterMap.clear();
      snapshot.forEach((docSnap) => {
        requesterMap.set(docSnap.id, mapDocToRequest(docSnap.id, docSnap.data()));
      });
      emit();
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, 'donationRequests');
      } catch {
        // Already logged cleanly
      }
    }
  );

  return () => {
    unsubDonor();
    unsubRequester();
  };
}

export async function createListingInFirestore(
  user: User,
  listing: MedicineListing
): Promise<MedicineListing> {
  const id = sanitizeId(
    listing.id && !listing.id.startsWith('draft')
      ? `${listing.id}-${Math.random().toString(36).slice(2, 6)}`
      : `lot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    'lot'
  );
  const path = `listings/${id}`;
  const payload = buildListingWritePayload(listing, user.uid);
  try {
    await setDoc(doc(db, 'listings', id), payload);
    const nowIso = new Date().toISOString();
    return {
      ...listing,
      id,
      donorUid: user.uid,
      status: 'Available',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function seedStarterListings(user: User): Promise<number> {
  const starters = buildSeedListings();
  const batch = writeBatch(db);
  for (const item of starters) {
    const id = sanitizeId(`${item.id}-${user.uid.slice(0, 6)}`, 'seed');
    const payload = buildListingWritePayload(
      {
        ...item,
        handoffOptions: item.handoffOptions ?? ['Hospital Pickup', 'Donor Drop-off'],
      },
      user.uid
    );
    batch.set(doc(db, 'listings', id), payload);
  }
  try {
    await batch.commit();
    return starters.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'listings');
  }
}

export async function toggleListingStatusInFirestore(
  listing: MedicineListing
): Promise<void> {
  if (listing.status === 'Fully Allocated') return;
  const nextStatus: MedicineListing['status'] =
    listing.status === 'Available' ? 'Paused' : 'Available';
  const path = `listings/${listing.id}`;
  try {
    await updateDoc(doc(db, 'listings', listing.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteListingInFirestore(listingId: string): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await deleteDoc(doc(db, 'listings', listingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createRequestInFirestore(
  user: User,
  listing: MedicineListing,
  payload: Omit<DonationRequest, 'id' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<DonationRequest> {
  if (!listing.donorUid) {
    throw new Error('This listing does not have an assigned donor account.');
  }
  const id = sanitizeId(`req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'req');
  const path = `donationRequests/${id}`;
  const pickupCode =
    payload.pickupCode && /^MB-[A-Z0-9]{4}$/.test(payload.pickupCode)
      ? payload.pickupCode
      : generatePickupCode();

  const docData: Record<string, unknown> = {
    listingId: listing.id,
    donorUid: listing.donorUid,
    requesterUid: user.uid,
    listingName: clampStr(listing.name, 140),
    listingStrength: clampStr(listing.strength, 60),
    unitLabel: clampStr(listing.unitLabel, 30),
    quantityRequested: Math.max(
      1,
      Math.min(listing.quantityAvailable, Math.round(payload.quantityRequested))
    ),
    recipientName: clampStr(payload.recipientName, 120),
    recipientType: payload.recipientType,
    organizationId: clampStr(payload.organizationId, 80),
    contactInfo: clampStr(payload.contactInfo, 160),
    urgency: payload.urgency,
    reason: clampStr(payload.reason, 1000),
    pickupCode,
    status: 'Pending Review',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (payload.handoffMethod && ALLOWED_HANDOFF_OPTIONS.includes(payload.handoffMethod)) {
    docData.handoffMethod = payload.handoffMethod;
  }
  if (
    payload.preferredPickupDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.preferredPickupDate)
  ) {
    docData.preferredPickupDate = payload.preferredPickupDate;
  }
  if (payload.preferredPickupSlot && payload.preferredPickupSlot.trim().length > 0) {
    docData.preferredPickupSlot = clampStr(payload.preferredPickupSlot, 60);
  }
  if (payload.pickupLocationNote && payload.pickupLocationNote.trim().length > 0) {
    docData.pickupLocationNote = clampStr(payload.pickupLocationNote, 200);
  }
  if (payload.rxVerificationStatus) {
    docData.rxVerificationStatus = payload.rxVerificationStatus;
  }
  if (payload.rxSummary && payload.rxSummary.trim().length > 0) {
    docData.rxSummary = clampStr(payload.rxSummary, 500);
  }
  if (payload.anomalyLevel) {
    docData.anomalyLevel = payload.anomalyLevel;
  }
  if (payload.anomalyFlags && payload.anomalyFlags.length > 0) {
    docData.anomalyFlags = payload.anomalyFlags
      .slice(0, 10)
      .map((f) => clampStr(f, 240));
  }

  try {
    await setDoc(doc(db, 'donationRequests', id), docData);
    const nowIso = new Date().toISOString();
    return {
      ...payload,
      id,
      donorUid: listing.donorUid,
      requesterUid: user.uid,
      pickupCode,
      status: 'Pending Review',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function approveRequestAtomically(
  request: DonationRequest,
  listing: MedicineListing
): Promise<void> {
  const nextQty = listing.quantityAvailable - request.quantityRequested;
  if (nextQty < 0) {
    throw new Error('Not enough remaining units in this lot to approve the request.');
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'listings', listing.id), {
    quantityAvailable: nextQty,
    status: nextQty === 0 ? 'Fully Allocated' : listing.status,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'donationRequests', request.id), {
    status: 'Approved',
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `donationRequests/${request.id}`);
  }
}

export async function updateRequestStatusInFirestore(
  requestId: string,
  status: 'Handed Off' | 'Declined'
): Promise<void> {
  const path = `donationRequests/${requestId}`;
  try {
    await updateDoc(doc(db, 'donationRequests', requestId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
