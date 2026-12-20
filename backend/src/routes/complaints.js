import { Router } from 'express';
import * as c from '../controllers/complaint.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { images } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { complaintSchemas as s } from '../validators/complaint.js';

export const complaintRoutes = Router();
complaintRoutes.use(requireAuth);
complaintRoutes.get('/lookups', c.lookups);
complaintRoutes.post('/duplicates', validate(s.duplicates), c.duplicates);
complaintRoutes.get('/', validate(s.list), c.list);
complaintRoutes.post('/', images, validate(s.create), c.create);
complaintRoutes.get('/:id', validate(s.get), c.get);
complaintRoutes.patch('/:id', validate(s.update), c.update);
complaintRoutes.put('/:id/support', validate(s.get), c.support);
complaintRoutes.delete('/:id/support', validate(s.get), c.unsupport);
complaintRoutes.put('/:id/follow', validate(s.get), c.follow);
complaintRoutes.delete('/:id/follow', validate(s.get), c.unfollow);
