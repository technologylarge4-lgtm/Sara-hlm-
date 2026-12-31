import React, {useState} from 'react';
import {
  Box,
  Cloud,
  Crown,
  Sparkles,
  Home,
  Link2,
  Menu,
  MessageSquare,
  PanelLeftClose,
  Phone,
  PanelLeftOpen,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {ErrorBoundary} from './components/ErrorBoundary';
import {OfflineBanner, PWAInstallButton} from './components/PWAInstallButton';
import {SaraStoreProvider, useSaraStore} from './lib/store';
import type {NavSection} from './types/sara';
import {AppConnectionsView} from './views/AppConnectionsView';
import {ChatView} from './views/ChatView';
import {CreateView} from './views/CreateView';
import {FilesView} from './views/FilesView';
import {HomeView} from './views/HomeView';
import {PhoneView} from './views/PhoneView';
import {PlansView} from './views/PlansView';
import {SettingsView} from './views/SettingsView';
import {Studio3DView} from './views/Studio3DView';

const PRIMARY_NAV: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {id: 'home', label: 'Home', icon: Home},
  {id: 'chat', label: 'Chat', icon: MessageSquare},
  {id: 'create', label: 'Create', icon: Sparkles},
  {id: 'phone', label: 'Phone Control', icon: Phone},
  {id: 'files', label: 'SARA Cloud', icon: Cloud},
  {id: 'plans', label: 'Plans', icon: Crown},
  {id: 'connections', label: 'App Connections', icon: Link2},
  {id: 'studio3d', label: '3D Studio', icon: Box},
  {id: 'settings', label: 'Settings', icon: Settings},
];

