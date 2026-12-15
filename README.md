# Mis Trenes · Trenes AMBA

App web (PWA, sin dependencias ni build) para reemplazar el uso diario de la app de Trenes Argentinos:

- **Tramos favoritos**: origen → destino con los próximos 3 trenes y cuenta regresiva.
- **Estaciones favoritas**: próximas salidas por sentido.
- **Buscar tramo**: todos los trenes directos del día (hábil, sábado o domingo/feriado).
- **Alertas**:
  - Recurrentes: "avisame N minutos antes del primer tren de A a B desde las HH:MM, de lunes a viernes".
  - Únicas: la 🔔 de cada tren avisa 10 minutos antes de ese tren.
  - Exportación a calendario (`.ics` con recordatorio), para recibir el aviso aunque la app esté cerrada.
- Funciona sin conexión (service worker) y se puede instalar en el teléfono ("Agregar a pantalla de inicio").
- Todo se guarda en el dispositivo (`localStorage`), sin cuentas ni servidor.

## Datos

`data/lineas.json` tiene estaciones, ramales y horarios programados de las líneas metropolitanas que
opera Trenes Argentinos: **Mitre, Sarmiento, Roca, San Martín, Belgrano Sur y Tren de la Costa**.
Se generan desde la API interna de Trenes Argentinos (la misma que usa su app oficial), consultando
un día hábil, un sábado y un domingo:

```bash
python3 scripts/build_lineas.py                       # próximo miércoles, sábado y domingo
python3 scripts/build_lineas.py 2027-01-13 2027-01-16 2027-01-17
```

Conviene regenerarlos cuando cambia algún cronograma (obras, nuevos horarios). No incluye Belgrano Norte
ni Urquiza, que no opera Trenes Argentinos y no están en esa API.

## Datos en vivo

Los bloques "🟢 En vivo" (demoras, cancelaciones, andén, hora estimada) consultan la API interna de
Trenes Argentinos (`api-servicios.sofse.gob.ar`) a través de un puente propio en Vercel
(`proxy/api/trenes.js`, publicado en `https://trenes-proxy.vercel.app/api/trenes`).
La autenticación replica la del proyecto no oficial [ariedro/api-trenes](https://github.com/ariedro/api-trenes).

- No es una API pública ni documentada: puede dejar de funcionar sin aviso. En ese caso la app muestra
  automáticamente el horario programado.
- El puente sólo acepta lecturas de arribos y estaciones, desde `pablo8937.github.io`, y guarda en caché
  las respuestas 20 segundos.

Para volver a publicar el puente, desplegar la carpeta `proxy/` como proyecto de Vercel (sin framework).

## Probar en local

```bash
python3 -m http.server 8000
```

y abrir http://localhost:8000. Para instalarla en el teléfono y usar notificaciones hace falta HTTPS
(GitHub Pages, Netlify, Vercel, etc.).

## Limitaciones de las alertas

Los navegadores sólo permiten disparar notificaciones programadas mientras la app está abierta o en
segundo plano. Para avisos garantizados con la app cerrada, usar "📅 Agregar al calendario" en cada alerta.
