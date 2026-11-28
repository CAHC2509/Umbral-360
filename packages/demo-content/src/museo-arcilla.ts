import type { Avatar, Product, Tenant, Tour } from '@umbral/schema';
import { equirectPoint, guidePortrait, sceneTiles } from './helpers';

export const museoArcillaTenant: Tenant = {
  id: 'tenant-museo-arcilla',
  slug: 'museo-arcilla',
  name: 'Museo Arcilla',
  defaultLocale: 'es',
  brand: {
    accent: '#C8733C',
    wordmark: 'Museo Arcilla',
    tagline: { es: 'Escultura y oficios tradicionales', en: 'Sculpture and traditional crafts' },
  },
};

const TENANT = museoArcillaTenant.id;

function work(
  id: string,
  name: Product['name'],
  summary: Product['summary'],
  specs: Product['specs'],
): Product {
  return {
    id,
    tenantId: TENANT,
    sku: id.toUpperCase(),
    name,
    category: 'collection',
    summary,
    specs,
    priceCents: null,
    currency: 'USD',
    approved: true,
  };
}

const author = (value: string) => ({
  key: 'author',
  label: { es: 'Autoría', en: 'Author' },
  value,
});
const year = (value: string | number) => ({ key: 'year', label: { es: 'Año', en: 'Year' }, value });
const technique = (es: string, en: string) => ({
  key: 'technique',
  label: { es: 'Técnica', en: 'Technique' },
  value: { es, en },
});
const height = (value: number) => ({
  key: 'height',
  label: { es: 'Alto', en: 'Height' },
  value,
  unit: 'cm',
});

export const museoArcillaProducts: Product[] = [
  work(
    'ma-caballo',
    { es: 'Caballo de faena', en: 'Working horse' },
    {
      es: 'Talla directa en madera policromada. Homenaje a los caballos de carga de los valles.',
      en: 'Direct carving in polychrome wood. A tribute to the pack horses of the valleys.',
    },
    [
      author('Elena Ríos'),
      year(2017),
      technique('Talla en cedro policromado', 'Carved polychrome cedar'),
      height(140),
    ],
  ),
  work(
    'ma-pareja-amarillo',
    { es: 'Pareja en amarillo', en: 'Couple in yellow' },
    {
      es: 'Dos figuras abrazadas en resina pintada; parte de la serie «Cuerpos de luz».',
      en: 'Two embracing figures in painted resin, part of the "Bodies of light" series.',
    },
    [author('Elena Ríos'), year(2019), technique('Resina pintada', 'Painted resin'), height(176)],
  ),
  work(
    'ma-espera',
    { es: 'La espera', en: 'The wait' },
    {
      es: 'Figura sentada sobre una escalera de hierro. Explora el tiempo detenido.',
      en: 'A figure seated on an iron ladder, exploring time standing still.',
    },
    [
      author('Samuel Ortega'),
      technique('Bronce patinado y hierro', 'Patinated bronze and iron'),
      height(190),
    ],
  ),
  work(
    'ma-rueca',
    { es: 'Rueca de hilar', en: 'Spinning wheel' },
    {
      es: 'Rueca doméstica usada para hilar lana de oveja a comienzos del siglo XX.',
      en: 'Household spinning wheel used to spin sheep wool in the early 20th century.',
    },
    [year('c. 1910'), technique('Madera torneada', 'Turned wood'), height(96)],
  ),
  work(
    'ma-gramofono',
    { es: 'Gramófono de bocina', en: 'Horn gramophone' },
    {
      es: 'Gramófono de cuerda con bocina de latón, donado por una familia del pueblo.',
      en: 'Wind-up gramophone with a brass horn, donated by a local family.',
    },
    [year('c. 1925'), technique('Latón, madera y acero', 'Brass, wood and steel'), height(74)],
  ),
  work(
    'ma-vitrina-herramientas',
    { es: 'Herramientas del campo', en: 'Farm tools' },
    {
      es: 'Colección de hoces, cuchillas y aperos de labranza en hierro forjado.',
      en: 'A collection of sickles, blades and farming implements in wrought iron.',
    },
    [year('1890–1950'), technique('Hierro forjado', 'Wrought iron')],
  ),
];

