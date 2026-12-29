'use client';

import React from 'react';
import { Montserrat } from 'next/font/google';
import Image from 'next/image';
import Link from 'next/link';
import { useAuth } from '@clerk/nextjs';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';

const font = Montserrat({
  weight: ['600', '700'],
  subsets: ['latin'],
});

const LandingNavbar = () => {
  const { isSignedIn } = useAuth();

  return (
    <nav className="sticky top-0 z-50 px-4 sm:px-6 py-4 backdrop-blur-xl bg-[#111827]/75 border-b border-white/[0.06]">
      <div className="flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3 group">
          <div className="relative h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500/25 via-purple-500/25 to-pink-500/25 p-1.5 ring-1 ring-indigo-400/30 transition-transform group-hover:scale-105">
            <div className="relative h-full w-full">
              <Image fill alt="AI Suite Logo" src="/logo.png" className="object-contain" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <h1
              className={cn(
                'text-xl sm:text-2xl font-bold tracking-tight text-white',
                font.className
              )}
            >
              AI Suite
            </h1>
            <span className="inline-flex items-center rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-white shadow-md shadow-indigo-500/30">
              2.0
            </span>
          </div>
        </Link>

        <div className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
          <a href="#features" className="hover:text-white transition-colors">
            Capabilities
          </a>
          <a href="#architecture" className="hover:text-white transition-colors">
            Multi-Provider Router
          </a>
          <Link href="/dashboard" className="hover:text-white transition-colors">
            Command Center
          </Link>
        </div>

        <div className="flex items-center gap-2.5">
          {!isSignedIn && (
            <Link href="/sign-in">
              <Button
                variant="ghost"
                className="rounded-full text-slate-200 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                Sign In
              </Button>
            </Link>
          )}
          <Link href={isSignedIn ? '/dashboard' : '/sign-up'}>
            <Button className="rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 text-white hover:opacity-95 shadow-lg shadow-indigo-500/25 border-0 cursor-pointer">
              {isSignedIn ? 'Open Dashboard' : 'Get Started'}
              <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
    </nav>
  );
};

export default LandingNavbar;
