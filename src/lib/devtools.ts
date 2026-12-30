// react-lang auto-mounts the OpenUI Inspect widget in development unless this
// flag is set before it loads. The app mounts the widget itself (see
// src/lib/inspector.tsx) so Settings can hide it and its theme can follow the
// page theme. Import this before any OpenUI package.

(globalThis as Record<symbol, unknown>)[Symbol.for("openui.devtools.autoMount")] = true;

export {};
