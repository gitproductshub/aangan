import { useRef, useState } from 'react';
import { usePreferences } from '../../components/PreferencesProvider';
import { useToast } from '../../components/Toast';
import { api } from '../../lib/api';
import { dropKept } from '../../lib/kept';
import { useToLogin } from './useToLogin';

/** Log out of this device, everywhere the same: tell the server, say it, open the login screen. A second tap does nothing. */
export function useLogout(): { logout: () => void; leaving: boolean } {
  const { messages } = usePreferences();
  const toLogin = useToLogin();
  const toast = useToast();
  const [leaving, setLeaving] = useState(false);
  const started = useRef(false);
  const logout = () => {
    if (started.current) return;
    started.current = true;
    setLeaving(true);
    void dropKept();
    void api('/auth/logout', { method: 'POST' }).then(() => {
      toast(messages.session.loggedOut);
      void toLogin();
    });
  };
  return { logout, leaving };
}
