import { ApiError } from '../utils/ApiError.js';

/** Validates body/query/params and exposes the parsed values on req.valid. */
export const validate = (schema) => (req, _res, next) => {
  req.valid = {};
  for (const part of ['params', 'query', 'body']) {
    if (!schema[part]) continue;
    const result = schema[part].safeParse(req[part] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      return next(new ApiError(400, 'VALIDATION_ERROR', details[0].message, details));
    }
    req.valid[part] = result.data;
  }
  next();
};
