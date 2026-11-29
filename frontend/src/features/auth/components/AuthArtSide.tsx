'use client';

import Image from 'next/image';
import Link from 'next/link';
import React from 'react';
import { useBrandConfig } from '@/features/system-settings/hooks/useBrandConfig';

export function AuthArtSide() {
  const { centerName, centerLogo } = useBrandConfig();

  return (
    <div
      className="hidden lg:flex lg:w-[35%] xl:w-[33%] relative overflow-hidden bg-[var(--surface)] border-r border-[var(--line)] flex-col justify-between p-5 xl:p-7 select-none"
    >
      {/* Brand Header */}
      <Link href="/login" className="flex items-center gap-3 focus:outline-none z-10 group">
        {centerLogo ? (
          <Image
            src={centerLogo}
            alt=""
            width={48}
            height={48}
            unoptimized
            aria-hidden="true"
            className="h-12 w-12 flex-none rounded-lg border border-[var(--line)] bg-white object-contain p-0.5 shadow-xs"
          />
        ) : (
          <Image
            src="/images/nihao-coc-bien.png"
            alt=""
            width={40}
            height={51}
            unoptimized
            aria-hidden="true"
            className="h-12 w-auto flex-none object-contain"
          />
        )}
        <div data-bamboo-clear className="min-w-0">
          <div className="font-bold text-base tracking-tight text-[var(--ink)] leading-tight group-hover:text-[var(--red)] transition-colors">
            {centerName}
          </div>
          <div className="text-xs text-[var(--ink-2)] mt-0.5 flex items-center gap-1 font-medium">
            <span>Nihao</span>
            <span lang="zh-Hans" className="font-han text-[13px] font-semibold text-[var(--ink)] tracking-wider">
              汉语小站
            </span>
          </div>
        </div>
      </Link>

      <div data-bamboo-clear className="relative z-10 my-auto flex items-center justify-center px-2" aria-hidden="true">
        <Image
          src="/images/chu-nihao-xanh-dam.png"
          alt=""
          width={280}
          height={142}
          unoptimized
          priority
          className="w-full max-w-[220px] xl:max-w-[260px] h-auto select-none pointer-events-none"
        />
      </div>

      {/* Quote */}
      <div data-bamboo-clear className="border-l-[3px] border-[#52B48C] pl-3.5 xl:pl-4 z-10">
        <p lang="zh-Hans" className="font-han text-lg xl:text-xl font-semibold tracking-wide text-[var(--ink)] mb-1.5 leading-snug">
          千里之行，始于足下
        </p>
        <p className="text-[11px] 2xl:text-xs font-medium text-[var(--ink-2)] leading-relaxed">
          &ldquo;Hành trình vạn dặm bắt đầu từ bước chân đầu tiên&rdquo; —{' '}
          <span className="font-semibold text-[var(--ink)]">Lão Tử</span>
        </p>
      </div>
    </div>
  );
}
