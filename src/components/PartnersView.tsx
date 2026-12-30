import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Factory,
  FlaskConical,
  Globe,
  Hospital,
  MapPin,
  Search,
  ShieldCheck,
  Snowflake,
  X,
} from 'lucide-react';
import { DEMO_PARTNERS, type PartnerOrg, type PartnerType } from '../data/partnersData';

interface PartnersViewProps {
  onNavigateBrowse: () => void;
  onNavigateDonate: () => void;
}

type TypeFilter = 'All' | PartnerType;

export const PartnersView: React.FC<PartnersViewProps> = ({
  onNavigateBrowse,
  onNavigateDonate,
}) => {
  const [filterType, setFilterType] = useState<TypeFilter>('All');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<PartnerOrg | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const counts = useMemo(
    () => ({
      All: DEMO_PARTNERS.length,
      Hospital: DEMO_PARTNERS.filter((p) => p.type === 'Hospital').length,
      Pharmacy: DEMO_PARTNERS.filter((p) => p.type === 'Pharmacy').length,
      'Medicine Company': DEMO_PARTNERS.filter((p) => p.type === 'Medicine Company').length,
    }),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DEMO_PARTNERS.filter((p) => {
      if (filterType !== 'All' && p.type !== filterType) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.region.toLowerCase().includes(q) ||
        p.type.toLowerCase().includes(q) ||
        p.specialties.some((s) => s.toLowerCase().includes(q)) ||
        p.acceptedCategories.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [filterType, search]);

  const handleCopy = (value: string, key: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(key);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  useEffect(() => {
    if (!selected) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selected]);

  return (
    <section className="max-w-[1200px] mx-auto px-5 sm:px-8 py-10 lg:py-14 space-y-8">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#E6F7FA]/90 via-white/95 to-[#F1EEFD]/80 border border-[#BCE6F0] rounded-2xl p-6 sm:p-8 shadow-[0_4px_18px_rgba(15,27,36,0.04)] flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0E7490]">
            <Building2 className="w-4 h-4 shrink-0" strokeWidth={2} />
            <span>Demo Partner Directory · Fictional sample organizations</span>
          </div>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-medium tracking-[-0.02em] text-[#0F1B24] leading-tight">
            Connected hospitals, pharmacies &amp; medicine companies
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#465764] leading-relaxed">
            Explore our preview network of imaginary flagship hospitals, neighborhood pharmacies, and pharmaceutical manufacturers participating in FEFO medicine recovery.
          </p>
        </div>

        <div className="relative w-full lg:w-72 shrink-0">
          <Search
            className="w-4 h-4 text-[#647482] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search partner, city, specialty..."
            aria-label="Search partners"
            className="w-full min-h-[44px] pl-10 pr-9 py-2 text-sm bg-white border border-[#C3D0CE] rounded-xl text-[#0F1B24] placeholder:text-[#647482] focus:outline-none focus:ring-2 focus:ring-[#0891B2]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear partner search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 inline-flex items-center justify-center rounded-md text-[#647482] hover:text-[#0F1B24] hover:bg-[#EAF1F0] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Colorful Fast-Tap Partner Category Cards */}
      <div
        role="group"
        aria-label="Filter partners by organization type"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        {(
          [
            {
              id: 'All',
              label: 'All Partners',
              sub: 'Full demo network',
              Icon: Building2,
              idle: 'bg-white/95 border-[#DCE5E4] text-[#0F1B24] hover:border-[#0F1B24]/30',
              active: 'bg-[#0F1B24] border-[#0F1B24] text-white shadow-[0_6px_18px_rgba(15,27,36,0.2)]',
              idleIcon: 'bg-[#EAF1F0] text-[#0F1B24]',
              idleBadge: 'bg-[#EAF1F0] text-[#0F1B24]',
            },
            {
              id: 'Hospital',
              label: 'Hospitals',
              sub: 'Flagship care centers',
              Icon: Hospital,
              idle: 'bg-gradient-to-br from-[#FEECEF] to-[#FFF7F8] border-[#F9C6D0] text-[#9F1239] hover:border-[#E11D48]/50',
              active: 'bg-gradient-to-br from-[#E11D48] to-[#BE123C] border-[#BE123C] text-white shadow-[0_6px_18px_rgba(225,29,72,0.25)]',
              idleIcon: 'bg-[#E11D48] text-white',
              idleBadge: 'bg-white text-[#BE123C]',
            },
            {
              id: 'Pharmacy',
              label: 'Pharmacies',
              sub: 'OCR drop-off & pickup',
              Icon: FlaskConical,
              idle: 'bg-gradient-to-br from-[#E6F7FA] to-[#F4FCFD] border-[#BCE6F0] text-[#0E7490] hover:border-[#0891B2]/50',
              active: 'bg-gradient-to-br from-[#0891B2] to-[#0E7490] border-[#0E7490] text-white shadow-[0_6px_18px_rgba(8,145,178,0.25)]',
              idleIcon: 'bg-[#0891B2] text-white',
              idleBadge: 'bg-white text-[#0E7490]',
            },
            {
              id: 'Medicine Company',
              label: 'Pharma Labs',
              sub: 'Medicine manufacturers',
              Icon: Factory,
              idle: 'bg-gradient-to-br from-[#F1EEFD] to-[#F9F8FF] border-[#D8CFF8] text-[#4C1D95] hover:border-[#6D28D9]/50',
              active: 'bg-gradient-to-br from-[#6D28D9] to-[#5B21B6] border-[#5B21B6] text-white shadow-[0_6px_18px_rgba(109,40,217,0.25)]',
              idleIcon: 'bg-[#6D28D9] text-white',
              idleBadge: 'bg-white text-[#5B21B6]',
            },
          ] as const
        ).map(({ id, label, sub, Icon, idle, active, idleIcon, idleBadge }) => {
          const isActive = filterType === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={isActive}
              onClick={() => setFilterType(id)}
              className={`fast-tap text-left p-4 rounded-2xl border flex flex-col gap-2.5 cursor-pointer shadow-[0_2px_10px_rgba(15,27,36,0.03)] ${
                isActive ? active : idle
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span
                  className={`inline-flex items-center justify-center w-9 h-9 rounded-xl shrink-0 ${
                    isActive ? 'bg-white/20 text-white' : idleIcon
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={2} />
                </span>
                <span
                  className={`font-mono text-xs font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                    isActive ? 'bg-white/22 text-white' : idleBadge
                  }`}
                >
                  {counts[id]}
                </span>
              </div>
              <div>
                <p className="font-display text-base sm:text-lg font-medium leading-tight">
                  {label}
                </p>
                <p className={`mt-0.5 text-[11px] ${isActive ? 'text-white/80' : 'opacity-80'}`}>
                  {sub}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Partner Grid */}
      {filtered.length === 0 ? (
        <div className="py-16 px-6 text-center bg-white border border-[#DCE5E4] rounded-2xl">
          <p className="font-display text-xl text-[#0F1B24]">No matching partners</p>
          <p className="mt-1.5 text-sm text-[#647482]">Try clearing your search or choosing another category.</p>
          <button
            type="button"
            onClick={() => {
              setFilterType('All');
              setSearch('');
            }}
            className="fast-tap mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#0891B2] rounded-xl cursor-pointer"
          >
            Show All Demo Partners
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6">
          {filtered.map((partner, idx) => (
            <article
              key={partner.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelected(partner)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelected(partner);
                }
              }}
              style={{ animationDelay: `${Math.min(idx, 9) * 30}ms` }}
              className={`card-enter fast-tap group bg-white border border-[#DCE5E4] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_rgba(15,27,36,0.04)] hover:shadow-[0_14px_30px_-8px_rgba(15,27,36,0.12)] flex flex-col cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0891B2] ${partner.accentBorder}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center font-display text-lg font-semibold shrink-0 ${partner.avatarBg} ${partner.avatarText}`}
                >
                  {partner.monogram}
                </div>
                <span
                  className={`inline-flex items-center px-2.5 py-1 text-[11px] font-semibold rounded-lg border ${partner.badgeClass}`}
                >
                  {partner.type}
                </span>
              </div>

              <h2 className="mt-4 font-display text-xl font-medium text-[#0F1B24] group-hover:text-[#0F5C4D] transition-colors leading-snug">
                {partner.name}
              </h2>
              <p className="mt-1 text-xs text-[#465764] leading-relaxed">{partner.tagline}</p>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#647482]">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  {partner.city}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#0F1B24] font-medium tabular-nums">
                  {partner.scaleValue}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E6F4F0] text-[#0F5C4D] font-medium">
                  <CheckCircle2 className="w-3 h-3" />
                  FEFO Ready
                </span>
                {partner.coldChainCertified && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EAF2FE] text-[#1D4ED8] font-medium">
                    <Snowflake className="w-3 h-3" />
                    Cold-Chain
                  </span>
                )}
              </div>

              <div className="mt-auto pt-5 flex items-center justify-between gap-2 border-t border-[#EDF1F3]">
                <span className="font-mono text-[11px] text-[#647482] truncate">
                  {partner.demoUrl.replace('https://', '')}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F5C4D] whitespace-nowrap shrink-0">
                  Profile
                  <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Disclaimer note */}
      <p className="text-xs text-[#647482] text-center leading-relaxed pt-2">
        All hospitals, pharmacies, medicine companies, websites (<span className="font-mono">.example</span>), and email addresses listed on this demo tab are entirely fictional placeholders created to showcase how a partner directory works inside MediBridge.
      </p>

      {/* Partner Profile Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="partner-drawer-title"
        >
          <div
            className="backdrop-fade absolute inset-0 bg-[#0F1B24]/40 backdrop-blur-[1px]"
            onClick={() => setSelected(null)}
            aria-hidden="true"
          />

          <aside className="sheet-enter relative z-10 w-full md:max-w-lg bg-white max-h-[90dvh] md:max-h-none md:h-full rounded-t-2xl md:rounded-none overflow-y-auto shadow-2xl flex flex-col">
            <div className="md:hidden pt-2.5 flex justify-center shrink-0" aria-hidden="true">
              <div className="w-10 h-1 rounded-full bg-[#C3D0CE]" />
            </div>

            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-white/95 backdrop-blur-sm border-b border-[#DCE5E4]">
              <span className="text-xs font-semibold text-[#0E7490]">
                Demo Partner Profile · Fictional
              </span>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close partner details"
                className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-[#465764] hover:text-[#0F1B24] hover:bg-[#EAF1F0] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 sm:p-8 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] space-y-6">
              <div className="flex items-start gap-4">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center font-display text-2xl font-semibold shrink-0 ${selected.avatarBg} ${selected.avatarText}`}
                >
                  {selected.monogram}
                </div>
                <div className="space-y-1.5">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold rounded-lg border ${selected.badgeClass}`}
                  >
                    {selected.type}
                  </span>
                  <h2
                    id="partner-drawer-title"
                    className="font-display text-2xl sm:text-3xl font-medium text-[#0F1B24] leading-tight"
                  >
                    {selected.name}
                  </h2>
                  <p className="text-xs text-[#647482] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    {selected.city} · {selected.region} · Est. {selected.established}
                  </p>
                </div>
              </div>

              <p className="text-sm text-[#465764] leading-relaxed">{selected.description}</p>

              <dl className="divide-y divide-[#EDF1F3] border-y border-[#DCE5E4] text-sm">
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#647482]">{selected.scaleLabel}</dt>
                  <dd className="font-mono font-semibold text-[#0F1B24] tabular-nums">
                    {selected.scaleValue}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#647482]">FEFO dispatch intake</dt>
                  <dd className="font-medium text-[#0F5C4D]">Enabled (6+ mo rule)</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#647482]">Cold-chain capability</dt>
                  <dd className="font-medium text-[#0F1B24]">
                    {selected.coldChainCertified ? 'Certified 2–8°C' : 'Ambient / Cool (<25°C)'}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-3">
                  <dt className="text-[#647482] inline-flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    Demo link
                  </dt>
                  <dd className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs text-[#0E7490] truncate">
                      {selected.demoUrl.replace('https://', '')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(selected.demoUrl, 'url')}
                      aria-label="Copy demo link"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0E7490] bg-[#E6F7FA] rounded-md cursor-pointer shrink-0"
                    >
                      {copiedId === 'url' ? (
                        <>
                          <Check className="w-3 h-3" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy
                        </>
                      )}
                    </button>
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-3">
                  <dt className="text-[#647482]">Demo email</dt>
                  <dd className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs text-[#0F1B24] truncate">
                      {selected.demoEmail}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(selected.demoEmail, 'email')}
                      aria-label="Copy demo email"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#465764] bg-[#EAF1F0] rounded-md cursor-pointer shrink-0"
                    >
                      {copiedId === 'email' ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </dd>
                </div>
              </dl>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#0F1B24]">Key specialties</p>
                <div className="flex flex-wrap gap-2">
                  {selected.specialties.map((spec) => (
                    <span
                      key={spec}
                      className="px-2.5 py-1 text-xs font-medium bg-[#F2F7F6] text-[#0F1B24] border border-[#DCE5E4] rounded-lg"
                    >
                      {spec}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#0F1B24]">Accepted medicine categories</p>
                <div className="flex flex-wrap gap-2">
                  {selected.acceptedCategories.map((cat) => (
                    <span
                      key={cat}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg border ${selected.badgeClass}`}
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              </div>

              <div className="p-3.5 bg-[#F2F7F6] border border-[#DCE5E4] rounded-xl flex items-start gap-2.5 text-xs text-[#465764]">
                <ShieldCheck className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                <span>
                  This is a fictional sample partner profile for demonstration. No real-world affiliation or external endpoint is implied.
                </span>
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    onNavigateDonate();
                  }}
                  className="fast-tap flex-1 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer"
                >
                  Scan &amp; Donate Here
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    onNavigateBrowse();
                  }}
                  className="fast-tap flex-1 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-[#0F5C4D] bg-[#E6F4F0] hover:bg-[#D7EDE6] border border-[#BFE0D6] rounded-xl cursor-pointer"
                >
                  Browse FEFO Queue
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
};
