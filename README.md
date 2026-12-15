# Mis Trenes · Línea Mitre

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

`data/mitre.json` se genera desde los **cronogramas oficiales en PDF** que publica Trenes Argentinos en
[argentina.gob.ar › Línea Mitre](https://www.argentina.gob.ar/transporte/trenes-argentinos/horarios-tarifas-y-recorridos/areametropolitana/lineamitre):

| Ramal | Vigente desde |
|---|---|
| Retiro – Tigre | 12/03/2026 |
| Retiro – Bartolomé Mitre / J. L. Suárez | 26/10/2026 (diagrama especial por obras) |
| Villa Ballester – Zárate | 14/09/2026 |
| Victoria – Capilla del Señor | 22/12/2025 (diagrama especial por obras) |

El Tren de la Costa no se incluye porque su página oficial no publica cronograma.
Son horarios programados: no hay datos en tiempo real.

Cuando salga un cronograma nuevo, actualizar el nombre del PDF en `PDFS` dentro del script y correr
(requiere `pdftotext`, del paquete poppler-utils):

```bash
python3 scripts/build_mitre.py
```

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
