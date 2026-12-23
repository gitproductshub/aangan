import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { usePreferences } from '../../components/PreferencesProvider';
import { useToast } from '../../components/Toast';
import { api } from '../../lib/api';

/** Log out of this device, everywhere the same: tell the server, say it, open the login screen. A second tap does nothing. */
export function useLogout(): { logout: () => void; leaving: boolean } {
  const { messages } = usePreferences();
  const router = useRouter();
  const toast = useToast();
  const [leaving, setLeaving] = useState(false);
  const started = useRef(false);
  const logout = () => {
    if (started.current) return;
    started.current = true;
    setLeaving(true);
    void api('/auth/logout', { method: 'POST' }).then(() => {
      toast(messages.session.loggedOut);
      router.replace('/login');
    });
  };
  return { logout, leaving };
}
