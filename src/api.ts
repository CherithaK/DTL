const invite = new URLSearchParams(location.hash.slice(1)).get('demo');
if (invite && /^[a-f0-9]{24}$/.test(invite)) {
  localStorage.setItem('hearth_invite', invite);
  history.replaceState(null,'',location.pathname+location.search);
}

const TOKEN_KEY = 'hearth_auth_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiResponse(path: string, options: RequestInit = {}): Promise<Response> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const access = localStorage.getItem('hearth_invite');
  if (access && path.startsWith('/api/')) headers.set('X-Hearth-Invite',access);
  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return res;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res=await apiResponse(path,options);
  return res.json().catch(()=>({}));
}
