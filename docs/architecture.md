# OpenSchola API Architecture

## Design goals

The API favors a compact, production-oriented HTTP service:

- Keep API contracts, infrastructure, and business behavior separate.
- Keep conventional extension packages discoverable without pre-implementing their behavior.
- Make development ergonomics explicit without making production permissive.
- Provide documented extension seams rather than speculative placeholders.

## Core layout

```text
app/
  main.py                 Application entry point
  api/
    app.py                Application factory and middleware
    errors.py             Shared error responses
    dependencies.py       Shared HTTP dependencies
    v1/                   Versioned router and endpoint modules
  core/                   Settings, logging, request context, infrastructure helpers
  schemas/                Pydantic request and response contracts
  services/               Business behavior independent of HTTP transport
tests/
  api/                    API contract and middleware tests
  services/               Service behavior tests
```

## Request flow

The application factory loads settings, configures middleware, and mounts the versioned router. An endpoint handles HTTP input and delegates reusable behavior to a service. The current health service returns a `HealthResponse`.

## Error responses

Every failed REST request returns `application/problem+json` as defined by [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), the successor of RFC 7807:

```json
{
  "type": "about:blank",
  "title": "Not Found",
  "status": 404,
  "detail": "Document 42 does not exist.",
  "request_id": "0f0c5a2e-6f0e-4a53-9a43-6d5c9d2f7c11"
}
```

- Raise `HTTPException(status_code, detail=...)` in an endpoint. Text goes into `detail`; a list or an object goes into `errors`.
- A request that fails validation returns 422 and lists `type`, `loc` and `msg` for each invalid field in `errors`. The `input` and `ctx` values that FastAPI returns by default are left out because they can hold credentials or personal data. A message or location can still name an object key or a union tag from the request.
- Any other exception returns 500 with a fixed message. The log holds the traceback under the same `request_id`. The exception does not reach the server, so a test client sees the 500 response instead of the exception.

## Health and readiness

`/health` is a liveness endpoint and must not depend on optional infrastructure. `/ready` reports whether enabled mandatory dependencies are usable. Projects add dependency checks only when they add the dependency itself.

## Extension packages

- `repositories/`, `models/`, and `db/` are placeholders for a persistence boundary.
- Keep these packages empty until the matching capability is needed.

## Testing model

Tests use one primary taxonomy marker: `unit`, `component`, `integration`, `acceptance`, or `live`. The default lane runs without infrastructure or credentials. Projects opt into the additional lanes when their requirements and fixtures exist.
