import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  ScanLine,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type {
  DonorType,
  DosageForm,
  HandoffMethod,
  MedicineCategory,
  MedicineListing,
  OcrMedicineResult,
  RecipientPreference,
  StorageCondition,
} from '../types';
import { CATEGORY_IMAGES } from '../data/seedData';
import {
  compressImageForOcr,
  isSupportedOcrFile,
  OCR_ACCEPT_ATTRIBUTE,
} from '../utils/imageCompress';
import { detectListingAnomalies } from '../utils/anomaly';
import { postJson } from '../utils/apiClient';
import {
  addMonthsIso,
  evaluateExpiry,
  formatFullDate,
  getMinEligibleDateIso,
} from '../utils/validity';

interface DonateViewProps {
  isSignedIn: boolean;
  existingListings: MedicineListing[];
  defaultDonorName: string;
  onSignIn: () => void;
  onCreateListing: (listing: MedicineListing) => Promise<void>;
  onCancel: () => void;
}

const CATEGORIES: MedicineCategory[] = [
  'Antibiotics',
  'Chronic Care',
  'Pain & Fever',
  'Respiratory',
  'Diabetes',
  'IV & Hydration',
  'Vitamins & Recovery',
];

const FORMS: DosageForm[] = [
  'Tablets',
  'Capsules',
  'Liquid Bottle',
  'Inhaler',
  'Injection Vial',
  'Saline Bag',
  'Test Strips Box',
];

const STORAGE_OPTIONS: StorageCondition[] = [
  'Room Temperature (15–25°C)',
  'Cool & Dry (<25°C)',
  'Refrigerated (2–8°C)',
];

const DONOR_TYPES: DonorType[] = [
  'Individual',
  'Family Household',
  'Community Clinic',
  'Pharmacy Surplus',
];

const RECIPIENT_PREFS: RecipientPreference[] = [
  'Anyone in Need',
  'Hospitals & Clinics Only',
  'NGOs & Relief Programs',
];

const HANDOFF_OPTIONS: HandoffMethod[] = [
  'Hospital Pickup',
  'Donor Drop-off',
  'Community Pharmacy Hub',
];

function defaultUnitForForm(form: DosageForm): string {
  switch (form) {
    case 'Tablets':
      return 'tablets';
    case 'Capsules':
      return 'capsules';
    case 'Liquid Bottle':
      return 'bottles';
    case 'Inhaler':
      return 'inhalers';
    case 'Injection Vial':
      return 'vials';
    case 'Saline Bag':
      return 'bags';
    case 'Test Strips Box':
      return 'boxes';
  }
}

function imageForFormOrCategory(form: DosageForm, category: MedicineCategory): string {
  if (form === 'Inhaler' || category === 'Respiratory') return CATEGORY_IMAGES.inhaler;
  if (form === 'Liquid Bottle' || category === 'Chronic Care' || category === 'IV & Hydration') {
    return CATEGORY_IMAGES.bottles;
  }
  if (form === 'Test Strips Box' || category === 'Diabetes') return CATEGORY_IMAGES.boxes;
  return CATEGORY_IMAGES.blisters;
}