const SaraWorkspaceShell: React.FC = () => {
  const {
    nav,
    setNav,
    openSettings,
    user,
    signIn,
    signingIn,
    prefs,
    conversations,
    activeConversationId,
    setActiveConversationId,
    deleteConversation,
    startNewChat,
  } = useSaraStore();

  const [sidebarOpenDesktop, setSidebarOpenDesktop] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNavMeta =
    PRIMARY_NAV.find((item) => item.id === nav) || PRIMARY_NAV[0];

  const activeThread = conversations.find((c) => c.id === activeConversationId);

  const handleSelectNav = (id: NavSection) => {
    setNav(id);
    setMobileMenuOpen(false);
  };

  const handleNewChat = () => {
    startNewChat();
    setMobileMenuOpen(false);
  };

  const handleOpenConversation = (id: string) => {
    setActiveConversationId(id);
    setNav('chat');
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full bg-[#0C0F17] text-slate-200">
      {/* Brand & Collapse Header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-white/[0.07] shrink-0">
        <button
          type="button"
          onClick={() => handleSelectNav('home')}
          className="flex items-center gap-2.5 text-left min-w-0"
        >
          <img src="/icon.svg" alt="SARA HLM" className="w-6 h-6 shrink-0" />
          <div className="min-w-0">
            <span className="font-display font-bold text-[15px] tracking-tight text-white block leading-none">
              SARA HLM
            </span>
          </div>
        </button>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarOpenDesktop(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Primary New Chat Action */}
      <div className="px-3 pt-3 pb-2 shrink-0">
        <button
          type="button"
          onClick={handleNewChat}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] px-3 py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4 text-blue-400 shrink-0" />
          <span>New Chat</span>
        </button>
      </div>

      {/* Primary navigation */}
      <nav aria-label="Primary" className="px-3 py-2 space-y-0.5 shrink-0">
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = nav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-500/14 text-white border border-blue-500/25'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100 border border-transparent'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-blue-400' : 'text-slate-500'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Recent Conversations History */}
      <div className="flex-1 min-h-0 flex flex-col mt-3 border-t border-white/[0.06] pt-3">
        <div className="px-4 pb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Recent Chats
          </span>
          <span className="text-[11px] font-mono text-slate-600 tabular-nums">
            {conversations.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-0.5">
          {conversations.length === 0 ? (
            <p className="px-2 py-3 text-xs text-slate-500 leading-relaxed">
              Your conversations with SARA will appear here.
            </p>
          ) : (
            conversations.slice(0, 24).map((thread) => {
              const isSelected =
                nav === 'chat' && activeConversationId === thread.id;
              return (
                <div
                  key={thread.id}
                  className={`group flex items-center gap-1 rounded-lg px-2.5 py-2 text-[13px] transition-colors ${
                    isSelected
                      ? 'bg-white/[0.08] text-white'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleOpenConversation(thread.id)}
                    className="flex-1 text-left truncate min-w-0"
                    title={thread.title}
                  >
                    {thread.title}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteConversation(thread.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-slate-500 hover:text-rose-400 transition-opacity shrink-0"
                    aria-label={`Delete ${thread.title}`}
                    title="Delete chat"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer: Account & Large Technology Identity */}
      <div className="p-3 border-t border-white/[0.07] space-y-2.5 shrink-0">
        <PWAInstallButton compact />
        {user ? (
          <button
            type="button"
            onClick={() => {
              openSettings('general');
              setMobileMenuOpen(false);
            }}
            className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 hover:bg-white/[0.05] transition-colors text-left"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account'}
                className="w-7 h-7 rounded-full shrink-0 object-cover border border-white/15"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-blue-600/30 border border-blue-400/30 flex items-center justify-center text-xs font-semibold text-blue-200 shrink-0">
                {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-slate-100 truncate">
                {user.displayName || user.email}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                Cloud Sync Active
              </p>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={signIn}
            disabled={signingIn}
            className="w-full rounded-xl bg-blue-600 hover:bg-blue-500 px-3 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        )}
        <p className="px-1 text-[11px] text-slate-500">
          Large Technology · Ansh Shiva
        </p>
      </div>
    </div>
  );

  const renderView = () => {
    switch (nav) {
      case 'home':
        return <HomeView />;
      case 'chat':
        return <ChatView />;
      case 'create':
        return <CreateView />;
      case 'phone':
        return <PhoneView />;
      case 'files':
        return <FilesView />;
      case 'plans':
        return <PlansView />;
      case 'connections':
        return <AppConnectionsView />;
      case 'studio3d':
        return <Studio3DView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <HomeView />;
    }
  };

  const fullHeightView = nav === 'chat' || nav === 'studio3d';

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#090B10] text-slate-100 flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-white/[0.07] transition-[width] duration-200 ease-out overflow-hidden ${
          sidebarOpenDesktop ? 'w-64' : 'w-0 border-r-0'
        }`}
      >
        <div className="w-64 h-full">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full border-r border-white/[0.1] z-10 shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area (uses full available width) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Clean Minimal Top Bar */}
        <header className="h-13 shrink-0 border-b border-white/[0.07] bg-[#090B10]/95 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {/* Mobile drawer toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Desktop expand toggle when collapsed */}
            {!sidebarOpenDesktop && (
              <button
                type="button"
                onClick={() => setSidebarOpenDesktop(true)}
                className="hidden lg:inline-flex p-1.5 -ml-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}

            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-medium text-white truncate">
                {nav === 'chat' && activeThread
                  ? activeThread.title
                  : currentNavMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => openSettings('connectors')}
              className="hidden sm:inline text-xs font-mono text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap"
              title="Manage AI providers and connectors"
            >
              {prefs.operatingMode === 'online' ? 'Online' : 'Offline'} ·{' '}
              {prefs.activeModel}
            </button>

            {nav !== 'chat' && (
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-blue-400" />
                <span>New Chat</span>
              </button>
            )}
          </div>
        </header>

        <OfflineBanner />

        <main
          className={`flex-1 min-h-0 ${
            fullHeightView ? 'overflow-hidden flex flex-col' : 'overflow-y-auto'
          }`}
        >
          {renderView()}
        </main>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <SaraStoreProvider>
        <SaraWorkspaceShell />
      </SaraStoreProvider>
    </ErrorBoundary>
  );
}
