import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { UsageDaySchema, cleanUsageItems, usageDocId, type UsageDay } from '@kairo/contracts';
import { db } from '../lib/firebase';
import { getDeviceId } from '../lib/device';
import { isDesktop } from '../lib/platform';
import { activityRecent, getTrack } from '../companion/bridge';

/**
 * One usage picture for the whole account. Each device writes its own small document per day (names and seconds only) and every app reads them all:
 *  - Android: app time (Screen time page, switch "Share with my other Kairo apps")
 *  - browser extension: seconds on the sites you allowed (popup switch)
 *  - this desktop app: program time (needs the Settings log switch AND the share switch below)
 * Nothing is uploaded unless that device's switch is on.
 */
const SHARE = 'kairo.usage.share';
export const getUsageShare = () => localStorage.getItem(SHARE) === 'true';
export const setUsageShare = (v: boolean) => localStorage.setItem(SHARE, String(v));

export function useUsage(uid: string): UsageDay[] {
  const [days, setDays] = useState<UsageDay[]>([]);
  useEffect(() => {
    const since = Date.now() - 36 * 3600_000;
    return onSnapshot(query(collection(db, `users/${uid}/usage`), where('updatedAt', '>', since)), (s) => {
      setDays(s.docs.map((d) => UsageDaySchema.safeParse(d.data())).flatMap((r) => (r.success ? [r.data] : [])));
    }, () => {});
  }, [uid]);
  return days;
}

/** Desktop only: uploads today's program time every 5 minutes while both switches are on. */
export function useDesktopUsageUpload(uid: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled || !isDesktop()) return;
    let live = true;
    const push = async () => {
      if (!getUsageShare() || !getTrack()) return;
      const rows = await activityRecent(1);
      const last = rows[rows.length - 1]; if (!last) return;
      const [day, list] = last;
      const items = cleanUsageItems(Object.fromEntries(list));
      if (!live || !Object.keys(items).length) return;
      const deviceId = getDeviceId();
      const d: UsageDay = { id: usageDocId(day, deviceId), day, deviceId, kind: /Windows/i.test(navigator.userAgent) ? 'windows' : 'linux', name: /Windows/i.test(navigator.userAgent) ? 'Windows app' : 'Linux app', items, updatedAt: Date.now() };
      await setDoc(doc(db, `users/${uid}/usage/${d.id}`), d).catch(() => {});
    };
    void push(); const t = setInterval(push, 5 * 60_000);
    return () => { live = false; clearInterval(t); };
  }, [uid, enabled]);
}
