# ADR 0003 · Multi-cliente con RLS y publicación inmutable

**Estado:** aceptada · 2026-11-27

## Contexto

Cada cliente debe editar y publicar sus contenidos de forma independiente, y un error en la interfaz no debe exponer datos de otro cliente.

## Decisión

- Supabase Postgres con políticas RLS en todas las tablas; los permisos se calculan con `has_role(tenant, rol)` (`security definer`).
- Publicar construye en SQL un documento inmutable (`tour_versions`) que el visitante lee sin acceso a borradores, catálogos ni uso.
- Las pruebas de aislamiento ejecutan las migraciones reales en PGlite con los roles `anon` y `authenticated`.
- El Studio habla con una interfaz `StudioRepository`; la implementación local emula los mismos permisos para la demo sin cuentas.

## Consecuencias

El aislamiento no depende del código de la aplicación. Supabase Free pausa proyectos inactivos: un workflow programado lo mantiene activo y alerta si falla.
