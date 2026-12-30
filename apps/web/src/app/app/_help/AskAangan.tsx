import property from '../_property/Property.module.css';
import { ContactActions } from '../ContactActions';

/** Call or WhatsApp to Aangan itself. */
export function AskAangan({ title, sub }: { title: string; sub: string }) {
  return (
    <section className={`${property.card} ${property.part}`}>
      <h3 className={property.partTitle}>{title}</h3>
      <p className={property.nowText}>{sub}</p>
      <ContactActions />
    </section>
  );
}
