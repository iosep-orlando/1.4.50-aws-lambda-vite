# Tinta — Lista de tareas serverless (AWS Lambda + DynamoDB + Vite)

[![CI](https://github.com/iosep-orlando/1.4.50-aws-lambda-vite/actions/workflows/ci.yml/badge.svg)](https://github.com/iosep-orlando/1.4.50-aws-lambda-vite/actions/workflows/ci.yml)

Lista de tareas **100 % serverless**: no hay ningún servidor que mantener. El backend es una función **AWS Lambda** en Python que guarda las tareas en **DynamoDB** y se publica con **API Gateway v2**. Toda la infraestructura se define con **Terraform**. El frontend es **Vite + React + TypeScript**, desplegado en **Vercel**.

| | URL |
|---|---|
| **Frontend (Vercel)** | https://tinta-tareas.vercel.app |
| **API (API Gateway)** | https://twx1mye16b.execute-api.us-east-2.amazonaws.com |

El enunciado original está en [README-enunciado.md](README-enunciado.md).

## Qué hace

- Crear, listar, marcar como hecha, editar y borrar tareas.
- **Filtros** Todas / Pendientes / Hechas, con contadores *(extra)*.
- **Edición con doble clic** sobre el título: Enter guarda, Escape cancela *(extra)*.
- Estados de carga, vacío y error, con botón para reintentar. Si un cambio falla, la pantalla vuelve atrás y lo explica.

## Arquitectura

![Arquitectura: el navegador descarga la app de Vercel y llama a API Gateway, que invoca la Lambda; la Lambda usa DynamoDB con un rol IAM de permisos mínimos y escribe logs en CloudWatch](docs/arquitectura.png)

El mismo esquema en texto:

```
┌──────────────────┐   HTTPS / JSON    ┌──────────────────┐        ┌────────────────────┐
│  Vite + React    │ ────────────────► │  API Gateway v2  │ ─────► │  Lambda            │
│  (Vercel)        │       CORS        │  (HTTP API)      │        │  Python 3.12 arm64 │
└──────────────────┘                   │  5 rutas, límite │        │  handler.py        │
                                       │  10 pet./s       │        └─────────┬──────────┘
                                       └──────────────────┘                  │ boto3 (rol IAM
                                                                             │ de mínimo privilegio)
                                                                   ┌─────────▼──────────┐
                                                                   │  DynamoDB          │
                                                                   │  todo-tasks, PK id │
                                                                   └────────────────────┘
               Todo lo de AWS está definido con Terraform (terraform/), logs en CloudWatch
```

### API

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| GET | `/tasks` | — | `200` lista ordenada por creación |
| POST | `/tasks` | `{"title": "Comprar yerba"}` | `201` la tarea creada |
| GET | `/tasks/{id}` | — | `200` la tarea, `404` si no existe |
| PUT | `/tasks/{id}` | `{"title"?: "...", "completed"?: true}` | `200` la tarea actualizada |
| DELETE | `/tasks/{id}` | — | `204` sin cuerpo |

Modelo: `{ id (UUID), title, completed, createdAt, updatedAt }`, con las fechas en ISO 8601 UTC.

Los errores siempre llegan como JSON con un mensaje claro: `400` (título vacío, de más de 200 caracteres, JSON inválido o `completed` que no es booleano), `404` (la tarea no existe), `405` (método no permitido) y `500` (sin detalles internos, que quedan en CloudWatch).

```bash
API=https://xxxx.execute-api.us-east-2.amazonaws.com
curl -s -X POST $API/tasks -H 'content-type: application/json' -d '{"title":"Comprar yerba"}'
# {"id": "3f0c…", "title": "Comprar yerba", "completed": false, "createdAt": "2026-12-06T16:28:47.740Z", …}
curl -s -X PUT $API/tasks/3f0c… -H 'content-type: application/json' -d '{"completed":true}'
curl -s -X POST $API/tasks -H 'content-type: application/json' -d '{"title":""}'
# {"error": "El título no puede estar vacío."}   ← 400
```

## Stack

| Pieza | Tecnología |
|---|---|
| Backend | AWS Lambda, Python 3.12 en arm64 (`lambda/handler.py`, sin dependencias: `boto3` viene en el runtime) |
| Base de datos | DynamoDB `todo-tasks`, clave de partición `id` (String), `PAY_PER_REQUEST` |
| Endpoint | API Gateway v2 (HTTP API) con CORS y límite de peticiones |
| Infraestructura | Terraform ≥ 1.6, proveedor AWS 6 (`terraform/`) |
| Frontend | Vite 8 + React 19 + TypeScript + Tailwind CSS 4; Playfair Display y Lora servidas desde el propio sitio |
| Hosting del frontend | Vercel |
| Tests | pytest + moto (backend), Vitest + Testing Library (frontend), Playwright (de punta a punta) |
| Calidad | ruff (Python), oxlint (TypeScript), `terraform fmt` + `validate`, pipeline de GitLab CI |
| Versiones fijas | `requirements-dev.txt` (Python, `==`), `frontend/package-lock.json`, `terraform/.terraform.lock.hcl` (proveedores, se genera con `terraform init` y se versiona) |

## Estructura

```
lambda/handler.py          La API completa: enrutado, validación y DynamoDB
tests/                     Tests de la Lambda con DynamoDB simulada (moto)
scripts/local_api.py       La misma Lambda servida en localhost, sin AWS
terraform/
  versions.tf              Terraform, proveedores y etiquetas comunes
  variables.tf             Región, nombres, orígenes CORS, retención de logs
  dynamodb.tf              La tabla
  iam.tf                   Rol de la Lambda con permisos mínimos
  lambda.tf                Empaquetado, función y grupo de logs
  apigateway.tf            HTTP API, rutas, CORS, límites y permiso de invocación
  outputs.tf               api_url, table_name, function_name
frontend/
  src/api.ts               Cliente de la API (la URL sale de VITE_API_URL)
  src/useTasks.ts          Estado de la lista y operaciones
  src/components/          Formulario, filtros y tarea
  e2e/                     Pruebas de punta a punta con Playwright
.gitlab-ci.yml             CI: backend, frontend y Terraform
```

## Cómo ejecutar en local (sin AWS)

Requisitos: Python 3.12+ y Node.js 22+.

```bash
# Backend: la misma Lambda con DynamoDB simulada, en http://localhost:8000
pip install -r requirements-dev.txt
python scripts/local_api.py

# Frontend, en otra terminal: http://localhost:5173
cd frontend
cp .env.example .env.local      # VITE_API_URL=http://localhost:8000
npm install
npm run dev
```

Los datos de la API local viven en memoria y se pierden al cerrarla.

## Tests y cobertura

```bash
# Backend: lint, formato y tests con cobertura (mínimo exigido: 90 %)
ruff check . && ruff format --check .
pytest --cov

# Frontend: lint, tipos, tests con cobertura, build y pruebas de punta a punta
cd frontend
npm run lint && npm run typecheck && npm run test:coverage && npm run build
npm run e2e        # levanta la API local y Vite, y recorre la app en Chromium
```

| Parte | Tests | Cobertura de líneas |
|---|---|---|
| Lambda (`handler.py`) | 14 (pytest + moto) | **100 %** (ramas 100 %) |
| Frontend (`src/`) | 16 (Vitest) | **99 %** |
| De punta a punta | 2 (Playwright) | ciclo completo + validación de la API |

Qué cubren los tests de la Lambda: el CRUD completo, el orden por fecha, la paginación del `Scan`, cada validación, cuerpos en base64, 404 para ids inexistentes o mal formados (y que un `PUT` a un id inexistente **no** crea la tarea), métodos no permitidos, cabeceras CORS, y que un error inesperado devuelva 500 sin filtrar detalles.

El CI corre en cada push las tres partes: backend (ruff + pytest con cobertura), frontend (oxlint, tipos, Vitest y build) y Terraform (`fmt -check` y `validate`). Está definido dos veces con los mismos pasos: `.gitlab-ci.yml` para GitLab y `.github/workflows/ci.yml` para GitHub Actions. El GitLab del curso no tiene *runners* disponibles (sus pipelines quedan en estado *stuck*), así que el resultado verificable es el de GitHub Actions, en el espejo del repositorio: [historial de ejecuciones](https://github.com/iosep-orlando/1.4.50-aws-lambda-vite/actions/workflows/ci.yml) y el badge al principio de este README.

## Despliegue

### 1. Credenciales de AWS (sin claves permanentes)

Se usa `aws login` (AWS CLI 2.32 o posterior), que toma la sesión de la consola y genera **credenciales temporales**. No hace falta crear claves de acceso.

```bash
aws login                     # abre el navegador; elegir la sesión de la consola
aws sts get-caller-identity   # comprobar con qué cuenta se está trabajando
# Terraform lee las credenciales temporales de estas variables:
eval "$(aws configure export-credentials --format env)"
```

### 2. Backend con Terraform

```bash
cd terraform
terraform init
terraform validate
terraform plan        # muestra los 14 recursos que se van a crear
terraform apply       # crea DynamoDB + rol IAM + Lambda + API Gateway
terraform output api_url
```

### 3. Frontend en Vercel

1. En [vercel.com](https://vercel.com), importar el repositorio de GitHub y elegir **Root Directory: `frontend`** (Vercel detecta Vite).
2. En *Environment Variables*, agregar `VITE_API_URL` con el valor de `terraform output api_url`.
3. Desplegar. Vercel vuelve a publicar solo en cada push.

### 4. Permitir el dominio de Vercel en CORS

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
# en allowed_origins, agregar "https://<tu-app>.vercel.app"
terraform apply
```

### Limpieza

```bash
cd terraform && terraform destroy
```

Costo: todo es de pago por uso. Con el tráfico de una demo queda dentro de la capa gratuita, y el límite de 10 peticiones por segundo acota el peor caso.

## Decisiones de diseño (ADR)

### ADR-1: Una sola Lambda que enruta todas las operaciones

- **Contexto**: la API tiene cinco operaciones. Se puede hacer una Lambda por ruta o una que las atienda todas.
- **Decisión**: una sola función (`lambda_handler`) lee método y ruta del evento y llama a la operación correspondiente, como un mini-framework. Todas las respuestas salen de la misma función `response()`, siempre en JSON y con cabeceras CORS.
- **Consecuencias**: un solo paquete, un solo rol IAM y un único lugar donde se validan las entradas y se manejan los errores. Además, se calienta un solo contenedor en vez de cinco: menos arranques en frío para una app chica. El costo es que la función tiene permisos para las cinco operaciones; con una Lambda por ruta, cada una tendría solo el suyo.

### ADR-2: API Gateway v2 en lugar de una Function URL

- **Contexto**: la forma más simple de publicar una Lambda es una Function URL, pero según el enunciado una URL pública devolvía `403 Forbidden` por el "Block Public Access" que AWS agregó a Lambda en 2024.
- **Decisión**: publicar la Lambda con una HTTP API de API Gateway v2, con una ruta por operación, integración `AWS_PROXY` con payload 2.0 y un permiso de invocación limitado a esta API (`source_arn`).
- **Consecuencias**: además de resolver el 403, API Gateway aporta cosas que la Function URL no tiene: rutas explícitas (lo que no está declarado ni llega a la Lambda), CORS configurado en la infraestructura y límite de peticiones (ADR-7). Contrapartida: más recursos de Terraform y un costo por millón de peticiones.

### ADR-3: IAM de mínimo privilegio, con el grupo de logs creado por Terraform

- **Contexto**: la política administrada `AWSLambdaBasicExecutionRole` deja crear grupos de logs en cualquier lugar, y dar `dynamodb:*` es lo cómodo.
- **Decisión**: el rol solo puede hacer `PutItem`, `GetItem`, `UpdateItem`, `DeleteItem` y `Scan` sobre la ARN de esta tabla, y escribir en su propio grupo de logs. Terraform crea ese grupo con 14 días de retención, así que la Lambda ni siquiera necesita permiso para crearlo.
- **Consecuencias**: si alguien comprometiera la función, no podría leer otras tablas ni borrar la tabla entera. Los logs no se acumulan para siempre. Si en el futuro se usa `Query`, hay que agregar ese permiso explícitamente.

### ADR-4: Actualizar y borrar con expresiones condicionales

- **Contexto**: en DynamoDB, `UpdateItem` sobre un id que no existe **crea** un ítem nuevo, y `DeleteItem` sobre un id inexistente no da error.
- **Decisión**: `UpdateItem` y `DeleteItem` llevan `ConditionExpression="attribute_exists(id)"`, y el fallo de esa condición se traduce en un 404. `PutItem` lleva `attribute_not_exists(id)` para no pisar nunca una tarea existente.
- **Consecuencias**: la API distingue "actualizado" de "no existía" en una sola operación atómica, sin leer antes. Hay un test que comprueba que un `PUT` a un id inexistente devuelve 404 y no deja una tarea fantasma.

### ADR-5: `Scan` con paginación en lugar de un índice

- **Contexto**: listar tareas en DynamoDB con `Scan` lee la tabla entera. La alternativa es un índice secundario y `Query`.
- **Decisión**: usar `Scan` siguiendo `LastEvaluatedKey` (cada página trae como mucho 1 MB) y ordenar por `createdAt` en la Lambda.
- **Consecuencias**: con 1.000 tareas de ~200 bytes, un listado lee ~200 KB, unas 25 unidades de lectura en modo eventual: despreciable para una lista personal. Si la lista creciera a decenas de miles de tareas o hubiera varios usuarios, convendría una clave de partición por usuario y `Query`. La paginación está cubierta por un test que simula páginas de un elemento.

### ADR-6: Validación y errores en un solo lugar

- **Contexto**: la API es pública, así que cualquier cliente puede mandar cualquier cosa, no solo el frontend.
- **Decisión**: la Lambda valida todo. El título es un texto no vacío, con los espacios normalizados y de hasta 200 caracteres. `completed` tiene que ser booleano y el cuerpo, un objeto JSON. Un id que no es UUID da 404. Los errores previstos son `ApiError` con código y mensaje; cualquier otro fallo da un 500 genérico y el detalle queda en CloudWatch.
- **Consecuencias**: el frontend puede mostrar el mensaje de la API tal cual. El formulario repite el límite de 200 caracteres para dar el aviso antes, pero la regla real vive en el backend.

### ADR-7: CORS por orígenes y límite de peticiones

- **Contexto**: la API no tiene login. CORS no protege la API de un script, pero sí evita que otros sitios la usen desde el navegador de un visitante. Una API pública sin límite puede generar costo.
- **Decisión**: API Gateway responde el preflight y solo permite los orígenes de `allowed_origins`: el servidor de Vite local y el dominio de Vercel, que se agrega después de desplegar. La etapa tiene un límite de 10 peticiones por segundo, con ráfagas de 20.
- **Consecuencias**: el peor caso de abuso queda acotado, en el orden de 26 millones de peticiones al mes como máximo teórico. Contrapartida: el despliegue tiene un segundo `terraform apply` para agregar el dominio de Vercel.

### ADR-8: La misma Lambda en local, con DynamoDB simulada

- **Contexto**: desarrollar contra AWS hace lento cada cambio y obliga a tener credenciales. Simular la API en el frontend no prueba la Lambda real.
- **Decisión**: `scripts/local_api.py` convierte cada petición HTTP en un evento de API Gateway v2 y llama al mismo `lambda_handler`, con DynamoDB simulada por moto. Las pruebas de Playwright usan esa API.
- **Consecuencias**: el frontend y la Lambda se prueban juntos, de punta a punta, sin AWS y sin costo. Lo que no se prueba en local son los permisos IAM y la configuración de API Gateway, que se validan con `terraform validate` y al desplegar.

### ADR-9: Marcar y borrar al instante; crear y renombrar esperan a la API

- **Contexto**: cada llamada a la API tarda decenas o cientos de milisegundos, y más con la Lambda en frío.
- **Decisión**: marcar y borrar son optimistas: la pantalla cambia enseguida y, si la API falla, vuelve atrás (la tarea borrada vuelve a su lugar) y muestra el error. Crear y renombrar esperan la respuesta, porque el id y el título limpio los define la API, y si fallan conservan lo escrito.
- **Consecuencias**: las acciones frecuentes se sienten inmediatas y ningún error deja la pantalla mintiendo. Está cubierto por tests de "falla y vuelve atrás".

### ADR-10: Credenciales temporales con `aws login`, sin claves de acceso

- **Contexto**: Terraform necesita credenciales de AWS. Lo habitual era crear claves de acceso permanentes, que si se filtran (en un commit, por ejemplo) dan acceso hasta que alguien las revoque.
- **Decisión**: usar `aws login`, que reutiliza la sesión de la consola y entrega credenciales temporales, y pasárselas a Terraform con `aws configure export-credentials`. El `.gitignore` bloquea el estado de Terraform, los `.env` y cualquier `.pem`.
- **Consecuencias**: no hay ninguna clave permanente en la máquina ni en el repositorio. Cuando las credenciales vencen, alcanza con volver a hacer `aws login`.

## Uso de IA

Este proyecto se desarrolló con la ayuda de **Claude** (Anthropic).

- **Qué hizo la IA**: propuso la estructura, escribió la Lambda, los archivos de Terraform, el frontend, los tests, el pipeline y esta documentación. El alcance se decidió a partir de opciones que presentó y que se eligieron explícitamente: lista compartida tal como pide el enunciado, filtros y edición con doble clic como extras.
- **Cómo se revisó**: nada se dio por bueno al escribirlo. Cada parte se ejecutó y las pruebas encontraron errores que la lectura no mostraba:
  - **El editor no tomaba el foco.** Al hacer doble clic aparecía el campo de edición, pero había que volver a hacer clic para escribir: el código llamaba a `select()` sin `focus()`. Lo detectó un test de Vitest y se corrigió.
  - **El linter marcó una carga con `setState` dentro de un efecto** (`react/set-state-in-effect`), que provoca renders de más. La carga inicial se reescribió para actualizar el estado solo cuando responde la API, y además descarta la respuesta si el componente ya no está.
  - **Una prueba de Playwright esperaba "Quedan 1 de 2."**, pero la app escribe "Queda 1 de 2.". El texto correcto era el de la app; se corrigió la prueba.
  - **Los tests fallaban en la máquina del autor después de `aws login`.** Al cargar la sesión real quedaba la variable `AWS_CREDENTIAL_EXPIRATION` con una fecha vencida, y boto3 rechazaba hasta las credenciales falsas de los tests (`Credentials were refreshed, but the refreshed credentials are still expired`). En el entorno de desarrollo no aparecía porque no había sesión. Ahora los tests y la API local borran las variables de una sesión real e ignoran `~/.aws`: no dependen de la máquina en la que corren.
  - El primer intento de Playwright falló porque la versión de la librería no coincidía con el navegador instalado. Se fijó la versión.
- **Límites**: en el entorno donde se desarrolló no había acceso al registro de Terraform, así que `terraform validate` no se pudo correr ahí. Los archivos se revisaron, se comprobó que son HCL válido con un parser, y la validación real se hace en el pipeline de CI y antes de desplegar.
- **Responsabilidad**: las credenciales de AWS y de Vercel nunca se compartieron con la IA; se manejan solo en la máquina del autor.

## Posibles mejoras

- Una lista por usuario (con Cognito o un identificador por navegador) y clave de partición por usuario con `Query`.
- Estado de Terraform remoto en S3 con bloqueo, para trabajar en equipo.
- Despliegue de la infraestructura desde el pipeline de CI, con OIDC en lugar de credenciales.
- Alarmas de CloudWatch para errores 5xx y un presupuesto de AWS con aviso por email.
