import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { SECTION_ICON } from '../../../lib/panel-nav';
import own from './Projects.module.css';

/** People see the company beside every project: its name comes first. */
export function CompanyFirst() {
  const t = useMessages().projects.first;
  return (
    <Link href="/app/company" className={own.first}>
      <Icon path={SECTION_ICON.projects} size={22} strokeWidth={1.8} />
      <span>
        <b>{t[0]}</b>
        <small>{t[1]}</small>
      </span>
      <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
    </Link>
  );
}
