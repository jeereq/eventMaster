import { Router } from 'express';
import { requireAuth, requireActiveLicense } from '../middleware/auth';
import {
  createFilm,
  createFilmSessions,
  deleteFilm,
  deleteFilmSession,
  getFilmSales,
  listFilms,
  setFilmPublished,
  updateFilm,
} from '../controllers/filmController';

/** Cinéma : films et séances de l'organisation. */
const router = Router();

router.use(requireAuth);
router.use(requireActiveLicense);

router.get('/', listFilms);
router.post('/', createFilm);
router.put('/:id', updateFilm);
router.delete('/:id', deleteFilm);
router.put('/:id/publication', setFilmPublished);
router.get('/:id/sales', getFilmSales);
router.post('/:id/sessions', createFilmSessions);
router.delete('/:id/sessions/:sessionId', deleteFilmSession);

export default router;
