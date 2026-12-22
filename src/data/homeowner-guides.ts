import type { Localized } from "@/domain/types";

type Guide = {
  id: string;
  title: Localized;
  intro: Localized;
  image: string;
  steps: Localized[];
  category?: string;
  service?: string;
};

export const featuredGuides: Guide[] = [
  {
    id: "presupuesto-reparacion-techo",
    title: {
      es: "Cómo presupuestar una reparación de techo",
      en: "How to budget for a roof repair",
    },
    intro: {
      es: "Identifica qué influye en el presupuesto y compara propuestas con el mismo alcance.",
      en: "Identify what drives the cost and compare proposals with the same scope.",
    },
    image: "/CATEGORY_PICS/compatible/roofing-care.jpg",
    service: "roofing-2",
    category: "roofing",
    steps: [
      {
        es: "Desde el suelo o el interior, registra dónde aparece la humedad, cuándo empezó y si coincide con la lluvia. Pide que la inspección distinga el punto de entrada del agua de los daños visibles.",
        en: "From the ground or indoors, note where moisture appears, when it started, and whether it coincides with rain. Ask the inspector to distinguish the entry point from visible damage.",
      },
      {
        es: "Pregunta cuánta superficie se reparará, qué materiales se reutilizarán y qué factores pueden elevar el costo, como la pendiente, el acceso o un daño que se descubra al retirar la cubierta.",
        en: "Ask how much surface will be repaired, which materials can be reused, and what may raise the cost, such as roof pitch, access, or damage revealed after removing the covering.",
      },
      {
        es: "Compara por escrito mano de obra, materiales, protección temporal, retiro de residuos y garantía. Pide que cada profesional indique los trabajos que cotizará aparte si aparecen daños ocultos.",
        en: "Compare written labor, materials, temporary protection, disposal, and warranty terms. Ask each contractor to identify items they would price separately if hidden damage is found.",
      },
    ],
  },
  {
    id: "fascia-y-aleros",
    title: {
      es: "Cuándo reparar la fascia y los aleros",
      en: "When to repair fascia and soffits",
    },
    intro: {
      es: "Reconoce señales de desgaste y prepara una revisión de los bordes del techo.",
      en: "Recognize signs of wear and prepare for an inspection around your roofline.",
    },
    image: "/CATEGORY_PICS/compatible/gutters-installation.jpg",
    category: "gutters",
    steps: [
      {
        es: "La fascia es la tabla del borde donde suelen apoyarse las canaletas. El sofito cubre la parte inferior del alero. Desde el suelo, busca manchas, pintura levantada y piezas sueltas o deformadas.",
        en: "Fascia is the board along the roof edge that often supports gutters. The soffit covers the underside of the overhang. From the ground, look for staining, peeling paint, and loose or distorted sections.",
      },
      {
        es: "Pide que revisen las uniones de las canaletas, los desagües y los puntos donde se acumula agua. Antes de cambiar el acabado, aclara de dónde viene la humedad y si hay daño detrás del revestimiento.",
        en: "Ask the contractor to inspect gutter joints, drainage, and places where water collects. Before replacing the finish, identify the moisture source and whether there is damage behind the cladding.",
      },
      {
        es: "Compara el material propuesto, el acabado y el mantenimiento. Pregunta si la obra incluye reinstalar las canaletas y cómo se conservará la ventilación de los aleros.",
        en: "Compare the proposed material, finish, and maintenance. Ask whether the work includes reinstalling gutters and how soffit ventilation will be maintained.",
      },
    ],
  },
  {
    id: "reemplazar-calentador-de-agua",
    title: {
      es: "Qué considerar al reemplazar un calentador de agua",
      en: "What to consider when replacing a water heater",
    },
    intro: {
      es: "Prepara la consulta con un profesional y compara capacidad, instalación y mantenimiento.",
      en: "Prepare for a professional consultation and compare capacity, installation, and maintenance.",
    },
    image: "/CATEGORY_PICS/compatible/plumbing-installation.jpg",
    category: "plumbing",
    service: "plumbing-4",
    steps: [
      {
        es: "Anota el modelo actual, el combustible o tipo de alimentación y cuántos usos de agua caliente suelen coincidir. Comparte esa información y una foto del área con el instalador.",
        en: "Note the current model, its fuel or power source, and how often hot-water uses overlap. Share that information and a photo of the space with the installer.",
      },
      {
        es: "Pide que el profesional confirme la capacidad, el espacio y la compatibilidad del equipo. Solicita que se detallen las adaptaciones necesarias y quién gestionará los permisos si corresponden.",
        en: "Ask the installer to confirm capacity, space, and equipment compatibility. Request a list of any required alterations and who will handle applicable permits.",
      },
      {
        es: "Compara el equipo, la instalación y el retiro del anterior. Pide una explicación de la garantía, las tareas de mantenimiento y las condiciones de servicio una vez instalado.",
        en: "Compare the equipment, installation, and disposal of the old unit. Ask about warranty coverage, maintenance tasks, and service terms after installation.",
      },
    ],
  },
];

