/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL de la API (salida `api_url` de Terraform). */
  readonly VITE_API_URL?: string
}
