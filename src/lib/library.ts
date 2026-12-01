import { isTauri, invoke } from '@tauri-apps/api/core';
import type { WaffleDoc } from './types';

export interface Listing {
  docs: WaffleDoc[];
  // Files that could not be read and were moved aside, and the folder they are in.
  damaged: string[];
  damagedDir: string;
}

export interface Library {
  list(): Promise<Listing>;
  put(doc: WaffleDoc): Promise<void>;
  remove(id: string): Promise<void>;
}

// The desktop app keeps one file per document under the app data directory.
// In a plain browser (dev server) it falls back to IndexedDB.
export async function openLibrary(): Promise<Library> {
  if (isTauri()) {
    return {
      list: () => invoke<Listing>('library_list'),
      put: (doc) => invoke('library_put', { doc }),
      remove: (id) => invoke('library_remove', { id }),
    };
  }

  const { createStore, entries, set, del } = await import('idb-keyval');
  const store = createStore('waffle', 'documents');
  return {
    async list() {
      const all = await entries<string, WaffleDoc>(store);
      return { docs: all.map(([, doc]) => doc), damaged: [], damagedDir: '' };
    },
    put: (doc) => set(doc.id, doc, store),
    remove: (id) => del(id, store),
  };
}
