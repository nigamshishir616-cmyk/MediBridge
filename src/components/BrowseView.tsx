import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Layers,
  LayoutGrid,
  List,
  PackageCheck,
  ScanLine,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { MedicineCategory, MedicineListing } from '../types';
import { HERO_IMAGE } from '../data/seedData';
import { DEMO_PARTNERS } from '../data/partnersData';
import { evaluateExpiry } from '../utils/validity';
import { computeFefoRanks, detectListingAnomalies } from '../utils/anomaly';
import { MedicineCard } from './MedicineCard';
import { PWAInstallButton } from './PWAInstallButton';
import { QuickTapBar } from './QuickTapBar';

interface BrowseViewProps {
  listings: MedicineListing[];
  activeRequestsCount: number;
  flaggedCount: number;
  isLoading: boolean;
  isSignedIn: boolean;
  isSeeding: boolean;
  onSelectListing: (listing: MedicineListing) => void;
  onNavigateDonate: () => void;
  onNavigateRequests: () => void;
  onNavigatePartners: () => void;
  onNavigateGuidelines: () => void;
  onSignIn: () => void;
  onSeedSamples: () => void;
}

type ExpiryFilter = 'all' | 'standard' | 'long' | 'flagged';
type SortOption = 'fefo' | 'expiry-desc' | 'qty-desc' | 'newest';

const CATEGORIES: ('All' | MedicineCategory)[] = [
  'All',
  'Antibiotics',
  'Diabetes',
  'Chronic Care',
  'Respiratory',
  'Pain & Fever',
  'IV & Hydration',
  'Vitamins & Recovery',
];

