import type { PublicSnapshot } from '../domain/snapshot';

/**
 * Backend de publication, isolé derrière cette interface : l'application d'administration
 * fonctionne entièrement sans lui (hors ligne).
 */
export interface PublishProvider {
  id: string;
  label: string;
  /** configuration suffisante pour publier ? */
  isConfigured(): boolean;
  /** met en ligne l'instantané et renvoie le paramètre de consultation à mettre dans le lien public */
  publish(snapshot: PublicSnapshot): Promise<{ query: string }>;
}

/** Charge un instantané à partir des paramètres du lien public. */
export type SnapshotLoader = (params: URLSearchParams) => Promise<unknown> | null;
