# Decisiones y contexto

## Cómo se hizo Tiny Las Vegas (el referente)

1. Se tomó la malla 3D fotorrealista de Google (Map Tiles API, Photorealistic 3D Tiles) y se hicieron renders isométricos desde **8 ángulos**.
2. Cada cuadro se **redibujó con IA** como pixel art (Codex con generación de imágenes, más FLUX.2 Klein en RunPod con ComfyUI).
3. Se trabajó por etapas: primero los cuadros, después las **costuras** entre cuadros y por último las **esquinas**, para que todo calce.
4. Al final se aplicó un filtro en Photoshop, se cortó en cuadros WebP, se subió a Cloudflare R2 y se mostró con un visor en JS vanilla.

## La Demo Key de Google Maps

Google ofrece claves de demostración (https://developers.google.com/maps/demo-key):

- Son **gratis**, pero tienen un tope diario.
- Cubren Maps JavaScript (incluido el 3D) pero **no** la Map Tiles API, que es la que da la malla 3D descargable.
- Son solo para prototipos, y los términos de Google restringen las **obras derivadas** del contenido (redibujar la malla de Google como un producto propio es un terreno delicado).

## Cuánto costaría el método con IA (estimado)

| Opción | Costo aproximado | Comentario |
|---|---|---|
| Codex (ChatGPT Plus / Pro) | $20 / desde $100 al mes | la generación de imágenes gasta la cuota 3–5× más rápido |
| Gemini 3 Pro Image vía API | ~$0.034 por imagen → **$50–100 por ángulo** de Miraflores (1 500–3 000 dibujos) | × 8 si quieres los 8 ángulos |
| FLUX.2 Klein en local (RTX 2060, 6 GB) | $0 | muy lento con esa GPU |

A eso se suma el tiempo de corregir costuras e inconsistencias entre cuadros.

## Por qué Tiny Lima es procedural

- **Costo cero**: OSM es gratis y el render corre en local en ~1 min.
- **Costuras perfectas**: el mapa es un solo dibujo que después se corta, así que los cuadros calzan por construcción.
- **Determinista**: la misma entrada da el mismo resultado. Se puede regenerar al cambiar el estilo o al actualizar OSM.
- **Interactivo de verdad**: como se conoce la geometría exacta, se puede hacer clic en cada edificio, resaltarlo y animar el tráfico encima. Con imágenes dibujadas por IA esto exigiría alinear la geometría a mano.
- **Licencia clara**: ODbL con atribución, sin las restricciones de contenido de Google.

**Lo que se pierde:** el detalle «artesanal» y la fidelidad fotográfica de cada edificio. Aquí los edificios son prismas con fachadas generadas y la mayoría de las alturas son estimadas.

## Una opción híbrida a futuro

Se puede usar el render procedural como **base** y pasar a la IA solo cuadros puntuales (los edificios icónicos) en modo imagen a imagen. Así la geometría y las costuras siguen siendo las del render.
