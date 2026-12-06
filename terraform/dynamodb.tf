# Tabla de tareas: clave de partición `id` (UUID en texto) y pago por uso,
# así una tabla sin tráfico no cuesta nada.
resource "aws_dynamodb_table" "tasks" {
  name         = var.table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "id"

  attribute {
    name = "id"
    type = "S"
  }

  # Cifrado en reposo (con la clave administrada por AWS, sin costo extra).
  server_side_encryption {
    enabled = true
  }
}
