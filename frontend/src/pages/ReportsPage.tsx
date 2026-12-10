import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Download,
  ShieldCheck,
  Award,
  Search,
  ExternalLink,
  Clock,
  AlertTriangle,
  Link2,
} from 'lucide-react';
import { batchApi, reportApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { HoneyBatch } from '../types';

const COMPLIANCE_REPORTS = [
  { id: 'honey_production', title: 'Honey Production', desc: 'Harvest volumes and floral sources.' },
  { id: 'apiary_inspection', title: 'Apiary Inspection', desc: 'Hive health and queen checks.' },
  { id: 'beekeeper_activity', title: 'Beekeeper Activity', desc: 'Farm counts and producer yields.' },
  { id: 'batch_traceability', title: 'Batch Traceability', desc: 'Batch hashes and approval records.' },
  { id: 'quality_testing', title: 'Quality Testing', desc: 'Lab moisture, HMF, and review status.' },
  { id: 'blockchain_transactions', title: 'Blockchain Transactions', desc: 'On-chain transaction receipts.' },
  { id: 'distribution', title: 'Distribution', desc: 'Warehouse and cold-chain transfers.' },
  { id: 'iot_monitoring', title: 'IoT Monitoring', desc: 'Hive temperature, humidity, and weight.' },
];

interface ReportsPageProps {
  onNavigate: (view: string, param?: string) => void;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const [batches, setBatches] = useState<HoneyBatch[]>([]);
  const [ledgerRows, setLedgerRows] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [recordTypeFilter, setRecordTypeFilter] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const loadReportsAndLedger = async () => {
    setIsLoading(true);
    try {
      const [bData, lData] = await Promise.all([
        batchApi.getBatches(),
        reportApi.getLedger({
          search: search || undefined,
          record_type: recordTypeFilter || undefined,
          verification_result: verificationFilter || undefined,
        }),
      ]);
      setBatches(bData);
      setLedgerRows(lData);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReportsAndLedger();
  }, [search, recordTypeFilter, verificationFilter]);

  const csvExportUrl = reportApi.getLedgerCsvUrl({
    search: search || undefined,
    record_type: recordTypeFilter || undefined,
    verification_result: verificationFilter || undefined,
  });

  const renderVerificationPill = (result: string) => {
    if (result === 'Verified on Sepolia') {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#18241E] text-[10px] font-bold inline-flex items-center space-x-1">
          <ShieldCheck className="w-3 h-3" />
          <span>Verified on Sepolia</span>
        </span>
      );
    }
    if (result === 'Failed') {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-[#FAE7E4] text-[#8F281C] text-[10px] font-bold inline-flex items-center space-x-1">
          <AlertTriangle className="w-3 h-3" />
          <span>Failed</span>
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-[#FBF1D9] text-[#936110] text-[10px] font-bold inline-flex items-center space-x-1">
        <Clock className="w-3 h-3" />
        <span>{result}</span>
      </span>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E5E3DC]">
        <div>
          <h1 className="font-serif text-3xl font-bold text-[#18241E]">
            Reports &amp; Ledger
          </h1>
          <p className="text-xs text-[#5E6661] mt-0.5">
            Download reports and inspect batch verification history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => reportApi.downloadComplianceReport('blockchain_transactions', 'excel')}
            className="hc-btn-secondary cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#B67B17]" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => reportApi.downloadComplianceReport('honey_production', 'excel')}
            className="hc-btn-primary cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#E2AB46]" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* 8-REPORT COMPLIANCE EXPORT SUITE (PDF & EXCEL) */}
      <div className="bg-white rounded-2xl border border-[#E5E3DC] shadow-soft p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#F3F1EC]">
          <h3 className="font-serif text-lg font-bold text-[#18241E]">
            Compliance Reports
          </h3>
          {exportMsg && (
            <span className="text-xs font-medium text-[#18241E] bg-[#FAF9F6] px-3 py-1 rounded-lg border border-[#E5E3DC]">
              {exportMsg}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {COMPLIANCE_REPORTS.map((rep) => (
            <div key={rep.id} className="p-4 rounded-2xl bg-cream-50 border border-sage-200 flex flex-col justify-between space-y-3">
              <div>
                <h4 className="font-serif text-sm font-bold text-forest-900">{rep.title}</h4>
                <p className="text-[11px] text-charcoal-700 mt-1 leading-relaxed">{rep.desc}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setExportMsg(null);
                    try {
                      await reportApi.downloadComplianceReport(rep.id, 'pdf');
                      setExportMsg(`Downloaded ${rep.title} (.pdf)`);
                    } catch (err: any) {
                      setExportMsg(err?.message || 'Sign in with authorized role to download.');
                    }
                  }}
                  className="hc-btn-primary flex-1 py-2 text-[11px]"
                >
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setExportMsg(null);
                    try {
                      await reportApi.downloadComplianceReport(rep.id, 'excel');
                      setExportMsg(`Downloaded ${rep.title} (.xlsx)`);
                    } catch (err: any) {
                      setExportMsg(err?.message || 'Sign in with authorized role to download.');
                    }
                  }}
                  className="hc-btn-secondary flex-1 py-2 text-[11px]"
                >
                  Excel (.xlsx)
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* UNIFIED LEDGER: BATCH REGISTRATIONS, BLOCKCHAIN TRANSACTIONS & EVENT HISTORY */}
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-lg font-bold text-forest-900 flex items-center space-x-2">
              <Link2 className="w-5 h-5 text-honey-600" />
              <span>Batch Registration, Blockchain Transaction &amp; Event History</span>
            </h2>
            <p className="text-xs text-sage-600">
              Filter by Batch ID, transaction hash, history type, or verification result ({ledgerRows.length} entries shown)
            </p>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-sage-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by Batch ID or Tx Hash..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-sage-300 text-xs focus:outline-none focus:ring-2 focus:ring-honey-500"
            />
          </div>
          <select
            value={recordTypeFilter}
            onChange={(e) => setRecordTypeFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-sage-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-honey-500"
          >
            <option value="">All History Types</option>
            <option value="Batch Registration">Batch Registration History</option>
            <option value="Blockchain Event">Blockchain Transaction Events</option>
            <option value="Supply Chain Event">Supply Chain Event History</option>
          </select>
          <select
            value={verificationFilter}
            onChange={(e) => setVerificationFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-sage-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-honey-500"
          >
            <option value="">All Verification Results</option>
            <option value="Verified on Sepolia">Verified on Sepolia</option>
            <option value="Unverified">Unverified / Pending</option>
            <option value="Failed">Failed</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
              <tr>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Batch ID</th>
                <th className="px-4 py-3">Product / Event</th>
                <th className="px-4 py-3">Transaction Hash</th>
                <th className="px-4 py-3">Registration Timestamp</th>
                <th className="px-4 py-3">Verification Result</th>
                <th className="px-4 py-3 text-right">Explorer / Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sage-500">
                    Loading ledger history...
                  </td>
                </tr>
              ) : ledgerRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sage-500">
                    No matching ledger records found.
                  </td>
                </tr>
              ) : (
                ledgerRows.map((row) => (
                  <tr key={row.id} className="hover:bg-cream-50">
                    <td className="px-4 py-3 font-semibold text-forest-900 whitespace-nowrap">
                      {row.record_type}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-forest-900 whitespace-nowrap">
                      {row.batch_id}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-charcoal-900">{row.product_name}</div>
                      <div className="text-[10px] text-sage-600">
                        {row.stage} &bull; {row.actor_name}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-honey-700 max-w-[170px] truncate">
                      {row.transaction_hash || 'Not submitted'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-sage-600 whitespace-nowrap">
                      {row.registration_timestamp
                        ? new Date(row.registration_timestamp).toLocaleString()
                        : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {renderVerificationPill(row.verification_result)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      {row.explorer_url && (
                        <a
                          href={row.explorer_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center space-x-1 text-forest-900 font-semibold hover:underline"
                        >
                          <span>Sepolia</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        onClick={() => onNavigate('verify-public', row.batch_id)}
                        className="text-honey-700 font-semibold hover:underline cursor-pointer"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* INDIVIDUAL BATCH PDF CERTIFICATES TABLE */}
      <div className="bg-white rounded-3xl border border-sage-200 shadow-soft overflow-hidden p-6 space-y-4">
        <h2 className="font-serif text-lg font-bold text-forest-900">
          Individual Batch PDF Reports
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 text-sage-700 text-[10px] uppercase font-bold">
              <tr>
                <th className="px-4 py-3">Batch ID</th>
                <th className="px-4 py-3">Product Name</th>
                <th className="px-4 py-3">Harvest Yield</th>
                <th className="px-4 py-3">Blockchain Status</th>
                <th className="px-4 py-3">SHA-256 Digest</th>
                <th className="px-4 py-3 text-right">Download PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-100 font-mono">
              {batches.map((b) => (
                <tr key={b.id} className="hover:bg-cream-50 transition-colors">
                  <td className="px-4 py-3.5 font-bold text-forest-900">{b.batch_id}</td>
                  <td className="px-4 py-3.5 font-sans font-semibold text-charcoal-900">{b.product_name}</td>
                  <td className="px-4 py-3.5 font-sans">{b.harvest_quantity_kg} kg</td>
                  <td className="px-4 py-3.5 font-sans">
                    <span className="px-2 py-0.5 rounded-full bg-cream-200 text-[10px] font-bold text-forest-900">
                      {b.blockchain_status || 'Not Registered'}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-sage-600 truncate max-w-[150px]">{b.record_hash}</td>
                  <td className="px-4 py-3.5 text-right font-sans">
                    <button
                      type="button"
                      onClick={() => reportApi.downloadComplianceReport(`batch_${b.batch_id}`, 'pdf')}
                      className="inline-flex items-center space-x-1 px-3.5 py-1.5 rounded-xl shadow-xs bg-forest-900 text-cream-100 text-[11px] font-bold hover:bg-forest-800 transition-colors cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-honey-400" />
                      <span>Export Record</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
