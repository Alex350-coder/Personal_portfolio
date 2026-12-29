<div align="center">

# Portafolio personal · Ander Aguirre Tejada

**Desarrollador full-stack · Seguridad** — un portafolio que demuestra con proyectos reales lo que sé construir, con el código a la vista en GitHub.

![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-estricto-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38bdf8?logo=tailwindcss&logoColor=white)
![Tests](https://img.shields.io/badge/tests-560%20unitarios%20·%2073%20e2e-3fe0c5)
![WCAG](https://img.shields.io/badge/accesibilidad-WCAG%202.2%20AA-3fe0c5)

![Hero del portafolio: nebulosa de puntos semitono en verde azulado](.github/readme/hero.jpg)

</div>

> **Demo:** [personal-portfolio.ander-aguirre.workers.dev](https://personal-portfolio.ander-aguirre.workers.dev), desplegado en Cloudflare Workers con cada cambio en `main`. También se ejecuta en local, ver [Puesta en marcha](#puesta-en-marcha).

## Qué es

Un portafolio mayormente estático, con la interfaz en español, pensado para que alguien que revisa mi trabajo (reclutador, equipo técnico) encuentre en pocos minutos **quién soy, qué construyo, con qué tecnologías y dónde está el código**. Los proyectos y la evidencia técnica son el centro; la decoración está al servicio de eso.

La pieza visual es un **Hero en WebGL2** (`HalftoneNebula`, preset `abyssal`): una nebulosa de puntos de semitono con una lámpara que sigue al puntero. Todo el resto del sitio se construye con la misma gramática visual —verde azulado sobre casi negro, etiquetas en monoespaciada con tracking, controles cuadrados, trama de puntos— usando solo CSS, para que parezca un único sistema.

### Principios

- **Sin datos inventados.** Cada dato sale de mis repositorios o de información que yo he aportado. Lo que falta se marca como `[[PLACEHOLDER: …]]` y el script `npm run placeholders` lo lista.
- **Transparencia sobre la IA.** Construyo muchos sistemas con Claude Code: reviso y pruebo el resultado y resuelvo los problemas. También sé programar y corregir errores a mano; con IA simplemente es más rápido. El sitio lo dice de forma explícita.
- **Estático primero.** Lo que ve un visitante es estático y no hay formulario: el contacto es un `mailto:` con botón de copiar. Solo el [panel de administración](#panel-de-administración) usa código de servidor (un Worker). `server/` sigue vacío a propósito.
- **Solo el Hero usa WebGL.** El resto son derivados en CSS (trama de puntos, brillo que sigue al puntero, aparición progresiva), con respeto a `prefers-reduced-motion`.
- **Un fondo con vida, sin peso.** Un degradado fijo con tonos de la paleta (menta, verde azulado, azul profundo) y unas pocas grullas de origami que cruzan despacio por detrás del contenido, solo con CSS. Se apagan con movimiento reducido y se pausan con el botón del Hero.

## Capturas

### Escritorio

| | |
|---|---|
| ![Sobre mí](.github/readme/about.jpg) | ![Proyectos destacados](.github/readme/projects.jpg) |
| **Sobre mí** · datos reales, tres pilares y nota sobre cómo trabajo con IA | **Proyectos seleccionados** · portada, estado, categoría y stack |
| ![Tecnologías](.github/readme/technologies.jpg) | ![Contacto](.github/readme/contact.jpg) |
| **Tecnologías** · agrupadas, con enlace a los proyectos que las usan | **Contacto** · `mailto:`, copiar con aviso accesible, perfiles y CV |

### Proyectos

| | |
|---|---|
| ![Índice de proyectos](.github/readme/projects-index.jpg) | ![Detalle de proyecto](.github/readme/project-detail.jpg) |
| **Índice** · filtros por categoría, estado y tecnología guardados en la URL | **Detalle** · problema, stack enlazado, notas de seguridad si las hay |

![Galería de capturas de un proyecto](.github/readme/project-gallery.jpg)

*Galería de un proyecto con visor ampliado (cuadro de diálogo nativo, foco atrapado, flechas y Escape).*

### Móvil

![Hero, proyectos y contacto en móvil](.github/readme/mobile.jpg)

## Rutas

| Ruta | Contenido |
|---|---|
| `/` | Una sola página con las secciones `#inicio` (Hero), `#sobre-mi`, `#proyectos`, `#tecnologias` y `#contacto` |
| `/proyectos` | Índice completo con filtros (categoría, estado, tecnología) |
| `/proyectos/:slug` | Detalle de cada proyecto, dirigido por datos |
| `/admin` | Panel privado para añadir, editar y ocultar proyectos (solo el propietario) |
| `*` | 404 con el mismo estilo del sitio |

La barra superior aparece al salir del Hero (el Hero se mantiene intacto) y siempre en el resto de rutas. El primer elemento enfocable es un enlace «Saltar al contenido».

## Tecnologías

| Área | Elección |
|---|---|
| Interfaz | React 19, TypeScript estricto, Vite 8, `react-router` |
| Estilos | Tailwind CSS v4 (tokens en `@theme`), shadcn/ui (`base-nova` sobre `@base-ui/react`), `lucide-react`, tipografías Geist y Geist Mono autoalojadas |
| Hero | WebGL2 propio, sin librerías de gráficos |
| Calidad | oxlint, Vitest + Testing Library (jsdom), Playwright + axe-core, GitHub Actions |
| Imágenes | `sharp` al compilar o con `npm run images`: AVIF, WebP y JPEG por tamaño |
| Panel | Cloudflare Worker (`client/worker/`), GitHub App para entrar y publicar; `wrangler` en desarrollo |
| Servidor | Node + TypeScript, vacío (diferido) |

Dependencias de ejecución: `react`, `react-dom`, `react-router`, `tailwindcss`, `lucide-react` y utilidades de estilos (`clsx`, `tailwind-merge`, `class-variance-authority`, `tw-animate-css`) más las fuentes. Cualquier dependencia nueva se justifica en el commit.

## Cómo está hecho

- **Datos tipados y validados.** Perfil y tecnologías viven en `client/src/data/`; cada proyecto es un JSON en `client/src/content/projects/`. El esquema de proyecto (`project.schema.ts`) valida sin dependencias: slugs, estados, URLs `https`, textos alternativos obligatorios, duplicados… Añadir un proyecto se hace desde `/admin`; `npm run build` valida los archivos y se detiene si alguno es incorrecto.
- **Componentes de presentación sin copy.** Los textos están en `data/`; los componentes no los contienen.
- **Primitivas propias** en `components/ui/`: `Eyebrow`, `ActionLink`, `DotGrid`, `Reveal`, `GlowCard`, `Badge`, `ExternalLink`, `SocialLinks`, `CopyButton`, `CvLink`, `ResponsiveImage`.
- **Inmutabilidad y funciones puras** en selectores y filtros (`lib/projects.ts`, `lib/project-filters.ts`).
- **Estado en la URL** para los filtros del índice (`?categoria=…&tec=…&estado=…`), con listas blancas.

## Accesibilidad

Es una puerta de calidad, no un retoque final (objetivo WCAG 2.2 AA):

- HTML semántico, un `h1` por ruta, enlace para saltar al contenido, foco visible y navegación completa con teclado.
- El Hero tiene un botón **Pausar** (WCAG 2.2.2) y respeta `prefers-reduced-motion` en todo el sitio.
- El aviso de «Correo copiado» o el fallo al copiar se anuncian en una región `status`.
- Texto alternativo real en cada captura; el visor de imágenes atrapa el foco y lo devuelve al cerrarse.
- axe-core en las pruebas e2e: 0 violaciones graves o críticas en las rutas probadas.
- Pendiente de la Fase 6: pasada manual con lector de pantalla (NVDA) y revisión de contraste del texto pequeño del Hero.

## Seguridad

- Sin secretos en el repositorio ni en su historial; pruebas estáticas (`security-guard.test.ts`) fallan si aparece una clave, un `target="_blank"` fuera de `ExternalLink` o inyección de HTML.
- Enlaces externos con `rel="noopener noreferrer"`; las URL de los datos deben ser `https`.
- El CV solo admite rutas `/cv/<archivo>.pdf` del propio sitio.
- La dirección de correo se ensambla en tiempo de ejecución (no aparece como texto plano en el código) para dificultar la recolección trivial; es pública por decisión propia.
- Sin analíticas ni scripts de terceros; las fuentes se sirven desde el propio sitio.
- Las cabeceras básicas (`nosniff`, anti-iframe, política de referrer y permisos) viven en `client/public/_headers`, junto con una CSP que solo permite scripts del propio sitio.

## Panel de administración

`/admin` permite añadir un proyecto a partir de uno de mis repositorios públicos, editarlo u ocultarlo. No hay base de datos: publicar crea **un commit** en `main` con el JSON y las capturas, y Cloudflare vuelve a desplegar la web. Cada cambio queda en el historial y se deshace con `git revert`.

- Solo entra la cuenta de GitHub cuyo id numérico es `GITHUB_OWNER_ID` (`client/wrangler.jsonc`).
- El token de GitHub va en una cookie cifrada e inaccesible para JavaScript, dura 8 horas y solo puede escribir en este repositorio.
- Ocultar un proyecto lo quita de la web, pero su archivo sigue en este repositorio público.

### Uso

1. Entrar en `/admin` con GitHub.
2. **Añadir proyecto**, elegir un repositorio y completar lo que GitHub no sabe: el problema que resuelve, la categoría, el estado y la descripción de cada captura. La vista previa muestra la tarjeta real.
3. **Publicar**. La web cambia cuando Cloudflare termina el despliegue.

Un proyecto nuevo aparece el primero en `/proyectos`. La portada tiene 5 posiciones: para usar una ocupada hay que liberarla antes editando ese proyecto. Las tecnologías salen de `client/src/data/technologies.ts`; añadir una nueva sí requiere código. Como el panel crea commits en `main`, conviene hacer `git pull` antes de trabajar en local.

### Configuración (una sola vez)

1. En GitHub: **Settings → Developer settings → GitHub Apps → New GitHub App** (no *OAuth App*: no permite limitar el acceso a un repositorio).
   - **Redirect URL** (la documentación de GitHub la llama *Callback URL*): `https://personal-portfolio.ander-aguirre.workers.dev/api/auth/callback`
   - **Expire user authorization tokens:** activado · **Webhook → Active:** desactivado.
   - **Repository permissions → Contents:** *Read and write*. Ningún otro permiso.
   - **Where can this GitHub App be installed?** *Only on this account*.
2. En la app creada, copiar el **Client ID** y generar un **client secret** (solo se muestra una vez). La *private key* no se usa.
3. **Install App** → elegir la cuenta → **Only select repositories** → `Personal_portfolio`.
4. En Cloudflare, con el Worker ya desplegado: **Workers & Pages → personal-portfolio → Settings → Variables and Secrets → Add**. Son tres variables de tipo *Secret* y se guardan con **Deploy**:
   - `GITHUB_CLIENT_ID` y `GITHUB_CLIENT_SECRET`: los valores del paso 2.
   - `SESSION_SECRET`: al menos 32 caracteres aleatorios, por ejemplo `node -e "console.log(crypto.randomBytes(32).toString('hex'))"`.

### Si algo falla

| Mensaje | Qué revisar |
|---|---|
| «Falta configurar: …» | Los secretos que nombra el mensaje no están en Cloudflare |
| GitHub avisa de que `redirect_uri` no coincide | La *Redirect URL* de la app debe ser exactamente la del paso 1 |
| «La GitHub App no puede escribir en el repositorio» | La app debe estar instalada en `Personal_portfolio` con *Contents: Read and write* |
| Se publicó, pero la web no cambia | El despliegue en Cloudflare: si falla, sigue en línea la versión anterior |

### En local

Copiar `client/.dev.vars.example` a `client/.dev.vars`, añadir `http://localhost:8787/api/auth/callback` como segunda *Redirect URL* y ejecutar `npm run dev:worker`. Con `GITHUB_BRANCH` se publica en una rama de prueba en vez de en `main`.

## Puesta en marcha

Requisitos: Node 24 y npm.

```bash
# Frontend  → http://localhost:5173
cd client
npm install
npm run dev
```

| Comando (en `client/`) | Para qué |
|---|---|
| `npm run dev` | Servidor de desarrollo (incluye `/__kit`, galería de primitivas solo en desarrollo) |
| `npm run build` / `npm run preview` | Compilación de producción y vista previa |
| `npm run dev:worker` | Compila y sirve la web con el Worker del panel (requiere `.dev.vars`) |
| `npm run content` | Valida los proyectos y genera las imágenes que falten (primer paso de `build`) |
| `npm run typecheck` · `npm run lint` | TypeScript y oxlint |
| `npm test` · `npm run test:coverage` | Pruebas unitarias y de componentes; umbral de cobertura del 80 % |
| `npm run test:e2e` | Playwright (Chromium) + axe sobre el build de producción |
| `npm run images -- <slug> <carpeta>` | Convierte capturas a AVIF/WebP/JPEG y devuelve las entradas de datos |
| `npm run placeholders` | Lista los `[[PLACEHOLDER]]` pendientes |

`server/` (`npm run typecheck`, `lint`, `build`) está vacío a propósito. La CI (`.github/workflows/ci.yml`) ejecuta typecheck, lint, pruebas, build y e2e en cada push y pull request.

### Estado de calidad

| | |
|---|---|
| Pruebas unitarias y de componentes | 560 en 70 archivos, cobertura de ~98 % (sin el Hero WebGL, cubierto por un test e2e) |
| Pruebas e2e | 73 en Chromium: navegación, Hero, proyectos, detalle, contacto, panel, accesibilidad |
| Lighthouse (build de producción, página de detalle, Fase 4) | Escritorio: rendimiento 100, accesibilidad 100, buenas prácticas 100 · Móvil: rendimiento 97 |
| JavaScript inicial | ~142 KB comprimido; el panel va en un archivo aparte (~8 KB) que solo se descarga en `/admin` |

## Estructura

```text
client/
├── src/
│   ├── admin/        panel de administración (se descarga solo en /admin)
│   ├── app/          router y Layout (salto al contenido, foco, desplazamiento a anclas)
│   ├── pages/        Home, Proyectos, Detalle, 404
│   ├── sections/     hero · about · projects · technologies · contact
│   ├── components/   ui/ (primitivas) · layout/ · projects/
│   ├── content/      projects/<slug>.json, un archivo por proyecto
│   ├── data/         perfil, tecnologías, esquema y textos
│   ├── hooks/        movimiento reducido, visibilidad, filtros en URL, título de página
│   └── lib/          selectores, medios, correo, portapapeles, validadores
├── public/           favicon, cv/, projects/<slug>/ (imágenes optimizadas)
├── worker/           API del panel (Cloudflare Worker)
├── scripts/          prepare-content.mjs, optimize-images.mjs, list-placeholders.mjs
└── tests/e2e/        Playwright
server/               Node + TypeScript, vacío (diferido)
```

## Contacto

- Correo: se muestra y se copia desde la sección de contacto del sitio.
- GitHub: [Alex350-coder](https://github.com/Alex350-coder)
- LinkedIn: [Ander Aguirre Tejada](https://www.linkedin.com/in/ander-aguirre-tejada-76318333a)
