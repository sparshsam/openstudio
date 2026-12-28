# Future Clients — Scaffolding Only

Prepared, not implemented (design §7).

Mobile and other future clients are pure API/WebSocket clients of the same `/v1` contracts (monitoring, approvals, messaging). A mobile device does not run the local daemon; remote access would require a separate, explicitly designed secure tunnel — out of scope for v1.0 and never exposed by the daemon itself (it binds loopback only).
