import React, { useState } from 'react';
import { Hexagon, X, Mail, MapPin, Phone } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface FooterProps {
  onNavigate: (view: string, param?: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const [contactOpen, setContactOpen] = useState(false);

  return (
    <footer className="bg-[#F3F1EC] text-[#18241E] border-t border-[#E5E3DC]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-8 border-b border-[#E5E3DC]">
          <div
            onClick={() => onNavigate('landing')}
            className="flex items-center space-x-2.5 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-[#FDF9F0] border border-[#F3E2BA] flex items-center justify-center">
              <Hexagon className="w-4 h-4 text-[#D19428] fill-[#D19428]/20" />
            </div>
            <span className="font-serif text-lg font-bold tracking-tight text-[#18241E]">
              Honey <span className="text-[#B67B17] font-semibold">Chain</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#5E6661]">
            <button onClick={() => onNavigate('landing')} className="hover:text-[#18241E] cursor-pointer">
              Home
            </button>
            <button onClick={() => onNavigate('landing', 'verify-section')} className="hover:text-[#18241E] cursor-pointer">
              Verify Batch
            </button>
            {user ? (
              <>
                <button onClick={() => onNavigate('customer')} className="hover:text-[#18241E] cursor-pointer">
                  Honey Catalog
                </button>
                <button onClick={() => onNavigate('iot')} className="hover:text-[#18241E] cursor-pointer">
                  Hive Monitor
                </button>
                <button onClick={() => onNavigate('reports')} className="hover:text-[#18241E] cursor-pointer">
                  Ledger
                </button>
              </>
            ) : (
              <>
                <button onClick={() => onNavigate('landing', 'about')} className="hover:text-[#18241E] cursor-pointer">
                  About
                </button>
                <button onClick={() => onNavigate('auth', 'login')} className="hover:text-[#18241E] cursor-pointer">
                  Sign In
                </button>
              </>
            )}
            <button onClick={() => setContactOpen(true)} className="hover:text-[#18241E] cursor-pointer">
              Contact
            </button>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-[#707872] gap-2">
          <div>&copy; {new Date().getFullYear()} Honey Chain</div>
          <div>Every Drop Has a Story</div>
        </div>
      </div>

      {contactOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="bg-white text-[#18241E] rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-[#E5E3DC]">
            <div className="flex items-center justify-between pb-3 border-b border-[#F3F1EC]">
              <h3 className="font-serif text-lg font-bold">Contact</h3>
              <button
                onClick={() => setContactOpen(false)}
                className="p-1.5 rounded-lg text-[#707872] hover:bg-[#FAF9F6] hover:text-[#18241E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] flex items-center space-x-3">
                <Mail className="w-4 h-4 text-[#B67B17]" />
                <span>support@hivetrace.io</span>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] flex items-center space-x-3">
                <Phone className="w-4 h-4 text-[#B67B17]" />
                <span>1800-425-HONEY</span>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E3DC] flex items-center space-x-3">
                <MapPin className="w-4 h-4 text-[#B67B17]" />
                <span>Bengaluru &amp; Sirsi Reserve</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
};
