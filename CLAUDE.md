# Biblioteca Inteligente — app PWA

Componente `app-pwa` del departamento `biblioteca-inteligente` de
QuantumHive. Las reglas están en `AGENTS.md`; leelas antes de tocar nada.

## Antes de abrir archivos

1. `graphify query "lo que buscás"` (el grafo vive en `graphify-out/`).
2. `MEMORIA.md`, si existe: es la memoria del departamento proyectada desde
   QuantumCore, de sólo lectura. No se edita a mano.
3. `.quantumhive/componente.json`: qué comparte la app con QuantumCore y
   qué no sale nunca.
4. `docs/FEDERACION-QUANTUMHIVE.md`: estado real de la conexión.

## Reglas cortas

- Ramas `quantumcore/*`; `main` no se toca.
- La IA va por FreeLLMAPI (decisión de Sergio, 23/12/2026), no por Azure.
- Nada de reels, enlaces, conversaciones ni usuarios hacia QuantumCore:
  sólo hitos con su commit y métricas agregadas.
- Después de cambiar código: `npm run verificar:cambios`.
