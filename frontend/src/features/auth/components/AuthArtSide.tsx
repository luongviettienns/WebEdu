'use client';

import Image from 'next/image';
import Link from 'next/link';
import React from 'react';
import { useBrandConfig } from '@/features/system-settings/hooks/useBrandConfig';

export function AuthArtSide() {
  const { centerName, centerLogo } = useBrandConfig();

  return (
    <div
      className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-[var(--surface)] border-r border-[var(--line)] flex-col justify-between p-10 select-none"
    >
      {/* Brand Header */}
      <Link href="/login" className="flex items-center gap-3 focus:outline-none z-10 group">
        {centerLogo ? (
          <Image
            src={centerLogo}
            alt=""
            width={40}
            height={40}
            unoptimized
            aria-hidden="true"
            className="h-10 w-10 flex-none rounded-lg border border-[var(--line)] bg-white object-contain p-0.5 shadow-xs"
          />
        ) : (
          <div className="seal flex-none" aria-hidden="true">
            汉
          </div>
        )}
        <div data-bamboo-clear>
          <div className="font-bold text-base tracking-tight text-[var(--ink)] leading-tight group-hover:text-[var(--red)] transition-colors">
            {centerName}
          </div>
          <div className="text-xs text-[var(--ink)] mt-0.5 flex items-center gap-1.5 font-medium">
            <span>Trung tâm tiếng Trung</span>
            <span className="text-[var(--ink-3)]">·</span>
            <span lang="zh-Hans" className="font-han text-[13px] font-semibold text-[var(--ink)] tracking-wider">
              汉语学习中心
            </span>
          </div>
        </div>
      </Link>

      <div className="relative z-10 my-auto flex items-center justify-center" aria-hidden="true">
        <div lang="zh-Hans" className="font-han font-bold text-[240px] leading-none text-[var(--jade)] opacity-85 select-none pointer-events-none">
          学
        </div>

        {/* Tilted Vermilion Seal Stamp: -7 deg */}
        <div
          lang="zh-Hans"
          className="absolute right-8 top-1/2 -translate-y-1/2 w-20 h-20 border-[2.5px] border-[var(--red)] rounded-md text-[var(--red)] font-han font-bold text-[18px] leading-snug flex flex-col items-center justify-center text-center shadow-xs bg-white/60 backdrop-blur-xs pointer-events-none"
          style={{ transform: 'rotate(-7deg)' }}
        >
          <span>天地</span>
          <span>汉语</span>
        </div>
      </div>

      {/* Lunyu Quote */}
      <div data-bamboo-clear className="border-l-[3px] border-[var(--red)] pl-4 max-w-[44ch] z-10">
        <p lang="zh-Hans" className="font-han text-xl font-semibold tracking-wide text-[var(--ink)] mb-1.5 leading-snug">
          学而时习之，不亦说乎？
        </p>
        <p className="text-xs font-medium text-[var(--ink-2)] leading-relaxed">
          &ldquo;Học mà thường ôn luyện, chẳng phải vui sao?&rdquo; —{' '}
          <span className="font-semibold text-[var(--ink)]">Luận Ngữ (<span lang="zh-Hans" className="font-han">论语</span>)</span>
        </p>
      </div>
    </div>
  );
}
