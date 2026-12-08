import type { UIStrings } from "../types";

export default {
  siteDescription:
    "Sumergiéndose en el abismo de la ingeniería de sistemas de Abzu",
  nav: {
    home: "Inicio",
    posts: "Artículos",
    tags: "Etiquetas",
    about: "Acerca de",
    archives: "Archivo",
    search: "Buscar",
  },
  post: {
    publishedAt: "Publicado el",
    updatedAt: "Actualizado",
    sharePostIntro: "Compartir este artículo:",
    sharePostOn: "Compartir en {{platform}}",
    sharePostViaEmail: "Compartir por correo electrónico",
    tagLabel: "Etiquetas",
    backToTop: "Volver arriba",
    tableOfContents: "Tabla de contenidos",
    goBack: "Volver",
    editPage: "Editar página",
    previousPost: "Artículo anterior",
    nextPost: "Siguiente artículo",
  },
  pagination: {
    prev: "Anterior",
    next: "Siguiente",
    page: "Página",
  },
  home: {
    heroGreeting: "Tenemos que ir más profundo...",
    heroIntro:
      "Notas sobre ingeniería de sistemas, detalles de bajo nivel y arquitectura.",
    heroRssLabel: "Feed RSS",
    socialLinks: "Redes sociales",
    featured: "Destacados",
    recentPosts: "Artículos recientes",
    allPosts: "Todos los artículos",
  },
  footer: {
    copyright: "Copyright",
    allRightsReserved: "Todos los derechos reservados.",
  },
  pages: {
    tagTitle: "Etiqueta",
    tagDesc: "Todos los artículos con la etiqueta",

    tagsTitle: "Etiquetas",
    tagsDesc: "Todas las etiquetas usadas en los artículos.",

    postsTitle: "Artículos",
    postsDesc: "Todos los artículos publicados.",

    archivesTitle: "Archivo",
    archivesDesc: "Todos los artículos archivados.",

    searchTitle: "Buscar",
    searchDesc: "Buscar cualquier artículo...",
  },
  a11y: {
    skipToContent: "Saltar al contenido",
    skipTableOfContents: "Saltar tabla de contenidos",
    openMenu: "Abrir menú",
    closeMenu: "Cerrar menú",
    toggleTheme: "Cambiar tema",
    searchPlaceholder: "Buscar artículos...",
    noResults: "No se encontraron resultados",
    goToPreviousPage: "Ir a la página anterior",
    goToNextPage: "Ir a la página siguiente",
    languageSwitcher: "Selector de idioma",
  },
  notFound: {
    title: "404 No encontrado",
    message: "Página no encontrada",
    goHome: "Volver al inicio",
  },
} satisfies UIStrings;
