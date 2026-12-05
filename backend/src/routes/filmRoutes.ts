import { Router } from 'express';
import { requireAuth, requireActiveLicense } from '../middleware/auth';
import {
  cancelFilmSession,
  createFilm,
  createFilmSessions,
  deleteFilm,
  deleteFilmSession,
  getFilmSales,
  getRoomSeatRows,
  getSessionPricing,
  listFilms,
  listSessionOrders,
  lookupFilmDetails,
  lookupFilms,
  readMapsLink,
  refundSessionOrder,
  retrySessionRefund,
  setFilmPublished,
  updateCinemaPlace,
  updateFilmSession,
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
// Préremplissage de la fiche depuis le web (TMDB ou Wikidata).
router.get('/lookup', lookupFilms);
router.get('/lookup/:source/:id', lookupFilmDetails);
router.put('/:id', updateFilm);
router.delete('/:id', deleteFilm);
router.put('/:id/publication', setFilmPublished);
router.get('/:id/sales', getFilmSales);
router.post('/:id/sessions', createFilmSessions);
router.delete('/:id/sessions/:sessionId', deleteFilmSession);
router.put('/:id/sessions/:sessionId', updateFilmSession);
router.get('/:id/sessions/:sessionId/pricing', getSessionPricing);
router.post('/:id/sessions/:sessionId/cancel', cancelFilmSession);
router.get('/:id/sessions/:sessionId/orders', listSessionOrders);
router.post('/:id/sessions/:sessionId/orders/:orderId/refund', refundSessionOrder);
router.post('/:id/sessions/:sessionId/refunds/:refundId/retry', retrySessionRefund);

export default router;
