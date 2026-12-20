// Every successful response has the same envelope: { success, data, meta? }
export function ok(res, data = null, { status = 200, meta } = {}) {
  return res.status(status).json({ success: true, data, ...(meta && { meta }) });
}

export function pageMeta(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}
