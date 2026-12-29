import Navbar from '@/components/navbar';
import Sidebar from '@/components/sidebar';
import React from 'react';

const DashboardLayout = ({ children }: { children: React.ReactNode }) => {
  return (
    <div className="min-h-screen relative bg-background text-foreground">
      <div className="hidden md:flex md:flex-col md:fixed md:w-72 md:inset-y-0 z-50">
        <Sidebar />
      </div>
      <main className="md:pl-72 flex flex-col min-h-screen">
        <Navbar />
        <div className="flex-1 w-full max-w-[1600px] mx-auto px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </div>
      </main>
    </div>
  );
};

export default DashboardLayout;
