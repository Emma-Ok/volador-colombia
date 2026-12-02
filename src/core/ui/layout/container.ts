/**
 * Contenedor único de la página (max-w 1200px, 20px de margen lateral en móvil y 32px desde 768px).
 * Lo usan `Container.astro` y las islas React: los bordes izquierdos coinciden en toda la página.
 * `AccentBar` se ancla en este margen (ver `accentBarOffset`).
 */
export const containerClass = 'mx-auto w-full max-w-[75rem] px-5 md:px-8';

/** Desplazamiento que deja la `AccentBar` en el margen del contenedor (o en el padding de una tarjeta `p-5 md:p-8`). */
export const accentBarOffset = '-left-5 md:-left-8';
