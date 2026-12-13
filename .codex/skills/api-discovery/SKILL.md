---
name: api-discovery
description: Discover authorized APIs through browser interaction, runtime network capture, and static JavaScript analysis; deduplicate endpoints, extract schemas, generate OpenAPI, validate read-only calls, and redact credentials and PII.
---

# API Discovery

Use only systems the user is authorized to assess. Keep the workflow lightweight and use one browser at a time.

## Workflow
1. Establish scope, authorization, and an allowlist of origins and paths. Avoid state-changing requests.
2. Use Playwright or Chrome DevTools MCP for interactive browser discovery. Capture request URL, method, headers (redacted), initiator, status, response headers, content type, and a bounded/redacted body sample.
3. Trigger ordinary UI interactions and capture Fetch, XHR, WebSocket handshakes and frames. Do not replay writes.
4. Use JSluice on in-scope JavaScript bundles to extract URL and endpoint candidates. Record source file and evidence.
5. Normalize URLs (remove fragments, normalize host/default ports, redact query values); deduplicate by method + normalized URL + content type while preserving all evidence.
6. Infer request/response schemas from observed JSON with required/optional fields and sample limitations. Never infer secrets as schema fields.
7. Generate OpenAPI 3.1 with paths, methods, parameters, request bodies, response codes/schemas, and provenance descriptions. Mark inferred fields as inferred.
8. Validate only allowlisted, read-only methods against approved fixture or target. Do not send credentials or mutate state.

## Redaction
Redact authorization, cookie, set-cookie, API key/token/password/secret fields, and query values whose names suggest credentials. Mask emails, phone numbers, and personal identifiers in samples. Retain header/field names and a redaction marker. Bound response samples and never store browser profile data.

## Output
Produce a deduplicated endpoint inventory, schema notes, OpenAPI document, validation evidence, and unresolved limitations. Separate observed evidence from static candidates and inferred details.
