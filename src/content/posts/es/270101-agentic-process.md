---
title: "El proceso de desarrollo agéntico: de prompts improvisados a ingeniería repetible"
pubDatetime: 2027-01-01T17:00:00-03:00
draft: true
tags:
  - AI
  - Arquitectura
  - Sistemas
description: "Cómo el marco agentic estructura la programación con IA mediante compromiso progresivo, validación contra código vivo, revisión por roles y un slidecast vectorial integrado."
---

Los agentes de IA escriben código rápido, pero las sesiones sin estructura fallan de formas predecibles: editar archivos antes de acordar el alcance, perder decisiones tras reinicios de contexto, quedar atrapados en bucles de parches o hacer autorrevisiones superficiales.

Para convertir el desarrollo asistido por IA en un flujo de ingeniería repetible construí el marco `agentic/`. Debajo tienes un recorrido interactivo en SVG puro (puedes cambiar entre español, inglés y ruso, y se adapta al tema claro u oscuro del blog).

### Variante A: Typst SVG (texto en trazados vectoriales, ~3.4 MB / ~953 KB gzip)

![El proceso de desarrollo agéntico — Typst SVG (trazados)](slidecast:agentic-process)

### Variante B: HTML + SVG en línea (fuentes web nativas + CSS `cqw`, ~172 KB / ~25 KB gzip)

![El proceso de desarrollo agéntico — HTML + SVG en línea (fuentes web)](slidecast:agentic-process-html)

## Tres pilares fundamentales

El marco se apoya en tres principios concretos:

1. **Compromiso progresivo.** Explorar barato en un `Sketch`, concretar un corte en un `Proposal`, auditar cada afirmación frente al código vivo en `Validation` (con huella SHA256) y solo después programar.
2. **Estado en disco.** Los planes locales en `project/PLAN_*.md` quedan fuera de Git pero conservan especificaciones, decisiones y restricciones para que cualquier nueva sesión retome exactamente la última tarea pendiente.
3. **Barreras estrictas.** Cobertura Testing Triad (Happy Path, Edge Cases, Negative Cases), puertas escalonadas (`Fast` → `Dependency` → `Final`), circuit breaker tras 2 intentos fallidos y revisión multipaso por roles especialistas.

## Rigor proporcional sin burocracia innecesaria

Un arreglo menor no paga el coste de un ciclo arquitectónico completo. Las erratas y correcciones locales de hasta 10 líneas usan el **Trivial Path** (confirmación, test de regresión, Fast gate y un commit), mientras que un **Risk Override** eleva automáticamente cualquier cambio en seguridad, APIs públicas, esquemas, concurrencia o infraestructura a un plan **Standard**.

## Configuración en un solo comando

Conectar cualquier repositorio requiere un comando idempotente:

```bash
just -f agentic/Justfile bootstrap --init-notes
```

Crea el enlace simbólico `AGENTS.md`, registra los skills del cliente y prepara `docs/NOTES.md` para los comandos y reglas propias del repositorio sin tocar los flujos genéricos de `agentic/`.
