/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type { AppView, DonationRequest, MedicineListing } from './types';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  computeFefoRanks,
  detectListingAnomalies,
  detectRequestAnomalies,
} from './utils/anomaly';
import {
  approveRequestAtomically,
  createListingInFirestore,
  createRequestInFirestore,
  deleteListingInFirestore,
  seedStarterListings,
  subscribeListings,
  subscribeUserRequests,
  toggleListingStatusInFirestore,
  updateRequestStatusInFirestore,
} from './utils/firestoreService';
import { Header } from './components/Header';
import { BrowseView } from './components/BrowseView';
import { DonateView } from './components/DonateView';
import { RequestsView } from './components/RequestsView';
import { PartnersView } from './components/PartnersView';
import { GuidelinesView } from './components/GuidelinesView';
import { MedicineDrawer } from './components/MedicineDrawer';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('browse');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [listings, setListings] = useState<MedicineListing[]>([]);
  const [isLoadingListings, setIsLoadingListings] = useState(true);
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady) return;
    setIsLoadingListings(true);
    const unsub = subscribeListings(
      user?.uid ?? null,
      (nextListings) => {
        setListings(nextListings);
        setIsLoadingListings(false);
      },
      () => {
        setIsLoadingListings(false);
      }
    );
    return unsub;
  }, [authReady, user?.uid]);

  useEffect(() => {
    if (!authReady || !user?.uid) {
      setRequests([]);
      return;
    }
    const unsub = subscribeUserRequests(user.uid, (nextRequests) => {
      setRequests(nextRequests);
    });
    return unsub;
  }, [authReady, user?.uid]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const fefoRanks = useMemo(() => computeFefoRanks(listings), [listings]);

  const flaggedCount = useMemo(() => {
    const listingFlags = listings.filter(
      (l) => detectListingAnomalies(l, listings).level !== 'clean'
    ).length;
    const requestFlags = requests.filter((r) => {
      const lot = listings.find((l) => l.id === r.listingId);
      return detectRequestAnomalies(r, lot, requests).level !== 'clean';
    }).length;
    return listingFlags + requestFlags;
  }, [listings, requests]);

  const selectedListing = selectedListingId
    ? listings.find((l) => l.id === selectedListingId) ?? null
    : null;

  const pendingCount = requests.filter((r) => r.status === 'Pending Review').length;
  const openRequestsCount = requests.filter(
    (r) => r.status === 'Pending Review' || r.status === 'Approved'
  ).length;

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      setNotice('Signed in with Google.');
    } catch (err) {
      setNotice(
        err instanceof Error ? `Sign-in failed: ${err.message}` : 'Unable to sign in.'
      );
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      setRequests([]);
      setNotice('Signed out.');
    } catch {
      setNotice('Unable to sign out right now.');
    }
  };

  const handleSeedSamples = async () => {
    if (!user) {
      setNotice('Sign in with Google first to load sample medicine lots.');
      return;
    }
    if (isSeeding) return;
    setIsSeeding(true);
    try {
      const count = await seedStarterListings(user);
      setNotice(`Loaded ${count} sample medicine lots into Firestore.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to seed sample lots.');
    } finally {
      setIsSeeding(false);
    }
  };

  const handleCreateListing = async (newListing: MedicineListing) => {
    if (!user) {
      throw new Error('Sign in with Google before publishing a medicine lot.');
    }
    const created = await createListingInFirestore(user, newListing);
    setActiveView('browse');
    setSelectedListingId(created.id);
    setNotice(
      `Published ${created.name} (${created.quantityAvailable} ${created.unitLabel}) to Firestore.`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitRequest = async (
    payload: Omit<DonationRequest, 'id' | 'status' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!user) {
      throw new Error('Sign in with Google before requesting a medicine lot.');
    }
    const lot = listings.find((l) => l.id === payload.listingId);
    if (!lot) throw new Error('Listing not found.');
    await createRequestInFirestore(user, lot, payload);
    setNotice(
      `Submitted request for ${payload.quantityRequested} ${payload.unitLabel} of ${payload.listingName}.`
    );
  };

  const handleApproveRequest = async (requestId: string) => {
    const target = requests.find((r) => r.id === requestId);
    if (!target) return;
    const lot = listings.find((l) => l.id === target.listingId);
    if (!lot) {
      setNotice('Parent medicine listing could not be found.');
      return;
    }
    try {
      await approveRequestAtomically(target, lot);
      setNotice(
        `Approved ${target.quantityRequested} ${target.unitLabel} for ${target.recipientName}.`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not approve request.');
    }
  };

  const handleCompleteRequest = async (requestId: string) => {
    const target = requests.find((r) => r.id === requestId);
    try {
      await updateRequestStatusInFirestore(requestId, 'Handed Off');
      if (target) setNotice(`Marked handoff complete for ${target.recipientName}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not update request.');
    }
  };

  const handleDeclineRequest = async (requestId: string) => {
    const target = requests.find((r) => r.id === requestId);
    try {
      await updateRequestStatusInFirestore(requestId, 'Declined');
      if (target) setNotice(`Updated request status for ${target.recipientName}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not update request.');
    }
  };

  const handleTogglePauseListing = async (listingId: string) => {
    const target = listings.find((l) => l.id === listingId);
    if (!target) return;
    try {
      await toggleListingStatusInFirestore(target);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not update listing status.');
    }
  };

  const handleDeleteListing = async (listingId: string) => {
    const target = listings.find((l) => l.id === listingId);
    try {
      await deleteListingInFirestore(listingId);
      if (selectedListingId === listingId) setSelectedListingId(null);
      if (target) setNotice(`Removed listing ${target.name}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not remove listing.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col text-[#0F1B24]">
      <Header
        activeView={activeView}
        pendingCount={pendingCount}
        flaggedCount={flaggedCount}
        isSignedIn={Boolean(user)}
        onSignIn={handleSignIn}
        onNavigate={setActiveView}
      />

      <main className="flex-1">
        <div key={activeView} className="view-enter">
          {activeView === 'browse' && (
            <BrowseView
              listings={listings}
              activeRequestsCount={openRequestsCount}
              flaggedCount={flaggedCount}
              isLoading={!authReady || isLoadingListings}
              isSignedIn={Boolean(user)}
              isSeeding={isSeeding}
              onSelectListing={(listing) => setSelectedListingId(listing.id)}
              onNavigateDonate={() => {
                setActiveView('donate');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateRequests={() => {
                setActiveView('requests');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigatePartners={() => {
                setActiveView('partners');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateGuidelines={() => {
                setActiveView('guidelines');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onSignIn={handleSignIn}
              onSeedSamples={handleSeedSamples}
            />
          )}

          {activeView === 'donate' && (
            <DonateView
              isSignedIn={Boolean(user)}
              existingListings={listings}
              defaultDonorName={user?.displayName ?? ''}
              onSignIn={handleSignIn}
              onCreateListing={handleCreateListing}
              onCancel={() => {
                setActiveView('browse');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}

          {activeView === 'requests' && (
            <RequestsView
              currentUid={user?.uid ?? null}
              currentEmail={user?.email ?? null}
              requests={requests}
              listings={listings}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onApproveRequest={handleApproveRequest}
              onCompleteRequest={handleCompleteRequest}
              onDeclineRequest={handleDeclineRequest}
              onTogglePauseListing={handleTogglePauseListing}
              onDeleteListing={handleDeleteListing}
              onSelectListing={(listing) => setSelectedListingId(listing.id)}
              onNavigateDonate={() => {
                setActiveView('donate');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}

          {activeView === 'partners' && (
            <PartnersView
              onNavigateBrowse={() => {
                setActiveView('browse');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateDonate={() => {
                setActiveView('donate');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}

          {activeView === 'guidelines' && (
            <GuidelinesView
              onNavigateDonate={() => {
                setActiveView('donate');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}
        </div>
      </main>

      <Footer onNavigate={setActiveView} />

      <MobileBottomNav
        activeView={activeView}
        pendingCount={pendingCount}
        flaggedCount={flaggedCount}
        onNavigate={setActiveView}
      />

      <OfflineIndicator />

      <MedicineDrawer
        listing={selectedListing}
        allListings={listings}
        fefoRank={selectedListing ? fefoRanks.get(selectedListing.id) : undefined}
        isSignedIn={Boolean(user)}
        onSignIn={handleSignIn}
        onClose={() => setSelectedListingId(null)}
        onSubmitRequest={handleSubmitRequest}
        onViewRequests={() => {
          setActiveView('requests');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] md:bottom-5 left-4 right-4 md:left-auto md:right-5 z-50 md:max-w-sm bg-[#0F1B24] text-white px-4 py-3 rounded-xl shadow-lg text-sm flex items-center justify-between gap-3"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="text-white/70 hover:text-white text-xs cursor-pointer shrink-0 min-h-[36px] px-1"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
