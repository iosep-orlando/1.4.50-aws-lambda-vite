output "api_url" {
  description = "URL pública de la API: va en VITE_API_URL del frontend."
  value       = trimsuffix(aws_apigatewayv2_stage.default.invoke_url, "/")
}

output "table_name" {
  description = "Tabla DynamoDB de las tareas."
  value       = aws_dynamodb_table.tasks.name
}

output "function_name" {
  description = "Nombre de la Lambda (para ver sus logs en CloudWatch)."
  value       = aws_lambda_function.api.function_name
}
