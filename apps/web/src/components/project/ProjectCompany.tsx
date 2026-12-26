import type { SiteProject } from '../../app/(site)/_site/site-types';
import { BrokerFace } from '../broker/BrokerFace';
import { useMessages } from '../PreferencesProvider';
import look from '../property/Look.module.css';

/** Who builds it, on the page of a project: the same on the website and in the panel. */
export function ProjectCompany({ company }: { company: SiteProject['company'] }) {
  const { project: t, site } = useMessages();
  return (
    <div className={look.person}>
      <BrokerFace name={company.name} photo={company.logo} />
      <div>
        <p>{t.makes}</p>
        <p>{company.name}</p>
        {company.rera ? <span>{site.builders.verified}</span> : null}
      </div>
    </div>
  );
}