export const BrowseView: React.FC<BrowseViewProps> = ({
  listings,
  activeRequestsCount,
  flaggedCount,
  isLoading,
  isSignedIn,
  isSeeding,
  onSelectListing,
  onNavigateDonate,
  onNavigateRequests,
  onNavigatePartners,
  onNavigateGuidelines,
  onSignIn,
  onSeedSamples,
}) => {
  const catalogRef = useRef<HTMLElement>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | MedicineCategory>('All');
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('fefo');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [heroFailed, setHeroFailed] = useState(false);

  const fefoRanks = useMemo(() => computeFefoRanks(listings), [listings]);

  const anomalyMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof detectListingAnomalies>>();
    for (const item of listings) {
      map.set(item.id, detectListingAnomalies(item, listings));
    }
    return map;
  }, [listings]);

  const metrics = useMemo(() => {
    const active = listings.filter((item) => item.status === 'Available' && item.quantityAvailable > 0);
    const totalUnits = active.reduce((sum, item) => sum + item.quantityAvailable, 0);
    const fefoPriority = active.filter((item) => evaluateExpiry(item.expiryDate).tier === 'standard').length;
    const longCount = listings.filter((item) => evaluateExpiry(item.expiryDate).tier === 'long').length;
    const flaggedLots = listings.filter((item) => {
      const anom = anomalyMap.get(item.id);
      return anom && anom.level !== 'clean';
    }).length;
    return {
      activeLots: active.length,
      totalUnits,
      fefoPriority,
      longCount,
      flaggedLots,
      activeRequests: activeRequestsCount,
    };
  }, [listings, activeRequestsCount, anomalyMap]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return listings
      .filter((item) => {
        if (category !== 'All' && item.category !== category) return false;
        const val = evaluateExpiry(item.expiryDate);
        const anom = anomalyMap.get(item.id);
        if (expiryFilter === 'long' && val.tier !== 'long') return false;
        if (expiryFilter === 'standard' && val.tier !== 'standard') return false;
        if (expiryFilter === 'flagged' && (!anom || anom.level === 'clean')) return false;
        if (!query) return true;
        return (
          item.name.toLowerCase().includes(query) ||
          item.genericName.toLowerCase().includes(query) ||
          (item.salts ?? '').toLowerCase().includes(query) ||
          item.originalIllness.toLowerCase().includes(query) ||
          item.city.toLowerCase().includes(query) ||
          item.category.toLowerCase().includes(query) ||
          item.lotNumber.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'fefo') {
          const daysA = evaluateExpiry(a.expiryDate).daysRemaining;
          const daysB = evaluateExpiry(b.expiryDate).daysRemaining;
          // Active available items first, then soonest eligible expiry first (FEFO)
          const availA = a.status === 'Available' && a.quantityAvailable > 0 ? 0 : 1;
          const availB = b.status === 'Available' && b.quantityAvailable > 0 ? 0 : 1;
          if (availA !== availB) return availA - availB;
          return daysA - daysB;
        }
        if (sortBy === 'expiry-desc') {
          return evaluateExpiry(b.expiryDate).daysRemaining - evaluateExpiry(a.expiryDate).daysRemaining;
        }
        if (sortBy === 'qty-desc') {
          return b.quantityAvailable - a.quantityAvailable;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [listings, search, category, expiryFilter, sortBy, anomalyMap]);

  const scrollToCatalog = () => {
    catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div>
      {/* Hero Split — translucent airy wash blending into page tint */}
      <div className="bg-gradient-to-b from-white/50 via-[#EEF7F5]/25 to-transparent border-b border-[#CFE0DD]/75">
        <section className="max-w-[1200px] mx-auto px-5 sm:px-8 pt-8 pb-10 lg:pt-12 lg:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F5C4D] w-fit">
                <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>100% Free for Needy · AI OCR Verified · 6+ Mo Validity</span>
              </div>
              <h1 className="mt-4 font-display text-[clamp(2.35rem,4.4vw,3.6rem)] leading-[1.06] font-medium tracking-[-0.025em] text-[#0F1B24]">
                Redirect unused bulk medicine to those who need them—free.
              </h1>
              <p className="mt-5 text-base sm:text-[17px] leading-[1.65] text-[#465764] max-w-[54ch]">
                MediBridge connects generous donors with clinics and patients in need. Every verified, factory-sealed bulk medicine is dispensed <strong className="text-[#0F5C4D] font-semibold">100% free of charge</strong> in First Expire First Out (FEFO) order, backed by instant OCR box &amp; prescription screening.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={scrollToCatalog}
                  className="fast-tap inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-xl shadow-[0_6px_18px_rgba(15,92,77,0.24)] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0F5C4D]"
                >
                  <span>Browse FEFO Queue</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onNavigateDonate}
                  className="fast-tap inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 text-sm font-semibold text-[#0F1B24] bg-white hover:bg-[#F7F8F9] border border-[#C9D3D9] hover:border-[#0F5C4D]/50 rounded-xl shadow-[0_2px_6px_rgba(15,27,36,0.05)] whitespace-nowrap cursor-pointer"
                >
                  <ScanLine className="w-4 h-4 text-[#0F5C4D]" strokeWidth={2} />
                  <span>Scan Box with OCR</span>
                </button>
                <PWAInstallButton />
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative aspect-[16/10] lg:aspect-auto lg:h-full min-h-[260px] rounded-2xl overflow-hidden bg-[#EDF1F3] border border-[#E0E6EA] shadow-[0_22px_48px_-14px_rgba(15,27,36,0.18)]">
                {!heroFailed ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Community clinic pharmacy counter organizing sealed medicine donations in crates"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#E8F2EF] to-[#EDF1F3] flex items-center justify-center p-8 text-center">
                    <p className="font-display text-2xl text-[#0F1B24]">
                      MediBridge Medicine Exchange
                    </p>
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0F1B24]/55 via-[#0F1B24]/15 to-transparent pointer-events-none"
                />
                <div className="absolute left-4 right-4 bottom-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2.5 rounded-xl bg-white/92 backdrop-blur-md shadow-sm text-xs text-[#0F1B24]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C4D]" />
                    Factory-sealed lots
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <ScanLine className="w-3.5 h-3.5 text-[#0F5C4D]" />
                    Box &amp; Rx OCR
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Clock className="w-3.5 h-3.5 text-[#92400E]" />
                    FEFO dispatch order
                  </span>
                </div>
              </div>
            </div>
          </div>

        {/* Attractive 4-card Fast-Tap Action Hub */}
        <QuickTapBar
          activeLotsCount={metrics.activeLots}
          fefoPriorityCount={metrics.fefoPriority}
          activeRequestsCount={activeRequestsCount}
          flaggedCount={flaggedCount}
          onBrowseQueue={() => {
            setExpiryFilter('all');
            setCategory('All');
            setSortBy('fefo');
            scrollToCatalog();
          }}
          onScanDonate={onNavigateDonate}
          onOpenRequests={onNavigateRequests}
          onOpenSafety={() => {
            if (flaggedCount > 0) {
              setExpiryFilter('flagged');
              scrollToCatalog();
            } else {
              onNavigateGuidelines();
            }
          }}
        />

        {/* Full-width interactive 4-column impact strip */}
        <div className="mt-8 pt-6 border-t border-[#E0E6EA] grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {[
            {
              key: 'active',
              value: String(metrics.activeLots),
              label: 'Active donation lots',
              hint: 'View all FEFO →',
              valueClass: 'text-[#0F1B24]',
              active: expiryFilter === 'all' && sortBy === 'fefo',
              onClick: () => {
                setExpiryFilter('all');
                setCategory('All');
                setSortBy('fefo');
                scrollToCatalog();
              },
            },
            {
              key: 'units',
              value: metrics.totalUnits.toLocaleString(),
              label: 'Unused sealed units ready',
              hint: 'Sort largest first →',
              valueClass: 'text-[#0F1B24]',
              active: sortBy === 'qty-desc',
              onClick: () => {
                setExpiryFilter('all');
                setSortBy('qty-desc');
                scrollToCatalog();
              },
            },
            {
              key: 'fefo',
              value: String(metrics.fefoPriority),
              label: 'FEFO priority (6–11 mo)',
              hint: 'Filter priority →',
              valueClass: 'text-[#92400E]',
              active: expiryFilter === 'standard',
              onClick: () => {
                setExpiryFilter('standard');
                setSortBy('fefo');
                scrollToCatalog();
              },
            },
            {
              key: 'flagged',
              value: String(flaggedCount),
              label: 'Anomalies flagged for review',
              hint: 'Inspect alerts →',
              valueClass: flaggedCount > 0 ? 'text-[#991B1B]' : 'text-[#0F5C4D]',
              active: expiryFilter === 'flagged',
              onClick: () => {
                setExpiryFilter('flagged');
                scrollToCatalog();
              },
            },
          ].map((stat) => (
            <button
              key={stat.key}
              type="button"
              onClick={stat.onClick}
              className={`tap-feedback text-left p-4 rounded-lg border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] ${
                stat.active
                  ? 'bg-white border-[#0F5C4D]/40 shadow-[0_2px_10px_rgba(15,27,36,0.05)]'
                  : 'bg-transparent border-transparent hover:bg-white hover:border-[#E0E6EA]'
              }`}
            >
              <p className={`font-mono text-2xl sm:text-3xl font-medium tabular-nums ${stat.valueClass}`}>
                {stat.value}
              </p>
              <p className="mt-1 text-xs sm:text-sm text-[#667785]">{stat.label}</p>
              <p className="mt-1.5 text-[11px] font-medium text-[#0F5C4D] opacity-85">
                {stat.hint}
              </p>
            </button>
          ))}
        </div>
      </section>
      </div>

      {/* Catalog Section */}
      <section
        ref={catalogRef}
        className="max-w-[1200px] mx-auto px-5 sm:px-8 pt-6 pb-14"
      >
        <div className="pt-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#0F1B24]">
              Available Medicine Lots
            </h2>
            <p className="mt-1.5 text-sm text-[#667785]">
              Sorted by First Expire First Out (FEFO) so valid lots expiring soonest are dispensed before longer-dated stock.
            </p>
          </div>

          {/* Search, Sort & Grid/List Toggle */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search
                className="w-4 h-4 text-[#667785] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search medicine, salt, lot, city..."
                aria-label="Search medicines"
                className="w-full min-h-[42px] pl-9 pr-9 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md text-[#0F1B24] placeholder:text-[#667785] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D] focus:border-[#0F5C4D]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 inline-flex items-center justify-center rounded text-[#667785] hover:text-[#0F1B24] hover:bg-[#EDF1F3] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort listings"
                className="flex-1 sm:flex-none min-h-[42px] px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md text-[#0F1B24] focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
              >
                <option value="fefo">FEFO: Soonest Expiry First</option>
                <option value="expiry-desc">Longest Expiry First</option>
                <option value="qty-desc">Most Units Available</option>
                <option value="newest">Recently Listed</option>
              </select>

              <div
                role="group"
                aria-label="Catalog view layout"
                className="inline-flex items-center p-1 bg-[#EDF1F3] rounded-md shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  aria-pressed={viewMode === 'grid'}
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-sm transition-colors cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-white text-[#0F1B24] shadow-[0_1px_2px_rgba(15,27,36,0.08)]'
                      : 'text-[#667785] hover:text-[#0F1B24]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="Compact list view"
                  aria-pressed={viewMode === 'list'}
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-sm transition-colors cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-white text-[#0F1B24] shadow-[0_1px_2px_rgba(15,27,36,0.08)]'
                      : 'text-[#667785] hover:text-[#0F1B24]'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Colorful Fast-Tap Shelf-Life & Category Options */}
        <div className="mt-6 space-y-3 pb-6 border-b border-[#DCE5E4]">
          <div
            role="group"
            aria-label="Fast tap shelf-life filters"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
          >
            {(
              [
                {
                  id: 'all',
                  label: 'All Valid',
                  count: listings.length,
                  Icon: Layers,
                  inactive:
                    'bg-[#E6F4F0] text-[#0F5C4D] border-[#BFE0D6] hover:bg-[#D7EDE6]',
                  active:
                    'bg-[#0F5C4D] text-white border-[#0F5C4D] shadow-[0_3px_10px_rgba(15,92,77,0.24)]',
                },
                {
                  id: 'standard',
                  label: 'FEFO Priority',
                  count: metrics.fefoPriority,
                  Icon: Clock,
                  inactive:
                    'bg-[#FEF4E6] text-[#B45309] border-[#F8DAB0] hover:bg-[#FDE9CE]',
                  active:
                    'bg-[#D97706] text-white border-[#D97706] shadow-[0_3px_10px_rgba(217,119,6,0.24)]',
                },
                {
                  id: 'long',
                  label: '12+ Months',
                  count: metrics.longCount,
                  Icon: CalendarCheck2,
                  inactive:
                    'bg-[#EAF2FE] text-[#1D4ED8] border-[#C5DCFD] hover:bg-[#DCE9FE]',
                  active:
                    'bg-[#2563EB] text-white border-[#2563EB] shadow-[0_3px_10px_rgba(37,99,235,0.24)]',
                },
                {
                  id: 'flagged',
                  label: 'Flagged',
                  count: metrics.flaggedLots,
                  Icon: AlertTriangle,
                  inactive:
                    'bg-[#FEECEF] text-[#BE123C] border-[#F9C6D0] hover:bg-[#FDE0E6]',
                  active:
                    'bg-[#E11D48] text-white border-[#E11D48] shadow-[0_3px_10px_rgba(225,29,72,0.24)]',
                },
              ] as {
                id: ExpiryFilter;
                label: string;
                count: number;
                Icon: React.FC<{ className?: string; strokeWidth?: number }>;
                inactive: string;
                active: string;
              }[]
            ).map(({ id, label, count, Icon, inactive, active }) => {
              const isActive = expiryFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setExpiryFilter(id)}
                  className={`fast-tap inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl border whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive ? active : inactive
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={2.1} />
                  <span>{label}</span>
                  <span
                    className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md tabular-nums ${
                      isActive ? 'bg-white/22 text-white' : 'bg-white/75 text-current'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Fast tap category options"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
          >
            {CATEGORIES.map((cat) => {
              const isActive = category === cat;
              const palette: Record<'All' | MedicineCategory, { idle: string; on: string }> = {
                All: {
                  idle: 'bg-white/90 text-[#0F1B24] border-[#DCE5E4] hover:bg-[#EAF1F0]',
                  on: 'bg-[#0F1B24] text-white border-[#0F1B24] shadow-[0_2px_8px_rgba(15,27,36,0.2)]',
                },
                Antibiotics: {
                  idle: 'bg-[#E8F6F3] text-[#0F5C4D] border-[#C4E4DC] hover:bg-[#D9EFEA]',
                  on: 'bg-[#0F5C4D] text-white border-[#0F5C4D] shadow-[0_2px_8px_rgba(15,92,77,0.22)]',
                },
                Diabetes: {
                  idle: 'bg-[#EAF2FE] text-[#1D4ED8] border-[#C5DCFD] hover:bg-[#DCE9FE]',
                  on: 'bg-[#2563EB] text-white border-[#2563EB] shadow-[0_2px_8px_rgba(37,99,235,0.22)]',
                },
                'Chronic Care': {
                  idle: 'bg-[#F1EEFD] text-[#5B21B6] border-[#D8CFF8] hover:bg-[#E7E1FC]',
                  on: 'bg-[#6D28D9] text-white border-[#6D28D9] shadow-[0_2px_8px_rgba(109,40,217,0.22)]',
                },
                Respiratory: {
                  idle: 'bg-[#E8F7FA] text-[#0E7490] border-[#BCE6F0] hover:bg-[#D6F1F6]',
                  on: 'bg-[#0891B2] text-white border-[#0891B2] shadow-[0_2px_8px_rgba(8,145,178,0.22)]',
                },
                'Pain & Fever': {
                  idle: 'bg-[#FEECEF] text-[#BE123C] border-[#F9C6D0] hover:bg-[#FDE0E6]',
                  on: 'bg-[#E11D48] text-white border-[#E11D48] shadow-[0_2px_8px_rgba(225,29,72,0.22)]',
                },
                'IV & Hydration': {
                  idle: 'bg-[#EEF4FF] text-[#3730A3] border-[#CBD8FD] hover:bg-[#DFE9FE]',
                  on: 'bg-[#4F46E5] text-white border-[#4F46E5] shadow-[0_2px_8px_rgba(79,70,229,0.22)]',
                },
                'Vitamins & Recovery': {
                  idle: 'bg-[#FEF4E6] text-[#B45309] border-[#F8DAB0] hover:bg-[#FDE9CE]',
                  on: 'bg-[#D97706] text-white border-[#D97706] shadow-[0_2px_8px_rgba(217,119,6,0.22)]',
                },
              };
              const style = palette[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`fast-tap min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive ? style.on : style.idle
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Result count & quick salt suggestions */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#667785]">
          <span className="tabular-nums">
            Showing {filtered.length} {filtered.length === 1 ? 'listing' : 'listings'}
            {sortBy === 'fefo' ? ' · Ranked FEFO (dispense #1 first)' : ''}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {!search && listings.length > 0 && (
              <>
                <span className="hidden sm:inline">Quick search:</span>
                {['Amoxicillin', 'Metformin', 'Albuterol'].map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setSearch(term)}
                    className="px-2 py-1 text-xs text-[#465764] hover:text-[#0F5C4D] hover:bg-[#E8F2EF] rounded-sm transition-colors cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </>
            )}
            {(search || category !== 'All' || expiryFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategory('All');
                  setExpiryFilter('all');
                }}
                className="font-medium text-[#0F5C4D] hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>

        {/* Uniform 3-column grid */}
        {isLoading ? (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {[0, 1, 2].map((n) => (
              <div
                key={n}
                className="bg-white border border-[#E0E6EA] rounded-lg overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#EDF1F3]" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-1/2 bg-[#EDF1F3] rounded" />
                  <div className="h-5 w-3/4 bg-[#EDF1F3] rounded" />
                  <div className="h-4 w-full bg-[#EDF1F3] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : listings.length === 0 ? (
          <div className="mt-10 py-16 px-6 text-center bg-white border border-[#E0E6EA] rounded-lg space-y-4">
            <p className="font-display text-2xl text-[#0F1B24]">
              No medicine lots listed yet
            </p>
            <p className="text-sm text-[#667785] max-w-md mx-auto leading-relaxed">
              Your database is connected and ready. Scan your first unopened bulk medicine lot with OCR, or load 6 valid starter lots to explore FEFO dispensing.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              {isSignedIn ? (
                <>
                  <button
                    type="button"
                    onClick={onNavigateDonate}
                    className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer"
                  >
                    Scan & List First Medicine
                  </button>
                  <button
                    type="button"
                    disabled={isSeeding}
                    onClick={onSeedSamples}
                    className="px-5 py-2.5 text-sm font-medium text-[#0F1B24] bg-white border border-[#C9D3D9] hover:bg-[#F7F8F9] rounded-md transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isSeeding ? 'Loading Sample Lots...' : 'Load 6 Sample Lots'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer"
                >
                  Enable Local Profile to Add Lots
                </button>
              )}
            </div>
          </div>
        ) : filtered.length > 0 ? (
          viewMode === 'grid' ? (
            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
              {filtered.map((listing, idx) => {
                const anom = anomalyMap.get(listing.id);
                return (
                  <MedicineCard
                    key={listing.id}
                    listing={listing}
                    fefoRank={fefoRanks.get(listing.id)}
                    anomalyLevel={anom?.level}
                    anomalyCount={anom?.flags.length ?? 0}
                    index={idx}
                    onSelect={onSelectListing}
                  />
                );
              })}
            </div>
          ) : (
            <div className="mt-6 view-enter bg-white border border-[#E0E6EA] rounded-2xl shadow-[0_2px_10px_rgba(15,27,36,0.04)] divide-y divide-[#EDF1F3] overflow-hidden">
              {filtered.map((listing) => {
                const val = evaluateExpiry(listing.expiryDate);
                const rank = fefoRanks.get(listing.id);
                const anom = anomalyMap.get(listing.id);
                return (
                  <button
                    key={listing.id}
                    type="button"
                    onClick={() => onSelectListing(listing)}
                    className="group w-full text-left px-4 sm:px-5 py-4 hover:bg-[#F7F8F9] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-14 h-14 rounded-xl bg-[#EDF1F3] overflow-hidden shrink-0 border border-[#E0E6EA] hidden sm:flex items-center justify-center">
                        {listing.imageUrl ? (
                          <img
                            src={listing.imageUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <PackageCheck className="w-5 h-5 text-[#0F5C4D]" strokeWidth={1.6} />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#667785]">
                          {rank !== undefined && listing.status === 'Available' && (
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                rank <= 3 || val.tier === 'standard'
                                  ? 'text-[#92400E]'
                                  : 'text-[#0F5C4D]'
                              }`}
                            >
                              FEFO #{rank}
                            </span>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{listing.category}</span>
                          {listing.ocrScanned && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#0F5C4D] font-medium">OCR</span>
                            </>
                          )}
                          {anom && anom.level !== 'clean' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-semibold ${
                                  anom.level === 'flagged' ? 'text-[#991B1B]' : 'text-[#92400E]'
                                }`}
                              >
                                {anom.level === 'flagged' ? 'Flagged' : 'Review'} ({anom.flags.length})
                              </span>
                            </>
                          )}
                        </div>
                        <p className="font-display text-lg font-medium text-[#0F1B24] group-hover:text-[#0F5C4D] transition-colors truncate">
                          {listing.name}{' '}
                          <span className="font-mono text-xs font-normal text-[#465764]">
                            {listing.strength} · {listing.form}
                          </span>
                        </p>
                        <p className="text-xs text-[#667785] truncate">
                          {listing.salts || listing.originalIllness}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0">
                      <div className="sm:text-right">
                        <p className="font-mono text-sm font-semibold text-[#0F1B24] tabular-nums">
                          {listing.quantityAvailable} {listing.unitLabel}
                        </p>
                        <p
                          className={`text-xs font-mono tabular-nums ${
                            val.tier === 'standard' ? 'text-[#92400E]' : 'text-[#0F5C4D]'
                          }`}
                        >
                          {val.shortLabel}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E8F2EF] group-hover:bg-[#0F5C4D] text-[#0F5C4D] group-hover:text-white text-xs font-semibold transition-colors whitespace-nowrap">
                        Request
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : (
          <div className="mt-10 py-16 px-6 text-center bg-white border border-[#E0E6EA] rounded-2xl shadow-[0_2px_10px_rgba(15,27,36,0.04)]">
            <p className="font-display text-xl text-[#0F1B24]">
              No matching medicine lots found
            </p>
            <p className="mt-2 text-sm text-[#667785]">
              Try clearing your search or selecting a broader filter range.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategory('All');
                setExpiryFilter('all');
              }}
              className="fast-tap mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-xl cursor-pointer"
            >
              Show All Available Lots
            </button>
          </div>
        )}
      </section>

      {/* 3-Step Clinical Trust Flow */}
      <section className="max-w-[1200px] mx-auto px-5 sm:px-8 pb-20 space-y-6">
        <div className="bg-white border border-[#E0E6EA] rounded-2xl p-6 sm:p-8 lg:p-10 shadow-[0_2px_12px_rgba(15,27,36,0.04)]">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-[#EDF1F3]">
            <div>
              <p className="text-xs font-semibold text-[#0F5C4D]">How MediBridge protects patients</p>
              <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-medium text-[#0F1B24]">
                Built for safe, rapid medicine recovery
              </h2>
            </div>
            <button
              type="button"
              onClick={onNavigateGuidelines}
              className="fast-tap inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F5C4D] hover:text-[#0B463B] cursor-pointer whitespace-nowrap"
            >
              <span>Read 6+ month safety policy</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="pt-8 grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            {[
              {
                step: '01',
                title: 'Scan box in any format',
                body: 'Snap a photo or upload JPG, PNG, WebP, HEIC, TIFF, BMP, GIF, or PDF. AI OCR reads exact active salts, lot numbers, and expiry dates.',
                Icon: ScanLine,
              },
              {
                step: '02',
                title: 'Rx match & anomaly guard',
                body: 'Every prescription is checked against the requested drug and strength, while duplicate lots, tampered ink, and controlled substances are flagged.',
                Icon: ShieldCheck,
              },
              {
                step: '03',
                title: 'FEFO priority handoff',
                body: 'Eligible 6+ month lots expiring soonest move to the front of the queue so clinics use valid medicine efficiently before it goes to waste.',
                Icon: Clock,
              },
            ].map(({ step, title, body, Icon }) => (
              <div key={step} className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#E8F2EF] text-[#0F5C4D] shrink-0">
                    <Icon className="w-5 h-5" strokeWidth={1.85} />
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#667785] tabular-nums">
                    STEP {step}
                  </span>
                </div>
                <h3 className="font-display text-xl font-medium text-[#0F1B24]">{title}</h3>
                <p className="text-sm text-[#465764] leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Demo Partner Network Preview Strip */}
        <div className="bg-gradient-to-br from-[#E6F7FA]/90 via-white/95 to-[#F1EEFD]/85 border border-[#BCE6F0] rounded-2xl p-6 sm:p-8 shadow-[0_4px_18px_rgba(15,27,36,0.04)]">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0E7490]">
                <Building2 className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>Demo Partner Directory · Fictional sample organizations</span>
              </div>
              <h2 className="mt-1.5 font-display text-2xl font-medium text-[#0F1B24]">
                Explore connected hospitals, pharmacies &amp; pharma labs
              </h2>
              <p className="mt-1.5 text-sm text-[#465764]">
                Browse 12 imaginary flagship partners across acute care, OCR drop-off counters, and bulk medicine supply.
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigatePartners}
              className="fast-tap inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0891B2] hover:bg-[#0E7490] rounded-xl shadow-[0_6px_16px_rgba(8,145,178,0.22)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Explore Demo Partners</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              DEMO_PARTNERS[0],
              DEMO_PARTNERS[1],
              DEMO_PARTNERS[4],
              DEMO_PARTNERS[5],
              DEMO_PARTNERS[8],
              DEMO_PARTNERS[9],
            ].map((partner) => (
              <button
                key={partner.id}
                type="button"
                onClick={onNavigatePartners}
                className="fast-tap text-left p-3 rounded-xl bg-white/90 hover:bg-white border border-[#DCE5E4] hover:border-[#0891B2]/50 flex items-center gap-2.5 cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-lg flex items-center justify-center font-display text-xs font-semibold shrink-0 ${partner.avatarBg} ${partner.avatarText}`}
                >
                  {partner.monogram}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-[#0F1B24] truncate">
                    {partner.name.split(' ')[0]} {partner.name.split(' ')[1]}
                  </span>
                  <span className="block text-[10px] text-[#647482] truncate">
                    {partner.type === 'Medicine Company' ? 'Pharma Lab' : partner.type}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
