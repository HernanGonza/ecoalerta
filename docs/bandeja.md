# Bandeja de correo (módulo «bandeja-correo»)

Pantalla `/panel/bandeja-correo`: la casilla **alertatemprana@ecologia.misiones.gob.ar** (una sola, la de `MAIL_FROM`) dentro del sistema.
La ven todos los usuarios que tengan el módulo asignado (Configuración → Usuarios). Permite leer, buscar, filtrar «sin leer», bajar
adjuntos, marcar leído/no leído, responder (o responder a todos) y redactar mensajes nuevos con adjuntos (hasta 5 archivos, 20 MB).

Usa el mismo acceso de la aplicación (Microsoft Graph, `MS_TENANT_ID` / `MS_CLIENT_ID` / `MS_CLIENT_SECRET` / `MAIL_FROM`) que el envío de
pronósticos (`docs/correo.md`), aunque el envío de pronósticos salga por Gmail.

## Permisos que hay que pedirle al administrador de Microsoft 365

Hoy la aplicación sólo tiene **`Mail.Send`**. Para la bandeja hace falta, además:

1. **`Mail.ReadWrite`** (permiso de *aplicación*, no delegado) con **consentimiento del administrador**. Cubre leer, marcar leído, crear
   borradores (adjuntos grandes) y borrarlos.
2. **Limitarlo a esa casilla.** Un permiso de aplicación vale, por defecto, para *todas* las casillas de la organización. Pedir que se
   restrinja a alertatemprana@ (política de acceso de aplicaciones de Exchange Online, o «RBAC for Applications») y que se verifique con
   `Test-ApplicationAccessPolicy`.

Se comprueba con `docker compose exec backend node scripts/verificar-correo-microsoft.js [--escritura]`. Hasta que esté concedido, la
pantalla muestra «La aplicación todavía no tiene permiso para leer esta casilla…».

## Cosas a saber

- Los mensajes HTML se muestran en un iframe aislado (sin scripts; las imágenes de internet quedan ocultas hasta apretar «Mostrar imágenes»).
- Al abrir un mensaje se marca como leído (en la casilla real, así que también lo ven en Outlook).
- Todos los usuarios con el módulo ven y responden desde la misma casilla; los mensajes salen firmados por la casilla, no por la persona.
  En el log del servidor queda quién respondió o envió (`[bandeja] usuario N: …`).
- La bandeja se actualiza sola cada minuto mientras la pestaña está visible.

## Probarla sin Microsoft (desarrollo)

`npm run dev` en `mapa-backend` define `BANDEJA_SIMULADA=1`: la pantalla funciona con una casilla de muestra en memoria (nunca en producción).
