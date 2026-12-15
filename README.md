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

`data/mitre.json` se genera desde el GTFS oficial de Trenes Argentinos publicado en
[data.buenosaires.gob.ar/dataset/trenes-gtfs](https://data.buenosaires.gob.ar/dataset/trenes-gtfs)
(ramales Retiro–Tigre, Retiro–Bartolomé Mitre, Retiro–J. L. Suárez, Villa Ballester–Zárate,
Victoria–Capilla del Señor y Tren de la Costa).

> ⚠️ Ese GTFS declara vigencia 01/02/2020–30/04/2020: son **horarios programados** y pueden diferir del
> cronograma actual. No hay datos en tiempo real (Trenes Argentinos no publica una API abierta de arribos).

Para regenerar los datos cuando haya un GTFS más nuevo:

```bash
python3 scripts/build_mitre.py            # descarga el GTFS oficial
python3 scripts/build_mitre.py otro.zip   # o usa un archivo local
```

## Probar en local

```bash
python3 -m http.server 8000
```

y abrir http://localhost:8000. Para instalarla en el teléfono y usar notificaciones hace falta HTTPS
(GitHub Pages, Netlify, Vercel, etc.).

## Limitaciones de las alertas

Los navegadores sólo permiten disparar notificaciones programadas mientras la app está abierta o en
segundo plano. Para avisos garantizados con la app cerrada, usar "📅 Agregar al calendario" en cada alerta.
