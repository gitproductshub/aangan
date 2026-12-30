import { one, type Query } from '../../../../lib/query';
import { ToOneBroker } from '../../_own/OwnForms';
import { idsOf } from '../../_own/own-types';

export default async function ToBrokerPage({ searchParams }: { searchParams: Query }) {
  return <ToOneBroker ids={idsOf(one((await searchParams).ids))} />;
}
