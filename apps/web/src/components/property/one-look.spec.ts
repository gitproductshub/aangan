import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '../..');
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.tsx') && !f.includes('.spec.'))
  .map((f) => ({ name: f.replaceAll('\\', '/'), text: readFileSync(join(SRC, f), 'utf8') }));
const using = (word: string) => files.filter((f) => !f.name.startsWith('components/property/') && f.text.includes(`<${word}`)).map((f) => f.name).sort();

/** Owner rule 26/12/2026: a property looks the same on the website and in the panel of every role, now and in every later Part. */
describe('one look of a property', () => {
  it('its short card is always the shared one, wherever properties stand as cards', () => {
    // A new panel: add its file here. It may add a heart, a state or other words; never a card of its own.
    expect(using('PropertyTile')).toEqual(['app/(site)/_site/HomeScreen.tsx', 'app/(site)/_site/ListScreen.tsx', 'app/(site)/_site/PropertyScreen.tsx', 'app/app/_admin/ChecksScreen.tsx', 'app/app/_agreement/GivenScreen.tsx', 'app/app/_board/Board.tsx', 'app/app/_complaints/ComplaintPage.tsx', 'app/app/_diary/PropertyListScreen.tsx', 'app/app/_find/FoundCard.tsx', 'app/app/_network/NetworkOne.tsx', 'app/app/_network/NetworkScreen.tsx', 'app/app/_property/PropertyCard.tsx']);
    expect(using('Tiles')).toEqual(['app/(site)/_site/BuilderScreen.tsx', 'app/(site)/_site/EventsScreen.tsx', 'app/(site)/_site/HomeScreen.tsx', 'app/(site)/_site/ListScreen.tsx', 'app/(site)/_site/TownScreen.tsx', 'app/app/_agreement/GivenScreen.tsx', 'app/app/_customer/BoardLists.tsx', 'app/app/_diary/PropertyListScreen.tsx', 'app/app/_find/Results.tsx', 'app/app/_network/NetworkProjects.tsx', 'app/app/_network/NetworkScreen.tsx', 'app/app/_projects/ProjectsScreen.tsx', 'app/app/_property/MyProperty.tsx']);
  });

  it('its page is always the shared one: website, buyer, owner, agreement and Super Admin', () => {
    expect(using('PropertyLook')).toEqual(['app/(site)/_site/PropertyScreen.tsx', 'app/app/_agreement/AgreementPage.tsx', 'app/app/_diary/PrivatePage.tsx', 'app/app/_find/FoundPage.tsx', 'app/app/_property/PropertyView.tsx']);
    expect(using('PropertyView')).toEqual(['app/app/_admin/ListingScreen.tsx', 'app/app/_agreement/AgreementPage.tsx', 'app/app/_property/PropertyScreen.tsx']);
  });

  it('a project too: one card and one page for everybody (Part 6)', () => {
    // The website and the brokers come here with their own Phases: add the file.
    expect(using('ProjectTile')).toEqual(['app/(site)/_site/BuilderScreen.tsx', 'app/(site)/_site/HomeScreen.tsx', 'app/(site)/_site/TownScreen.tsx', 'app/app/_agreement/GivenScreen.tsx', 'app/app/_network/NetworkProjects.tsx', 'app/app/_projects/ProjectsScreen.tsx']);
    expect(using('ProjectLook')).toEqual(['app/(site)/_site/ProjectScreen.tsx', 'app/app/_find/FoundProject.tsx', 'app/app/_projects/ProjectView.tsx']);
    expect(using('ProjectView')).toEqual(['app/app/_admin/ProjectOne.tsx', 'app/app/_agreement/AgreementPage.tsx', 'app/app/_network/NetworkProjectOne.tsx', 'app/app/_projects/ProjectScreen.tsx']);
  });

  it('nobody draws the photos of a property a second time', () => {
    const own = files.filter((f) => !f.name.startsWith('components/property/') && /photosOf\(\w+\)\.map|styles\.shots/.test(f.text)).map((f) => f.name);
    expect(own).toEqual([]);
  });
});
