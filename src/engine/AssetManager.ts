import type * as THREE from 'three';
import type { Disposable } from '@/core/Types';

type GpuResource = THREE.BufferGeometry | THREE.Material | THREE.Texture;

export interface AssetStats {
  activeScopes: number;
  trackedResources: number;
  disposedCount: number;
}

const DEFAULT_FETCH_RETRIES = 2;

/**
 * Tracks GPU resources by lifecycle scope (e.g., cell ID) for leak-free
 * teardown, and centralizes retry-safe data loading.
 * GLB / Meshopt / KTX2 loaders attach here in Milestones 4 and 8.
 */
export class AssetManager implements Disposable {
  private readonly scopes = new Map<string, Set<GpuResource>>();
  private totalDisposed = 0;

  track<T extends GpuResource>(scope: string, resource: T): T {
    let bucket = this.scopes.get(scope);
    if (!bucket) {
      bucket = new Set();
      this.scopes.set(scope, bucket);
    }
    bucket.add(resource);
    return resource;
  }

  trackObject3D(scope: string, root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) {
        this.track(scope, mesh.geometry);
      }
      if (mesh.material) {
        const materials = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        for (const mat of materials) {
          this.track(scope, mat);
        }
      }
    });
  }

  disposeScope(scope: string): number {
    const bucket = this.scopes.get(scope);
    if (!bucket) return 0;
    let count = 0;
    for (const resource of bucket) {
      resource.dispose();
      count++;
      this.totalDisposed++;
    }
    bucket.clear();
    this.scopes.delete(scope);
    return count;
  }

  getStats(): AssetStats {
    let trackedResources = 0;
    for (const bucket of this.scopes.values()) {
      trackedResources += bucket.size;
    }
    return {
      activeScopes: this.scopes.size,
      trackedResources,
      disposedCount: this.totalDisposed,
    };
  }

  async loadJson<T>(
    url: string,
    retries = DEFAULT_FETCH_RETRIES
  ): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} fetching ${url}`);
        }
        return (await response.json()) as T;
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          await new Promise((r) => window.setTimeout(r, 250 * (attempt + 1)));
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error(`Failed loading JSON: ${url}`);
  }

  dispose(): void {
    for (const scope of Array.from(this.scopes.keys())) {
      this.disposeScope(scope);
    }
  }
}
