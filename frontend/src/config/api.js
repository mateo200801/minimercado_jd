const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');

export async function apiFetch(url, options) {
    const response = await fetch(url, options);
    const auth = new Headers(options?.headers).get('Authorization');
    if (auth && response.status === 401) {
        window.dispatchEvent(new CustomEvent('sesion-pos:revocada', { detail: auth }));
    }
    return response;
}

export default API_URL;
