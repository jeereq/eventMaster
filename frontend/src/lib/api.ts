import { notifyAiTokensInsufficient } from '@/lib/aiTokenEvents';
import { isAuthExemptPath, notifySessionExpired } from '@/lib/sessionEvents';
import { getAuthToken } from '@/lib/authSession';
import { isPlanUpgradeSuggestion, notifyPlanUpgradeRequired } from '@/lib/planUpgrade';

const API_URL = process.env.NEXT_PUBLIC_API_URL || process.env.API_URL || 'http://localhost:5001/api';
/** Adresse de l'API (ex. pour le flux temps réel, lu hors de `request`). */
export const API_BASE_URL = API_URL;
// const API_URL = "https://eventmaster-backend-ysgk.onrender.com/api"
// API_URL=http://localhost:5001/api var environnement local
// API_URL=https://eventmaster.itmafrica.com var environnement production

interface FetchOptions extends RequestInit {
  body?: any;
}

async function request(path: string, options: FetchOptions = {}) {
  const token = getAuthToken();

  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const config: RequestInit = {
    ...options,
    headers,
  };

  if (options.body) {
    config.body = isFormData ? options.body : JSON.stringify(options.body);
  }

  try {
    const response = await fetch(`${API_URL}${path}`, config);

    if (response.status === 204) {
      return null;
    }

    const contentType = response.headers.get('content-type') || '';
    let data: any;

    if (contentType.includes('application/json')) {
      data = await response.json();
    } else {
      const text = await response.text();
      if (!response.ok) {
        if (response.status === 401 && token && !isAuthExemptPath(path)) {
          notifySessionExpired();
        }
        throw new Error(text || `Erreur serveur (${response.status})`);
      }
      return null;
    }

    if (!response.ok) {
      const err = new Error(data.error || 'Une erreur est survenue') as Error & {
        status?: number;
        data?: Record<string, unknown>;
      };
      err.status = response.status;
      err.data = data;
      if (data.details && typeof data.details === 'string') {
        err.message = `${data.error} (${data.details})`;
      }
      if (response.status === 401 && token && !isAuthExemptPath(path)) {
        notifySessionExpired();
      }
      if (response.status === 402) {
        notifyAiTokensInsufficient(err.message);
      }
      // Action bloquée par l'abonnement : le serveur nomme le forfait le moins cher qui la permet.
      // Sauf quand l'écran propose déjà une autre issue (ex. garder un modèle en brouillon) :
      // il affiche alors lui-même le forfait conseillé.
      if (response.status === 403 && isPlanUpgradeSuggestion(data.upgrade) && data.canSaveAsDraft !== true) {
        notifyPlanUpgradeRequired({ message: err.message, upgrade: data.upgrade });
      }
      throw err;
    }

    return data;
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    if (error instanceof TypeError) {
      throw new Error('Impossible de joindre le serveur. Vérifiez que le backend est démarré (port 5001).');
    }
    console.error(`API Fetch Error [${path}]:`, error);
    throw error;
  }
}

export const api = {
  get: (path: string, options?: FetchOptions) => request(path, { ...options, method: 'GET' }),
  post: (path: string, body?: any, options?: FetchOptions) => request(path, { ...options, method: 'POST', body }),
  patch: (path: string, body?: any, options?: FetchOptions) => request(path, { ...options, method: 'PATCH', body }),
  put: (path: string, body?: any, options?: FetchOptions) => request(path, { ...options, method: 'PUT', body }),
  delete: (path: string, options?: FetchOptions) => request(path, { ...options, method: 'DELETE' }),
  download: async (path: string, filename: string) => {
    const token = getAuthToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);

    const response = await fetch(`${API_URL}${path}`, { headers });
    if (!response.ok) {
      let message = 'Erreur lors du téléchargement';
      try {
        const data = await response.json();
        message = data.error || message;
      } catch {
        // binaire
      }
      if (response.status === 401 && token) {
        notifySessionExpired();
      }
      throw new Error(message);
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },
};
