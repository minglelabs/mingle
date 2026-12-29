/**
 * Photos held in memory up to a total size, the ones asked for longest ago
 * dropped first. Safe because an object key never changes its bytes: a new
 * photo gets a new key. Several readers asking at once share one trip to the
 * store. A caller must not write into what it is given.
 */
export type KeptPhotos = {
  get(key: string, load: () => Promise<Uint8Array>): Promise<Uint8Array>
  forget(key: string): void
  bytes(): number
}

export function createKeptPhotos(maxBytes: number): KeptPhotos {
  const kept = new Map<string, Uint8Array>()
  const loading = new Map<string, Promise<Uint8Array>>()
  let total = 0

  const drop = (key: string) => {
    const photo = kept.get(key)
    if (!photo) return
    kept.delete(key)
    total -= photo.byteLength
  }

  return {
    async get(key, load) {
      const hit = kept.get(key)
      if (hit) {
        kept.delete(key)
        kept.set(key, hit)
        return hit
      }
      const running = loading.get(key)
      if (running) return running
      const loaded = load().then((photo) => {
        // Forgotten while it was on its way (deleted): not kept.
        if (loading.get(key) === loaded && photo.byteLength <= maxBytes / 8) {
          drop(key)
          kept.set(key, photo)
          total += photo.byteLength
          while (total > maxBytes) {
            const oldest = kept.keys().next().value
            if (oldest === undefined) break
            drop(oldest)
          }
        }
        return photo
      }).finally(() => {
        if (loading.get(key) === loaded) loading.delete(key)
      })
      loading.set(key, loaded)
      return loaded
    },
    forget(key) {
      drop(key)
      loading.delete(key)
    },
    bytes: () => total,
  }
}
