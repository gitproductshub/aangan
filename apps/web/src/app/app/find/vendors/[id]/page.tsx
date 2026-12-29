import { CustomerOnly } from '../../../_find/CustomerOnly';
import { FoundShop } from '../../../_find/FoundShop';

export default async function FoundShopPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly broker builder developer>
      <FoundShop key={id} id={id} />
    </CustomerOnly>
  );
}