const generalGuides: Guide[] = [
  {
    id: "planificar",
    title: {
      es: "De una idea a un proyecto claro",
      en: "From an idea to a clear project",
    },
    intro: {
      es: "Un poco de preparación ayuda a que todos entiendan el mismo resultado.",
      en: "A little preparation helps everyone understand the same result.",
    },
    image: "/images/process.jpg",
    steps: [
      {
        es: "Describe el resultado que buscas y qué problema quieres resolver.",
        en: "Describe the result you want and the problem you want to solve.",
      },
      {
        es: "Anota las medidas aproximadas y las condiciones del espacio. No compartas documentos personales para pedir una cotización.",
        en: "Write down approximate dimensions and the condition of the space. Do not share personal documents to request a quote.",
      },
      {
        es: "Distingue lo imprescindible de lo opcional y acuerda un rango de presupuesto.",
        en: "Separate essentials from optional items and agree on a budget range.",
      },
      {
        es: "Confirma si necesitas visita previa, materiales o permisos antes de iniciar.",
        en: "Confirm whether a site visit, materials or permits are needed before starting.",
      },
    ],
  },
  {
    id: "comparar",
    title: {
      es: "Cómo comparar dos propuestas",
      en: "How to compare two proposals",
    },
    intro: {
      es: "El precio es una parte del acuerdo. El alcance y las condiciones importan también.",
      en: "Price is one part of the agreement. Scope and terms matter too.",
    },
    image: "/images/hero.jpg",
    steps: [
      {
        es: "Comprueba que ambas propuestas describan el mismo trabajo.",
        en: "Check that both proposals describe the same work.",
      },
      {
        es: "Revisa materiales incluidos, preparación, retiro de residuos y acabados.",
        en: "Review included materials, preparation, debris removal and finishes.",
      },
      {
        es: "Contrasta el plazo, la disponibilidad y las condiciones de cambios.",
        en: "Compare timeframe, availability and change conditions.",
      },
      {
        es: "En este prototipo, aceptar una propuesta crea un proyecto de demostración; no genera cobros ni contratos reales.",
        en: "In this prototype, accepting a proposal creates a demo project; it does not create charges or real contracts.",
      },
    ],
  },
  {
    id: "credenciales",
    title: {
      es: "Leer una ficha con más contexto",
      en: "Read a profile with more context",
    },
    intro: {
      es: "Una información declarada no es lo mismo que una evidencia revisada.",
      en: "Declared information is different from reviewed evidence.",
    },
    image: "/images/professional-1.jpg",
    steps: [
      {
        es: "La sede indica dónde se encuentra el profesional; la cobertura muestra las ciudades que declara atender.",
        en: "The office shows where a professional is based; coverage lists the cities they declare serving.",
      },
      {
        es: "Las credenciales pueden estar declaradas, en revisión, verificadas en demo o requerir cambios.",
        en: "Credentials can be declared, under review, verified in demo or need changes.",
      },
      {
        es: "Consulta servicios y portafolio para entender su especialidad.",
        en: "Check services and portfolio to understand their specialty.",
      },
      {
        es: "Todos los perfiles de HOME CONNECT son ficticios en esta versión. Los distintivos no representan verificaciones reales.",
        en: "All HOME CONNECT profiles in this version are fictional. Badges do not represent real verifications.",
      },
    ],
  },
];
export const guides = [...featuredGuides, ...generalGuides];
