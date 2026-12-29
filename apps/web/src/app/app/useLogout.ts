import { useRef, useState } from 'react';
import { usePreferences } from '../../components/PreferencesProvider';
import { useToast } from '../../components/Toast';
import { api } from '../../lib/api';
import { dropKept } from '../../lib/kept';
import { endLook, lookingAt } from '../../lib/look';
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
    // On the screens of a member it only ends the looking, not his own login (Phase 9.6).
    if (lookingAt()) return void endLook();
    void dropKept();
    void api('/auth/logout', { method: 'POST' }).then(() => {
      toast(messages.session.loggedOut);
      void toLogin();
    });
  };
  return { logout, leaving };
}
