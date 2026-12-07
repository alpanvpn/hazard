let inMemoryAdminToken: string | null = null;

export function setAdminToken(token: string | null): void {
  inMemoryAdminToken = token && token.trim().length > 0 ? token.trim() : null;
}

export function getAdminToken(): string | null {
  return inMemoryAdminToken;
}

export function clearAdminToken(): void {
  inMemoryAdminToken = null;
}

export function getAuthHeaders(): Record<string, string> {
  return inMemoryAdminToken ? { Authorization: `Bearer ${inMemoryAdminToken}` } : {};
}
