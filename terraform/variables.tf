variable "region" {
  description = "Región de AWS donde se crea todo."
  type        = string
  default     = "us-east-2"
}

variable "project" {
  description = "Prefijo de los nombres de los recursos."
  type        = string
  default     = "todo-serverless"
}

variable "table_name" {
  description = "Nombre de la tabla DynamoDB."
  type        = string
  default     = "todo-tasks"
}

variable "allowed_origins" {
  description = "Orígenes que el navegador puede usar para llamar a la API (CORS): el dev server de Vite y el dominio de Vercel."
  type        = list(string)
  default     = ["http://localhost:5173"]
}

variable "log_retention_days" {
  description = "Días que se guardan los logs de la Lambda en CloudWatch."
  type        = number
  default     = 14
}
