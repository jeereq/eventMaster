import { Router } from 'express';
import { requireAuth, requireActiveLicense } from '../middleware/auth';
import {
  createFilm,
  createFilmSessions,
  deleteFilm,
  deleteFilmSession,
  getFilmSales,
  getRoomSeatRows,
  listFilms,
  readMapsLink,
  setFilmPublished,
  updateCinemaPlace,
  updateFilm,
} from '../controllers/filmController';

/** Cinéma : films et séances de l'organisation. */
const router = Router();

router.use(requireAuth);
router.use(requireActiveLicense);

router.get('/', listFilms);
router.post('/', createFilm);
// Avant '/:id' : « place » et « maps-link » ne sont pas des identifiants de film.
router.put('/place', updateCinemaPlace);
router.post('/maps-link', readMapsLink);
router.get('/rooms/:roomId/rows', getRoomSeatRows);
router.put('/:id', updateFilm);
router.delete('/:id', deleteFilm);
router.put('/:id/publication', setFilmPublished);
router.get('/:id/sales', getFilmSales);
router.post('/:id/sessions', createFilmSessions);
router.delete('/:id/sessions/:sessionId', deleteFilmSession);

export default router;
