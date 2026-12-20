import { del, get, set } from 'idb-keyval';
import { api, errorMessage } from '../api/client';

// Drafts are stored per user, so people sharing a device do not see each other's reports.
const keyFor = (userId) => `civicloop-drafts:${userId}`;

export const listDrafts = async (userId) => (await get(keyFor(userId))) ?? [];

export async function saveDraft(userId, draft) {
  const others = (await listDrafts(userId)).filter((d) => d.key !== draft.key);
  await set(keyFor(userId), [...others, { status: 'waiting', message: '', ...draft }]);
}

export async function removeDraft(userId, key) {
  const rest = (await listDrafts(userId)).filter((d) => d.key !== key);
  await (rest.length ? set(keyFor(userId), rest) : del(keyFor(userId)));
}

async function submit(draft, confirmed) {
  const { fields, point, files } = draft;
  if (!confirmed) {
    const { data } = await api.post('/complaints/duplicates', { category: fields.category, ...point, title: fields.title, description: fields.description });
    if (data.data.length) return { status: 'review', message: 'A similar complaint exists nearby. Check the map, then submit anyway or delete this draft.' };
  }
  const form = new FormData();
  const body = { ...fields, ...point, occurredAt: new Date(fields.occurredAt).toISOString(), idempotencyKey: draft.key };
  if (!body.area) delete body.area;
  Object.entries(body).forEach(([k, v]) => form.append(k, v));
  files.forEach((f) => form.append('images', f));
  await api.post('/complaints', form, { timeout: 60000 });
  return null;
}

let running = null;

/**
 * Sends waiting drafts one at a time. Only one run can be active, and each draft keeps
 * its idempotency key across retries, so a lost response cannot create a duplicate.
 */
export function syncDrafts(userId, { confirmKey } = {}) {
  running ??= (async () => {
    for (const draft of await listDrafts(userId)) {
      const confirmed = draft.key === confirmKey || draft.confirmed;
      if (draft.status !== 'waiting' && draft.key !== confirmKey) continue;
      try {
        const outcome = await submit(draft, confirmed);
        if (outcome) await saveDraft(userId, { ...draft, ...outcome });
        else await removeDraft(userId, draft.key);
      } catch (err) {
        if (!err.response || err.response.status >= 500 || [401, 429].includes(err.response.status)) {
          await saveDraft(userId, { ...draft, confirmed, status: 'waiting', message: 'Not sent yet. It will be retried.' });
          break;
        }
        await saveDraft(userId, { ...draft, status: 'failed', message: errorMessage(err) });
      }
    }
  })().finally(() => { running = null; });
  return running;
}
