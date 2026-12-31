export type MedicineCategory =
  | 'Antibiotics'
  | 'Chronic Care'
  | 'Pain & Fever'
  | 'Respiratory'
  | 'Diabetes'
  | 'IV & Hydration'
  | 'Vitamins & Recovery';

export type DosageForm =
  | 'Tablets'
  | 'Capsules'
  | 'Liquid Bottle'
  | 'Inhaler'
  | 'Injection Vial'
  | 'Saline Bag'
  | 'Test Strips Box';

export type StorageCondition =
  | 'Room Temperature (15–25°C)'
  | 'Cool & Dry (<25°C)'
  | 'Refrigerated (2–8°C)';

export type DonorType = 'Individual' | 'Family Household' | 'Community Clinic' | 'Pharmacy Surplus';

export type RecipientPreference =
  | 'Anyone in Need'
  | 'Hospitals & Clinics Only'
  | 'NGOs & Relief Programs';

export type RecipientType = 'Hospital' | 'Community Clinic' | 'Health NGO' | 'Individual in Need';

export type RequestUrgency = 'Routine' | 'Urgent' | 'Critical';

export type RequestStatus = 'Pending Review' | 'Approved' | 'Handed Off' | 'Declined';

export type HandoffMethod =
  | 'Hospital Pickup'
  | 'Donor Drop-off'
  | 'Community Pharmacy Hub';

export type ValidityTier = 'long' | 'standard' | 'rejected';

export interface ValidityEvaluation {
  tier: ValidityTier;
  daysRemaining: number;
  monthsRemaining: number;
  label: string;
  shortLabel: string;
  eligible: boolean;
  reason: string;
}

export type AnomalyLevel = 'clean' | 'watch' | 'flagged';

export type RxVerificationStatus =
  | 'Verified'
  | 'Needs Review'
  | 'Flagged'
  | 'Not Required'
  | 'Not Provided';

export interface OcrMedicineResult {
  medicineName: string;
  genericSalts: string[];
  strength: string;
  dosageForm: DosageForm;
  category: MedicineCategory;
  expiryDate: string;
  rawExpiryText?: string;
  lotNumber: string;
  rawLotText?: string;
  manufacturer: string;
  storageInstruction: StorageCondition;
  prescriptionRequired: boolean;
  controlledSubstanceRisk: boolean;
  tamperOrDamageSignals: string[];
  unreadableFields?: string[];
  confidence: 'high' | 'medium' | 'low';
  summary: string;
  normalizedPreviewUrl?: string;
}

export interface RxVerificationResult {
  verified: boolean;
  verdict: 'Match Verified' | 'Needs Pharmacist Review' | 'Rejected / Mismatch';
  patientName: string;
  prescriberName: string;
  prescriptionDate: string;
  rawRxDateText?: string;
  medicationsDetected: string[];
  matchesRequestedMedicine: boolean;
  matchesStrength: boolean;
  isDateRecent: boolean;
  hasPrescriberDetails: boolean;
  anomalyFlags: string[];
  unreadableFields?: string[];
  explanation: string;
  normalizedPreviewUrl?: string;
}

export interface MedicineListing {
  id: string;
  name: string;
  genericName: string;
  salts?: string;
  strength: string;
  form: DosageForm;
  category: MedicineCategory;
  originalIllness: string;
  quantityPurchased: number;
  quantityAvailable: number;
  unitLabel: string;
  expiryDate: string; // YYYY-MM-DD
  lotNumber: string;
  manufacturer: string;
  storage: StorageCondition;
  city: string;
  pickupWindow: string;
  pickupAddress?: string;
  handoffOptions?: HandoffMethod[];
  donorName: string;
  donorType: DonorType;
  preferredRecipient: RecipientPreference;
  prescriptionRequired: boolean;
  sealedConfirmed: boolean;
  storageConfirmed: boolean;
  labelLegibleConfirmed: boolean;
  notes: string;
  imageUrl?: string;
  createdAt: string; // ISO
  updatedAt?: string;
  donorUid?: string;
  ocrScanned?: boolean;
  ocrExtractedExpiry?: string;
  anomalyLevel?: AnomalyLevel;
  anomalyFlags?: string[];
  status: 'Available' | 'Paused' | 'Fully Allocated';
  isUserCreated?: boolean;
}

export interface DonationRequest {
  id: string;
  listingId: string;
  donorUid?: string;
  requesterUid?: string;
  listingName: string;
  listingStrength: string;
  unitLabel: string;
  quantityRequested: number;
  recipientName: string;
  recipientType: RecipientType;
  organizationId: string;
  contactInfo: string;
  urgency: RequestUrgency;
  reason: string;
  rxVerificationStatus?: RxVerificationStatus;
  rxSummary?: string;
  anomalyLevel?: AnomalyLevel;
  anomalyFlags?: string[];
  status: RequestStatus;
  handoffMethod?: HandoffMethod;
  preferredPickupDate?: string;
  preferredPickupSlot?: string;
  pickupLocationNote?: string;
  pickupCode?: string;
  createdAt: string;
  updatedAt: string;
}

export type AppView = 'browse' | 'donate' | 'requests' | 'partners' | 'guidelines';
