# Project: [Name TBD]

This project is a pseudononymous social network.  

## Stack
- Backend: Go
- Frontend: SvelteKit
- API Layer: ConnectRPC
- DB: PostgreSQL + pgvector + Redis

## Architecture
SvelteKit is the BFF (Backend for Frontend) — it owns SSR, routing, and session management, and calls Go microservices via ConnectRPC. The browser only ever talks to SvelteKit; Go services have no knowledge of the frontend.

## Tools
You have access to the buf cli for generating protos, which should be done at the root level. You also have sqlc for generating go bindings for sql defined db access methods.

## Rules (always apply)

### Pace
- One function, type, or component at a time — then stop

### Before writing any code
- State what you're about to write and why this approach
- Name at least one alternative and why we're not using it