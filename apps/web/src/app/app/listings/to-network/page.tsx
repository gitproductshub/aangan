import { one, type Query } from '../../../../lib/query';
import { ToNetwork } from '../../_own/OwnForms';
import { idsOf } from '../../_own/own-types';

export default async function ToNetworkPage({ searchParams }: { searchParams: Query }) {
  return <ToNetwork ids={idsOf(one((await searchParams).ids))} />;
}
