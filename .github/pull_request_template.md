<!--
Gracias por sumar a Tiny Lima. Si tu PR agrega o cambia un distrito, completa todo.
Si es otra cosa (visor, motor, docs), borra lo que no aplique y cuenta qué cambia y por qué.
La guía paso a paso está en CONTRIBUTING.md.
-->

## Qué cambia

<!-- El distrito (o lo que cambia) y por qué. -->

- **Zona:** <!-- p. ej. lince -->
- **Recuadro (`bbox`):** <!-- (sur, oeste, norte, este); di si lo moviste -->
- **Datos de OSM bajados el:** <!-- AAAA-MM-DD -->
- **Cobertura de GEM-15:** <!-- «N de M con GEM-15 (X %)», del paso 5 de la guía -->

## Capturas

<!-- Una o dos de tu zona en el visor; si puedes, en dos vistas distintas. -->

## Checklist

### Datos

- [ ] Edité solo la entrada de mi zona en `zonas.py`, y `python -c "import zonas"` no da error (el recuadro no pisa a otra zona).
- [ ] `data/<zona>/` tiene los cinco archivos: `osm.json`, `osm_parts.json`, `osm_relations.json`, `overture_buildings.json` y `gem15_heights.json`.
- [ ] Corrí `scripts/overture.py` y después `scripts/gem15.py` con los datos que subo, en ese orden.
- [ ] No agregué datos de otras fuentes que no sean OSM, Overture o GEM-15.

### Mapa

- [ ] Generé la zona con `python render.py data/<zona>/osm.json --all` sin errores.
- [ ] La revisé en el visor en las 8 vistas: no hay edificios flotando, hundidos ni con alturas absurdas.
- [ ] Al hacer clic en edificios y parques sale su tarjeta, y con la animación (`A`) los autos y la gente van por las calles.
- [ ] `python pruebas/correr.py` pasa entero.
- [ ] `python pruebas/revisar_pr.py --base main --zona <zona>` dice **Pasa** (es la misma revisión que corre GitHub en el PR).

### Documentación

- [ ] Agregué mi zona en `docs/datos-osm.md` (GEM-15: celdas usadas y cuántos edificios toman la altura de GEM-15, de OSM y de la tabla).
- [ ] Sumé mi zona a la lista de `docs/arquitectura.md` (Zonas).
- [ ] Anoté en `docs/pendientes.md` lo que no quedó bien, si algo quedó.

### Lo que no va

- [ ] El PR **no** lleva `tiles/`, `out/`, `publish.json` ni ningún `.env`.
- [ ] Si dibujé un lugar a mano en `lugares/`, anoté de dónde salen las medidas y no tiene logos ni marcas.

## Lo que no quedó bien

<!-- Opcional: lo que viste y no supiste arreglar. -->
