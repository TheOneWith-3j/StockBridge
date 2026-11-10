export type RegistryRole = "primary" | "backup";

export interface Service {
  serviceId: string;
  name: string;
  description: string;
  url: string;
  version: string;
  tags?: string[];
  lastHeartbeat: string;
}

export interface RegistryResponse {
  services: Service[];
  registryRole: RegistryRole;
}

export interface RegistryError {
  error: {
    code: string;
    message: string;
    hint?: string;
  };
}