export const DonateView: React.FC<DonateViewProps> = ({
  isSignedIn,
  existingListings,
  defaultDonorName,
  onSignIn,
  onCreateListing,
  onCancel,
}) => {
  const minEligibleIso = useMemo(() => getMinEligibleDateIso(), []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [salts, setSalts] = useState('');
  const [strength, setStrength] = useState('');
  const [form, setForm] = useState<DosageForm>('Tablets');
  const [category, setCategory] = useState<MedicineCategory>('Chronic Care');
  const [originalIllness, setOriginalIllness] = useState('');
  const [quantityPurchased, setQuantityPurchased] = useState<number>(200);
  const [quantityAvailable, setQuantityAvailable] = useState<number>(120);
  const [expiryDate, setExpiryDate] = useState<string>(addMonthsIso(14));
  const [lotNumber, setLotNumber] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [storage, setStorage] = useState<StorageCondition>('Room Temperature (15–25°C)');
  const [city, setCity] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [handoffOptions, setHandoffOptions] = useState<HandoffMethod[]>([
    'Hospital Pickup',
    'Donor Drop-off',
  ]);
  const [pickupWindow, setPickupWindow] = useState('Mon–Fri, 10:00–18:00');
  const [donorName, setDonorName] = useState(defaultDonorName);
  const [donorType, setDonorType] = useState<DonorType>('Individual');
  const [preferredRecipient, setPreferredRecipient] = useState<RecipientPreference>('Anyone in Need');
  const [prescriptionRequired, setPrescriptionRequired] = useState(true);
  const [notes, setNotes] = useState('');

  const [sealedConfirmed, setSealedConfirmed] = useState(false);
  const [storageConfirmed, setStorageConfirmed] = useState(false);
  const [labelLegibleConfirmed, setLabelLegibleConfirmed] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // OCR scan state
  const [scanPreview, setScanPreview] = useState<string | null>(null);
  const [scanFileName, setScanFileName] = useState('');
  const [scanIsPdf, setScanIsPdf] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [ocrResult, setOcrResult] = useState<OcrMedicineResult | null>(null);
  const [ocrExtractedExpiry, setOcrExtractedExpiry] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const validity = useMemo(() => evaluateExpiry(expiryDate), [expiryDate]);
  const unitLabel = defaultUnitForForm(form);
  const allChecksComplete = sealedConfirmed && storageConfirmed && labelLegibleConfirmed;

  // Live anomaly & abuse preview
  const draftAnomalies = useMemo(() => {
    const draft: MedicineListing = {
      id: 'draft-preview',
      name,
      genericName: genericName || name,
      salts,
      strength,
      form,
      category,
      originalIllness,
      quantityPurchased,
      quantityAvailable,
      unitLabel,
      expiryDate,
      lotNumber,
      manufacturer,
      storage,
      city,
      pickupAddress: pickupAddress.trim() || undefined,
      handoffOptions,
      pickupWindow,
      donorName,
      donorType,
      preferredRecipient,
      prescriptionRequired,
      sealedConfirmed,
      storageConfirmed,
      labelLegibleConfirmed,
      notes,
      ocrScanned: Boolean(ocrResult),
      ocrExtractedExpiry,
      createdAt: new Date().toISOString(),
      status: 'Available',
    };
    const extraSignals: string[] = [...(ocrResult?.tamperOrDamageSignals ?? [])];
    if (ocrResult?.controlledSubstanceRisk) {
      extraSignals.push('OCR flagged possible controlled substance packaging');
    }
    return detectListingAnomalies(draft, existingListings, extraSignals);
  }, [
    name,
    genericName,
    salts,
    strength,
    form,
    category,
    originalIllness,
    quantityPurchased,
    quantityAvailable,
    unitLabel,
    expiryDate,
    lotNumber,
    manufacturer,
    storage,
    city,
    pickupAddress,
    handoffOptions,
    pickupWindow,
    donorName,
    donorType,
    preferredRecipient,
    prescriptionRequired,
    sealedConfirmed,
    storageConfirmed,
    labelLegibleConfirmed,
    notes,
    ocrResult,
    ocrExtractedExpiry,
    existingListings,
  ]);

  const processOcrFile = async (file: File) => {
    if (!isSupportedOcrFile(file)) {
      setScanError(
        'Please upload a photo (JPG, PNG, WebP, HEIC, HEIF, AVIF, BMP, TIFF, GIF) or PDF under 20 MB.'
      );
      return;
    }
    setScanError('');
    setScanning(true);
    setOcrResult(null);
    setScanPreview(null);
    setScanFileName(file.name);
    setScanIsPdf(file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));

    try {
      const prepared = await compressImageForOcr(file);
      setScanPreview(prepared.previewUrl);
      setScanIsPdf(prepared.isPdf);

      const result = await postJson<OcrMedicineResult>('/api/ocr-medicine', {
        base64: prepared.base64,
        mimeType: prepared.mimeType,
      });
      setOcrResult(result);
      if (result.normalizedPreviewUrl) {
        setScanPreview(result.normalizedPreviewUrl);
      }

      if (result.medicineName) setName(result.medicineName);
      if (result.genericSalts?.length) {
        const joined = result.genericSalts.join(', ');
        setSalts(joined.slice(0, 260));
        setGenericName(joined.slice(0, 160));
      }
      if (result.strength) setStrength(result.strength);
      if (result.dosageForm && FORMS.includes(result.dosageForm)) setForm(result.dosageForm);
      if (result.category && CATEGORIES.includes(result.category)) setCategory(result.category);
      if (result.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(result.expiryDate)) {
        setExpiryDate(result.expiryDate);
        setOcrExtractedExpiry(result.expiryDate);
      }
      if (result.lotNumber) setLotNumber(result.lotNumber);
      if (result.manufacturer) setManufacturer(result.manufacturer);
      if (result.storageInstruction && STORAGE_OPTIONS.includes(result.storageInstruction)) {
        setStorage(result.storageInstruction);
      }
      if (typeof result.prescriptionRequired === 'boolean') {
        setPrescriptionRequired(result.prescriptionRequired);
      }
    } catch (err) {
      setScanPreview(null);
      setScanError(err instanceof Error ? err.message : 'Unable to complete OCR scan.');
    } finally {
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  const handleOcrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await processOcrFile(file);
  };

  const handleOcrDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processOcrFile(file);
  };

  const scrollToStep = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const step1Done = validity.eligible && lotNumber.trim().length >= 2;
  const step2Done = name.trim().length >= 2 && strength.trim().length >= 1 && originalIllness.trim().length >= 3 && quantityAvailable > 0 && quantityAvailable <= quantityPurchased;
  const step3Done = donorName.trim().length >= 2 && city.trim().length >= 2;
  const completedSteps = [step1Done, step2Done, step3Done, allChecksComplete].filter(Boolean).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!isSignedIn) {
      setFormError('Enable your local profile before publishing a medicine donation listing.');
      return;
    }
    if (!validity.eligible) {
      setFormError(
        `This medicine cannot be listed. Expiration must be at least 6 months from today (${formatFullDate(minEligibleIso)} or later).`
      );
      return;
    }
    if (ocrResult?.controlledSubstanceRisk) {
      setFormError('Controlled substances detected by OCR cannot be listed on MediBridge.');
      return;
    }
    if (name.trim().length < 2 || strength.trim().length < 1 || originalIllness.trim().length < 3) {
      setFormError('Complete the medicine name, strength, and original illness purpose.');
      return;
    }
    if (quantityPurchased < 1 || quantityAvailable < 1) {
      setFormError('Purchased and unused quantities must both be greater than zero.');
      return;
    }
    if (quantityAvailable > quantityPurchased) {
      setFormError('Unused quantity available cannot exceed the original bulk quantity purchased.');
      return;
    }
    if (lotNumber.trim().length < 2 || city.trim().length < 2 || donorName.trim().length < 2) {
      setFormError('Enter a valid lot/batch number, pickup city, and donor name.');
      return;
    }
    if (!allChecksComplete) {
      setFormError('Confirm all three packaging integrity and safety attestations before listing.');
      return;
    }

    const newListing: MedicineListing = {
      id: `med-${Date.now()}`,
      name: name.trim(),
      genericName: genericName.trim() || salts.trim() || name.trim(),
      salts: salts.trim() || undefined,
      strength: strength.trim(),
      form,
      category,
      originalIllness: originalIllness.trim(),
      quantityPurchased,
      quantityAvailable,
      unitLabel,
      expiryDate,
      lotNumber: lotNumber.trim().toUpperCase(),
      manufacturer: manufacturer.trim() || 'Not specified',
      storage,
      city: city.trim(),
      pickupAddress: pickupAddress.trim() || undefined,
      handoffOptions,
      pickupWindow: pickupWindow.trim() || 'By appointment',
      donorName: donorName.trim(),
      donorType,
      preferredRecipient,
      prescriptionRequired,
      sealedConfirmed,
      storageConfirmed,
      labelLegibleConfirmed,
      notes:
        notes.trim() ||
        `${quantityAvailable} unopened ${unitLabel} from a bulk purchase of ${quantityPurchased}. Stored carefully in original packaging.`,
      imageUrl: imageForFormOrCategory(form, category),
      createdAt: new Date().toISOString(),
      ocrScanned: Boolean(ocrResult),
      ocrExtractedExpiry: ocrExtractedExpiry || undefined,
      anomalyLevel: draftAnomalies.level,
      anomalyFlags: draftAnomalies.flags,
      status: 'Available',
      isUserCreated: true,
    };

    setSubmitting(true);
    try {
      await onCreateListing(newListing);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save listing locally.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isSignedIn) {
    return (
      <section className="max-w-[720px] mx-auto px-5 sm:px-8 py-16">
        <div className="bg-white border border-[#E0E6EA] rounded-lg p-8 sm:p-10 space-y-5 text-center">
          <ShieldCheck className="w-8 h-8 text-[#0F5C4D] mx-auto" strokeWidth={1.5} />
          <h1 className="font-display text-3xl font-medium text-[#0F1B24]">
            Sign in to list unused medicine
          </h1>
          <p className="text-sm sm:text-base text-[#465764] leading-relaxed max-w-md mx-auto">
            Enable your free local profile to run on-device OCR scans, save donation lots in this browser, track requests, and manage handoffs with zero account cost.
          </p>
          <div className="pt-2 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={onSignIn}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer"
            >
              Continue with Local Profile
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2.5 text-sm font-medium text-[#465764] hover:text-[#0F1B24] cursor-pointer"
            >
              Back to Browse
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1200px] mx-auto px-5 sm:px-8 py-10 lg:py-14">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[#0F5C4D]">
          New Donation Listing
        </p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-medium text-[#0F1B24] leading-tight">
          Scan & list unused bulk medicine
        </h1>
        <p className="mt-3 text-base text-[#465764] leading-relaxed">
          Upload a clear photo or PDF of the box or blister strip to auto-extract medicine name, active salts, strength, lot number, and expiry date with OCR.
        </p>
      </div>

      {/* Colorful fast-tap form section jump options */}
      <div
        role="group"
        aria-label="Jump to donation step"
        className="mt-7 flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
      >
        {[
          {
            id: 'step-expiry',
            label: '01 · Expiry & Lot',
            done: step1Done,
            idle: 'bg-[#FEF4E6] text-[#B45309] border-[#F8DAB0] hover:bg-[#FDE9CE]',
            doneClass: 'bg-[#D97706] text-white border-[#D97706] shadow-[0_3px_10px_rgba(217,119,6,0.2)]',
            dotIdle: 'bg-[#D97706]',
          },
          {
            id: 'step-details',
            label: '02 · Medicine & Qty',
            done: step2Done,
            idle: 'bg-[#EAF2FE] text-[#1D4ED8] border-[#C5DCFD] hover:bg-[#DCE9FE]',
            doneClass: 'bg-[#2563EB] text-white border-[#2563EB] shadow-[0_3px_10px_rgba(37,99,235,0.2)]',
            dotIdle: 'bg-[#2563EB]',
          },
          {
            id: 'step-handoff',
            label: '03 · Pickup Info',
            done: step3Done,
            idle: 'bg-[#F1EEFD] text-[#5B21B6] border-[#D8CFF8] hover:bg-[#E7E1FC]',
            doneClass: 'bg-[#6D28D9] text-white border-[#6D28D9] shadow-[0_3px_10px_rgba(109,40,217,0.2)]',
            dotIdle: 'bg-[#6D28D9]',
          },
          {
            id: 'step-safety',
            label: '04 · Safety Checks',
            done: allChecksComplete,
            idle: 'bg-[#E6F4F0] text-[#0F5C4D] border-[#BFE0D6] hover:bg-[#D7EDE6]',
            doneClass: 'bg-[#0F5C4D] text-white border-[#0F5C4D] shadow-[0_3px_10px_rgba(15,92,77,0.2)]',
            dotIdle: 'bg-[#0F5C4D]',
          },
        ].map((step) => (
          <button
            key={step.id}
            type="button"
            onClick={() => scrollToStep(step.id)}
            className={`fast-tap inline-flex items-center gap-2 min-h-[38px] px-3.5 py-2 text-xs font-semibold rounded-xl border whitespace-nowrap shrink-0 cursor-pointer ${
              step.done ? step.doneClass : step.idle
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                step.done ? 'bg-white' : step.dotIdle
              }`}
              aria-hidden="true"
            />
            <span>{step.label}</span>
          </button>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Form Column */}
        <form onSubmit={handleSubmit} className="lg:col-span-8 space-y-8">
          {/* Step 0: AI OCR Packaging Scanner (Drag & Drop + Camera + Gallery) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isDragging) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleOcrDrop}
            className={`rounded-2xl p-6 sm:p-8 space-y-5 border transition-all duration-150 ${
              isDragging
                ? 'bg-[#E8F2EF] border-[#0F5C4D] border-dashed shadow-[0_8px_24px_rgba(15,92,77,0.12)]'
                : 'bg-gradient-to-br from-white to-[#F4F9F7] border-[#0F5C4D]/25 shadow-[0_4px_16px_rgba(15,27,36,0.05)]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <span className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#0F5C4D] text-white shadow-[0_4px_12px_rgba(15,92,77,0.22)] shrink-0 mt-0.5">
                  <ScanLine className="w-5 h-5" strokeWidth={1.85} />
                </span>
                <div>
                  <h2 className="font-display text-xl font-medium text-[#0F1B24]">
                    AI OCR Packaging Scanner
                  </h2>
                  <p className="mt-1 text-sm text-[#465764]">
                    {isDragging
                      ? 'Drop photo or PDF here to extract medicine name, salts, and expiry.'
                      : 'Snap, upload, or drag any packaging photo or PDF to extract exact details.'}
                  </p>
                  <p className="mt-1 text-[11px] font-mono text-[#667785]">
                    Supports JPG, PNG, WebP, HEIC, HEIF, AVIF, BMP, TIFF, GIF &amp; PDF
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={OCR_ACCEPT_ATTRIBUTE}
                  capture="environment"
                  onChange={handleOcrFileChange}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept={OCR_ACCEPT_ATTRIBUTE}
                  onChange={handleOcrFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => fileInputRef.current?.click()}
                  className="fast-tap inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-xl shadow-[0_4px_12px_rgba(15,92,77,0.2)] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {scanning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Scanning...
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4" />
                      {ocrResult ? 'Rescan Camera' : 'Take Photo'}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => galleryInputRef.current?.click()}
                  className="fast-tap inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-[#0F1B24] bg-white border border-[#C9D3D9] hover:border-[#0F5C4D]/45 hover:bg-[#F7F8F9] rounded-xl shadow-[0_1px_4px_rgba(15,27,36,0.04)] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  Upload File
                </button>
              </div>
            </div>

            {scanError && (
              <div
                role="alert"
                className="p-3.5 bg-[#FDECEC] border border-[#991B1B]/25 rounded-md text-xs font-medium text-[#991B1B]"
              >
                {scanError}
              </div>
            )}

            {(scanning || scanPreview || scanFileName || ocrResult) && !scanError && (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 pt-2 border-t border-[#EDF1F3]">
                {scanPreview ? (
                  <div className="sm:col-span-4">
                    <div className="aspect-[4/3] rounded-md overflow-hidden bg-[#EDF1F3] border border-[#E0E6EA]">
                      <img
                        src={scanPreview}
                        alt="Uploaded medicine packaging for OCR scan"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                ) : scanFileName ? (
                  <div className="sm:col-span-4">
                    <div className="aspect-[4/3] rounded-md bg-[#F7F8F9] border border-[#E0E6EA] flex flex-col items-center justify-center p-3 text-center gap-1.5">
                      <FileText className="w-6 h-6 text-[#0F5C4D]" strokeWidth={1.6} />
                      <span className="text-xs font-medium text-[#0F1B24] break-all line-clamp-2">
                        {scanFileName}
                      </span>
                      <span className="text-[11px] text-[#667785]">
                        {scanIsPdf ? 'PDF document attached' : 'Image attached for conversion'}
                      </span>
                    </div>
                  </div>
                ) : null}

                <div className={scanPreview || scanFileName ? 'sm:col-span-8 space-y-3' : 'sm:col-span-12 space-y-3'}>
                  {scanning ? (
                    <p className="text-sm text-[#465764]">
                      Normalizing image format and reading medicine name, active salts, batch code, and expiration date...
                    </p>
                  ) : ocrResult ? (
                    <>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span
                          className={`font-semibold ${
                            ocrResult.controlledSubstanceRisk
                              ? 'text-[#991B1B]'
                              : ocrResult.tamperOrDamageSignals.length > 0 ||
                                  (ocrResult.unreadableFields?.length ?? 0) > 0
                                ? 'text-[#92400E]'
                                : 'text-[#0F5C4D]'
                          }`}
                        >
                          {ocrResult.controlledSubstanceRisk
                            ? 'Controlled substance risk detected'
                            : ocrResult.tamperOrDamageSignals.length > 0
                              ? 'OCR complete · Review alerts'
                              : (ocrResult.unreadableFields?.length ?? 0) > 0
                                ? 'OCR complete · Verify unclear fields'
                                : 'OCR extraction applied to form'}
                        </span>
                        <span aria-hidden="true" className="text-[#667785]">·</span>
                        <span className="text-[#667785] capitalize">
                          {ocrResult.confidence} confidence
                        </span>
                      </div>

                      <p className="text-sm text-[#465764] leading-relaxed">{ocrResult.summary}</p>

                      {ocrResult.genericSalts.length > 0 && (
                        <p className="text-xs text-[#0F1B24]">
                          <span className="text-[#667785]">Detected salts / drugs:</span>{' '}
                          <span className="font-mono">{ocrResult.genericSalts.join(', ')}</span>
                        </p>
                      )}

                      {(ocrResult.rawExpiryText || ocrResult.rawLotText) && (
                        <div className="p-2.5 bg-[#F7F8F9] border border-[#E0E6EA] rounded-md space-y-1 text-xs">
                          {ocrResult.rawExpiryText && (
                            <p className="text-[#0F1B24]">
                              <span className="text-[#667785]">Printed expiry:</span>{' '}
                              <span className="font-mono">&ldquo;{ocrResult.rawExpiryText}&rdquo;</span>
                              {ocrResult.expiryDate ? (
                                <span className="font-mono text-[#0F5C4D]">
                                  {' '}→ {ocrResult.expiryDate}
                                </span>
                              ) : null}
                            </p>
                          )}
                          {ocrResult.rawLotText && (
                            <p className="text-[#0F1B24]">
                              <span className="text-[#667785]">Printed lot:</span>{' '}
                              <span className="font-mono">&ldquo;{ocrResult.rawLotText}&rdquo;</span>
                            </p>
                          )}
                        </div>
                      )}

                      {ocrResult.unreadableFields && ocrResult.unreadableFields.length > 0 && (
                        <div className="p-3 bg-[#FEF6E7] border border-[#92400E]/25 rounded-md space-y-1">
                          <p className="text-xs font-semibold text-[#92400E]">
                            Could not clearly read: {ocrResult.unreadableFields.join(', ')}
                          </p>
                          <p className="text-xs text-[#465764]">
                            Please verify these fields manually or retake a sharper, glare-free photo.
                          </p>
                        </div>
                      )}

                      {ocrResult.tamperOrDamageSignals.length > 0 && (
                        <div className="p-3 bg-[#FEF6E7] border border-[#92400E]/25 rounded-md space-y-1">
                          <p className="text-xs font-semibold text-[#92400E]">
                            Packaging alerts
                          </p>
                          <ul className="text-xs text-[#465764] list-disc list-inside space-y-0.5">
                            {ocrResult.tamperOrDamageSignals.map((sig, i) => (
                              <li key={i}>{sig}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            )}
          </div>

          {/* Step 1: Expiration Gate */}
          <div id="step-expiry" className="scroll-mt-24 bg-white border border-[#E0E6EA] rounded-2xl shadow-[0_2px_10px_rgba(15,27,36,0.03)] p-6 sm:p-8 space-y-5">
            <div>
              <h2 className="font-display text-xl font-medium text-[#0F1B24]">
                01. Expiration & shelf-life verification
              </h2>
              <p className="mt-1 text-sm text-[#667785]">
                Earliest accepted expiration date is{' '}
                <span className="font-mono text-[#0F1B24] tabular-nums">
                  {formatFullDate(minEligibleIso)}
                </span>
                . Valid lots expiring soonest are prioritized first under FEFO.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label
                  htmlFor="donate-expiry"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Printed expiration date *
                </label>
                <input
                  id="donate-expiry"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>

              <div>
                <label
                  htmlFor="donate-lot"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Batch / Lot number *
                </label>
                <input
                  id="donate-lot"
                  type="text"
                  value={lotNumber}
                  onChange={(e) => setLotNumber(e.target.value)}
                  placeholder="e.g., LOT-2640B"
                  className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#667785]">Quick preset:</span>
              {[6, 12, 18, 24].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setExpiryDate(addMonthsIso(m))}
                  className="tap-feedback min-h-[34px] px-2.5 py-1 font-mono bg-[#EDF1F3] hover:bg-[#E0E6EA] text-[#0F1B24] rounded-sm cursor-pointer tabular-nums"
                >
                  +{m} mo
                </button>
              ))}
            </div>

            {/* Live Expiry Gate Outcome */}
            <div
              role="status"
              className={`rounded-md p-4 flex items-start gap-3 border ${
                validity.tier === 'long'
                  ? 'bg-[#E8F2EF] border-[#0F5C4D]/25 text-[#0F1B24]'
                  : validity.tier === 'standard'
                    ? 'bg-[#FEF6E7] border-[#92400E]/25 text-[#0F1B24]'
                    : 'bg-[#FDECEC] border-[#991B1B]/25 text-[#0F1B24]'
              }`}
            >
              {validity.eligible ? (
                <CheckCircle2
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    validity.tier === 'long' ? 'text-[#0F5C4D]' : 'text-[#92400E]'
                  }`}
                />
              ) : (
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#991B1B]" />
              )}
              <div>
                <p
                  className={`text-sm font-semibold ${
                    validity.tier === 'long'
                      ? 'text-[#0F5C4D]'
                      : validity.tier === 'standard'
                        ? 'text-[#92400E]'
                        : 'text-[#991B1B]'
                  }`}
                >
                  {validity.label}
                </p>
                <p className="mt-1 text-xs text-[#465764] leading-relaxed">
                  {validity.reason}
                </p>
              </div>
            </div>
          </div>

          {/* Step 2: Medicine & Bulk Purchase Details */}
          <div id="step-details" className="scroll-mt-24 bg-white border border-[#E0E6EA] rounded-2xl shadow-[0_2px_10px_rgba(15,27,36,0.03)] p-6 sm:p-8 space-y-5">
            <h2 className="font-display text-xl font-medium text-[#0F1B24]">
              02. Medicine details, salts & unused quantity
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="donate-name"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Medicine / brand name *
                </label>
                <input
                  id="donate-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Metformin ER"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>

              <div>
                <label
                  htmlFor="donate-generic"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Generic name
                </label>
                <input
                  id="donate-generic"
                  type="text"
                  value={genericName}
                  onChange={(e) => setGenericName(e.target.value)}
                  placeholder="e.g., Metformin Hydrochloride"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="donate-salts"
                className="block text-xs font-medium text-[#0F1B24] mb-1.5"
              >
                Active salts / drug composition
              </label>
              <input
                id="donate-salts"
                type="text"
                value={salts}
                onChange={(e) => setSalts(e.target.value)}
                placeholder="Auto-filled by OCR (e.g., Amoxicillin 500 mg, Clavulanic Acid 125 mg)"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="donate-strength"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Strength *
                </label>
                <input
                  id="donate-strength"
                  type="text"
                  value={strength}
                  onChange={(e) => setStrength(e.target.value)}
                  placeholder="e.g., 500 mg"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>

              <div>
                <label
                  htmlFor="donate-form"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Dosage form
                </label>
                <select
                  id="donate-form"
                  value={form}
                  onChange={(e) => setForm(e.target.value as DosageForm)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                >
                  {FORMS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="donate-category"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Category
                </label>
                <select
                  id="donate-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MedicineCategory)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="donate-purchased"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Original bulk qty purchased ({unitLabel}) *
                </label>
                <input
                  id="donate-purchased"
                  type="number"
                  min={1}
                  value={quantityPurchased}
                  onChange={(e) => {
                    const next = Math.max(1, Number(e.target.value) || 1);
                    setQuantityPurchased(next);
                    if (quantityAvailable > next) setQuantityAvailable(next);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>

              <div>
                <label
                  htmlFor="donate-unused"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Unused sealed qty to donate ({unitLabel}) *
                </label>
                <input
                  id="donate-unused"
                  type="number"
                  min={1}
                  max={Math.max(1, quantityPurchased)}
                  value={quantityAvailable}
                  onChange={(e) => setQuantityAvailable(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>
            </div>

            <div className="p-3.5 bg-[#F7F8F9] rounded-md space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-[#667785]">Unused portion slider</span>
                <span className="font-mono font-medium text-[#0F5C4D] tabular-nums">
                  {quantityPurchased > 0
                    ? Math.round((Math.min(quantityAvailable, quantityPurchased) / quantityPurchased) * 100)
                    : 0}
                  % donated ({quantityAvailable} of {quantityPurchased})
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={Math.max(1, quantityPurchased)}
                value={Math.max(1, Math.min(Math.max(1, quantityPurchased), quantityAvailable || 1))}
                onChange={(e) => setQuantityAvailable(Number(e.target.value))}
                aria-label="Adjust unused quantity to donate"
                className="medibridge-slider w-full"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="donate-illness"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Original illness / bulk reason *
                </label>
                <input
                  id="donate-illness"
                  type="text"
                  value={originalIllness}
                  onChange={(e) => setOriginalIllness(e.target.value)}
                  placeholder="e.g., Post-surgery recovery pack"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>

              <div>
                <label
                  htmlFor="donate-mfr"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Manufacturer
                </label>
                <input
                  id="donate-mfr"
                  type="text"
                  value={manufacturer}
                  onChange={(e) => setManufacturer(e.target.value)}
                  placeholder="e.g., Sandoz / Teva / Pfizer"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <label
                  htmlFor="donate-storage"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Required storage condition
                </label>
                <select
                  id="donate-storage"
                  value={storage}
                  onChange={(e) => setStorage(e.target.value as StorageCondition)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                >
                  {STORAGE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2.5 pt-5 text-sm text-[#0F1B24] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={prescriptionRequired}
                  onChange={(e) => setPrescriptionRequired(e.target.checked)}
                  className="w-4 h-4 accent-[#0F5C4D] rounded"
                />
                <span>Prescription verification required</span>
              </label>
            </div>
          </div>

          {/* Step 3: Handoff & Donor Information */}
          <div id="step-handoff" className="scroll-mt-24 bg-white border border-[#E0E6EA] rounded-2xl shadow-[0_2px_10px_rgba(15,27,36,0.03)] p-6 sm:p-8 space-y-5">
            <h2 className="font-display text-xl font-medium text-[#0F1B24]">
              03. Handoff & recipient preference
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="donate-donor"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Donor name / household / clinic *
                </label>
                <input
                  id="donate-donor"
                  type="text"
                  value={donorName}
                  onChange={(e) => setDonorName(e.target.value)}
                  placeholder="e.g., Jordan Patel"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>

              <div>
                <label
                  htmlFor="donate-donor-type"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Donor type
                </label>
                <select
                  id="donate-donor-type"
                  value={donorType}
                  onChange={(e) => setDonorType(e.target.value as DonorType)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                >
                  {DONOR_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="donate-city"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  City / pickup area *
                </label>
                <input
                  id="donate-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g., Seattle, WA"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
              </div>

              <div>
                <label
                  htmlFor="donate-pref"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Preferred recipient
                </label>
                <select
                  id="donate-pref"
                  value={preferredRecipient}
                  onChange={(e) => setPreferredRecipient(e.target.value as RecipientPreference)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                >
                  {RECIPIENT_PREFS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="donate-window"
                className="block text-xs font-medium text-[#0F1B24] mb-1.5"
              >
                Pickup availability window
              </label>
              <input
                id="donate-window"
                type="text"
                value={pickupWindow}
                onChange={(e) => setPickupWindow(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
              />
            </div>

            <div className="space-y-3 pt-1">
              <div>
                <p className="block text-xs font-medium text-[#0F1B24] mb-1.5">
                  Physical handoff options
                </p>
                <div className="flex flex-wrap gap-2">
                  {HANDOFF_OPTIONS.map((option) => {
                    const selected = handoffOptions.includes(option);
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          setHandoffOptions((prev) => {
                            if (prev.includes(option)) {
                              return prev.length > 1
                                ? prev.filter((item) => item !== option)
                                : prev;
                            }
                            return [...prev, option];
                          });
                        }}
                        aria-pressed={selected}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#E8F2EF] border-[#0F5C4D] text-[#0F5C4D]'
                            : 'bg-white border-[#C9D3D9] text-[#465764] hover:border-[#0F5C4D]/60'
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] text-[#667785]">
                  Select at least one way hospitals, clinics, or recipients can collect this medicine in person.
                </p>
              </div>

              <div>
                <label
                  htmlFor="donate-pickup-address"
                  className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                >
                  Pickup point / landmark (optional)
                </label>
                <input
                  id="donate-pickup-address"
                  type="text"
                  value={pickupAddress}
                  onChange={(e) => setPickupAddress(e.target.value)}
                  placeholder="e.g., Main entrance lobby, City Central Library, or partner pharmacy desk"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
                <p className="mt-1 text-[11px] text-[#667785]">
                  Avoid sharing private home street addresses publicly; coordinate exact details after approval.
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="donate-notes"
                className="block text-xs font-medium text-[#0F1B24] mb-1.5"
              >
                Packaging notes (blister strips, boxes, storage history)
              </label>
              <textarea
                id="donate-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Describe how the unused portion is packaged (e.g., 12 unopened foil strips of 10 in original cartons)."
                className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
              />
            </div>
          </div>

          {/* Step 4: Safety Checklist */}
          <div id="step-safety" className="scroll-mt-24 bg-white border border-[#E0E6EA] rounded-2xl shadow-[0_2px_10px_rgba(15,27,36,0.03)] p-6 sm:p-8 space-y-4">
            <h2 className="font-display text-xl font-medium text-[#0F1B24]">
              04. Required safety attestations
            </h2>
            <p className="text-sm text-[#667785]">
              Confirm every item below to protect receiving hospitals, clinics, and patients.
            </p>

            <div className="space-y-3 pt-1">
              <label
                className={`tap-feedback flex items-start gap-3 p-3.5 rounded-md border text-sm text-[#0F1B24] cursor-pointer ${
                  sealedConfirmed
                    ? 'bg-[#E8F2EF]/60 border-[#0F5C4D]/35'
                    : 'bg-[#F7F8F9] border-[#E0E6EA] hover:border-[#C9D3D9]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={sealedConfirmed}
                  onChange={(e) => setSealedConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#0F5C4D] rounded shrink-0"
                />
                <span>
                  Every donated unit is factory-sealed inside original intact blisters, foil pouches, or unopened tamper-evident containers.
                </span>
              </label>

              <label
                className={`tap-feedback flex items-start gap-3 p-3.5 rounded-md border text-sm text-[#0F1B24] cursor-pointer ${
                  storageConfirmed
                    ? 'bg-[#E8F2EF]/60 border-[#0F5C4D]/35'
                    : 'bg-[#F7F8F9] border-[#E0E6EA] hover:border-[#C9D3D9]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={storageConfirmed}
                  onChange={(e) => setStorageConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#0F5C4D] rounded shrink-0"
                />
                <span>
                  The medicine has been stored continuously according to its manufacturer label (no heat, bathroom humidity, or broken cold-chain exposure).
                </span>
              </label>

              <label
                className={`tap-feedback flex items-start gap-3 p-3.5 rounded-md border text-sm text-[#0F1B24] cursor-pointer ${
                  labelLegibleConfirmed
                    ? 'bg-[#E8F2EF]/60 border-[#0F5C4D]/35'
                    : 'bg-[#F7F8F9] border-[#E0E6EA] hover:border-[#C9D3D9]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={labelLegibleConfirmed}
                  onChange={(e) => setLabelLegibleConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#0F5C4D] rounded shrink-0"
                />
                <span>
                  The medicine name, strength, batch/lot number, and expiration date are clearly legible on the original packaging, and this is not a controlled substance.
                </span>
              </label>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="p-4 bg-[#FDECEC] border border-[#991B1B]/25 rounded-md text-sm font-medium text-[#991B1B]"
            >
              {formError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={!validity.eligible || submitting || Boolean(ocrResult?.controlledSubstanceRisk)}
              className={`px-6 py-3 text-sm font-medium rounded-md transition-colors duration-150 ${
                validity.eligible && !submitting && !ocrResult?.controlledSubstanceRisk
                  ? 'bg-[#0F5C4D] hover:bg-[#0B463B] text-white cursor-pointer'
                  : 'bg-[#C9D3D9] text-[#465764] cursor-not-allowed'
              }`}
            >
              {submitting ? 'Publishing...' : 'Publish Donation Listing'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="px-5 py-3 text-sm font-medium text-[#465764] hover:text-[#0F1B24] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>

        {/* Sticky Sidebar: Live Readiness & Anomaly Screening */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
          <div className="bg-white border border-[#E0E6EA] rounded-2xl shadow-[0_4px_16px_rgba(15,27,36,0.05)] p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#0F5C4D]">
                <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
                <h3 className="text-sm font-semibold text-[#0F1B24]">
                  Listing Readiness
                </h3>
              </div>
              <span className="font-mono text-xs font-medium text-[#0F5C4D] tabular-nums">
                {completedSteps}/4
              </span>
            </div>

            <div className="h-1.5 w-full bg-[#EDF1F3] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F5C4D] rounded-full transition-all duration-300"
                style={{ width: `${(completedSteps / 4) * 100}%` }}
              />
            </div>

            <div className="space-y-1 text-xs">
              {[
                { id: 'step-expiry', label: '01. Expiry & lot', done: step1Done },
                { id: 'step-details', label: '02. Medicine & qty', done: step2Done },
                { id: 'step-handoff', label: '03. Pickup details', done: step3Done },
                { id: 'step-safety', label: '04. Safety checks', done: allChecksComplete },
              ].map((step) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => scrollToStep(step.id)}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-[#F7F8F9] transition-colors cursor-pointer text-left"
                >
                  <span className={step.done ? 'text-[#0F1B24] font-medium' : 'text-[#465764]'}>
                    {step.label}
                  </span>
                  <span className={step.done ? 'text-[#0F5C4D] font-medium' : 'text-[#667785]'}>
                    {step.done ? 'Done' : 'Pending'}
                  </span>
                </button>
              ))}
            </div>

            <dl className="divide-y divide-[#EDF1F3] text-xs">
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#667785]">OCR scan</dt>
                <dd className="font-medium text-[#0F1B24]">
                  {ocrResult ? 'Applied' : 'Optional'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#667785]">Remaining validity</dt>
                <dd
                  className={`font-mono font-medium tabular-nums ${
                    validity.tier === 'long'
                      ? 'text-[#0F5C4D]'
                      : validity.tier === 'standard'
                        ? 'text-[#92400E]'
                        : 'text-[#991B1B]'
                  }`}
                >
                  {validity.shortLabel}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#667785]">Unused portion</dt>
                <dd className="font-mono text-[#0F1B24] tabular-nums">
                  {quantityAvailable} / {quantityPurchased} {unitLabel}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#667785]">Safety checks</dt>
                <dd className="font-mono text-[#0F1B24] tabular-nums">
                  {[sealedConfirmed, storageConfirmed, labelLegibleConfirmed].filter(Boolean).length} / 3
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#667785]">Anomaly check</dt>
                <dd
                  className={`font-medium capitalize ${
                    draftAnomalies.level === 'flagged'
                      ? 'text-[#991B1B]'
                      : draftAnomalies.level === 'watch'
                        ? 'text-[#92400E]'
                        : 'text-[#0F5C4D]'
                  }`}
                >
                  {draftAnomalies.level === 'clean'
                    ? 'Clean'
                    : `${draftAnomalies.level} (${draftAnomalies.flags.length})`}
                </dd>
              </div>
            </dl>

            {draftAnomalies.flags.length > 0 && (
              <div className="p-3.5 bg-[#FDECEC] border border-[#991B1B]/20 rounded-md space-y-1.5">
                <p className="text-xs font-semibold text-[#991B1B] flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Anomaly Alerts
                </p>
                <ul className="text-xs text-[#465764] space-y-1 list-disc list-inside">
                  {draftAnomalies.flags.map((flag, idx) => (
                    <li key={idx}>{flag}</li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-xs text-[#667785] leading-relaxed">
              Minimum shelf life is strictly enforced, and lots expiring soonest among valid donations are ranked first in the FEFO dispense queue.
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
};
