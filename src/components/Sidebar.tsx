"use client";

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Fuel,
  Radio,
  PackageCheck,
  CreditCard,
  Receipt,
  Users,
  Building2,
  ChevronRight,
  ShieldAlert,
  BarChart2,
  FileSpreadsheet,
  Menu,
  X
} from 'lucide-react';

interface SidebarProps {
  userRole: 'SUPER_ADMIN' | 'GERANT' | 'CHEF_PISTE' | 'CAISSIER';
  stationName: string;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
  onToggleMobile?: () => void;
}

export default function Sidebar({
  userRole,
  stationName,
  isOpenMobile,
  onCloseMobile,
  onToggleMobile
}: SidebarProps) {
  const pathname = usePathname();

  const navItems = [
    { href: '/', label: 'Tableau de Bord', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'GERANT', 'CHEF_PISTE', 'CAISSIER'] },
    { href: '/telematics', label: 'Cuves & Sondes IoT', icon: Radio, roles: ['SUPER_ADMIN', 'GERANT', 'CHEF_PISTE'], badge: 'LIVE' },
    { href: '/statistiques', label: 'Statistiques & Rapports', icon: BarChart2, roles: ['SUPER_ADMIN', 'GERANT'] },
    { href: '/carburants', label: 'Carburants & Pompes', icon: Fuel, roles: ['SUPER_ADMIN', 'GERANT', 'CHEF_PISTE'] },
    { href: '/abonnes', label: 'Abonnés & Factures', icon: CreditCard, roles: ['SUPER_ADMIN', 'GERANT', 'CAISSIER', 'CHEF_PISTE'] },
    { href: '/caisse', label: 'Caisse & Dépenses', icon: Receipt, roles: ['SUPER_ADMIN', 'GERANT', 'CAISSIER'] },
    { href: '/factures', label: 'Historique Factures', icon: FileSpreadsheet, roles: ['SUPER_ADMIN', 'GERANT', 'CAISSIER', 'CHEF_PISTE'], badge: 'DOCS' },
    { href: '/lubrifiants', label: 'Lubrifiants & Gaz', icon: PackageCheck, roles: ['SUPER_ADMIN', 'GERANT', 'CHEF_PISTE'] },
    { href: '/rh-salaires', label: 'RH & Bulletins Paie', icon: Users, roles: ['SUPER_ADMIN', 'GERANT'] },
    { href: '/stations', label: 'Console Multi-Stations', icon: Building2, roles: ['SUPER_ADMIN'] },
  ];

  // Raccourcis pour la barre de navigation inférieure mobile (Bottom Nav)
  const bottomNavItems = [
    { href: '/', label: 'Dashboard', icon: LayoutDashboard },
    ...(userRole !== 'CAISSIER' ? [{ href: '/carburants', label: 'Pompes', icon: Fuel }] : []),
    { href: '/abonnes', label: 'Abonnés', icon: CreditCard },
    ...(userRole !== 'CHEF_PISTE' ? [{ href: '/caisse', label: 'Caisse', icon: Receipt }] : [{ href: '/telematics', label: 'Sondes', icon: Radio }]),
  ];

  const renderNavList = (onItemClick?: () => void) => (
    <div className="flex flex-col justify-between h-full">
      <div>
        {/* Active Station Context Banner */}
        <div className="mb-4 md:mb-6 p-3 rounded-xl bg-slate-900/90 border border-slate-800 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-16 h-16 bg-red-600/10 rounded-full blur-xl pointer-events-none"></div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Station Active</div>
          <div className="font-extrabold text-sm text-white truncate flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            {stationName}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[11px] text-slate-400">
            <span>Rôle :</span>
            <span className="font-semibold text-red-400">{userRole}</span>
          </div>
        </div>

        {/* Navigation Menu */}
        <nav className="space-y-1">
          <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Modules de Gestion
          </div>
          {navItems.map((item) => {
            const isAllowed = item.roles.includes(userRole);
            const isActive = pathname === item.href;
            const Icon = item.icon;

            if (!isAllowed) return null;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onItemClick}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 ${isActive
                    ? 'bg-red-600 text-white shadow-lg shadow-red-600/30 font-bold'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {item.badge && (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 animate-pulse">
                      {item.badge}
                    </span>
                  )}
                  {isActive && <ChevronRight className="w-3.5 h-3.5 opacity-80" />}
                </div>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Security & Audit Footer */}
      <div className="pt-4 mt-4 border-t border-slate-900">
        <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-900/60 text-[11px] text-slate-400 border border-slate-800/50">
          <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="leading-tight">
            <span className="font-bold text-slate-300 block">Horodatage Certifié</span>
            <span>Toutes actions tracées</span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Drawer Backdrop */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-[55] bg-black/75 backdrop-blur-sm md:hidden transition-opacity duration-300"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Mobile Drawer (Slide-over latéral) */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-[60] w-72 max-w-[85vw] bg-slate-950 border-r border-slate-800/90 p-4 flex flex-col justify-between md:hidden transition-transform duration-300 ease-in-out shadow-2xl overflow-y-auto ${isOpenMobile ? 'translate-x-0' : '-translate-x-full'
          }`}
      >
        <div>
          {/* Mobile Drawer Header */}
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <div className="p-1 px-1.5 rounded-lg bg-white shadow-sm border border-slate-700/50">
                <img src="/logo.png" alt="ETS. CAMARABA & FRÈRE" className="h-6 w-auto object-contain" />
              </div>
              <div>
                <span className="font-black text-white text-xs block leading-none">ETS. CAMARABA & FRÈRE</span>
                <span className="text-[10px] text-red-500 font-semibold">Station Service</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Fermer le menu"
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {renderNavList(onCloseMobile)}
        </div>
      </aside>

      {/* Desktop Sidebar (Permanent) */}
      <aside className="w-64 bg-slate-950 border-r border-slate-800/80 p-4 flex flex-col justify-between hidden md:flex sticky top-[65px] h-[calc(100vh-65px)] overflow-y-auto shrink-0">
        {renderNavList()}
      </aside>

      {/* Mobile Bottom Navigation Bar (Barre fixe en bas d'écran sur smartphone) */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-xl border-t border-slate-800/90 px-2 py-1.5 flex items-center justify-around md:hidden shadow-2xl">
        {bottomNavItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onCloseMobile}
              className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl text-[10px] font-bold transition-all ${isActive
                  ? 'text-red-500 font-black'
                  : 'text-slate-400 hover:text-slate-200'
                }`}
            >
              <div className={`p-1.5 rounded-xl transition ${isActive ? 'bg-red-600/20 text-red-500' : 'text-slate-400'}`}>
                <Icon className="w-5 h-5" />
              </div>
              <span className="mt-0.5 truncate max-w-[64px]">{item.label}</span>
            </Link>
          );
        })}

        {/* 5ème bouton : Ouvre/ferme le tiroir latéral complet */}
        <button
          type="button"
          onClick={onToggleMobile}
          className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl text-[10px] font-bold transition-all cursor-pointer ${isOpenMobile ? 'text-red-500 font-black' : 'text-slate-400 hover:text-slate-200'
            }`}
        >
          <div className={`p-1.5 rounded-xl transition ${isOpenMobile ? 'bg-red-600/20 text-red-500' : 'text-slate-400'}`}>
            {isOpenMobile ? <X className="w-5 h-5 text-red-500" /> : <Menu className="w-5 h-5" />}
          </div>
          <span className="mt-0.5">Menu</span>
        </button>
      </nav>
    </>
  );
}
