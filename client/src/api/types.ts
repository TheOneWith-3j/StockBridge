export type RegistryRole = "primary" | "backup";

export interface ServiceEndpoint {
  path: string;
  method: string;
  description?: string;
}

export interface Service {
  serviceId: string;
  name: string;
  description: string;
  url: string;
  version: string;
  status?: "healthy" | "unhealthy";
  endpoints?: ServiceEndpoint[];
  tags?: string[];
  lastHeartbeat: string | number;
}

export interface RegistryResponse {
  services: Service[];
  registryRole: RegistryRole;
  registryUrl: string;
}

export type RegistryEventType =
  | "service.registered"
  | "service.deregistered"
  | "service.unhealthy"
  | "service.healthy"
  | "service.evicted";

export interface RegistryEvent {
  id: number;
  type: RegistryEventType;
  serviceId: string;
  service: Service | null;
  at: string;
  role?: string;
}
