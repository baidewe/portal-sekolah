import { Result, ok, fail } from '../core/Result';
import { PlatformRelease, IReleaseRepository, ReleaseChannel, ReleaseStatus } from './types';
import { virtualDatabase } from '../sandbox/VirtualDatabase';
import { db } from '../../lib/firebase';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, query, where, limit } from 'firebase/firestore';

export class PlatformReleaseRepositoryImpl implements IReleaseRepository {
  private collectionName = 'platform_releases';

  async getLatestRelease(channel: ReleaseChannel): Promise<Result<PlatformRelease>> {
    try {
      let releases: PlatformRelease[] = [];

      if (virtualDatabase.isActive()) {
        releases = (await virtualDatabase.getDocs(this.collectionName)) as PlatformRelease[];
      } else {
        const snap = await getDocs(collection(db, this.collectionName));
        releases = snap.docs.map((d) => ({ id: d.id, ...d.data() } as PlatformRelease));
      }

      const filtered = releases
        .filter((r) => r.releaseChannel === channel && r.status === ReleaseStatus.RELEASED)
        .sort((a, b) => (b.releaseDate || b.updatedAt || b.createdAt || 0) - (a.releaseDate || a.updatedAt || a.createdAt || 0));

      if (filtered.length > 0) {
        return ok(filtered[0]);
      }
      return fail(`No release found for channel ${channel}`);
    } catch (error: any) {
      return fail(`Failed to get latest release: ${error.message}`);
    }
  }

  async getReleaseByVersion(version: string): Promise<Result<PlatformRelease>> {
    try {
      if (virtualDatabase.isActive()) {
        const releases = await virtualDatabase.getDocs(this.collectionName);
        const release = releases.find((r: PlatformRelease) => r.version === version);
        
        if (release) {
          return ok(release as PlatformRelease);
        }
        return fail(`Release ${version} not found`);
      }

      const q = query(collection(db, this.collectionName), where('version', '==', version), limit(1));
      const snap = await getDocs(q);
      
      if (!snap.empty) {
        return ok({ id: snap.docs[0].id, ...snap.docs[0].data() } as PlatformRelease);
      }
      return fail(`Release ${version} not found`);
    } catch (error: any) {
      return fail(`Failed to get release by version: ${error.message}`);
    }
  }

  async createRelease(release: PlatformRelease): Promise<Result<PlatformRelease>> {
    try {
      const cleanRelease = JSON.parse(JSON.stringify(release));
      if (virtualDatabase.isActive()) {
        await virtualDatabase.setDoc(this.collectionName, release.id, cleanRelease);
        return ok(release);
      }

      await setDoc(doc(db, this.collectionName, release.id), cleanRelease);
      return ok(release);
    } catch (error: any) {
      return fail(`Failed to create release: ${error.message}`);
    }
  }

  async updateReleaseStatus(id: string, status: ReleaseStatus, updatedBy: string): Promise<Result<PlatformRelease>> {
    try {
      const updatedAt = Date.now();
      const patch: Partial<PlatformRelease> = {
        status,
        updatedBy,
        updatedAt,
        ...(status === ReleaseStatus.RELEASED ? { releaseDate: updatedAt } : {}),
        ...(status === ReleaseStatus.ROLLED_BACK ? { maintenanceMode: false } : {}),
      };
      return this.updateRelease(id, patch);
    } catch (error: any) {
      return fail(`Failed to update release status: ${error.message}`);
    }
  }

  async updateRelease(id: string, updates: Partial<PlatformRelease>): Promise<Result<PlatformRelease>> {
    try {
      const cleanPatch = JSON.parse(JSON.stringify({ ...updates, updatedAt: updates.updatedAt || Date.now() }));

      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc(this.collectionName, id, cleanPatch);
        const updated = await virtualDatabase.getDoc(this.collectionName, id);
        return ok(updated as PlatformRelease);
      }

      const docRef = doc(db, this.collectionName, id);
      await updateDoc(docRef, cleanPatch);
      
      const snap = await getDoc(docRef);
      if (!snap.exists()) {
        return fail('Release not found');
      }
      return ok({ id: snap.id, ...snap.data() } as PlatformRelease);
    } catch (error: any) {
      return fail(`Failed to update release: ${error.message}`);
    }
  }

  async getAllReleases(): Promise<Result<PlatformRelease[]>> {
    try {
      let releases: PlatformRelease[] = [];
      if (virtualDatabase.isActive()) {
        releases = (await virtualDatabase.getDocs(this.collectionName)) as PlatformRelease[];
      } else {
        const snap = await getDocs(collection(db, this.collectionName));
        releases = snap.docs.map((d) => ({ id: d.id, ...d.data() } as PlatformRelease));
      }

      releases.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return ok(releases);
    } catch (error: any) {
      return fail(`Failed to get all releases: ${error.message}`);
    }
  }
}
