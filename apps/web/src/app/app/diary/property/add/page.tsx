import { one, type Query } from '../../../../../lib/query';
import { AddPrivateOf, PrivateForm } from '../../../_diary/PrivateForm';
import { CustomerOnly } from '../../../_find/CustomerOnly';

/** `?contact=`: started from the page of this contact. */
export default async function AddPrivatePage({ searchParams }: { searchParams: Query }) {
  const contact = one((await searchParams).contact) || null;
  return <CustomerOnly only="BROKER">{contact ? <AddPrivateOf contactId={contact} /> : <PrivateForm />}</CustomerOnly>;
}
