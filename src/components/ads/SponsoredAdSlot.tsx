import React, { useEffect, useState } from 'react';
import { ExternalLink, Sparkles, X } from 'lucide-react';
import {
  AdCampaign,
  AdPlacementSlot,
  AD_CATEGORY_LABELS,
} from '../../foundation/ads/types';
import { platformAdService } from '../../foundation/ads/PlatformAdService';

interface SponsoredAdSlotProps {
  slot: AdPlacementSlot;
  role?: string | null;
  className?: string | null;
  schoolName?: string | null;
  schoolAddress?: string | null;
  adExempt?: boolean;
  wrapperClassName?: string;
}

export default function SponsoredAdSlot({
  slot,
  role,
  className,
  schoolName,
  schoolAddress,
  adExempt = false,
  wrapperClassName = '',
}: SponsoredAdSlotProps) {
  const [campaign, setCampaign] = useState<AdCampaign | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let mounted = true;
    setHidden(false);

    platformAdService
      .resolveMatchingCampaign({
        slot,
        role,
        className,
        schoolName,
        schoolAddress,
        adExempt,
      })
      .then((matched) => {
        if (!mounted) return;
        setCampaign(matched);
        if (matched) {
          platformAdService.recordImpression(matched.id, slot);
        }
      });

    return () => {
      mounted = false;
    };
  }, [slot, role, className, schoolName, schoolAddress, adExempt]);

  if (!campaign || hidden) {
    return null;
  }

  const handleClick = () => {
    platformAdService.recordClick(campaign.id);
  };

  const categoryLabel = AD_CATEGORY_LABELS[campaign.category] || campaign.category;

  // Compact vertical/horizontal card for School Login page
  if (slot === 'LOGIN_CARD') {
    return (
      <div className={`print:hidden ${wrapperClassName}`}>
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden hover:border-blue-300 transition-colors">
          <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
              <Sparkles className="w-3 h-3" />
              Sponsor Pendidikan • {categoryLabel}
            </span>
            <span className="truncate max-w-[120px] font-medium text-slate-400">
              {campaign.sponsorName}
            </span>
          </div>
          <a
            href={campaign.targetUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={handleClick}
            className="flex items-center gap-3.5 p-4 group"
          >
            {campaign.imageUrl && (
              <img
                src={campaign.imageUrl}
                alt={campaign.headline}
                className="w-16 h-16 rounded-xl object-cover flex-shrink-0 border border-slate-100 bg-slate-50"
              />
            )}
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-slate-900 group-hover:text-blue-700 transition-colors line-clamp-1">
                {campaign.headline}
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 line-clamp-2 leading-relaxed">
                {campaign.description}
              </p>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 mt-1.5 group-hover:underline">
                {campaign.ctaText}
                <ExternalLink className="w-3 h-3" />
              </span>
            </div>
          </a>
        </div>
      </div>
    );
  }

  // Public Website & PPDB Sponsor Strip (above school footer)
  if (slot === 'PUBLIC_WEBSITE') {
    return (
      <section className={`print:hidden bg-slate-50 border-t border-slate-200/80 py-8 ${wrapperClassName}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-2.5 bg-gradient-to-r from-blue-50 to-emerald-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-blue-800">
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                Mitra & Sponsor Pendidikan Terkurasi • {categoryLabel}
              </span>
              <span className="text-slate-500 font-medium">
                Didukung oleh <strong className="text-slate-700">{campaign.sponsorName}</strong>
              </span>
            </div>
            <div className="p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
              <div className="flex items-start sm:items-center gap-4 min-w-0">
                {campaign.imageUrl && (
                  <img
                    src={campaign.imageUrl}
                    alt={campaign.headline}
                    className="w-20 h-20 sm:w-24 sm:h-20 rounded-xl object-cover flex-shrink-0 border border-slate-100 bg-slate-50"
                  />
                )}
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                    {campaign.headline}
                  </h3>
                  <p className="text-sm text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                    {campaign.description}
                  </p>
                </div>
              </div>
              <a
                href={campaign.targetUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={handleClick}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm whitespace-nowrap transition-colors shrink-0"
              >
                {campaign.ctaText}
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Default: Slim, school-friendly DASHBOARD_BANNER (placed cleanly below main workspace)
  return (
    <div className={`print:hidden ${wrapperClassName}`}>
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
            <Sparkles className="w-3 h-3" />
            Sponsor Pendidikan & Kesehatan Anak • {categoryLabel}
          </span>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-slate-400">
              Mitra: <strong className="text-slate-600">{campaign.sponsorName}</strong>
            </span>
            <button
              type="button"
              onClick={() => setHidden(true)}
              title="Sembunyikan sementara"
              className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            {campaign.imageUrl && (
              <img
                src={campaign.imageUrl}
                alt={campaign.headline}
                className="w-14 h-14 rounded-lg object-cover flex-shrink-0 border border-slate-100 bg-slate-50"
              />
            )}
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 line-clamp-1">
                {campaign.headline}
              </div>
              <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                {campaign.description}
              </p>
            </div>
          </div>
          <a
            href={campaign.targetUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={handleClick}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap transition-colors shrink-0"
          >
            {campaign.ctaText}
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
