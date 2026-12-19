import { House, type LucideIcon, QrCode, ScanLine, Send } from 'lucide-react';
import { useState } from 'react';
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { useTextEntryActive } from '@/hooks/useTextEntryActive';
import { cn } from '@/lib/utils';
import Footer from './components/Footer';
import GenerateQR from './components/GenerateQR';
import HomePage from './components/HomePage';
import Logo from './components/Logo';
import NotFound from './components/NotFound';
import OfflineTransfer from './components/OfflineTransfer';
import Scan from './components/Scan';
import './App.css';

interface Tab {
  path: string;
  /** Label in the desktop navbar. */
  label: string;
  /** Label under the icon in the mobile tab bar, where four tabs share the width. */
  shortLabel: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
}

const TABS: Tab[] = [
  {
    path: '/',
    label: 'Home',
    shortLabel: 'Home',
    icon: House,
    isActive: (pathname) => pathname === '/',
  },
  {
    path: '/generate',
    label: 'Generate QR',
    shortLabel: 'Generate',
    icon: QrCode,
    isActive: (pathname) => pathname === '/generate',
  },
  {
    path: '/scan',
    label: 'Scan QR',
    shortLabel: 'Scan',
    icon: ScanLine,
    isActive: (pathname) => pathname.startsWith('/scan'),
  },
  {
    path: '/transfer',
    label: 'Send File',
    shortLabel: 'Send File',
    icon: Send,
    isActive: (pathname) =>
      pathname === '/transfer' || pathname.startsWith('/offline'),
  },
];

function App() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const textEntryActive = useTextEntryActive();
  // The Generate page's text lives here so it survives a trip to another tab,
  // and so Scan can hand a result over. It is held in memory only.
  const [generateText, setGenerateText] = useState('');

  const handleGenerateFromScan = (text: string) => {
    setGenerateText(text);
    navigate('/generate');
  };

  return (
    // The bottom padding keeps the page clear of the fixed mobile tab bar.
    <div className="flex min-h-screen flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
      {/* Navbar */}
      <nav className="border-b border-white/10 bg-transparent">
        <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-12 md:h-16">
            {/* Logo/Brand */}
            <Link to="/" className="flex items-center gap-3">
              <Logo className="h-8 w-8 md:h-12 md:w-12" />
              <h1 className="text-lg sm:text-xl font-bold text-foreground">
                QR Secure Share
              </h1>
            </Link>

            {/* Desktop Navigation Links */}
            <div className="hidden md:flex space-x-1">
              {TABS.map((tab) => (
                <NavLink
                  key={tab.path}
                  to={tab.path}
                  className={cn(
                    'flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors',
                    tab.isActive(pathname)
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  )}
                >
                  <tab.icon className="size-4" aria-hidden="true" />
                  <span>{tab.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="w-full max-w-4xl mx-auto px-2 py-2 sm:py-4 flex-1">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/generate"
            element={
              <GenerateQR text={generateText} onTextChange={setGenerateText} />
            }
          />
          <Route
            path="/transfer"
            element={<OfflineTransfer defaultMode="select" />}
          />
          <Route path="/scan">
            <Route index element={<Navigate to="/scan/camera" replace />} />
            <Route
              path="camera"
              element={
                // Keyed by mode so the camera and upload pages never share
                // state: leaving the camera page stops the camera.
                <Scan
                  key="camera"
                  mode="camera"
                  onGenerateQR={handleGenerateFromScan}
                />
              }
            />
            <Route
              path="upload"
              element={
                <Scan
                  key="file"
                  mode="file"
                  onGenerateQR={handleGenerateFromScan}
                />
              }
            />
          </Route>
          <Route path="/offline">
            <Route
              path="send"
              element={<OfflineTransfer defaultMode="send" />}
            />
            <Route
              path="receive"
              element={<OfflineTransfer defaultMode="receive" />}
            />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      {/* Footer */}
      <Footer />

      {/* Mobile tab bar: every section is one tap away, within thumb reach.
          It steps aside while a text field is in use: the keyboard leaves
          little room, and iOS Safari draws a fixed bar over the page then. */}
      <nav
        aria-label="Sections"
        className={cn(
          'fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur pb-[env(safe-area-inset-bottom)] md:hidden',
          textEntryActive && 'hidden',
        )}
      >
        <div className="mx-auto grid h-14 max-w-md grid-cols-4">
          {TABS.map((tab) => {
            const active = tab.isActive(pathname);
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                aria-current={active ? 'page' : undefined}
                // The bar is reachable from anywhere on a page, so start the
                // next one at its top. The scroll waits a frame, until the
                // link has pushed the new history entry: scrolling first
                // would overwrite the position Back returns to on this page.
                onClick={() =>
                  requestAnimationFrame(() => window.scrollTo(0, 0))
                }
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-xs transition-colors',
                  active
                    ? 'font-semibold text-foreground'
                    : 'font-medium text-muted-foreground active:text-foreground',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-14 items-center justify-center rounded-full transition-colors',
                    active && 'bg-primary text-primary-foreground',
                  )}
                >
                  <tab.icon className="size-5" aria-hidden="true" />
                </span>
                <span>{tab.shortLabel}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
