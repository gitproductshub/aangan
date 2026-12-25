import { AddProperty } from '../../_property/AddProperty';

/** `?for=RENT`: "Give on rent" of Home. */
export default async function AddPropertyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AddProperty rent={(await searchParams).for === 'RENT'} />;
}
