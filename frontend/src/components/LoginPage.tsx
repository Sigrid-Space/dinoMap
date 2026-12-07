import React, { useState } from 'react';
import { BookOpen, Check, Copy, Lock, Server, Terminal, User } from 'lucide-react';
import { AuthUser, login, setupApp } from '../services/api';
import { DinoIcon } from './DinoIcon';

interface LoginPageProps {
  needsSetup: boolean;
  initialSettings: Record<string, string>;
  onAuthenticated: (user: AuthUser) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  needsSetup,
  initialSettings,
  onAuthenticated,
}) => {
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Setup / .env state
  const [setupUser, setSetupUser] = useState('admin');
  const [setupPass, setSetupPass] = useState('');
  const [setupPassConfirm, setSetupPassConfirm] = useState('');
  const [ospfRouterId, setOspfRouterId] = useState(
    initialSettings.OSPF_ROUTER_ID || '10.255.255.254'
  );
  const [ospfPort, setOspfPort] = useState(initialSettings.OSPF_LISTEN_PORT || '8989');
  const [ospfArea, setOspfArea] = useState(initialSettings.OSPF_AREA_ID || '0.0.0.0');
  const [enableSim, setEnableSim] = useState(
    (initialSettings.OSPF_ENABLE_SIMULATOR || 'false') === 'true'
  );
  const [appPort, setAppPort] = useState(initialSettings.APP_PORT || '8090');

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState(false);

  const envContent = `# DinaMap — DummyOSPF Environment Variables
APP_PORT=${appPort}
DINAMAP_DATA_DIR=/app/backend/data
OSPF_ROUTER_ID=${ospfRouterId}
OSPF_LISTEN_PORT=${ospfPort}
OSPF_AREA_ID=${ospfArea}
OSPF_ENABLE_SIMULATOR=${enableSim ? 'true' : 'false'}`;

  const handleCopyEnv = () => {
    navigator.clipboard.writeText(envContent);
    setCopiedEnv(true);
    setTimeout(() => setCopiedEnv(false), 2000);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await login(username, password);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao autenticar');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (setupPass.length < 4) {
      setError('A senha deve ter pelo menos 4 caracteres.');
      return;
    }
    if (setupPass !== setupPassConfirm) {
      setError('As senhas não coincidem.');
      return;
    }
    setLoading(true);
    try {
      const res = await setupApp({
        username: setupUser,
        password: setupPass,
        ospf_router_id: ospfRouterId,
        ospf_listen_port: Number(ospfPort) || 8989,
        ospf_area_id: ospfArea,
        ospf_enable_simulator: enableSim,
        app_port: Number(appPort) || 8000,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro na instalação inicial');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl grid md:grid-cols-1 gap-6 place-items-center">
        {needsSetup ? (
          /* First-Time Install Guide & Setup */
          <div className="w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
                  <DinoIcon className="w-8 h-8" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-white">
                    DinaMap — Guia de Instalação Inicial
                  </h1>
                  <p className="text-xs text-slate-400">
                    Crie o primeiro usuário administrador e configure as variáveis do DummyOSPF
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                DB Local SQLite
              </span>
            </div>

            <form onSubmit={handleSetupSubmit} className="p-6 grid md:grid-cols-2 gap-6">
              {/* Left: Admin User + OSPF Vars */}
              <div className="space-y-4">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" /> 1. Primeiro Usuário (Admin)
                </h2>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Usuário</label>
                  <input
                    type="text"
                    required
                    value={setupUser}
                    onChange={(e) => setSetupUser(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Senha</label>
                    <input
                      type="password"
                      required
                      value={setupPass}
                      onChange={(e) => setSetupPass(e.target.value)}
                      placeholder="••••••"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Confirmar Senha</label>
                    <input
                      type="password"
                      required
                      value={setupPassConfirm}
                      onChange={(e) => setSetupPassConfirm(e.target.value)}
                      placeholder="••••••"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                <h2 className="text-xs font-semibold uppercase tracking-wider text-sky-400 flex items-center gap-1.5 pt-2">
                  <Server className="w-3.5 h-3.5" /> 2. Variáveis DummyOSPF (.env)
                </h2>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">OSPF_ROUTER_ID</label>
                    <input
                      type="text"
                      value={ospfRouterId}
                      onChange={(e) => setOspfRouterId(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">OSPF_LISTEN_PORT</label>
                    <input
                      type="number"
                      value={ospfPort}
                      onChange={(e) => setOspfPort(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">OSPF_AREA_ID</label>
                    <input
                      type="text"
                      value={ospfArea}
                      onChange={(e) => setOspfArea(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">APP_PORT</label>
                    <input
                      type="number"
                      value={appPort}
                      onChange={(e) => setAppPort(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={enableSim}
                    onChange={(e) => setEnableSim(e.target.checked)}
                  />
                  <span>Ativar Simulador OSPF inicial (OSPF_ENABLE_SIMULATOR)</span>
                </label>

                {error && (
                  <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
                >
                  {loading ? 'Salvando...' : 'Concluir Instalação e Entrar'}
                </button>
              </div>

              {/* Right: Live .env & Docker Install Guide */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-emerald-400" /> Arquivo .env gerado
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyEnv}
                      className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200"
                    >
                      {copiedEnv ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      {copiedEnv ? 'Copiado' : 'Copiar .env'}
                    </button>
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto">
                    {envContent}
                  </pre>
                  <div className="space-y-1.5 text-[11px] text-slate-400">
                    <p className="font-semibold text-slate-200">Instalação via Docker Compose:</p>
                    <pre className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-sky-300">
                      {`cp .env.example .env\ndocker compose up -d --build`}
                    </pre>
                    <p>
                      Os dados (usuários SQLite, mapa, ícones e backgrounds) ficam persistidos no
                      volume <code className="text-slate-300">./data:/app/backend/data</code>.
                    </p>
                  </div>
                </div>
              </div>
            </form>
          </div>
        ) : (
          /* Clean Login Screen (No Landing Page) */
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-6">
            <div className="flex flex-col items-center text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
                <DinoIcon className="w-10 h-10" />
              </div>
              <h1 className="text-xl font-bold text-white">DinaMap</h1>
              <p className="text-xs text-slate-400">DummyOSPF · Acesso ao Mapa Dinâmico</p>
            </div>

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Usuário</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="admin"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Senha</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
              >
                {loading ? 'Entrando...' : 'Entrar'}
              </button>
            </form>

            <div className="pt-2 border-t border-slate-800 flex justify-center">
              <button
                type="button"
                onClick={() => setShowGuideModal(true)}
                className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-emerald-400 transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Guia de Instalação & Variáveis .env
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Install Guide Reference Modal */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <DinoIcon className="w-5 h-5" /> Guia de Instalação & .env
              </h3>
              <button
                onClick={() => setShowGuideModal(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto">
              {envContent}
            </pre>
            <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-sky-300 overflow-x-auto">
              {`docker compose up -d --build`}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                onClick={handleCopyEnv}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
              >
                {copiedEnv ? 'Copiado!' : 'Copiar .env'}
              </button>
              <button
                onClick={() => setShowGuideModal(false)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs text-white font-medium"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