export const museoArcillaAvatars: Avatar[] = [
  {
    id: 'ma-ines',
    tenantId: TENANT,
    name: 'Inés',
    role: { es: 'Curadora', en: 'Curator' },
    persona: {
      es: 'Erudita pero cercana. Relaciona cada obra con su contexto y su autora.',
      en: 'Knowledgeable yet approachable. Links each work to its context and author.',
    },
    greeting: {
      es: 'Bienvenida, soy Inés, curadora del museo. ¿Qué obra te llamó la atención?',
      en: "Welcome, I'm Inés, the museum curator. Which piece caught your eye?",
    },
    voice: { es: 'aura-2-diana-es', en: 'aura-2-athena-en' },
    modelUrl: '/avatars/ines.vrm',
    portraitUrl: '/avatars/ines.webp',
    color: '#A8455A',
    look: { skin: '#F6D2C2', hair: '#3A2A2A', hairStyle: 'long', outfit: '#A8455A' },
    portrait: guidePortrait('ines', 'scholarly'),
  },
  {
    id: 'ma-mateo',
    tenantId: TENANT,
    name: 'Mateo',
    role: { es: 'Guía para familias', en: 'Family guide' },
    persona: {
      es: 'Juguetón y claro. Explica con ejemplos sencillos y preguntas para niños.',
      en: 'Playful and clear. Explains with simple examples and questions for kids.',
    },
    greeting: {
      es: '¡Hola! Soy Mateo. ¿Sabías que el caballo está tallado en una sola pieza?',
      en: "Hi! I'm Mateo. Did you know the horse is carved from a single piece?",
    },
    voice: { es: 'aura-2-sirio-es', en: 'aura-2-apollo-en' },
    modelUrl: '/avatars/mateo.vrm',
    portraitUrl: '/avatars/mateo.webp',
    color: '#6C8F3D',
    look: { skin: '#D98E5F', hair: '#7A2F24', hairStyle: 'short', outfit: '#6C8F3D' },
    portrait: guidePortrait('mateo', 'playful'),
  },
  {
    id: 'ma-lucia',
    tenantId: TENANT,
    name: 'Lucía',
    role: { es: 'Mediadora cultural', en: 'Cultural mediator' },
    persona: {
      es: 'Reflexiva. Propone preguntas abiertas y conecta las obras con la vida diaria.',
      en: 'Reflective. Asks open questions and links the works to everyday life.',
    },
    greeting: {
      es: 'Soy Lucía. Elige dos piezas y conversemos sobre lo que tienen en común.',
      en: "I'm Lucía. Pick two pieces and let's talk about what they share.",
    },
    voice: { es: 'aura-2-estrella-es', en: 'aura-2-hera-en' },
    modelUrl: '/avatars/lucia.vrm',
    portraitUrl: '/avatars/lucia.webp',
    color: '#C9952E',
    look: { skin: '#EDB48C', hair: '#121012', hairStyle: 'bob', outfit: '#C9952E' },
    portrait: guidePortrait('lucia', 'reflective'),
  },
];

