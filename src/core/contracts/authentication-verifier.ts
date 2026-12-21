import type { AuthenticatedPrincipal } from './authenticated-principal.js';

export interface AuthenticationRequest {
  apiKey?: string;
  authorization?: string;
}

export interface AuthenticationVerifier {
  verify(request: AuthenticationRequest): Promise<AuthenticatedPrincipal>;
}
