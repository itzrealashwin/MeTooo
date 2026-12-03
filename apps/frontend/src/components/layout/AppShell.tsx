import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import metoooMark from '../../assets/metooo-mark.svg';

export interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-6">
        <header className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={metoooMark} alt="Metooo logo" className="h-10 w-10 rounded-xl shadow" />
            <div>
              <span className="text-lg font-bold tracking-tight text-white">Metooo</span>
              <p className="text-xs text-slate-400">Pune Metro Co-Traveller Network</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5" aria-label="Pune Metro lines">
            <span className="h-2.5 w-2.5 rounded-full bg-violet-500" title="Purple Line" />
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400" title="Aqua Line" />
            <span className="h-2.5 w-2.5 rounded-full bg-pink-500" title="Pink Line" />
          </div>
        </header>

        <nav className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-900/80 p-1">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `rounded-lg px-3 py-1.5 text-center text-xs font-medium transition ${
                isActive ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`
            }
          >
            System
          </NavLink>
          <NavLink
            to="/journey"
            className={({ isActive }) =>
              `rounded-lg px-3 py-1.5 text-center text-xs font-medium transition ${
                isActive ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`
            }
          >
            Journey
          </NavLink>
        </nav>

        <main className="flex-1">{children}</main>

        <footer className="mt-8 border-t border-slate-800/80 pt-4 text-center text-xs text-slate-500">
          Metooo Foundation • Infrastructure Verification View
        </footer>
      </div>
    </div>
  );
}
