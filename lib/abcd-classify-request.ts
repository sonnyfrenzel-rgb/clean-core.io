import { gradeKey, type ObjectUse } from '@/lib/abap/abcd-classification';

/**
 * The request `useAbcdCatalogLookup` sends to `/api/abcd-classify`, built here rather than inside the hook so a
 * server-free test can check the body the product actually sends: the Usage Risk Matrix's lookup must carry the
 * engine of the project's run, and a test that built the body itself could not notice the hook dropping it. Pure — no catalog, no Firebase — because the hook is a client module.
 */

/** A stable key over the objects to grade: `gradeKey(name, use)` of each named object, sorted, joined by '|'. */
export function abcdClassifyObjectsKey(objects: { name: string; use?: ObjectUse | null }[]): string {
  return objects
    .filter((o) => o.name)
    .map((o) => gradeKey(o.name, o.use ?? null))
    .sort()
    .join('|');
}

/**
 * The body for one lookup: the objects decoded from `objectsKey` (object names never contain '@', so a plain split
 * is safe), the target profile when there is one, and the run's engine when it is known.
 */
export function abcdClassifyRequestBody(objectsKey: string, edition: string | null, release: string, engine: string | null) {
  const payload = objectsKey.split('|').map((key) => {
    const [name, use] = key.split('@');
    return use ? { name, use } : name;
  });
  return {
    objects: payload,
    ...(edition === null ? {} : { profile: { edition, release } }),
    ...(engine ? { engineVersion: engine } : {}),
  };
}
