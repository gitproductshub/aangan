import type { ListingPurpose } from '@aangan/validation';
import type { Prisma } from '../generated/prisma/client.js';

/** The lists as they come with the first migration (20261224180000, 20261225300000). */
const entry = (n: number) => `01992000-0000-7000-8000-000000000${n}`;
const [FLAT, HOUSE, BUNGALOW, PLOT, FARM, SHOP, OFFICE, FACTORY, GODOWN, ESTATE] = [101, 102, 103, 104, 106, 107, 108, 109, 110, 111].map(entry) as [string, string, string, string, string, string, string, string, string, string];
export const JUNAGADH = entry(301);

/** Pictures in data/test-photos: drawn for this, so nobody's real home is shown. */
export type TestPhoto = 'flats' | 'tower' | 'house' | 'bungalow' | 'plot' | 'farm' | 'shop' | 'office' | 'factory' | 'living' | 'bedroom' | 'kitchen' | 'plan' | 'design' | 'building';
export interface TestProperty {
  /** Of which test customer: "Test Customer 1" sells and has a free place left, 4 has all the others. With `whose`: of which test broker; `developer`: of which test developer (Phase 7.8). */
  owner: 1 | 2 | 3 | 4;
  /** Put in by a broker: his own, or of this owner (Phase 5.2). The number is one that nobody can have. */
  whose?: 'MINE' | { name: string; phone: string | null };
  developer?: true;
  /** DRAFT = something is still missing; ASK = Live, and "still available?" is asked now. */
  as: 'DRAFT' | 'LIVE' | 'ASK' | 'WAITING' | 'LATE' | 'REJECTED' | 'SOLD';
  photos: TestPhoto[];
  area: string;
  pin: [number, number];
  data: Omit<Prisma.ListingUncheckedCreateInput, 'ownerId' | 'price' | 'purpose' | 'description'> & { purpose: ListingPurpose; price: number; description: string };
}
/** Profiles of "Test Broker 1" and 2; `since`: so many years; `from`, `to`: which of the areas of Junagadh. */
export const TEST_BROKERS: { office: string; address: string; since: number; from: number; to: number }[] = [
  { office: 'Test Office One', address: 'First floor, near the bus stand, Junagadh', since: 12, from: 0, to: 3 },
  { office: 'Test Office Two', address: 'Opposite the garden, Junagadh', since: 3, from: 2, to: 5 },
];
/** Companies of "Test Builder 1" and 2; the first one has the RERA badge. */
export const TEST_COMPANIES: { owner: string; name: string; sinceYear: number; about: string; address: string; rera: string | null }[] = [
  { owner: 'Test Builder 1', name: 'Test Shanti Developers', sinceYear: 2006, about: 'We build homes in Junagadh: flats, bungalows and shops. This is a test company, nothing here can be bought.', address: 'Second floor, near the bus stand, Junagadh', rera: 'PR/GJ/JUNAGADH/TEST/00001' },
  { owner: 'Test Builder 2', name: 'Test Girnar Buildcon', sinceYear: 2015, about: 'Offices and shops on the main roads. This is a test company.', address: 'Opposite the garden, Junagadh', rera: null },
  { owner: 'Test Developer 1', name: 'Test Sorath Township', sinceYear: 1998, about: 'We develop land around Junagadh: townships and plotting with roads, water and light. This is a test company, nothing here can be bought.', address: 'Ring road, Junagadh', rera: 'PR/GJ/JUNAGADH/TEST/00002' },
  { owner: 'Test Developer 2', name: 'Test Vadal Land Developers', sinceYear: 2012, about: 'Plotting and commercial land near the highway. This is a test company.', address: 'Vadal Road, Junagadh', rera: null },
];
/** Shops of "Test Vendor 1" to 3 (Phase 8.1); the fourth one, in the demo, has written nothing yet. `does`: from Super Admin's list; `from`, `to`: which of the areas of Junagadh, none = the whole city. */
export const TEST_SHOPS: { owner: string; name: string; address: string; opensAt: number; closesAt: number; closedDays: number[]; does: string[]; from: number; to: number }[] = [
  { owner: 'Test Vendor 1', name: 'Test Interior Studio', address: 'First floor, near the bus stand, Junagadh', opensAt: 600, closesAt: 1200, closedDays: [0], does: [entry(203), entry(209)], from: 0, to: 4 },
  { owner: 'Test Vendor 2', name: 'Test Electric and Paint House', address: 'Opposite the garden, Junagadh', opensAt: 540, closesAt: 1260, closedDays: [], does: [entry(206), entry(211)], from: 0, to: 0 },
  { owner: 'Test Vendor 3', name: 'Test Tiles and Solar', address: 'Ring road, Junagadh', opensAt: 570, closesAt: 1170, closedDays: [0, 3], does: [entry(210), entry(213)], from: 2, to: 5 },
];
const inCity = { cityId: JUNAGADH, step: 'words' } as const;
const home = { ...inCity, unit: 'SQFT', lift: true, parking: 1, amenities: ['WATER', 'SECURITY'] };