export const museoArcillaTour: Tour = {
  id: 'tour-museo-arcilla-salas',
  tenantId: TENANT,
  slug: 'galleries',
  title: { es: 'Salas del Museo Arcilla', en: 'Museo Arcilla galleries' },
  description: {
    es: 'Escultura contemporánea y objetos de oficios tradicionales, con guía conversacional.',
    en: 'Contemporary sculpture and traditional craft objects, with a conversational guide.',
  },
  startSceneId: 'sculpture-room',
  avatarIds: museoArcillaAvatars.map((avatar) => avatar.id),
  scenes: [
    {
      id: 'sculpture-room',
      name: { es: 'Sala de escultura', en: 'Sculpture gallery' },
      description: {
        es: 'Obras de Elena Ríos y Samuel Ortega.',
        en: 'Works by Elena Ríos and Samuel Ortega.',
      },
      panorama: sceneTiles('museo-arcilla/sculpture-room'),
      initialView: { yaw: 0, pitch: -5, fov: 80 },
      hotspots: [
        {
          id: 'hs-caballo',
          type: 'product',
          productId: 'ma-caballo',
          label: { es: 'Caballo de faena', en: 'Working horse' },
          ...equirectPoint(0.57, 0.585),
        },
        {
          id: 'hs-pareja',
          type: 'product',
          productId: 'ma-pareja-amarillo',
          label: { es: 'Pareja en amarillo', en: 'Couple in yellow' },
          ...equirectPoint(0.432, 0.53),
        },
        {
          id: 'hs-espera',
          type: 'product',
          productId: 'ma-espera',
          label: { es: 'La espera', en: 'The wait' },
          ...equirectPoint(0.735, 0.6),
        },
        {
          id: 'hs-retrato',
          type: 'info',
          label: { es: 'Retrato de la artista', en: 'Portrait of the artist' },
          body: {
            es: 'Elena Ríos en su taller, 2018. La sala reúne diez años de su trabajo.',
            en: 'Elena Ríos in her studio, 2018. The gallery gathers ten years of her work.',
          },
          ...equirectPoint(0.25, 0.49),
        },
        {
          id: 'hs-video-entrevista',
          type: 'video',
          label: { es: 'Entrevista a la escultora', en: 'Interview with the sculptor' },
          videoUrl: '/media/entrevista.mp4',
          ...equirectPoint(0.7, 0.5),
        },
        {
          id: 'hs-ir-etnografica',
          type: 'scene-link',
          targetSceneId: 'ethnography-room',
          label: { es: 'Sala etnográfica', en: 'Ethnography gallery' },
          ...equirectPoint(0.95, 0.68),
        },
      ],
    },
    {
      id: 'ethnography-room',
      name: { es: 'Sala etnográfica', en: 'Ethnography gallery' },
      description: {
        es: 'Objetos de la vida diaria entre 1890 y 1950.',
        en: 'Everyday objects from 1890 to 1950.',
      },
      panorama: sceneTiles('museo-arcilla/ethnography-room'),
      initialView: { yaw: 0, pitch: -10, fov: 80 },
      hotspots: [
        {
          id: 'hs-rueca',
          type: 'product',
          productId: 'ma-rueca',
          label: { es: 'Rueca de hilar', en: 'Spinning wheel' },
          ...equirectPoint(0.49, 0.7),
        },
        {
          id: 'hs-gramofono',
          type: 'product',
          productId: 'ma-gramofono',
          label: { es: 'Gramófono', en: 'Gramophone' },
          ...equirectPoint(0.71, 0.5),
        },
        {
          id: 'hs-herramientas',
          type: 'product',
          productId: 'ma-vitrina-herramientas',
          label: { es: 'Herramientas del campo', en: 'Farm tools' },
          ...equirectPoint(0.26, 0.5),
        },
        {
          id: 'hs-lider',
          type: 'info',
          label: { es: 'Retratos de la comunidad', en: 'Community portraits' },
          body: {
            es: 'Fotografías y pinturas donadas por las familias fundadoras del pueblo.',
            en: 'Photographs and paintings donated by the founding families of the town.',
          },
          ...equirectPoint(0.88, 0.48),
        },
        {
          id: 'hs-volver-escultura',
          type: 'scene-link',
          targetSceneId: 'sculpture-room',
          label: { es: 'Sala de escultura', en: 'Sculpture gallery' },
          ...equirectPoint(0.2, 0.665),
        },
      ],
    },
  ],
};
