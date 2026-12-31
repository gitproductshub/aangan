'use client';

import { useCallback, useState } from 'react';
import { FILE_RULES, SHOP_FILES, type ShopFileKind } from '@aangan/validation';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import type { ShopFile } from '../../../components/vendor/shop-look';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import { MediaBlocks } from '../_property/MediaBlocks';
import property from '../_property/Property.module.css';
import { useFiles } from '../_property/useFiles';
import { ShopStrip } from './ShopStrip';
import styles from './Services.module.css';

/** "Old work" of a vendor (P6 Portfolio: photos and videos; Phase 8.2): every change stands at once, like the photos of a property. */
export function OldWork() {
  const { messages } = usePreferences();
  const t = messages.myServices;
  const [files, setFiles] = useState<ShopFile[] | null>(null);
  const [most, setMost] = useState<{ videoMinutes: number; photos: number } | null>(null);
  const minutes = most?.videoMinutes ?? null;
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<{ files: ShopFile[]; videoMinutes: number; photos: number }>('/vendor/work');
    setFailed(!res.ok);
    if (!res.ok) return;
    setFiles(res.data.files);
    setMost(res.data);
  }, []);
  useRefresh(load);
  const show = useCallback((change: (all: ShopFile[]) => ShopFile[]) => setFiles((all) => change(all ?? [])), []);
  const kept = useFiles('/vendor/work', SHOP_FILES, files ?? [], show, minutes, most?.photos);
  const f = messages.property.files;
  const n = (kind: ShopFileKind) => ({ n: kept.kinds[kind].most, mb: FILE_RULES[kind].bytes / 1024 / 1024 });
  if (!files) return <div className={property.page}>{failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>;
  return (
    <div className={property.page}>
      <div className={styles.head}>
        <ShopStrip text={t.workSeen} />
      </div>
      <MediaBlocks
        cover={false}
        from={t.workFrom}
        list={files}
        files={kept}
        blocks={[
          { kind: 'PHOTO', title: f.photos, hints: [files.length ? '' : t.workNone, fill(f.photosHelp, n('PHOTO'))].filter(Boolean) },
          { kind: 'VIDEO', title: t.videos, hints: minutes === null ? [] : [fill(t.videosHelp, { ...n('VIDEO'), m: minutes })], add: f.addVideo },
        ]}
      />
    </div>
  );
}
