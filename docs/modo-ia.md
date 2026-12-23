# Modo IA

Chat embebido en la web (`/#/ai`, enlace **Modo IA** en la cabecera) inspirado en el modo IA de Alibaba. El usuario conversa en lenguaje natural y el asistente consulta los datos del sitio: busca profesionales, muestra tarjetas, compara proveedores, explica servicios y revisa las solicitudes y propuestas de la cuenta. Cada respuesta conserva el contexto de la conversación, así que "compara estos" se refiere a los resultados anteriores.

En esta fase las respuestas se generan con **Codex CLI local** (suscripción de ChatGPT). La arquitectura deja el proveedor detrás de una interfaz para pasar a una API sin tocar la UI, las rutas ni las herramientas.

## Uso

1. Instala Codex CLI y ejecuta `codex login` en la máquina donde corre la API (`npm run dev`).
2. Abre `http://127.0.0.1:5175/#/ai`.
3. Elige **modelo** y **esfuerzo** en el compositor. La lista sale de la caché de modelos de Codex (`~/.codex/models_cache.json`) y cada modelo solo ofrece los niveles que admite. La elección se recuerda en el navegador.

Funciones de la interfaz:

- Historial de conversaciones (por cuenta; los visitantes, por navegador) con nuevo chat y eliminación.
- Progreso en vivo: herramientas consultadas y tiempo de trabajo; tras responder, "Trabajó durante…" despliega la traza, el modelo y el esfuerzo.
- Tarjetas con **Seleccionar**, **Ver perfil** y **Presupuesto**. Al seleccionar dos o más aparece **Comparar**.
- Tabla comparativa generada con los datos reales del sitio (valoración, experiencia, credenciales, cobertura y propuestas visibles) más la recomendación y las notas del modelo.
- Sugerencias de seguimiento. `/#/ai?q=texto` inicia una conversación con esa consulta.

## Arquitectura

```
UI (src/modules/ai-mode)  ──POST /api/ai/chat (NDJSON en streaming)──▶  server/ai/routes.ts
                                                                           │
                                                          AiAssistant (server/ai/assistant.ts)
                                         historial en PGlite · validación · traza de herramientas
                                                                           │
                                                      AiProvider (server/ai/types.ts)
                                   ┌───────────────────────────┴──────────────────────────┐
                        CodexProvider (actual)                              OpenAiApiProvider (preparado)
               codex exec + MCP bridge ──▶ /api/ai/bridge/*            bucle de function calling propio
                                   └──────────────▶ herramientas comunes (server/ai/tools.ts) ◀──┘
```

- **Herramientas** (`server/ai/tools.ts`): `search_professionals`, `get_professionals`, `browse_catalog`, `service_guide` y `my_activity`. Se definen una vez con JSON Schema y sirven para MCP y para function calling. Trabajan sobre `visibleState()`, de modo que el modelo solo ve lo que puede ver la cuenta: un visitante no recibe solicitudes ni propuestas; un consumidor ve las suyas.
- **Prompt** (`server/ai/prompt.ts`): instrucciones de sistema, historial (incluye los ids mostrados en cada turno para resolver "estos") y el JSON Schema de la respuesta: `text` (Markdown), `professionalIds`, `comparison` y `suggestions`.
- **Validación**: la respuesta se valida con zod y se descartan ids inexistentes o no visibles. Si el modelo no devuelve JSON, se muestra como texto.
- **Historial propio**: el sitio guarda la conversación y la envía en cada turno. No depende de las sesiones del proveedor, por lo que se puede cambiar de modelo o de proveedor a mitad de la conversación.

### Proveedor Codex

Cada turno ejecuta `codex exec` con:

- `--ignore-user-config --ephemeral`: no carga plugins ni configuración personal y no llena el historial de Codex.
- `model_instructions_file`: sustituye las instrucciones de programación de Codex por las del asistente.
- `--sandbox read-only`, directorio vacío `.local/ai/workspace`, `web_search="disabled"` y funciones de shell, navegador, imágenes, plugins y subagentes desactivadas.
- Un servidor MCP efímero (`scripts/ai-mcp-bridge.mjs`) que no contiene datos: reenvía `tools/list` y `tools/call` a `/api/ai/bridge/*` con un token de un solo turno. La API resuelve la llamada con el estado y la cuenta de ese turno.
- `--output-schema` con el esquema de respuesta y `--json` para emitir el progreso.

Un turno típico tarda 10–25 s con esfuerzo bajo.

### Pasar a una API

1. Define `AI_PROVIDER=openai`, `OPENAI_API_KEY` y opcionalmente `OPENAI_MODELS` (lista separada por comas) y `OPENAI_BASE_URL`.
2. `server/ai/providers/openai-api.ts` usa la Responses API con las mismas herramientas, instrucciones y esquema; ejecuta las llamadas a herramientas en el servidor (máximo 8 rondas). **Todavía no se ha probado contra la API real.**
3. Para otro proveedor (Anthropic, Azure, etc.), implementa `AiProvider` (`unavailableReason`, `listModels`, `runTurn`) y regístralo en `createAiAssistant()` de `server/ai/routes.ts`.

## Configuración

| Variable | Por defecto | Uso |
|---|---|---|
| `AI_PROVIDER` | `codex` | `codex` u `openai` |
| `AI_MODEL` / `AI_EFFORT` | primer modelo / su nivel por defecto | Selección inicial en la UI |
| `AI_ALLOW_GUESTS` | `true` | `false` exige iniciar sesión |
| `AI_MAX_CONCURRENT` | `2` | Turnos simultáneos en el servidor (uno por cuenta) |
| `AI_TIMEOUT_MS` | `240000` | Límite por turno |
| `AI_DIR` | `.local/ai` | Instrucciones, esquema y workspace de Codex |
| `CODEX_BIN` | `codex` | Ruta del ejecutable |
| `CODEX_MODELS` | todos los listados | Restringe los modelos ofrecidos |
| `CODEX_DISABLE_FEATURES` | lista segura | Funciones de Codex desactivadas (separadas por comas) |
| `AI_BRIDGE_URL` | `http://127.0.0.1:<puerto API>` | Dirección con la que el bridge MCP llama a la API |

Límite adicional: 40 mensajes cada 15 minutos por cuenta/navegador e IP.

## Datos

La migración `006_ai_assistant.sql` crea `ai_conversation` (propietario `user:<id>` o `guest:<id de navegador>`) y `ai_message` (mensaje completo en JSONB, con modelo, esfuerzo, duración y traza de herramientas). Son tablas propias y no forman parte del estado que se reemplaza al guardar el directorio.

## Límites conocidos

- Codex CLI usa la suscripción personal de quien inició sesión: sirve para pruebas locales, no para producción ni para usuarios públicos. En AWS el modo IA aparece como no disponible hasta configurar un proveedor de API.
- Las respuestas no se transmiten token a token; se muestra el progreso de herramientas y la respuesta completa al final.
- Las conversaciones de visitante no se trasladan a la cuenta al iniciar sesión.
- Los datos (valoraciones, credenciales) son de muestra; el asistente lo indica.

## Pruebas

`tests/ai-mode.spec.ts` cubre la visibilidad de las herramientas, la validación de respuestas, un turno completo con un proveedor simulado (historial incluido) y el protocolo del bridge MCP. No requiere Codex.

Playwright usa su propia base (`.artifacts/e2e-state.pgdata`) aunque `.env` defina `DATABASE_DIR`, así que puede ejecutarse con `npm run dev` en marcha:

```sh
npx playwright test tests/ai-mode.spec.ts
```
