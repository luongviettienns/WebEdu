'use client';

import Image from 'next/image';
import Link from 'next/link';
import React from 'react';
import { useBrandConfig } from '@/features/system-settings/hooks/useBrandConfig';

interface SidebarBrandProps {
  homeHref?: string;
  onNavigate?: () => void;
}

export function SidebarBrand({ homeHref = '/login', onNavigate }: SidebarBrandProps) {
  const { centerName, centerLogo } = useBrandConfig();

  return (
    <div className="px-3 pt-4 pb-2 border-b border-[var(--line)]">
      <Link
        href={homeHref}
        onClick={onNavigate}
        className="flex items-center gap-2.5 focus:outline-none group"
      >
        {centerLogo ? (
          <Image
            src={centerLogo}
            alt={centerName}
            width={36}
            height={36}
            unoptimized
            className="h-9 w-9 rounded border border-[var(--line)] object-contain bg-white flex-none"
          />
        ) : (
          <Image
            src="/images/nihao-coc-bien.png"
            alt=""
            width={36}
            height={46}
            unoptimized
            aria-hidden="true"
            className="h-10 w-auto flex-none object-contain"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="font-bold text-[15px] leading-tight text-[var(--ink)] truncate group-hover:text-[var(--red)] transition-colors">
            {centerName}
          </div>
          <div className="text-[11.5px] text-[var(--ink-2)] truncate mt-0.5 font-normal">
            Quản lý lớp học · <span lang="zh-Hans" className="font-han text-[12px]">汉语中心</span>
          </div>
        </div>
      </Link>
    </div>
  );
}
