import { useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { DEFAULT_TIERS } from './data/catalog';
import { fetchPipelineTiers, fetchUserProfile, supabase } from './lib/supabase';
import { AdminPage } from './pages/AdminPage';
import { AuthPage } from './pages/AuthPage';
import { ContactPage } from './pages/ContactPage';
import { LandingPage } from './pages/LandingPage';
import { OrderPage } from './pages/OrderPage';
import { TrackPage } from './pages/TrackPage';
import type { PipelineTier, UserProfile } from './types/pipeline';

interface RouteState {
  pathname: string;
  search: string;
}

function getRoute(): RouteState {
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
  };
}

export function App() {
  const [route, setRoute] = useState<RouteState>(() => getRoute());
  const [tiers, setTiers] = useState<PipelineTier[]>(DEFAULT_TIERS);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(Boolean(supabase));

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin);
    const nextPath = url.pathname + url.search;
    if (window.location.pathname + window.location.search !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute({ pathname: url.pathname, search: url.search });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(getRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshAuth = useCallback(async () => {
    if (!supabase) {
      setProfile(null);
      setAuthLoading(false);
      return;
    }
    const { data } = await supabase.auth.getUser();
    const loaded = await fetchUserProfile(data.user ?? null);
    setProfile(loaded);
    setAuthLoading(false);
  }, []);

  useEffect(() => {
    void fetchPipelineTiers().then(setTiers);
    void refreshAuth();

    if (!supabase) return;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      void fetchUserProfile(session?.user ?? null).then((loaded) => {
        setProfile(loaded);
        setAuthLoading(false);
      });
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [refreshAuth]);

  const params = new URLSearchParams(route.search);
  const tierParam = params.get('tier') ?? undefined;
  const refParam = params.get('ref') ?? undefined;
  const paymentReturned = params.get('payment') === 'returned';

  const renderPage = () => {
    switch (route.pathname) {
      case '/':
        return <LandingPage tiers={tiers} onNavigate={navigate} />;
      case '/order':
        return (
          <OrderPage
            tiers={tiers}
            initialTierId={tierParam}
            userEmail={profile?.email}
            onNavigate={navigate}
          />
        );
      case '/track':
        return (
          <TrackPage
            initialRef={refParam}
            paymentReturned={paymentReturned}
            onNavigate={navigate}
          />
        );
      case '/contact':
        return <ContactPage />;
      case '/auth':
        return (
          <AuthPage
            profile={profile}
            onAuthChanged={() => void refreshAuth()}
            onNavigate={navigate}
          />
        );
      case '/admin':
        return (
          <AdminPage
            profile={profile}
            authLoading={authLoading}
            onNavigate={navigate}
          />
        );
      default:
        return <LandingPage tiers={tiers} onNavigate={navigate} />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0A0B0E] text-[#F1F5F9] font-sans">
      <Header currentPath={route.pathname} onNavigate={navigate} profile={profile} />
      <main className="flex-1">{renderPage()}</main>
      <Footer onNavigate={navigate} />
    </div>
  );
}

export default App;
