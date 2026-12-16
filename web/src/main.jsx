import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import '@fontsource/onest/400.css';
import '@fontsource/onest/500.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import './index.css';
import { get } from './lib/api';
import { useTheme } from './lib/theme';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import { Setup, Login } from './pages/Auth';
import Dashboard from './pages/Dashboard';
import Campaigns from './pages/Campaigns';
import CampaignEdit from './pages/CampaignEdit';
import CampaignView from './pages/CampaignView';
import InboxPage from './pages/Inbox';
import Contacts from './pages/Contacts';
import Templates, { TemplatePreviewPage } from './pages/Templates';
import TemplateEdit from './pages/TemplateEdit';
import Mailboxes from './pages/Mailboxes';
import SettingsPage from './pages/Settings';

function Gate() {
  const [state, setState] = useState({ loading: true });
  const nav = useNavigate();
  const check = async () => {
    try { const user = await get('/auth/me'); setState({ user }); }
    catch (e) {
      const s = await get('/setup/status').catch(() => ({}));
      setState({ needsSetup: s.needsSetup });
    }
  };
  useEffect(() => { check(); const h = () => check(); window.addEventListener('auth:lost', h); return () => window.removeEventListener('auth:lost', h); }, []);
  useEffect(() => { if (state.needsSetup) nav('/setup'); else if (!state.loading && !state.user) nav('/login'); }, [state]);
  if (state.loading) return <Loading />;
  if (!state.user) return null;
  return <Layout user={state.user} />;
}

function App() {
  const theme = useTheme();
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/setup" element={<Setup />} />
        <Route path="/login" element={<Login />} />
        <Route path="/preview/:id" element={<TemplatePreviewPage />} />
        <Route element={<Gate />}>
          <Route index element={<Dashboard />} />
          <Route path="campaigns" element={<Campaigns />} />
          <Route path="campaigns/new" element={<CampaignEdit />} />
          <Route path="campaigns/:id/edit" element={<CampaignEdit />} />
          <Route path="campaigns/:id" element={<CampaignView />} />
          <Route path="inbox" element={<InboxPage />} />
          <Route path="contacts" element={<Contacts />} />
          <Route path="templates" element={<Templates />} />
          <Route path="templates/new" element={<TemplateEdit />} />
          <Route path="templates/:id" element={<TemplateEdit />} />
          <Route path="mailboxes" element={<Mailboxes />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      <Toaster position="bottom-right" richColors closeButton theme={theme} />
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
