import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map();
vi.mock('idb-keyval', () => ({
  get: async (k) => store.get(k),
  set: async (k, v) => void store.set(k, v),
  del: async (k) => void store.delete(k),
}));

const { api } = await import('../api/client');
const { listDrafts, saveDraft, syncDrafts } = await import('../offline/drafts');

const draft = {
  key: 'k1', files: [], point: { lat: 22, lng: 73 },
  fields: { title: 'Broken light', description: 'Off for a week', category: 'c1', occurredAt: '2020-01-01T10:00' },
};
let post;

beforeEach(async () => {
  store.clear();
  vi.restoreAllMocks();
  post = vi.spyOn(api, 'post');
  await saveDraft('u1', draft);
});

describe('offline draft sync', () => {
  it('removes a draft once it is submitted', async () => {
    post.mockResolvedValue({ data: { data: [] } });
    await syncDrafts('u1');
    expect(await listDrafts('u1')).toEqual([]);
  });

  it('keeps the draft and the same idempotency key after a network failure', async () => {
    post.mockResolvedValueOnce({ data: { data: [] } }).mockRejectedValueOnce(new Error('Network Error'));
    await syncDrafts('u1');
    expect(await listDrafts('u1')).toMatchObject([{ key: 'k1', status: 'waiting' }]);
  });

  it('does not submit when a possible duplicate needs confirmation', async () => {
    post.mockResolvedValue({ data: { data: [{ id: 'x' }] } });
    await syncDrafts('u1');
    expect(post).toHaveBeenCalledTimes(1);
    expect(await listDrafts('u1')).toMatchObject([{ status: 'review' }]);
  });

  it('marks a draft as failed on a validation error', async () => {
    post.mockRejectedValue({ response: { status: 400, data: { error: { message: 'Bad photo' } } } });
    await syncDrafts('u1');
    expect(await listDrafts('u1')).toMatchObject([{ status: 'failed', message: 'Bad photo' }]);
  });

  it('does not expose drafts to another user', async () => {
    expect(await listDrafts('u2')).toEqual([]);
  });
});
