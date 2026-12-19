import React, { useState, useCallback, useEffect } from 'react';
import Layout from './components/Layout';
import Dashboard from './components/Dashboard';
import Ledger from './components/Ledger';
import Vouchers from './components/Vouchers';
import Reports from './components/Reports';
import ControlPanel from './components/ControlPanel';
import ChartOfAccounts from './components/ChartOfAccounts';
import HajiTracking from './components/HajiTracking';
import LoginForm from './components/LoginForm';
import UserGuide from './components/UserGuide';
import AutoBackupManager from './components/AutoBackupManager';
import AutoRefreshManager from './components/AutoRefreshManager';
import DailyBriefingModal from './components/DailyBriefingModal';
import DigitalVoucherVerification from './components/DigitalVoucherVerification';
import DetailedVoucherVerification from './components/DetailedVoucherVerification';
import { AccountType, AppConfig, Voucher, Account } from './types';
import { getConfig, invalidateDbCache, getAccounts, getVouchers } from './services/db';
import { invalidateHajiCache } from './services/HajiService';
import { DetailedVoucherService } from './services/DetailedVoucherService';
import { supabase } from './services/supabase';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showDailyBriefing, setShowDailyBriefing] = useState(false);
  const [briefingAccounts, setBriefingAccounts] = useState<Account[]>([]);
  const [briefingVouchers, setBriefingVouchers] = useState<Voucher[]>([]);
  const [initialReportSection, setInitialReportSection] = useState<'TD' | 'TB' | 'PL' | 'BS' | 'GL'>('TD');
  
  // Public QR Code verification from URL parameters
  const [publicVerifyParams, setPublicVerifyParams] = useState<{
    data?: string;
    num?: string;
    id?: string;
  } | null>(null);
  const [publicDetailedVerifyParams, setPublicDetailedVerifyParams] = useState<{
    data?: string;
    num?: string;
    id?: string;
  } | null>(null);

  // Cross-tab action state
  const [intent, setIntent] = useState<{ type: 'EDIT' | 'VIEW', voucher: Voucher } | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);

  const refreshConfig = useCallback(async () => {
    const freshConfig = await getConfig();
    setConfig(freshConfig);
  }, []);

  const loadBriefingData = useCallback(async () => {
    try {
      const [accs, vchs] = await Promise.all([
        getAccounts(),
        getVouchers()
      ]);
      setBriefingAccounts(accs);
      setBriefingVouchers(vchs);
    } catch (e) {
      console.error("Failed to load briefing data:", e);
    }
  }, []);

  const handleGlobalRefresh = useCallback(() => {
    invalidateDbCache();
    invalidateHajiCache();
    setRefreshKey(prev => prev + 1);
    loadBriefingData();
  }, [loadBriefingData]);

  useEffect(() => {
    if (isAuthenticated) {
      loadBriefingData();
      DetailedVoucherService.getAll().catch(() => {});
      // Auto-open briefing if enabled
      const shouldAutoOpen = localStorage.getItem('tlp_auto_open_daily_briefing') !== 'false';
      if (shouldAutoOpen) {
        // slight delay for smooth UI mounting
        const timer = window.setTimeout(() => {
          setShowDailyBriefing(true);
        }, 600);
        return () => window.clearTimeout(timer);
      }
    }
  }, [isAuthenticated, loadBriefingData]);

  useEffect(() => {
    // Initial data load
    refreshConfig();

    // Check for public QR verification parameters in URL (supports search query & hash query)
    if (typeof window !== 'undefined') {
      let urlParams = new URLSearchParams(window.location.search);
      if (
        !urlParams.get('verifyDetailed') &&
        !urlParams.get('verify') &&
        window.location.hash &&
        window.location.hash.includes('?')
      ) {
        const hashQuery = window.location.hash.slice(window.location.hash.indexOf('?'));
        urlParams = new URLSearchParams(hashQuery);
      }

      const rawDetailedVerify = urlParams.get('verifyDetailed');
      if (rawDetailedVerify) {
        setPublicDetailedVerifyParams({
          num: rawDetailedVerify,
          id: urlParams.get('id') || urlParams.get('voucherId') || undefined,
          data: urlParams.get('d') || urlParams.get('data') || undefined,
        });
      } else {
        const rawVerify = urlParams.get('verify');
        const verifyData = urlParams.get('d') || urlParams.get('data') || (rawVerify && rawVerify.length > 50 ? rawVerify : undefined);
        const vNum = urlParams.get('vNum') || urlParams.get('voucherNum') || urlParams.get('num') || (rawVerify && rawVerify.length <= 50 ? rawVerify : undefined);
        const vId = urlParams.get('id') || urlParams.get('voucherId');

        if (verifyData || vNum || vId) {
          setPublicVerifyParams({
            data: verifyData || undefined,
            num: vNum || undefined,
            id: vId || undefined
          });
        }
      }
    }

    // Check current Supabase Auth Session
    const checkSession = async () => {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        
        if (error) {
          console.error("Supabase Session Error:", error.message);
          
          // Handle various forms of "Refresh Token Not Found" or expired session errors
          if (
            error.message.includes('Refresh Token Not Found') || 
            error.message.includes('refresh_token_not_found') ||
            error.message.includes('invalid_grant')
          ) {
             console.warn("Auth session corrupted or expired. Performing emergency clear-down.");
             
             // Clear all potential auth storage to prevent loops
             localStorage.removeItem('tlp-sb-auth-token');
             localStorage.removeItem('supabase.auth.token');
             await supabase.auth.signOut();
             
             setIsAuthenticated(false);
             setLoading(false);
             return;
          }
          throw error;
        }
        
        setIsAuthenticated(!!session);
      } catch (err: any) {
        console.error("Session check failed:", err);
        // If we hit a critical auth error, reset state
        if (err.message && (err.message.includes('Refresh') || err.message.includes('token'))) {
           setIsAuthenticated(false);
        }
      } finally {
        setLoading(false);
      }
    };
    
    checkSession();

    // Global suppression for MetaMask / web3 / extension errors within App
    const handleRejection = (event: PromiseRejectionEvent) => {
      const reasonStr = event.reason ? (typeof event.reason === 'string' ? event.reason : (event.reason.message || event.reason.toString() || '')) : '';
      if (/MetaMask|ethereum|web3|solana|coinbase|extension/i.test(reasonStr)) {
        event.preventDefault();
        event.stopImmediatePropagation?.();
      }
    };

    const handleError = (event: ErrorEvent) => {
      const errorStr = (event.message || '') + ' ' + (event.filename || '');
      if (/MetaMask|ethereum|web3|solana|coinbase|extension/i.test(errorStr)) {
        event.preventDefault();
        event.stopImmediatePropagation?.();
      }
    };

    window.addEventListener('unhandledrejection', handleRejection, true);
    window.addEventListener('error', handleError, true);

    // Listen for Auth state changes (Login/Logout)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthenticated(!!session);
      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
      window.removeEventListener('unhandledrejection', handleRejection, true);
      window.removeEventListener('error', handleError, true);
    };
  }, [refreshConfig]);

  const handleLogin = (success: boolean) => {
    if (success) setIsAuthenticated(true);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setIsAuthenticated(false);
  };

  const handleEditVoucher = (v: Voucher) => {
    setIntent({ type: 'EDIT', voucher: v });
    setActiveTab('vouchers');
  };

  const handleViewVoucher = (v: Voucher) => {
    setIntent({ type: 'VIEW', voucher: v });
    setActiveTab('vouchers');
  };

  const handleNavigateToLedger = (accountId: string, type: AccountType) => {
    setSelectedAccountId(accountId);
    if (type === AccountType.CUSTOMER) {
      setActiveTab('customers');
    } else if (type === AccountType.VENDOR) {
      setActiveTab('vendors');
    } else {
      setActiveTab('ledger');
    }
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard config={config} refreshKey={refreshKey} onRefresh={handleGlobalRefresh} onEditVoucher={handleEditVoucher} onViewVoucher={handleViewVoucher} onNavigate={setActiveTab} />;
      case 'coa':
        return <ChartOfAccounts config={config} refreshKey={refreshKey} onNavigateToLedger={handleNavigateToLedger} />;
      case 'ledger':
        return <Ledger config={config} refreshKey={refreshKey} onEditVoucher={handleEditVoucher} onViewVoucher={handleViewVoucher} initialAccountId={selectedAccountId} clearInitialAccount={() => setSelectedAccountId(null)} />;
      case 'customers':
        return <Ledger config={config} refreshKey={refreshKey} type={AccountType.CUSTOMER} onEditVoucher={handleEditVoucher} onViewVoucher={handleViewVoucher} initialAccountId={selectedAccountId} clearInitialAccount={() => setSelectedAccountId(null)} />;
      case 'vendors':
        return <Ledger config={config} refreshKey={refreshKey} type={AccountType.VENDOR} onEditVoucher={handleEditVoucher} onViewVoucher={handleViewVoucher} initialAccountId={selectedAccountId} clearInitialAccount={() => setSelectedAccountId(null)} />;
      case 'vouchers':
        return <Vouchers config={config} refreshKey={refreshKey} externalIntent={intent} clearIntent={() => setIntent(null)} />;
      case 'haji-tracking':
        return <HajiTracking config={config} />;
      case 'reports':
        return <Reports config={config} refreshKey={refreshKey} onViewVoucher={handleViewVoucher} onEditVoucher={handleEditVoucher} initialAccountId={selectedAccountId} clearInitialAccount={() => setSelectedAccountId(null)} initialSection={initialReportSection} />;
      case 'control':
        return <ControlPanel config={config} onConfigUpdate={refreshConfig} />;
      case 'help':
        return <UserGuide config={config} />;
      default:
        return <Dashboard config={config} />;
    }
  };

  if (loading || !config) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center font-orbitron text-white">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-6"></div>
        <p className="opacity-50 text-[10px] uppercase tracking-[0.5em] font-bold tracking-widest">Secure Handshake...</p>
      </div>
    );
  }

  // Standalone QR Code Public Verification Portal View (Accessible without login)
  if (publicDetailedVerifyParams) {
    return (
      <DetailedVoucherVerification
        encodedDataFromUrl={publicDetailedVerifyParams.data}
        voucherNumFromUrl={publicDetailedVerifyParams.num}
        voucherIdFromUrl={publicDetailedVerifyParams.id}
        config={config}
        isStandalonePage={true}
        onClose={() => {
          setPublicDetailedVerifyParams(null);
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, document.title, window.location.pathname);
          }
        }}
      />
    );
  }

  if (publicVerifyParams) {
    return (
      <DigitalVoucherVerification
        encodedDataFromUrl={publicVerifyParams.data}
        voucherNumFromUrl={publicVerifyParams.num}
        voucherIdFromUrl={publicVerifyParams.id}
        config={config}
        isStandalonePage={true}
        onClose={() => {
          setPublicVerifyParams(null);
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, document.title, window.location.pathname);
          }
        }}
      />
    );
  }

  if (!isAuthenticated) {
    return <LoginForm onLogin={handleLogin} companyName={config.companyName} />;
  }

  return (
    <Layout 
      activeTab={activeTab} 
      setActiveTab={setActiveTab} 
      config={config} 
      onLogout={handleLogout} 
      refreshKey={refreshKey}
      onOpenDailyBriefing={() => {
        loadBriefingData();
        setShowDailyBriefing(true);
      }}
    >
      <AutoBackupManager config={config} />
      <AutoRefreshManager config={config} onRefresh={handleGlobalRefresh} />
      
      {showDailyBriefing && (
        <DailyBriefingModal
          isOpen={showDailyBriefing}
          onClose={() => setShowDailyBriefing(false)}
          config={config}
          accounts={briefingAccounts}
          vouchers={briefingVouchers}
          onNavigateToReports={() => {
            setInitialReportSection('TD');
            setActiveTab('reports');
            setShowDailyBriefing(false);
          }}
          onNavigateToLedger={(accId) => {
            setSelectedAccountId(accId);
            setActiveTab('customers');
            setShowDailyBriefing(false);
          }}
          onViewVoucher={(v) => {
            handleViewVoucher(v);
            setShowDailyBriefing(false);
          }}
        />
      )}

      <div className="animate-in fade-in duration-500">
        {renderContent()}
      </div>
    </Layout>
  );
};

export default App;