/**
 * What "Add test properties" (Switch panel) puts in: every kind, for sale and on rent, in every state, so each screen that is built can be
 * tried (owner, 25/12/2026). A later Part adds here what its screens need. The description is how one is found again: never twice the same.
 */
export const TEST_PROPERTIES: TestProperty[] = [
  { owner: 1, as: 'LIVE', photos: ['flats', 'living', 'bedroom', 'kitchen'], area: 'Zanzarda Road', pin: [21.5342, 70.4431], data: { ...home, typeId: FLAT, purpose: 'SELL', size: 1250, price: 4_500_000, bhk: 3, floor: 2, floors: 5, possession: 'READY', facing: 'EAST', ownership: 'FREEHOLD', gated: true, school: 'School, 500 metres', hospital: 'Hospital, 1 km', description: 'Test property 1. A bright flat with a balcony, close to the main road.' } },
  { owner: 1, as: 'LIVE', photos: ['tower', 'bedroom', 'living'], area: 'Joshipura', pin: [21.5391, 70.4498], data: { ...home, typeId: FLAT, purpose: 'RENT', size: 900, price: 12_000, deposit: 25_000, bhk: 2, floor: 3, floors: 7, furnishing: 'SEMI', tenants: ['FAMILY', 'BACHELOR'], maintenance: 800, description: 'Test property 2. On rent, near the bus stand, water all day.' } },
  { owner: 4, as: 'LIVE', photos: ['house', 'living', 'kitchen'], area: 'Talav Darwaja', pin: [21.5189, 70.4622], data: { ...home, lift: null, typeId: HOUSE, purpose: 'SELL', size: 1800, price: 8_500_000, bhk: 4, floors: 2, possession: 'READY', facing: 'NORTH', vastu: true, description: 'Test property 3. A house of its own with a small garden in front.' } },
  { owner: 4, as: 'LIVE', photos: ['bungalow', 'living', 'bedroom', 'kitchen'], area: 'Girnar Road', pin: [21.5256, 70.4803], data: { ...home, lift: null, typeId: BUNGALOW, purpose: 'SELL', size: 3200, price: 16_000_000, bhk: 5, floors: 2, possession: 'READY', facing: 'NORTH_EAST', parking: 2, gated: true, amenities: ['WATER', 'GARDEN', 'CCTV', 'POWER_BACKUP'], description: 'Test property 4. A bungalow with a view of Girnar and room for two cars.' } },
  { owner: 4, as: 'LIVE', photos: ['plot'], area: 'Khamdhrol Road', pin: [21.5478, 70.4567], data: { ...inCity, typeId: PLOT, purpose: 'SELL', size: 200, unit: 'SQYD', price: 3_200_000, facing: 'WEST', ownership: 'FREEHOLD', gated: true, description: 'Test property 5. A corner plot, the road in front is 12 metres wide.' } },
  { owner: 4, as: 'LIVE', photos: ['farm'], area: 'Vadal Road', pin: [21.5702, 70.4889], data: { ...inCity, typeId: FARM, purpose: 'SELL', size: 5, unit: 'VIGHA', price: 7_500_000, water: ['BOREWELL', 'WELL'], road: true, description: 'Test property 6. Farm land with water, the road goes up to the field.' } },
  { owner: 4, as: 'ASK', photos: ['shop'], area: 'M G Road', pin: [21.5203, 70.4571], data: { ...inCity, typeId: SHOP, purpose: 'RENT', size: 320, unit: 'SQFT', price: 18_000, deposit: 60_000, floor: 0, floors: 3, furnishing: 'SEMI', description: 'Test property 7. A shop on the main road, many people pass by.' } },
  { owner: 4, as: 'LIVE', photos: ['office'], area: 'Moti Baug', pin: [21.5131, 70.4488], data: { ...inCity, typeId: OFFICE, purpose: 'SELL', size: 650, unit: 'SQFT', price: 2_800_000, floor: 1, floors: 4, lift: true, parking: 1, possession: 'READY', description: 'Test property 8. An office on the first floor, ready to work in.' } },
  { owner: 4, as: 'LIVE', photos: ['factory'], area: 'GIDC', pin: [21.5012, 70.4297], data: { ...inCity, typeId: FACTORY, purpose: 'RENT', size: 6000, unit: 'SQFT', price: 60_000, deposit: 180_000, zone: 'GIDC', power: 75, truck: true, water: ['PIPELINE'], description: 'Test property 9. A factory shed, a truck comes to the gate.' } },
  { owner: 4, as: 'LIVE', photos: ['factory'], area: 'Dolatpara', pin: [21.5561, 70.4402], data: { ...inCity, typeId: GODOWN, purpose: 'RENT', size: 2500, unit: 'SQFT', price: 22_000, deposit: 50_000, zone: 'NA', truck: true, description: 'Test property 10. A dry godown near the highway.' } },
  { owner: 4, as: 'SOLD', photos: ['tower', 'kitchen'], area: 'Zanzarda Road', pin: [21.5328, 70.4419], data: { ...home, typeId: FLAT, purpose: 'SELL', size: 620, price: 1_800_000, bhk: 1, floor: 1, floors: 4, possession: 'READY', description: 'Test property 11. A small flat for a start. It is sold.' } },
  { owner: 4, as: 'SOLD', photos: ['house', 'bedroom'], area: 'Joshipura', pin: [21.5401, 70.4512], data: { ...home, lift: null, typeId: HOUSE, purpose: 'RENT', size: 1000, price: 9_500, deposit: 20_000, bhk: 2, floors: 1, furnishing: 'UNFURNISHED', tenants: ['FAMILY'], description: 'Test property 12. A house on rent. Somebody lives in it now.' } },
  { owner: 4, as: 'WAITING', photos: ['flats', 'living'], area: 'Timbawadi', pin: [21.5067, 70.4408], data: { ...home, typeId: FLAT, purpose: 'SELL', size: 2100, price: 9_800_000, bhk: 4, floor: 5, floors: 6, possession: 'BUILDING', description: 'Test property 13. A big flat in a new building. It waits for the check.' } },
  { owner: 4, as: 'LATE', photos: ['plot'], area: 'Bilkha Road', pin: [21.5098, 70.4752], data: { ...inCity, typeId: PLOT, purpose: 'SELL', size: 150, unit: 'SQYD', price: 1_900_000, facing: 'SOUTH', description: 'Test property 14. A plot that waits longer than a day.' } },
  { owner: 4, as: 'REJECTED', photos: [], area: 'Girnar Road', pin: [21.5249, 70.4781], data: { ...home, typeId: FLAT, purpose: 'RENT', size: 800, price: 8_000, deposit: 15_000, bhk: 2, floor: 1, floors: 3, furnishing: 'UNFURNISHED', tenants: ['FAMILY'], description: 'Test property 15. It was sent back, because it has no photos.' } },
  // Of the brokers: 1 has every state, 2 and 3 Live ones, most of them in the Broker Network; 4 is in a demo and has none.
  { owner: 1, whose: { name: 'Test Owner A', phone: '0000000101' }, as: 'LIVE', photos: ['bungalow', 'living', 'kitchen'], area: 'Zanzarda Road', pin: [21.5355, 70.4447], data: { ...home, lift: null, typeId: BUNGALOW, purpose: 'SELL', size: 2600, price: 12_500_000, bhk: 4, floors: 2, possession: 'READY', facing: 'EAST', gated: true, pincode: '362001', description: 'Test property 16. A broker has it for its owner. A bungalow in a quiet society.' } },
  { owner: 1, whose: 'MINE', as: 'LIVE', photos: ['flats', 'bedroom', 'living'], area: 'Moti Baug', pin: [21.5144, 70.4502], data: { ...home, typeId: FLAT, purpose: 'RENT', size: 1050, price: 14_000, deposit: 30_000, bhk: 2, floor: 2, floors: 5, furnishing: 'FURNISHED', tenants: ['FAMILY'], pincode: '362001', description: 'Test property 17. It belongs to the broker himself. On rent, with full furniture.' } },
  { owner: 1, whose: { name: 'Test Owner B', phone: '0000000102' }, as: 'WAITING', photos: ['shop'], area: 'Joshipura', pin: [21.5388, 70.4487], data: { ...inCity, typeId: SHOP, purpose: 'SELL', size: 280, unit: 'SQFT', price: 3_600_000, floor: 0, possession: 'READY', description: 'Test property 18. A shop of an owner. The broker sent it, it waits for the check.' } },
  { owner: 1, whose: { name: 'Test Owner C', phone: null }, as: 'ASK', photos: ['plot'], area: 'Vadal Road', pin: [21.5689, 70.4871], data: { ...inCity, typeId: PLOT, purpose: 'SELL', size: 300, unit: 'SQYD', price: 4_100_000, facing: 'NORTH', description: 'Test property 19. A plot of an owner whose number is not written down.' } },
  { owner: 1, whose: { name: 'Test Owner A', phone: '0000000101' }, as: 'REJECTED', photos: [], area: 'Girnar Road', pin: [21.5261, 70.4795], data: { ...home, typeId: FLAT, purpose: 'SELL', size: 700, price: 2_400_000, bhk: 1, floor: 1, floors: 3, possession: 'READY', description: 'Test property 20. The broker gets it back, because it has no photos.' } },
  { owner: 1, whose: { name: 'Test Owner B', phone: '0000000102' }, as: 'SOLD', photos: ['house', 'living'], area: 'Timbawadi', pin: [21.5071, 70.4413], data: { ...home, lift: null, typeId: HOUSE, purpose: 'SELL', size: 1400, price: 6_200_000, bhk: 3, floors: 2, possession: 'READY', description: 'Test property 21. A house that the broker sold.' } },
  { owner: 1, whose: { name: 'Test Owner C', phone: null }, as: 'DRAFT', photos: [], area: 'Bilkha Road', pin: [21.5102, 70.4760], data: { ...inCity, step: 'price', typeId: FARM, purpose: 'SELL', unit: 'VIGHA', price: 5_500_000, water: ['WELL'], road: true, description: 'Test property 22. Not finished yet: the size is missing.' } },
  { owner: 2, whose: { name: 'Test Owner D', phone: '0000000104' }, as: 'LIVE', photos: ['office'], area: 'M G Road', pin: [21.5208, 70.4576], data: { ...inCity, typeId: OFFICE, purpose: 'RENT', size: 540, unit: 'SQFT', price: 15_000, deposit: 45_000, floor: 1, floors: 3, furnishing: 'SEMI', description: 'Test property 23. An office on rent. Another broker has it for its owner.' } },
  { owner: 2, whose: { name: 'Test Owner E', phone: '0000000105' }, as: 'LIVE', photos: ['house', 'kitchen', 'bedroom'], area: 'Talav Darwaja', pin: [21.5196, 70.4631], data: { ...home, lift: null, typeId: HOUSE, purpose: 'SELL', size: 1650, price: 7_400_000, bhk: 3, floors: 2, possession: 'READY', facing: 'NORTH', description: 'Test property 24. A house of an owner. Its broker gives it to another broker too.' } },
  // In the Broker Network (Phase 5.7, agreements/test-network.ts); 25 stands only there.
  { owner: 2, whose: { name: 'Test Owner D', phone: '0000000104' }, as: 'LIVE', photos: ['tower', 'living', 'kitchen'], area: 'Timbawadi', pin: [21.5075, 70.4421], data: { ...home, typeId: FLAT, purpose: 'SELL', size: 1150, price: 3_900_000, bhk: 2, floor: 4, floors: 7, possession: 'READY', facing: 'EAST', offWebsite: true, description: 'Test property 25. Only in the Broker Network, not on the website.' } },
  { owner: 3, whose: { name: 'Test Owner F', phone: '0000000106' }, as: 'LIVE', photos: ['bungalow', 'bedroom', 'living'], area: 'Girnar Road', pin: [21.5269, 70.4811], data: { ...home, lift: null, typeId: BUNGALOW, purpose: 'SELL', size: 2900, price: 14_200_000, bhk: 4, floors: 2, possession: 'READY', facing: 'WEST', gated: true, description: 'Test property 26. In the Broker Network for the first five brokers.' } },
  { owner: 3, whose: { name: 'Test Owner F', phone: '0000000106' }, as: 'LIVE', photos: ['shop'], area: 'Moti Baug', pin: [21.5138, 70.4495], data: { ...inCity, typeId: SHOP, purpose: 'RENT', size: 260, unit: 'SQFT', price: 11_000, deposit: 30_000, floor: 0, floors: 2, furnishing: 'UNFURNISHED', description: 'Test property 27. In the Broker Network, its broker says yes to each one.' } },
  { owner: 3, whose: 'MINE', as: 'LIVE', photos: ['plot'], area: 'Dolatpara', pin: [21.5569, 70.4410], data: { ...inCity, typeId: PLOT, purpose: 'SELL', size: 240, unit: 'SQYD', price: 2_700_000, facing: 'EAST', description: 'Test property 28. In the Broker Network for every broker at once.' } },
  // Land of the developers (Phase 7.8): the first one has every state, the second one two; the third is in a demo and has none.
  { owner: 1, developer: true, as: 'LIVE', photos: ['plot', 'design'], area: 'Zanzarda Road', pin: [21.5349, 70.4462], data: { ...inCity, typeId: PLOT, purpose: 'SELL', size: 4200, unit: 'SQYD', price: 38_000_000, facing: 'EAST', ownership: 'FREEHOLD', description: 'Test property 29. Land for a small scheme on the ring road, two sides open.' } },
  { owner: 1, developer: true, as: 'LIVE', photos: ['farm'], area: 'Vadal Road', pin: [21.5721, 70.4902], data: { ...inCity, typeId: FARM, purpose: 'SELL', size: 14, unit: 'VIGHA', price: 21_000_000, water: ['BOREWELL'], road: true, description: 'Test property 30. Farm land beside the highway, the road goes up to it.' } },
  { owner: 1, developer: true, as: 'WAITING', photos: ['factory'], area: 'Dolatpara', pin: [21.5575, 70.4421], data: { ...inCity, typeId: ESTATE, purpose: 'SELL', size: 6, unit: 'VIGHA', price: 30_000_000, zone: 'NA', truck: true, description: 'Test property 31. Industrial land with NA, waiting for Aangan.' } },
  { owner: 1, developer: true, as: 'ASK', photos: ['plot'], area: 'Bilkha Road', pin: [21.5112, 70.4771], data: { ...inCity, typeId: PLOT, purpose: 'SELL', size: 900, unit: 'SQYD', price: 9_900_000, facing: 'NORTH', description: 'Test property 32. A corner plot; is it still there?' } },
  { owner: 1, developer: true, as: 'SOLD', photos: ['farm'], area: 'Talav Darwaja', pin: [21.5179, 70.4642], data: { ...inCity, typeId: FARM, purpose: 'SELL', size: 5, unit: 'VIGHA', price: 8_200_000, water: ['WELL'], road: true, description: 'Test property 33. Farm land that is sold.' } },
  { owner: 1, developer: true, as: 'DRAFT', photos: [], area: 'Girnar Road', pin: [21.5271, 70.4822], data: { ...inCity, step: 'price', typeId: PLOT, purpose: 'SELL', unit: 'SQYD', price: 6_000_000, description: 'Test property 34. Not finished yet, the size is missing.' } },
  { owner: 2, developer: true, as: 'LIVE', photos: ['plot'], area: 'Joshipura', pin: [21.5411, 70.4522], data: { ...inCity, typeId: PLOT, purpose: 'SELL', size: 2600, unit: 'SQYD', price: 24_000_000, facing: 'WEST', description: 'Test property 35. Open land behind the new road.' } },
  { owner: 2, developer: true, as: 'REJECTED', photos: [], area: 'Timbawadi', pin: [21.5081, 70.4431], data: { ...inCity, typeId: FARM, purpose: 'SELL', size: 9, unit: 'VIGHA', price: 11_000_000, water: ['WELL'], road: false, description: 'Test property 36. Refused by Aangan: photos are missing.' } },
];
