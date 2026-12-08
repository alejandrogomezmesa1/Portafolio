# 🛰️ Portafolio — Orquestador de proyectos

Un solo lugar para ver **todos mis repositorios**, uno por uno: qué es cada proyecto, con qué está hecho, si tiene demo en vivo y cuándo se actualizó.

## Qué hace

- **Destacados**: los proyectos que mejor me representan, arriba.
- **Tres vistas**: cuadrícula, por ecosistema (Alta Densidad, JackSoft, APIs, Web, Móvil, SENA…) y línea de tiempo.
- **Filtros**: búsqueda (tecla `/`), categoría, lenguaje, "solo con demo" y orden (recientes, nombre, commits, antiguos).
- **Detalle de cada proyecto**: vista previa en vivo de la demo, lenguajes con porcentaje, fechas, commits y proyectos relacionados. Cada detalle tiene enlace directo (`/#NombreDelRepo`).
- **Repos privados**: se muestran con nombre, descripción y demo; el botón de código queda bloqueado.

Es un sitio estático (HTML + CSS + JS, sin compilación). Funciona en GitHub Pages, Vercel o cualquier hosting estático.

## Estructura

```
index.html          página
styles.css          estilos
app.js              lógica (filtros, vistas, detalle)
data/projects.json  los datos: lo que se edita a mano + lo que trae GitHub
scripts/sync.mjs    sincroniza data/projects.json con GitHub
```

## Ver en local

```bash
npm start
```

Abre http://localhost:4173. (También sirve `python3 -m http.server 4173`.)

## Actualizar con GitHub

```bash
npm run sync
```

Usa tu sesión de `gh` (o la variable `GITHUB_TOKEN`). El script:

- agrega los repos nuevos con categoría `otros` para que los clasifiques,
- actualiza **solo** el bloque `github` de cada proyecto (lenguajes, commits, fechas, demo, estrellas),
- **no toca** lo que editas a mano,
- marca con `"missing": true` los repos que ya no existen (se ocultan, no se borran).

## Editar un proyecto

En `data/projects.json`, cada proyecto tiene campos editables:

| Campo | Para qué |
|---|---|
| `title` | Nombre que se muestra |
| `description` | Descripción corta |
| `category` | Id de una categoría de `categories` |
| `tags` | Etiquetas (las 3 primeras salen en la tarjeta) |
| `featured` / `order` | Mostrarlo en Destacados y en qué posición |
| `hidden` | Ocultarlo del portafolio |
| `demo` | URL de demo si no es la del homepage del repo |

Las categorías (nombre, emoji, color, descripción) también se editan en `categories`. El perfil (avatar, nombre, titular) está en `profile`.
